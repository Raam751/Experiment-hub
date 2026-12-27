const experimentService = require('../services/experiment.service');

async function create(req, res) {
    const { name, description } = req.body;
    const createdBy = req.user.id; // from auth middleware

    const experiment = await experimentService.create(name, description, createdBy, req.body, Boolean(req.user.expires_at));
    res.status(201).json(experiment);
}

async function findAll(req, res) {
    const { status, limit, offset } = req.query;

    const experiments = await experimentService.findAll({
        workspaceId: req.user.workspace_id,
        status,
        limit: limit ? parseInt(limit) : undefined,
        offset: offset ? parseInt(offset) : undefined
    });

    res.json(experiments);
}

async function findById(req, res) {
    const experiment = await experimentService.findById(req.params.id);
    res.json(experiment);
}

async function updateMetadata(req, res) {
    const { name, description } = req.body;
    const experiment = await experimentService.updateMetadata(req.params.id, { name, description });
    res.json(experiment);
}

async function updateStatus(req, res) {
    const { status } = req.body;

    if (!status) {
        return res.status(400).json({ error: 'Status is required' });
    }

    const experiment = await experimentService.updateStatus(req.params.id, status);
    res.json(experiment);
}

async function remove(req, res) {
    await experimentService.remove(req.params.id);
    res.status(204).send();
}

async function getStats(req, res) {
    const experimentRepo = require('../repositories/experiment.repository');
    const stats = await experimentRepo.getStats(req.user.workspace_id, req.user.expires_at ? 'demo' : 'live');
    res.json(stats);
}

module.exports = {
    create,
    findAll,
    findById,
    updateMetadata,
    updateStatus,
    remove,
    getStats
};
