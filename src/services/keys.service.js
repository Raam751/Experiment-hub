const { randomBytes, createHash } = require('node:crypto');
const db = require('../configs/db');

const digest = key => createHash('sha256').update(key).digest('hex');

async function change(workspaceId, revoke) {
    const key = revoke ? null : 'eh_' + randomBytes(32).toString('base64url');
    const result = await db.query(`
        UPDATE workspaces SET key_digest=$1, key_suffix=$2, legacy_runtime=false
        WHERE id=$3 AND expires_at IS NULL RETURNING key_suffix`,
        [key && digest(key), key && key.slice(-6), workspaceId]);
    if (!result.rowCount) throw Object.assign(new Error('Permanent workspace required'), {status:403});
    return { key, suffix: result.rows[0].key_suffix, legacy: false };
}

async function status(workspaceId) {
    const result = await db.query('SELECT key_suffix, legacy_runtime FROM workspaces WHERE id=$1', [workspaceId]);
    const row = result.rows[0];
    return { suffix: row.key_suffix, legacy: row.legacy_runtime && Boolean(process.env.RUNTIME_API_KEY) };
}

module.exports = { digest, change, status };
