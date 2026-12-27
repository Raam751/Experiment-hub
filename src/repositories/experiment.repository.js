const db = require('../configs/db');

async function create(name, description, createdBy, { hypothesis, goal, mode, demo_template = 'generic', conversion_definition = '', variants,
    min_exposures = 100, min_weight = 5, optimizer_interval_minutes = 0 }) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const result = await client.query(
            `INSERT INTO experiments (workspace_id, name, description, created_by, hypothesis, goal, mode, demo_template, conversion_definition,
                min_exposures, min_weight, optimizer_interval_minutes)
             SELECT workspace_id,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11 FROM users WHERE id=$3::integer RETURNING *`,
            [name, description, createdBy, hypothesis, goal, mode, demo_template, conversion_definition,
                min_exposures, min_weight, optimizer_interval_minutes]);
        for (const variant of variants) {
            await client.query(`INSERT INTO variants (experiment_id,name,weight,is_control,description,implementation_key)
                VALUES ($1,$2,$3,$4,$5,$6)`, [result.rows[0].id, variant.name, variant.weight, variant.is_control, variant.description || '', variant.implementation_key || '']);
        }
        await client.query('COMMIT');
        return result.rows[0];
    } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505') { error.message = 'An experiment with this name already exists'; error.status = 409; }
        throw error;
    } finally { client.release(); }
}

async function findAll({ workspaceId, status, limit = 20, offset = 0 }) {
    let query = 'SELECT * FROM experiments WHERE workspace_id=$1';
    const params = [workspaceId];

    // Optional status filter
    if (status) {
        params.push(status);
        query += ` AND status = $${params.length}`;
    }

    query += ' ORDER BY created_at DESC';

    // Pagination
    params.push(limit);
    query += ` LIMIT $${params.length}`;
    params.push(offset);
    query += ` OFFSET $${params.length}`;

    const result = await db.query(query, params);
    return result.rows;
}

async function findById(id) {
    const result = await db.query('SELECT * FROM experiments WHERE id = $1', [id]);
    return result.rows[0];
}

async function updateMetadata(id, { name, description }) {
    const result = await db.query(
        `UPDATE experiments
         SET name = COALESCE($1, name),
             description = COALESCE($2, description),
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [name, description, id]
    );
    return result.rows[0];
}

async function updateStatus(id, status) {
    const result = await db.query(
        `WITH changed AS (
             UPDATE experiments SET status = $1::varchar, updated_at = NOW(),
                next_optimization_at = CASE WHEN $1::varchar = 'running' AND mode = 'adaptive' AND optimizer_interval_minutes > 0
                    THEN NOW() + make_interval(mins => optimizer_interval_minutes) END
             WHERE id = $2 RETURNING *
         ), cancelled AS (
             DELETE FROM optimizer_runs WHERE experiment_id IN (SELECT id FROM changed)
         ) SELECT * FROM changed`,
        [status, id]
    );
    return result.rows[0];
}

async function remove(id) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const locked = await client.query('SELECT status FROM experiments WHERE id=$1 FOR UPDATE', [id]);
        if (locked.rows[0]?.status !== 'draft') { const error = new Error('Only drafts can be deleted'); error.status=400; throw error; }
        await client.query("DELETE FROM events WHERE experiment_id=$1 AND source='demo'", [id]);
        const result = await client.query('DELETE FROM experiments WHERE id=$1 RETURNING *', [id]);
        await client.query('COMMIT'); return result.rows[0];
    } catch(error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}

async function getStats(workspaceId, source) {
    const result = await db.query(`
        SELECT
            COUNT(*)::int AS total_experiments,
            COUNT(*) FILTER (WHERE status = 'running')::int AS running,
            COUNT(*) FILTER (WHERE status = 'draft')::int AS draft,
            COUNT(*) FILTER (WHERE status = 'paused')::int AS paused,
            COUNT(*) FILTER (WHERE status = 'ended')::int AS ended,
            COALESCE((SELECT COUNT(*)::int FROM events ev JOIN experiments ex ON ex.id=ev.experiment_id WHERE ex.workspace_id=$1 AND ev.source=$2), 0) AS total_events,
            COALESCE((SELECT COUNT(DISTINCT user_id)::int FROM events ev JOIN experiments ex ON ex.id=ev.experiment_id WHERE ex.workspace_id=$1 AND ev.source=$2), 0) AS unique_users
        FROM experiments WHERE workspace_id=$1
    `, [workspaceId, source]);
    return result.rows[0];
}

module.exports = {
    create,
    findAll,
    findById,
    updateMetadata,
    updateStatus,
    remove,
    getStats
};
