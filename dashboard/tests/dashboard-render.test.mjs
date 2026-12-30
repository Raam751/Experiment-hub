import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { createServer } from 'vite';

async function loadDashboard(t) {
  // Load the actual JSX with the dashboard's existing Vite setup, without opening a port.
  const vite = await createServer({
    configFile: false,
    envFile: false,
    esbuild: { jsx: 'automatic' },
    // Resolve React Router 7's named exports the same way as Node's ESM loader.
    ssr: { resolve: { externalConditions: ['node', 'module-sync'] } },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  });
  t.after(() => vite.close());
  globalThis.window = { location: { origin: 'https://example.test' } };
  t.after(() => { delete globalThis.window; });
  const { UserContext } = await vite.ssrLoadModule('/src/contexts/userHooks.js');
  return { vite, UserContext };
}

test('registration and sign-in links render the intended form with query parameters', async t => {
  const { vite, UserContext } = await loadDashboard(t);
  const { default: LoginPage } = await vite.ssrLoadModule('/src/pages/LoginPage.jsx');
  const render = location => renderToStaticMarkup(h(StaticRouter, { location },
    h(UserContext.Provider, { value: { user: null } }, h(LoginPage))));
  const signup = render('/register?from=readme');
  assert.match(signup, /Create an account/);
  assert.match(signup, /new-password/);
  const login = render('/login?from=demo');
  assert.match(login, /Welcome back/);
  assert.match(login, /current-password/);
});

test('Connect renders an arbitrary three-way experiment and its SDK configuration', async t => {
  const { vite, UserContext } = await loadDashboard(t);
  const { default: Connect } = await vite.ssrLoadModule('/src/components/ExperimentIntegration.jsx');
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
