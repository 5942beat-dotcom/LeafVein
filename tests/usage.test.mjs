import test from 'node:test';
import nodeFs,{promises as fs} from 'node:fs';
import childProcess from 'node:child_process';
import {EventEmitter} from 'node:events';
import {syncBuiltinESMExports} from 'node:module';
import {PassThrough,Readable} from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {usageSnapshot,makeUsageMonitor,readUsage} from '../engine/scripts/rl09-limits.mjs';

test('owner exit cancels the active read and prevents a late update',async()=>{
 const controller=new AbortController();
 const started=Promise.withResolvers();
 let painted=0,reads=0;
 const session={async evaluate(code){
   if(code.includes('stamp()'))return {shown:true,at:0};
   painted++;
 }};
 const tick=makeUsageMonitor('fixture',(_,signal)=>new Promise((_,reject)=>{
   reads++;
   signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
   started.resolve();
 }));
 const sessions=new Map([[1,session]]);
 const active=tick(sessions,10,controller.signal);
 await started.promise;
 controller.abort();
 await active;
 await tick(sessions,50000,controller.signal);
 assert.equal(reads,1);
 assert.equal(painted,0);
 await assert.rejects(readUsage('must-not-start',controller.signal),{name:'AbortError'});
});

const five={windowDurationMins:300,usedPercent:43,resetsAt:2000000000};
const week={windowDurationMins:10080,usedPercent:82,resetsAt:2000010000};
const now=1950000000000;
test('choose the codex bucket by duration, not position',()=>{
 const sample=usageSnapshot({rateLimitsByLimitId:{other:{primary:five},codex:{primary:week,secondary:five}},rateLimits:{primary:{...five,usedPercent:99}},accountId:'DO_NOT_SEND'},now);
 assert.deepEqual(sample,{at:now,status:'ready',five:{remaining:57,reset:2000000000},week:{remaining:18,reset:2000010000}});
});
test('near the quota boundary both windows retain the measurement for pacing',()=>{
 for(const bucket of [{primary:{...five,usedPercent:99.96},secondary:{...week,usedPercent:100}},
                      {primary:{...week,usedPercent:99.96},secondary:{...five,usedPercent:100}}]){
   for(const source of [{rateLimits:bucket},{rateLimitsByLimitId:{codex:bucket}}]){
     const data=usageSnapshot(source,now);
     const [low,empty]=bucket.primary.windowDurationMins===300?[data.five,data.week]:[data.week,data.five];
     assert.ok(Math.abs(low.remaining-0.04)<1e-10,JSON.stringify(data));
     assert.equal(empty.remaining,0);
   }
 }
});
test('single week and missing windows stay separate from 0% and 100%',()=>{
 const value=usageSnapshot({rateLimits:{primary:week,secondary:null}},now);
 assert.equal(value.five,null);assert.equal(value.week.remaining,18);
 for(const [used,expected] of [[0,100],[100,0],[105,0],[-1,100],[55.2,44.8],[null,undefined],['9',undefined],[NaN,undefined]]){
   const data=usageSnapshot({rateLimits:{primary:{...five,usedPercent:used},secondary:{...week,windowDurationMins:1}}});
   assert.equal(data.five?.remaining,expected);
   assert.equal(data.week,null);
 }
 assert.equal(usageSnapshot({rateLimits:{limitId:'unrelated',primary:week}}).status,'unavailable');
 assert.equal(usageSnapshot(null).status,'unavailable');
});
test('one read for all windows, cached while hidden, bounded visible updates and session loss',async()=>{
 let time=now,calls=0,shown=true,reads=0;
 const surface=()=>({at:0,async evaluate(code){
   if(code.includes('stamp()'))return {shown,at:this.at};
   assert(!code.includes('accountId'));assert(code.includes('"remaining":18'));
   this.at=time;reads++;
 }});
 const first=surface(),second=surface();
 const sessions=new Map([[1,first],[2,second]]);
 const monitor=makeUsageMonitor('test',async()=>{calls++;return usageSnapshot({rateLimits:{primary:week}},time)});
 await Promise.all([monitor(sessions,time),monitor(sessions,time)]);
 assert.equal(calls,1);assert.equal(reads,2);
 await monitor(sessions,time+=12010);assert.equal(calls,1);assert.equal(reads,2);
 shown=false;await monitor(sessions,time+=195000);assert.equal(calls,1);
 shown=true;await monitor(sessions,time+=12010);assert.equal(calls,2);assert.equal(reads,4);
 await monitor(sessions,time+=180100);assert.equal(calls,3);
 sessions.clear();await monitor(sessions,time+=250000);assert.equal(calls,3);
});
test('handle unreachable source and failed startup without passing errors to the page', async()=>{
 await assert.rejects(readUsage('C:/nonexistent-rhine-test-location/codex.exe'));
 let published=false;
 const sessions=new Map([[1,{async evaluate(code){
   if(code.includes('stamp()'))return {shown:true,at:0};
   assert(!code.includes('SECRET'));assert(code.includes('"status":"unavailable"'));published=true;
 }}]]);
 await makeUsageMonitor('test',async()=>{throw new Error('SECRET')})(sessions,now);
 assert(published)
});
test('reset triggers a read before three minutes elapse',async()=>{
 let count=0,time=now;
 const sessions=new Map([[1,{async evaluate(code){if(code.includes('stamp()'))return {shown:true,at:0}}}]]);
 const tick=makeUsageMonitor('test',async()=>{count++;return usageSnapshot({rateLimits:{primary:{...five,resetsAt:now/1000+5}}},time)});
 await tick(sessions,time);await tick(sessions,time+=12001);
 assert.equal(count,2);
});

