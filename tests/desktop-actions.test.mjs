import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runInNewContext} from 'node:vm';
import {desktopActions} from '../engine/scripts/desktop-actions.mjs';

function fixture(pending='diagnostics'){
  const reports=[],taken=[];
  const opening={
    takeDesktop(action){
      taken.push(action);
      if(page.pending!==action)return false;
      page.pending=null;
      return page.approved;
    },
    desktopDone(action,status){reports.push([action,status])}
  };
  const page={
    window:{__CODEX_DREAM_SKIN_STATE__:{opening}},
    location:{protocol:'app:',host:'-',pathname:'/index.html',search:''},
    document:{hidden:false,hasFocus:()=>page.focused},
    navigator:{userActivation:{isActive:true}},URLSearchParams,
    pending,approved:true,focused:true
  };
  page.window.top=page.window;
  const session=new EventEmitter();
  session.closed=false;
  session.evaluate=async expression=>runInNewContext(expression,page);
  return {session,page,opening,reports,taken};
}

// Hold the first evaluated value after the page has consumed its click.
function holdReply(session){
  const evaluate=session.evaluate;
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  session.evaluate=async expression=>{
    session.evaluate=evaluate;
    const value=await evaluate(expression);
    await gate;
    return value;
  };
  return release;
}

test('unknown actions and non-string values never reach the document',async()=>{
  let checks=0,calls=0;
  const session={evaluate:async()=>{checks++;return true}};
  const ask=desktopActions(session,'fixed',()=>{calls++});
  for(const value of [undefined,null,false,1,'','Diagnostics','--updates','updates ',
    'settings','constructor','__proto__','diagnostics\";throw 1;',
    ['updates'],{action:'diagnostics'},{toString(){return 'updates'}}])await ask(value);
  assert.equal(checks,0);
  assert.equal(calls,0);
});

test('only a foreground workspace with an active, matching one-use click can launch',async()=>{
  for(const block of [
    f=>f.session.closed=true,f=>f.page.focused=false,f=>f.page.document.hidden=true,
    f=>f.page.window.top={},f=>f.page.location.protocol='https:',
    f=>f.page.location.host='tools',f=>f.page.location.pathname='/preview.html',
    f=>f.page.location.search='?initialRoute=%2Favatar-overlay%2Fwidget',
    f=>f.page.navigator.userActivation.isActive=false,
    f=>f.page.navigator.userActivation.isActive=1,
    f=>f.page.pending='updates',f=>f.page.pending=null,
    f=>f.page.approved=1,f=>f.page.approved={action:'diagnostics'},
    f=>f.page.approved=Promise.resolve(true),
    f=>f.page.window.__CODEX_DREAM_SKIN_STATE__=null,
    f=>f.opening.takeDesktop=()=>{throw Error('disposed')},
    f=>f.session.evaluate=async()=>1,
    f=>f.session.evaluate=async()=>{throw Error('disconnected')}
  ]){
    const f=fixture();block(f);
    let calls=0;
    await desktopActions(f.session,'fixed',()=>{calls++})('diagnostics');
    assert.equal(calls,0,String(block));
    assert.deepEqual(f.reports,[],String(block));
  }
});

test('native tools receive only the fixed root, action and opened callback',async()=>{
  for(const [action,host,pathname] of [
    ['diagnostics','-','/index.html'],['updates','codex','/'],['updates','codex','/index.html'],['migration','-','/index.html']
  ]){
    const f=fixture(action),calls=[];
    Object.assign(f.page.location,{host,pathname});
    const ask=desktopActions(f.session,'fixed',(...args)=>{
      calls.push(args);
      args[2]();args[2]();
    });
    await ask(action,'other.exe',{args:['--settings'],env:{EXTRA:'ignored'}});
    await ask(action);
    assert.equal(calls.length,1);
    assert.equal(calls[0].length,3);
    assert.deepEqual(calls[0].slice(0,2),['fixed',action]);
    assert.equal(typeof calls[0][2],'function');
    calls[0][2]();
    assert.deepEqual(f.reports,[[action,'open'],[action,'done']]);
  }
});

