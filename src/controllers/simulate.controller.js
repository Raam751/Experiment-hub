const simulateService = require('../services/simulate.service');

async function simulate(req, res) {
    const experimentId = req.params.id;
    const { userCount = 200, conversionRates = {} } = req.body;

    if (!Number.isInteger(userCount) || userCount < 1 || userCount > 10000 || !conversionRates || typeof conversionRates !== 'object' || Array.isArray(conversionRates) || Object.values(conversionRates).some(r => typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r > 1)) {
        return res.status(400).json({ error: 'userCount must be between 1 and 10000' });
    }

    if (req.user.expires_at && userCount > 1000) {
        return res.status(400).json({error:'Simulate up to 1,000 visitors per demo run.'});
    }
    const result = await simulateService.simulateTraffic(
        experimentId,
        userCount,
        conversionRates
    );

    res.json({
        message: `Simulated ${result.usersSimulated} users`,
        data: result
    });
}

module.exports = { simulate };
