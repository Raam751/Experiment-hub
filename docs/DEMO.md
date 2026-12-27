# Test and demonstrate ExperimentHub

The primary workflow is **Define → Connect → Sandbox → Review results**. It applies to any experience with a measurable binary outcome. Homepage and checkout screens live under **Examples · optional UI previews** and are not implementations of your experiment.

## Two-minute hosted walkthrough

1. Open [ExperimentHub](https://experiment-hub.raamtichkule.tech/) signed out and choose **Try live demo**. Each visit starts a private 30-minute session. There is no shared demo password.
2. Show **Shorter checkout**. Both forms have 200 synthetic exposures. Email and phone had 88 payments (44%), while phone only had 103 (51.5%). Explain why the observed 7.5 percentage point difference alone cannot declare a winner.
3. Choose **Open sandbox → Assign visitor → Simulate exposure → Simulate conversion → View sandbox results**. The new visitor adds one exposure and one conversion.
4. Click **Optimize demo traffic** and compare the previous split to the updated weights. This runs Thompson Sampling on synthetic data. In permanent workspaces only live outcomes can update adaptive weights.
5. **Start a fresh workspace** signs out of the demo and opens signup. A new owner gets an empty workspace. Generate an SDK key inside **Connect** and keep it on the application server.

## Start locally

Follow the [local setup instructions](DEVELOPMENT.md) and apply all migrations. Open [the local dashboard](http://localhost). Sign in with the seeded local admin `admin@experiment.io` / `Admin123`. Do not use these development credentials in production.

You act as the **product manager/admin** while defining a test. In Sandbox, you simulate visitor actions and developer event calls. The real product's developer implements the experiences and tracking. Workspace members with the viewer role can inspect results but cannot create experiments or send sandbox events.

Local changes do not update GitHub or the hosted deployment.

## Five-minute walkthrough: payment workflow

1. Click **+ New Experiment**. The builder starts empty. Either fill it yourself or expand **Optional starting templates** and choose **Checkout form**. Use a unique name.
2. Define a hypothesis, such as “Reducing optional fields will increase successful payments.” Set goal **Payment completed** and definition **Record only after the payment provider confirms success; exclude failures and button clicks.**
3. Describe the control and treatment. For example: existing full form versus a shorter form with optional email removed. Give each a distinct developer mapping key, such as `checkout_full` and `checkout_short`. These keys are references, not executable code.
4. Keep fixed 50/50 allocation and create the draft. In **Connect**, compare the variant IDs, mapping keys and conversion event. Use the question marks for descriptions, **Copy developer brief** for the handoff and **Integration code** for tailored examples.
5. Open **Sandbox**, then **Assign visitor**. A visitor and variant appear in the trace. No exposure or conversion is recorded. Conversion is disabled.
6. Click **Simulate exposure**. This manually represents showing the actual experience; it does not render a checkout or make a payment. Conversion becomes enabled.
7. Click **Simulate conversion**. The trace shows the same visitor and variant in both events. The button disables after success.
8. Open **View sandbox results**. Demo traffic shows one exposure and one conversion. Switch to **Live traffic**: it remains empty. One successful simulated visitor does not establish a winning variant.
9. Assign another visitor and record only exposure to represent abandonment. A new visitor can receive the same variant; hashing does not alternate A and B. Use **Generate demo traffic** only for explicitly synthetic exploration.
10. Visit **Examples · optional UI previews** to explore the predefined homepage and checkout illustrations. They are optional teaching examples; their actions also write only Demo traffic, never proof that your real payment goal happened.

## From sandbox to a real product

Your product obtains an assignment using a persistent visitor ID, maps the variant ID/key to its own implementation, records exposure when shown, and records conversion when the defined success condition occurs. Preserve the same identity and variant through the whole flow. Keep runtime keys on the server. Start the experiment before live collection; paused and ended experiments reject live events.

A payment integration should use the provider-confirmed payment outcome. Analytics retry must not charge the customer again. Your application owns webhook verification, order/payment processing, and reliable event delivery. ExperimentHub does not process payments.

Other uses follow the same pattern: a thumbnail can measure playback started; navigation can measure a collection-page visit. Email/SMS requires your own sending, identity and observation integration. Delivery is not proof that someone viewed the content. Revenue, quantity, time-to-completion and preference ratings are not supported by the binary metric model.

## Review and explain results

- Counts deduplicate visitor–variant events within each source. Conversion requires a matching exposure.
- Observed rates and relative lift are descriptive. Fixed tests show per-variant Wilson intervals, not a significance test of the difference or an automatic stopping rule.
- Monthly scenarios use eligible traffic × the observed absolute rate difference. They assume full rollout and stable rates; they are not forecasts. Both variants need exposures. Traffic and target inputs start blank.
- Plan duration and sample size before a real decision. End the experiment when appropriate and record a rationale. Ending does not deploy a variant.
- For an adaptive test, select **Adaptive · Thompson sampling** in the final builder step. Set exposures per variant, the minimum share and the check interval. In **Review results**, watch progress for each variant. New traffic can shift after all arms qualify. Use the same visitor ID before and after an update to show that returning visitors stay on their original variant. Permanent workspaces use live outcomes only. Guest demos use manual checks with simulated data.

## Interview explanation

“ExperimentHub separates experiment configuration from experience implementation. A PM defines the question, experiences and success condition; a developer maps variant IDs to product behavior and instruments the lifecycle. The sandbox demonstrates assignment, exposure validation, deduplication and conversion attribution without polluting live metrics. The same contract supports payment flows, layouts, assets and campaigns, within the current binary-outcome model.”

Be candid about boundaries: no visual website editor, automatic signup/payment detection, campaign sender, preference survey, automated winner selection, or production-grade attribution window. In shared mode, [Gemini assistance](AI_PLAN.md) is optional in demo and permanent workspaces. On the demo results screen, choose **Draft from an idea** or **Interpret results**. Use synthetic content only. The application keeps demo results separate from live data.

## Troubleshooting

- **Cannot reach API:** check the API is running and frontend API URL/proxy is configured; `/health` checks liveness and `/ready` checks basic DB access.
- **Missing columns:** apply all migrations through 013 to the database actually used by the API.
- **Sandbox unavailable:** use admin access and a draft/running experiment with at least two variants totaling 100%.
- **Conversion rejected:** record matching exposure first. Use the same visitor and variant.
- **Old records lack definitions:** migration preserves them without inventing descriptions. Confirm the success condition before integration; create a new fully specified experiment for a fresh comparison.
