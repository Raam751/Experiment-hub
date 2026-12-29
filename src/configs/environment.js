// Opt in to local demo behavior. Never allow it on a hosted service.
const local = ['development', 'test'].includes(process.env.NODE_ENV)
    && !process.env.RENDER && !process.env.RENDER_SERVICE_ID && !process.env.DYNO;

const demoEmail = 'admin@experiment.io';
function blockedAccount(email) {
    return !local && typeof email === 'string' && email.trim().toLowerCase() === demoEmail;
}

module.exports = { local, blockedAccount };
