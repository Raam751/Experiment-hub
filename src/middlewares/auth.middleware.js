const session = require('../configs/session');
const sessions = require('../services/session.service');

function dashboardRequests(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    // An HTML form cannot add this header. Cross-origin scripts need a
    // successful preflight from an explicitly configured dashboard.
    if (origin && req.get('Sec-Fetch-Site') !== 'same-origin' && !session.origins.has(origin)) {
        return res.status(403).json({ error: 'Untrusted dashboard origin' });
    }
    if ((session.read(req) || !['GET', 'HEAD'].includes(req.method)) &&
        req.get('X-ExperimentHub-Request') !== '1') {
        return res.status(403).json({ error: 'Missing dashboard request header' });
    }
    next();
}

async function authenticate(req, res, next) {
    // Several experiment subrouters can match a single request.
    if (!req.user) req.user = await sessions.current(session.read(req));
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    next();
}

module.exports = { authenticate, dashboardRequests };
