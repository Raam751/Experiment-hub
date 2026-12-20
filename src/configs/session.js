const { parse } = require('cookie');
const { local } = require('./environment');

const origins = new Set((process.env.FRONTEND_URL || '').split(',').map(url => url.trim()).filter(Boolean));
if (local) {
    for (const port of ['', ':5173', ':5174', ':8088']) {
        origins.add('http://localhost' + port);
        origins.add('http://127.0.0.1' + port);
    }
} else {
    for (const origin of origins) {
        if (!origin.startsWith('https://') || new URL(origin).origin !== origin) {
            throw new Error('FRONTEND_URL must contain exact HTTPS origins in production');
        }
    }
}

const crossSite = !local && process.env.SESSION_CROSS_SITE === 'true';
if (crossSite && !origins.size) throw new Error('Cross-site cookies require FRONTEND_URL');

// No Domain, Max-Age or Expires. PostgreSQL enforces the hard expiry, including
// when a browser restores its session cookies after restart.
const name = local ? 'eh_local' : '__Host-eh_session';
const options = {
    httpOnly: true, path: '/', secure: !local,
    sameSite: crossSite ? 'none' : 'strict', partitioned: crossSite
};

function read(req) {
    const value = parse(req.get('Cookie') || '')[name];
    return /^[0-9a-f]{64}$/.test(value || '') ? value : null;
}

module.exports = { origins, name, options, read };
