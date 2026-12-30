// Inspect the exact options passed to pg without opening a network connection.
const tls = require('node:tls');
const original = process.env;

afterEach(() => {
    process.env = original;
    jest.restoreAllMocks();
    jest.resetModules();
});

function options(env) {
    process.env = { DATABASE_URL: 'postgres://localhost/test', ...env };
    return require('../configs/db').pool.options;
}

test('local database stays plaintext when TLS is disabled', () => {
    expect(options({}).ssl).toBe(false);
});

test('TLS verifies peers by default without a custom bundle', () => {
    expect(options({ DATABASE_SSL: 'true' }).ssl).toEqual({ rejectUnauthorized: true });
});

test('the database pool reuses one verified TLS context across new clients', () => {
    const create = jest.spyOn(tls, 'createSecureContext');
    const pem = tls.rootCertificates[0];
    const config = options({ DATABASE_SSL: 'true', DATABASE_SSL_CA: pem.replace(/\n/g, '\\n') });
    const { Client } = require('pg');
    const first = new Client(config).ssl;
    const second = new Client(config).ssl;
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ ca: [...tls.rootCertificates, pem] });
    expect(first.rejectUnauthorized).toBe(true);
    expect(first.secureContext).toBe(create.mock.results[0].value);
    expect(second.secureContext).toBe(first.secureContext);
    expect(first).not.toHaveProperty('ca');
});

test('the pool keeps connections across one-minute scheduler polls and bounds spare clients', () => {
    expect(options({ DATABASE_SSL: 'true' })).toMatchObject({ idleTimeoutMillis: 120_000, max: 5 });
});
