// Usage: node desktop-exchange.mjs <package> <scratch with the test shim and synthetic DOM> <playwright-core> <scope>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
// For a paired check: append <marked synthetic root> <accept|decline|later|send> <daily|group> <voice|effects>.
const [base,scratch,pw,scope,peer,action,destinationScope,destinationEdition]=process.argv.slice(2);
const {chromium}=createRequire(import.meta.url)(pw);
const engine=path.join(base,'engine');
const {edition}=JSON.parse(fs.readFileSync(path.join(base,'LeafVein.build.json'),'utf8'));
assert(['workspace','isolated'].includes(scope));
assert(['voice','effects'].includes(edition));
const local=peer||path.join(scratch,'case-'+scope);
if(peer){
  assert(path.isAbsolute(peer)&&fs.lstatSync(path.join(peer,'.synthetic-exchange')).isFile());
  assert(['accept','decline','later','send'].includes(action)&&['daily','group'].includes(destinationScope));
  assert(['voice','effects'].includes(destinationEdition));
}else{
  fs.mkdirSync(local);
  fs.writeFileSync(path.join(local,'.synthetic-exchange'),'');
}
process.env.LOCALAPPDATA=local;
delete process.env.LEAFVEIN_USAGE_CLI;
delete process.env.LEAFVEIN_WORKSPACE_LIMITED;
const load=name=>import(pathToFileURL(path.join(engine,'scripts',name+'.mjs')));
const {openingExchange}=await load('opening-exchange');
const {desktopPipe,preferencePipe}=await load('desktop-pipe');
const {preferenceWatch}=await load('preference-watch');
const {loadPayload}=await load('injector');
const payload=(await loadPayload(path.join(base,'themes'))).payload;
const exe=path.join(scratch,'ExchangeTest.exe');
const logs=[];
const run=(root,destination,command,receive)=>desktopPipe(root,destination,command,receive,
  (program,args,opt)=>{
    assert.equal(program,exe);assert.equal(args[0],'--opening-transfer');
    return spawn(program,[local,args[1],edition],opt);
  },()=>exe);
const v2=(root,destination,command,receive,signal)=>preferencePipe(root,destination,command,receive,signal,
  (program,args,opt)=>{
    assert.equal(program,exe);assert.equal(args[0],'--preferences');
    return spawn(program,[local,args[1],edition,args[0]],opt);
  },()=>exe);
