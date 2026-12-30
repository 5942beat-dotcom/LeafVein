import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const key='leafvein.startup.v1';
const id='c'.repeat(32);
function open(db,voice){
  const dir=voice?'editions/Trilingual/studio/':'studio/';
  // Apply the two edition slots filled by tools/cinema.mjs.
  let settings=source(dir+'settings.js');
  if(voice)settings=settings.replace("const defaults={mode:'trace',","const defaults={mode:'short',")
    .replace('null /* VOICE_LANGUAGES */','{ja:"日配",zh:"中配",en:"英配"}');
  const played=[];
  const surface={addEventListener(){}};
  return runInNewContext([source('studio/layout-model.js'),source('studio/layout-ui.js'),
    voice?source(dir+'typography.js')+'\n'+source(dir+'completion-alert.js'):'',
    settings,source(dir+'movie.js'),
    'const startup=leafStartupOptions();',
    'const profile=leafPreferenceStore({startup,base:leafLayoutModel().defaults(),layoutKey:"layout",',
    'reminders:()=>({enabled:false,timer:true,minutes:30,volume:17})});',
    'leafLayoutUI=()=>({trigger:{},el:()=>({setAttribute(){}}),icon(){}});',
    'leafMovie=()=>({play:(mode,prefs)=>played.push({mode,sound:prefs.sound,voice:prefs.voice})});',
    '({startup,profile,played,save:leafSaveOpening,arrive:()=>leafArrival("",["short","full"])})'
  ].join('\n'),{
    localStorage:{getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)},
    window:surface,matchMedia:()=>surface,document:{...surface,documentElement:{append(){}},
      querySelector:()=>null,createElement:()=>({toggleAttribute(){}})},leafOpeningIsDark:()=>false,
    played,AbortController,setTimeout:()=>1,clearTimeout(){}
  });
}

test('copying font presets preserves the local opt-in and never exports it',()=>{
  const text='leafvein.typography.v1';
  for(const fontEnabled of [undefined,false,true]){
    const db=new Map([[text,JSON.stringify({fontEnabled,font:'yahei',scale:105})]]);
    const {profile}=open(db,true);
    const request={id,changes:{font:'noto',monoFont:'sarasa',scale:115}};
    assert.equal(profile.save(request,profile.preview(request),true),'applied');
    assert.equal(JSON.parse(db.get(text)).fontEnabled,fontEnabled);
    const values=open(db,true).profile.values();
    assert.equal('fontEnabled' in values,false);
    for(const [key,value] of Object.entries(request.changes))assert.equal(values[key],value);
  }
});

