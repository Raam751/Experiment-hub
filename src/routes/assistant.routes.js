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
const regionBlocked = require('../configs/geminiRegions');
const logger = require('../configs/logger');

function access(req) {
    const shared = gemini.shared();
    const mock = gemini.mockMode();
    const blocked = shared && !mock && regionBlocked(req.get('x-vercel-ip-country'));
    const enabled = !blocked && gemini.enabled(req.user);
    return {
        enabled, mock, shared, blocked,
        workspaceLimit: shared && req.user.expires_at ? 3 : 10
    };
}

router.use(authenticate);
router.get('/', (req, res) => res.json(access(req)));
router.use((req, res, next) => {
    const status = access(req);
    if (!status.enabled) return res.status(403).json({ error: status.blocked
        ? 'Free Gemini access is unavailable in this region.' : 'Gemini is unavailable for this workspace.' });
    res.locals.access = status;
    // If a preview is still open when the server switches modes, fail closed.
    const { consent, mock, eligible, ...input } = req.body || {};
    if (status.shared && !status.mock && eligible !== true) {
        return res.status(400).json({ error: 'Confirm eligibility for free Gemini access before sharing.' });
    }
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
    const { shared, mock, workspaceLimit } = res.locals.access;
    if (!mock) {
        const id = req.user.workspace_id;
        const exhausted = shared
            ? await assistant.reserveShared(id, workspaceLimit, gemini.dailyLimit())
            : (await assistant.reserve(id) ? null : 'workspace');
        if (exhausted) return res.status(429).json({ error: exhausted === 'shared'
            ? 'The shared Gemini quota is used up. Try again after midnight UTC or use local tools.'
            : 'Daily workspace limit reached. Try again after midnight UTC or use local tools.' });
    }
    try {
        const suggestion = await gemini.generate(task, data);
        res.json({ suggestion, mock: gemini.mockMode() });
    } catch (error) {
        if (error.providerStatus === 429) {
            return res.status(429).json({ error: 'Google’s Gemini quota is temporarily exhausted. Try again later or use local tools.' });
        }
        logger.warn({ providerStatus: error.providerStatus || null }, 'Gemini suggestion failed');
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

// A viewer can preview a personal idea. Sharing stored workspace information
// and applying or saving a draft remain admin actions.
router.use(authorize('admin'));

router.post('/review', async (req, res) => {
    const input = reviewInput.safeParse(res.locals.input);
    if (!input.success) return res.status(400).json({ error: 'Provide a hypothesis, goal, conversion definition and experiences to review.' });
    const { hypothesis, goal, conversion_definition, mode, variants } = input.data;
    await suggest(req, res, 'review', { hypothesis, goal, conversion_definition, mode, variants });
});

router.post('/history', async (req, res) => {
    if (req.user.expires_at) return res.status(403).json({ error: 'Past live tests require a permanent workspace.' });
    const history = await assistant.history(req.user.workspace_id);
    if (!history.length) return res.status(422).json({ error: 'Finish a test with live exposures for every variant and refresh its results first.' });
    await suggest(req, res, 'history', { past_live_tests: history });
});

router.post('/:id/insights', async (req, res) => {
    const source = req.user.expires_at ? 'demo' : 'live';
    if (res.locals.input.source !== source) return res.status(400).json({ error: 'This dataset cannot be shared from this workspace.' });
    const { hypothesis, goal, mode } = await experiments.findById(req.params.id);
    const rows = await metrics.getMetrics(req.params.id, source);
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
    await suggest(req, res, 'insights', { dataset: source === 'demo' ? 'simulated practice data' : 'live', hypothesis, goal, mode, variants, observed_rate_percent: rates });
});

module.exports = router;
