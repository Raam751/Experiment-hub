# <img src="dashboard/public/crest.svg" width="42" alt=""> ExperimentHub

Run A/B tests in your web app. Assign visitors to different experiences and compare payment, signup or lesson completion rates.

**[Try the demo on experiment-hub.raamtichkule.tech ↗](https://experiment-hub.raamtichkule.tech/)** · [Create a workspace](https://experiment-hub.raamtichkule.tech/register) · [JavaScript SDK](sdk/javascript/README.md) · [Run locally](#run-locally)

## Does a shorter checkout lead to more payments?

[![Connect maps two checkout forms to the same payment goal. Each gets 50% of traffic.](docs/images/connect.jpg)](docs/INTEGRATION.md)

The demo splits **400 simulated visitors** evenly between two forms. The goal is a confirmed payment.

![Simulated payment rates. Email and phone converted 88 of 200 visitors (44%). Phone only converted 103 of 200 (51.5%).](docs/images/results.jpg)

In this simulation, the shorter form recorded **15 more payments** (+7.5 percentage points).

> **Try it in two minutes**
>
> Choose **Try live demo** for a private 30-minute workspace without signup. In **Sandbox**, assign a visitor, simulate an exposure, then simulate a conversion. Open **Review results** to see the totals change from 400 to 401 exposures and 191 to 192 conversions. [Full walkthrough →](docs/DEMO.md)

## Gemini assistant

| In the dashboard | What Gemini can help with |
| --- | --- |
| **Draft from an idea** | Turn a question into editable variants, mapping keys and a conversion goal. |
| **Check the design** | Spot other changes that could affect the outcome and clarify what counts as success. |
| **Interpret results** | Explore a possible explanation for the observed gap in live conversion rates. |
| **Past experiments** | Suggest a follow-up test from up to three completed experiments. |

Choose **Try live demo**, then **Draft from an idea** or **Interpret results** with simulated checkout data. Registered admins can also review live results and past tests. Viewers can preview their own ideas. Gemini requires eligibility and consent, with a shared quota. Local checks remain available. [Setup and privacy →](docs/AI_PLAN.md)

## Connect your app

Your app renders each experience and confirms the outcome. Keep the workspace key and assignment on your server.

| When | JavaScript SDK | Checkout example |
| --- | --- | --- |
| A visitor arrives | `match = await hub.assign(id, visitorId)` | Use `match.key` to choose the form |
| The form appears | `await hub.expose(match)` | Count one exposure |
| Payment succeeds | `await hub.convert(match)` | Record the confirmed charge against the same assignment |

[Integration guide](docs/INTEGRATION.md) · [Working example app](sdk/javascript/examples/tasks/server.mjs) · [Homepage example](docs/HOMEPAGE_INTEGRATION.md)

## Architecture

Fixed allocation is the default. New adaptive experiments check for fresh outcomes hourly. By default, each variant needs **100 exposed visitors** and keeps **at least 5%** of new traffic. Set both thresholds in the builder and change the schedule in **Review results**.

```mermaid
flowchart LR
    UI[React dashboard] -->|Session cookie| API[Express API]
    App["Your server + JS SDK"] -->|Workspace key| API
    API --> DB[(PostgreSQL)]
    API -.-> Cache[Optional Redis cache]
    API -.->|User opt-in| AI[Gemini]
    API -->|Outcomes| Opt[FastAPI optimizer]
    Opt -->|Traffic weights| API
```

| Engineering question | Behavior | Tests |
| --- | --- | --- |
| Will returning visitors see the same UI? | Fixed tests use stable buckets. Adaptive tests store the visitor’s first assignment in PostgreSQL. | [Bucket boundaries](src/__tests__/assignment.test.js) · [Repeat visits](tests/adaptive.cjs) |
| Can retries inflate conversions? | Duplicate events count once. A conversion requires a matching exposure. | [Event lifecycle](tests/workflow_smoke.py) |
| Can one workspace access another? | The API scopes dashboard requests and SDK keys to a workspace. | [Workspace isolation](tests/workspaces.cjs) |
| Who can use Gemini? | The API checks session, role, data source, consent and shared usage limits. | [Assistant integration tests](tests/assistant.cjs) |
| How does adaptive traffic work? | Thompson sampling shifts new traffic within configured limits. The API rejects stale and incomplete updates. | [Sampling](bandit-service/test_thompson.py) · [Rollback](src/__tests__/internal.weights.test.js) |

[Architecture notes](docs/ARCHITECTURE.md) · [Run the tests](docs/DEVELOPMENT.md#test-it-yourself) · [Scope and limitations](docs/ARCHITECTURE.md#scope-and-limitations)

## Run locally

From the repository root, use Docker Compose with a disposable local database. Seeding resets the sample account.

```sh
docker compose up --build -d
docker compose exec api npm run migrate
docker compose exec api npm run seed
```

Open [localhost](http://localhost) and sign in with the local-only account `admin@experiment.io` / `Admin123`. [Setup without Docker](docs/DEVELOPMENT.md#without-docker)

## Deployment

[Heroku and monitoring](docs/HEROKU.md) · [512 MiB test](tests/dyno.cjs) · [Datadog dashboard](deploy/datadog-dashboard.json)

[Render guide](docs/DEPLOYMENT.md) · [Render Blueprint](render.yaml) · [Upgrade an existing installation](docs/DEPLOYMENT.md#upgrading-to-this-workflow)
