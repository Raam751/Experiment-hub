const crypto = require('crypto');

function timingSafeCompare(a, b) {
    if (!a || !b) return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function requireApiKey(req, res, next) {
    const apiKey = req.header('X-API-Key');
    const validKey = process.env.BANDIT_API_KEY;

    if (!timingSafeCompare(apiKey, validKey)) {
        return res.status(403).json({ error: 'Forbidden: Invalid or missing API Key' });
    }

    next();
}

const db = require('../configs/db');
const { local } = require('../configs/environment');
const { digest } = require('../services/keys.service');

async function requireRuntimeApiKey(req, res, next) {
    const key = req.get('X-API-Key');
    const legacy = process.env.RUNTIME_API_KEY;
    const useOriginal = timingSafeCompare(key, legacy) || (local && !legacy && !key);
    // An original installation can keep its integration until its first rotation.
    const result = useOriginal
        ? await db.query('SELECT id FROM workspaces WHERE id=1 AND legacy_runtime')
        : key && await db.query('SELECT id FROM workspaces WHERE key_digest=$1 AND expires_at IS NULL', [digest(key)]);
    if (!result?.rowCount) return res.status(403).json({ error: 'Missing or invalid workspace key' });
    req.workspaceId = result.rows[0].id;
    if (req.params.id !== undefined) {
        const id = req.params.id;
        if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647 ||
            !(await db.query('SELECT 1 FROM experiments WHERE id=$1 AND workspace_id=$2', [id, req.workspaceId])).rowCount) {
            return res.status(404).json({ error: 'Experiment not found' });
        }
    }
    next();
}

module.exports = {
    requireApiKey,
    requireRuntimeApiKey
};
