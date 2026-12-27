const metricsService = require('./metrics.service');
const experimentService = require('./experiment.service');
const runs = require('../repositories/optimizer.repository');
const { invalid, checkFloor } = require('../utils/optimizerPolicy');
const logger = require('../configs/logger');

// pg can return counts as decimal strings. Reject coercions such as null or true.
function validCount(value) {
    if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
    return Number.isSafeInteger(value) && value >= 0;
}

async function triggerOptimization(experimentId, source = 'live', scheduled = false) {
    const experiment = await experimentService.findById(experimentId);
    if (experiment.mode !== 'adaptive' || experiment.status !== 'running')
        throw invalid('Only running adaptive experiments can be optimized');
    const metrics = await metricsService.computeAndGetMetrics(experimentId, source);
    if (metrics.length < 2) throw invalid('At least two variants are required');
    const variants = metrics.map(m => {
        if (!validCount(m.exposures) || !validCount(m.conversions) || Number(m.conversions) > Number(m.exposures))
            throw invalid('Invalid conversion data for optimization');
        return { variant_id: m.variant_id, exposures: Number(m.exposures), conversions: Number(m.conversions) };
    });
    const { min_exposures, min_weight } = experiment;
    checkFloor(variants.length, min_weight);
    const ready = variants.every(v => v.exposures >= min_exposures);
    if (!ready && !scheduled)
        throw invalid(`Each variant needs at least ${min_exposures} unique ${source} exposures before optimization`);
    const total = variants.reduce((sum, v) => sum + v.exposures + v.conversions, 0);
    const { runId, skipped } = await runs.claim(experimentId, source, scheduled, total, ready);
    if (skipped) {
        if (scheduled) return { skipped };
        throw invalid('Collect new exposures or conversions before optimizing again', 409);
    }
    const payload = { experiment_id: Number(experimentId), run_id: runId, min_exposures, min_weight, variants };
    const banditUrl = process.env.BANDIT_SERVICE_URL || 'http://localhost:8000';
    try {
        const response = await fetch(banditUrl + '/optimize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-API-Key': process.env.BANDIT_API_KEY || 'internal-service-key' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(80000)
        });
        if (!response.ok) throw new Error('Optimizer returned HTTP ' + response.status);
        return await response.json();
    } catch (err) {
        await runs.fail(experimentId, runId);
        logger.warn({ experimentId, message: err.message }, 'Optimizer request failed');
        throw invalid('Optimizer unavailable. Refresh the experiment and try again.', 502);
    }
}

module.exports = { triggerOptimization };
