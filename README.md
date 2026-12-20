# ExperimentHub

**Take a product hypothesis from setup to measurable visitor outcomes.**

ExperimentHub is an A/B experimentation prototype for a developer–product manager team. Define two experiences, integrate assignment and event tracking into a website, and compare conversion outcomes. A generic integration sandbox lets you trace assignment, exposure, and conversion before connecting a real product. Homepage and checkout UI illustrations are optional examples.

Fixed traffic allocation is the default. An optional adaptive mode uses a Python service to recalculate traffic weights with Thompson Sampling.

[Testing and interview walkthrough](docs/DEMO.md) · [Homepage integration](docs/HOMEPAGE_INTEGRATION.md) · [AI roadmap](docs/AI_PLAN.md) · [Deploy on Render](#deploy-on-render) · [Local setup](#run-locally) · [Architecture](#architecture) · [Limitations](#scope-and-limitations)

## Try ExperimentHub

[Open the hosted app](https://enterprise-feature-flag-bayesian-ex.vercel.app/) · [Create a private workspace](https://enterprise-feature-flag-bayesian-ex.vercel.app/register)

**Try live demo** opens a private 30-minute workspace without registration. Compare two checkout forms using 400 simulated visitors, open **Sandbox** to assign a visitor and record an exposure and conversion, then try **Optimize demo traffic**. The Python service recalculates weights from these synthetic outcomes only inside temporary workspaces. Results are illustrative. Guest access expires at the deadline. The API removes expired workspaces on startup and every minute while running.

**Get started free** creates a separate permanent workspace. Your account is its administrator. Choose **New experiment**, define the conversion and two variants, then open **Connect → Generate key**. Store the key as `EXPERIMENT_RUNTIME_KEY` on your application server and set `EXPERIMENT_API_URL=https://experiment-api-lhqi.onrender.com`. Use the experiment-specific SDK example, start the experiment and check **Review results → Live traffic**. Use pseudonymous visitor IDs. Keep personal information out of tracking events.

The dashboard shows the key once. **API guide** lets you rotate or revoke it. Either action invalidates the previous credential for every connected app in that workspace. Demo workspaces cannot issue keys. Starting a permanent workspace from the demo leaves its example data behind.

## JavaScript SDK

[Download the SDK](dashboard/public/raam751-sdk-0.1.0.tgz) · [Server and browser guide](sdk/javascript/README.md) · [Working task app](sdk/javascript/examples/tasks/server.mjs)

Install the SDK from GitHub in your application directory. This archive provides the `@raam751/sdk` import. Registry publication is pending.

```sh
npm install https://raw.githubusercontent.com/Raam751/Experiment-hub/main/dashboard/public/raam751-sdk-0.1.0.tgz
```

You can also download the same archive from **API guide** or the **Connect** tab. The server client supports ESM, CommonJS and TypeScript. Use the browser helper with a same-origin server session route to keep runtime credentials private.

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

Run `npm test` in `sdk/javascript` for the SDK tests. Run `npm run bundle` there after SDK changes to regenerate the downloadable npm archive. Update the SDK filename and version in the dashboard when bumping the package version.

## The product workflow

1. **Define** a hypothesis, explicit conversion definition, and two experiences with descriptions and developer mapping keys. Creation saves a draft and a 50/50 control–treatment pair in one database transaction.
2. **Connect** your website using an experiment-specific server-side example. Assign a persistent visitor ID, render the matching experience, record exposure, and record conversion when the goal occurs.
3. **Sandbox** the API contract. Assign a visitor without recording exposure, acknowledge a simulated display, then simulate the defined conversion. Inspect the event trace and review Demo traffic separately from Live traffic.
4. **Review results** by dataset. Compare observed conversion rates and descriptive uncertainty intervals. End the experiment and record a decision with its rationale.

A product manager can configure and review experiments. A developer must implement the actual experiences and tracking on the target website. ExperimentHub does not visually edit websites, collect preference votes, automatically declare a winner, or deploy the selected experience.

### Choosing a product interface

`POST /experiments/:id/assign` returns a `variant.id` for tracking and a `variant.implementation_key` for rendering. If the key is blank, the API supplies `variant_<id>`. Only render keys your application supports. If assignment fails or the key is unknown, show the ordinary experience without recording exposure.

For example, GitGuru uses `lesson_terminal` to start with a command prompt and `lesson_visual` to start with a clickable command board. Both run the same lesson engine. The client records an exposure once the assigned interface is visible and a conversion when the engine validates the first lesson. This tests the starting interface. Learners may still switch modes. The local sample is for checking the integration, with no claim about which interface performs better.

## What is implemented

- Neutral guided setup with an explicit conversion definition, experience descriptions, developer mappings, and optional adaptive mode.
- Optional editable templates: checkout forms, CTA copy, navigation, mini carts, media thumbnails, and message campaigns. These are illustrative ideas, not verified case studies or promised uplifts.
- Draft variant editing and launch validation: at least two variants, exactly one control, and weights totaling 100%.
- Experiment lifecycle: draft → running; running ↔ paused; running/paused → ended. Ended experiments cannot restart.
- Deterministic SHA-256 visitor bucketing with an optional Redis cache for experiment configuration.
- Transactional live-event ingestion, matching-exposure checks, and event deduplication.
- Separate **Live**, **Demo**, and **Historical / unclassified** result datasets.
- Generic integration sandbox and batch traffic simulation; optional homepage/signup and checkout previews in a separate Examples area.
- Monthly full-rollout impact scenarios from the observed rate difference and user-entered eligible traffic, explicitly separated from evidence of significance.
- Observed conversion rates, relative lift, and descriptive 95% Wilson intervals for fixed tests.
- Live-only adaptive allocation through a Node → Python → Node callback, with transactional weight updates and cache invalidation.
- HTTP-only session cookies and admin/viewer roles. Public signup creates a new workspace and assigns its creator the admin role within it.

Only binary conversion outcomes are supported. Preference ratings, revenue, purchase quantity, duration metrics, campaign delivery, automatic open tracking, and cross-device attribution are not implemented. The developer must implement the experiences and emit valid events.

## Run locally

### Docker Compose

Prerequisites: Git, Docker, and Docker Compose. Run the commands from the repository root using this updated checkout.

```bash
docker compose up --build -d
docker compose exec api npm run migrate
docker compose exec api npm run seed
```

Open [http://localhost](http://localhost).

**Seeded local login:** `admin@experiment.io` / `Admin123`.

Use the seed command only with a disposable local database. It resets the demo admin password and updates sample experiments. Demo access requires `NODE_ENV=development` or `test` outside Render. Production blocks the demo account even if it already exists in the database.

Default ports: dashboard **80**, API **3000**, optimizer **8000**, PostgreSQL **5432**, Redis **6379**. If the application ports are occupied, choose alternatives consistently:

```bash
API_PORT=3300 DASHBOARD_PORT=8088 BANDIT_PORT=8800 docker compose up --build -d
```

Then use [http://localhost:8088](http://localhost:8088). PostgreSQL and Redis still require their default ports to be available. The dashboard's nginx proxy routes `/api` to the API service inside Docker.

Useful commands:

```bash
docker compose logs -f api bandit
docker compose down
```

The Makefile also provides `make up`, `make migrate`, `make seed`, and `make logs`. Stopping the stack preserves the database volume.

### Without Docker

Prerequisites: Node.js 22+, Python 3.10+, and PostgreSQL. Redis is optional: leave `REDIS_URL` empty to run without caching.

Create a local PostgreSQL database, then configure the backend:

```bash
createdb experiment_platform
cd src
cp .env.example .env
npm ci
```

Set the local database URL and service addresses in `src/.env`. Keep `NODE_ENV=development` for a local demo.

```bash
npm run migrate
npm run seed
npm run dev
```

In a second terminal, start the optimizer:

```bash
cd bandit-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
# Use the SAME BANDIT_API_KEY value configured in src/.env.
export BANDIT_API_KEY=change-this-too
export NODE_SERVICE_URL=http://127.0.0.1:3000
uvicorn main:app --reload --port 8000
```

In a third terminal, start the dashboard:

```bash
cd dashboard
cp .env.example .env
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Set `VITE_API_URL` to the API URL if you use another port. An existing `dashboard/.env.local` can override `.env`; check it if the browser connects to the wrong backend.

## Test it yourself

Follow [the walkthrough](docs/DEMO.md) for a click-by-click test and interview script. Start with a **new fixed experiment** rather than changing a seeded example.

Run automated checks from the repository root:

```bash
npm ci --prefix src
npm test --prefix src -- --runInBand

npm ci --prefix dashboard
npm test --prefix dashboard
npm run lint --prefix dashboard
npm run build --prefix dashboard

# In the Python environment where requirements.txt is installed:
python -m pytest bandit-service -q
```

The suites include 76 backend tests, 10 dashboard tests and 15 Python tests. Browser walkthroughs are manual.

With the default Docker stack running and seeded, run the end-to-end API check:

```bash
WORKFLOW_API=http://127.0.0.1:3000 \
BANDIT_API_KEY=internal-service-key-change-me \
python3 tests/workflow_smoke.py
```

Adjust the port and shared key for a different local setup. This test refuses non-local URLs. It creates test experiments and verifies setup, demo isolation, duplicate handling, lifecycle guards, fixed/adaptive restrictions, the Python callback, decision persistence, and draft cleanup. Some completed test experiments remain visible afterward.

### Session integration tests

Create a disposable local PostgreSQL database named `sessioncheck` and set `SESSION_TEST_DATABASE_URL` to its local connection URL. The following commands seed that database in development mode and run the API in production mode on loopback. They check demo lockout, session rotation, current roles, request origin checks, timeouts and logout in both cookie configurations.

```bash
DATABASE_URL="${SESSION_TEST_DATABASE_URL:?}" NODE_ENV=development npm run migrate --prefix src
DATABASE_URL="$SESSION_TEST_DATABASE_URL" NODE_ENV=development npm run seed --prefix src
SESSION_CROSS_SITE=false node tests/session_smoke.cjs
SESSION_CROSS_SITE=true node tests/session_smoke.cjs
# With uvicorn on PATH and the Python requirements installed
node tests/workspaces.cjs
```

The [workspace suite](tests/workspaces.cjs) runs on the same disposable database. It creates two permanent accounts and two temporary demos, checks cross-workspace access and event batch rollback, tracks an SDK conversion, rotates and revokes a key, runs Python optimization, and verifies guest cleanup.

## Architecture

```text
React dashboard                         Your website's backend
  Cookie / admin or viewer                   Runtime API key
          │                                      │
          └─────────── Express API ────────────────┘
                         │       │
                    PostgreSQL   Redis (optional config cache)
                         │
                  Adaptive optimization request
                         ↓
                  Python / FastAPI
                  Beta posterior sampling
                         │
                  Authenticated callback
                         ↓
                  Express API → transaction → cache invalidation
```

**Stack:** React, Vite, React Router, Express, PostgreSQL with parameterized SQL, Redis, bcrypt, FastAPI, NumPy, SciPy, nginx, and Docker Compose.

### Assignment

The backend hashes `experimentId:userId` with SHA-256, converts the first eight hex characters to an integer, and takes modulo 100. It maps the bucket to ordered variant weight ranges. Configuration comes from Redis or PostgreSQL; the live assignment itself is not persisted per visitor.

An unchanged configuration gives the same assignment. Adaptive weight changes can move a returning visitor to another variant. This is deterministic bucketing, not sticky assignment across allocation changes.

### Events and metrics

A live event identifies an experiment, variant, visitor, and `exposure` or `conversion` type. The API verifies that the experiment is running and that the variant belongs to it. Conversions require an exposure for the same visitor and variant. A batch is committed or rolled back as a unit.

New events are deduplicated by experiment + variant + visitor + type + source. Each exposed visitor can convert once per variant and dataset. Metrics count these visitor–variant outcomes and persist aggregates in a metrics table. The dashboard currently requests recomputation when loading or refreshing results; this is not a streaming analytics pipeline.

Demo endpoints require an admin session and write only `demo` events. The runtime endpoint rejects attempts to label incoming events as demo data. Adaptive optimization reads only live aggregates.

### Adaptive allocation

For each variant, Python samples from `Beta(1 + conversions, 1 + exposures - conversions)` 10,000 times. The fraction of simulations where a variant has the largest sampled conversion rate determines its allocation, rounded to integer weights totaling 100%.

The callback checks that the experiment is running and adaptive, validates a complete allocation, updates weights in a transaction, and invalidates cached configuration. This suggests traffic allocation; it does not establish statistical significance or automatically ship a winner.

### Dashboard sessions

`POST /auth/login` returns the user and sets an HTTP-only session cookie. PostgreSQL stores a digest of the random session ID. The dashboard uses `GET /auth/me` to restore the session and `POST /auth/logout` to revoke it. Dashboard requests include credentials and the header `X-ExperimentHub-Request: 1`. SDK requests continue to use the runtime key.

The API checks the current database role on each authenticated request. Sessions expire after 30 minutes without an authenticated request or eight hours from sign-in, whichever comes first. Tabs in the same browser profile can share a session. Sign out before handing over a shared device.

## Deploy on Render

**Existing backend.** The [dashboard-only Blueprint](deploy/dashboard.render.yaml) builds the React app against the existing ExperimentHub API. For your own backend, change `VITE_API_URL` before deploying. Set the API cookie and origin settings below. For private workspaces set `DISABLE_REGISTRATION=true` on the API and `VITE_DISABLE_REGISTRATION=true` when building the dashboard. Generate a workspace key from **Connect** for each new workspace. This option reuses backend accounts, experiments and storage.

**New backend.** Use the following option to create an independent workspace.

[Deploy a new workspace](https://render.com/deploy?repo=https://github.com/Raam751/Experiment-hub) using [render.yaml](render.yaml). This creates a single Docker web service and an internal PostgreSQL database in Singapore. The React dashboard and Express API share an origin. The Python optimizer listens on loopback inside the container.

1. Review the Blueprint before applying it. Both resources default to the free plan. Free web services sleep after inactivity and [free databases expire after 30 days](https://render.com/docs/free). Choose durable storage before collecting real user data.
2. Wait for `/api/ready` to return `{"status":"ready"}`. Startup applies pending migrations and creates one owner on an empty database. No demo data is loaded.
3. Sign in with `owner@experimenthub.local` and the generated `BOOTSTRAP_ADMIN_PASSWORD` from the web service’s **Environment** page. Save it in a password manager. Updating that variable after initialization does not reset the owner. This self-hosted image defaults to private access.
4. Create your experiment and use **Connect**. On your application server set `EXPERIMENT_API_URL` to the service URL ending in `/api` and `EXPERIMENT_RUNTIME_KEY` to the key generated in **Connect**. Never ship these keys to the browser or share your workspace key across unrelated teams.
5. Use **Manual Deploy** for later code releases. The Blueprint disables automatic deploys from Git pushes.

## Configuration and deployment

The Node API reads `src/.env`; the dashboard reads Vite environment variables at build time. Python reads process environment variables.

- **Node:** `NODE_ENV=production`, `DATABASE_URL`, `FRONTEND_URL`, optional `REDIS_URL`, `BANDIT_SERVICE_URL`, `BANDIT_API_KEY`, and `RUNTIME_API_KEY`.
- **Session cookies** use HTTPS, `HttpOnly`, `Secure`, `Path=/` and `SameSite=Strict` in production. Prefer a same-origin `/api` proxy. For separate origins, set `FRONTEND_URL` to the exact HTTPS dashboard origin without a trailing slash. Separate multiple allowed origins with commas. If the dashboard and API are on different sites, also set `SESSION_CROSS_SITE=true` on the API to use `SameSite=None` and `Partitioned`. Verify login in your target browsers because cross-site cookie restrictions vary.
- **Python:** the same `BANDIT_API_KEY` and a `NODE_SERVICE_URL` reachable from the Python service.
- **Dashboard:** `VITE_API_URL`, pointing to the public HTTPS API for a separately hosted frontend. The Docker build uses `/api` through nginx. The [Vercel configuration](dashboard/vercel.json) proxies dashboard requests through `/api` for the existing Render backend and keeps the public URL in SDK examples. For a fork, replace both occurrences of the Render API URL in that file with your own backend and set `VITE_API_URL` to match.
- **Database TLS:** use the provider's URL configuration or `DATABASE_SSL=true`. Certificate verification defaults to enabled. Local Docker PostgreSQL uses no TLS.
- **Reverse proxy:** set `TRUST_PROXY` to the known proxy hop count for your host so rate limiting identifies clients correctly.

The original workspace can continue to use the server's `RUNTIME_API_KEY` until its first key rotation or revocation. New workspaces use individual high-entropy keys stored as SHA-256 digests. Production rejects keyless runtime requests. Local development permits keyless traffic only for the original workspace with no configured key and before any key change. The supplied Compose credentials and secrets are local-development defaults.

### Upgrading to this workflow

1. Back up the database and confirm you can sign in as an admin with an email other than `admin@experiment.io`. Bootstrap creates an owner only on an empty database.
2. Apply migrations through **011_workspaces.sql** before serving requests. Existing users and experiments stay together in workspace 1. Review the existing membership before launch. The migration scopes experiment names and creator references to a workspace.
3. Release the API and dashboard together. Old bearer tokens will stop working and everyone must sign in again. Check that the API URL, dashboard origins and cookie settings agree.
4. Verify sign-in, reload, sign-out and denial of signed-out access. Check experiment creation, source isolation and live tracking with a test experiment.

Migration 007 preserves existing events and snapshots as `legacy`, because their origin cannot be inferred reliably. Historical results remain accessible. Existing experiments become fixed-mode tests and retain their current weights. The migration does not create an admin account. Migration 008 adds optional demo patterns. Migration 009 adds conversion definitions, experience descriptions, and developer mapping keys; it preserves existing experiments and makes new API defaults generic. Older records have empty descriptions/definitions rather than fabricated ones.

`/health` checks API liveness. `/ready` checks access to the workspaces table. Check other migrations and the optimizer separately.

## Scope and limitations

This is a working experimentation prototype, not a production-ready experimentation suite.

- A conversion measures an action, not a person's stated preference or satisfaction.
- Wilson intervals describe uncertainty in individual rates; they are not a treatment-difference test, power calculation, sequential stopping rule, or automatic winner decision.
- Adaptive reallocation can expose a visitor to multiple variants. Those results are descriptive, and fixed-test intervals are not shown.
- One workspace per signup. Team invites, email verification and password reset are not available. Use a password manager.
- Access checks run in the Express API. Keep database credentials private and never roll back to a single-workspace API against a database containing multiple tenants.
- No visual website editor, guardrail metrics or automatic deployment of an experience.
- Further production work includes persistent/versioned assignments, concurrency-safe configuration changes, stronger operational monitoring, and dependency security updates.

## Repository layout

```text
dashboard/        React UI, workflow components, calculation tests
src/              Express API, services, SQL repositories, migrations, Jest tests
bandit-service/   FastAPI optimizer, schemas, Pytest tests
tests/            Local end-to-end API smoke test
docs/DEMO.md      Manual acceptance checks and interview walkthrough
docker-compose.yml
Makefile
```
