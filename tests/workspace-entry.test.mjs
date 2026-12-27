import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {EventEmitter} from 'node:events';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {aliasOptions,confirmChild,confirmStart} from '../engine/scripts/workspace-entry.mjs';
import {workspaceLaunch,runWorkspace} from '../engine/scripts/workspace-session.mjs';

const exe='C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1000.1000.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe';
const launch='9a'.repeat(16);

test('the alternate route uses the current user alias, not PATH, and keeps both pipes and the verified argv0',()=>{
  const local='C:\\Users\\测试 One\\AppData\\Local';
  const spec=workspaceLaunch([exe,launch],{LOCALAPPDATA:local,PATH:'wrong',NODE_OPTIONS:'bad',ELECTRON_RUN_AS_NODE:'1'});
  const alias=aliasOptions(spec.executable,spec.options,local);
  assert.equal(alias.file,local+'\\Microsoft\\WindowsApps\\chatgpt-desktop.exe');
  assert.deepEqual(alias.options,{...spec.options,argv0:exe});
  assert.equal(spec.options.argv0,undefined);
  assert.equal(alias.options.shell,false);
  assert.deepEqual(alias.options.stdio,['ignore','ignore','ignore','pipe','pipe']);
  assert.deepEqual(alias.options.env,{LOCALAPPDATA:local,PATH:'wrong'});
  for(const bad of ['','relative','\\\\server\\user','C:folder','/usr/bin']){
    assert.throws(()=>aliasOptions(exe,spec.options,bad),/Invalid alias folder/);
  }
});

test('the native launcher must confirm a positive child PID with one acknowledgement byte',async()=>{
  for(const invalid of [0,-1,'1',1.2,NaN])assert.throws(()=>confirmChild(invalid),/No child/);
  const stdin=new PassThrough(),stdout=new PassThrough();
  const confirmed=confirmChild(187,stdin,stdout);
  assert.equal(stdout.read().toString(),'187\n');
  stdin.end(Buffer.from([0x59]));
  await confirmed;
  assert.ok(stdin.destroyed);
});

for(const [name,send] of [
  ['cancel',s=>s.end('N')],['malformed reply',s=>s.end('YES')],['closed parent',s=>s.end()],
  ['parent error',s=>s.destroy(Error('unavailable'))],['timeout',()=>{}]
]){
  test('the child is not confirmed on '+name,async()=>{
    const stdin=new PassThrough(),stdout=new PassThrough();
    const refusal=assert.rejects(confirmChild(73,stdin,stdout,50),/Unconfirmed workspace/);
    send(stdin);
    await refusal;
    assert.ok(stdin.destroyed);
  });
}

for(const accepted of [true,false]){
  test('no handshake, status or theme until verified by the launcher, accepted='+accepted,async t=>{
    const root=await mkdtemp(path.join(tmpdir(),'LeafVein native '));
    t.after(()=>rm(root,{recursive:true,force:true}));
    const folder=path.join(root,'LeafVein','workspace-v1');
    await mkdir(folder,{recursive:true});
    const status=path.join(folder,'status.json');
    const input=new PassThrough(),output=new PassThrough();
    const child=Object.assign(new EventEmitter(),{pid:101,exitCode:null,signalCode:null,
      stdio:[null,null,null,input,output],unref:t.mock.fn()});
    const log=[],observed=[];
    const runtime={platform:'win32',env:{LOCALAPPDATA:root},argv:['node','workspace-entry.mjs',exe,launch],
      pid:202,exitCode:0,stderr:{write:line=>log.push(line)}};
    input.on('data',frame=>{
      const {id,method}=JSON.parse(frame.toString().slice(0,-1));
      observed.push(method);
      output.write(JSON.stringify({id,result:{protocolVersion:'1.3'}})+'\0');
    });
    await runWorkspace(runtime,()=>{
      queueMicrotask(()=>child.emit('spawn'));
      return child;
    },async()=>{
      observed.push('watch');
      const initial=JSON.parse(await readFile(status,'utf8'));
      assert.deepEqual(initial,{launch,id:'',app:101,watcher:202,state:'pending',alias:true});
      child.exitCode=0;
    },{alias:true,confirm:async pid=>{
      observed.push(['confirm',pid,existsSync(status)]);
      if(!accepted)throw Error('private path rejected');
    }});
    assert.deepEqual(observed,[['confirm',101,false],...(accepted?['Browser.getVersion','watch']:[])]);
    assert.deepEqual(log,accepted?[]:['LV-W-OWNER\n']);
    assert.equal(runtime.exitCode,accepted?0:1);
    assert.equal(existsSync(status),accepted);
    if(accepted)assert.equal(JSON.parse(await readFile(status,'utf8')).state,'exited');
    assert.ok(input.destroyed && output.destroyed);
    assert.equal(child.unref.mock.callCount(),1);
  });
}

test('late workspace helpers need a live launcher before creating a child',async()=>{
  const input=new PassThrough(),output=new PassThrough();
  const ready=confirmStart(input,output);
  assert.equal(output.read().toString(),'READY\n');
  input.write(Buffer.from([0x47]));
  await ready;
  const child=confirmChild(51,input,output);
  assert.equal(output.read().toString(),'51\n');
  input.end(Buffer.from([0x59]));
  await child;
  const orphan=new PassThrough();
  const stopped=confirmStart(orphan,new PassThrough());
  orphan.end();
  await assert.rejects(stopped);
  await assert.rejects(confirmStart(new PassThrough(),new PassThrough(),10));
});
