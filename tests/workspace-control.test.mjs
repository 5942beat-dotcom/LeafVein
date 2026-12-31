import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,readFile,readdir,rm,utimes,writeFile} from 'node:fs/promises';
import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {runInNewContext} from 'node:vm';
import {isWorkspaceToken,openWorkspaceChannel,workspaceControl,workspaceExited} from '../engine/scripts/workspace-control.mjs';
import * as legacy from '../engine/scripts/workspace-session.mjs';

const launch='ab'.repeat(16), pause='01'.repeat(16), check='23'.repeat(16), resume='45'.repeat(16);

async function fixture(t) {
  const directory=await mkdtemp(path.join(tmpdir(),'LeafVein control '));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const request=path.join(directory,'request.json');
  const status=path.join(directory,'status.json');
  const send=(id,action,owner=launch)=>writeFile(request,JSON.stringify({launch:owner,id,action}));
  const receipt=async()=>JSON.parse(await readFile(status,'utf8'));
  return {directory,request,status,send,receipt};
}

function child() {
  return Object.assign(new EventEmitter(),{pid:101,exitCode:null,signalCode:null});
}

const refuse=code=>async()=>{throw Object.assign(Error('Synthetic refusal'),{code});};

test('legacy exports share the control implementation and owner token boundary',async t=>{
  const {directory,send,request}=await fixture(t);
  assert.equal(legacy.workspaceControl,workspaceControl);
  assert.equal(legacy.workspaceExited,workspaceExited);
  const executable=String.raw`Q:\WindowsApps\OpenAI.Codex_0.0.0.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe`;
  assert.equal(legacy.workspaceLaunch([executable,launch],{}).launch,launch);
  const control=legacy.workspaceControl(directory,launch,101,202);
  for (const token of [null,5,{},'',launch.slice(1),launch+'0',launch.toUpperCase(),launch+'\n','../other']) {
    assert.equal(isWorkspaceToken(token),false);
    assert.throws(()=>legacy.workspaceLaunch([executable,token],{}),/Invalid application/);
    assert.throws(()=>workspaceControl(directory,token,101,202),/Invalid workspace owner/);
    await send(token,'pause');
    assert.deepEqual(await control.readControl(),{id:'',paused:false});
  }
  await send(pause,'pause',check);
  assert.deepEqual(await control.readControl(),{id:'',paused:false});
  const valid=JSON.stringify({launch,id:pause,action:'pause'});
  await writeFile(request,valid.padEnd(513));
  assert.deepEqual(await control.readControl(),{id:'',paused:false});
  await writeFile(request,valid.padEnd(512));
  assert.deepEqual(await control.readControl(),{id:pause,paused:true});
});

test('file and injected relay preserve identical request, pause and revision acknowledgements',async t=>{
  const {directory,status,send,receipt}=await fixture(t);
  const sent=[];
  const file=legacy.workspaceControl(directory,launch,101,202,true);
  const relay=workspaceControl(directory,launch,101,202,true,{send:(id,state)=>sent.push([id,state])});
  const controls=[file,relay];
  const mounted={themeId:'leafvein',revision:'old'};
  const window={__CODEX_DREAM_SKIN_STATE__:mounted};
  const document={getElementById:id=>id==='leafvein-print'?{}:id==='leafvein-layout'?{shadowRoot:{}}:null};
  let probes=0;
  const page={async evaluate(expression){
    probes++;
    return runInNewContext(expression,{window,top:window,document});
  }};
  const sessions=new Map([['synthetic',page]]);
  async function command(id,action,paused) {
    await send(id,action);
    for (const control of controls) assert.deepEqual(await control.readControl(),{id,paused});
  }
  async function progress(id,state,revision) {
    for (const control of controls) await control.progress(sessions,revision);
    assert.deepEqual(await receipt(),{launch,app:101,watcher:202,id,state,alias:true});
    assert.deepEqual(sent.at(-1),[id,state]);
  }
  for (const control of controls) {
    await control.publish('failed');
    await control.publish('exited');
    await assert.rejects(control.publish('unknown'),/Invalid workspace state/);
  }
  await assert.rejects(readFile(status),{code:'ENOENT'});
  assert.deepEqual(sent,[]);
  await progress('','active','old');
  await progress('','active','old');
  assert.equal(probes,2);
  await command(pause,'pause',true);
  for (const control of controls) await control.publish('pending');
  await progress(pause,'paused','old');
  await command(pause,'resume',true);
  await command(check,'check',true);
  await progress(check,'paused','old');
  assert.equal(probes,2);
  await command(resume,'resume',false);
  await progress(resume,'pending',null);
  await progress(resume,'pending','new');
  mounted.revision='new';
  await progress(resume,'active','new');
  await progress(resume,'pending','newer');
  assert.deepEqual(sent,[['','active'],[pause,'pending'],[pause,'paused'],[check,'paused'],
    [resume,'pending'],[resume,'active'],[resume,'pending']]);
});

