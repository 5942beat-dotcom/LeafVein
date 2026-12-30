import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,open,readFile,writeFile,rm} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {existsSync} from 'node:fs';
import {PassThrough} from 'node:stream';
import {getSystemErrorMap} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {EventEmitter} from 'node:events';
import {workspaceControl,workspaceLaunch,workspaceExited,runWorkspace} from '../engine/scripts/workspace-session.mjs';

const exe=String.raw`C:\Program Files\WindowsApps\OpenAI.Codex_26.1000.1000.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe`;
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
  return {control,send,status,folder};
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
  await previous.publish('failed');
  const current=JSON.parse(await readFile(path.join(folder,'status.json'),'utf8'));
  assert.equal(current.launch,other);
  assert.equal(current.state,'pending');
});

for(const mode of ['release','long lock','replacement']){
  test('a real Windows reader holds status.json during publication: '+mode,{skip:process.platform!=='win32'},async t=>{
    const {control,send,status,folder}=await fixture(t);
    await control.publish('pending');
    const file=path.join(folder,'status.json');
    const reader=await open(file,'r');
    const busy=control.publish('active');
    try {
      if(mode==='long lock') {
        await busy;
        assert.equal((await status()).state,'pending');
      } else {
        await delay(80);
        assert.equal((await status()).state,'pending');
        if(mode==='replacement'){
          await writeFile(file,JSON.stringify({launch:other,id,app:222,watcher:333,state:'pending'}));
        }
      }
    } finally {
      await reader.close();
      await busy;
    }
    if(mode==='replacement') {
      assert.equal((await status()).launch,other);
    } else if(mode==='long lock'){
      await send({id,launch,action:'resume'});
      await control.readControl();
      await control.progress(new Map([['page',{closed:false,evaluate:async()=>true}]]));
      assert.deepEqual(await status(),{id,launch,app:101,watcher:202,state:'active'});
    } else {
      assert.equal((await status()).state,'active');
    }
    assert.equal(existsSync(file+'.'+launch+'.tmp'),false);
  });
}

