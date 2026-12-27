const db = require('../configs/db');
const { pin } = require('../repositories/assignment.repository');
const { hashToBucket, assignBucketToVariant } = require('./assignment.service');
function invalid(message) { const error = new Error(message); error.status = 400; return error; }

async function interact(experimentId, userId, type, expectedVariant) {
    if (typeof userId !== 'string' || !userId.trim() || userId.length > 255) throw invalid('A visitor ID is required');
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const exp = await client.query('SELECT * FROM experiments WHERE id=$1 FOR SHARE', [experimentId]);
        const experiment = exp.rows[0];
        if (!experiment || !['draft','running'].includes(experiment.status)) throw invalid('Try the demo while the experiment is draft or running');
        const vars = await client.query('SELECT * FROM variants WHERE experiment_id=$1 ORDER BY created_at,id', [experimentId]);
        if (vars.rows.length < 2 || vars.rows.reduce((s,v) => s+v.weight,0) !== 100) throw invalid('Configure two or more variants totaling 100% first');
        const existing = await client.query("SELECT variant_id FROM events WHERE experiment_id=$1 AND user_id=$2 AND type='exposure' AND source='demo' ORDER BY id LIMIT 1", [experimentId,userId]);
        if (type === 'conversion' && !existing.rows.length) throw invalid('Render the demo experience and record exposure before completing its goal');
        const bucket = hashToBucket(experimentId, userId);
        let variantId = existing.rows[0]?.variant_id ?? assignBucketToVariant(bucket, vars.rows).id;
        if (experiment.mode === 'adaptive') variantId = await pin(client, experimentId, 'demo', userId, variantId);
        const variant = vars.rows.find(v => v.id === variantId);
        if (!variant) throw invalid('This demo visitor used a deleted variant; start a new visitor');
        if (expectedVariant !== undefined && expectedVariant !== variant.id) throw invalid('Allocation changed before exposure; enter as a new visitor');
        if (type !== 'assignment') await client.query(`INSERT INTO events (experiment_id,variant_id,user_id,type,source)
            VALUES ($1,$2,$3,$4,'demo') ON CONFLICT DO NOTHING`, [experimentId, variant.id, userId, type]);
        await client.query('COMMIT');
        return { experimentId: experiment.id, userId, variant, bucket, source: 'demo', goal: experiment.goal };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}
module.exports = { interact };
