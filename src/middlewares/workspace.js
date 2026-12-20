const db = require('../configs/db');

// IDs are global and immutable. Authorize them before any handler or cache lookup.
async function ownedResource(req, res, next, value, param) {
    const sql = param === 'variantId'
        ? 'SELECT 1 FROM variants v JOIN experiments e ON e.id=v.experiment_id WHERE v.id=$1 AND e.workspace_id=$2'
        : 'SELECT 1 FROM experiments WHERE id=$1 AND workspace_id=$2';
    if (!/^[1-9]\d*$/.test(value) || Number(value) > 2147483647 ||
        !(await db.query(sql, [value, req.user.workspace_id])).rowCount) {
        return res.status(404).json({ error: 'Resource not found' });
    }
    next();
}
module.exports = { ownedResource };
