const session = require('../configs/session');
const sessions = require('../services/session.service');
const authService = require('../services/auth.service');

async function register(req, res) {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await authService.register(email, password);

    res.status(201).json({
        message: 'User registered successfully',
        user
    });
}

async function promote(req, res) {
    const { userId, role } = req.body || {};

    if (!userId || !role) {
        return res.status(400).json({ error: 'userId and role are required' });
    }

    if (!['admin', 'viewer'].includes(role)) {
        return res.status(400).json({ error: 'Role must be either admin or viewer' });
    }

    const user = await authService.promoteUser(userId, role);
    res.json({ message: 'Role updated successfully', user });
}

async function login(req, res) {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await authService.login(email, password);
    const id = await sessions.start(user.id, session.read(req));
    res.cookie(session.name, id, session.options);
    res.json({ user });
}

async function logout(req, res) {
    await sessions.end(session.read(req));
    res.clearCookie(session.name, session.options);
    res.sendStatus(204);
}

module.exports = { register, login, logout, promote };
