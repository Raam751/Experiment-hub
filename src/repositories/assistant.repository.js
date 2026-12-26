const db = require('../configs/db');

// Reserve before dispatch, including failed attempts. One atomic upsert prevents
// simultaneous requests from overspending a workspace's daily allowance.
async function reserve(workspaceId, limit = 10, client = db) {
    const { rowCount } = await client.query(`
        INSERT INTO assistant_usage (workspace_id, usage_day, requests)
        VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, 1)
        ON CONFLICT (workspace_id) DO UPDATE SET
            usage_day = EXCLUDED.usage_day,
            requests = CASE WHEN assistant_usage.usage_day = EXCLUDED.usage_day
                THEN assistant_usage.requests + 1 ELSE 1 END
        WHERE assistant_usage.usage_day <> EXCLUDED.usage_day OR assistant_usage.requests < $2
        RETURNING requests`, [workspaceId, limit]);
    return rowCount === 1;
}

// Serialize shared reservations across all API instances. If either budget
// is exhausted, roll back both increments before returning to the caller.
async function reserveShared(workspaceId, workspaceLimit, dailyLimit) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const shared = await client.query(`
            INSERT INTO shared_assistant_usage (usage_day, requests)
            VALUES ((NOW() AT TIME ZONE 'UTC')::date, 1)
            ON CONFLICT (singleton) DO UPDATE SET
                usage_day = EXCLUDED.usage_day,
                requests = CASE WHEN shared_assistant_usage.usage_day = EXCLUDED.usage_day
                    THEN shared_assistant_usage.requests + 1 ELSE 1 END
            WHERE shared_assistant_usage.usage_day <> EXCLUDED.usage_day OR shared_assistant_usage.requests < $1
            RETURNING requests`, [dailyLimit]);
        if (!shared.rowCount || !await reserve(workspaceId, workspaceLimit, client)) {
            await client.query('ROLLBACK');
            return shared.rowCount ? 'workspace' : 'shared';
        }
        await client.query('COMMIT');
        return null;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Use only the last computed live snapshots. Never load event rows, account
// details, recommendations from other tenants, or the team's private decisions.
async function history(workspaceId) {
    const { rows } = await db.query(`
        SELECT e.hypothesis, e.goal, e.mode,
            json_agg(json_build_object('name', v.name, 'control', v.is_control,
                'exposures', m.exposures, 'conversions', m.conversions) ORDER BY v.id) AS variants
        FROM experiments e JOIN variants v ON v.experiment_id=e.id
        LEFT JOIN metrics m ON m.experiment_id=e.id AND m.variant_id=v.id AND m.source='live'
        WHERE e.workspace_id=$1 AND e.status='ended'
        GROUP BY e.id HAVING min(COALESCE(m.exposures,0))>0 AND count(*) >= 2
        ORDER BY e.updated_at DESC, e.id DESC LIMIT 3`, [workspaceId]);
    return rows;
}

module.exports = { reserve, reserveShared, history };