const privateError=new Error(`${exe} --remote-debugging-pipe 101 user@example.invalid\n${launch}`);
async function launcher(t) {
  const root=await mkdtemp(path.join(tmpdir(),'LeafVein launcher '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const folder=path.join(root,'LeafVein','workspace-v1');
  await mkdir(folder,{recursive:true});
  const status=path.join(folder,'status.json');
  const stderr=[];
  const runtime={platform:'win32',env:{LOCALAPPDATA:root},argv:['node','workspace-session.mjs',exe,launch],
    pid:202,exitCode:0,stderr:{write:line=>stderr.push(line)}};
  const child=Object.assign(new EventEmitter(),{pid:101,exitCode:null,signalCode:null,unref:t.mock.fn()});
  async function run(code,spawnChild,watch=()=>{},expectedExit=code?1:0,parent) {
    await runWorkspace(runtime,spawnChild,watch,parent);
    assert.equal(runtime.exitCode,expectedExit);
    assert.deepEqual(stderr,code?[code+'\n']:[]);
  }
  return {runtime,child,status,run};
}

test('invalid launch arguments report only INIT before spawning',async t=>{
  const {runtime,run,status}=await launcher(t);
  runtime.argv.push('--user-data-dir=private');
  const spawnChild=t.mock.fn();
  await run('LV-W-INIT',spawnChild);
  assert.equal(spawnChild.mock.callCount(),0);
  assert.equal(existsSync(status),false);
});

test('cannot write workspace status: preserve an existing file and do not spawn the app',async t=>{
  const {run,status}=await launcher(t);
  const occupied=status+'.'+launch+'.probe';
  await writeFile(occupied,'unrelated');
  await writeFile(status,'earlier launch');
  const spawnChild=t.mock.fn();
  const relay=t.mock.fn();
  await run('LV-W-STORAGE EEXIST',spawnChild,undefined,0x4c57,{relay});
  assert.equal(relay.mock.callCount(),0);
  assert.equal(spawnChild.mock.callCount(),0);
  assert.equal(await readFile(occupied,'utf8'),'unrelated');
  assert.equal(await readFile(status,'utf8'),'earlier launch');
});

test('synchronous spawn failure reports only SPAWN',async t=>{
  const {run,status}=await launcher(t);
  await run('LV-W-SPAWN',()=>{throw privateError;});
  assert.equal(existsSync(status+'.'+launch+'.probe'),false);
  assert.equal(existsSync(status),false);
});

for (const [code,asyncFailure] of [['EPERM',false],['EACCES',true],['ENOENT',true]]) {
  test('spawn records the actual '+code+' without the message or path',async t=>{
    const {child,run,status}=await launcher(t);
    const [errno]=[...getSystemErrorMap()].find(([,entry])=>entry[0]===code);
    const error=Object.assign(new Error(privateError.message),{code,errno,path:exe});
    await run('LV-W-SPAWN '+code+' uv='+errno,()=>{
      if (!asyncFailure) throw error;
      child.pid=undefined;
      queueMicrotask(()=>child.emit('error',error));
      return child;
    },undefined,code==='ENOENT'?1:0x4c56);
    assert.equal(child.unref.mock.callCount(),asyncFailure?1:0);
    assert.equal(existsSync(status),false);
  });
}

test('a permission error with a PID never authorizes a second launch',async t=>{
  const {child,run,status}=await launcher(t);
  await run('LV-W-SPAWN EACCES',()=>{
    queueMicrotask(()=>child.emit('error',Object.assign(new Error(),{code:'EACCES'})));
    return child;
  });
  assert.equal(existsSync(status),false);
});

test('spawn does not infer Win32 numbers or echo untrusted diagnostic fields',async t=>{
  const {run}=await launcher(t);
  await run('LV-W-SPAWN EPERM',()=>{throw {code:'EPERM',errno:5};},undefined,0x4c56);
  const other=await launcher(t);
  await other.run('LV-W-SPAWN',()=>{throw {code:'EPERM\n'+exe,errno:-4048};});
});

test('asynchronous spawn error without stdio is handled and reported once',async t=>{
  const {child,run,status}=await launcher(t);
  await run('LV-W-SPAWN',()=>{
    queueMicrotask(()=>child.emit('error',privateError));
    return child;
  });
  assert.equal(child.unref.mock.callCount(),1);
  assert.equal(existsSync(status),false);
});

for (const [scenario,code,state] of [
  ['invalid handshake','LV-W-HANDSHAKE',null],
  ['child exits during handshake','LV-W-EXIT',null],
  ['handshake timeout','LV-W-TIMEOUT',null],
  ['blocked first status','LV-W-STATUS',null],
  ['watch exception','LV-W-WATCH','failed'],
  ['failed child exit','LV-W-WATCH','failed'],
  ['normal exit',null,'exited']
]) {
  test(`workspace diagnostics and cleanup on ${scenario}`,async t=>{
    const {child,run,status}=await launcher(t);
    const input=new PassThrough(), output=new PassThrough();
    child.stdio=[null,null,null,input,output];
    const requests=[], observed=[];
    if (scenario==='handshake timeout') t.mock.timers.enable({apis:['setTimeout']});
    input.on('data',frame=>{
      const {id,method}=JSON.parse(frame.toString().slice(0,-1));
      requests.push([method,existsSync(status)]);
      if (scenario==='child exits during handshake') {
        child.exitCode=0;
        child.emit('exit',0);
        return;
      }
      if (scenario==='handshake timeout') {
        t.mock.timers.tick(25000);
        return;
      }
      const result=scenario==='invalid handshake'?{private:privateError.message}:{protocolVersion:'1.3'};
      output.write(JSON.stringify({id,result})+'\0');
    });
    if (scenario==='blocked first status') await writeFile(status+'.'+launch+'.tmp','occupied');
    const spawnChild=()=>{
      queueMicrotask(()=>child.emit('spawn'));
      return child;
    };
    const watch=async()=>{
      observed.push(JSON.parse(await readFile(status,'utf8')));
      if (scenario==='watch exception') throw privateError;
      child.exitCode=scenario==='failed child exit'?1:0;
    };
    await run(code,spawnChild,watch);
    assert.deepEqual(requests,[['Browser.getVersion',false]]);
    assert.equal(child.unref.mock.callCount(),1);
    assert.ok(input.destroyed && output.destroyed);
    if (state) {
      const pending={launch,app:101,watcher:202,id:'',state:'pending'};
      assert.deepEqual(observed,[pending]);
      assert.deepEqual(JSON.parse(await readFile(status,'utf8')),{...pending,state});
    } else {
      assert.deepEqual(observed,[]);
      await assert.rejects(readFile(status),{code:'ENOENT'});
    }
  });
}

test('a blocked status write cannot tear down a live workspace or remove another file',async t=>{
  const {control,send,folder,status}=await fixture(t);
  await control.publish('active');
  const occupied=path.join(folder,'status.json.'+launch+'.tmp');
  await writeFile(occupied,'owned by another writer');
  await send({launch,id,action:'pause'});
  await control.readControl();
  await control.publish('paused');
  assert.equal(await readFile(occupied,'utf8'),'owned by another writer');
  assert.equal((await status()).state,'active');
  await rm(occupied);
  await send({launch,id:other,action:'resume'});
  await control.readControl();
  await control.publish('active');
  assert.equal((await status()).id,other);
});

test('a mounted old theme cannot acknowledge a rejected or not yet visible replacement',async t=>{
  const {runInNewContext}=await import('node:vm');
  const {control,send,status}=await fixture(t);
  const runtime={themeId:'leafvein',revision:'old'};
  const window={__CODEX_DREAM_SKIN_STATE__:runtime};
  const document={getElementById:()=>({shadowRoot:{}})};
  const page={evaluate:async code=>runInNewContext(code,{window,top:window,document})};
  const sessions=new Map([['app',page]]);
  await control.progress(sessions,'old');
  assert.equal((await status()).state,'active');
  await send({launch,id,action:'resume'});
  await control.readControl();
  await control.progress(sessions,null);
  assert.equal((await status()).state,'pending');
  await control.progress(sessions,'new');
  assert.equal((await status()).state,'pending');
  runtime.revision='new';
  await control.progress(sessions,'new');
  assert.deepEqual(await status(),{app:101,watcher:202,state:'active',launch,id});
  await control.progress(sessions,'newer');
  assert.equal((await status()).state,'pending');
});
