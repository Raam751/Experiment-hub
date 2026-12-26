import assert from 'node:assert/strict';
import test from 'node:test';
import { outline, resultsContext, reviewChecks } from '../src/utils/assistant.mjs';

test('local outlines work for different products without setting traffic or status', () => {
  for (const idea of ['Compare terminal vs command board for first lesson completion',
    'Landscape artwork versus character artwork for playback starts']) {
    const draft = outline(idea);
    assert.notEqual(draft.control_key, draft.treatment_key);
    assert.ok(draft.hypothesis.includes(draft.goal));
    assert.ok(!('mode' in draft || 'status' in draft));
  }
  assert.throws(() => outline('Generate a website'));
  assert.throws(() => outline('Compare board vs board for completions'));
});

test('design checks distinguish button clicks from confirmed purchases and flag combined changes', () => {
  const setup = { hypothesis: 'People will buy more because checkout is faster', goal: 'Purchase completed',
    conversion_definition: 'The visitor clicks on the pay button.',
    variants: [{ control: true, description: 'Old' }, { description: 'Change layout and button color' }] };
  assert.equal(reviewChecks(setup).length, 2);
  setup.conversion_definition = 'Count confirmed orders and exclude failed payment attempts.';
  assert.equal(reviewChecks(setup).length, 1);
});

const rows = [
  { is_control: true, variant_name: 'Full', exposures: '200', conversions: '88' },
  { is_control: false, variant_name: 'Short', exposures: '200', conversions: '103' }
];
test('insight calculations separate percentage points from lift and label adaptive and demo data', () => {
  const demo = resultsContext(rows, 'adaptive', 'demo');
  assert.match(demo.notes.join(' '), /Simulated.*Adaptive.*\+7\.5 percentage points/);
  assert.equal(demo.canAsk, false);
  assert.equal(resultsContext(rows, 'adaptive', 'demo', true).canAsk, true);
  assert.equal(resultsContext(rows, 'fixed', 'live', true).canAsk, false);
  assert.equal(resultsContext(rows, 'fixed', 'legacy', true).canAsk, false);
  assert.equal(resultsContext(rows, 'fixed', 'legacy').canAsk, false);
  assert.ok(resultsContext(rows, 'fixed', 'live').canAsk);
  assert.match(resultsContext([rows[0], { ...rows[1], conversions: 30, exposures: 100 }], 'fixed', 'live').notes[0], /-14\.0/);
});

test('insight questions wait for exposures on each arm and a conversion', () => {
  for (const metrics of [[], [rows[0]], [rows[0], { ...rows[1], exposures: 0, conversions: 0 }],
    rows.map(r => ({ ...r, conversions: 0 }))]) {
    const state = resultsContext(metrics, 'fixed', 'live');
    assert.equal(state.canAsk, false);
    assert.doesNotMatch(state.notes.join(' '), /NaN|Infinity/);
  }
});