test('a speed-only page never starts a quota lookup, and can rejoin a fresh cache',async()=>{
 let calls=0,paints=0,at=null;
 const sessions=new Map([[1,{async evaluate(code){
   if(code.includes('stamp()'))return {shown:true,at};
   paints++;at=now;
 }}]]);
 const tick=makeUsageMonitor('test',async()=>{calls++;return usageSnapshot({rateLimits:{primary:five}},now)});
 await tick(sessions,now);
 assert.equal(calls,0);assert.equal(paints,0);
 at=0;await tick(sessions,now+12000);
 assert.equal(calls,1);assert.equal(paints,1);
 at=null;await tick(sessions,now+24000);
 assert.equal(paints,1);
 at=0;await tick(sessions,now+36000);
 assert.equal(calls,1);assert.equal(paints,2);
 at=null;await tick(sessions,now+240000);
 assert.equal(calls,1);
});

async function desktopFixture(t){
 const local=await fs.mkdtemp(path.join(os.tmpdir(),'leafvein-usage-'));
 const previous=process.env.LOCALAPPDATA;
 t.after(async()=>{
   if(previous===undefined)delete process.env.LOCALAPPDATA;
   else process.env.LOCALAPPDATA=previous;
   await fs.rm(local,{recursive:true,force:true});
 });
 process.env.LOCALAPPDATA=local;
 const cli=path.join(local,'codex.exe');
 const bin=path.join(local,'OpenAI','Codex','bin');
 const copy=path.join(bin,'0123456789abcdef','codex.exe');
 await fs.writeFile(cli,'verified');
 return {cli,bin,copy};
}

function mockBuiltin(t,object,method,implementation=object[method]){
 const {mock}=t.mock.method(object,method,implementation);
 syncBuiltinESMExports();
 t.after(()=>{mock.restore();syncBuiltinESMExports()});
 return mock;
}

test('no directory or no same-size regular candidate preserves the denial without hashing',async t=>{
 const {cli,bin,copy}=await desktopFixture(t);
 const opened=mockBuiltin(t,nodeFs,'createReadStream');
 const denied=Object.assign(new Error('launch failed'),{code:'EPERM'});
 const calls=[];
 const query=async file=>{calls.push(file);throw denied};
 await assert.rejects(readUsage(cli,undefined,query),e=>e===denied);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.writeFile(copy,'short');
 await fs.mkdir(path.join(bin,'abcdef0123456789','codex.exe'),{recursive:true});
 const invalid=path.join(bin,'not-a-version');
 await fs.mkdir(invalid);
 await fs.copyFile(cli,path.join(invalid,'codex.exe'));
 await fs.symlink(invalid,path.join(bin,'aaaaaaaaaaaaaaaa'),process.platform==='win32'?'junction':'dir');
 await assert.rejects(readUsage(cli,undefined,query),e=>e===denied);
 assert.deepEqual(calls,[cli,cli]);
 assert.equal(opened.callCount(),0);
});

test('multiple same-size mismatches hash the source only once and never start a copy',async t=>{
 const {cli,bin,copy}=await desktopFixture(t);
 for(const file of [copy,path.join(bin,'abcdef0123456789','codex.exe')]){
   await fs.mkdir(path.dirname(file),{recursive:true});
   await fs.writeFile(file,'modified');
 }
 const opened=mockBuiltin(t,nodeFs,'createReadStream');
 const calls=[];
 await assert.rejects(readUsage(cli,undefined,async file=>{
   calls.push(file);
   throw Object.assign(new Error('launch failed'),{code:'EACCES'});
 }),{code:'EACCES'});
 assert.deepEqual(calls,[cli]);
 const reads=opened.calls;
 assert.equal(reads.filter(call=>call.arguments[0]===cli).length,1);
 assert.equal(reads.length,3);
 assert.ok(reads.every(call=>call.result.bytesRead===8));
});

