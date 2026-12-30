// Adapter for the active Codex profile. Only the normalized values leave this
// closure. Keys, local paths, coordinates, authorization and backups stay here.
function leafPreferenceStore({startup,layoutKey,base,reminders}){
  const voice=!!startup.languages;
  function fields(tri){
    const keys={
      opening:startup.key,metrics:'leafvein.meters.v1',look:'leafvein.appearance.v1',
      layout:layoutKey,rest:tri?'leafvein.whispers.v1':'leafvein.whispers.captions.v1'
    };
    if(tri)Object.assign(keys,{voice:startup.voiceKey,scenes:'leafvein.voice.scenes.v1',
      task:'leafvein.completion-alert.jp.v1',
      quiet:'leafvein.quiet-hours.v1',text:'leafvein.typography.v1'});
    return keys;
  }
  const keys=fields(voice);
  const ledgerFor=tri=>'leafvein.preferences.receipts.v2.'+(tri?'voice':'effects');
  const ledger=ledgerFor(voice);
  const journal=ledger+'.writing';
  const layout=leafLayoutModel();
  const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
  const has=(obj,k)=>Object.hasOwn(obj,k);
  const language=id=>voice&&typeof id==='string'&&has(startup.languages,id);
  const record=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj);
  function get(key){
    const raw=localStorage.getItem(key);
    if(raw!==null&&raw.length>65536)throw Error();
    return raw;
  }
  function decode(raw){
    if(raw===null)return {};
    const value=JSON.parse(raw);
    if(!record(value))throw Error();
    return value;
  }
  function receipt(name=ledger){
    const raw=get(name);
    const ids=raw===null?[]:JSON.parse(raw);
    if(!Array.isArray(ids)||ids.length>128||!ids.every(valid))throw Error();
    return {ids,raw};
  }
  function notify(list){
    for(const key of list)try{window.dispatchEvent(new StorageEvent('storage',{key}))}catch{}
  }

  // A pending journal belongs to one already confirmed local operation. Undo
  // only our exact writes if the durable receipt was never reached. A later
  // manual edit, or a new wallpaper, must never be replaced by a snapshot.
  function recoverOne(locked,tri){
    const name=ledgerFor(tri),writing=name+'.writing';
    const raw=get(writing);
    if(raw===null)return;
    const scope=fields(tri);
    const j=JSON.parse(raw);
    if(!record(j)||!valid(j.id)||!Array.isArray(j.rows)||j.rows.length>Object.keys(scope).length)throw Error();
    // Some older hosts do not expose Web Locks. Allow the bounded native
    // save to finish before treating a fresh journal as abandoned.
    if(!locked&&Number.isSafeInteger(j.at)&&Math.abs(Date.now()-j.at)<8000)return false;
    const allowed=new Set(Object.values(scope));
    for(const row of j.rows){
      if(!Array.isArray(row)||row.length!==3||typeof row[0]!=='string'||
         !(row[1]===null||typeof row[1]==='string')||typeof row[2]!=='string')throw Error();
      // An earlier wallpaper has a different storage key. It can account
      // for the single layout row, never a second layout or any other key.
      const field=/^leafvein\.layout\.v1\.[0-9a-f]{20}$/.test(row[0])?scope.layout:row[0];
      if(!allowed.delete(field))throw Error();
    }
    const changed=[];
    if(!receipt(name).ids.includes(j.id)){
      for(const [key,old,value] of j.rows.reverse()){
        if(get(key)!==value)continue;
        if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old);
        if(get(key)!==old)throw Error();
        changed.push(key);
      }
    }
    if(get(writing)===raw)localStorage.removeItem(writing);
    notify(changed);
  }
  // Both Codex editions share this browser partition. A restart can use
  // the other edition even though its own receipt list is still empty.
  function recover(locked){
    if(recoverOne(locked,voice)===false)return false;
    return recoverOne(locked,!voice);
  }

  function read(){
    const values={},raw={},data={};
    for(const [id,key] of Object.entries(keys)){
      // Local scene choices are needed only when changing the daily voice.
      if(id==='scenes')continue;
      raw[id]=get(key);
      if(id!=='voice')data[id]=decode(raw[id]);
    }
    const start=startup.read();
    if(has(data.opening,'mode')&&['mode','volume','sound'].some(k=>data.opening[k]!==start[k]))throw Error();
    for(const k of ['mode','sound','volume','frame','live','switchMotion','landing'])values[k]=start[k];
    const look=data.look.mode;
    values.appearance=['solar','dark','follow','light'].includes(look)?look:'light';
    values.quota=data.metrics.quota!==false;
    values.speed=data.metrics.speed===true;
    values.layout=raw.layout===null?layout.read(base):layout.parse(raw.layout);
    if(!values.layout)throw Error();
    const rest=reminders();
    values.rest=rest.enabled;values.timer=rest.timer;values.minutes=rest.minutes;
    if(voice){
      values.voice=startup.readVoice();
      values.restVolume=rest.volume;
      if(raw.task===null)data.task=decode(get('leafvein.completion-alert.v1'));
      const task=leafCompletionPreferences(data.task);
      Object.assign(values,{task:task.enabled,taskThreshold:task.threshold,
        taskBackgroundOnly:task.backgroundOnly,taskSound:task.sound,taskVolume:task.volume});
      const minute=(v,d)=>Number.isInteger(v)&&v>=0&&v<1440?v:d;
      values.quiet=data.quiet.enabled===true;
      values.quietStart=minute(data.quiet.startMinute,1320);
      values.quietEnd=minute(data.quiet.endMinute,480);
      const text=leafTypographyModel().normalize(data.text);
      for(const k of ['font','monoFont','scale','code','message'])values[k]=text[k];
    }
    return {values,raw,data,history:receipt()};
  }

  // A dormant opt-in cannot turn on audio by copying just an interval or
  // changing from a silent animation to a movie. Show any guard in the diff.
  function effective(before,changes){
    const patch={...changes};
    const movie=mode=>mode==='full'||mode==='short';
    if(movie(changes.mode)&&!movie(before.mode)&&before.sound&&!has(changes,'sound'))patch.sound=false;
    if(voice&&changes.rest&&!before.rest&&before.restVolume&&!has(changes,'restVolume'))patch.restVolume=0;
    if(voice&&changes.task&&!before.task&&before.taskSound&&!has(changes,'taskSound'))patch.taskSound=false;
    return patch;
  }

  const group={
    opening:{mode:'mode',sound:'sound',volume:'volume',frame:'frame',live:'live',switchMotion:'switchMotion',landing:'landing'},
    look:{appearance:'mode'},metrics:{quota:'quota',speed:'speed'},
    rest:{rest:'enabled',timer:'timer',minutes:'minutes',restVolume:'volume'},
    task:{task:'enabled',taskThreshold:'threshold',taskBackgroundOnly:'backgroundOnly',taskSound:'sound',taskVolume:'volume'},
    quiet:{quiet:'enabled',quietStart:'startMinute',quietEnd:'endMinute'},
    text:{font:'font',monoFont:'monoFont',scale:'scale',message:'message',code:'code'}
  };
  function rowsFor(state,patch){
    const {raw,data,values}=state,rows=[];
    function add(id,value){
      if(!has(keys,id)||typeof value!=='string')throw Error();
      if(value!==raw[id])rows.push([keys[id],raw[id],value]);
    }
    for(const [id,mapping] of Object.entries(group)){
      const fields=Object.keys(mapping).filter(k=>has(patch,k));
      if(!fields.length)continue;
      const edit=Object.fromEntries(fields.map(k=>[mapping[k],patch[k]]));
      const next=id==='opening'?startup.merge(data[id],values,edit):{...data[id],...edit};
      if(id==='rest'&&typeof next.timer!=='boolean')next.timer=values.timer;
      add(id,JSON.stringify(next));
    }
    if(has(patch,'voice')){
      // Pin the old fallback before changing the daily voice, as in the panel.
      // Keep the original scene object so future fields survive the edit.
      if(data.scenes&&!language(data.scenes.opening))
        add('scenes',JSON.stringify({...data.scenes,opening:values.voice}));
      add('voice',patch.voice);
    }
    if(has(patch,'layout')){
      const normalized=layout.read(patch.layout);
      if(!normalized)throw Error();
      add('layout',JSON.stringify({...data.layout,...normalized}));
    }
    return rows;
  }
  // Keep the local snapshot out of the review dialog and exchange payload.
  const scenesAtPreview=new WeakMap();
  const changesDaily=view=>voice&&view.status==='preview'&&view.before.voice!==view.after.voice;
  function preview(request){
    const view=previewFor(request,read());
    if(changesDaily(view))scenesAtPreview.set(view,get(keys.scenes));
    return view;
  }
  function previewFor(request,state){
    const {ids}=state.history;
    if(ids.includes(request.id))return {status:'already'};
    const after=effective(state.values,request.changes);
    const before=Object.fromEntries(Object.keys(after).map(k=>[k,state.values[k]]));
    return {status:'preview',before,after,previous:ids.at(-1)??null};
  }
  function save(request,original,confirmed){
    if(!valid(request.id))return 'failed';
    const state=read();
    const {ids,raw}=state.history;
    if(ids.includes(request.id))return 'already';
    if(!original||confirmed===undefined)return 'deferred';
    if(confirmed===false)return 'declined';
    if(confirmed!==true||JSON.stringify(previewFor(request,state))!==JSON.stringify(original))return 'deferred';
    if(has(original.after,'voice')&&!language(original.after.voice))return 'failed';
    if(changesDaily(original)){
      state.raw.scenes=get(keys.scenes);
      if(state.raw.scenes!==scenesAtPreview.get(original))return 'deferred';
      try{state.data.scenes=decode(state.raw.scenes)}catch{return 'failed'}
    }
    const rows=rowsFor(state,original.after);
    const pending=JSON.stringify({id:request.id,at:Date.now(),rows});
    if(pending.length>65536||get(journal)!==null||get(ledgerFor(!voice)+'.writing')!==null||
       get(ledger)!==raw)return 'failed';
    try{
      localStorage.setItem(journal,pending);
      if(get(journal)!==pending)throw Error();
      for(const [key,old,value] of rows){
        if(get(key)!==old)throw Error();
        localStorage.setItem(key,value);
        if(get(key)!==value)throw Error();
      }
      const current=read().values;
      for(const [k,value] of Object.entries(original.after))
        if(JSON.stringify(current[k])!==JSON.stringify(value))throw Error();
      if(get(ledger)!==raw)throw Error();
      const saved=JSON.stringify([...ids.slice(-127),request.id]);
      localStorage.setItem(ledger,saved);
      if(get(ledger)!==saved)throw Error();
    }catch{
      try{if(get(journal)===pending)recoverOne(true,voice)}catch{}
      return 'failed';
    }
    try{localStorage.removeItem(journal)}catch{}
    notify(rows.map(row=>row[0]));
    return 'applied';
  }
  const writing=()=>get(journal)!==null||get(ledgerFor(!voice)+'.writing')!==null;
  return {recover,writing,values:()=>read().values,preview,save};
}
