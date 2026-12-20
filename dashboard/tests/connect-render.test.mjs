import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server.js';
import { createServer } from 'vite';

test('Connect renders an arbitrary three-way experiment and its SDK configuration', async t => {
  // Load the actual JSX with the dashboard's existing Vite setup, without opening a port.
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  });
  t.after(() => vite.close());
  globalThis.window = { location: { origin: 'https://example.test' } };
  t.after(() => { delete globalThis.window; });
  const { default: Connect } = await vite.ssrLoadModule('/src/components/ExperimentIntegration.jsx');
  const { UserContext } = await vite.ssrLoadModule('/src/contexts/userHooks.js');
  const variants = [
    { id: 52, name: 'Landscape', weight: 50, implementation_key: 'art_landscape', is_control: true },
    { id: 63, name: 'Character', weight: 30, implementation_key: 'art_character' },
    { id: 79, name: 'Title card', weight: 20, implementation_key: 'art_title' }
  ];
  const experiment = { id: 32, name: 'Artwork', mode: 'fixed', status: 'running',
    goal: 'Playback started', conversion_definition: 'The player shows the first frame.' };
  const html = renderToStaticMarkup(h(StaticRouter, null,
    h(UserContext.Provider, { value: { user: { role: 'viewer' } } },
      h(Connect, { experiment, variants, metrics: [], onRefresh() {}, onSandbox() {} }))));
  for (const v of variants) {
    assert.ok(html.includes('<h3>' + v.name + '</h3>'));
    assert.ok(html.includes('<code>' + v.implementation_key + '</code>'));
    assert.ok(html.includes('&quot;' + v.implementation_key + '&quot;'));
    assert.ok(html.includes(v.weight + '% of traffic'));
  }
  assert.match(html, /const experimentId = 32/);
  assert.ok(html.includes(experiment.goal) && html.includes(experiment.conversion_definition));
  assert.doesNotMatch(html, /checkout|payment completed/i);
});
