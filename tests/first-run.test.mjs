import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {runInNewContext} from 'node:vm';
import {createFirstRun,parseFirstRun} from '../engine/scripts/first-run.mjs';
import {attemptColdArrival,createColdOpeningGate,runWatch} from '../engine/scripts/injector.mjs';
import {workspaceLaunch} from '../engine/scripts/workspace-session.mjs';

const root=fileURLToPath(new URL('../engine/',import.meta.url));
const url='app://-/index.html';
const key='leafvein.startup.v1';
const appearance='leafvein.appearance.v1';
const muted='leafvein.whispers.captions.v1';
const voice='leafvein.voice.v1';
const history='leafvein.setup.history.v1';
const spoken='leafvein.whispers.v1';
const completion='leafvein.completion-alert.jp.v1';
function voiceSession(session){
  return {evaluate(js){
    return session.evaluate(js.replace("const defaults={mode:'trace',","const defaults={mode:'short',")
      .replace('null /* VOICE_LANGUAGES */','{ja:"日配",zh:"中配",en:"英配"}'));
  }};
}
function pendingOnly(db,seed){
  const records=Object.fromEntries(db);
  const pending=JSON.parse(records[history]);
  delete records[history];
  assert.deepEqual(records,seed);
  assert.ok(pending.length && pending.every(([id,before])=>/^[a-f0-9]{32}-[te]$/.test(id) && before!==null));
  return pending;
}
const raw=JSON.stringify({mode:'off',sound:false,appearance:'dark',rest:true,minutes:45,landing:'new',switchMotion:false});
function profile(old={},fail=''){
  const db=new Map(Object.entries(old));
  const doc={login:false,querySelector(){return this.login}};
  const window={};window.self=window.top=window;
  const context={window,document:doc,location:new URL(url),URLSearchParams,localStorage:{
    getItem:k=>db.get(k)??null,
    setItem(k,v){if(fail===k)throw Error('denied');db.set(k,v)},
    removeItem:k=>db.delete(k)
  }};
  const log=[];
  const session={async evaluate(js){
    if(js==='plate'){
      log.push(['plate',JSON.parse(db.get(key)).mode]);return false;
    }
    if(js.includes('focused:'))return {hidden:false,focused:true,seen:false};
    if(js.includes('function leafStartupOptions()')){log.push('prepare');return runInNewContext(js,context)}
    return {onboarding:doc.login,excludedPetSurface:false};
  }};
  return {db,context,session,log};
}

test('wizard accepts only the bounded presentation settings and no new consent',()=>{
  for(const value of ['',null,'null','[]','{}','{','{"__proto__":true}','{"voice":"en","meter":true}',
    '{"mode":"short","sound":true,"volume":0}','{"mode":"off","sound":true}','{"voice":"jp"}',
    '{"mode":"full","sound":true,"volume":2.5}','{"minutes":50}','{"rest":true,"minutes":51}',
    '{"volume":0}','{"volume":101}','{"volume":2.5}','{"volume":"17"}','{"sound":1}',
    '{"sound":false,"volume":17}','{"mode":"trace","volume":17}','{"mode":"trace","sound":true}',
    '{"mode":"off","volume":17}','{"rest":false,"minutes":50}',
    '{"appearance":"solar"}','{"location":true}','{"task":"yes"}','{"shortcut":true}',
    '{"mode":"short"}'+' '.repeat(512)])assert.equal(parseFirstRun(value),null,value);
  assert.deepEqual(parseFirstRun(raw),JSON.parse(raw));
  const exe=String.raw`C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe`;
  const spec=workspaceLaunch([exe,'a'.repeat(32)],{LEAFVEIN_FIRST_RUN:raw,Path:'fixture'});
  assert.equal(spec.options.env.LEAFVEIN_FIRST_RUN,undefined);
});

