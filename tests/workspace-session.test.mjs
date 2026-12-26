import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {workspaceControl,workspaceLaunch,workspaceExited} from '../engine/scripts/workspace-session.mjs';

const exe=String.raw`C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe`;
const launch='ab'.repeat(16), id='01'.repeat(16), other='12'.repeat(16);
test('default workspace starts the exact Store binary with only a child pipe and no profile or TCP arguments',()=>{
  const inherited={APPDATA:'default',LOCALAPPDATA:'default-local',PATH:'exepath',LANG:'zh-CN',
    NODE_OPTIONS:'bad',electron_run_as_node:'1',NODE_USE_ENV_PROXY:'1',DREAMSKIN_DAEMON_SPAWN:'bad',
    LEAFVEIN_USAGE_CLI:'private',CODEX_APP_TOOLS_PIPE_PATH:'inherited',CODEX_DREAM_SKIN_PATH:'private'};
  const spec=workspaceLaunch([exe,launch],inherited);
  assert.equal(spec.executable,exe);
  assert.deepEqual(spec.args,['--remote-debugging-pipe']);
  assert.equal(spec.options.shell,false);
  assert.deepEqual(spec.options.env,{APPDATA:'default',LOCALAPPDATA:'default-local',PATH:'exepath',LANG:'zh-CN'});
  assert.deepEqual(spec.options.stdio,['ignore','ignore','ignore','pipe','pipe']);
  assert.equal(spec.options.cwd,path.win32.dirname(exe));
  assert.equal(inherited.LEAFVEIN_USAGE_CLI,'private');
  assert.doesNotThrow(()=>workspaceLaunch([exe.replace('C:\\Program Files','D:'),launch],{}));
});
test('a profile override or another target cannot silently turn this into an isolated launch',()=>{
  for(const args of [[exe,launch,'--user-data-dir=x'],[exe],[exe,launch+'a'],[exe.replace('ChatGPT.exe','app.exe'),launch],
    [exe.replace('WindowsApps','User Files'),launch],[exe.replace('2p2nqsd0c76g0','unknown'),launch],['C:\\ChatGPT.exe',launch]]){
    assert.throws(()=>workspaceLaunch(args,{}),/Invalid application/);
  }
  for(const key of ['CODEX_ELECTRON_USER_DATA_PATH','Codex_Electron_User_Data_Path']){
    assert.throws(()=>workspaceLaunch([exe,launch],{[key]:'elsewhere'}),/Custom data directory/);
  }
});
async function fixture(t) {
  const folder=await mkdtemp(path.join(tmpdir(),'LeafVein workspace '));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const control=workspaceControl(folder,launch,101,202);
  const send=body=>writeFile(path.join(folder,'request.json'),typeof body==='string'?body:JSON.stringify(body));
  const status=async()=>JSON.parse(await readFile(path.join(folder,'status.json'),'utf8'));
  return {control,send,status};
}
test('only a fresh request for this child is accepted, and checking a paused session never resumes it',async t=>{
  const {control,send,status}=await fixture(t);
  for(const bad of [null,'{',' '.repeat(513),{launch:other,action:'pause',id},{launch,id:'123',action:'pause'},{launch,id,action:'quit'}]){
    await send(bad);
    assert.deepEqual(await control.readControl(),{paused:false,id:''});
  }
  await send({launch,id,action:'pause'});
  assert.deepEqual(await control.readControl(),{paused:true,id});
  await control.progress(new Map());
  assert.deepEqual(await status(),{launch,app:101,watcher:202,state:'paused',id});
  await send({launch,id,action:'resume'});
  assert.equal((await control.readControl()).paused,true);
  await send({launch,id:other,action:'check'});
  assert.deepEqual(await control.readControl(),{id:other,paused:true});
  await send({launch,id:'55'.repeat(16),action:'resume'});
  assert.equal((await control.readControl()).paused,false);
  await control.progress(new Map());
  assert.equal((await status()).state,'pending');
});
test('open transport never counts as a mounted workspace, Check requires a fresh renderer answer',async t=>{
  const {control,send,status}=await fixture(t);
  let active=false, probes=0;
  const session={closed:false, async evaluate(code){
    probes++;
    assert.match(code,/leafvein-print/); assert.match(code,/leafvein-layout/);
    assert.doesNotMatch(code,/innerText|textContent|innerHTML|localStorage|cookie/);
    return active;
  }};
  const map=new Map([['one',session]]);
  await control.progress(map); assert.equal((await status()).state,'pending');
  active=true;
  await control.progress(map); assert.equal((await status()).state,'active');
  await control.progress(map); assert.equal(probes,2);
  active=false;
  await send({launch,id,action:'check'}); await control.readControl();
  await control.progress(map); assert.deepEqual(await status(),{app:101,watcher:202,state:'pending',launch,id});
  session.closed=true;
  await control.progress(map); assert.equal(probes,3);
  await control.publish('exited'); assert.equal((await status()).state,'exited');
});
test('pipe EOF can precede a normal child exit, a broken pipe or failed child is not a clean quit',async()=>{
  const child=Object.assign(new EventEmitter(),{exitCode:null,signalCode:null});
  const late=workspaceExited(child,1000);
  setImmediate(()=>child.emit('exit',0));
  assert.equal(await late,true);
  assert.equal(await workspaceExited(child,10),false);
  assert.equal(child.listenerCount('exit'),0);
  child.exitCode=1;
  assert.equal(await workspaceExited(child),false);
  child.exitCode=0;
  assert.equal(await workspaceExited(child),true);
});

test('an old shutdown cannot replace a new workspace acknowledgement',async t=>{
  const folder=await mkdtemp(path.join(tmpdir(),'LeafVein restart '));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const previous=workspaceControl(folder,launch,111,222);
  const next=workspaceControl(folder,other,333,444);
  await previous.publish('active');
  await next.publish('pending');
  await previous.publish('exited');
  const current=JSON.parse(await readFile(path.join(folder,'status.json'),'utf8'));
  assert.equal(current.launch,other);
  assert.equal(current.state,'pending');
});
