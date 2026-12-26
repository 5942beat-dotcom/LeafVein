import test from 'node:test';
import assert from 'node:assert/strict';
import {TURN_STATES,createTurnWatcher,normalizeMinDurationSec} from '../agy/turn-watcher.js';

const snapshot=(routeKey,busy,approvalOpen=false,extra={})=>({routeKey,busy,approvalOpen,...extra});

test('exports the four turn states and normalizes supported durations',()=>{
  assert.deepEqual(TURN_STATES,['idle','running','approval','completed']);
  for(const value of [undefined,null,0,14,45,'30',NaN,Infinity])
    assert.equal(normalizeMinDurationSec(value),15);
  assert.equal(normalizeMinDurationSec(15),15);
  assert.equal(normalizeMinDurationSec(30),30);
  assert.equal(normalizeMinDurationSec(60),60);
});

test('normal completion emits one typed event after the minimum duration',()=>{
  let at=1000;
  const watcher=createTurnWatcher({now:()=>at});
  assert.deepEqual(watcher.update(snapshot('thread-a',true)),[]);
  assert.equal(watcher.getState(),'running');
  at=16000;
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[{
    type:'complete',routeKey:'thread-a',elapsedMs:15000,at:16000,background:false
  }]);
  assert.equal(watcher.getState(),'idle');
});

test('short runs return to idle without a completion event',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at,minDurationSec:30});
  watcher.update(snapshot('thread-a',true));
  at=29999;
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[]);
  assert.equal(watcher.getState(),TURN_STATES[0]);
});

test('approval interrupts and resumes the original run without resetting its start time',()=>{
  let at=1000;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('thread-a',true));
  at=4000;
  assert.deepEqual(watcher.update(snapshot('thread-a',true,true)),[{
    type:'approval',routeKey:'thread-a',elapsedMs:3000,at:4000,background:false
  }]);
  assert.equal(watcher.getState(),'approval');
  at=6000;
  assert.deepEqual(watcher.update(snapshot('thread-a',true,false)),[]);
  assert.equal(watcher.getState(),'running');
  at=16000;
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[{
    type:'complete',routeKey:'thread-a',elapsedMs:15000,at:16000,background:false
  }]);
});

test('route changes suppress the old run and re-arm cleanly on the new thread',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('thread-a',true));
  at=30000;
  assert.deepEqual(watcher.update(snapshot('thread-b',false)),[]);
  assert.equal(watcher.getState(),'idle');
  at=40000;
  watcher.update(snapshot('thread-b',true));
  at=54999;
  assert.deepEqual(watcher.update(snapshot('thread-b',true)),[]);
  at=55000;
  assert.deepEqual(watcher.update(snapshot('thread-b',false)),[{
    type:'complete',routeKey:'thread-b',elapsedMs:15000,at:55000,background:false
  }]);
});

test('completion marks hidden or unfocused snapshots as background',()=>{
  let at=0;
  const hidden=createTurnWatcher({now:()=>at});
  hidden.update(snapshot('thread-hidden',true));
  at=15000;
  assert.equal(hidden.update(snapshot('thread-hidden',false,false,{hidden:true,focused:true}))[0].background,true);

  at=0;
  const unfocused=createTurnWatcher({now:()=>at});
  unfocused.update(snapshot('thread-unfocused',true));
  at=15000;
  assert.equal(unfocused.update(snapshot('thread-unfocused',false,false,{hidden:false,focused:false}))[0].background,true);
});

test('initial and reopened approvals mark hidden or unfocused snapshots as background',()=>{
  for(const extra of [{hidden:false,focused:false},{hidden:true,focused:true}]){
    let at=1000;
    const watcher=createTurnWatcher({now:()=>at});
    const open=snapshot('thread-a',true,true,extra);
    assert.deepEqual(watcher.update(open),[{
      type:'approval',routeKey:'thread-a',elapsedMs:0,at:1000,background:true
    }]);
    at=2000;
    assert.deepEqual(watcher.update(snapshot('thread-a',true,false)),[]);
    at=3000;
    assert.deepEqual(watcher.update(open),[{
      type:'approval',routeKey:'thread-a',elapsedMs:2000,at:3000,background:true
    }]);
  }
});

