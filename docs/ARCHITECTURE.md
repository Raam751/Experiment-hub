[← ExperimentHub](../README.md)

# Architecture

The [system diagram](../README.md#architecture) shows how the dashboard and JavaScript SDK share the Express API.

## Experiment lifecycle

| State | Allowed actions |
| --- | --- |
| Draft | Edit variants. Launch with at least two variants, one control and weights totaling 100%. |
| Running | Collect live events, pause or end the experiment. |
| Paused | Resume or end. The API rejects new live events. |
| Ended | Save a decision and rationale. Ending is final. |

The builder creates a draft and a 50/50 pair in one transaction. [A rollback test](../src/__tests__/workflow.atomic.test.js) covers a failed variant insert.

## Assignment

The backend hashes `experimentId:userId` with SHA-256, converts the first eight hex characters to an integer, and takes modulo 100. It maps the bucket to ordered variant weight ranges. Fixed tests use this calculation directly and can read configuration from Redis.

In adaptive tests, the first assignment persists in PostgreSQL before exposure. The API reads current weights under a shared experiment lock, so a simultaneous optimizer update cannot split that decision. A unique key on experiment, data source and visitor resolves concurrent first visits. Dashboard previews only read. Live and demo assignments are separate. A direct exposure can establish an assignment if one does not exist, and a conflicting exposure is rejected. Identity still depends on the integrating app sending the same visitor ID.

## Events and metrics

A live event identifies an experiment, variant, visitor, and `exposure` or `conversion` type. The API verifies that the experiment is running and that the variant belongs to it. Conversions require an exposure for the same visitor and variant. A batch is committed or rolled back as a unit.

New events are deduplicated by experiment + variant + visitor + type + source. Each exposed visitor can convert once per variant and dataset. Metrics count these visitor–variant outcomes and persist aggregates in a metrics table. The dashboard requests recomputation when loading or refreshing results.

Demo endpoints require an admin session and write only `demo` events. The runtime endpoint rejects attempts to label incoming events as demo data. In permanent workspaces, adaptive optimization reads only live aggregates. The temporary checkout demo uses its own simulated outcomes.

## Fixed allocation

Fixed tests use the original weights throughout. The dashboard displays observed rates, relative lift and per-variant 95% Wilson intervals. The monthly impact scenario multiplies eligible monthly visitors by the absolute rate difference. It assumes full rollout and stable behavior.

## Adaptive allocation

For each variant, Python samples from `Beta(1 + conversions, 1 + exposures - conversions)` 10,000 times. The fraction of simulations won gives the proposed share. The optimizer raises shares below the floor, divides the remainder proportionally among the other arms, then uses largest-remainder rounding to total 100%.

| Setting when creating an adaptive experiment | Default | Accepted values |
| --- | --- | --- |
| `min_exposures` per variant | 100 | 20–1,000,000 unique exposed visitors |
| `min_weight` per variant | 5% | 1–49 whole percentage points, feasible across all arms |
| `optimizer_interval_minutes` | 60 for permanent workspaces, 0 for guests | 0 (manual), 15, 60, 360 or 1440 |

Thresholds lock at creation. Manual and scheduled optimization both require every arm to meet the exposure threshold. The API skips repeated calls with unchanged exposure and conversion totals. A late conversion counts as new evidence. The minimum is an operational guard, not a power calculation or a declaration of significance.

Admins can change the schedule with `PATCH /experiments/:id/optimizer-schedule` and a JSON body such as `{"optimizer_interval_minutes": 15}`. A guest can only trigger a manual update on demo results. When an experiment starts or resumes, PostgreSQL stores the next check time. The API looks for overdue live experiments at startup and once per minute, processing up to 20 sequentially per poll. Scheduled work resumes when the API wakes. An always-on API is needed for predictable timing.

Manual and scheduled requests share a two-minute PostgreSQL claim. The API releases the database connection while Python computes. The authenticated callback must consume that run ID once, under lock, while the experiment remains running and adaptive. It validates IDs, minimum shares and the total before committing all weights and invalidating cached configuration. Pausing, ending or changing the schedule cancels pending callbacks. Failed runs leave the last committed split in place.

## Dashboard sessions

`POST /auth/login` returns the user and sets an HTTP-only session cookie. PostgreSQL stores a digest of the random session ID. The dashboard uses `GET /auth/me` to restore the session and `POST /auth/logout` to revoke it. Dashboard requests include credentials and the header `X-ExperimentHub-Request: 1`. SDK requests continue to use the runtime key.

The API checks the current database role on each authenticated request. Sessions expire after 30 minutes without an authenticated request or eight hours from sign-in, whichever comes first. Tabs in the same browser profile can share a session. Sign out before handing over a shared device.

## Scope and limitations

ExperimentHub is a working prototype for binary outcomes.

- A conversion measures a completed action. Ratings, revenue, duration and cross-device attribution are outside the current model.
- Wilson intervals describe uncertainty in individual rates. Testing the difference, calculating power and setting a stopping rule remain separate tasks.
- Adaptive results are descriptive. Historical visitors who saw multiple versions before migration 014 may still appear in more than one arm. Changing visitor IDs can also cross arms.
- One workspace per signup. Team invites, email verification and password reset are not available. Use a password manager.
- Access checks run in the Express API. Keep database credentials private and never roll back to a single-workspace API against a database containing multiple tenants.
- No visual website editor, guardrail metrics or automatic deployment of an experience.
- Further production work includes assignment retention policies, auditing historical allocations, monitoring scheduler lag and dependency security updates.
