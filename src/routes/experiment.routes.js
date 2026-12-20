const express = require('express');
const router = express.Router();
const experimentController = require('../controllers/experiment.controller');
const assignmentController = require('../controllers/assignment.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');

// All experiment routes require authentication
router.use(authenticate);
router.param('id', require('../middlewares/workspace').ownedResource);

// POST   /experiments          — admin only
router.post('/', authorize('admin'), experimentController.create);

// GET    /experiments/stats    — admin & viewer
router.get('/stats', experimentController.getStats);

// GET    /experiments          — admin & viewer
router.get('/', experimentController.findAll);

// GET    /experiments/:id      — admin & viewer
router.get('/:id', experimentController.findById);

// PATCH  /experiments/:id      — admin only (metadata: name, description)
router.patch('/:id', authorize('admin'), experimentController.updateMetadata);

// PATCH  /experiments/:id/status — admin only (state machine transition)
router.patch('/:id/status', authorize('admin'), experimentController.updateStatus);

router.patch('/:id/decision', authorize('admin'), async (req, res) => {
    const db = require('../configs/db');
    const { decision } = req.body;
    if (typeof decision !== 'string' || !decision.trim() || decision.length > 2000)
        return res.status(400).json({ error: 'Write a decision between 1 and 2000 characters' });
    const result = await db.query("UPDATE experiments SET decision=$2, updated_at=NOW() WHERE id=$1 AND status='ended' RETURNING *", [req.params.id, decision.trim()]);
    if (!result.rows.length) return res.status(400).json({ error: 'End the experiment before recording a decision' });
    res.json(result.rows[0]);
});

// DELETE /experiments/:id      — admin only (draft experiments only)
router.delete('/:id', authorize('admin'), experimentController.remove);

// Authenticated demo traffic never enters the live dataset.
router.post('/:id/demo/assign', authorize('admin'), async (req,res) => {
    res.json(await require('../services/demo.service').interact(req.params.id, req.body.user_id, 'assignment'));
});
router.post('/:id/demo/exposure', authorize('admin'), async (req,res) => {
    if (!Number.isInteger(req.body.variant_id)) return res.status(400).json({ error: 'variant_id is required' });
    res.json(await require('../services/demo.service').interact(req.params.id, req.body.user_id, 'exposure', req.body.variant_id));
});
router.post('/:id/demo/visit', authorize('admin'), async (req,res) => {
    res.json(await require('../services/demo.service').interact(req.params.id, req.body.user_id, 'exposure'));
});
router.post('/:id/demo/convert', authorize('admin'), async (req,res) => {
    res.json(await require('../services/demo.service').interact(req.params.id, req.body.user_id, 'conversion'));
});

// GET /experiments/:id/assignment-preview?user_id=xxx — admin & viewer
router.get('/:id/assignment-preview', assignmentController.previewAssignment);

module.exports = router;