test('a copy replaced during verification cannot inherit the previous digest',async t=>{
 const {cli,copy}=await desktopFixture(t);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.copyFile(cli,copy);
 await fs.writeFile(copy+'.new','modified');
 const createStream=nodeFs.createReadStream;
 mockBuiltin(t,nodeFs,'createReadStream',(file,options)=>{
   if(file!==copy)return createStream(file,options);
   // Model a replacement after the last read and before the launch decision.
   const contents=nodeFs.readFileSync(copy);
   nodeFs.renameSync(copy+'.new',copy);
   return Readable.from(contents);
 });
 const calls=[];
 await assert.rejects(readUsage(cli,undefined,async file=>{
   calls.push(file);
   throw Object.assign(new Error('launch failed'),{code:'EACCES'});
 }),{code:'EACCES'});
 assert.equal(await fs.readFile(copy,'utf8'),'modified');
 assert.deepEqual(calls,[cli]);
});

test('quota retries only a denied launch with an identical desktop CLI',async t=>{
 const {cli,copy}=await desktopFixture(t);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.copyFile(cli,copy);
 const opened=mockBuiltin(t,nodeFs,'createReadStream');
 let calls=[],code;
 const query=async file=>{
   calls.push(file);
   if(code&&file===cli)throw Object.assign(new Error('launch failed'),{code});
   return usageSnapshot({rateLimits:{primary:five,secondary:week}},now);
 };
 assert.equal((await readUsage(cli,undefined,query)).week.remaining,18);
 assert.deepEqual(calls,[cli]);
 calls=[];code='ENOENT';
 await assert.rejects(readUsage(cli,undefined,query),{code:'ENOENT'});
 assert.deepEqual(calls,[cli]);
 assert.equal(opened.callCount(),0);
 for(code of ['EPERM','EACCES']){
   calls=[];
   const result=await readUsage(cli,undefined,query);
   assert.deepEqual(calls,[cli,copy]);
   assert.equal(result.five.remaining,57);
   assert.equal(result.week.remaining,18);
 }
});

test('a child error after a successful spawn never retries the query',async t=>{
 const {cli,copy}=await desktopFixture(t);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.copyFile(cli,copy);
 let denyStart=false;
 const calls=[];
 mockBuiltin(t,childProcess,'spawn',file=>{
   calls.push(file);
   const child=Object.assign(new EventEmitter(),{
     stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null,
     pid:denyStart&&file===cli?undefined:1234
   });
   queueMicrotask(()=>{
     if(child.pid)child.emit('spawn');
     child.emit('error',Object.assign(new Error('denied'),{code:'EPERM'}));
     child.exitCode=1;
     child.emit('close',1);
   });
   return child;
 });
 await assert.rejects(readUsage(cli));
 assert.deepEqual(calls,[cli]);
 calls.length=0;denyStart=true;
 await assert.rejects(readUsage(cli));
 assert.deepEqual(calls,[cli,copy]);
});

test('a second denial stops at two launches and publishes only an unavailable snapshot',async t=>{
 const {cli,copy}=await desktopFixture(t);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.copyFile(cli,copy);
 const calls=[],paints=[];
 const query=async file=>{
   calls.push(file);
   throw Object.assign(new Error('SECRET '+file),{code:'EPERM'});
 };
 const session={async evaluate(code){
   if(code.includes('stamp()'))return {shown:true,at:0};
   paints.push(code);
 }};
 await makeUsageMonitor(cli,(file,signal)=>readUsage(file,signal,query))(new Map([[1,session]]),now);
 assert.deepEqual(calls,[cli,copy]);
 assert.equal(paints.length,1);
 assert.match(paints[0],/"status":"unavailable"/);
 assert.doesNotMatch(paints[0],/SECRET|codex\.exe|EPERM/);
});

test('cancelling either digest stops before a second launch',async t=>{
 const {cli,copy}=await desktopFixture(t);
 await fs.mkdir(path.dirname(copy),{recursive:true});
 await fs.truncate(cli,2*1024*1024);
 await fs.copyFile(cli,copy);
 const createStream=nodeFs.createReadStream;
 let target,controller;
 mockBuiltin(t,nodeFs,'createReadStream',(file,options)=>{
   const stream=createStream(file,options);
   if(file===target)stream.once('data',()=>controller.abort());
   return stream;
 });
 for(target of [cli,copy]){
   controller=new AbortController();
   const calls=[];
   await assert.rejects(readUsage(cli,controller.signal,async file=>{
     calls.push(file);
     throw Object.assign(new Error('launch failed'),{code:'EPERM'});
   }),{name:'AbortError'});
   assert.deepEqual(calls,[cli]);
 }
});
