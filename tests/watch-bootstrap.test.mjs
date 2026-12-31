import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import bootstrap from '../engine/scripts/watch-bootstrap.cjs';

test('isolated watcher has fixed targets and optional logs never block it',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'watch-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const home=path.join(dir,'LeafVein');
  await mkdir(home);
  const env={LOCALAPPDATA:dir,LEAFVEIN_LOG_DIR:home,LEAFVEIN_FIRST_RUN:'temporary'};
  let count=0;
  const fake=(file,args,o)=>{
    count++;
    assert.equal(file,process.execPath);
    assert.equal(path.basename(args[0]),'injector.mjs');
    assert.deepEqual(args.slice(1),['--watch','--port','9437','--browser-id','token',
      '--theme-dir',path.join(home,'active'),'--cold-opening']);
    assert.equal(o.env.LEAFVEIN_LOG_DIR,undefined);
    assert.equal(o.env.LEAFVEIN_FIRST_RUN,'temporary');
    assert.equal(o.detached,true);
    return {pid:1};
  };
  const args=['token','--cold-opening'];
  assert.equal(bootstrap.launch(args,env,fake).logs,'OK');
  await rm(path.join(home,'error.log'));
  await mkdir(path.join(home,'error.log'));
  assert.equal(bootstrap.launch(args,env,fake).logs,'UNAVAILABLE');
  for(const input of [[],['a b'],['token','other'],['token','--cold-opening','extra']])
    assert.throws(()=>bootstrap.launch(input,env,fake));
  assert.throws(()=>bootstrap.launch(args,{...env,LEAFVEIN_LOG_DIR:dir},fake));
  assert.equal(count,2);
});

test('a blocked second log preserves both old logs and reports only safe codes',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'watch-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const home=path.join(dir,'LeafVein');
  await mkdir(home);
  const env={LOCALAPPDATA:dir,LEAFVEIN_LOG_DIR:home};
  const first=path.join(home,'skin.log'),second=path.join(home,'error.log');
  await writeFile(first,'previous output');
  await writeFile(second,'previous errors');
  const open=fs.openSync;
  let blocked;
  t.mock.method(fs,'openSync',(file,...args)=>{
    if(file===second&&blocked)throw Object.assign(Error('private path'),{code:blocked});
    return open(file,...args);
  });
  let launches=0;
  const launch=()=>bootstrap.launch(['token'],env,(_,__,options)=>{
    launches++;
    if(blocked)assert.equal(options.stdio,'ignore');
    else assert.equal(options.stdio.length,3);
    return {pid:1};
  });
  const codes=['EPERM','EACCES','EROFS','EBUSY','ENOSPC','EIO','private path'];
  for(blocked of codes){
    assert.equal(launch().logs,blocked==='private path'?'UNAVAILABLE':blocked);
    assert.equal(await readFile(first,'utf8'),'previous output');
    assert.equal(await readFile(second,'utf8'),'previous errors');
  }
  assert.equal(launches,codes.length);
  assert.throws(()=>bootstrap.launch(['token'],env,()=>{throw Error('spawn failed')}),/spawn failed/);
  blocked=null;
  assert.equal(launch().logs,'OK');
  assert.equal(await readFile(first,'utf8'),'');
  assert.equal(await readFile(second,'utf8'),'');
});
