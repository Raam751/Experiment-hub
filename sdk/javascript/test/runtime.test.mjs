import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createExperimentHub, createSessionBridge, ExperimentHubError } from '@experimenthub/sdk';
import { createBrowserClient } from '@experimenthub/sdk/browser';

const baseUrl = 'https://example.test/api/';
const receipt = { accepted: 1, inserted: 1, duplicates: 0 };
const assignment = { experimentId: 4, visitorId: 'order-7', variantId: 23, key: 'compact', isControl: false };
function response(key = 'compact', id = 23) {
  return Response.json({ experimentId: 4, userId: 'order-7',
    variant: { id, is_control: false, implementation_key: key } });
}
const make = (fetch, options) => createExperimentHub({ baseUrl, fetch, retries: 0, ...options });

test('CommonJS and ESM expose the same server API', () => {
  assert.equal(createRequire(import.meta.url)('@experimenthub/sdk').createExperimentHub, createExperimentHub);
});

test('session round trip preserves attribution, base path, and server-only credentials', async () => {
  const calls = [];
  const hub = make(async (url, options) => {
    calls.push([url, JSON.parse(options.body)]);
    assert.equal(options.headers['X-API-Key'], 'server-key');
    assert.equal(options.redirect, 'error');
    return url.endsWith('/assign') ? response() : Response.json(receipt);
  }, { apiKey: 'server-key' });
  const variant = await hub.assign(4, 'order-7');
  assert.deepEqual(variant, assignment);
  assert.ok(Object.isFrozen(variant));
  const saved = JSON.parse(JSON.stringify(variant));
  assert.equal(calls.length, 1);
  await hub.expose(saved);
  await hub.convert(saved);
  const attrs = { experiment_id: 4, variant_id: 23, user_id: 'order-7' };
  assert.deepEqual(calls, [
    [baseUrl + 'experiments/4/assign', { user_id: 'order-7' }],
    [baseUrl + 'events', { ...attrs, type: 'exposure' }],
    [baseUrl + 'events', { ...attrs, type: 'conversion' }]
  ]);
});

test('batch supports different products, experiments and users, and returns duplicate counts', async () => {
  const hub = make(async (_, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.length, 2);
    assert.equal(body[1].experiment_id, 88);
    assert.equal(body[1].user_id, 'subscriber-1');
    assert.equal(body[1].variant_id, 7);
    assert.equal(body[1].type, 'conversion');
    return Response.json({ accepted: 2, inserted: 1, duplicates: 1 });
  });
  const result = await hub.trackBatch([{ assignment, type: 'exposure' },
    { assignment: { experimentId: 88, visitorId: 'subscriber-1', variantId: 7 }, type: 'conversion' }]);
  assert.equal(result.duplicates, 1);
});

test('invalid inputs fail before sending anything', async () => {
  let count = 0;
  const hub = make(() => { count++; });
  for (const id of [0, -1, 1.2, '2', NaN]) await assert.rejects(hub.assign(id, 'v'), TypeError);
  for (const user of [' ', 'x'.repeat(256), null]) await assert.rejects(hub.assign(1, user), TypeError);
  await assert.rejects(hub.expose({ ...assignment, variantId: 0 }), TypeError);
  await assert.rejects(hub.trackBatch([]), TypeError);
  await assert.rejects(hub.trackBatch(new Array(501).fill({ assignment, type: 'exposure' })), TypeError);
  await assert.rejects(hub.trackBatch([{ assignment, type: 'click' }]), TypeError);
  assert.equal(count, 0);
  assert.throws(() => createExperimentHub({baseUrl:'http://remote.test',apiKey:'secret'}), TypeError);
  assert.throws(() => createBrowserClient({ endpoint: '//remote.test/api' }), TypeError);
});

test('fail closed when an assignment is mismatched or an acknowledgement is malformed', async () => {
  await assert.rejects(make(() => response()).assign(4, 'another-user'), ExperimentHubError);
  await assert.rejects(make(() => response()).assign(5, 'order-7'), ExperimentHubError);
  await assert.rejects(make(() => response('')).assign(4, 'order-7'), ExperimentHubError);
  await assert.rejects(make(() => Response.json({})).expose(assignment), ExperimentHubError);
});

