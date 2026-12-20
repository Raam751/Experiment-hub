const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const { authorize } = require('../middlewares/role.middleware');

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    skipSuccessfulRequests: true,
    message: { error: 'Too many login attempts. Please try again in 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false,
});

const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: { error: 'Too many registration attempts. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

if (process.env.DISABLE_REGISTRATION !== 'true') {
    router.post('/register', registerLimiter, authController.register);
}
if ((process.env.DISABLE_DEMO ?? process.env.DISABLE_REGISTRATION) !== 'true') {
    router.post('/demo', rateLimit({
        windowMs: 15 * 60 * 1000, max: 10,
        message: {error:'Demo limit reached. Please try again in 15 minutes.'}
    }), authController.demo);
}
router.post('/login', loginLimiter, authController.login);
router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));
router.post('/logout', authController.logout);
router.post('/promote', authenticate, authorize('admin'), authController.promote);

module.exports = router;
