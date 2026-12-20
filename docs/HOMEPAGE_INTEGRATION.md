# Connect a real homepage signup experiment

ExperimentHub chooses a variant and stores events. Your website owns the two menus, the visitor session, and account creation. Variant names are descriptive labels; changing a name does not rewrite the UI.

## Contract between the systems

1. Your server creates or reads a stable anonymous visitor ID in a first-party session. Keep this identity when the visitor later signs up; do not replace it with a new account ID midway through the test.
2. Your server calls `POST /experiments/:id/assign` with `{ "user_id": "visitor-id" }`. Store the returned `variant.id` with the visitor ID in the session. Assignment does not record exposure.
3. Check `variant.implementation_key` against the supported layouts, such as `current` and `redesigned`. Return the supported key to the browser and render the matching component. Skip tracking for unknown keys.
4. After rendering, the browser calls your own exposure endpoint. Your server reads the IDs from the session and posts an `exposure` to ExperimentHub.
5. Your signup endpoint performs real account creation. Only after success does it enqueue a `conversion` with that same visitor ID and variant ID. A CTA click, form opening, or rejected signup is not a conversion.

The Connect tab contains server helpers tailored to the actual experiment and variant IDs. In a permanent workspace, choose **Connect → Generate key**. Set `EXPERIMENT_RUNTIME_KEY` on your server and point `EXPERIMENT_API_URL` at the [API for your installation](INTEGRATION.md). Never embed the key in a browser bundle. Start the experiment before collecting live events.

## Frontend adapter example

This is an integration sketch, not a standalone authentication application. Implement the three `/api/...` routes on your own website. Render the page only after its assignment request resolves; on assignment failure show the ordinary control page without claiming an experiment exposure.

```jsx
function AssignedHomepage({ assignment }) {
  const [tracked, setTracked] = useState(false);
  useEffect(() => {
    let mounted = true;
    fetch('/api/homepage-exposure', { method: 'POST' })
      .then(response => {
        if (!response.ok) throw new Error('Exposure not acknowledged');
        if (mounted) setTracked(true);
      })
      .catch(() => { /* Show retry; do not fabricate an exposure. */ });
    return () => { mounted = false; };
  }, [assignment.variantId]);
  const Menu = assignment.layout === 'redesigned' ? RedesignedMenu : CurrentMenu;
  return <><Menu /><SignupForm trackingReady={tracked} /></>;
}
```

`SignupForm` calls your real `/api/signup` route. Its submit button should follow the application's UX requirements: tracking failure must not prevent real users signing up. In this minimal sketch, `trackingReady` reports attribution readiness; production should use durable ordered delivery rather than block registration for analytics.

## Server-side signup boundary

```js
// Pseudocode: accountStore and outbox are your application's implementations.
async function completeSignup(req, res) {
  const assignment = req.session.homepageExperiment;
  // Validate input and perform your normal authentication/account-creation flow.
  // Ideally save the account and its outbox event in the same DB transaction.
  const account = await accountStore.createWithAnalyticsOutbox({
    input: validatedSignupInput(req),
    event: assignment ? {
      experiment_id: assignment.experimentId,
      variant_id: assignment.variantId,
      user_id: assignment.visitorId,
      type: 'conversion'
    } : null
  });
  res.status(201).json({ accountId: account.id });
}
```

The outbox worker delivers exposure before conversion and retries transient failures. ExperimentHub rejects conversions without a matching exposure. Do not invent an exposure when no UI was rendered. Preserve event ordering and handle permanently rejected events (for example after an experiment ends); retries alone cannot overcome lifecycle validation. Outbox delivery is a recommendation for your application, not an implemented ExperimentHub feature.

Never trust a browser-supplied variant ID for attribution; resolve it from the server session. Deduplicate account creation in your own authentication system; ExperimentHub only deduplicates analytics events. If signup happens on another domain or session, explicitly carry a validated attribution identifier. Consent and retention follow your application's requirements.

## What “120 additional signups a month” means

For 12,000 eligible monthly visitors, control conversion of 4% and treatment conversion of 5%:

`12,000 × (0.05 − 0.04) = 120 additional signups/month`

This is a full-rollout scenario relative to keeping control for everyone. The improvement is **1 percentage point**, or **25% relative lift**. A 50/50 test would have an expected incremental gain of 60 over the same traffic, assuming those rates hold. The application calculates point scenarios; it does not establish significance or guarantee future signups. Demo data cannot validate a business forecast.
