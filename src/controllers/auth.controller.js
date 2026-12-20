const session = require('../configs/session');
const sessions = require('../services/session.service');
const authService = require('../services/auth.service');

async function demo(req, res) {
    const previous = session.read(req);
    if (await sessions.current(previous)) {
        return res.status(409).json({ error: 'Sign out first or try the demo in a private window.' });
    }
    const guest = await require('../services/guest.service').create();
    const id = await sessions.start(guest.userId, previous);
    res.cookie(session.name, id, session.options);
    res.status(201).json({ experimentId: guest.experimentId });
}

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

    if (!Number.isInteger(userId) || userId === req.user.id || !role) {
        return res.status(400).json({ error: 'Choose another member of this workspace and a role' });
    }

    if (!['admin', 'viewer'].includes(role)) {
        return res.status(400).json({ error: 'Role must be either admin or viewer' });
    }

    const user = await authService.promoteUser(userId, role, req.user.workspace_id);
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

module.exports = { demo, register, login, logout, promote };