test('sound, volume and cut edits use the selected profile without resetting other fields',async()=>{
  const original={mode:'full',sound:false,volume:17,frame:'contain',live:false,landing:'new',switchMotion:false,extra:7};
  for(const [before,patch,after] of [
    [{},{sound:true},{sound:true}],
    [{},{volume:26},{volume:26}],
    [{},{sound:true,volume:26},{sound:true,volume:26}],
    [{sound:true},{sound:false},{}],
    [{sound:true},{volume:26},{sound:true,volume:26}],
    [{},{mode:'short'},{mode:'short'}],
    [{sound:true},{mode:'short'},{mode:'short',sound:true}],
    [{},{mode:'short',volume:26},{mode:'short',volume:26}],
    [{sound:true},{mode:'off'},{mode:'off'}],
    [{sound:true},{mode:'trace'},{mode:'trace'}],
    [{mode:'trace',sound:true},{mode:'full'},{}],
    [{mode:'off',sound:true},{mode:'short'},{mode:'short'}],
    [{mode:'trace'},{mode:'full',sound:true},{sound:true}],
    [{mode:'off'},{sound:true},{mode:'off'}],
    [{mode:'trace'},{volume:26},{mode:'trace'}],
    [{mode:'trace',sound:true},{sound:false},{mode:'trace'}],
  ]){
    const {db,session}=profile({[key]:JSON.stringify({...original,...before})});
    const setup=await createFirstRun(root,JSON.stringify(patch));
    assert.ok(setup,JSON.stringify(patch));
    await setup.prepare(session);
    assert.deepEqual(JSON.parse(db.get(key)),{...original,...after},JSON.stringify({before,patch}));
  }
});

