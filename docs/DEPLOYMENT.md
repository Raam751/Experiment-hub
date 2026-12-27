[← ExperimentHub](../README.md)

# Deploy on Render

**Existing backend.** The [dashboard-only Blueprint](../deploy/dashboard.render.yaml) builds the React app against the existing ExperimentHub API. For your own backend, change `VITE_API_URL` before deploying. Set the API cookie and origin settings below. For private workspaces set `DISABLE_REGISTRATION=true` on the API and `VITE_DISABLE_REGISTRATION=true` when building the dashboard. Generate a workspace key from **Connect** for each new workspace. This option reuses backend accounts, experiments and storage.

**New backend.** Use the following option to create an independent workspace.

[Deploy a new workspace](https://render.com/deploy?repo=https://github.com/Raam751/Experiment-hub) using [render.yaml](../render.yaml). This creates a single Docker web service and an internal PostgreSQL database in Singapore. The React dashboard and Express API share an origin. The Python optimizer listens on loopback inside the container.

1. Review the Blueprint before applying it. Both resources default to the free plan. Free web services sleep after inactivity and [free databases expire after 30 days](https://render.com/docs/free). Choose durable storage before collecting real user data.
2. Wait for `/api/ready` to return `{"status":"ready"}`. Startup applies pending migrations and creates one owner on an empty database. No demo data is loaded.
3. Sign in with `owner@experimenthub.local` and the generated `BOOTSTRAP_ADMIN_PASSWORD` from the web service’s **Environment** page. Save it in a password manager. Updating that variable after initialization does not reset the owner. The [self-hosted image](../Dockerfile) defaults to private access.
4. Create your experiment and use **Connect**. On your application server set `EXPERIMENT_API_URL` to the service URL ending in `/api` and `EXPERIMENT_RUNTIME_KEY` to the key generated in **Connect**. Never ship these keys to the browser or share your workspace key across unrelated teams.
5. Use **Manual Deploy** for later code releases. The Blueprint disables automatic deploys from Git pushes.

## Configuration and deployment

### Upgrading adaptive experiments

Coordinate the API, Python service and dashboard release. Pause writes during the migration, back up PostgreSQL, then run `npm run migrate --prefix src` against the target database before starting the updated API. The optimizer and callback now exchange an expiring run ID. Mixed versions can reject updates.

Migration 014 keeps existing schedules manual. It pins adaptive visitors to their earliest known exposure per source and leaves previous events intact. A prior assignment without an exposure cannot be recovered. Running and paused adaptive experiments below the new floor transfer just enough future traffic from larger variants to restore exploration. For more than 20 arms the migration reduces the floor to a feasible whole percentage. More than 100 arms cannot fit a positive floor in 100 buckets and require manual review. Fixed experiments retain their allocation.

Migration 014 saves the original weights and timestamps for affected experiments in `optimizer_014_previous_weights` before rebalancing. This is a targeted rollback record. It does not replace a full backup. Review later allocation changes before restoring any old split.

The API polls while running and checks overdue work on startup. An idle host can delay checks. Review the schedule and last update under **Review results** after deploying.

The Node API reads `src/.env`. The dashboard reads Vite environment variables at build time. Python reads process environment variables.

- **Node:** `NODE_ENV=production`, `DATABASE_URL`, `FRONTEND_URL`, optional `REDIS_URL`, `BANDIT_SERVICE_URL`, `BANDIT_API_KEY`, and `RUNTIME_API_KEY`.
- **Session cookies** use HTTPS, `HttpOnly`, `Secure`, `Path=/` and `SameSite=Strict` in production. Prefer a same-origin `/api` proxy. For separate origins, set `FRONTEND_URL` to the exact HTTPS dashboard origin without a trailing slash. Separate multiple allowed origins with commas. If the dashboard and API are on different sites, also set `SESSION_CROSS_SITE=true` on the API to use `SameSite=None` and `Partitioned`. Verify login in your target browsers because cross-site cookie restrictions vary.
- **Python:** the same `BANDIT_API_KEY` and a `NODE_SERVICE_URL` reachable from the Python service.
- **Dashboard:** `VITE_API_URL`, pointing to the public HTTPS API for a separately hosted frontend. The Docker build uses `/api` through nginx. The [Vercel configuration](../dashboard/vercel.json) proxies dashboard requests through `/api` for the existing Render backend and keeps the public URL in SDK examples. For a fork, replace both occurrences of the Render API URL in that file with your own backend and set `VITE_API_URL` to match.
- **Database TLS:** use the provider's URL configuration or `DATABASE_SSL=true`. Certificate verification defaults to enabled. Local Docker PostgreSQL uses no TLS.
- **Reverse proxy:** set `TRUST_PROXY` to the known proxy hop count for your host so rate limiting identifies clients correctly.

The original workspace can continue to use the server's `RUNTIME_API_KEY` until its first key rotation or revocation. New workspaces use individual high-entropy keys stored as SHA-256 digests. Production rejects keyless runtime requests. Local development permits keyless traffic only for the original workspace with no configured key and before any key change. The supplied Compose credentials and secrets are local-development defaults.

### Upgrading to this workflow

1. Back up the database and confirm you can sign in as an admin with an email other than `admin@experiment.io`. Bootstrap creates an owner only on an empty database.
2. Apply migrations through **013_shared_assistant_usage.sql** before serving requests. Existing users and experiments stay together in workspace 1. Review the existing membership before launch. Migration 011 scopes experiment names and creator references to a workspace. Migration 012 adds the daily [assistant](AI_PLAN.md) usage counter. Migration 013 adds a shared budget across workspaces, including expired demos. Use the [Gemini setup guide](AI_PLAN.md#enable-gemini) before enabling shared access.
3. Release the API and dashboard together. Old bearer tokens will stop working and everyone must sign in again. Check that the API URL, dashboard origins and cookie settings agree.
4. Verify sign-in, reload, sign-out and denial of signed-out access. Check experiment creation, source isolation and live tracking with a test experiment.

Migration 007 preserves existing events and snapshots as `legacy`, because their origin cannot be inferred reliably. Historical results remain accessible. Existing experiments become fixed-mode tests and retain their current weights. The migration does not create an admin account. Migration 008 adds optional demo patterns. Migration 009 adds conversion definitions, experience descriptions, and developer mapping keys; it preserves existing experiments and makes new API defaults generic. Older records have empty descriptions/definitions rather than fabricated ones.

`/health` checks API liveness. `/ready` checks access to the workspaces table. Check other migrations and the optimizer separately.