test('pending validation and an active dialog suppress duplicates across sessions',async()=>{
  const f=fixture(),g=fixture('updates'),calls=[];
  const release=holdReply(f.session);
  let finish;
  const running=new Promise(resolve=>{finish=resolve});
  const ask=desktopActions(f.session,'fixed',(root,action,opened)=>{
    calls.push(action);opened();return running;
  });
  const other=desktopActions(g.session,'fixed',(root,action)=>{calls.push(action)});
  const first=ask('diagnostics');
  await ask('diagnostics');
  assert.deepEqual(f.taken,['diagnostics']);
  release();
  await new Promise(resolve=>setImmediate(resolve));
  try{
    await ask('diagnostics');
    await other('updates');
    assert.deepEqual(calls,['diagnostics']);
    assert.deepEqual(f.reports,[['diagnostics','open']]);
    assert.deepEqual(g.reports,[['updates','failed']]);
  }finally{finish();await first}
  await other('updates');
  assert.deepEqual(calls,['diagnostics']);
  assert.deepEqual(f.reports,[['diagnostics','open'],['diagnostics','done']]);
  g.page.pending='updates';
  await other('updates');
  assert.deepEqual(calls,['diagnostics','updates']);
});

test('a delayed approval cannot launch after another dialog has already exited',async()=>{
  const slow=fixture('updates'),fast=fixture(),calls=[];
  const release=holdReply(slow.session);
  const open=(root,action,opened)=>{calls.push(action);opened()};
  const ask=desktopActions(slow.session,'fixed',open);
  const waiting=ask('updates');
  await desktopActions(fast.session,'fixed',open)('diagnostics');
  release();await waiting;
  assert.deepEqual(calls,['diagnostics']);
  assert.deepEqual(slow.reports,[['updates','failed']]);
  slow.page.pending='updates';
  await ask('updates');
  assert.deepEqual(calls,['diagnostics','updates']);
});

test('closing or navigating the owning document invalidates pending clicks and replies',async()=>{
  for(const invalidate of [
    session=>session.closed=true,
    session=>session.emit('Page.frameNavigated',{frame:{}})
  ]){
    const f=fixture();
    let calls=0;
    const release=holdReply(f.session);
    const waiting=desktopActions(f.session,'fixed',()=>{calls++})('diagnostics');
    invalidate(f.session);release();await waiting;
    assert.equal(calls,0);
    assert.deepEqual(f.reports,[]);

    const g=fixture();
    await desktopActions(g.session,'fixed',(root,action,opened)=>{
      g.session.emit('Page.frameNavigated',{frame:{parentId:'main'}});
      g.page.focused=false;
      opened();invalidate(g.session);
    })('diagnostics');
    assert.deepEqual(g.reports,[['diagnostics','open']]);
  }
});

test('launch and exit failures release the guard for a fresh click',async()=>{
  const f=fixture('updates');
  let attempts=0;
  const ask=desktopActions(f.session,'fixed',(root,action,opened)=>{
    attempts++;
    if(attempts===1)throw Error('missing');
    opened();
    if(attempts===2)return Promise.reject(Error('exit failed'));
  });
  for(let i=0;i<3;i++){
    f.page.pending='updates';
    await ask('updates');
  }
  assert.equal(attempts,3);
  assert.deepEqual(f.reports,[
    ['updates','failed'],['updates','open'],['updates','failed'],
    ['updates','open'],['updates','done']
  ]);
});

test('live indicators expose only known outcomes to the diagnostic window',async()=>{
  const {desktopEnvironment,openingSound,usageResult}=await import('../engine/scripts/desktop-actions.mjs');
  usageResult(false);openingSound('muted');
  let env=desktopEnvironment('diagnostics');
  assert.equal(env.LEAFVEIN_OPENING_AUDIO,'muted');
  assert.equal(env.LEAFVEIN_EMPTY_USAGE,'1');
  for(const action of ['settings','updates','anything']){
    env=desktopEnvironment(action);
    assert.equal(env.LEAFVEIN_OPENING_AUDIO,undefined);
    assert.equal(env.LEAFVEIN_EMPTY_USAGE,undefined);
  }
  openingSound('failed');openingSound('PRIVATE');
  assert.equal(desktopEnvironment('diagnostics').LEAFVEIN_OPENING_AUDIO,'failed');
  usageResult(true);openingSound('requested');
  env=desktopEnvironment('diagnostics');
  assert.equal(env.LEAFVEIN_OPENING_AUDIO,undefined);
  assert.equal(env.LEAFVEIN_EMPTY_USAGE,undefined);
});