test('repeated identical snapshots are idempotent and do not duplicate alerts',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  assert.deepEqual(watcher.update(snapshot('thread-a',true)),[]);
  assert.deepEqual(watcher.update(snapshot('thread-a',true)),[]);
  at=1000;
  const approvalEvent=watcher.update(snapshot('thread-a',true,true));
  assert.equal(approvalEvent.length,1);
  assert.deepEqual(watcher.update(snapshot('thread-a',true,true)),[]);
  at=2000;
  assert.deepEqual(watcher.update(snapshot('thread-a',true,false)),[]);
  assert.deepEqual(watcher.update(snapshot('thread-a',true,false)),[]);
  at=15000;
  const completeEvent=watcher.update(snapshot('thread-a',false));
  assert.equal(completeEvent.length,1);
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[]);
});

test('reset clears the active run and route so the next busy snapshot starts fresh',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('thread-a',true));
  assert.equal(watcher.getState(),'running');
  watcher.reset();
  assert.equal(watcher.getState(),'idle');
  at=15000;
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[]);
  at=20000;
  watcher.update(snapshot('thread-b',true));
  at=34999;
  assert.deepEqual(watcher.update(snapshot('thread-b',true)),[]);
  at=35000;
  assert.equal(watcher.update(snapshot('thread-b',false))[0].type,'complete');
});

test('setMinDurationSec changes only the threshold and rejects unsupported values',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at,minDurationSec:60});
  assert.equal(watcher.setMinDurationSec(30),30);
  watcher.update(snapshot('thread-a',true));
  at=30000;
  assert.equal(watcher.update(snapshot('thread-a',false))[0].type,'complete');
  assert.equal(watcher.setMinDurationSec(45),15);
});

test('backwards clock jumps clamp elapsed time and never emit negative durations',()=>{
  let at=10000;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('thread-a',true));
  at=9000;
  assert.deepEqual(watcher.update(snapshot('thread-a',true,true)),[{
    type:'approval',routeKey:'thread-a',elapsedMs:0,at:9000,background:false
  }]);
  at=11000;
  watcher.update(snapshot('thread-a',true,false));
  at=25000;
  assert.deepEqual(watcher.update(snapshot('thread-a',false)),[{
    type:'complete',routeKey:'thread-a',elapsedMs:15000,at:25000,background:false
  }]);
});

test('rapid approval toggles emit only on each real opening, not repeated open snapshots',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('thread-a',true));
  at=1000;
  assert.equal(watcher.update(snapshot('thread-a',true,true)).length,1);
  at=2000;
  assert.deepEqual(watcher.update(snapshot('thread-a',true,true)),[]);
  at=3000;
  watcher.update(snapshot('thread-a',true,false));
  at=4000;
  assert.equal(watcher.update(snapshot('thread-a',true,true)).length,1);
  assert.deepEqual(watcher.update(snapshot('thread-a',true,true)),[]);
});

test('dynamic minimum duration changes apply to a run already in progress',()=>{
  let at=0;
  const lower= createTurnWatcher({now:()=>at,minDurationSec:60});
  lower.update(snapshot('thread-a',true));
  at=15000;
  assert.equal(lower.setMinDurationSec(15),15);
  assert.equal(lower.update(snapshot('thread-a',false))[0].type,'complete');

  at=0;
  const higher=createTurnWatcher({now:()=>at,minDurationSec:15});
  higher.update(snapshot('thread-b',true));
  at=10000;
  assert.equal(higher.setMinDurationSec(30),30);
  at=20000;
  assert.deepEqual(higher.update(snapshot('thread-b',false)),[]);
  assert.equal(higher.getState(),'idle');
});

test('empty and undefined route keys are safe and treated as the same absent route',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  watcher.update(snapshot('',true));
  at=15000;
  assert.deepEqual(watcher.update(snapshot(undefined,false)),[{
    type:'complete',routeKey:'',elapsedMs:15000,at:15000,background:false
  }]);
  const idle=createTurnWatcher({now:()=>at});
  assert.deepEqual(idle.update({busy:false}),[]);
  assert.deepEqual(idle.update({routeKey:null,busy:false}),[]);
});

test('approval opening while idle waits for release without a false completion',()=>{
  let at=0;
  const watcher=createTurnWatcher({now:()=>at});
  assert.deepEqual(watcher.update(snapshot('thread-a',false,true)),[]);
  assert.equal(watcher.getState(),'approval');
  at=10000;
  assert.deepEqual(watcher.update(snapshot('thread-a',false,true)),[]);
  assert.deepEqual(watcher.update(snapshot('thread-a',false,false)),[]);
  assert.equal(watcher.getState(),'idle');
  at=20000;
  watcher.update(snapshot('thread-a',true));
  at=35000;
  assert.equal(watcher.update(snapshot('thread-a',false))[0].type,'complete');
});