const pendingPath=path.join(local,'LeafCore','handoff-v1','codex',scope,edition);
if(!peer)fs.mkdirSync(pendingPath,{recursive:true});
const sample=mode=>({schema:1,id:randomUUID().replaceAll('-',''),kind:'copy',target:{host:'codex',scope,edition},changes:{mode}});
function post(req){
  fs.writeFileSync(path.join(pendingPath,req.id+'.json'),JSON.stringify(req),{flag:'wx'});
}
function receipt(req){
  const file=path.join(pendingPath,req.id+'.receipt.json');
  if(!fs.existsSync(file))return null;
  const r=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.deepEqual(r,{schema:1,id:req.id,status:r.status});
  return r.status;
}
async function probe(){
  const q=sample('full');post(q);
  assert.equal(await run(engine,scope==='workspace'?'isolated':'workspace','pending'),'none');
  const json=JSON.stringify(q);
  assert.equal(await run(engine,scope,'pending'),json);
  await assert.rejects(run(engine,scope,'apply '+json.replace('"codex"','"agy"'),()=>assert.fail('wrong host callback')));
  await assert.rejects(run(engine,scope,'send group voice full PRIVATE',null));
  await assert.rejects(run(engine,scope,'apply '+json.replace('"full"','"off"'),()=>assert.fail('conflicting content')));
  assert.equal(receipt(q),null);
  let callback=false;
  assert.equal(await run(engine,scope,'apply '+json,async()=>{
    await assert.rejects(run(engine,scope,'apply '+json,()=>{callback=true;return 'applied'}));
    return 'declined';
  }),'declined');
  assert.equal(await run(engine,scope,'apply '+json,()=>{callback=true;return 'applied'}),'declined');
  assert(!callback);
  assert.equal(receipt(q),'declined');
  console.log('PASS exact target, command grammar, concurrent lock, declined never writes');
}
if(!peer)await probe();
const browser=await chromium.launch({args:['--disable-background-networking','--disable-sync','--mute-audio']});
const context=await browser.newContext({offline:true,serviceWorkers:'block',viewport:{width:1920,height:1032},reducedMotion:'reduce'});
const key='leafvein.startup.v1';
const old={mode:'short',volume:17,sound:false,frame:'contain',live:false,landing:'resume',future:'FAKE_PRIVATE'};
const page=await context.newPage();
page.setDefaultTimeout(5000);
page.on('pageerror',e=>logs.push(String(e)));
page.on('request',r=>{if(/^https?:/.test(r.url()))logs.push('nonlocal')});
const cdp=await context.newCDPSession(page);
const url=pathToFileURL(path.join(scratch,'workspace.html')).href;
const read=async expression=>{
  const reply=await cdp.send('Runtime.evaluate',{expression,userGesture:false,returnByValue:true,awaitPromise:true});
  if(reply.exceptionDetails)throw Error(reply.exceptionDetails.exception?.description||reply.exceptionDetails.text);
  return reply.result.value;
};
const session={closed:false,on:(name,fn)=>cdp.on(name,fn),evaluate:expression=>read("((location)=>("+expression+"))({protocol:'app:',host:'-',pathname:'/index.html',search:''})")};
let operation,operate,watcher,handler,lostReply,lookups=0;
async function deliverThroughPipe(root,destination,command,receive,signal){
  const result=await v2(root,destination,command,receive,signal);
  if(lostReply===true&&command.startsWith('send ')){
    lostReply=command.slice(5);
    throw Error('simulated missing reply after durable handoff');
  }
  if(typeof lostReply==='string'&&command==='status '+lostReply)lookups++;
  return result;
}
const modal=page.locator('dialog:visible').filter({has:page.locator('.actions .primary')});
const destination=path.join(local,'LeafCore','handoff-v2','codex',scope,edition);
function deliver(changes,request=null){
  fs.mkdirSync(destination,{recursive:true});
  request??={schema:2,id:randomUUID().replaceAll('-',''),kind:'copy',target:{host:'codex',scope,edition},changes};
  const file=path.join(destination,request.id+'.json');
  fs.writeFileSync(file+'.temp',JSON.stringify(request),{flag:'wx'});
  fs.renameSync(file+'.temp',file);
  return request;
}
const ack=req=>path.join(destination,req.id+'.receipt.json');
async function waitAck(req,expected){
  for(let i=0;i<120&&!fs.existsSync(ack(req));i++)await page.waitForTimeout(50);
  assert.deepEqual(JSON.parse(fs.readFileSync(ack(req),'utf8')),{schema:2,id:req.id,status:expected});
}

