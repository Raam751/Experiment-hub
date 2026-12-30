// Mounted beside configs/ by tests/dyno.cjs --tls. Only use the disposable DB.
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const { Pool } = require('pg');
const { pool } = require('./configs/db');

async function probe(disconnect) {
    const client = await pool.connect();
    try {
        assert.equal(client.connection.stream.authorized, true);
        const { rows } = await client.query('SELECT pg_backend_pid() AS pid');
        return rows[0].pid;
    } finally {
        client.release(disconnect);
    }
}

async function checkRejected(connectionString, ssl, code) {
    const candidate = new Pool({ connectionString, ssl });
    try {
        await assert.rejects(candidate.query('SELECT 1'), { code });
    } finally {
        await candidate.end();
    }
}

async function run() {
    const url = new URL(process.env.DATABASE_URL);
    assert.match(url.hostname, /^eh-[a-f0-9-]+-db$/);
    await checkRejected(url.href, { rejectUnauthorized: true }, 'DEPTH_ZERO_SELF_SIGNED_CERT');
    url.hostname = 'wrong-host';
    await checkRejected(url.href, pool.options.ssl, 'ERR_TLS_CERT_ALTNAME_INVALID');

    // Mirror the two concurrent jobs, then force reconnections even with a warm pool.
    const pair = disconnect => Promise.all([probe(disconnect), probe(disconnect)]);
    const first = await pair(false);
    assert.notEqual(first[0], first[1]);
    await sleep(61_000);
    assert.deepEqual((await pair(true)).sort(), first.sort());
    console.log('Rejected untrusted CA and wrong hostname. Both valid connections survived a scheduler interval');

    let connections = 0;
    pool.on('connect', () => connections++);
    const initialMiB = process.memoryUsage.rss() / 2 ** 20;
    for (let i = 0; i < 720; i++) {
        await pair(true);
        // Linux reports maxRSS in KiB. Allow native allocator variation but
        // fail well before the old per-handshake CA stores exhaust the dyno.
        assert.ok(process.resourceUsage().maxRSS / 1024 < initialMiB + 128, 'TLS reconnect RSS grew by 128 MiB');
    }
    assert.equal(connections, 1440);
    console.log('Verified', connections, 'TLS reconnects. Peak client RSS (MiB)',
        (process.resourceUsage().maxRSS / 1024).toFixed(1));
}

run().finally(() => pool.end()).catch(error => { console.error(error); process.exitCode = 1; });
