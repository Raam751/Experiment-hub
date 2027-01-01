import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createWebHandler } from '@raam751/sdk/web';
import { chooseExperience } from '@raam751/sdk/browser';
globalThis.crypto ??= webcrypto;
const origin = 'https://store.example';
const apiKey = 'a-private-server-only-secret';
const options = { baseUrl: 'https://hub.example', apiKey, experimentId: 77, keys: ['compact', 'full'] };

function setup(extra = {}) {
  const calls = [], cookies = [];
  const handler = createWebHandler({ ...options, fetch: async (url, init) => {
    assert.equal(init.headers['X-API-Key'], apiKey);
    assert.equal(init.redirect, 'manual');
    const body = JSON.parse(init.body);
    calls.push(body);
    return Response.json(url.endsWith('/77/assign') ? { experimentId: 77, userId: body.user_id,
      variant: { id: 31, is_control: false, implementation_key: 'compact' } } :
      { accepted: 1, inserted: 1, duplicates: 0 });
  }, ...extra });
  async function send(path, init) {
    const response = await handler(new Request(origin + path, { ...init,
      headers: { Origin: origin, Cookie: cookies.at(-1)?.split(';')[0] || '', ...init.headers } }));
    const cookie = response.headers.get('set-cookie');
    if (cookie) cookies.push(cookie);
    return response;
  }
  const post = (input, headers) => send('/api/experiments', { method: 'POST', body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json', ...headers } });
  return { calls, cookies, post, choose: () => chooseExperience({ fetch: send }) };
}

test('a visible assignment precedes conversion, even for concurrent calls and reloads', async () => {
  const { calls, cookies, choose } = setup({ allowClientConversion: true });
  const match = await choose();
  assert.equal(match.key, 'compact');
  assert.equal(await match.completed(), false);
  assert.equal(calls.length, 1);
  assert.deepEqual(await Promise.all([match.shown(), match.completed(), match.shown(), match.completed()]),
    [true, true, true, true]);
  assert.deepEqual(calls.map(c => c.type), [undefined, 'exposure', 'conversion']);
  assert.equal(calls[2].variant_id, 31);
  assert.equal(calls[2].experiment_id, 77);
  assert.equal((await choose()).key, 'compact');
  assert.equal(new Set(calls.map(c => c.user_id)).size, 1);
  assert.match(cookies[0], /^__Host-eh-77=.*Secure; HttpOnly; SameSite=Lax/);
  assert.equal(cookies.length, 1);
  assert.ok(!cookies[0].includes(apiKey));
});

test('browser conversion is opt-in, assignment and references cannot be substituted', async () => {
  const { post, cookies, calls } = setup();
  const res = await post({ action: 'assign' });
  assert.match(res.headers.get('cache-control'), /no-store/);
  const { reference } = await res.json();
  assert.equal((await post({ action: 'convert', reference })).status, 403);
  assert.equal((await post({ action: 'expose', reference: 'wrong' })).status, 409);
  assert.equal((await post({ action: 'expose', reference, variantId: 200 })).status, 400);
  assert.equal((await post({ action: 'assign' }, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await post({ action: 'assign', reference: 'x'.repeat(600) })).status, 400);
  cookies[0] = cookies[0].replace(':31:', ':32:');
  assert.equal((await post({ action: 'expose', reference })).status, 409);
  assert.equal(calls.length, 1);
});

test('outages, paused tests, exclusions and unsupported keys render the untracked default', async () => {
  const excluded = setup({ trafficPercent: 0 });
  assert.equal(await excluded.choose(), null);
  assert.equal(excluded.calls.length, 0);
  assert.equal(await setup({ keys: ['other'] }).choose(), null);
  assert.equal(await setup({ fetch: () => Response.json({}, { status: 400 }) }).choose(), null);
  assert.equal(await chooseExperience({ fetch: () => { throw Error('offline'); } }), null);
  assert.throws(() => createWebHandler({ ...options, trafficPercent: 101 }));
  assert.throws(() => createWebHandler({ ...options, apiKey: '' }));
});

test('retries a lost receipt once without repeating a product action', async () => {
  const calls = [];
  const match = await chooseExperience({ fetch: (_, init) => {
    const { action } = JSON.parse(init.body);
    calls.push(action);
    if (calls.length === 2) throw Error('lost response');
    return Response.json(action === 'assign' ? { reference: 'opaque', key: 'cards' } : { ok: true });
  } });
  assert.equal(await match.shown(), true);
  assert.equal(await match.completed(), true);
  assert.deepEqual(calls, ['assign', 'expose', 'expose', 'convert']);
});
