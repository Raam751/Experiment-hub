import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createExperimentHub } from '@experimenthub/sdk';
import { createBrowserClient } from '@experimenthub/sdk/browser';
import { createTaskApp } from '../examples/tasks/server.mjs';

// A real HTTP session and save endpoint, with a recording transport replacing only the upstream API.
test('the product, not a browser request, confirms the first saved task', async t => {
  const events = [];
  const hub = createExperimentHub({
    baseUrl: 'https://example.test',
    apiKey: 'server-only',
    fetch: async (url, request) => {
      const body = JSON.parse(request.body);
      assert.equal(request.headers['X-API-Key'], 'server-only');
      if (url.endsWith('/assign')) {
        return Response.json({
          experimentId: 35, userId: body.user_id,
          variant: { id: 89, is_control: false, implementation_key: 'guided_list' }
        });
      }
      events.push(body);
      return Response.json({ accepted: 1, inserted: 1, duplicates: 0 });
    }
  });
  const app = createTaskApp({ hub, experimentId: 35 });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => { app.close(); app.closeAllConnections(); });
  const origin = 'http://127.0.0.1:' + app.address().port;
  const page = await fetch(origin);
  const cookie = page.headers.get('set-cookie').split(';')[0];
  const html = await page.text();
  assert.ok(!html.includes('server-only'));
  assert.ok(!html.includes('__EXPERIMENT_ID__'));
  const send = (path, options) => fetch(origin + path, {
    ...options, headers: { ...options.headers, Cookie: cookie, Origin: origin }
  });
  const post = (path, body) => send(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const browser = createBrowserClient({ fetch: send });
  const assignment = await browser.assign(35);
  assert.equal(assignment.key, 'guided_list');
  assert.deepEqual(events, []);
  await browser.expose(assignment);
  assert.equal((await post('/api/experiments', { ...assignment, action: 'convert' })).status, 400);
  assert.equal((await post('/tasks', { title: '  ' })).status, 400);
  assert.deepEqual(events.map(e => e.type), ['exposure']);
  const tasks = await post('/tasks', { title: 'Design the experiment' });
  assert.deepEqual(await tasks.json(), ['Design the experiment']);
  const more = await post('/tasks', { title: 'Interview a customer' });
  assert.deepEqual(await more.json(), ['Design the experiment', 'Interview a customer']);
  assert.deepEqual(events.map(e => e.type), ['exposure', 'conversion']);
  assert.deepEqual(events[1], { ...events[0], type: 'conversion' });
  assert.equal(events[1].variant_id, 89);
  assert.equal(events[1].experiment_id, 35);
  assert.ok(!JSON.stringify(events).includes('Design the experiment'));
});