test('a file channel probes exclusively and an old shutdown preserves a replacement owner',async t=>{
  const {directory,receipt}=await fixture(t);
  const parent={alias:true,relay:()=>assert.fail('unexpected relay')};
  const channel=await openWorkspaceChannel(directory,launch,parent);
  t.after(()=>channel.close());
  assert.deepEqual(await readdir(directory),[]);
  const app=child();
  await channel.start(app,202);
  assert.deepEqual(await receipt(),{launch,app:101,watcher:202,id:'',state:'pending',alias:true});
  await workspaceControl(directory,check,303,404).publish('active');
  app.exitCode=0;
  await channel.finish();
  await channel.fail();
  assert.deepEqual(await receipt(),{launch:check,app:303,watcher:404,id:'',state:'active'});
  assert.deepEqual(await readdir(directory),['status.json']);
});

test('only a permitted write refusal with parent confirmation can select the relay',async t=>{
  const {directory}=await fixture(t);
  let attempts=0;
  const connect=()=>assert.fail('unexpected pipe connection');
  const parent={async relay(){attempts++;throw Error('Unconfirmed workspace');}};
  for (const code of ['EEXIST','ENOSPC','EIO','EBUSY']) {
    await assert.rejects(openWorkspaceChannel(directory,launch,parent,{openProbe:refuse(code),connect}),{code});
  }
  assert.equal(attempts,0);
  await assert.rejects(openWorkspaceChannel(directory,launch,null,{openProbe:refuse('EPERM'),connect}),{code:'EPERM'});
  await assert.rejects(openWorkspaceChannel(directory,launch,parent,{openProbe:refuse('EPERM'),connect}),/Unconfirmed workspace/);
  assert.equal(attempts,1);
  assert.deepEqual(await readdir(directory),[]);
});

for (const [code,exitCode] of [['EPERM',0],['EACCES',1],['EROFS',0]]) {
  test('denied writes use the reserved one-byte relay and survive a cancelled request '+code,async t=>{
    const {directory,send,status}=await fixture(t);
    const prefix=String.raw`\\.\pipe\LeafVein.W1.${launch}.`;
    const sockets=[];
    let authorized=false;
    const parent={async relay(){authorized=true;}};
    const openProbe=async(file,flags)=>{
      assert.equal(file,status+'.'+launch+'.probe');
      assert.equal(flags,'wx');
      return refuse(code)();
    };
    function connect(name) {
      assert.equal(authorized,true);
      const stream=Object.assign(new EventEmitter(),{
        name,writable:true,bytes:'',timeouts:[],released:false,
        setTimeout(ms){this.timeouts.push(ms);},
        unref(){this.released=true;},
        destroy(){this.writable=false;},
        write(byte){this.bytes+=byte;}
      });
      sockets.push(stream);
      queueMicrotask(()=>name===prefix+pause ? stream.emit('error',Error('Cancelled')) : stream.emit('connect'));
      return stream;
    }
    const channel=await openWorkspaceChannel(directory,launch,parent,{openProbe,connect});
    const app=child();
    try {
      const control=await channel.start(app,202);
      const sessions=new Map([['synthetic',{evaluate:async()=>true}]]);
      await control.publish('pending');
      await control.progress(sessions);
      await send(pause,'pause');
      await control.readControl();
      await control.progress(new Map());
      await send(check,'check');
      assert.deepEqual(await control.readControl(),{id:check,paused:true});
      await control.progress(new Map());
      await send(resume,'resume');
      await control.readControl();
      await control.progress(sessions,null);
      await control.progress(sessions,'v1');
      const finished=channel.finish();
      app.emit('exit',exitCode);
      if (exitCode===0) await finished;
      else {
        await assert.rejects(finished,/Workspace connection ended/);
        await channel.fail();
      }
      assert.equal(app.listenerCount('exit'),0);
      assert.deepEqual(sockets.map(s=>[s.name,s.bytes]),[
        [prefix+'start','PA'],[prefix+pause,''],[prefix+check,'S'],[prefix+resume,exitCode===0?'PAE':'PAF']
      ]);
      for (const stream of sockets) {
        assert.equal(stream.listenerCount('data'),0);
        assert.deepEqual(stream.timeouts,stream.name===prefix+pause?[2000]:[2000,0]);
        assert.equal(stream.released,stream.name!==prefix+pause);
      }
      await assert.rejects(readFile(status),{code:'ENOENT'});
    } finally { channel.close(); }
    assert.ok(sockets.every(stream=>!stream.writable));
  });
}

test('a disconnected watcher needs an actual clean child exit',async()=>{
  const app=child();
  assert.equal(await workspaceExited(app,1),false);
  assert.equal(app.listenerCount('exit'),0);
  app.signalCode='SIGTERM';
  assert.equal(await legacy.workspaceExited(app),false);
});

