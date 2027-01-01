import test from 'node:test';
import assert from 'node:assert/strict';
import { developerBrief, mappingKey, trackingCounts } from '../src/utils/connect.mjs';
import { sdkExamples } from '../src/utils/sdk.mjs';

const base = 'https://api.example.test';
const experiment = {
  id: 9, name: 'Lesson format', status: 'running', mode: 'adaptive',
  goal: 'Lesson completed', conversion_definition: 'The server saves a passing score.',
  runtime_key: 'secret-value'
};
const variants = [
  { id: 13, name: 'Text', is_control: true, weight: 60, description: 'Show a tutorial.', apiKey: 'secret-value' },
  { id: 42, name: 'Video', is_control: false, weight: 40, implementation_key: 'lesson_video' }
];

test('the handoff and SDK use the same explicit and fallback variant keys', () => {
  const keys = variants.map(mappingKey);
  assert.deepEqual(keys, ['variant_13', 'lesson_video']);
  const brief = developerBrief(experiment, variants, base, false);
  const { server } = sdkExamples(base, experiment.id, keys);
  for (const key of keys) {
    assert.ok(brief.includes(key));
    assert.ok(server.includes(key));
  }
  assert.match(brief, /Control #13 · Text \(60%\).*Show a tutorial/);
  assert.match(brief, /Treatment #42 · Video \(40%\)/);
  assert.match(brief, /Adaptive/);
  assert.match(brief, /Lesson completed\nThe server saves a passing score/);
  assert.ok(brief.includes('EXPERIMENT_API_URL=' + base));
  assert.doesNotMatch(brief, /secret-value|Demo only/);
});

test('demo handoff flags temporary IDs and a missing conversion definition', () => {
  const brief = developerBrief({ ...experiment, mode: 'fixed', conversion_definition: null }, variants, base, true);
  assert.match(brief, /Demo only.*replace these example IDs/);
  assert.match(brief, /Allocation: Fixed/);
  assert.match(brief, /Confirm the exact success condition/);
  assert.doesNotMatch(brief, /undefined|null|secret-value/);
});

test('tracking sums numeric and string counts across variants, including empty experiments', () => {
  assert.deepEqual(trackingCounts([]), { exposures: 0, conversions: 0 });
  assert.deepEqual(trackingCounts([
    { exposures: '100', conversions: '37' },
    { exposures: 50, conversions: 0 },
    { exposures: '40', conversions: 9 }
  ]), { exposures: 190, conversions: 46 });
});

test('web quick start uses this test’s mappings and keeps credentials on the server', () => {
  const { web } = sdkExamples(base, experiment.id, variants.map(mappingKey));
  const [route, browser] = web.split('// 2. Browser');
  assert.ok(route.includes(base));
  assert.match(route, /experimentId: 9/);
  assert.ok(route.includes('["variant_13","lesson_video"]'));
  assert.match(route, /process.env.EXPERIMENT_RUNTIME_KEY/);
  assert.doesNotMatch(browser, /EXPERIMENT_RUNTIME_KEY|secret-value/);
  assert.match(browser, /await render\(\)[\s\S]+match.shown\(\)[\s\S]+match.completed\(\)/);
});