for(const voice of [false,true]){
  const edition=voice?'voice':'effects';
  const fallback=voice?'short':'trace';
  const other=voice?'trace':'short';
  test(edition+' copying one opening option never selects a cut for the other edition',()=>{
    for(const changes of [{volume:28},{frame:'cover'},{live:false},{sound:false},{sound:true}]){
      const db=new Map([[key,'{"landing":"new","unknown":7}']]);
      const {profile}=open(db,voice);
      const request={id,changes};
      assert.equal(profile.save(request,profile.preview(request),true),'applied');
      const entry=JSON.parse(db.get(key));
      assert.equal(entry.mode,undefined);
      assert.equal(entry.unknown,7);
      const current=open(db,voice).startup.read();
      const next=open(db,!voice).startup.read();
      assert.equal(current.mode,fallback);
      assert.equal(next.mode,other);
      assert.equal(next.landing,'new');
      assert.equal(next.sound,changes.sound===true);
      for(const [k,v] of Object.entries(changes))assert.equal(current[k],v);
    }
  });
  test(edition+' a single settings edit preserves both the cut default and mute',()=>{
    const db=new Map([[key,'{"landing":"new","sound":true}']]);
    const {save,startup}=open(db,voice);
    assert.equal(startup.read().sound,false);
    assert.equal(save(key,startup.read,{volume:33},'volume'),true);
    const next=open(db,!voice).startup.read();
    assert.equal(next.mode,other);
    assert.equal(next.volume,33);
    assert.equal(next.sound,false);
    assert.equal(save(key,startup.read,{mode:'full'},'mode'),true);
    assert.equal(open(db,!voice).startup.read().mode,'full');
    assert.equal(JSON.parse(db.get(key)).sound,false);
  });
  test(edition+' the cold player must not play an interrupted copy before recovery',()=>{
    const ledger='leafvein.preferences.receipts.v2.'+edition;
    const old=JSON.stringify({mode:'full',sound:false,volume:17});
    const partial=JSON.stringify({mode:'full',sound:true,volume:81,landing:'new'});
    const log=JSON.stringify({id,at:Date.now(),rows:[[key,old,partial]]});
    const db=new Map([[key,partial],[ledger+'.writing',log]]);
    for(const active of [voice,!voice]){
      const before=open(db,active);
      assert.equal(before.arrive(),false);
      assert.equal(before.played.length,0);
      assert.equal(db.get(key),partial);
      assert.equal(db.get(ledger+'.writing'),log);
    }
    open(db,voice).profile.recover(true);
    assert.equal(db.get(key),old);
    const after=open(db,voice);
    assert.equal(after.arrive(),true);
    assert.equal(after.played[0].sound,false);
    db.set(ledger+'.writing',log);
    db.set(ledger,JSON.stringify([id]));
    db.set(key,partial);
    const committed=open(db,voice);
    assert.equal(committed.arrive(),true);
    assert.equal(committed.played[0].sound,true);
    committed.profile.recover(true);
    assert.equal(db.get(key),partial);
    assert.equal(db.has(ledger+'.writing'),false);
  });
  test(edition+' reopening with another edition or wallpaper releases a stranded journal',()=>{
    const ledger='leafvein.preferences.receipts.v2.'+edition;
    const old='{"mode":"full","volume":17,"sound":false}';
    const partial='{"mode":"full","volume":17,"sound":true}';
    const priorLayout='leafvein.layout.v1.'+'e'.repeat(20);
    const rows=[[priorLayout,null,'{"v":1}'],[key,old,partial]];
    const pending=JSON.stringify({id,at:Date.now(),rows});
    const db=new Map([[key,partial],[ledger+'.writing',pending],[priorLayout,'{"v":1}'],['layout','later']]);
    const reopened=open(db,!voice);
    assert.equal(reopened.profile.recover(false),false);
    assert.equal(db.get(key),partial);
    reopened.profile.recover(true);
    assert.equal(db.get(key),old);
    assert.equal(db.has(priorLayout),false);
    assert.equal(db.get('layout'),'later');
    assert.equal(db.has(ledger+'.writing'),false);
    assert.equal(open(db,!voice).arrive(),true);
    const invalid=JSON.stringify({id,rows:[[key,partial,old],['private',null,'unchanged']]});
    db.set('private','unchanged');
    db.set(ledger+'.writing',invalid);
    assert.throws(()=>reopened.profile.recover(true));
    assert.equal(db.get(key),old);
    assert.equal(db.get('private'),'unchanged');
  });
}

const daily='leafvein.voice.v1',scenes='leafvein.voice.scenes.v1';
const voiceLedger='leafvein.preferences.receipts.v2.voice';
const voiceRequest={id,changes:{voice:'en'}};

test('a daily voice copy keeps the legacy opening language and mute across restart',()=>{
  for(const prior of ['zh',null]){
    const db=new Map(prior?[[daily,prior]]:[]),before=new Map(db);
    const {profile}=open(db,true);
    const view=profile.preview(voiceRequest);
    assert.deepEqual({...view.before},{voice:prior??'ja'});
    assert.deepEqual({...view.after},voiceRequest.changes);
    assert.equal(profile.save(voiceRequest,view,false),'declined');
    assert.deepEqual(db,before);
    assert.equal(profile.save(voiceRequest,view,true),'applied');
    assert.equal(db.get(daily),'en');
    assert.deepEqual(JSON.parse(db.get(scenes)),{opening:prior??'ja'});
    assert.equal(db.has(key),false);
    const reopened=open(db,true);
    assert.equal(reopened.profile.values().voice,'en');
    assert.equal(reopened.arrive(),true);
    assert.equal(reopened.played[0].voice,prior??'ja');
    assert.equal(reopened.played[0].sound,false);
    db.set(daily,'zh');
    const saved=new Map(db);
    assert.equal(reopened.profile.preview(voiceRequest).status,'already');
    assert.equal(reopened.profile.save(voiceRequest,view,true),'already');
    assert.deepEqual(db,saved);
  }
});

test('daily voice copies preserve explicit scenes and unknown local fields',()=>{
  const choices={portrait:'ja',rest:'zh',complete:'en',approval:'zh',future:{value:7}};
  for(const opening of [undefined,true,'ja']){
    const raw=JSON.stringify({...choices,opening},null,2);
    const db=new Map([[daily,'zh'],[scenes,raw]]);
    const {profile}=open(db,true);
    const view=profile.preview(voiceRequest);
    assert.deepEqual({...view.before},{voice:'zh'});
    assert.deepEqual({...view.after},{voice:'en'});
    assert.equal(profile.save(voiceRequest,view,true),'applied');
    assert.equal(db.get(daily),'en');
    assert.deepEqual(JSON.parse(db.get(scenes)),{...choices,opening:opening==='ja'?'ja':'zh'});
    if(opening==='ja')assert.equal(db.get(scenes),raw);
    assert.equal(Object.hasOwn(profile.values(),'scenes'),false);
  }
});

