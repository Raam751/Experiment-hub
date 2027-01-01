export const sdkFile = 'raam751-sdk-0.2.0.tgz';
export function sdkExamples(baseUrl, experimentId, keys) {
  const options = `const hub = createExperimentHub({
  baseUrl: process.env.EXPERIMENT_API_URL || ${JSON.stringify(baseUrl)},
  apiKey: process.env.EXPERIMENT_RUNTIME_KEY
});
const experimentId = ${Number(experimentId)};
const keys = ${JSON.stringify(keys, null, 2)};`;
  return {
    web: `// 1. Server · POST /api/experiments (Next.js route.js)
import { createWebHandler } from '@raam751/sdk/web';

export const POST = createWebHandler({
  baseUrl: process.env.EXPERIMENT_API_URL || ${JSON.stringify(baseUrl)},
  apiKey: process.env.EXPERIMENT_RUNTIME_KEY,
  experimentId: ${Number(experimentId)},
  keys: ${JSON.stringify(keys)},
  allowClientConversion: true // UI goals only
});

// 2. Browser · pass your own render functions and goal callback
import { chooseExperience } from '@raam751/sdk/browser';

export async function start(views, showDefault, onGoal) {
  const match = await chooseExperience();
  const render = match && views.get(match.key);
  if (!render) return showDefault();
  await render(); // resolve when visible
  void match.shown();
  onGoal(() => void match.completed());
}`,
    server: `import { createExperimentHub } from '@raam751/sdk';

${options}

export async function choose(visitorId) {
  const match = await hub.assign(experimentId, visitorId).catch(() => null);
  return match && keys.includes(match.key) ? match : null;
}

// Save the match on your server and render the UI for match.key.
// A null match means show the default without tracking.
export const shown = match => match && hub.expose(match);
export const completed = match => match && hub.convert(match);`,
    route: `import { createExperimentHub, createSessionBridge } from '@raam751/sdk';

${options}
const bridge = createSessionBridge(hub, { [experimentId]: keys });

// Express with JSON and persistent server sessions already configured.
// Set req.session.visitorId once, using a stable, private visitor ID.
export function mount(app) {
  app.post('/api/experiments', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await bridge.handle(req.session, req.session.visitorId, req.body));
    } catch (error) {
      res.status(error.status || 503).json({ error: 'Experiment unavailable' });
    }
  });
}

// Call after your product confirms success for the exposed session.
export const completed = session =>
  bridge.convert(session, session.visitorId, experimentId);`,
    browser: `import { createBrowserClient } from '@raam751/sdk/browser';

const client = createBrowserClient();
const experimentId = ${Number(experimentId)};

// Pass a Map of keys to your own UI functions.
// Each function should resolve when its experience is visible.
export async function show(views, showDefault) {
  const match = await client.assign(experimentId).catch(() => null);
  const render = match && views.get(match.key);
  if (!render) return showDefault();
  await render();
  await client.expose(match).catch(() => console.warn('Exposure unavailable'));
}

// Supported keys: ${keys.join(', ')}
// Your server records the goal using completed(session).`
  };
}
