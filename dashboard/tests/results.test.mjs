import test from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval } from '../src/utils/results.js';
test('no interval without exposed visitors', () => assert.equal(wilsonInterval(0,0),null));
test('one conversion does not imply a certain 100% rate', () => {
 const [low,high]=wilsonInterval(1,1);
 assert.ok(low>.20 && low<.21); assert.ok(Math.abs(high-1)<1e-10);
});
test('zero conversions still permits a nonzero population rate', () => {
 const [low,high]=wilsonInterval(0,100);
 assert.ok(low<1e-10 && high>.03 && high<.04);
});
test('larger samples narrow the uncertainty at equal observed rates', () => {
 const small=wilsonInterval(5,10),large=wilsonInterval(500,1000);
 assert.ok(large[1]-large[0]<small[1]-small[0]);
 assert.ok(Math.abs((large[0]+large[1])/2-.5)<1e-10);
});
test('impossible outcome counts have no interval', () => {
 assert.equal(wilsonInterval(11,10),null); assert.equal(wilsonInterval(-1,10),null);
});

import { monthlyImpact } from '../src/utils/results.js';
const baseline={exposures:1000,conversions:40}, treatment={exposures:1000,conversions:50};
test('monthly impact uses absolute rate difference, not relative lift', () => assert.ok(Math.abs(monthlyImpact(12000,baseline,treatment)-120)<1e-8));
test('monthly impact preserves harm and zero difference', () => {
 assert.ok(Math.abs(monthlyImpact(12000,treatment,baseline)+120)<1e-8);
 assert.equal(monthlyImpact(12000,baseline,baseline),0);
});
test('monthly impact refuses missing data and invalid counts or traffic', () => {
 for(const visitors of [0,-1,Infinity,NaN]) assert.equal(monthlyImpact(visitors,baseline,treatment),null);
 for(const row of [undefined,{exposures:0,conversions:0},{exposures:10,conversions:11},{exposures:10,conversions:NaN}]) assert.equal(monthlyImpact(12000,baseline,row),null);
});
