// Only report exception categories and code locations. Exception messages can contain
// SQL parameters, Gemini prompts, upstream responses or customer data.
const logger = require('./logger');
let sdk;

function sanitize(event) {
    const exception = event.exception?.values?.at(-1);
    if (!exception) return null;
    const frames = (exception.stacktrace?.frames || []).slice(-30).map(frame => ({
        filename: frame.filename?.split('/').pop(),
        lineno: frame.lineno, colno: frame.colno, in_app: frame.in_app
    }));
    const type = ['TypeError', 'SyntaxError', 'RangeError', 'ReferenceError'].includes(exception.type)
        ? exception.type : 'Error';
    return {
        event_id: event.event_id, timestamp: event.timestamp, platform: 'node',
        environment: event.environment, release: event.release, level: event.level,
        tags: { service: 'experimenthub-api' },
        exception: { values: [{ type, value: 'API failure', stacktrace: { frames } }] }
    };
}

function start() {
    const dsn = process.env.SENTRY_DSN?.trim();
    if (!dsn) return;
    try {
        const sentry = require('@sentry/node');
        sentry.init({
            dsn, environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
            defaultIntegrations: false, integrations: [sentry.onUncaughtExceptionIntegration()],
            sendDefaultPii: false, sendClientReports: false,
            maxBreadcrumbs: 0, beforeSend: sanitize
        });
        sdk = sentry;
    } catch {
        logger.warn('Sentry unavailable. Check SENTRY_DSN.');
    }
}

function capture(error) {
    try { sdk?.captureException(error); }
    catch { logger.warn('Sentry capture failed'); }
}

async function close() {
    if (sdk) await sdk.close(2000).catch(() => false);
}

module.exports = { start, capture, close, sanitize };
