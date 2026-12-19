const express = require('express');
require('express-async-errors');    // Must be required right after express
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const app = express();

// Configure only the known proxy hop count in deployments behind a proxy.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Middleware
const allowedOrigins = [
    'http://localhost',
    'http://localhost:5173',
    'http://localhost:5174',
    'https://enterprise-feature-flag-bayesian-ex.vercel.app',
    ...(process.env.FRONTEND_URL || '').split(',').map(url => url.trim())
].filter(Boolean);

const corsOptions = {
    origin: function (origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(null, false);
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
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
        await require('./configs/db').query('SELECT 1 FROM users LIMIT 1');
        res.json({ status: 'ready' });
    } catch {
        res.status(503).json({ status: 'unavailable', dependency: 'database' });
    }
});

// Routes — ORDER MATTERS! Unauthenticated/API-key routes first.
app.use('/auth', require('./routes/auth.routes'));
app.use('/', require('./routes/runtime.routes'));       // No JWT — assign + events
app.use('/internal', require('./routes/internal.routes')); // API key — bandit callback
app.use('/experiments', require('./routes/experiment.routes'));
app.use('/experiments', require('./routes/metrics.routes'));
app.use('/experiments', require('./routes/optimize.routes'));
app.use('/experiments', require('./routes/simulate.routes'));
app.use('/', require('./routes/variant.routes'));

const logger = require('./configs/logger');

app.use((err, req, res, next) => {
    logger.error({ err, path: req.path, method: req.method }, err.message);
    res.status(err.status || 500).json({
        error: {
            message: err.message || 'Internal Server Error',
        }
    });
});

// handling 404 error
app.use((req, res, next) => {
    res.status(404).json({ error: 'Not Found' });
});


module.exports = app;