const click=async item=>{
  operation=null;await item.click();
  for(let i=0;!operation&&i<30;i++)await page.waitForTimeout(25);
  assert(operation,'trusted binding was not called');await operation;
};
const field=id=>page.locator('#lv-'+id);
const dialog=page.locator('dialog[aria-describedby="target hint"]');
const startup=()=>read("JSON.parse(localStorage.getItem('leafvein.startup.v1'))");
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');
await cdp.send('Runtime.addBinding',{name:'__leafVeinOpeningReady'});
cdp.on('Runtime.bindingCalled',({name,payload})=>{
  if(name!=='__leafVeinOpeningReady')return;
  if(payload.startsWith('copy-'))operation=operate(payload);
  if(payload.startsWith('preferences-')){
    const pending=handler(payload);
    if(!payload.startsWith('preferences-closed:')&&payload!=='preferences-awake')operation=pending;
  }
});
async function open(initial=false){
  watcher?.close();
  await page.goto(url);
  if(initial)await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[key,old]);
  await read(payload);
  await page.waitForFunction("!!window.__CODEX_DREAM_SKIN_STATE__?.opening?.reviewCopy");
  operate=openingExchange(session,engine,scope,run);
  watcher=preferenceWatch(engine,scope,deliverThroughPipe);
  handler=watcher.attach(session,operate);
}
async function openTools(){
  await field('trigger').click();
  if(edition==='voice')await field('tab-tools').click();
}
async function check(){
  await openTools();
  await click(field('preferences-check'));
}
async function paired(){
  const req=await v2(engine,scope,'pending');
  const review=action!=='send';
  if(review)assert.notEqual(req,'none');else assert.equal(req,'none');
  await open(true);
  if(review){
    const request=JSON.parse(req);
    await modal.waitFor();
    await modal.screenshot({path:path.join(scratch,'receive.png')});
    if(action==='later'){
      await modal.getByText('稍后',{exact:true}).click();
      await modal.waitFor({state:'detached'});
      assert.equal(await v2(engine,scope,'pending'),req);
      assert.deepEqual(await startup(),old);
      return {status:'deferred',id:request.id};
    }
    await click(action==='decline'?modal.getByText('不应用',{exact:true}):modal.locator('.primary'));
    await modal.waitFor({state:'detached'});
    await waitAck(request,action==='accept'?'applied':'declined');
    if(action==='decline'){
      assert.deepEqual(await startup(),old);
      return {status:'declined',id:request.id};
    }
    // Read from the reopened renderer through its own settings dialog.
    await open();
  }
  const recipient=path.join(local,'LeafCore','handoff-v2','agy',destinationScope,destinationEdition);
  const files=()=>fs.existsSync(recipient)?fs.readdirSync(recipient).filter(file=>/^[0-9a-f]{32}\.json$/.test(file)):[];
  const prior=new Set(files());
  await openTools();
  await click(field('preferences-send'));
  await modal.waitFor();
  await modal.getByLabel('目标',{exact:true}).selectOption(destinationScope);
  await modal.getByLabel('版型',{exact:true}).selectOption(destinationEdition);
  await modal.screenshot({path:path.join(scratch,'send.png')});
  await click(modal.locator('.primary'));await modal.waitFor({state:'detached'});
  const list=files().filter(f=>!prior.has(f));
  assert.equal(list.length,1);
  const out=fs.readFileSync(path.join(recipient,list[0]),'utf8');
  assert(!out.includes('FAKE_PRIVATE'));
  const sent=JSON.parse(out);
  assert.deepEqual(sent.target,{host:'agy',scope:destinationScope,edition:destinationEdition});
  assert.deepEqual(logs,[]);
  return {status:review?'applied':'sent',id:review?JSON.parse(req).id:null,sent};
}
try{
  if(peer)console.log(JSON.stringify(await paired()));
  else await regression();
}catch(error){
  console.error('page errors',logs);
  console.error(await page.locator('dialog:visible,.toast:visible').allInnerTexts().catch(()=>[]));
  await page.screenshot({path:path.join(scratch,scope+'-error.png')}).catch(()=>{});
  throw error;
}finally{watcher?.close();await browser.close()}

