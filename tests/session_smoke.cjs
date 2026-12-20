// Usage: SESSION_TEST_DATABASE_URL=postgresql://.../sessioncheck node tests/session_smoke.cjs
// A migrated, seeded, disposable local database is required. No hosted requests.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const url = new URL(process.env.SESSION_TEST_DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname === '/sessioncheck' && !url.search);
const origin = 'https://dashboard.example';
Object.assign(process.env, {
    NODE_ENV: 'production', DATABASE_URL: url.href, FRONTEND_URL: origin,
    REDIS_URL: '', DISABLE_REGISTRATION: 'true', RUNTIME_API_KEY: randomBytes(32).toString('hex')
});
const app = require('../src/app');
const db = require('../src/configs/db');
const users = require('../src/repositories/user.repository');
const sessions = require('../src/services/session.service');
const { createRequire } = require('node:module');
const bcrypt = createRequire(require.resolve('../src/package.json'))('bcrypt');
const server = app.listen(0, '127.0.0.1');

async function check(path, expected, { cookie, body, headers } = {}) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, 'X-ExperimentHub-Request': '1', 'Content-Type': 'application/json',
            ...(cookie && { Cookie: cookie }), ...headers },
        body: JSON.stringify(body)
    });
    assert.equal(response.status, expected, path + ' returned ' + response.status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response;
}

async function run() {
    await once(server, 'listening');
    const preflight = await fetch('http://127.0.0.1:' + server.address().port + '/auth/login', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type,x-experimenthub-request' }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
    assert.match(preflight.headers.get('access-control-allow-headers'), /x-experimenthub-request/i);
    const demo = {email: 'admin@experiment.io', password: 'Admin123'};
    const seeded = await users.findByEmail(demo.email);
    assert.ok(seeded && await bcrypt.compare(demo.password, seeded.password_hash), 'Seed the disposable DB first');
    const blocked = await check('/auth/login', 401, { body: demo });
    assert.ok(!blocked.headers.has('set-cookie'));
    await check('/experiments', 401, { headers: { Authorization: 'Bearer obsolete' } });
    const existing = await sessions.start(seeded.id);
    await check('/auth/me', 401, { cookie: '__Host-eh_session=' + existing });
    await sessions.end(existing);

    const account = { email: randomBytes(12).toString('hex') + '@example.test', password: randomBytes(24).toString('hex') };
    const { id } = await users.createUser(account.email, await bcrypt.hash(account.password, 10), 'admin');
    try {
        async function signIn(previous) {
            const res = await check('/auth/login', 200, { cookie: previous, body: account });
            const header = res.headers.get('set-cookie');
            assert.ok(header.startsWith('__Host-eh_session='));
            for (const flag of ['Secure','HttpOnly','Path=/','SameSite=' + (process.env.SESSION_CROSS_SITE === 'true' ? 'None' : 'Strict')]) {
                assert.ok(header.includes(flag), 'missing ' + flag);
            }
            if (process.env.SESSION_CROSS_SITE === 'true') assert.ok(header.includes('Partitioned'));
            assert.ok(!/Domain=|Max-Age=|Expires=/i.test(header));
            assert.deepEqual(await res.json(), { user: {id, email: account.email, role:'admin'} });
            return header.split(';')[0];
        }
        await check('/auth/login', 403, { body: account, headers: { Origin: 'https://untrusted.example' } });
        await check('/auth/login', 403, { body: account, headers: { 'X-ExperimentHub-Request': '' } });
        const first = await signIn();
        const cookie = await signIn(first);
        assert.ok(first !== cookie);
        await check('/auth/me', 401, { cookie: first });
        await check('/experiments', 200, { cookie });
        await check('/experiments', 403, { cookie, headers: { 'X-ExperimentHub-Request': '' } });
        await check('/auth/logout', 403, { cookie, body: {}, headers: { 'X-ExperimentHub-Request': '' } });
        await check('/auth/logout', 403, { cookie, body: {}, headers: { Origin: 'https://untrusted.example' } });
        const { workspace_id } = await sessions.current(cookie.split('=')[1]);
        await users.updateRole(id, 'viewer', workspace_id);
        await check('/workspace/key', 403, { cookie });
        const me = await check('/auth/me', 200, { cookie });
        assert.equal((await me.json()).user.role, 'viewer');
        await check('/experiments', 403, { cookie, body: {} });
        const out = await check('/auth/logout', 204, { cookie, body: {} });
        const cleared = out.headers.get('set-cookie');
        assert.ok(cleared.includes('Expires=Thu, 01 Jan 1970') && cleared.includes('Secure'));
        assert.equal(cleared.includes('Partitioned'), process.env.SESSION_CROSS_SITE === 'true');
        await check('/auth/me', 401, { cookie });

        for (const past of ["last_seen = NOW() - INTERVAL '31 minutes'", "created_at = NOW() - INTERVAL '9 hours'"]) {
            const stale = await sessions.start(id);
            await db.query('UPDATE dashboard_sessions SET ' + past + ' WHERE user_id=$1', [id]);
            assert.equal(await sessions.current(stale), null);
        }
        console.log('PASS: demo lockout, cookie flags, CSRF, rotation, live role checks, revocation and both timeouts');
    } finally {
        await db.query('DELETE FROM workspaces WHERE id=(SELECT workspace_id FROM users WHERE id=$1)', [id]);
    }
}

run().catch(err => { console.error(err); process.exitCode = 1; }).finally(async () => {
    server.close();
    await db.pool.end();
});
