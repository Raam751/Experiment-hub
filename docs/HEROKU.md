[← ExperimentHub](../README.md)

# One web dyno for the API and optimizer

```mermaid
flowchart LR
    User[Dashboard on Vercel] -->|/api proxy| API
    SDK[Customer server] -->|SDK| API
    subgraph Web [Heroku web dyno]
        API[Node API] -->|loopback| Python[Python optimizer]
        Python -->|apply weights| API
    end
    API --> PG[(External PostgreSQL)]
    API -. counts, latency, memory .-> DD[Datadog]
    API -. errors .-> S[Sentry]
    Python -. errors .-> S
```

## Reproduce the memory test

Use a local Docker engine with Linux cgroup v2, x86-64 image support and Node 22 or newer on the host. Run from the repo root. No cloud credentials are needed.

```sh
docker build --platform linux/amd64 --target backend -t experimenthub:dyno .
node tests/dyno.cjs experimenthub:dyno
node tests/dyno.cjs experimenthub:dyno --tls --monitor --soak
```

The [test](../tests/dyno.cjs) creates a disposable PostgreSQL container, runs the release command, then starts one API and one optimizer as an unprivileged user. Docker enforces a shared 512 MiB cap and zero swap. The load generator, database and [fake telemetry receiver](../tests/local-telemetry.cjs) run outside the cap.

| Stage | Checks |
| --- | --- |
| Base | 12 concurrent SDK clients, 720 visitors, 1,080 events, four demo workspaces and 24 optimizations |
| `--tls` | Use disposable PostgreSQL 18 with a temporary certificate. Check peer verification, reuse across a 61-second idle period and memory during 1,440 forced reconnects. Then run the selected workload over TLS. |
| `--monitor` | Inject one failed weight update, verify a successful retry, inspect both SDKs’ Sentry envelopes and Datadog batches, and reject a synthetic secret |
| `--soak` | Add at least two minutes of adaptive traffic, reaching 3,120 distinct visitors and 4,680 SDK events. Verify repeat assignments across four reallocations. |

The test reads the kernel peak counter, checks for limit hits and out-of-memory events, and verifies graceful shutdown. It exercises two-variant experiments. More concurrent optimizations, larger variant sets or a different runtime can change the peak. Recheck memory and response times on the target host.

### Why test idle connections?

Guest cleanup and the optimizer scheduler poll every minute. A 30-second pool timeout forced two new handshakes per minute even on a quiet site. The [database pool](../src/configs/db.js) now keeps idle connections for 120 seconds and builds the provider certificate store once per process. Every new connection still verifies the database certificate by default.

The [TLS probe](../tests/database-tls.cjs) measures the Node client separately before starting the API and Python optimizer. It fails if the client accepts an untrusted certificate or mismatched hostname, connection reuse breaks, or peak client RSS grows by 128 MiB. The subsequent 512 MiB test measures the complete app container.

### Local measurements

Docker Desktop on Apple silicon ran the Linux x86-64 app image with a separate PostgreSQL container. These are individual runs with zero limit hits and zero out-of-memory kills. The isolated client peaked at 89.7 MiB during 1,440 verified reconnects. The table reports whole-app peaks.

| Build and workload | Peak memory | Headroom under 512 MiB |
| --- | ---: | ---: |
| PostgreSQL 18 over TLS, base workload | 206.5 MiB | 305.5 MiB |
| PostgreSQL 18 over TLS, extended adaptive workload with monitoring | 359.0 MiB | 153.0 MiB |
| **Earlier PostgreSQL 16 runs without TLS** | | |
| Backend with monitoring disabled | 200.9 MiB | 311.1 MiB |
| Same backend with both integrations, including failure and retry | 242.1 MiB | 269.9 MiB |
| Extended adaptive workload with monitoring | 244.9 MiB | 267.1 MiB |
| Default combined dashboard and API with monitoring disabled | 199.0 MiB | 313.0 MiB |

The extended test completed 29 optimizations and recovered from one deliberate failure. Two local Sentry sources and all nine Datadog series were checked. Actual provider ingestion, real database latency and Heroku resource accounting still need a hosted test.

## Optional monitoring

