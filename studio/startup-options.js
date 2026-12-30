// Desktop-only preferences belong to this app profile, independently of the
// wallpaper. Focus mode is temporary and never changes CLI permission.
function leafStartupOptions(){
  const key='leafvein.startup.v1';
  // Keep the voice outside the existing startup/clock preferences. Trying a
  // captions-only package or a previous version cannot reset this choice.
  const languages=null /* VOICE_LANGUAGES */;
  const voiceKey='leafvein.voice.v1';
  function readVoice(){
    if(!languages)return null;
    try{
      const id=localStorage.getItem(voiceKey);
      if(Object.hasOwn(languages,id))return id;
    }catch{}
    return 'ja';
  }
  const defaults={mode:'trace',sound:false,volume:45,frame:'auto',live:true,switchMotion:true,landing:'resume'};
  const frames={auto:'自适应',contain:'完整',cover:'铺满'};
  const validVolume=v=>Number.isInteger(v)&&v>=1&&v<=100;
  function read(){
    try{
      const p=JSON.parse(localStorage.getItem(key));
      if(p&&typeof p==='object'&&!Array.isArray(p)){
        const fixed=Object.hasOwn(p,'mode');
        if(fixed&&(!['off','trace','short','full'].includes(p.mode)||
           typeof p.sound!=='boolean'||!validVolume(p.volume)))return {...defaults};
        // An old incomplete record was always muted. Only an explicit
        // sound choice may opt in while retaining the edition default.
        return {mode:fixed?p.mode:defaults.mode,
          sound:p.sound===true&&(fixed||p.soundAtDefault===true),
          volume:validVolume(p.volume)?p.volume:defaults.volume,
          frame:typeof p.frame==='string'&&Object.hasOwn(frames,p.frame)?p.frame:defaults.frame,
          live:typeof p.live==='boolean'?p.live:defaults.live,
          switchMotion:typeof p.switchMotion==='boolean'?p.switchMotion:defaults.switchMotion,
          landing:p.landing==='new'?'new':'resume'};
      }
    }catch{}
    return {...defaults};
  }
  function merge(prior,current,patch,wizard=false){
    const next={...prior,...patch};
    // Keep manual edits with the write, also when both editions have an
    // outstanding wizard. A re-selected mute can match the previous value.
    if(!wizard){
      const pending=new Set();
      try{
        const raw=localStorage.getItem('leafvein.setup.history.v1');
        const rows=raw&&raw.length<=32768?JSON.parse(raw):null;
        if(Array.isArray(rows)&&rows.length<=64)for(const row of rows)
          if(Array.isArray(row)&&row[1]&&typeof row[0]==='string'&&/^[a-f0-9]{32}-[te]$/.test(row[0])&&
              ['mode','sound','volume','landing','switchMotion'].some(k=>Object.hasOwn(row[1],k)))pending.add(row[0]);
      }catch{}
      const failed=typeof document!=='undefined' && document[Symbol.for('leafvein.setup-retry.v1')];
      if(failed)pending.add(failed);
      if(pending.size){
        const priorEdits=Array.isArray(prior.setupEdit)?prior.setupEdit:[prior.setupEdit];
        const edits=[];
        for(const ticket of pending){
          const old=priorEdits.find(row=>row?.ticket===ticket)?.fields;
          const fields=['mode','sound','volume','switchMotion','landing'].filter(k=>
            Object.hasOwn(patch,k)||(Array.isArray(old)&&old.includes(k)));
          if(fields.length)edits.push({ticket,fields});
        }
        if(edits.length)next.setupEdit=edits.length===1?edits[0]:edits;
      }
    }
    if(Object.hasOwn(next,'mode')){
      // Older readers need a complete tuple only for an explicit cut.
      next.volume=patch.volume??current.volume;
      next.sound=patch.sound??current.sound;
      delete next.soundAtDefault;
    }else if(Object.hasOwn(patch,'sound')){
      if(patch.sound)next.soundAtDefault=true;
      else delete next.soundAtDefault;
    }
    return next;
  }
  // The cold player can run before the profile acquires a Web Lock. Check
  // both editions sharing this origin, without recovering or writing here.
  function interrupted(){
    try{
      for(const edition of ['effects','voice']){
        const ledger='leafvein.preferences.receipts.v2.'+edition;
        const raw=localStorage.getItem(ledger+'.writing');
        if(raw===null)continue;
        if(raw.length>65536)return true;
        const j=JSON.parse(raw);
        if(!j||typeof j.id!=='string'||!/^[a-f0-9]{32}$/.test(j.id)||
          !Array.isArray(j.rows)||j.rows.length>9)return true;
        const saved=localStorage.getItem(ledger);
        if(saved!==null&&saved.length<=65536){
          const ids=JSON.parse(saved);
          if(Array.isArray(ids)&&ids.length<=128&&ids.includes(j.id))continue;
        }
        for(const row of j.rows){
          if(!Array.isArray(row)||row.length!==3)return true;
          if((row[0]===key||row[0]===voiceKey)&&localStorage.getItem(row[0])===row[2])return true;
        }
      }
      return false;
    }catch{return true}
  }
  return {key,frames,read,merge,interrupted,voiceKey,languages,readVoice};
}