test('a daily or scene edit during review defers the copy without a receipt',()=>{
  for(const [field,value] of [[daily,'ja'],[scenes,'{"opening":"ja","rest":"en"}']]){
    const db=new Map([[daily,'zh']]);
    const {profile}=open(db,true);
    const view=profile.preview(voiceRequest);
    db.set(field,value);
    const edited=new Map(db);
    assert.equal(profile.save(voiceRequest,view,true),'deferred');
    assert.deepEqual(db,edited);
    assert.equal(profile.save(voiceRequest,profile.preview(voiceRequest),true),'applied');
    assert.equal(JSON.parse(db.get(scenes)).opening,'ja');
  }
});

test('a failed daily write restores the exact scene record and leaves no receipt',()=>{
  const raw='{"rest":"ja", "future":7}';
  const db=new Map([[daily,'zh'],[scenes,raw]]),before=new Map(db);
  let pinned;
  db.set=(k,v)=>{
    if(k===daily){pinned=db.get(scenes);throw Error('storage unavailable')}
    return Map.prototype.set.call(db,k,v);
  };
  const {profile}=open(db,true);
  assert.equal(profile.save(voiceRequest,profile.preview(voiceRequest),true),'failed');
  assert.deepEqual(JSON.parse(pinned),{rest:'ja',future:7,opening:'zh'});
  assert.deepEqual(new Map(db),before);
});

test('an interrupted voice copy recovers both rows across editions and respects the receipt',()=>{
  const db=new Map([[daily,'zh']]);
  db.delete=()=>false; // Leave the completed journal behind to simulate a restart.
  const {profile}=open(db,true);
  assert.equal(profile.save(voiceRequest,profile.preview(voiceRequest),true),'applied');
  const writing=voiceLedger+'.writing';
  assert.deepEqual(JSON.parse(db.get(writing)).rows.map(row=>row[0]),[scenes,daily]);
  const pending=new Map(db);
  pending.delete(voiceLedger);
  const edited=new Map(pending);
  edited.set(scenes,'{"opening":"ja"}');
  open(pending,false).profile.recover(true);
  assert.deepEqual(pending,new Map([[daily,'zh']]));
  open(edited,true).profile.recover(true);
  assert.equal(edited.get(daily),'zh');
  assert.equal(edited.get(scenes),'{"opening":"ja"}');
  assert.equal(edited.has(writing),false);
  const committed=new Map(db);
  open(committed,false).profile.recover(true);
  assert.equal(committed.has(writing),false);
  assert.equal(committed.get(daily),'en');
  assert.deepEqual(JSON.parse(committed.get(scenes)),{opening:'zh'});
  assert.equal(open(committed,true).profile.preview(voiceRequest).status,'already');
});

test('unreadable scenes stay intact and do not block unrelated preferences',()=>{
  for(const raw of ['{','[]','null']){
    const db=new Map([[daily,'zh'],[scenes,raw]]),before=new Map(db);
    const {profile}=open(db,true);
    assert.equal(profile.save(voiceRequest,profile.preview(voiceRequest),true),'failed');
    assert.deepEqual(db,before);
    const request={id,changes:{volume:28}};
    assert.equal(profile.save(request,profile.preview(request),true),'applied');
    assert.equal(db.get(scenes),raw);
    assert.equal(db.get(daily),'zh');
  }
});

test('effects profiles neither expose voice choices nor allow scene rows in their journal',()=>{
  const raw='{"opening":"ja"}';
  const db=new Map([[daily,'zh'],[scenes,raw]]),before=new Map(db);
  const {profile}=open(db,false);
  assert.equal(Object.hasOwn(profile.values(),'voice'),false);
  assert.equal(profile.save(voiceRequest,profile.preview(voiceRequest),true),'failed');
  assert.deepEqual(db,before);
  const writing='leafvein.preferences.receipts.v2.effects.writing';
  db.set(writing,JSON.stringify({id,rows:[[scenes,null,raw]]}));
  assert.throws(()=>profile.recover(true));
  assert.equal(db.get(scenes),raw);
  assert.equal(db.get(daily),'zh');
});
