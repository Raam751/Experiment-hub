const express = require('express');
require('express-async-errors');    // Must be required right after express
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const app = express();

// Configure only the known proxy hop count in deployments behind a proxy.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Middleware
app.use(require('./configs/datadog').middleware);
const sentry = require('./configs/sentry');
const { origins } = require('./configs/session');
const corsOptions = {
    origin: function (origin, callback) {
        if (!origin || origins.has(origin)) {
            callback(null, true);
        } else {
            callback(null, false);
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-ExperimentHub-Request', 'X-API-Key'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
app.use(express.json());
// Omit query strings (which can contain visitor identifiers) in hosted logs.
morgan.token('route-path', req => req.path);
app.use(morgan(process.env.NODE_ENV === 'production'
    ? ':method :route-path :status :response-time ms'
    : 'dev'));

// Routes

app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Readiness checks persistence; /health remains a lightweight liveness check.
app.get('/ready', async (req, res) => {
    try {
        await require('./configs/db').query('SELECT 1 FROM workspaces LIMIT 1');
        res.json({ status: 'ready' });
    } catch (error) {
        sentry.capture(error);
        res.status(503).json({ status: 'unavailable', dependency: 'database' });
    }
});

// Machine integrations authenticate independently of dashboard cookies.
app.use('/', require('./routes/runtime.routes'));
app.use('/internal', require('./routes/internal.routes'));
app.use(require('./middlewares/auth.middleware').dashboardRequests);
app.use('/auth', require('./routes/auth.routes'));
app.use('/assistant', require('./routes/assistant.routes'));
app.use('/workspace/key', require('./routes/key.routes'));
app.use('/experiments', require('./routes/experiment.routes'));
app.use('/experiments', require('./routes/metrics.routes'));
app.use('/experiments', require('./routes/optimize.routes'));
app.use('/experiments', require('./routes/simulate.routes'));
app.use('/', require('./routes/variant.routes'));

const logger = require('./configs/logger');

app.use((err, req, res, next) => {
    const status = err.status || 500;
    // Body parser errors can include credentials. Never log request bodies.
    if (status >= 500) {
        sentry.capture(err);
        logger.error({ path: req.path, method: req.method, code: err.code }, 'Request failed');
    }
    const message = err.type === 'entity.parse.failed' ? 'Invalid JSON' : err.message;
    res.status(status).json({ error: { message: status >= 500 ? 'Internal Server Error' : message } });
});

// handling 404 error
app.use((req, res, next) => {
    res.status(404).json({ error: 'Not Found' });
});


module.exports = app;


