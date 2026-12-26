import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setImmediate as nextTurn} from 'node:timers/promises';

async function loadSound(){
  // bridge.mjs resolves its Windows data directory during module initialization.
  const needsProfile=process.env.USERPROFILE===undefined&&!process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  if(needsProfile)process.env.USERPROFILE='.';
  try{
    return await import('../agy/plugin/sidecars/opening/sound.mjs');
  }finally{
    if(needsProfile)delete process.env.USERPROFILE;
  }
}
const {audioFallback,stopAudio}=await loadSound();
const preparing={preparing:true,paused:true};
const denied={forced:true,elementMuted:true};

async function run(t,stateAt,muted=false){
  const clock=t.mock.timers;
  clock.enable(typeof clock.setTime==='function'?{apis:['setTimeout','Date']}:['setTimeout']);
  const selection={mode:'full',voice:'zh',muted,volume:45};
  const starts=[],switches=[],unexpected=[];
  let polls=0,elapsed=0,native=false;
  const entry={audioKey:Symbol(),link:{
    async value(expression){
      if(expression.endsWith('.soundState()')){
        if(native)return {active:false};
        // Stop a runaway loop even if it stops yielding to the timer queue.
        if(++polls>301)return {active:false};
        return {active:true,mode:selection.mode,muted:false,direct:false,forced:false,
          elementMuted:false,native:false,paused:false,time:0,...stateAt(polls,entry)};
      }
      if(expression.endsWith('.setNative(true)')||expression.endsWith('.setNative(false)')){
        native=expression.endsWith('.setNative(true)');
        switches.push(native);
        return true;
      }
      unexpected.push(expression);
    }
  }};
  function start(mode,voice){
    starts.push({mode,voice,poll:polls,elapsed});
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
    queueMicrotask(()=>{child.stdout.write('rea');child.stdout.end('dy\r\n');});
    return child;
  }

  const done=audioFallback(entry,selection,start).then(()=>true);
  // Let each asynchronous state read settle before advancing the next 100 ms.
  for(;elapsed<=30000;elapsed+=100){
    if(await Promise.race([done,nextTurn(false)])){
      assert.deepEqual(unexpected,[]);
      assert.ok(polls<=301,'audio fallback exceeded the polling safety limit');
      return {polls,starts,switches};
    }
    clock.tick(100);
  }
  assert.fail('audio fallback did not settle within 30 simulated seconds');
}

test('native audio waits through thirty preparing polls and starts once after muted autoplay denial',async t=>{
  const result=await run(t,n=>n<=30?preparing:{preparing:false,...denied});
  assert.deepEqual(result.starts,[{mode:'full',voice:'zh',poll:31,elapsed:3000}]);
  assert.deepEqual(result.switches,[true,false]);
});

test('unmuting before playback allows native audio after autoplay denial',async t=>{
  const result=await run(t,n=>n<=30?{...preparing,muted:n<29}:denied,true);
  assert.deepEqual(result.starts,[{mode:'full',voice:'zh',poll:31,elapsed:3000}]);
});

test('ending preparation muted never starts native audio',async t=>{
  const result=await run(t,n=>n<=30?preparing:{...denied,muted:true});
  assert.deepEqual(result.starts,[]);
  assert.deepEqual(result.switches,[]);
});

test('replacing the audio token during preparation prevents a stale helper launch',async t=>{
  const result=await run(t,(n,entry)=>{
    if(n===5)entry.audioKey=Symbol();
    return n<=5?preparing:{preparing:false,...denied};
  });
  assert.equal(result.polls,5);
  assert.deepEqual(result.starts,[]);
  assert.deepEqual(result.switches,[]);
});

test('direct playback after preparation ends polling without starting native audio',async t=>{
  const result=await run(t,n=>{
    if(n<=3)return preparing;
    if(n===4)return {preparing:false,direct:true};
    return {preparing:false,...denied};
  });
  assert.equal(result.polls,4);
  assert.deepEqual(result.starts,[]);
  assert.deepEqual(result.switches,[]);
});

test('permanent preparation has a finite wait and never starts native audio',async t=>{
  const result=await run(t,()=>preparing);
  assert.equal(result.polls,121,'allow a slow first frame and stop after twelve seconds');
  assert.deepEqual(result.starts,[]);
  assert.deepEqual(result.switches,[]);
});

test('a late ready frame does not consume the post-playback denial window',async t=>{
  const result=await run(t,n=>n<=110?preparing:n<134?{}:denied);
  assert.deepEqual(result.starts,[{mode:'full',voice:'zh',poll:134,elapsed:13300}]);
});

test('a token replaced while the denial is in flight prevents a stale launch',async t=>{
  const result=await run(t,(_,entry)=>{ stopAudio(entry); return denied; });
  assert.deepEqual(result.starts,[]);
  assert.deepEqual(result.switches,[]);
});

test('if the renderer withdrew its audio request no helper gets spawned',async()=>{
  const calls=[];
  const entry={audioKey:Symbol(),link:{value:async expr=>{
    calls.push(expr);
    if(expr.endsWith('soundState()'))return {active:true,mode:'full',...denied};
    return false;
  }}};
  let launches=0;
  await audioFallback(entry,{mode:'full',voice:'ja'},()=>{launches++;});
  assert.equal(calls.length,2);
  assert.match(calls[1],/setNative\(true\)$/);
  assert.equal(launches,0);
});

test('stop immediately writes silence and EOF even with an outstanding state read',async()=>{
  let release,started=false,reads=0;
  const pending=new Promise(resolve=>{release=resolve;});
  const entry={audioKey:Symbol(),link:{value:async expr=>{
    if(expr.endsWith('setNative(true)'))return true;
    if(++reads===1)return {active:true,mode:'short',...denied};
    return pending;
  }}};
  const packets=[];
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  child.stdin.on('data',data=>packets.push([...data]));
  const done=audioFallback(entry,{mode:'short',voice:'en',volume:30},()=>{
    started=true;
    queueMicrotask(()=>child.stdout.end('ready'));
    return child;
  });
  await nextTurn();
  assert.ok(started);
  assert.equal(reads,2);
  stopAudio(entry);
  assert.ok(child.stdin.writableEnded);
  release({active:true,mode:'short',native:true,elementMuted:true,time:1});
  await done;
  assert.deepEqual(packets,[[0,0,0]]);
});

test('legacy states without preparing still require both forced playback and a muted element',async t=>{
  const result=await run(t,n=>{
    if(n===1)return {elementMuted:true};
    if(n===2)return {forced:true};
    return denied;
  });
  assert.deepEqual(result.starts,[{mode:'full',voice:'zh',poll:3,elapsed:200}]);
  assert.deepEqual(result.switches,[true,false]);
});
