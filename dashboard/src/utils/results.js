// Wilson score interval for a binary proportion. Descriptive uncertainty only;
// not an experiment stopping rule or a test of a treatment-control difference.
export function wilsonInterval(conversions, exposures) {
  if (!Number.isFinite(exposures) || exposures <= 0 || conversions < 0 || conversions > exposures) return null;
  const z2 = 1.96 ** 2;
  const p = conversions / exposures;
  const denominator = 1 + z2 / exposures;
  const center = (p + z2 / (2 * exposures)) / denominator;
  const half = 1.96 * Math.sqrt(p * (1-p) / exposures + z2 / (4 * exposures ** 2)) / denominator;
  return [Math.max(0,center-half), Math.min(1,center+half)];
}

// Full-rollout scenario, not a forecast or statistical significance test.
export function monthlyImpact(visitors, control, treatment) {
  if (!Number.isFinite(visitors) || visitors <= 0) return null;
  for (const row of [control, treatment]) {
    if (!row) return null;
    const n=Number(row.exposures), c=Number(row.conversions);
    if (!Number.isFinite(n) || !Number.isFinite(c) || n<=0 || c<0 || c>n) return null;
  }
  return visitors * (Number(treatment.conversions)/Number(treatment.exposures) - Number(control.conversions)/Number(control.exposures));
}
