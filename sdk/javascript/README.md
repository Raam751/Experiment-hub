# ExperimentHub JavaScript SDK

Use the same package to run experiments on interfaces, workflows, content or backend behavior. The application supplies a stable visitor ID, selects its own implementation and confirms the outcome. ExperimentHub chooses a variant and measures one binary goal per exposed visitor and variant.

## Install

The SDK is distributed as a GitHub archive. npm installs it under the name `@raam751/sdk`.

```sh
npm install https://raw.githubusercontent.com/Raam751/Experiment-hub/main/dashboard/public/raam751-sdk-0.2.0.tgz
```

For offline installation, download the archive from **Connect** or **API guide** in ExperimentHub. Place it in your project root and run `npm install ./raam751-sdk-0.2.0.tgz`.

Requires an ExperimentHub server. [Run your own workspace](https://github.com/Raam751/Experiment-hub#deployment) or use an existing one. Node 18+ with fetch, ESM and CommonJS, TypeScript declarations, no runtime dependencies. For a browser bundle, import only `@raam751/sdk/browser`. Keep the runtime key in server environment variables. The server and browser examples below are alternatives for different application architectures.

## Web quick start

For anonymous UI experiments, use a same-origin HTTPS route with standard Request, Response and Web Crypto (e.g. Cloudflare Pages or Node 20+). **Connect → Integration code → Web quick start** fills in your experiment ID and mapping keys.

```js
// Server only · app/api/experiments/route.js
import { createWebHandler } from '@raam751/sdk/web';

export const POST = createWebHandler({
  baseUrl: process.env.EXPERIMENT_API_URL,
  apiKey: process.env.EXPERIMENT_RUNTIME_KEY,
  experimentId: 12,
  keys: ['list', 'grid'],
  trafficPercent: 10,            // optional, defaults to 100
  allowClientConversion: true    // off by default, for low-stakes UI goals only
});
```

For Cloudflare Pages, export `onRequest = ({ request, env }) => createWebHandler({ ...options, apiKey: env.EXPERIMENT_RUNTIME_KEY })(request)` from `functions/api/experiments.js`. Use an absolute API URL in the server options.

```js
// In your browser entry point, after consent and eligibility checks
import { chooseExperience } from '@raam751/sdk/browser';

const match = await chooseExperience(); // defaults to /api/experiments
await showProducts(match?.key === 'grid' ? 'grid' : 'list'); // resolve when visible
void match?.shown();
onProductOpened(() => void match?.completed());
```

The app supplies the two views and the goal callback. A signed, first-party HttpOnly cookie retains a random ID per experiment for 30 days, including browsers outside the sample. Sampling decides who participates. ExperimentHub assigns those participants according to the test weights. New page loads check that the experiment is running. Clearing cookies or using another device creates a different visitor. Honor your site's privacy choices before calling the helper.

An unrecognized view, outage or pause returns `null`. Show your default without tracking. The helper sends events in order, retries once and resolves to a boolean. Delivery is best effort. A valid browser can still report its own success. For revenue, account changes or any goal requiring verification, use the server integration below and confirm success in your application.

## Server integration

```js
import { createExperimentHub } from '@raam751/sdk';
// CommonJS: const { createExperimentHub } = require('@raam751/sdk');
const hub = createExperimentHub({
  baseUrl: process.env.EXPERIMENT_API_URL, // e.g. http://127.0.0.1:3300
  apiKey: process.env.EXPERIMENT_RUNTIME_KEY
});

// In the product's request handler, with trusted session data:
async function chooseLayout(visitorId, session) {
  const variant = await hub.assign(12, visitorId).catch(() => null);
  const supported = ['checkout_old', 'checkout_compact'];
  session.checkout = variant && supported.includes(variant.key) ? variant : null;
  return session.checkout?.key ?? 'checkout_old';
}
```

Call `chooseLayout` with your experiment ID and existing product keys. The assignment contains `experimentId`, `visitorId`, `variantId`, `key` and `isControl`. Store the original assignment with the visit or order on the server. Keep this snapshot for delayed outcomes, even if a visitor signs in later or weights change. Adaptive experiments persist the first assignment for each stable visitor ID. Later allocation changes apply to new IDs.

```js
// In the display acknowledgement handler, after the assigned experience is visible:
if (session.checkout) await hub.expose(session.checkout);

// In a separate handler after the payment succeeds, using the saved order attribution:
if (order.checkout) await hub.convert(order.checkout);
```

Run these calls from the relevant application events. A render attempt, unshown fallback or assignment alone is not an exposure. Retry analytics separately from the business operation. Never trust a visitor or variant ID supplied by an untrusted client. For ordinary synchronous server flows, the three calls above are all the runtime methods needed.

## Browser + server session bridge

For an app with browser rendering, mount a same-origin JSON endpoint on your own server. The example uses Express with JSON and persistent server-side session middleware already configured. Use a stable session visitor identifier, such as a random ID saved in the session at first visit. Keep the same identifier through login. Apply your usual origin, CSRF and rate-limit controls.

```js
import { createSessionBridge } from '@raam751/sdk';
const bridge = createSessionBridge(hub, {
  12: ['checkout_old', 'checkout_compact'],
  18: ['list', 'grid']
});

app.post('/api/experiments', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await bridge.handle(req.session, req.session.visitorId, req.body));
  } catch (err) {
    res.status(err.status || 503).json({ error: 'Experiment unavailable' });
  }
});
```

The bridge stores assignments under `session.experimentHub`. It only accepts assignment and exposure for configured experiments. An exposure must match the session's current opaque reference. The browser receives only `{experimentId, key, reference}`. Mount the route once for all your experiments. The browser module uses relative, same-origin URLs and no runtime credentials.

```js
import { createBrowserClient } from '@raam751/sdk/browser';
const client = createBrowserClient(); // defaults to /api/experiments
const variant = await client.assign(12).catch(() => null);
const views = new Map([['checkout_old', renderOld], ['checkout_compact', renderCompact]]);
const view = variant && views.get(variant.key);
if (view) {
  await view(); // the app should resolve this when the experience is shown
  await client.expose(variant).catch(reportTrackingError);
} else {
  renderOld(); // no tracking for a fallback
}
```

After the product confirms a successful outcome on the server, call:

```js
await bridge.convert(req.session, req.session.visitorId, 12).catch(reportTrackingError);
```

This returns `null` for a visitor without an acknowledged exposure. Persist the session after assignment and exposure and sequence these before calling convert. The bridge holds one current assignment per visitor session and experiment. For parallel orders, identity changes or asynchronous webhooks, save the exact exposed assignment per order using the server API instead. For client-only outcomes, validate the product event in your own route before calling convert. The bridge does not verify business actions or automate identity across devices.

## Errors and delivery

- Use an absolute API base URL, including any proxy prefix. HTTPS is required when sending a key outside loopback. The SDK sends the optional runtime key as an X-API-Key header and rejects redirects.
- Server options include `timeoutMs` (2000 per attempt), `retries` (1, configurable 0–3), and `fetch` (optional transport). Network failures, timeouts, 408, 429 and 5xx retry with short exponential backoff and jitter. For latency-sensitive assignments, set a short timeout and zero retries. Browser calls use a 3000 ms timeout and no automatic retries.
- Invalid arguments raise TypeError. Server request failures raise ExperimentHubError with `status` (0 if unavailable) and `retryable`. Show a safe default when assignment fails. Retry transient failures from your own outbox if delivery must survive restarts. The SDK has no persistent queue.
- `expose` and `convert` return `{accepted, inserted, duplicates}`. The API deduplicates by experiment, visitor, variant, event type and dataset. Conversions require a matching exposure. Runtime events appear in **Live traffic**. Use a separate experiment for QA.
- `await hub.trackBatch([{assignment, type: 'exposure'}, {assignment, type: 'conversion'}])` sends 1–500 events in one transaction. Respect the API request size limit. Only batch actions that actually occurred.

## Run the included task app

Create and start a fixed test with mapping keys `blank_list` and `guided_list`. Use “first valid task saved” as the goal. Set the ID and URL to your local values:

```sh
EXPERIMENT_ID=12 EXPERIMENT_API_URL=http://127.0.0.1:3300 node node_modules/@raam751/sdk/examples/tasks/server.mjs
```

Open http://localhost:3450 in a fresh profile. The plain form and suggested starter tasks use the same save endpoint. Choosing a suggestion is not a conversion. Save the first task and refresh **Review results → Live traffic**. Later tasks do not add conversions. The sample uses in-memory sessions, plain HTTP on loopback, and ephemeral task storage. Production applications should supply their normal server sessions and persistence.