test('retry identical events on transient failure, accepting an already-counted receipt', async () => {
  const attempts = [];
  const hub = make((_, opt) => {
    attempts.push(opt.body);
    if (attempts.length === 1) throw new Error('response lost');
    if (attempts.length === 2) return new Response(null, { status: 503 });
    return Response.json({ accepted: 1, inserted: 0, duplicates: 1 });
  }, { retries: 2 });
  assert.equal((await hub.convert(assignment)).duplicates, 1);
  assert.equal(attempts.length, 3);
  assert.equal(new Set(attempts).size, 1);
});

test('4xx errors carry a status without leaking the response or retrying invalid events', async () => {
  for (const status of [400, 403, 404, 409, 422]) {
    let count = 0;
    const hub = make(() => { count++; return new Response('private value', { status }); }, { retries: 3 });
    await assert.rejects(hub.convert(assignment), err =>
      err.status === status && !err.retryable && !err.message.includes('private value'));
    assert.equal(count, 1);
  }
});

test('a slow runtime is cancelled with a bounded timeout', async () => {
  const hub = make((_, { signal }) => new Promise((resolve, reject) => {
    const fallback = setTimeout(() => resolve(response()), 1000);
    signal.addEventListener('abort', () => { clearTimeout(fallback); reject(signal.reason); });
  }), { timeoutMs: 10 });
  await assert.rejects(hub.assign(4, 'order-7'), err => err.retryable && err.message.includes('timed out'));
});

test('browser route ignores spoofed IDs, rejects conversion, and preserves a real exposure across requests', async () => {
  let session = {};
  const calls = [];
  const hub = make((url, opt) => {
    if (url.endsWith('/assign')) return response();
    calls.push(JSON.parse(opt.body));
    return Response.json(receipt);
  });
  const bridge = createSessionBridge(hub, { 4: ['compact', 'full'] });
  let requests = 0;
  const browser = createBrowserClient({fetch: async (path, opt) => {
    requests++;
    assert.equal(path, '/api/experiments');
    assert.equal(opt.credentials, 'same-origin');
    assert.equal(opt.headers['X-API-Key'], undefined);
    const body = { ...JSON.parse(opt.body), visitorId: 'other', variantId: 666 };
    const out = await bridge.handle(session, 'order-7', body);
    session = JSON.parse(JSON.stringify(session));
    return Response.json(out);
  }});
  const [a,b] = await Promise.all([browser.assign(4), browser.assign(4)]);
  assert.equal(requests, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(Object.keys(a).sort(), ['experimentId','key','reference']);
  assert.equal(await bridge.convert(session, 'order-7', 4), null);
  await assert.rejects(bridge.handle(session,'order-7',{...a,action:'convert'}), {status:400});
  await assert.rejects(bridge.handle(session,'other',{...a,action:'expose'}), {status:409});
  await assert.rejects(bridge.handle(session,'order-7',{...a,experimentId:7,action:'assign'}), {status:404});
  assert.equal(calls.length, 0);
  await browser.expose(a);
  assert.deepEqual(await browser.assign(4), a);
  assert.equal(await bridge.convert(session,'other',4), null);
  await bridge.convert(session,'order-7',4);
  assert.deepEqual(calls.map(e=>[e.variant_id,e.user_id,e.type]), [[23,'order-7','exposure'],[23,'order-7','conversion']]);
});

test('a changed mapping invalidates old references, and unsupported keys cannot create a new exposure', async () => {
  const session = {};
  let key = 'compact';
  const bridge = createSessionBridge(make(() => response(key)), {4:['compact','full']});
  const assign = () => bridge.handle(session, 'order-7', {experimentId:4,action:'assign'});
  const original = await assign();
  key = 'full';
  const changed = await assign();
  assert.notEqual(original.reference, changed.reference);
  await assert.rejects(bridge.handle(session, 'order-7', {...original,action:'expose'}), {status:409});
  key = '__proto__';
  await assert.rejects(assign(), {status:409});
});
