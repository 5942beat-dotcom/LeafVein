import test from 'node:test';
import assert from 'node:assert/strict';
import {computeQuotaPacing} from '../studio/pacing.js';
import {
  QUOTA_WINDOWS,QUOTA_POOL_IDS,computePoolPacing,classifyAlert,formatResetCountdown,
  normalizeQuotaSample,suggestPoolSwitch,computeNextRefreshMs,
} from '../agy/quota-intel.js';

const minute=60000,hour=60*minute,day=24*hour;
const now=Date.parse('2026-12-26T00:00:00Z');
const invalidTimes=[-1,NaN,Infinity,-Infinity,1.5,8640000000000001,'123',null];
const primary='gemini-5h',secondary='3p-5h';
const row=(poolId,remainingPercent,resetMs=now+hour)=>({poolId,remainingPercent,resetMs});
const normalize=(remainingFraction,resetTime,options)=>normalizeQuotaSample({
  buckets:{[primary]:{remainingFraction,resetTime}},
},now,options);

test('all four pool IDs map to the correct fixed Studio window',()=>{
  assert.deepEqual(QUOTA_WINDOWS,{'5h':5*hour,weekly:7*day});
  assert.deepEqual(QUOTA_POOL_IDS,[primary,'gemini-weekly',secondary,'3p-weekly']);
  for(const poolId of QUOTA_POOL_IDS){
    const windowMs=poolId.endsWith('5h')?5*hour:7*day;
    const resetMs=now+windowMs/2;
    for(const [percent,status] of [[50,'balanced'],[50.00000001,'balanced'],[80,'surplus'],[20,'fast']]){
      const value=computePoolPacing({...row(poolId,percent,resetMs),nowMs:now});
      assert.equal(value.status,status);
      assert.deepEqual(value,computeQuotaPacing({remainingPercent:percent,resetsAt:resetMs,windowMs,nowMs:now}));
    }
  }
});

test('pacing preserves Studio clamping and finite fallback ratios',()=>{
  const input={remainingPercent:20,resetsAt:now+hour,windowMs:5*hour,nowMs:now};
  for(const remainingPercent of [-1,101,NaN,Infinity,-Infinity,'10',null]){
    const data={...input,remainingPercent};
    assert.deepEqual(computePoolPacing(data),computeQuotaPacing(data));
  }
  for(const data of [null,{},...invalidTimes.map(resetsAt=>({...input,resetsAt})),
    ...invalidTimes.map(nowMs=>({...input,nowMs})),{...input,resetsAt:now},
    {...input,resetsAt:now+5*hour+1},{...input,windowMs:0},{...input,windowMs:Infinity},
    {...row('unknown',20),nowMs:now}]){
    const value=computePoolPacing(data);
    assert.equal(value.status,'unavailable');
    for(const key of ['elapsedRatio','usedRatio','delta'])assert.ok(Number.isFinite(value[key]));
  }
});

test('alerts use inclusive cutoffs and Studio handling of invalid percentages',()=>{
  for(const [percent,tone] of [[-5,'critical'],[0,'critical'],[10,'critical'],[10.01,'warning'],
    [20,'warning'],[20.01,'normal'],[101,'normal']])assert.equal(classifyAlert(percent),tone);
  for(const value of [NaN,Infinity,-Infinity,null,undefined,'5'])assert.equal(classifyAlert(value),'normal');
});

test('countdown shows the two largest units and respects display grace',()=>{
  for(const [offset,text] of [
    [4*hour+12*minute,'4 小时 12 分后重置'],[45*minute,'45 分后重置'],
    [2*day+3*hour+59*minute,'2 天 3 小时后重置'],[day,'1 天后重置'],[hour,'1 小时后重置'],
    [minute,'1 分后重置'],[minute-1,'即将重置'],[0,'即将重置'],[-minute,'即将重置'],[-minute-1,''],
  ])assert.equal(formatResetCountdown(now+offset,now),text);
  for(const time of invalidTimes){
    assert.equal(formatResetCountdown(time,now),'');
    assert.equal(formatResetCountdown(now,time),'');
  }
  assert.equal(formatResetCountdown(0,0),'');
});