test('positive sign-in is distinct from a loading shell and a failed preference write',async t=>{
  const {directory,send,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const empty=new Map(), active=new Map([['page',{evaluate:async()=>true}]]);
  await control.progress(empty,null,false,false);
  assert.equal((await receipt()).state,'pending');
  await control.progress(empty,null,false,true);
  assert.equal((await receipt()).state,'onboarding');
  await control.progress(active,null,false,true);
  assert.equal((await receipt()).state,'pending');
  await control.progress(active,'revision',true,true);
  assert.equal((await receipt()).state,'unsaved');
  await send(resume,'resume');
  await control.readControl();
  await control.progress(active,'revision',true);
  assert.equal((await receipt()).state,'active');
});

test('tray reveal runs once for its resume receipt, never for maintenance or stale requests',async t=>{
  const {directory,request,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const session={evaluate:async()=>true};
  const sessions=new Map([['original',session]]);
  let calls=0;
  const reveal=async rows=>{assert.deepEqual([...rows],[session]); ++calls;return true};
  await control.progress(sessions,'mounted');
  let n=0;
  for(const [action,fromTray] of [['check',true],['pause',true],['resume',false],['resume','true'],['resume',true]]){
    const id=(++n).toString().repeat(32);
    await writeFile(request,JSON.stringify({launch,id,action,fromTray}));
    for(let i=0;i<3;i++){
      await control.readControl();
      await control.progress(action==='pause'?new Map():sessions,'mounted',false,false,reveal);
      assert.equal(calls,action==='resume' && fromTray===true ? 1 : 0);
    }
    assert.equal((await receipt()).id,id);
  }
});

test('an unconfirmed wake keeps the owner usable and never acknowledges a hidden page as active',async t=>{
  const {directory,request,send,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const sessions=new Map([['original',{evaluate:async()=>true}]]);
  let calls=0;
  await control.progress(sessions,'mounted');
  await writeFile(request,JSON.stringify({launch,id:resume,action:'resume',fromTray:true}));
  for(let i=0;i<3;i++){
    await control.readControl();
    await control.progress(sessions,'mounted',false,false,async()=>{calls++;throw Error('closed')});
    assert.equal((await receipt()).state,'hidden');
  }
  assert.equal(calls,1);
  await send(check,'check');
  await control.readControl();
  await control.progress(sessions,'mounted');
  assert.equal((await receipt()).state,'active');
  assert.equal(calls,1);
});

test('a missing page never replays a tray request when the window later reconnects',async t=>{
  const {directory,request,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const live=new Map([['main',{evaluate:async()=>true}]]);
  await control.progress(live,'mounted');
  const wake=id=>writeFile(request,JSON.stringify({launch,id,action:'resume',fromTray:true}));
  await wake(resume);
  let count=0;
  const show=async()=>{count++;return true};
  for (const sessions of [new Map(),live]) {
    await control.readControl();
    await control.progress(sessions,'mounted',false,false,show);
    assert.equal((await receipt()).state,'hidden');
    assert.equal(count,0);
  }
  await wake('e'.repeat(32));
  await control.readControl();
  await control.progress(live,'mounted',false,false,show);
  assert.equal((await receipt()).state,'active');
  assert.equal(count,1);
});

test('a replaced tray request never inherits the previous file deadline',async t=>{
  const {directory,request,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const sessions=new Map([['main',{evaluate:async()=>true}]]);
  const wake=id=>JSON.stringify({launch,id,action:'resume',fromTray:true});
  const expired=new Date(Date.now()-30000);
  await writeFile(request,wake(check));
  await utimes(request,expired,expired);
  await writeFile(request+'.next',wake(resume));
  const original=fs.lstat;
  let swapped=false,calls=0;
  // Replace the file after path inspection but before opening its contents.
  fs.lstat=async (file,...args)=>{
    const info=await original(file,...args);
    if(file===request&&!swapped){
      await fs.rename(request+'.next',request);
      swapped=true;
    }
    return info;
  };
  syncBuiltinESMExports();
  try{
    for(let i=0;i<3;i++){
      await control.readControl();
      await control.progress(sessions,'mounted',false,false,async()=>{calls++;return true});
    }
  }finally{
    fs.lstat=original;
    syncBuiltinESMExports();
  }
  assert.ok(swapped);
  assert.equal(calls,1);
  const state=await receipt();
  assert.equal(state.id,resume);
  assert.equal(state.state,'active');
});

test('a stalled watcher cannot reopen a window after the launcher left',async t=>{
  const {directory,request,receipt}=await fixture(t);
  const control=workspaceControl(directory,launch,101,202);
  const sessions=new Map([['main',{evaluate:async()=>true}]]);
  await control.progress(sessions,'mounted');
  await writeFile(request,JSON.stringify({launch,id:resume,action:'resume',fromTray:true}));
  const expired=new Date(Date.now()-30000);
  await utimes(request,expired,expired);
  await control.readControl();
  let calls=0;
  await control.progress(sessions,'mounted',false,false,async()=>{calls++;return true});
  assert.equal(calls,0);
  assert.equal((await receipt()).state,'hidden');
});
