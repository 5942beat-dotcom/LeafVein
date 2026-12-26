import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeQuotaSample,computeNextRefreshMs} from '../agy/quota-intel.js';

const now=Date.parse('2026-12-26T00:00:00Z');

test('a lone exhausted weekly bucket refreshes at its reset',()=>{
  for(const poolId of ['gemini-weekly','3p-weekly']){
    const sample=normalizeQuotaSample({buckets:{
      [poolId]:{remainingFraction:0,resetMs:now+45000},
    }},now);
    assert.deepEqual(sample.rows,[{poolId,remainingPercent:0,resetMs:now+45000}]);
    assert.equal(computeNextRefreshMs({sample,nowMs:now}),45000);
    assert.equal(computeNextRefreshMs({sample,nowMs:now+45000}),0);
  }
});

test('an expired bucket backs off without delaying a nearer valid reset',()=>{
  const sample=normalizeQuotaSample({buckets:{
    'gemini-5h':{remainingFraction:0,resetMs:now-1000},
    'gemini-weekly':{remainingFraction:0,resetMs:now+45000},
  }},now);
  assert.equal(sample.rows.length,2);
  assert.equal(computeNextRefreshMs({sample,nowMs:now}),30000);
  assert.equal(computeNextRefreshMs({sample,nowMs:now+30000}),15000);
});
