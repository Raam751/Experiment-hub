require('dotenv').config();
const sentry = require('./configs/sentry');
const datadog = require('./configs/datadog');
sentry.start();
datadog.start();
const app = require('./app');
const logger = require('./configs/logger');
const { pool } = require('./configs/db');
const redis = require('./configs/redis');

const PORT = process.env.PORT || 3000;

// The Render image serves both the SPA and the API from a single origin.
let handler = app;
if (process.env.DASHBOARD_DIST) {
    const express = require('express');
    const path = require('path');
    const dist = path.resolve(process.env.DASHBOARD_DIST);
    handler = express();
    handler.disable('x-powered-by');
    handler.use('/api', app);
    handler.use(express.static(dist));
    handler.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Verify an optional single-admin restriction without sending a prompt or logging identity.
const restrictedAdmin = process.env.GEMINI_ADMIN_EMAIL?.trim();
const gemini = require('./services/gemini.service');
if (gemini.shared()) {
    if (process.env.GEMINI_API_KEY?.trim() && gemini.dailyLimit()) logger.info('Shared Gemini access configured');
    else logger.warn('Shared Gemini access unavailable. Check provider key and usage limit.');
} else if (restrictedAdmin) {
    pool.query(`SELECT u.email, u.workspace_id, u.role, w.expires_at
                FROM users u JOIN workspaces w ON w.id = u.workspace_id
                WHERE u.email = $1`, [restrictedAdmin])
        .then(({ rows }) => {
            if (rows.length === 1 && gemini.enabled(rows[0])) logger.info('Gemini admin access verified');
            else logger.warn('Gemini admin access unavailable. Check assistant configuration.');
        })
        .catch(() => logger.warn('Could not verify Gemini admin configuration'));
}

const guests = require('./services/guest.service');
const purgeGuests = () => guests.cleanup().catch(error => {
    sentry.capture(error);
    logger.warn('Guest cleanup will retry');
});
purgeGuests();
const cleanupTimer = setInterval(purgeGuests, 60000);
cleanupTimer.unref();
const stopOptimizer = require('./services/optimizerScheduler').start();

const server = handler.listen(PORT, () => {
    logger.info(`Server running on port ${PORT}`);
});

function gracefulShutdown(signal) {
    clearInterval(cleanupTimer);
    stopOptimizer();
    logger.info(`${signal} received. Shutting down gracefully...`);
    server.close(async () => {
        logger.info('HTTP server closed');
        await Promise.allSettled([datadog.close(), sentry.close()]);
        try {
            await pool.end();
            logger.info('PostgreSQL pool drained');
        } catch (err) {
            logger.error({ err }, 'Error closing PostgreSQL pool');
        }
        try {
            if (redis) await redis.quit();
            logger.info('Redis connection closed');
        } catch (err) {
            logger.error({ err }, 'Error closing Redis');
        }
        process.exit(0);
    });

    setTimeout(() => {
        logger.error('Graceful shutdown timed out, forcing exit');
        process.exit(1);
    }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
