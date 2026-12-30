const { Pool } = require('pg');
const { createSecureContext, rootCertificates } = require('node:tls');
const logger = require('./logger');

// Docker and local PostgreSQL do not enable TLS by default. Cloud providers
// can opt in explicitly; URL sslmode parameters are also honored by pg.
const needsSSL = process.env.DATABASE_SSL === 'true';

// Parse the provider bundle and public roots once per pool. Passing the CA list
// to every handshake rebuilds a native certificate store on each reconnect.
const extraCA = process.env.DATABASE_SSL_CA?.trim().replace(/\\n/g, '\n');
const ssl = needsSSL && {
    rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false',
    ...(extraCA && { secureContext: createSecureContext({ ca: [...rootCertificates, extraCA] }) }),
};

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl,
    max: needsSSL ? 5 : 10,
    // Allow the cleanup and optimization jobs to reuse connections between 60s polls.
    idleTimeoutMillis: 120_000,
    connectionTimeoutMillis: 10000,
});

pool.on('connect', () => {
    logger.info('Connected to PostgreSQL');
});

pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected PostgreSQL pool error');
});

module.exports = {
    query: (text, params) => pool.query(text, params),
    pool,
};

