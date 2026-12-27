import assert from 'node:assert/strict';
import test from 'node:test';
import { optimizerProgress } from '../src/utils/optimizer.mjs';

const experiment = { min_exposures:100, last_optimizer_events:'200' };
const variants = [{id:1},{id:2}];
const counts = (a,b,c=0) => [{variant_id:2,exposures:b},{variant_id:1,exposures:a,conversions:c}];
test('only enable updates after each variant reaches the minimum', () => {
  for(const metrics of [[], counts('99',500), counts(1000,0), counts(200,200).slice(1)]) {
    assert.equal(optimizerProgress(experiment,variants,metrics).ready,false);
  }
  assert.equal(optimizerProgress(experiment,variants,counts('100','100')).ready,true);
});
test('do not reroll unchanged outcomes, but accept a late conversion', () => {
  assert.equal(optimizerProgress(experiment,variants,counts(100,100)).fresh,false);
  assert.equal(optimizerProgress(experiment,variants,counts(100,100,1)).fresh,true);
});
