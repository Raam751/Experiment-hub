// Inspect the exact options passed to pg without opening a network connection.
const { rootCertificates } = require('node:tls');
jest.mock('pg', () => ({ Pool: jest.fn(() => ({ on: jest.fn() })) }));
const original = process.env;

afterEach(() => {
    process.env = original;
    jest.resetModules();
});

function options(env) {
    process.env = { DATABASE_URL: 'postgres://localhost/test', ...env };
    require('../configs/db');
    return require('pg').Pool.mock.calls[0][0];
}

test('local database stays plaintext when TLS is disabled', () => {
    expect(options({}).ssl).toBe(false);
});

test('TLS verifies peers by default without a custom bundle', () => {
    expect(options({ DATABASE_SSL: 'true' }).ssl).toEqual({ rejectUnauthorized: true });
});

test('the optional provider CA extends trust only on the database connection', () => {
    const ssl = options({ DATABASE_SSL: 'true', DATABASE_SSL_CA: 'one\\ntwo' }).ssl;
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(ssl.ca).toEqual([...rootCertificates, 'one\ntwo']);
    expect(rootCertificates).not.toContain('one\ntwo');
});
