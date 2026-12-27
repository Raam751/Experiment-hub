const optimizeService = require('../services/optimize.service');
const { checkInterval } = require('../utils/optimizerPolicy');
const runs = require('../repositories/optimizer.repository');

async function setSchedule(req, res) {
    const minutes = req.body.optimizer_interval_minutes;
    checkInterval(minutes);
    res.json(await runs.setSchedule(req.params.id, minutes));
}

async function triggerOptimization(req, res) {
    const experimentId = req.params.id;
    const result = await optimizeService.triggerOptimization(experimentId, req.user.expires_at ? 'demo' : 'live');
    res.json({
        message: 'Optimization ran successfully',
        data: result
    });
}

module.exports = {
    setSchedule,
    triggerOptimization
};