test('audio alone cannot choose a film for a new effects profile or overwrite a partial record',async()=>{
  const {db,session}=profile();
  await (await createFirstRun(root,'{"sound":true}')).prepare(session);
  assert.equal(db.has(key),false);
  await (await createFirstRun(root,'{"landing":"new","volume":26}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(key)),{landing:'new'});
  await (await createFirstRun(root,'{"mode":"full"}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(key)),{landing:'new',mode:'full',sound:false,volume:45});
});

test('the wizard never commits over an interrupted copy or a future opening format',async()=>{
  const journal='leafvein.preferences.receipts.v2.voice.writing';
  const partial=JSON.stringify({mode:'full',sound:true,volume:81});
  const record=JSON.stringify({id:'9'.repeat(32),at:Date.now(),rows:[[key,null,partial]]});
  for(const seed of [{[key]:partial,[journal]:record},{[key]:'{"mode":"future","volume":21,"sound":false}'}]){
    const {db,session,context}=profile(seed);
    const setup=await createFirstRun(root,raw);
    await setup.prepare(session);
    assert.equal(setup.failed,true);
    assert.equal(context.document[Symbol.for('leafvein.intro.v1')],true);
    assert.deepEqual(Object.fromEntries(db),seed);
  }
});

test('normal workspace and isolated launches set the opening before its first read, only once',async()=>{
  for(const options of [{native:true},{port:9437}]){
    const choice=await createFirstRun(root,raw);
    const {db,session,log}=profile();
    const coldGate=createColdOpeningGate({enabled:true,...options});
    const run=()=>attemptColdArrival({session,coldGate,target:{url,id:'main'},
      prepareFn:choice.prepare,loadArrivalFn:async()=> 'plate'});
    await run();
    assert.deepEqual(log,['prepare',['plate','off']]);
    assert.equal(choice.pending,false);
    assert.equal(JSON.parse(db.get(key)).landing,'new');
    assert.equal(JSON.parse(db.get(key)).switchMotion,false);
    assert.equal(JSON.parse(db.get(appearance)).mode,'dark');
    assert.deepEqual(JSON.parse(db.get(muted)),{enabled:true,minutes:45,timer:false});
    db.set(key,'later edit made in the panel');
    await run();
    await choice.prepare(session);
    assert.equal(db.get(key),'later edit made in the panel');
  }
});

test('the effects edition cannot enable speech or overwrite language, layout or audio fields',async()=>{
  const prior={mode:'short',sound:true,volume:17,frame:'contain',live:false,landing:'new',switchMotion:false};
  const {db,session}=profile({[key]:JSON.stringify(prior),[appearance]:'{"mode":"solar","place":"上海"}',
    [voice]:'ja','leafvein.whispers.v1':'{"enabled":false}',[muted]:'{"timer":false,"minutes":50}'});
  const prefs={appearance:'light',voice:'en',task:true,rest:true,minutes:90,landing:'resume'};
  await (await createFirstRun(root,JSON.stringify(prefs))).prepare(session);
  assert.deepEqual(JSON.parse(db.get(key)),{...prior,landing:'resume'});
  assert.equal(db.get(voice),'ja');
  assert.equal(db.get('leafvein.whispers.v1'),'{"enabled":false}');
  assert.equal(db.has('leafvein.completion-alert.jp.v1'),false);
  assert.deepEqual(JSON.parse(db.get(muted)),{timer:false,minutes:90,enabled:true});
  assert.deepEqual(JSON.parse(db.get(appearance)),{mode:'light',place:'上海'});
});

test('login, other origins, frames and avatars cannot take a pending selection',async()=>{
  const {context,db,session}=profile();
  const choice=await createFirstRun(root,raw);
  for(const address of ['https://example.org/','app://-/index.html?initialRoute=%2Favatar-overlay','app://-/other.html']){
    context.location=new URL(address);
    await choice.prepare(session);
    assert.ok(choice.pending && db.size===0);
  }
  context.location=new URL(url);
  context.window.top={};
  await choice.prepare(session);
  context.window.top=context.window.self;
  context.document.login=true;
  await choice.prepare(session);
  assert.ok(choice.pending && db.size===0);
  context.document.login=false;
  await choice.prepare(session);
  assert.ok(!choice.pending && db.has(key));
});

test('only explicitly selected fields persist across editions and independent clock choices',async()=>{
  const {db,session}=profile();
  await (await createFirstRun(root,'{"landing":"new","switchMotion":false,"timer":true}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(key)),{landing:'new',switchMotion:false});
  assert.deepEqual(JSON.parse(db.get(muted)),{timer:true});
  db.set(muted,'{"enabled":true,"minutes":90}');
  await (await createFirstRun(root,'{"rest":false}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(muted)),{enabled:false,timer:true,minutes:90});
  await (await createFirstRun(root,'{"rest":true}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(muted)),{enabled:true,timer:true,minutes:90});
  await (await createFirstRun(root,'{"rest":true,"minutes":50}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(muted)),{enabled:true,timer:true,minutes:50});
  db.delete(muted);
  await (await createFirstRun(root,'{"rest":true}')).prepare(session);
  assert.deepEqual(JSON.parse(db.get(muted)),{enabled:true,timer:false});
});

test('a slow active workspace consumes setup before mounting and skips the late film',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'leaf-setup-'));
  const env={LOCALAPPDATA:dir,LEAFVEIN_FIRST_RUN:raw,LEAFVEIN_USAGE_CLI:''};
  const prior={};
  for(const k of Object.keys(env)){ prior[k]=process.env[k]; process.env[k]=env[k]; }
  t.after(async()=>{
    for(const [k,v] of Object.entries(prior)){
      if(v===undefined)delete process.env[k]; else process.env[k]=v;
    }
    await rm(dir,{recursive:true,force:true});
  });
  const abort=new AbortController();
  const {db,log,session:profileSession}=profile();
  let skippedAt=0;
  const pipe={
    signal:abort.signal,
    get closed(){return abort.signal.aborted},
    close(){abort.abort()},
    async listAppTargets(){return [{id:'test-window',url}]},
    async connectTarget(){return {
      close(){this.closed=true},
      async evaluate(script){
        if(script.includes('function applyFirstRun('))return profileSession.evaluate(script);
        if(script.includes('focused:'))return {hidden:false,focused:true,seen:false,hasBeenActive:true};
        if(script.startsWith('document[Symbol.for("leafvein.intro.v1")] = true')){
          log.push('skip');skippedAt=Date.now();return true;
        }
        // Simulate a document that loads after the former 1.8 s timeout.
        return {codex:!!skippedAt && Date.now()-skippedAt>=2100,onboarding:false,excludedPetSurface:false};
      },
      async send(method){
        if(method==='Page.addScriptToEvaluateOnNewDocument'){
          log.push('mount');pipe.close();return {identifier:'fixture'};
        }
        return {};
      },
    }},
  };
  const guard=setTimeout(()=>pipe.close(),9000);
  try {
    await runWatch({themeDir:path.resolve(root,'../themes'),pauseFile:path.join(dir,'paused'),
      coldOpening:true},{pipe,progress(){pipe.close()}});
  } finally {clearTimeout(guard)}
  assert.deepEqual(log,['skip','prepare','mount']);
  assert.equal(JSON.parse(db.get(key)).mode,'off');
  assert.equal(process.env.LEAFVEIN_FIRST_RUN,undefined);
});

test('storage failure undoes partial changes and suppresses the previous audible movie',async()=>{
  const before={[key]:'{"mode":"full","sound":true,"volume":60}'};
  const {db,context,session}=profile(before,muted);
  const choice=await createFirstRun(root,raw);
  await choice.prepare(session);
  assert.equal(choice.pending,false);
  assert.deepEqual(Object.fromEntries(db),before);
  assert.equal(context.document[Symbol.for('leafvein.intro.v1')],true);
  assert.equal(context.document[Symbol.for('leafvein.setup-failed.v1')],true);
});

test('interrupted login replays a presentation ticket once and leaves newer changes alone',async()=>{
  const ticket='8'.repeat(32)+'-e:';
  const {db,session,context}=profile();
  context.document.login=true;
  const first=await createFirstRun(root,ticket+raw);
  await first.prepare(session);
  assert.equal(first.pending,true);
  assert.deepEqual(pendingOnly(db,{}),[[ticket.slice(0,-1),{
    mode:null,sound:null,appearance:null,rest:null,minutes:null,landing:null,switchMotion:null
  }]]);
  context.document.login=false;
  await (await createFirstRun(root,ticket+raw)).prepare(session);
  assert.equal(JSON.parse(db.get(key)).mode,'off');
  db.set(key,'{"mode":"full"}');
  await (await createFirstRun(root,ticket+raw)).prepare(session);
  assert.equal(JSON.parse(db.get(key)).mode,'full');
  await (await createFirstRun(root,'9'.repeat(32)+'-e:'+raw)).prepare(session);
  assert.equal(JSON.parse(db.get(key)).mode,'off');
  assert.equal(await createFirstRun(root,ticket+'{"meter":"On"}'),null);
  const failed=profile({},'leafvein.setup.receipt.v1.e');
  await (await createFirstRun(root,ticket+raw)).prepare(failed.session);
  assert.deepEqual(pendingOnly(failed.db,{}),[[ticket.slice(0,-1),{
    mode:null,sound:null,appearance:null,rest:null,minutes:null,landing:null,switchMotion:null
  }]]);
});

test('login retries apply only the remaining ordered wizard edits, with a single atomic receipt',async()=>{
  const a='1'.repeat(32)+'-e', b='2'.repeat(32)+'-e', c='3'.repeat(32)+'-e';
  const t1=a+':{"mode":"full","sound":true,"volume":67,"rest":true,"minutes":45,"appearance":"dark"}';
  const t2=b+':{"mode":"off","rest":false}', t3=c+':{"switchMotion":false}';
  const wire=JSON.stringify([t1,t2,t3]), receipt='leafvein.setup.receipt.v1.e';
  const seed={[key]:'{"mode":"short","sound":false,"volume":17}',[appearance]:'{"mode":"light"}'};
  const waiting=profile(seed), order=await createFirstRun(root,wire,'isolated');
  assert.ok(order);
  waiting.context.document.login=true;
  await order.prepare(waiting.session);
  const baseline=pendingOnly(waiting.db,seed);
  assert.deepEqual(baseline,[[a,{appearance:'light'}],[b,{mode:'short',rest:null}],[c,{switchMotion:null}]]);
  waiting.context.document.login=false;
  await order.prepare(waiting.session);
  assert.deepEqual(JSON.parse(waiting.db.get(key)),{mode:'off',sound:false,volume:17,switchMotion:false});
  assert.deepEqual(JSON.parse(waiting.db.get(muted)),{enabled:false,timer:false});
  assert.equal(JSON.parse(waiting.db.get(appearance)).mode,'dark');
  assert.equal(waiting.db.get(receipt),c);
  for(const id of [a,b,c]){
    const done=profile({...seed,[receipt]:id});
    await (await createFirstRun(root,wire,'isolated')).prepare(done.session);
    assert.equal(done.db.get(appearance),seed[appearance]);
    assert.equal(JSON.parse(done.db.get(key)).mode,id===a?'off':'short');
    assert.equal(JSON.parse(done.db.get(key)).switchMotion,id===c?undefined:false);
  }
  const denied=profile(seed,receipt);
  await (await createFirstRun(root,wire,'isolated')).prepare(denied.session);
  assert.deepEqual(pendingOnly(denied.db,seed),baseline);
  for(const list of [[t1,t1],[t1,t2.replace('-e:','-t:')],[t2,c+':{"meter":"On"}'],[t1],[],[t1,null]]){
    assert.equal(await createFirstRun(root,JSON.stringify(list),'workspace'),null);
  }
});

test('a manual mute or cut after a failed setup is preserved while unrelated wizard fields retry',async()=>{
  const id='7'.repeat(32)+'-e', ticket=id+':{"mode":"short","sound":true,"volume":80,"appearance":"dark","switchMotion":false}';
  const receipt='leafvein.setup.receipt.v1.e';
  for(const field of ['mode','sound','volume','landing']){
    const failed=profile({[key]:'{"mode":"full","sound":true,"volume":30}'},receipt);
    await (await createFirstRun(root,ticket)).prepare(failed.session);
    const {save,read}=runInNewContext(['layout-ui.js','settings.js'].map(name=>
      readFileSync(new URL('../studio/'+name,import.meta.url),'utf8')).join('\n')+
      '\n;({save:leafSaveOpening,...leafStartupOptions()})',failed.context);
    assert.ok(save(key,read,{mode:'off',sound:false,volume:17,landing:'new'},field));
    const retry=profile(Object.fromEntries(failed.db));
    await (await createFirstRun(root,ticket)).prepare(retry.session);
    const value=JSON.parse(retry.db.get(key));
    assert.equal(value[field],{mode:'off',sound:false,volume:17,landing:'new'}[field]);
    assert.equal(value.switchMotion,false);
    assert.equal(JSON.parse(retry.db.get(appearance)).mode,'dark');
    assert.equal(retry.db.get(receipt),id);
    assert.deepEqual(Object.keys(value).sort(),['mode','sound','switchMotion','volume',...(field==='landing'?['landing']:[])].sort());
    const newer=profile(Object.fromEntries(failed.db));
    const changes=JSON.stringify([ticket,'9'.repeat(32)+'-e:{"mode":"trace","appearance":"light"}']);
    await (await createFirstRun(root,changes,'workspace')).prepare(newer.session);
    assert.equal(JSON.parse(newer.db.get(key)).mode,'trace');
    assert.equal(JSON.parse(newer.db.get(key)).sound,false);
    assert.equal(JSON.parse(newer.db.get(appearance)).mode,'light');
  }
});

test('a newer explicit mute wins across editions and within an edition even when already muted',async()=>{
  for(const sameEdition of [false,true]){
    for(const original of [null,{mode:'full',sound:false,volume:17,frame:'cover'}]){
      const seed=original?{[key]:JSON.stringify(original)}:{};
      const waiting=profile(seed);
      const a='a'.repeat(32)+'-t', b='b'.repeat(32)+(sameEdition?'-t':'-e');
      const old=a+':{"mode":"full","sound":true,"volume":32,"voice":"zh","landing":"new","timer":true}';
      const later=b+':{"mode":"full","sound":false,"timer":false}';
      const first=await createFirstRun(root,old,'workspace');
      waiting.context.document.login=true;
      await first.prepare(voiceSession(waiting.session));
      assert.equal(first.pending,true);
      pendingOnly(waiting.db,seed);
      const newer=profile(Object.fromEntries(waiting.db));
      await (await createFirstRun(root,later,'workspace')).prepare(sameEdition?voiceSession(newer.session):newer.session);
      const retry=profile(Object.fromEntries(newer.db));
      await (await createFirstRun(root,old,'workspace')).prepare(voiceSession(retry.session));
      assert.deepEqual(JSON.parse(retry.db.get(key)),{...(original??{}),mode:'full',sound:false,volume:original?.volume??45,landing:'new'});
      assert.equal(retry.db.get(voice),'zh');
      assert.equal(JSON.parse(retry.db.get(spoken)).timer,!sameEdition);
      if(!sameEdition)assert.deepEqual(JSON.parse(retry.db.get(muted)),{timer:false});
      const after=Object.fromEntries(retry.db);
      await (await createFirstRun(root,later,'workspace')).prepare(sameEdition?voiceSession(retry.session):retry.session);
      assert.deepEqual(Object.fromEntries(retry.db),after);
    }
  }
});

test('failed appearance storage preserves later daily voice and unrelated settings across repeated retries',async()=>{
  const id='c'.repeat(32)+'-t';
  const old=id+':{"voice":"zh","appearance":"dark","landing":"new","rest":true,"minutes":45,"timer":false,"task":true}';
  const seed={[voice]:'ja',[appearance]:'{"mode":"light","place":"private-place"}',
    [key]:'{"frame":"cover","unknown":"private-opening"}',
    [spoken]:'{"enabled":true,"minutes":30,"volume":26}',
    'leafvein.completion-alert.v1':'{"enabled":false,"threshold":30,"sound":false}'};
  const failed=profile(seed,appearance);
  const first=await createFirstRun(root,old,'workspace');
  await first.prepare(voiceSession(failed.session));
  assert.equal(first.failed,true);
  const baseline=pendingOnly(failed.db,seed);
  assert.deepEqual(baseline,[[id,{voice:'ja',appearance:'light',landing:null,rest:true,minutes:30,timer:true,task:false}]]);
  const scenes='leafvein.voice.scenes.v1';
  const changed={...Object.fromEntries(failed.db),[voice]:'en',[scenes]:'{"opening":"ja","portrait":"zh"}',
    [spoken]:'{"enabled":true,"minutes":90,"volume":18}',[completion]:'{"enabled":false,"threshold":60,"sound":false}'};
  const denied=profile(changed,appearance);
  await (await createFirstRun(root,old,'workspace')).prepare(voiceSession(denied.session));
  assert.deepEqual(Object.fromEntries(denied.db),changed);
  const retry=profile(Object.fromEntries(denied.db));
  await (await createFirstRun(root,old,'workspace')).prepare(voiceSession(retry.session));
  assert.equal(retry.db.get(voice),'en');
  assert.equal(retry.db.get(scenes),changed[scenes]);
  assert.deepEqual(JSON.parse(retry.db.get(appearance)),{mode:'dark',place:'private-place'});
  assert.deepEqual(JSON.parse(retry.db.get(key)),{frame:'cover',unknown:'private-opening',landing:'new'});
  assert.deepEqual(JSON.parse(retry.db.get(spoken)),{enabled:true,minutes:90,volume:18,timer:false});
  assert.deepEqual(JSON.parse(retry.db.get(completion)),{enabled:true,threshold:60,sound:false});
  assert.equal(retry.db.has(history),false);
  assert.equal(retry.db.get('leafvein.setup.receipt.v1.t'),id);
  const explicit=profile(changed);
  const batch=JSON.stringify([old,'d'.repeat(32)+'-t:{"voice":"zh","appearance":"follow"}']);
  await (await createFirstRun(root,batch,'workspace')).prepare(voiceSession(explicit.session));
  assert.equal(explicit.db.get(voice),'zh');
  assert.equal(JSON.parse(explicit.db.get(appearance)).mode,'follow');
  assert.equal(JSON.parse(explicit.db.get(spoken)).minutes,90);
});

test('later manual edits leave untouched wizard fields eligible and never enter the receipt',async()=>{
  const id='e'.repeat(32)+'-t';
  const packet=id+':{"appearance":"dark","voice":"zh","rest":true,"minutes":45,"timer":true,"task":true,"switchMotion":false}';
  const original={[appearance]:'{"mode":"light","place":{"lat":11,"lon":22}}',[voice]:'ja',
    [spoken]:'{"enabled":true,"timer":false,"minutes":30}',[completion]:'{"enabled":true,"volume":9}'};
  const waiting=profile(original);
  waiting.context.document.login=true;
  await (await createFirstRun(root,packet,'workspace')).prepare(voiceSession(waiting.session));
  const before=pendingOnly(waiting.db,original);
  assert.equal(JSON.stringify(before).includes('lat'),false);
  const edited={...Object.fromEntries(waiting.db),[appearance]:'{"mode":"solar","place":{"lat":33,"lon":44}}',
    [spoken]:'{"enabled":false,"timer":false,"minutes":30}',[completion]:'{"enabled":false,"volume":7}'};
  const retry=profile(edited);
  await (await createFirstRun(root,packet,'workspace')).prepare(voiceSession(retry.session));
  assert.equal(retry.db.get(appearance),edited[appearance]);
  assert.equal(retry.db.get(completion),edited[completion]);
  assert.deepEqual(JSON.parse(retry.db.get(spoken)),{enabled:false,timer:true,minutes:30});
  assert.equal(retry.db.get(voice),'zh');
  assert.deepEqual(JSON.parse(retry.db.get(key)),{switchMotion:false});
  assert.equal(retry.db.get('leafvein.setup.receipt.v1.t'),id);
});

test('a denied baseline cannot partially apply a ticket or acknowledge it',async()=>{
  const seed={[key]:'{"mode":"full","sound":true,"volume":62}'};
  const refused=profile(seed,history);
  const setup=await createFirstRun(root,'f'.repeat(32)+'-e:'+raw,'workspace');
  await setup.prepare(refused.session);
  assert.equal(setup.failed,true);
  assert.deepEqual(Object.fromEntries(refused.db),seed);
  assert.equal(refused.context.document[Symbol.for('leafvein.intro.v1')],true);
});

test('shared setup is scoped, read back once and cannot turn on dormant audio',async()=>{
  const request={schema:1,id:'a'.repeat(32),kind:'setup',target:{host:'codex',scope:'workspace',edition:'effects'},changes:{mode:'full'}};
  const packet=JSON.stringify(request);
  const old={mode:'short',volume:17,sound:false,landing:'new',live:false};
  const {session,db}=profile({[key]:JSON.stringify(old)});
  assert.equal(await createFirstRun(root,packet,'isolated'),null);
  assert.equal(await createFirstRun(root,JSON.stringify({...request,kind:'copy'}),'workspace'),null);
  assert.equal(await createFirstRun(root,JSON.stringify({...request,changes:{mode:'full',cli:true}}),'workspace'),null);
  const one=await createFirstRun(root,packet,'workspace');
  assert.equal(one.receipt,null);
  await one.prepare(session);
  assert.deepEqual(one.receipt,{schema:1,id:request.id,status:'applied'});
  assert.deepEqual(JSON.parse(db.get(key)),{...old,mode:'full'});
  db.set(key,JSON.stringify(old));
  const replay=await createFirstRun(root,packet,'workspace');
  await replay.prepare(session);
  assert.equal(replay.receipt.status,'already');
  assert.deepEqual(JSON.parse(db.get(key)),old);
  const failed=profile({[key]:JSON.stringify(old)},'leafvein.setup.receipt.v1.e');
  const fresh=await createFirstRun(root,packet,'workspace');
  await fresh.prepare(failed.session);
  assert.equal(fresh.receipt.status,'failed');
  assert.equal(fresh.failed,true);
  assert.deepEqual(JSON.parse(failed.db.get(key)),old);
});

test('a manual mute in another edition supersedes pending audio but leaves other first-run fields',async()=>{
  const id='9'.repeat(32)+'-t';
  const raw=id+':{"mode":"full","sound":true,"volume":52,"appearance":"dark","rest":true,"minutes":45}';
  const seed={mode:'short',sound:false,volume:17};
  const start=profile({[key]:JSON.stringify(seed)});
  start.context.document.login=true;
  await (await createFirstRun(root,raw,'workspace')).prepare(voiceSession(start.session));
  const other=profile(Object.fromEntries(start.db));
  const {save,read}=runInNewContext(['layout-ui.js','settings.js'].map(name=>
    readFileSync(new URL('../studio/'+name,import.meta.url),'utf8')).join('\n')+
    '\n;({save:leafSaveOpening,...leafStartupOptions()})',other.context);
  for(const sound of [true,false])assert.ok(save(key,read,{sound},'sound'));
  const done=profile(Object.fromEntries(other.db));
  await (await createFirstRun(root,raw,'workspace')).prepare(voiceSession(done.session));
  assert.deepEqual(JSON.parse(done.db.get(key)),{...seed,mode:'full'});
  assert.equal(JSON.parse(done.db.get(appearance)).mode,'dark');
  assert.deepEqual(JSON.parse(done.db.get('leafvein.whispers.v1')),{enabled:true,minutes:45,timer:false});
  assert.equal(done.db.has(history),false);
});
