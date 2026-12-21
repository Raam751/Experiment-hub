const router = require('express').Router();
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');
const { ownedResource } = require('../middlewares/workspace');
const assistant = require('../repositories/assistant.repository');
const metrics = require('../repositories/metrics.repository');
const experiments = require('../repositories/experiment.repository');
const gemini = require('../services/gemini.service');

router.use(authenticate);
router.get('/', (req, res) => res.json({ enabled: gemini.enabled(req.user), mock: gemini.mockMode() }));
router.use(authorize('admin'), (req, res, next) => {
    if (!gemini.enabled(req.user)) return res.status(403).json({ error: 'Gemini is unavailable for this workspace.' });
    // If a preview is still open when the server switches modes, fail closed.
    const { consent, mock, ...input } = req.body || {};
    if (gemini.mockMode() ? mock !== true : consent !== true || mock !== undefined) {
        return res.status(400).json({ error: 'Refresh the assistant and confirm the request.' });
    }
    res.locals.input = input;
    next();
});
router.use(rateLimit({
    skip: () => gemini.mockMode(), windowMs: 60000, limit: 3, keyGenerator: req => String(req.user.workspace_id),
    message: { error: 'Please wait a minute before asking Gemini again.' }
}));
router.param('id', ownedResource);

async function suggest(req, res, task, data) {
    const content = JSON.stringify(data);
    if (content.length > 12000) return res.status(400).json({ error: 'Too much context. Shorten the experiment text.' });
    if (!gemini.safeText(content)) {
        return res.status(400).json({ error: 'Remove links, emails and credentials before sharing.' });
    }
    if (!gemini.mockMode() && !await assistant.reserve(req.user.workspace_id)) {
        return res.status(429).json({ error: 'Daily workspace limit reached. Try again after midnight UTC.' });
    }
    try {
        const suggestion = await gemini.generate(task, data);
        res.json({ suggestion, mock: gemini.mockMode() });
    } catch {
        // Never relay upstream bodies, prompts, credentials or validation dumps.
        res.status(503).json({ error: 'Gemini could not return a valid suggestion. Continue manually or try again later.' });
    }
}

const text = z.string().trim().min(1).max(2000);
const draftInput = z.strictObject({ idea: text.min(8) });
const reviewInput = z.strictObject({
    hypothesis: text, goal: text.max(120), conversion_definition: text,
    mode: z.enum(['fixed', 'adaptive']),
    variants: z.array(z.strictObject({
        name: text.max(255), description: z.string().max(2000), control: z.boolean()
    })).min(2).max(20)
});

router.post('/draft', async (req, res) => {
    const input = draftInput.safeParse(res.locals.input);
    if (!input.success) return res.status(400).json({ error: 'Describe your idea in 8–2000 characters.' });
    await suggest(req, res, 'draft', { idea: input.data.idea });
});

router.post('/review', async (req, res) => {
    const input = reviewInput.safeParse(res.locals.input);
    if (!input.success) return res.status(400).json({ error: 'Provide a hypothesis, goal, conversion definition and experiences to review.' });
    const { hypothesis, goal, conversion_definition, mode, variants } = input.data;
    await suggest(req, res, 'review', { hypothesis, goal, conversion_definition, mode, variants });
});

router.post('/history', async (req, res) => {
    const history = await assistant.history(req.user.workspace_id);
    if (!history.length) return res.status(422).json({ error: 'Finish a test with live exposures for every variant and refresh its results first.' });
    await suggest(req, res, 'history', { past_live_tests: history });
});

router.post('/:id/insights', async (req, res) => {
    if (res.locals.input.source !== 'live') return res.status(400).json({ error: 'Only live results can be shared.' });
    const { hypothesis, goal, mode } = await experiments.findById(req.params.id);
    const rows = await metrics.getMetrics(req.params.id, 'live');
    const variants = rows.map(row => ({
        name: row.variant_name, control: row.is_control,
        exposures: Number(row.exposures), conversions: Number(row.conversions)
    }));
    if (variants.length < 2 || variants.some(v => !v.exposures || v.conversions > v.exposures) ||
        !variants.some(v => v.conversions)) {
        return res.status(422).json({ error: 'Record exposures for all variants and at least one conversion first.' });
    }
    // Do not interpret a different snapshot from the one the admin reviewed.
    if (res.locals.input.snapshot !== JSON.stringify(variants)) {
        return res.status(409).json({ error: 'The results changed. Refresh and review them before continuing.' });
    }
    const rates = variants.map(v => Number((100 * v.conversions / v.exposures).toFixed(2)));
    await suggest(req, res, 'insights', { hypothesis, goal, mode, variants, observed_rate_percent: rates });
});

module.exports = router;
