const db = require('../configs/db');

// Reserve before dispatch, including failed attempts. One atomic upsert prevents
// simultaneous requests from overspending a workspace's daily allowance.
async function reserve(workspaceId) {
    const { rowCount } = await db.query(`
        INSERT INTO assistant_usage (workspace_id, usage_day, requests)
        VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, 1)
        ON CONFLICT (workspace_id) DO UPDATE SET
            usage_day = EXCLUDED.usage_day,
            requests = CASE WHEN assistant_usage.usage_day = EXCLUDED.usage_day
                THEN assistant_usage.requests + 1 ELSE 1 END
        WHERE assistant_usage.usage_day <> EXCLUDED.usage_day OR assistant_usage.requests < 10
        RETURNING requests`, [workspaceId]);
    return rowCount === 1;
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

module.exports = { reserve, history };