Set these in server environment variables. Leave credentials blank to disable delivery. When running Python separately, export its settings in that process too. Keep credentials out of Vite, Git and Docker build arguments.

| Setting | Purpose |
| --- | --- |
| `SENTRY_DSN` | API error reporting. Python also uses this project unless given a separate DSN. |
| `SENTRY_OPTIMIZER_DSN` | Optional separate Python project |
| `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | Environment and optional deployed commit |
| `DD_API_KEY`, `DD_SITE` | Datadog API key and [site domain](https://docs.datadoghq.com/getting_started/site/), such as `datadoghq.com` or `datadoghq.eu` |
| `DD_ENV` | Environment tag. Defaults to `NODE_ENV`. |

**Sentry** receives error categories, file names, line numbers and service tags. The [API](../src/configs/sentry.js) and [optimizer](../bandit-service/monitoring.py) remove exception messages, payloads, user data, breadcrumbs and local variables before delivery. Filter by `service:experimenthub-api` or `service:experimenthub-optimizer`.

**Datadog** receives up to nine custom metrics through the [metrics API](https://docs.datadoghq.com/api/latest/metrics/submit-metrics/) once a minute and at shutdown. Review your account's custom metric allowance before enabling. The [publisher](../src/configs/datadog.js) uses fixed names and service and environment tags. Failed batches are dropped after a warning. No agent or tracing sidecar is required.

[Import the dashboard JSON](../deploy/datadog-dashboard.json) into a **new, empty dashboard**. [Import replaces its contents](https://docs.datadoghq.com/dashboards/configure/). Filter by environment. The memory graph shows current usage sampled at flush time. The whole-container series requires a readable cgroup v2 `memory.current`. Node RSS remains available separately. Optimizer duration includes the HTTP round trip and database callback. One failed callback can produce two HTTP 5xx responses and one failed optimization.

## Before switching live traffic

For Heroku Postgres Essential, enable `DATABASE_SSL=true` and set `DATABASE_SSL_CA` to the PEM contents of the [AWS RDS trust bundle for the database region](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html). Keep certificate verification enabled. Leave the provider-managed database URL intact. See [Heroku's TLS guide](https://devcenter.heroku.com/articles/connecting-heroku-postgres). Use a separate attachment for a rehearsal before promoting a migrated database.

1. Confirm the hosting plan and credit balance. Back up PostgreSQL. For a rehearsal, use a separate database so the scheduler cannot run against production.
2. Use the [Heroku container stack](https://devcenter.heroku.com/articles/build-docker-images-heroku-yml) with [heroku.yml](../heroku.yml). The `backend` target skips dashboard assets. Release runs migrations and initializes an owner only if there are no users. The web process binds Node to `$PORT` and keeps Uvicorn on loopback.
3. Configure the externally reachable `DATABASE_URL`, the provider's TLS settings and existing `RUNTIME_API_KEY`. Use a strong `BANDIT_API_KEY` for both local processes. A new empty installation also needs `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (16–72 bytes). Preserve any [Gemini settings](AI_PLAN.md#enable-gemini).
4. Set exact HTTPS dashboard origins in `FRONTEND_URL`, `SESSION_CROSS_SITE=false` for the same-origin proxy, and a verified `TRUST_PROXY` hop count. Registration and demos default to private in this image. Set `DISABLE_REGISTRATION=false` and `DISABLE_DEMO=false` for a public installation.
5. Check `/health`, `/ready`, login, an SDK assignment and an optimizer callback before moving users. Coordinate scheduler ownership and pause writes during the change.
6. Update the `/api` rewrite in [dashboard/vercel.json](../dashboard/vercel.json) to the new API origin with `/:path*`. Set `VITE_DASHBOARD_API_URL=/api`, `VITE_API_URL` to the public API origin and `VITE_DISABLE_REGISTRATION=false` for public access. Update SDK consumers' `EXPERIMENT_API_URL` too. Keep the old endpoints available for rollback until validation is complete.

The default Docker build still includes the dashboard and mounts the API under `/api`. Test that route with `docker build --platform linux/amd64 -t experimenthub:combined .` followed by `node tests/dyno.cjs experimenthub:combined --dashboard`.
