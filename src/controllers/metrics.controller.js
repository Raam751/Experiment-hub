const metricsService = require('../services/metrics.service');

async function getMetrics(req, res) {
    const experimentId = req.params.id;
    const { compute, source = 'live' } = req.query;
    if (!['live', 'demo', 'legacy'].includes(source)) return res.status(400).json({ error: 'Invalid metrics source' });

    // If '?compute=true' is passed, force real-time recomputation from raw events
    if (compute === 'true') {
        const metrics = await metricsService.computeAndGetMetrics(experimentId, source);
        return res.json({
            message: 'Metrics re-computed successfully',
            data: metrics
        });
    }

    // Otherwise, return the latest pre-computed snapshot
    const metrics = await metricsService.getLatestMetrics(experimentId, source);
    res.json({
        data: metrics
    });
}

module.exports = {
    getMetrics
};
