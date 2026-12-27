const express = require('express');
const router = express.Router();
const optimizeController = require('../controllers/optimize.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');

// Routes require authentication and admin role (only admins can trigger traffic shifts)
router.use(authenticate);
router.param('id', require('../middlewares/workspace').ownedResource);

router.patch('/:id/optimizer-schedule', authorize('admin'), optimizeController.setSchedule);

// POST /experiments/:id/optimize
router.post('/:id/optimize', authorize('admin'), require('express-rate-limit')({
    windowMs: 60000, max: 6, keyGenerator: req => String(req.user.workspace_id),
    message: {error:'Optimization limit reached. Please retry in a minute.'}
}), optimizeController.triggerOptimization);

module.exports = router;