test('normalization keeps valid endpoints, distinguishes missing resets, and drops unrelated data',()=>{
  const buckets=Object.freeze([
    {poolId:secondary,remainingFraction:1,resetTime:'2026-12-26T09:00:00+08:00'},
    {poolId:primary,remainingFraction:0,resetMs:now+hour,extra:true},
    {poolId:'other',remainingFraction:.5},{poolId:'3p-weekly',remainingFraction:.125},
  ]);
  const sample=normalizeQuotaSample({at:now-1,buckets,extra:true},now);
  assert.deepEqual(sample,{at:now-1,status:'ready',rows:[
    row(primary,0),row(secondary,100),row('3p-weekly',12.5,null),
  ]});
  assert.equal(suggestPoolSwitch(sample.rows).shouldSwitch,true);
  assert.equal(computeNextRefreshMs({sample,nowMs:now}),300000);
});

test('invalid fractions never become a real 0% or 100% pool',()=>{
  for(const fraction of [-.01,1.01,NaN,Infinity,-Infinity,undefined,null,false,'0.2']){
    assert.deepEqual(normalize(fraction,now+hour),{at:now,status:'unavailable',rows:[]});
  }
  const partial=normalizeQuotaSample({[primary]:{remainingFraction:NaN},[secondary]:{remainingFraction:.5}},now);
  assert.deepEqual(partial.rows,[row(secondary,50,null)]);
  assert.deepEqual(suggestPoolSwitch(partial.rows),{shouldSwitch:false});
});

test('the 120s parsing grace and optional 60s display grace include their exact boundary',()=>{
  for(const [grace,options] of [[120000,undefined],[60000,{graceMs:60000}],[0,{graceMs:0}],[120000,{graceMs:NaN}]]){
    const reset=now-grace;
    assert.deepEqual(normalize(.2,new Date(reset).toISOString(),options).rows,[row(primary,20,reset)]);
    assert.equal(normalize(.2,reset-1,options).status,'unavailable');
    assert.equal(normalize(.2,now+5*hour+grace,options).status,'ready');
    assert.equal(normalize(.2,now+5*hour+grace+1,options).status,'unavailable');
  }
  const sample=normalize(.2,now-90000);
  assert.equal(formatResetCountdown(sample.rows[0].resetMs,now),'');
  assert.equal(computePoolPacing({...sample.rows[0],nowMs:now}).status,'unavailable');
});

test('malformed dates, impossible timestamps and unusable snapshots are not ready',()=>{
  for(const time of [...invalidTimes,0,'later','2026-12-26T01:00:00','2026-12-26T25:00:00Z']){
    if(time!==null)assert.equal(normalize(.5,time).status,'unavailable');
  }
  const buckets={[primary]:{remainingFraction:.2}};
  for(const time of invalidTimes){
    assert.equal(normalizeQuotaSample({buckets},time).status,'unavailable');
    assert.equal(normalizeQuotaSample({buckets,at:time},now).status,'unavailable');
  }
  assert.equal(normalizeQuotaSample({buckets,at:now+120001},now).status,'unavailable');
  for(const raw of [null,undefined,{},false,[]])assert.equal(normalizeQuotaSample(raw,now).status,'unavailable');
  for(const status of ['loading','error','unavailable']){
    assert.deepEqual(normalizeQuotaSample({status,buckets},now),{status,at:now,rows:[]});
  }
});

test('ISO parsing rejects calendar rollover even when the resulting instant would be in range',()=>{
  const sample=(date,nowMs)=>normalizeQuotaSample({
    [primary]:{remainingFraction:.5,resetTime:date},
  },nowMs);
  const march=Date.parse('2026-03-01T00:00:00Z');
  assert.equal(sample('2026-02-29T01:00:00Z',march).status,'unavailable');
  assert.equal(sample('2026-02-28T24:00:00Z',march).status,'unavailable');
  const leapDay=Date.parse('2028-02-29T00:00:00Z');
  assert.equal(sample('2028-02-29T01:00:00Z',leapDay).status,'ready');
});

test('switching requires a real matching bucket and both inclusive thresholds',()=>{
  for(const period of ['5h','weekly']){
    const fromPool=`gemini-${period}`,toPool=`3p-${period}`;
    for(const from of [0,20,20.01,21])for(const to of [0,49,49.99,50,100]){
      const suggestion=suggestPoolSwitch([row(toPool,to),row(fromPool,from)]);
      if(from>20||to<50)assert.deepEqual(suggestion,{shouldSwitch:false});
      else{
        assert.match(suggestion.reason,/可考虑/);
        assert.deepEqual(suggestion,{shouldSwitch:true,fromPool,toPool,reason:suggestion.reason});
      }
    }
  }
});

