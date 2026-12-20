const express = require('express');
const router = express.Router();
const simulateController = require('../controllers/simulate.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');

router.use(authenticate);
router.param('id', require('../middlewares/workspace').ownedResource);

router.post('/:id/simulate', authorize('admin'), require('express-rate-limit')({
    windowMs: 60000, max: 5, keyGenerator: req => String(req.user.workspace_id),
    message: {error:'Simulation limit reached. Please retry in a minute.'}
}), simulateController.simulate);

module.exports = router;
