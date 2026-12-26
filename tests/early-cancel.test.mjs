import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {cleanupExcludedSurface,earlyPayloadFor} from '../engine/scripts/injector.mjs';

function fixture() {
  const pending=new Set(), window={};
  window.self=window.top=window;
  const document={
    documentElement:{attributes:[],style:[]}, getElementById:()=>null,
    querySelector:()=>null, querySelectorAll:()=>[], addEventListener:(_,fn)=>pending.add(fn),
    removeEventListener:(_,fn)=>pending.delete(fn),
  };
  const register=fn=>{pending.add(fn);return fn};
  const cancel=fn=>pending.delete(fn);
  const page={document,window,location:new URL('app://-/index.html'),URLSearchParams,
    setInterval:register,clearInterval:cancel,setTimeout:register,clearTimeout:cancel};
  const session={send:async()=>{},evaluate:async expression=>runInNewContext(expression,page)};
  const boot=()=>session.evaluate(earlyPayloadFor('window.installs=(window.installs||0)+1','same-revision'));
  function mount() {document.querySelector=sel=>sel.includes('app-shell')?{}:null}
  return {boot,mount,pending,session,window};
}

test('pausing during a slow reload cancels both the timer and DOM ready callbacks',async()=>{
  const {boot,mount,pending,session,window}=fixture();
  await boot();
  const queued=[...pending];
  assert.equal(queued.length,2);
  assert.equal(await cleanupExcludedSurface(session),true);
  assert.equal(pending.size,0);
  mount();
  queued.forEach(fn=>fn());
  assert.equal(window.installs,undefined);
  await boot();
  assert.equal(window.installs,1);
  queued.forEach(fn=>fn());
  assert.equal(window.installs,1);
});

test('a second bootstrap with the same revision supersedes the pending one',async()=>{
  const {boot,mount,pending,window}=fixture();
  await boot();
  const first=[...pending];
  await boot();
  const second=[...pending];
  assert.equal(second.length,2);
  mount();
  first.forEach(fn=>fn());
  assert.equal(window.installs,undefined);
  second.forEach(fn=>fn());
  assert.equal(window.installs,1);
  assert.equal(pending.size,0);
});
