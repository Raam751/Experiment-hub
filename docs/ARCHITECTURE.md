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

The backend hashes `experimentId:userId` with SHA-256, converts the first eight hex characters to an integer, and takes modulo 100. It maps the bucket to ordered variant weight ranges. The API reads configuration from Redis or PostgreSQL and computes the assignment without storing a row for each visitor.

An unchanged configuration gives the same assignment. Adaptive weight changes can move a returning visitor to another variant.

## Events and metrics

A live event identifies an experiment, variant, visitor, and `exposure` or `conversion` type. The API verifies that the experiment is running and that the variant belongs to it. Conversions require an exposure for the same visitor and variant. A batch is committed or rolled back as a unit.

New events are deduplicated by experiment + variant + visitor + type + source. Each exposed visitor can convert once per variant and dataset. Metrics count these visitor–variant outcomes and persist aggregates in a metrics table. The dashboard requests recomputation when loading or refreshing results.

Demo endpoints require an admin session and write only `demo` events. The runtime endpoint rejects attempts to label incoming events as demo data. In permanent workspaces, adaptive optimization reads only live aggregates. The temporary checkout demo uses its own simulated outcomes.

## Fixed allocation

Fixed tests use the original weights throughout. The dashboard displays observed rates, relative lift and per-variant 95% Wilson intervals. The monthly impact scenario multiplies eligible monthly visitors by the absolute rate difference. It assumes full rollout and stable behavior.

## Adaptive allocation

For each variant, Python samples from `Beta(1 + conversions, 1 + exposures - conversions)` 10,000 times. The fraction of simulations where a variant has the largest sampled conversion rate determines its allocation, rounded to integer weights totaling 100%.

The callback checks that the experiment is running and adaptive, validates a complete allocation, updates weights in a transaction, and invalidates cached configuration. An admin triggers the update. It changes traffic weights without declaring statistical significance or shipping a winner.

## Dashboard sessions

`POST /auth/login` returns the user and sets an HTTP-only session cookie. PostgreSQL stores a digest of the random session ID. The dashboard uses `GET /auth/me` to restore the session and `POST /auth/logout` to revoke it. Dashboard requests include credentials and the header `X-ExperimentHub-Request: 1`. SDK requests continue to use the runtime key.

The API checks the current database role on each authenticated request. Sessions expire after 30 minutes without an authenticated request or eight hours from sign-in, whichever comes first. Tabs in the same browser profile can share a session. Sign out before handing over a shared device.

## Scope and limitations

ExperimentHub is a working prototype for binary outcomes.

- A conversion measures a completed action. Ratings, revenue, duration and cross-device attribution are outside the current model.
- Wilson intervals describe uncertainty in individual rates. Testing the difference, calculating power and setting a stopping rule remain separate tasks.
- Adaptive reallocation can expose a visitor to multiple variants. Those results are descriptive, and fixed-test intervals are not shown.
- One workspace per signup. Team invites, email verification and password reset are not available. Use a password manager.
- Access checks run in the Express API. Keep database credentials private and never roll back to a single-workspace API against a database containing multiple tenants.
- No visual website editor, guardrail metrics or automatic deployment of an experience.
- Further production work includes persistent/versioned assignments, concurrency-safe configuration changes, stronger operational monitoring, and dependency security updates.
