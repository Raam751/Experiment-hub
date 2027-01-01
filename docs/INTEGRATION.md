[← ExperimentHub](../README.md)

# Connect your application

## Prepare a workspace

1. [Create a workspace](https://experiment-hub.raamtichkule.tech/register) and choose **New experiment**. Each signup creates a separate workspace with you as admin. Temporary demo data stays in the demo.
2. **Define** two experiences, their mapping keys and one conversion. For a checkout test, count a payment only after confirmation.
3. In **Connect**, use **Copy developer brief** to share the mappings. Expand **Integration code** for examples with the correct IDs.
4. Select **Generate key** and store the one-time value on your server. Demo workspaces cannot issue keys.

| Server variable | Value |
| --- | --- |
| `EXPERIMENT_API_URL` | `https://experimenthub-raam751-06fd2267ecc4.herokuapp.com` for the hosted app, or your [self-hosted API](DEPLOYMENT.md) |
| `EXPERIMENT_RUNTIME_KEY` | The workspace key from Connect |

Rotating or revoking a key invalidates the old value for every app using it. Manage keys in **API guide**. Use pseudonymous visitor IDs and keep personal information out of events.

## JavaScript SDK

[Download the SDK](../dashboard/public/raam751-sdk-0.2.0.tgz) · [Server and browser guide](../sdk/javascript/README.md) · [Working task app](../sdk/javascript/examples/tasks/server.mjs)

Install the SDK from GitHub in your application directory. This archive provides the `@raam751/sdk` import.

```sh
npm install https://raw.githubusercontent.com/Raam751/Experiment-hub/main/dashboard/public/raam751-sdk-0.2.0.tgz
```

You can also download the same archive from **API guide** or the **Connect** tab. The server client supports ESM, CommonJS and TypeScript. Use the browser helper with a same-origin server session route to keep runtime credentials private.

**Anonymous UI test** · Open **Connect → Integration code → Web quick start**. Copy the server route and client example into separate files. Supply the two views and wire your success callback. The [web adapter](../sdk/javascript/README.md#web-quick-start) handles identity, sampling, event order and retries. Use this opt-in browser goal only when a visitor reporting success is acceptable.

**Server-confirmed goal** · The following excerpt assumes your server already has an experiment ID and a stable visitor ID.

```js
import { createExperimentHub } from '@raam751/sdk';
const hub = createExperimentHub({
  baseUrl: process.env.EXPERIMENT_API_URL,
  apiKey: process.env.EXPERIMENT_RUNTIME_KEY
});
const match = await hub.assign(experimentId, visitorId);
// Select the implementation using match.key. Retain match on the server.
// Once displayed, call await hub.expose(match).
// Once the action succeeds, call await hub.convert(match).
```

## Verify the integration

1. In **Sandbox**, assign a visitor, simulate the display and simulate the goal. Inspect the event trace. All three steps use the same assignment.
2. Start the experiment when the application is ready. Check **Review results → Live traffic** after a real visit. Sandbox events remain in **Demo traffic**.
3. End the experiment when your evaluation is complete and record a decision. Your team deploys any product change.

## Choosing a product interface

`POST /experiments/:id/assign` returns a `variant.id` for tracking and a `variant.implementation_key` for rendering. If the key is blank, the API supplies `variant_<id>`. Only render keys your application supports. If assignment fails or the key is unknown, show the ordinary experience without recording exposure.

Reuse the same visitor ID across sessions. For adaptive experiments, the server saves the first assignment before exposure. Subsequent traffic changes only affect new IDs. Report exposure once the selected experience is visible and retain that assignment for delayed conversions. A different ID, including an account ID substituted for a cookie midway through a visit, is a new visitor to ExperimentHub.

For example, GitGuru uses `lesson_terminal` to start with a command prompt and `lesson_visual` to start with a clickable command board. Both run the same lesson engine. The client records an exposure once the assigned interface is visible and a conversion when the engine validates the first lesson. This tests the starting interface. Learners may still switch modes. The local sample checks the integration.
