# Proposed AI experiment assistant

Status: **planned, not connected or implemented**. No provider or API key is required for the current workflow.

## Useful first release

- Turn a PM's question into an editable hypothesis, measurable goal, and two experience descriptions.
- Identify ambiguous goals: a signup-button click versus a successfully created account.
- Draft a developer implementation checklist and suggest possible confounders.
- Explain supplied aggregate results in plain language, including insufficient data, absolute versus relative lift, and monthly-impact assumptions.

The assistant proposes changes to a draft. The PM previews and explicitly applies them. Starting, stopping, reallocating traffic, choosing a winner, and deploying a UI remain explicit user actions. Thompson Sampling is already a statistical allocation algorithm; it is not GenAI.

## Integration outline

Add an authenticated, rate-limited server endpoint for draft suggestions. Keep the provider key on the server. Send only the hypothesis, variant descriptions, goal and aggregate results needed for that request. Exclude visitor IDs, event logs, credentials, and signup details.

Require a validated structured response: hypothesis, goal, variant descriptions, questions, rationale, and limitations. Enforce length limits and allowlisted fields. Treat user-provided experiment descriptions as data, not tool instructions. The model receives no database mutation, lifecycle, deployment, or weight-update tools.

Calculate rates, intervals and impact in deterministic application code, then pass those values to the assistant. Do not let it invent numbers or turn observed lift into a significance claim. Label output as an AI suggestion; retain the original draft until the user applies it. Timeouts, invalid responses and provider failures should leave the normal workflow usable.

Before shipping, evaluate examples with no observations, zero conversions, uneven traffic, misleading goals, contradictory instructions and adaptive results. Verify that it requests missing context and does not assert a winner from inadequate evidence. Provider/model selection, usage budget, and deployment secrets come after this workflow is accepted.
