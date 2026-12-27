const db = require('../configs/db');
const { pin } = require('../repositories/assignment.repository');
function badRequest(message) { const error = new Error(message); error.status = 400; return error; }

async function logEvents(input, workspaceId) {
    const events = Array.isArray(input) ? input : [input];
    if (!events.length || events.length > 500) throw badRequest('Send between 1 and 500 events');
    for (const e of events) {
        if (!e || !Number.isInteger(e.experiment_id) || !Number.isInteger(e.variant_id) ||
            typeof e.user_id !== 'string' || !e.user_id.trim() || e.user_id.length > 255 ||
            !['exposure', 'conversion'].includes(e.type)) {
            throw badRequest('Each event needs integer experiment_id and variant_id, a user_id, and exposure or conversion type');
        }
        if (e.source !== undefined && e.source !== 'live') throw badRequest('Runtime events must be live; use the authenticated demo endpoints for demos');
    }
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const rows = [];
        // Stable lock order avoids deadlocks for batches spanning experiments.
        const ids = [...new Set(events.map(e => e.experiment_id))].sort((a,b) => a-b);
        const adaptive = new Set();
        for (const id of ids) {
            const result = await client.query('SELECT status,mode FROM experiments WHERE id=$1 AND workspace_id=$2 FOR SHARE', [id, workspaceId]);
            if (result.rows[0]?.mode === 'adaptive') adaptive.add(id);
            if (result.rows[0]?.status !== 'running') throw badRequest('Live events require a running experiment');
        }
        // Exposures precede conversions even if an SDK batches them out of order.
        const ordered = [...events].sort((a,b) => Number(a.type === 'conversion') - Number(b.type === 'conversion')
            || a.experiment_id - b.experiment_id || (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0));
        for (const e of ordered) {
            const variant = await client.query('SELECT id FROM variants WHERE id=$1 AND experiment_id=$2', [e.variant_id, e.experiment_id]);
            if (!variant.rows.length) throw badRequest('Variant does not belong to this experiment');
            if (e.type === 'exposure' && adaptive.has(e.experiment_id)) {
                // Direct integrations may send the exposure as the first record.
                const assigned = await pin(client, e.experiment_id, 'live', e.user_id, e.variant_id);
                if (assigned !== e.variant_id) throw badRequest('Exposure must match the original assignment');
            }
            if (e.type === 'conversion') {
                const exposure = await client.query("SELECT id FROM events WHERE experiment_id=$1 AND variant_id=$2 AND user_id=$3 AND type='exposure' AND source='live' LIMIT 1", [e.experiment_id,e.variant_id,e.user_id]);
                if (!exposure.rows.length) throw badRequest('Record exposure before conversion for the same visitor and variant');
            }
            const result = await client.query(`INSERT INTO events (experiment_id,variant_id,user_id,type,source)
                VALUES ($1,$2,$3,$4,'live') ON CONFLICT DO NOTHING RETURNING *`, [e.experiment_id,e.variant_id,e.user_id,e.type]);
            rows.push(...result.rows);
        }
        await client.query('COMMIT');
        return { accepted: events.length, inserted: rows.length, duplicates: events.length - rows.length };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}
module.exports = { logEvents };
