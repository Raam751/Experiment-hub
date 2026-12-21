[← ExperimentHub](../README.md)

# Experiment assistant

| Where | Local behavior | Optional Gemini request |
| --- | --- | --- |
| New experiment → Draft from an idea | Parse “Compare A vs B for goal” into an editable outline | Draft the question, outcome, experiences and keys from free text |
| Review & create or Define on a draft → Check the design | Flag vague goals, click attribution and possible confounders | Ask a design question and a measurement question |
| Review results → Interpret results | Calculate percentage-point gaps and explain missing or simulated data | Suggest a tentative explanation and follow-up question |
| Draft from an idea → Past experiments | Available in mock mode with sample history | Suggest an editable follow-up from up to three completed workspace tests |

**Apply to form** replaces the question and experiences only. Review the fields before creating the draft. The assistant cannot save experiments, launch them, update weights or choose a winner. Statistical calculations remain in the app.

## Try the checkout example

In an enabled workspace, open **New experiment → Draft from an idea** and enter this prompt.

> Our checkout asks for email and phone. What if we only require a phone number? Count a purchase when the payment provider confirms the charge.

Review the draft before applying it. The two versions should use the same payment flow. A click on the payment button should never count as a purchase. Use **Check the design** to review how you will verify the charge.

## Try it without Google

Use a disposable local database. Run these commands from the repository root.

```sh
GEMINI_MOCK=true docker compose up --build -d
docker compose exec api npm run migrate
docker compose exec api npm run seed
```

For a [non-Docker setup](DEVELOPMENT.md#without-docker), apply migrations and set `GEMINI_MOCK=true` in `src/.env` before restarting Express.

1. Sign in with the [local development account](DEVELOPMENT.md#docker-compose). Guest demos only use local checks.
2. Choose **New experiment → Draft from an idea → Preview mock response**. The sample always compares a terminal with a command board. It ignores the idea text.
3. **Apply to form** and continue to **Check the design**. All mock responses are fixtures, labeled in the interface. Mock mode takes priority over the provider key in development and tests. It is unavailable in production.
4. For a custom outline, enter “Compare landscape artwork vs character artwork for playback starts” and choose **Build local outline**. Refine the conversion definition before launch.

## Enable Gemini

The default model is `gemini-3.5-flash-lite`. Check the [free tier and quotas](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.5-flash-lite) for your project. For a free-only trial use a project without billing. The app cannot determine your Google billing tier.

1. Use [Google AI Studio](https://aistudio.google.com/apikey) to create a key. Keep it out of source control, browser code and `VITE_*` variables.
2. For a local non-Docker run, set `GEMINI_MOCK=false` and `GEMINI_API_KEY` in the API's private `src/.env`. Restart Express. The example Compose file passes only the mock flag.
3. For a hosted API, use environment secrets and explicitly set `GEMINI_WORKSPACE_IDS` to a comma-separated list of authorized workspace IDs. Blank disables provider access on hosted instances. Apply migration 012 before enabling requests. To limit access to one existing admin within the allowed workspaces, set `GEMINI_ADMIN_EMAIL` to their exact login email. The API checks this configuration at startup without contacting Google.
4. In an eligible permanent admin workspace, expand the assistant. Confirm the data to share for that request, then choose **Ask Gemini** or **Suggest a follow-up**.

Review [Google's terms](https://ai.google.dev/gemini-api/terms) for age, location and data-use restrictions before enabling access. Google may use unpaid inputs and responses for improvement and human review. Never send personal, confidential or sensitive information. Use synthetic content for testing. Free-tier deployment is unsuitable for unrestricted public access.

## Data and failure handling

- Drafting sends just the idea. Review sends the hypothesis, goal, conversion definition, mode, variant names, roles and descriptions.
- Results use the selected experiment's latest live snapshot, including hypothesis, goal, mode, variant names, roles, counts and calculated rates. Refresh stale results. All variants need exposure and at least one conversion must exist overall.
- History selects up to three recently updated ended experiments with live snapshots covering every arm. It shares hypotheses, goals, modes, variant names, roles and counts. It excludes decisions, raw events, visitor identifiers and authentication fields. Free text may still contain private details. Review it first.
- The [Gemini client](../src/services/gemini.service.js) requests [structured JSON](https://ai.google.dev/gemini-api/docs/structured-output) with storage disabled and checks it with Zod. Schema checks cannot guarantee accurate advice. The application stores a daily usage counter only. Applied suggestions become ordinary experiment data when saved.
- Limits per workspace are three requests per minute per API instance and ten provider attempts per UTC day across instances. Failed provider calls use an attempt. The timeout is 20 seconds. Google can impose lower limits. Manual creation and local calculations remain available after an error.

## Verification

Run `npm test --prefix src -- --runInBand` and `npm test --prefix dashboard`. With a migrated disposable [sessioncheck database](DEVELOPMENT.md#session-integration-tests), run `node tests/assistant.cjs` using `SESSION_TEST_DATABASE_URL`. The integration test intercepts Gemini requests, checks workspace isolation, stale results and concurrency, then exercises keyless mock mode. These tests do not establish live model quality or availability.
