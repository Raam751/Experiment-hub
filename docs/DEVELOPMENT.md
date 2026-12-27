[← ExperimentHub](../README.md)

# Local development and tests

## Docker Compose

Prerequisites: Git, Docker, and Docker Compose. Run these commands from the repository root against a disposable local database.

```bash
docker compose up --build -d
docker compose exec api npm run migrate
docker compose exec api npm run seed
```

Open [http://localhost](http://localhost).

**Seeded local login:** `admin@experiment.io` / `Admin123`.

Seeding resets the demo admin password and updates sample experiments. The seeded account requires `NODE_ENV=development` or `test` outside Render. Production blocks the demo account even if it already exists in the database.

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

## Without Docker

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

Follow [the walkthrough](DEMO.md) for a click-by-click test and interview script. Start with a **new fixed experiment**.

Run automated checks from the repository root:

```bash
npm ci --prefix src
npm test --prefix src -- --runInBand

npm ci --prefix dashboard
npm test --prefix dashboard
npm run lint --prefix dashboard
npm run build --prefix dashboard

npm test --prefix sdk/javascript

# In the Python environment where requirements.txt is installed:
python -m pytest bandit-service -q
```

The browser walkthrough is manual. The automated suites cover the API, dashboard calculations, SDK and optimizer.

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
# Exercise the assistant with mock Gemini responses and no provider traffic
node tests/assistant.cjs
# With uvicorn on PATH and the Python requirements installed
node tests/workspaces.cjs
```

The [workspace suite](../tests/workspaces.cjs) runs on the same disposable database. It checks tenant isolation, SDK events, key rotation, Python optimization and guest cleanup. Its [adaptive test](../tests/adaptive.cjs) forces the next check due, runs two scheduler polls concurrently and verifies thresholds, returning visitors, delayed conversions and cancellation on pause. To test the upgrade on the disposable local database, run `psql -X "$SESSION_TEST_DATABASE_URL" -f tests/optimizer_upgrade.sql`. It creates an isolated schema in a transaction and rolls back at the end.

## SDK packaging

Run `npm test` in `sdk/javascript` for the SDK tests. Run `npm run bundle` there after SDK changes to regenerate the downloadable npm archive. Update the SDK filename and version in the dashboard when bumping the package version.

## Repository layout

```text
dashboard/        React UI, workflow components, calculation tests
src/              Express API, services, SQL repositories, migrations, Jest tests
bandit-service/   FastAPI optimizer, schemas, Pytest tests
tests/            Local end-to-end API smoke test
sdk/javascript/   JavaScript SDK, TypeScript declarations and sample task app
docs/             Walkthrough, integration, architecture and deployment guides
docker-compose.yml
Makefile
```
