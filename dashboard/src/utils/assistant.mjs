// Browser-only helpers. These never call a provider or depend on an AI key.
export function outline(idea) {
  const parts = idea.trim().match(/^(?:compare\s+)?(.{1,90}?)\s+(?:vs\.?|versus|against)\s+(.{1,90}?)\s+(?:for|to increase|to improve)\s+(.{1,90}?)\.?$/i);
  if (!parts) throw new Error('Use “Compare A vs B for goal” with a short name for each experience.');
  const [control, treatment, goal] = parts.slice(1).map(s => s.trim());
  if (!control || !treatment || !goal || control.toLowerCase() === treatment.toLowerCase()) {
    throw new Error('Choose two different experiences and a measurable goal.');
  }
  const key = (value, role) => role + '_' + (value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'experience');
  return {
    name: control + ' vs ' + treatment,
    hypothesis: 'Switching from ' + control + ' to ' + treatment + ' will increase ' + goal + '.',
    goal, conversion_definition: 'Count ' + goal + ' once per exposed visitor when your application confirms success.',
    control, treatment, control_key: key(control, 'current'), treatment_key: key(treatment, 'test'),
    control_description: 'Show ' + control + ' as the baseline.',
    treatment_description: 'Show ' + treatment + ' and keep the rest of the experience unchanged.'
  };
}

export function reviewChecks({ hypothesis, goal, conversion_definition: definition, variants, mode }) {
  const notes = [];
  if (!hypothesis || !/\b(because|by|reduces?|helps?|makes?|removes?)\b/i.test(hypothesis)) {
    notes.push('Explain why the change might affect visitor behavior.');
  }
  if (/^(success|conversion|engagement|goal completed|better|clicks?)$/i.test(goal.trim()) ||
      /(?:revenue|satisfaction|time spent|preference|rating)/i.test(goal)) {
    notes.push('Choose a specific action that each visitor can complete once.');
  }
  if (!definition || definition.length < 24 || definition.includes('when your application confirms success')) {
    notes.push('Name the exact confirmation event and specify which attempts to exclude.');
  } else if (/payment|sign.?up|purchase|complet/i.test(goal) && /click|tap/i.test(definition) &&
      !/confirm|success|exclud|not |reject/i.test(definition)) {
    notes.push('A click can precede success. Check the completed action at its source.');
  }
  const descriptions = variants.map(v => v.description?.trim().toLowerCase());
  if (descriptions.some(d => !d) || new Set(descriptions).size !== descriptions.length) {
    notes.push('Give each variant a distinct description of what visitors experience.');
  }
  if (variants.some(v => !v.control && /\b(and|also|plus)\b/i.test(v.description) &&
      !/keep|unchanged/i.test(v.description))) {
    notes.push('Check whether the treatment changes several things at once. Isolate the change you want to measure.');
  }
  if (mode === 'adaptive') notes.push('Traffic updates can move returning visitors. Treat comparisons as descriptive.');
  return notes;
}

export function resultsContext(metrics, mode, source, guest = false) {
  const rows = metrics.map(m => ({
    name: m.variant_name, control: m.is_control,
    exposures: Number(m.exposures), conversions: Number(m.conversions)
  }));
  const baseline = rows.find(r => r.control);
  const notes = [];
  if (source === 'demo') notes.push('Simulated outcomes are for practice. Validate any idea with live visitors.');
  if (source === 'legacy') notes.push('The origins of these historical events are unknown.');
  if (mode === 'adaptive') notes.push('Adaptive weights can move repeat visitors between variants.');
  const complete = baseline && rows.length >= 2 && rows.every(r =>
    r.exposures > 0 && r.conversions >= 0 && r.conversions <= r.exposures);
  if (!complete) notes.push('Check exposure tracking and collect observations for every variant before comparing rates.');
  else if (!rows.some(r => r.conversions)) notes.push('No conversions yet. Verify the completion event and its matching exposure.');
  else {
    for (const row of rows.filter(r => !r.control)) {
      const delta = 100 * (row.conversions / row.exposures - baseline.conversions / baseline.exposures);
      notes.push(row.name + ' vs ' + baseline.name + ' · ' + (delta >= 0.05 ? '+' : '') +
        (Math.abs(delta) < 0.05 ? '0.0' : delta.toFixed(1)) + ' percentage points observed.');
    }
    notes.push('A rate difference alone cannot establish a winner.');
  }
  return { notes, snapshot: JSON.stringify(rows),
    canAsk: Boolean(source === (guest ? 'demo' : 'live') && complete && rows.some(r => r.conversions)) };
}
