const { randomUUID } = require('node:crypto');
const db = require('../configs/db');
const { invalid } = require('../utils/optimizerPolicy');

async function due() {
    const result = await db.query(`
        SELECT e.id FROM experiments e JOIN workspaces w ON w.id = e.workspace_id
        WHERE e.mode = 'adaptive' AND e.status = 'running' AND w.expires_at IS NULL
          AND e.optimizer_interval_minutes > 0 AND e.next_optimization_at <= NOW()
          AND NOT EXISTS (SELECT 1 FROM optimizer_runs r WHERE r.experiment_id = e.id AND r.expires_at > NOW())
        ORDER BY e.next_optimization_at, e.id LIMIT 20`);
    return result.rows;
}

async function setSchedule(id, minutes) {
    const result = await db.query(`
        WITH changed AS (
            UPDATE experiments e SET optimizer_interval_minutes = $2,
                next_optimization_at = CASE WHEN e.status = 'running' AND $2::integer > 0
                    THEN NOW() + make_interval(mins => $2) END
            FROM workspaces w WHERE e.id = $1 AND e.workspace_id = w.id
                AND w.expires_at IS NULL AND e.mode = 'adaptive' AND e.status <> 'ended'
            RETURNING e.*
        ), cancelled AS (
            DELETE FROM optimizer_runs WHERE experiment_id IN (SELECT id FROM changed)
        ) SELECT * FROM changed`, [id, minutes]);
    if (!result.rowCount) throw invalid('Scheduling requires a permanent workspace and an active adaptive experiment');
    return result.rows[0];
}

// Never keep a database connection open across the outbound HTTP request.
// The lock serializes claims across API instances and manual/scheduled calls.
async function claim(id, source, scheduled, eventCount, ready) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const { rows: [experiment] } = await client.query(`
            SELECT e.*, w.expires_at IS NOT NULL AS guest, e.next_optimization_at <= NOW() AS due
            FROM experiments e JOIN workspaces w ON w.id=e.workspace_id
            WHERE e.id=$1 AND (w.expires_at IS NULL OR w.expires_at > NOW()) FOR UPDATE OF e`, [id]);
        if (!experiment || experiment.mode !== 'adaptive' || experiment.status !== 'running' ||
            source !== (experiment.guest ? 'demo' : 'live')) throw invalid('Experiment is no longer eligible for optimization');
        if (scheduled && (!experiment.due || !experiment.optimizer_interval_minutes || experiment.guest)) {
            await client.query('COMMIT');
            return { skipped: 'not due' };
        }

        const active = await client.query('SELECT 1 FROM optimizer_runs WHERE experiment_id=$1 AND expires_at > NOW()', [id]);
        if (active.rowCount) throw invalid('An optimization is already in progress', 409);

        const skipped = !ready ? 'waiting' : eventCount <= Number(experiment.last_optimizer_events) ? 'unchanged' : null;
        if (scheduled) {
            await client.query(`UPDATE experiments SET next_optimization_at = NOW() + make_interval(mins => optimizer_interval_minutes),
                optimizer_state = COALESCE($2, optimizer_state) WHERE id = $1`, [id, skipped]);
        }
        let runId;
        if (!skipped) {
            runId = randomUUID();
            await client.query(`INSERT INTO optimizer_runs (experiment_id, run_id, event_count, expires_at)
                VALUES ($1,$2,$3,NOW() + INTERVAL '2 minutes')
                ON CONFLICT (experiment_id) DO UPDATE SET run_id=EXCLUDED.run_id,
                    event_count=EXCLUDED.event_count, expires_at=EXCLUDED.expires_at`, [id, runId, eventCount]);
        }
        await client.query('COMMIT');
        return { runId, skipped };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}

async function fail(id, runId) {
    // A timeout after a successful commit must not mark that commit as failed.
    await db.query(`WITH failed AS (
        UPDATE experiments SET optimizer_state='failed' WHERE id=$1
            AND EXISTS (SELECT 1 FROM optimizer_runs WHERE experiment_id=$1 AND run_id=$2)
        RETURNING id
    ) DELETE FROM optimizer_runs WHERE experiment_id IN (SELECT id FROM failed) AND run_id=$2`, [id, runId]);
}

module.exports = { due, claim, fail, setSchedule };
