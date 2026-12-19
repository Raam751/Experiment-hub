const assignmentService = require('./assignment.service');
const variantRepository = require('../repositories/variant.repository');
const { randomUUID } = require('crypto');
const eventRepository = require('../repositories/event.repository');
const metricsRepository = require('../repositories/metrics.repository');
const experimentService = require('./experiment.service');

async function simulateTraffic(experimentId, userCount, conversionRates = {}) {
    const experiment = await experimentService.findById(experimentId);
    if (!['draft', 'running'].includes(experiment.status)) {
        const error = new Error('Demo traffic is available for draft or running experiments');
        error.status = 400;
        throw error;
    }

    const variants = await variantRepository.findByExperimentId(experimentId);
    if (variants.length < 2 || variants.reduce((sum,v) => sum + v.weight, 0) !== 100) {
        const error = new Error('Configure at least two variants totaling 100% before trying the demo'); error.status = 400; throw error;
    }
    const runId = randomUUID();
    const events = [];
    const stats = {};

    for (let i = 0; i < userCount; i++) {
        const userId = `sim_${runId}_${i}`;
        const assignment = { variant: assignmentService.assignBucketToVariant(assignmentService.hashToBucket(experimentId, userId), variants) };
        const variantId = assignment.variant.id;

        if (!stats[variantId]) {
            stats[variantId] = { name: assignment.variant.name, exposures: 0, conversions: 0 };
        }

        events.push({
            experiment_id: experimentId,
            variant_id: variantId,
            user_id: userId,
            type: 'exposure'
        });
        stats[variantId].exposures++;

        const rate = conversionRates[variantId] !== undefined
            ? conversionRates[variantId]
            : Math.random() * 0.3;

        if (Math.random() < rate) {
            events.push({
                experiment_id: experimentId,
                variant_id: variantId,
                user_id: userId,
                type: 'conversion'
            });
            stats[variantId].conversions++;
        }
    }

    const BATCH_SIZE = 500;
    for (let i = 0; i < events.length; i += BATCH_SIZE) {
        const batch = events.slice(i, i + BATCH_SIZE);
        await eventRepository.createBatch(batch, 'demo');
    }

    await metricsRepository.computeMetrics(experimentId, 'demo');

    return {
        usersSimulated: userCount,
        eventsGenerated: events.length,
        perVariant: stats
    };
}

module.exports = { simulateTraffic };
