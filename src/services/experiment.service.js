const experimentRepository = require('../repositories/experiment.repository');
const variantRepository = require('../repositories/variant.repository');
const { canTransition, getAllowedTransitions } = require('../utils/stateMachine');
const cacheService = require('./cache.service');

const { policy, checkFloor, invalid } = require('../utils/optimizerPolicy');

async function create(name, description, createdBy, options = {}, guest = false) {
    if (typeof name !== 'string' || !name.trim() || name.length > 255) {
        const error = new Error('Experiment name is required');
        error.status = 400;
        throw error;
    }

    const { hypothesis = description || '', goal = 'Goal completed', mode = 'fixed', demo_template = 'generic', conversion_definition = '',
        variants = [{ name: 'Control', weight: 50, is_control: true }, { name: 'Treatment', weight: 50, is_control: false }] } = options;
    if (typeof hypothesis !== 'string' || !hypothesis.trim() || hypothesis.length > 2000 ||
        typeof goal !== 'string' || !goal.trim() || goal.length > 120 || !['fixed', 'adaptive'].includes(mode) || !['generic', 'checkout', 'homepage'].includes(demo_template) ||
        !Array.isArray(variants) || variants.length !== 2 || variants.some(v => !v || typeof v.name !== 'string' || !v.name.trim() || v.name.length > 255) ||
        variants[0].name.trim() === variants[1].name.trim()) {
        const error = new Error('Provide a hypothesis, a conversion goal, a valid mode, and two different variant labels');
        error.status = 400; throw error;
    }
    if (typeof conversion_definition !== 'string' || conversion_definition.length > 2000 || variants.some(v =>
        (v.description !== undefined && (typeof v.description !== 'string' || v.description.length > 2000)) ||
        (v.implementation_key !== undefined && (typeof v.implementation_key !== 'string' || !/^[a-zA-Z0-9_-]{0,120}$/.test(v.implementation_key))))) {
        const error = new Error('Use a conversion definition and experience descriptions up to 2000 characters, and mapping keys containing letters, numbers, underscores or hyphens'); error.status=400; throw error;
    }
    if (variants[0].implementation_key && variants[0].implementation_key === variants[1].implementation_key) {
        const error = new Error('Developer mapping keys must be different'); error.status=400; throw error;
    }
    // Guided setup always starts with a balanced allocation and one control.
    const initial = variants.map((v, i) => ({ name: v.name.trim(), description: (v.description || '').trim(), implementation_key: v.implementation_key || '', weight: 50, is_control: i === 0 }));
    const optimizer = mode === 'adaptive' ? policy(options, guest) : {};
    return await experimentRepository.create(name.trim(), description, createdBy, { hypothesis: hypothesis.trim(), goal: goal.trim(), mode, demo_template, conversion_definition: conversion_definition.trim(), variants: initial, ...optimizer });
}

async function findAll(filters) {
    return await experimentRepository.findAll(filters);
}

async function findById(id) {
    const experiment = await experimentRepository.findById(id);
    if (!experiment) {
        const error = new Error('Experiment not found');
        error.status = 404;
        throw error;
    }
    return experiment;
}

async function updateMetadata(id, updates) {
    // Only allow metadata updates on draft experiments
    const experiment = await findById(id); // throws 404 if not found

    if (experiment.status !== 'draft') {
        const error = new Error('Can only edit metadata of draft experiments');
        error.status = 400;
        throw error;
    }

    const updated = await experimentRepository.updateMetadata(id, updates);
    await cacheService.invalidate(id);
    return updated;
}

async function updateStatus(id, newStatus) {
    const experiment = await findById(id);

    if (!canTransition(experiment.status, newStatus)) {
        const allowed = getAllowedTransitions(experiment.status);
        const error = new Error(
            `Cannot transition from '${experiment.status}' to '${newStatus}'. ` +
            `Allowed transitions: [${allowed.join(', ')}]`
        );
        error.status = 400;
        throw error;
    }

    if (experiment.status === 'draft' && newStatus === 'running') {
        const variants = await variantRepository.findByExperimentId(id);
        if (variants.length < 2) {
            const error = new Error('Experiment needs at least 2 variants before it can be started');
            error.status = 400;
            throw error;
        }

        if (variants.filter(v => v.is_control).length !== 1) {
            const error = new Error('Choose exactly one control variant before starting'); error.status=400; throw error;
        }
        if (experiment.mode === 'adaptive') {
            checkFloor(variants.length, experiment.min_weight);
            if (variants.some(v => v.weight < experiment.min_weight))
                throw invalid(`Start each variant with at least ${experiment.min_weight}% of traffic`);
        }
        const weightSum = await variantRepository.getSumOfWeights(id);
        if (weightSum !== 100) {
            const error = new Error(
                `Variant weights must sum to exactly 100 before starting. Current total: ${weightSum}`
            );
            error.status = 400;
            throw error;
        }
    }

    const updated = await experimentRepository.updateStatus(id, newStatus);
    await cacheService.invalidate(id);
    return updated;
}

async function remove(id) {
    const experiment = await findById(id); // throws 404 if not found

    if (experiment.status !== 'draft') {
        const error = new Error('Can only delete draft experiments');
        error.status = 400;
        throw error;
    }

    await cacheService.invalidate(id);
    return await experimentRepository.remove(id);
}

module.exports = {
    create,
    findAll,
    findById,
    updateMetadata,
    updateStatus,
    remove
};