test('no switch for missing, invalid, reversed or mismatched pools; five-hour pair wins ties',()=>{
  for(const rows of [null,[],[row(primary,0)],[row(secondary,100)],
    [row(primary,0),row('3p-weekly',100)],[row('gemini-weekly',0),row(secondary,100)],
    [row(primary,100),row(secondary,0)]])assert.deepEqual(suggestPoolSwitch(rows),{shouldSwitch:false});
  for(const invalid of [-1,101,NaN,Infinity,-Infinity,'20',null,undefined]){
    assert.deepEqual(suggestPoolSwitch([row(primary,invalid),row(secondary,100)]),{shouldSwitch:false});
    assert.deepEqual(suggestPoolSwitch([row(primary,0),row(secondary,invalid)]),{shouldSwitch:false});
  }
  const rows=[row('gemini-weekly',0),row('3p-weekly',80),row(primary,20),row(secondary,50)];
  assert.equal(suggestPoolSwitch(rows).fromPool,primary);
});

const refresh=(sample,options)=>computeNextRefreshMs({sample,nowMs:now,...options});
const ready={status:'ready',at:now,rows:[row(primary,20)]};

test('refresh starts immediately but backs off for loading, failed or unavailable samples',()=>{
  assert.equal(refresh(null),0);
  for(const status of ['loading','error','unavailable']){
    const sample={...ready,status,rows:[row(primary,0,now+1)]};
    assert.equal(refresh(sample),30000);
    assert.equal(refresh(sample,{retryIntervalMs:7500}),7500);
  }
});

test('ready refresh uses the earliest valid reset, active interval, or stale expiry',()=>{
  assert.equal(refresh(ready),300000);
  assert.equal(refresh(ready,{activeIntervalMs:42000}),42000);
  const rows=[...ready.rows,row(secondary,60,now+5000),row('gemini-weekly',40,now+1)];
  assert.equal(refresh({...ready,rows}),1);
  assert.equal(refresh({...ready,at:now-899990}),10);
  assert.equal(refresh({...ready,at:now-900000}),0);
  assert.equal(refresh({...ready,at:now-900001}),0);
  assert.equal(refresh({...ready,at:now-5},{staleMs:10}),5);
  assert.equal(refresh({...ready,at:now+1000},{staleMs:10}),10);
});

test('crossing a reset refreshes immediately; an already expired read does not spin',()=>{
  const rows=[row(primary,0,now)];
  assert.equal(refresh({...ready,at:now-1,rows}),0);
  assert.equal(refresh({...ready,rows}),30000);
  assert.equal(refresh(normalize(.2,now-90000)),30000);
  assert.equal(refresh({...ready,rows:[...rows,row(secondary,50,now+123)]}),123);
});

test('invalid refresh inputs cannot yield negative, infinite or overflowing timers',()=>{
  for(const value of invalidTimes){
    assert.equal(refresh(ready,{nowMs:value}),30000);
    assert.equal(refresh({...ready,at:value}),30000);
    assert.equal(refresh({...ready,rows:[row(primary,50,value)]}),300000);
  }
  for(const value of [...invalidTimes,0,2147483648]){
    assert.equal(refresh(ready,{activeIntervalMs:value,staleMs:value}),300000);
    assert.equal(refresh({status:'error'},{retryIntervalMs:value}),30000);
  }
});

test('raw bucket resetTime in milliseconds or ISO schedules like normalized rows',()=>{
  const resetMs=now+1234;
  const expected=refresh({...ready,rows:[row(primary,20,resetMs)]});
  assert.equal(expected,1234);
  for(const resetTime of [resetMs,new Date(resetMs).toISOString()]){
    const buckets={[primary]:{remainingFraction:.2,resetTime}};
    assert.equal(refresh({status:'ready',at:now,buckets}),expected);
  }
});

test('a reset already expired at sampling backs off even ahead of the local clock',()=>{
  assert.equal(refresh({...ready,at:now+2,rows:[row(primary,20,now+1)]}),30000);
});
