import test from 'node:test';
import assert from 'node:assert/strict';

test('dashboard removes legacy credentials and sends only cookie-based requests', async t => {
  const removed = [];
  globalThis.window = { localStorage: { removeItem: key => removed.push(key) } };
  t.after(() => { delete globalThis.window; });
  const { login, getSession, logout } = await import('../src/api.js');
  const user = { id: 4, role: 'viewer', email: 'example@example.test' };
  const fetch = t.mock.method(globalThis, 'fetch', async url =>
    url.endsWith('/logout') ? new Response(null, { status: 204 }) : Response.json({ user }));
  await login(user.email, 'test-only');
  assert.deepEqual(await getSession(), user);
  await logout();
  assert.deepEqual(removed, ['token']);
  const calls = fetch.mock.calls.map(call => call.arguments);
  assert.deepEqual(calls.map(([url]) => url), ['/api/auth/login', '/api/auth/me', '/api/auth/logout']);
  for (const [, options] of calls) {
    assert.equal(options.credentials, 'include');
    assert.equal(options.headers['X-ExperimentHub-Request'], '1');
    assert.equal(new Headers(options.headers).has('Authorization'), false);
  }
});

test('a missing session is anonymous and a later 401 clears the active workspace', async t => {
  globalThis.window = new EventTarget();
  t.after(() => { delete globalThis.window; });
  const { getSession, getExperiments } = await import('../src/api.js');
  let expired = 0;
  window.addEventListener('session-expired', () => expired++);
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 401 }));
  assert.equal(await getSession(), null);
  assert.equal(expired, 0);
  await assert.rejects(getExperiments(), /Session expired/);
  assert.equal(expired, 1);
});
