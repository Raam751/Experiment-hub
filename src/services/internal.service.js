const db = require('../configs/db');
const cacheService = require('./cache.service');
const experimentService = require('./experiment.service');

/**
 * Updates weights for multiple variants in a single transaction.
 * Bypasses the "draft-only" restriction because this is called by the bandit
 * service to optimize running experiments.
 * 
 * weightsDict: { "variantId1": newWeight1, "variantId2": newWeight2 }
 */
async function updateVariantWeights(experimentId, weightsDict, runId) {
    // 1. Verify experiment exists and is running
    const experiment = await experimentService.findById(experimentId);
    if (experiment.status !== 'running' || experiment.mode !== 'adaptive') {
        const error = new Error('Can only optimize weights for running experiments');
        error.status = 400;
        throw error;
    }

    if (!weightsDict || Array.isArray(weightsDict) || typeof weightsDict !== 'object' ||
        Object.values(weightsDict).some(w => !Number.isInteger(w) || w < 0 || w > 100)) {
        const error = new Error('Weights must be integers between 0 and 100');
        error.status = 400;
        throw error;
    }

    // 2. Validate weights sum to 100
    const totalWeight = Object.values(weightsDict).reduce((sum, weight) => sum + weight, 0);
    if (totalWeight !== 100) {
        const error = new Error(`Weights must sum to 100, got ${totalWeight}`);
        error.status = 400;
        throw error;
    }

    if (typeof runId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(runId)) {
        throw Object.assign(new Error('An active optimization run is required'), { status: 400 });
    }
    // 3. Update all weights inside a Postgres transaction
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const locked = await client.query('SELECT status, mode, min_weight FROM experiments WHERE id = $1 FOR UPDATE', [experimentId]);
        if (locked.rows[0]?.status !== 'running' || locked.rows[0]?.mode !== 'adaptive') throw new Error('Experiment is no longer running');
        const run = await client.query(`DELETE FROM optimizer_runs WHERE experiment_id=$1 AND run_id=$2
            AND expires_at > NOW() RETURNING event_count`, [experimentId, runId]);
        if (!run.rowCount) throw new Error('Optimization expired, cancelled or already applied');
        const variants = await client.query('SELECT id FROM variants WHERE experiment_id = $1 FOR UPDATE', [experimentId]);
        if (variants.rows.length !== Object.keys(weightsDict).length ||
            variants.rows.some(v => !Object.hasOwn(weightsDict, String(v.id)))) {
            throw new Error('Provide weights for every variant in the experiment');
        }
        
        if (Object.values(weightsDict).some(w => w < locked.rows[0].min_weight))
            throw new Error('Allocation violates the minimum traffic share');
        for (const [variantId, weight] of Object.entries(weightsDict)) {
            await client.query(
                'UPDATE variants SET weight = $1, updated_at = NOW() WHERE id = $2',
                [weight, variantId]
            );
        }
        
        await client.query(`UPDATE experiments SET last_optimized_at=NOW(), last_optimizer_events=$2,
            optimizer_state='updated' WHERE id=$1`, [experimentId, run.rows[0].event_count]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        const logger = require('../configs/logger');
        logger.error({ err: e, experimentId }, 'Transaction failed during weight update');
        const error = new Error(e.message || 'Failed to update weights');
        error.status = 400;
        throw error;
    } finally {
        client.release();
    }

    // 4. Invalidate the cache for this experiment so the next assignment 
    // uses the newly optimized weights
    await cacheService.invalidate(experimentId);

    return { message: 'Weights optimized successfully' };
}

module.exports = {
    updateVariantWeights
};
