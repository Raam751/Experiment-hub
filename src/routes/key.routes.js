const router = require('express').Router();
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');
const keys = require('../services/keys.service');

router.use(authenticate, authorize('admin'), (req, res, next) => {
    if (req.user.expires_at) return res.status(403).json({error:'Create a permanent workspace to use the SDK.'});
    next();
});
router.get('/', async (req,res) => res.json(await keys.status(req.user.workspace_id)));
router.post('/', async (req,res) => res.json(await keys.change(req.user.workspace_id, false)));
router.delete('/', async (req,res) => res.json(await keys.change(req.user.workspace_id, true)));
module.exports = router;
