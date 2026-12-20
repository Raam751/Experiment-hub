const { createHash, randomBytes } = require('node:crypto');
const db = require('../configs/db');
const { blockedAccount } = require('../configs/environment');

function digest(id) {
    return createHash('sha256').update(id).digest('hex');
}

const expired = "last_seen <= NOW() - INTERVAL '30 minutes' OR created_at <= NOW() - INTERVAL '8 hours'";

async function start(userId, previous) {
    const id = randomBytes(32).toString('hex');
    // Rotate the previous session and prune expired rows atomically.
    await db.query(`
        WITH removed AS (
            DELETE FROM dashboard_sessions WHERE digest = $1 OR ${expired}
        )
        INSERT INTO dashboard_sessions (digest, user_id) VALUES ($2, $3)
    `, [previous ? digest(previous) : null, digest(id), userId]);
    return id;
}

async function current(id) {
    if (!id) return null;
    const result = await db.query(`
        WITH active AS (
            UPDATE dashboard_sessions SET last_seen = NOW()
            WHERE digest = $1 AND NOT (${expired})
            RETURNING user_id
        )
        SELECT u.id, u.email, u.role, u.workspace_id, w.expires_at
        FROM users u JOIN active ON u.id = active.user_id
        JOIN workspaces w ON w.id=u.workspace_id
        WHERE w.expires_at IS NULL OR w.expires_at > NOW()
    `, [digest(id)]);
    const user = result.rows[0];
    return user && !blockedAccount(user.email) ? user : null;
}

async function end(id) {
    if (id) await db.query('DELETE FROM dashboard_sessions WHERE digest = $1', [digest(id)]);
}

module.exports = { start, current, end };
