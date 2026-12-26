import test from 'node:test';
import assert from 'node:assert/strict';
import {attemptColdArrival, createColdOpeningGate} from '../engine/scripts/injector.mjs';

const url = 'app://-/index.html';
const main = {id:'primary', url};

function fixture({onboarding=false, hidden=false, late=0, failed=false}={}) {
  let now=0;
  const log=[];
  const coldGate=createColdOpeningGate({enabled:true, native:true, now:()=>now});
  const session={async evaluate(script) {
    if(script==='display'){log.push('display');return true}
    if(script.includes('focused:')) return {hidden, focused:!hidden, seen:false};
    if(script.includes('leafvein.intro.v1') && script.includes(' = true')){log.push('seen');return true}
    return {onboarding, excludedPetSurface:false};
  }};
  const run=(target=main)=>attemptColdArrival({
    target, session, coldGate,
    async prepareFn(destination){
      assert.equal(destination,session);
      log.push('prepare');
      if(failed)throw new Error('No preset');
      now+=late;
    },
    async loadArrivalFn(){log.push('read');return log.filter(x=>x==='read').length===1?null:'display'},
    async sendOpeningFn(){log.push('film')},
    async sleep(ms){now+=ms},
  });
  return {log,run,coldGate};
}

test('a portless desktop launch applies its preset only once, even with a plate retry',async()=>{
  const {log,run}=fixture();
  assert.deepEqual(await run(),{status:'shown',first:true});
  assert.deepEqual(await run({id:'secondary',url}),{status:'not-claimed',first:false});
  assert.deepEqual(log,['prepare','read','read','display','film']);
});

test('account setup, hidden windows and avatars do not consume a preset',async()=>{
  for(const [options,target,status] of [
    [{onboarding:true},main,'onboarding'],
    [{hidden:true},main,'unfocused'],
    [{},{id:'avatar',url:url+'?initialRoute=%2Favatar-overlay%2Fmain'},'not-claimed'],
  ]){
    const {log,run}=fixture(options);
    assert.equal((await run(target)).status,status);
    assert.deepEqual(log,status==='unfocused'?['seen']:[]);
  }
});

test('a slow or failed preset cannot open a film on a later attempt',async()=>{
  const slow=fixture({late:10000});
  assert.equal((await slow.run()).status,'expired');
  assert.equal((await slow.run()).first,false);
  assert.deepEqual(slow.log,['prepare','seen']);
  const failure=fixture({failed:true});
  await assert.rejects(failure.run(),/No preset/);
  assert.equal((await failure.run()).first,false);
  assert.deepEqual(failure.log,['prepare']);
});

test('only a cold main workspace is subject to the no-replay rule after the deadline',()=>{
  let now=0;
  for(const options of [{native:true},{port:9437}]){
    now=0;
    const gate=createColdOpeningGate({...options,enabled:true,now:()=>now});
    now=10000;
    assert.equal(gate.tryBegin(url,false,'leafvein','new-window'),false);
    assert.equal(gate.appliesTo(url,false,'leafvein'),true);
    assert.equal(gate.appliesTo(url,true,'leafvein'),false);
    assert.equal(gate.appliesTo(url,false,'other'),false);
    assert.equal(gate.appliesTo(url+'?initialRoute=%2Favatar-overlay',false,'leafvein'),false);
  }
  for(const options of [{enabled:false,native:true},{enabled:true,port:9555}]){
    const gate=createColdOpeningGate(options);
    assert.equal(gate.appliesTo(url,false,'leafvein'),false);
  }
});