async function regression(){
  await open(true);
  const a=sample('full');
  post(a);
  assert.equal(await operate('auto'),'review');
  await dialog.waitFor();
  await dialog.screenshot({path:path.join(scratch,scope+'-consent.png')});
  assert.equal(await startup().then(v=>v.mode),'short');
  await dialog.getByText('稍后',{exact:true}).click();
  assert.equal(receipt(a),null);
  assert.deepEqual(await startup(),old);
  await check();await dialog.waitFor();
  await click(dialog.getByText('应用',{exact:true}));
  await dialog.waitFor({state:'detached'});
  assert.equal(receipt(a),'applied');
  const saved={...old,mode:'full',copyReceipts:[a.id]};
  assert.deepEqual(await startup(),saved);
  await open();assert.deepEqual(await startup(),saved);
  console.log('PASS later, settings recheck, trusted apply, reopen, mute and volume 17 retained');
  const b=sample('short');post(b);
  assert.equal(await operate('auto'),'review');
  await click(dialog.getByText('不应用',{exact:true}));
  assert.equal(receipt(b),'declined');assert.deepEqual(await startup(),saved);
  const third=sample('short');post(third);
  assert.equal(await operate('auto'),'review');
  await page.evaluate(([k,val])=>localStorage.setItem(k,JSON.stringify({...val,mode:'off'})),[key,saved]);
  await click(dialog.getByText('应用',{exact:true}));
  assert.equal(receipt(third),null);assert.equal((await startup()).mode,'off');
  await dialog.getByText('关闭',{exact:true}).click();
  assert.equal(await operate('auto'),'review');
  await click(dialog.getByText('应用',{exact:true}));
  assert.equal(receipt(third),'applied');
  const final={...saved,mode:'short',copyReceipts:[a.id,third.id]};
  assert.deepEqual(await startup(),final);
  // Simulate a disk snapshot between settings save and the mailbox receipt.
  fs.unlinkSync(path.join(pendingPath,a.id+'.receipt.json'));
  post(a);assert.equal(await operate('auto'),'none');assert.equal(receipt(a),'already');
  assert.deepEqual(await startup(),final);
  console.log('PASS decline, changed preview refuses, A/B/A lost receipt never overwrites a newer choice');
  await field('trigger').click();
  if(edition==='voice')await field('tab-opening').click();
  const slider=field('volume');
  if(edition==='voice'){
    // A muted film hides its volume slider. Select the real switch before
    // keyboard editing, then put it back to check the persisted level.
    assert(await slider.isHidden());
    assert(!(await field('sound').isChecked()));
    await field('sound').check();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).sound,key);
    assert.deepEqual(await startup(),{...final,sound:true});
  }
  assert(await slider.isVisible());
  await slider.press('ArrowRight');
  await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).volume===18,key);
  if(edition==='voice'){
    assert.deepEqual(await startup(),{...final,sound:true,volume:18});
    await field('sound').uncheck();
    await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k)).sound,key);
    assert(await slider.isHidden());
  }
  assert.deepEqual(await startup(),{...final,volume:18});
  await open();assert.deepEqual(await startup(),{...final,volume:18});
  console.log('PASS manual volume after copy preserves receipt, mute and future fields');
  await openTools();
  await click(field('preferences-send'));
  await modal.waitFor();
  const count=edition==='voice'?29:14;
  assert((await modal.locator('.bar').innerText()).includes(count+' / '+count));
  await modal.screenshot({path:path.join(scratch,scope+'-send.png')});
  await modal.getByLabel('目标',{exact:true}).selectOption('group');
  const other=edition==='voice'?'effects':'voice';
  await modal.getByLabel('版型',{exact:true}).selectOption(other);
  assert((await modal.locator('.bar').innerText()).includes('14 / 14'));
  await modal.getByRole('checkbox',{name:'全选',exact:true}).click();
  await modal.getByRole('checkbox',{name:'开屏样式',exact:true}).click();
  lostReply=true;
  await click(modal.getByRole('button',{name:'发送偏好',exact:true}));
  await modal.waitFor({state:'detached'});
  assert.equal(lookups,1);
  lostReply=null;
  console.log('PASS lost delivery reply reconciled once with the original request');
  const recipient=path.join(local,'LeafCore','handoff-v2','agy','group',other);
  const files=fs.readdirSync(recipient).filter(f=>f.endsWith('.json'));
  assert.equal(files.length,1);
  const outgoing=fs.readFileSync(path.join(recipient,files[0]),'utf8');
  assert.deepEqual(JSON.parse(outgoing),{schema:2,id:files[0].slice(0,-5),kind:'copy',
    target:{host:'agy',scope:'group',edition:other},changes:{mode:'short'}});
  assert.equal(await v2(engine,scope,'status '+outgoing),'deferred');
  console.log('PASS full selection, cross-edition intersection, explicit send of just mode');
  const typing=page.locator('#test-composer');
  await page.evaluate(()=>{
    const input=document.createElement('textarea');
    input.id='test-composer';input.placeholder='测试草稿';
    document.body.append(input);input.focus();
  });
  await page.keyboard.type('offline draft');
  await typing.dispatchEvent('compositionstart');
  const incoming=deliver({mode:'full',landing:'new',live:true,appearance:'dark',rest:true,minutes:90});
  await page.waitForTimeout(1150);
  assert.equal(await modal.count(),0,'an incoming dialog interrupted text composition');
  assert.equal(await typing.evaluate(el=>el===document.activeElement),true);
  await typing.dispatchEvent('compositionend');
  await page.waitForTimeout(500);
  assert.equal(await modal.count(),0);
  assert.equal(await typing.inputValue(),'offline draft');
  await typing.blur();
  await modal.waitFor();
  assert.equal(await typing.inputValue(),'offline draft');
  console.log('PASS automatic preview yielded to typing and composition, then resumed with draft intact');
  assert.equal((await startup()).mode,'short');
  await modal.screenshot({path:path.join(scratch,scope+'-review.png')});
  await modal.getByText('稍后',{exact:true}).click();
  await page.waitForTimeout(800);
  assert(!fs.existsSync(ack(incoming)));assert.equal(await modal.count(),0);
  await open();
  await modal.waitFor();
  await click(modal.locator('.primary'));
  await modal.waitFor({state:'detached'});
  await waitAck(incoming,'applied');
  const actual={...final,volume:18,mode:'full',landing:'new',live:true};
  assert.deepEqual(await startup(),actual);
  const rest=await read("JSON.parse(localStorage.getItem("+JSON.stringify(
    edition==='voice'?'leafvein.whispers.v1':'leafvein.whispers.captions.v1')+"))");
  assert.equal(rest.enabled,true);assert.equal(rest.minutes,90);
  if(edition==='voice')assert.equal(rest.volume,0);
  assert.equal(await read("JSON.parse(localStorage.getItem('leafvein.appearance.v1')).mode"),'dark');
  const declined=deliver({frame:'cover'});
  await modal.waitFor();await click(modal.getByText('不应用',{exact:true}));
  await waitAck(declined,'declined');
  assert.deepEqual(await startup(),actual);
  console.log('PASS automatic alert, later, reopen, confirm, preserve mute, background delivery and decline');
  watcher.close();
  fs.unlinkSync(ack(incoming));deliver(null,incoming);
  await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify({...v,mode:'trace'})),[key,actual]);
  await open();
  await waitAck(incoming,'already');
  assert.equal((await startup()).mode,'trace');
  assert.equal(await modal.count(),0);
  const stale=deliver({volume:35});
  await modal.waitFor();
  await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify({...v,mode:'trace',volume:39})),[key,actual]);
  await click(modal.locator('.primary'));
  await modal.getByRole('button',{name:'关闭',exact:true}).click();
  assert.equal((await startup()).volume,39);assert(!fs.existsSync(ack(stale)));
  assert.deepEqual(logs,[]);
  console.log('PASS already applied after interrupted reply, changed selection deferred, no external requests');
  await check();await modal.waitFor();await click(modal.getByText('不应用',{exact:true}));
  await waitAck(stale,'declined');
  const snapshot=()=>read('Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith("leafvein.")))');
  const start=await snapshot();
  // Refuse the second changed key. The room must stay usable, with the
  // original startup and meter values and no false acknowledgment.
  const fail=deliver({mode:'off',speed:true,appearance:'light'});
  await modal.waitFor();
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    window.restoreStorage=()=>{Storage.prototype.setItem=write};
    Storage.prototype.setItem=function(k,v){
      if(k==='leafvein.meters.v1')throw new DOMException('test','QuotaExceededError');
      return write.call(this,k,v);
    };
  });
  await click(modal.locator('.primary'));
  await modal.getByRole('button',{name:'关闭',exact:true}).click();
  await page.evaluate(()=>window.restoreStorage());
  assert(!fs.existsSync(ack(fail)));assert.deepEqual(await snapshot(),start);
  await check();await modal.waitFor();
  await click(modal.getByText('不应用',{exact:true}));await waitAck(fail,'declined');
  console.log('PASS mid-write storage failure restores earlier values without a success receipt');
  const layer={x:25,y:-12,size:79,opacity:55,show:true};
  const layout={v:1,protect:true,pair:false,portrait:layer,logo:{...layer,x:12},meter:{...layer,show:false}};
  const all={mode:'short',sound:false,volume:56,frame:'cover',live:false,switchMotion:false,landing:'resume',
    appearance:'light',rest:false,timer:true,minutes:45,quota:false,speed:true,layout};
  if(edition==='voice')Object.assign(all,{voice:'en',restVolume:0,task:true,taskThreshold:60,taskBackgroundOnly:true,
    taskSound:false,taskVolume:14,quiet:true,quietStart:1260,quietEnd:450,font:'noto',monoFont:'sarasa',scale:105,
    message:15,code:60});
  await page.evaluate(()=>{
    localStorage.setItem('leafvein.appearance.v1',JSON.stringify({mode:'dark',place:[61.1,33.7],reserved:'FAKE_PRIVATE'}));
    localStorage.setItem('leafvein.meters.v1',JSON.stringify({quota:true,speed:false,reserved:'FAKE_PRIVATE'}));
  });
  const full=deliver(all);
  await modal.waitFor();await click(modal.locator('.primary'));
  await waitAck(full,'applied');
  await modal.waitFor({state:'detached'});
  const after=await snapshot();
  assert.deepEqual(JSON.parse(after['leafvein.appearance.v1']),{mode:'light',place:[61.1,33.7],reserved:'FAKE_PRIVATE'});
  assert.deepEqual(JSON.parse(after['leafvein.meters.v1']),{quota:false,speed:true,reserved:'FAKE_PRIVATE'});
  assert.equal((await startup()).future,'FAKE_PRIVATE');
  await open();
  await openTools();
  await click(field('preferences-send'));
  await modal.waitFor();await click(modal.locator('.primary'));
  await modal.waitFor({state:'detached'});
  const daily=path.join(local,'LeafCore','handoff-v2','agy','daily',edition);
  const sent=fs.readdirSync(daily).filter(name=>name.endsWith('.json'));
  assert.equal(sent.length,1);
  const data=fs.readFileSync(path.join(daily,sent[0]),'utf8');
  assert(!data.includes('FAKE_PRIVATE')&&!data.includes('61.1'));
  assert.deepEqual(JSON.parse(data).changes,all);
  // Reload the same window during a preview. The old click must not be
  // reusable, and the new document must get a fresh review without reconnect.
  const again=deliver({volume:28});
  await modal.waitFor();
  await page.reload();
  await read(payload);
  await modal.waitFor();
  assert(!fs.existsSync(ack(again)));
  await click(modal.getByText('不应用',{exact:true}));
  await waitAck(again,'declined');
  const prefix='leafvein.preferences.receipts.v2.'+edition;
  const beforeCrash=await startup();
  assert.equal(beforeCrash.sound,false);
  const partial=JSON.stringify({...beforeCrash,volume:74,sound:true});
  await page.evaluate(async ([prefix,key,partial])=>{
    const journal={id:'8'.repeat(32),at:Date.now(),rows:[[key,localStorage.getItem(key),partial]]};
    await new Promise(ready=>navigator.locks.request('leafvein.preferences.v2',
      ()=>new Promise(resolve=>{window.unlock=resolve;ready()})));
    localStorage.setItem(prefix+'.writing',JSON.stringify(journal));
    localStorage.setItem(key,partial);
  },[prefix,key,partial]);
  const recover="window.__CODEX_DREAM_SKIN_STATE__.opening.recoverPreferences()";
  assert.equal(await read(recover),false);
  assert.equal((await startup()).volume,74);
  const interrupted="window.__CODEX_DREAM_SKIN_STATE__.opening.startup().interrupted()";
  assert.equal(await read(interrupted),true);
  await read('window.unlock()');
  assert.equal(await read(recover),true);
  assert.deepEqual(await startup(),beforeCrash);
  assert.equal(await read(interrupted),false);
  console.log('PASS reload during review, concurrent save held and interrupted storage recovered');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await field('trigger').click();
  const otherPage=await context.newPage();
  await otherPage.goto(url);
  await otherPage.evaluate(([key,prefix])=>{
    const old=localStorage.getItem(key);
    const partial=JSON.stringify({...JSON.parse(old),sound:true,volume:88});
    localStorage.setItem(prefix+'.writing',JSON.stringify({id:'e'.repeat(32),at:Date.now(),rows:[[key,old,partial]]}));
    localStorage.setItem(key,partial);
  },[key,prefix]);
  await otherPage.close();
  await page.bringToFront();
  await field('switch-motion').click();
  await page.waitForFunction(([k,v])=>JSON.parse(localStorage.getItem(k)).switchMotion===v,[key,!(beforeCrash.switchMotion??true)]);
  await read(recover);
  const manual=await startup();
  assert.equal(manual.sound,beforeCrash.sound);
  assert.equal(manual.volume,beforeCrash.volume);
  assert.equal(manual.switchMotion,!(beforeCrash.switchMotion??true));
  console.log('PASS editing one switch in an open window recovered an interrupted transfer from another');
  // The old window must not speculate that a slow writer has crashed, even
  // if its clock says the writer has been waiting for more than 8 seconds.
  const holder=await context.newPage();
  await holder.goto(url);
  const staged=await holder.evaluate(async ([key,prefix])=>{
    await new Promise(ready=>navigator.locks.request('leafvein.preferences.v2',
      ()=>new Promise(resolve=>{window.releaseLock=resolve;ready()})));
    const old=localStorage.getItem(key),next=JSON.stringify({...JSON.parse(old),sound:true,volume:81});
    const record=JSON.stringify({id:'d'.repeat(32),at:Date.now()-12000,rows:[[key,old,next]]});
    localStorage.setItem(prefix+'.writing',record);
    localStorage.setItem(key,next);
    return [next,record];
  },[key,prefix]);
  await page.bringToFront();
  if(edition==='voice')await field('tab-opening').click();
  await field('mode-off').click();
  await page.reload();
  assert.deepEqual(await holder.evaluate(([key,prefix])=>[
    localStorage.getItem(key),localStorage.getItem(prefix+'.writing')],[key,prefix]),staged);
  await holder.evaluate(()=>window.releaseLock());
  await holder.close();
  await read(payload);
  await page.waitForFunction(()=>!!window.__CODEX_DREAM_SKIN_STATE__?.opening);
  assert.equal(await read(recover),true);
  assert.deepEqual(await startup(),manual);
  console.log('PASS immediate reload leaves a live writer untouched and recovers only after its lock is released');
  assert.deepEqual(logs,[]);
  console.log('PASS full '+count+'-field receive, reopen, send and read back, no authorization, coordinates or unknown fields');
}
