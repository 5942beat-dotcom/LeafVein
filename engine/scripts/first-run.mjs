// A single, explicitly confirmed desktop launch. Nothing here grants access
// to usage, the account, location, shortcuts or the host's own preferences.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {planPreferences} from './preferences.mjs';

const fields = {
  mode:['off','trace','short','full'], sound:[true,false], switchMotion:[true,false],
  appearance:['light','dark','follow'], landing:['resume','new'], voice:['zh','ja','en'],
  rest:[true,false], timer:[true,false], minutes:[30,45,50,60,90], task:[true,false],
};

export function parseFirstRun(raw) {
  if (typeof raw!=='string' || !raw || raw.length>512) return null;
  let p;
  try { p=JSON.parse(raw); } catch { return null; }
  if (!p || typeof p!=='object' || Array.isArray(p) || !Object.keys(p).length) return null;
  for (const [key,value] of Object.entries(p)) {
    if (key==='volume' ? !Number.isInteger(value)||value<1||value>100
      : !Object.hasOwn(fields,key)||!fields[key].includes(value)) return null;
  }
  if ((['off','trace'].includes(p.mode) && (p.sound===true || p.volume!==undefined)) ||
      (p.volume!==undefined && p.sound===false) || (p.minutes!==undefined && p.rest!==true)) return null;
  return p;
}

// Keep only the selected presentation fields in this profile. A missing field
// in an existing baseline was superseded by a later explicit choice, even if
// that choice happened to equal the value already stored.
function firstRunHistory(choices) {
  const key='leafvein.setup.history.v1';
  const validId=id=>typeof id==='string' && /^[a-f0-9]{32}-[te]$/.test(id);
  const known=k=>k==='volume' || Object.hasOwn(choices,k);
  const valid=(k,v)=>k==='volume' ? Number.isInteger(v)&&v>=1&&v<=100 :
    Object.hasOwn(choices,k) && (choices[k].includes(v) || (k==='appearance' && v==='solar'));
  const shared=['mode','sound','volume','landing','switchMotion','appearance'];
  let raw=localStorage.getItem(key);
  if (raw!==null && raw.length>32768) throw Error();
  const entries=raw===null ? [] : JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length>64) throw Error();
  const rows=new Map();
  for (const row of entries) {
    if (!Array.isArray(row) || row.length!==2 || !validId(row[0]) || rows.has(row[0])) throw Error();
    const before=row[1];
    if (before!==null && (!before || typeof before!=='object' || Array.isArray(before) ||
        Object.entries(before).some(([k,v])=>!known(k) || (v!==null && !valid(k,v))))) throw Error();
    rows.set(row[0],before);
  }
  function encode() {
    const result=[];
    // The desktop queue accepts up to 16 outstanding requests per edition.
    // Keep completed identities separately so they cannot evict a pending edit.
    for (const tag of ['e','t']) {
      for (const completed of [false,true]) {
        result.push(...[...rows].filter(([id,before])=>id.endsWith(tag) &&
          (before===null)===completed).slice(-16));
      }
    }
    return result.length ? JSON.stringify(result) : null;
  }
  function observe(id,patch,values,tag) {
    const now={};
    for (const k of Object.keys(patch)) {
      if (!known(k)) throw Error();
      now[k]=valid(k,values[k]) ? values[k] : null;
    }
    if (!id || !rows.has(id)) {
      const replaced=new Set(Object.keys(patch));
      if (patch.mode==='off' || patch.mode==='trace') replaced.add('sound').add('volume');
      if (patch.sound===false) replaced.add('volume');
      if (patch.rest===false) replaced.add('minutes');
      for (const [older,before] of rows) {
        if (before===null) continue;
        for (const k of replaced) {
          if (older.endsWith(tag) || shared.includes(k)) delete before[k];
        }
      }
      if (id) rows.set(id,now);
      return patch;
    }
    const before=rows.get(id);
    const remaining={...patch};
    for (const k of Object.keys(patch)) {
      if (!Object.hasOwn(before,k) || before[k]!==now[k]) delete remaining[k];
    }
    if (Object.hasOwn(before,'mode') && before.mode!==now.mode) {
      delete remaining.sound;
      delete remaining.volume;
    }
    if (Object.hasOwn(before,'sound') && before.sound!==now.sound && now.sound===false) delete remaining.volume;
    if (Object.hasOwn(before,'rest') && before.rest!==now.rest && now.rest!==true) delete remaining.minutes;
    return remaining;
  }
  function checkpoint() {
    const value=encode();
    if (value===raw) return;
    localStorage.setItem(key,value);
    if (localStorage.getItem(key)!==value) throw Error();
    raw=value;
  }
  function finish(changes,edits,priorTicket,ticket) {
    if (ticket) {
      if (validId(priorTicket) && priorTicket.endsWith(ticket.slice(-1))) rows.set(priorTicket,null);
      for (const row of edits) rows.set(row.id,null);
      // The existing per-edition receipt remains authoritative for the head.
      rows.delete(ticket);
    }
    const value=encode();
    if (value!==raw) changes.set(key,value);
  }
  return {completed:id=>rows.get(id)===null,observe,checkpoint,finish};
}

// Runs in the selected app profile. Use its own packaged defaults and read
// only the records touched by the wizard. Return a status, never stored data.
function applyFirstRun(p,startup,ticket,request,scope,batch,choices,plan) {
  const route=new URLSearchParams(location.search).get('initialRoute')||'';
  if (window.top!==window.self || location.protocol!=='app:' ||
      !((location.host==='-' && location.pathname==='/index.html') ||
        (location.host==='codex' && ['/','/index.html'].includes(location.pathname))) ||
      /^\/avatar-overlay(?:\/|$)/.test(route)) return 'defer';
  const login=!!document.querySelector('#root button.text-onboarding-body');
  if (login && !ticket) return 'defer';
  const undo=[];
  try {
    const changes=new Map();
    // The first launch can finish login after the host has stopped waiting.
    // Never replay that choice over a later change made from the rings.
    const receipt=ticket && 'leafvein.setup.receipt.v1.'+ticket.slice(-1);
    const priorTicket=receipt && localStorage.getItem(receipt);
    const tri=!!startup.languages;
    const tag=tri?'t':'e';
    if (ticket && ticket.slice(-1)!==tag) throw Error();
    const history=firstRunHistory(choices);
    const completed=id=>!!id && (id===priorTicket || history.completed(id));
    if (request) {
      const target={host:'codex',scope,edition:startup.languages?'voice':'effects'};
      const result=plan(request,target,{},completed(ticket) ? request.id : null);
      if (result.status!=='ready') return login?'defer':result.status;
      p=result.changes;
    } else if (completed(ticket)) return login?'defer':'saved';
    if (startup.interrupted()) throw Error();
    const current=key=>{
      const raw=localStorage.getItem(key);
      if (raw===null) return {};
      const value=JSON.parse(raw);
      if (!value || typeof value!=='object' || Array.isArray(value)) throw Error();
      return value;
    };
    const touchesOpening=q=>['mode','sound','volume','switchMotion','landing'].some(k=>Object.hasOwn(q,k));
    const edits=batch ? batch.slice(1+batch.findLastIndex(row=>completed(row.id))) : [{id:ticket,fields:p}];
    const selected=Object.assign({},...edits.map(row=>row.fields));
    const prior=touchesOpening(selected) ? current(startup.key) : {};
    const appearanceKey='leafvein.appearance.v1';
    const restKey=tri?'leafvein.whispers.v1':'leafvein.whispers.captions.v1';
    const taskKey='leafvein.completion-alert.jp.v1';
    const appearance=selected.appearance ? current(appearanceKey) : {};
    const reminders=selected.rest!==undefined || selected.timer!==undefined ? current(restKey) : {};
    const task=tri && selected.task!==undefined ?
      current(localStorage.getItem(taskKey)===null?'leafvein.completion-alert.v1':taskKey) : {};
    // Compare the actual stored fields. Missing values must remain distinct
    // from an explicit mute or an explicit choice of the edition default.
    const values={mode:prior.mode,volume:prior.volume,landing:prior.landing,switchMotion:prior.switchMotion,
      sound:prior.sound===true && !Object.hasOwn(prior,'mode') && prior.soundAtDefault!==true ? false : prior.sound,
      appearance:appearance.mode,rest:reminders.enabled,minutes:reminders.minutes,
      timer:typeof reminders.timer==='boolean' ? reminders.timer : reminders.enabled,
      task:task.enabled,voice:tri && selected.voice ? localStorage.getItem(startup.voiceKey) : null};
    const manual=Array.isArray(prior.setupEdit)?prior.setupEdit:[prior.setupEdit];
    const consumed=new Set();
    p={};
    for(const row of edits){
      const patch={...row.fields};
      if (!tri) {delete patch.voice;delete patch.task}
      Object.assign(p,history.observe(row.id,patch,values,tag));
      if (p.mode==='off' || p.mode==='trace') {
        p.sound=false;
        delete p.volume;
      } else if (p.sound===false) delete p.volume;
      if (p.rest===false) delete p.minutes;
      // Manual changes after a failed receipt win over that attempt, but
      // never over another explicit wizard choice made later.
      const entry=row.id && manual.find(x=>x?.ticket===row.id);
      if (Array.isArray(entry?.fields)) {
        const changed=entry.fields;
        for (const key of ['mode','sound','volume','landing','switchMotion']) {
          if (changed.includes(key)) delete p[key];
        }
        if (changed.includes('mode')) {delete p.sound;delete p.volume}
        if (changed.includes('sound') && prior.sound===false) delete p.volume;
        consumed.add(row.id);
      }
    }
    // Keep the initial comparison point through login and through a failed
    // transaction. A retry must never replace it with the user's later edits.
    if (ticket) history.checkpoint();
    if (login) return 'defer';
    const opening=p.mode!==undefined || p.sound!==undefined || p.volume!==undefined;
    if (touchesOpening(p) || consumed.size) {
      const saved=startup.read();
      // A confirmed cut also repairs a legacy record containing just that
      // field. A partial edit cannot replace an unknown or incomplete cut.
      const repair=p.mode!==undefined && ['trace','off','short','full'].includes(prior.mode) &&
        !Object.hasOwn(prior,'sound') && !Object.hasOwn(prior,'volume');
      if (!repair && Object.hasOwn(prior,'mode') &&
          ['mode','sound','volume'].some(k=>prior[k]!==saved[k])) throw Error();
      const edit={};
      if (p.switchMotion!==undefined) edit.switchMotion=p.switchMotion;
      if (p.landing!==undefined) edit.landing=p.landing;
      if (opening) {
        const film=mode=>mode==='short' || mode==='full';
        if (p.mode!==undefined) {
          edit.mode=p.mode;
          // A dormant sound flag from a non-film opening is not consent to play.
          edit.sound=film(edit.mode) && (p.sound ?? (film(saved.mode) && saved.sound));
        } else if (film(saved.mode) && p.sound!==undefined) {
          edit.sound=p.sound;
        } else if (p.sound===false && saved.sound) {
          edit.sound=false;
        }
        if (p.volume!==undefined && film(p.mode??saved.mode)) edit.volume=p.volume;
      }
      // Audio alone cannot select a film or pin another edition's default cut.
      const next=Object.keys(edit).length ? startup.merge(prior,saved,edit,true) : prior;
      if (consumed.size) {
        const left=manual.filter(x=>!consumed.has(x?.ticket));
        if(left.length)next.setupEdit=left.length===1?left[0]:left;
        else delete next.setupEdit;
      }
      if (consumed.size || Object.keys(edit).length) changes.set(startup.key,JSON.stringify(next));
    }
    if (p.appearance) changes.set(appearanceKey,JSON.stringify({...appearance,mode:p.appearance}));
    if (tri && p.voice && Object.hasOwn(startup.languages,p.voice)) changes.set(startup.voiceKey,p.voice);
    if (p.rest!==undefined || p.timer!==undefined || (p.minutes && reminders.enabled===true)) {
      // Legacy enabled reminders implied a visible clock. Preserve that
      // effective value without turning on the clock for a new reminder.
      const next={...reminders,timer:p.timer ?? (typeof reminders.timer==='boolean'?reminders.timer:reminders.enabled===true)};
      if (p.rest!==undefined) next.enabled=p.rest;
      if (p.minutes && next.enabled===true) next.minutes=p.minutes;
      changes.set(restKey,JSON.stringify(next));
    }
    if (tri && p.task!==undefined) changes.set(taskKey,JSON.stringify({...task,enabled:p.task}));
    history.finish(changes,edits,priorTicket,ticket);
    if (receipt) changes.set(receipt,ticket);
    for (const [key,value] of changes) {
      const old=localStorage.getItem(key);
      if (value===old) continue;
      if (value===null) localStorage.removeItem(key);
      else localStorage.setItem(key,value);
      undo.push([key,old]);
      if (localStorage.getItem(key)!==value) throw Error();
    }
    const retry=Symbol.for('leafvein.setup-retry.v1');
    if (ticket && edits.some(row=>row.id===document[retry])) delete document[retry];
    return request?'applied':'saved';
  } catch {
    for (const [key,old] of undo.reverse()) {
      try {
        if (old===null) localStorage.removeItem(key);
        else localStorage.setItem(key,old);
      } catch {}
    }
    if (login) return 'defer';
    // Never play an old audible preference when the requested mute failed.
    document[Symbol.for('leafvein.intro.v1')]=true;
    document[Symbol.for('leafvein.setup-failed.v1')]=true;
    if(ticket)document[Symbol.for('leafvein.setup-retry.v1')]=ticket;
    return 'failed';
  }
}

export async function createFirstRun(root,raw,scope) {
  let ticket=typeof raw==='string' ? /^([a-f0-9]{32}-[te]):/.exec(raw)?.[1] : null;
  let prefs=parseFirstRun(ticket ? raw.slice(ticket.length+1) : raw);
  let request=null,batch=null;
  if (typeof raw==='string' && raw.startsWith('[')) {
    if(raw.length>16384 || !['workspace','isolated'].includes(scope))return null;
    let rows;
    try {rows=JSON.parse(raw)}catch{return null}
    if(!Array.isArray(rows)||rows.length<2||rows.length>16)return null;
    const ids=new Set();
    batch=[];
    for(const item of rows){
      const id=typeof item==='string' && /^([a-f0-9]{32}-[te]):/.exec(item)?.[1];
      if(!id||ids.has(id)||(ticket && id.slice(-1)!==ticket.slice(-1)))return null;
      const fields=parseFirstRun(item.slice(id.length+1));
      if(!fields)return null;
      ids.add(id);
      ticket=id;
      batch.push({id,fields});
    }
  } else if (!prefs) {
    if (typeof raw!=='string' || raw.length>1024 || !['workspace','isolated'].includes(scope)) return null;
    try { request=JSON.parse(raw); } catch { return null; }
    if (request?.kind!=='setup' || request.target?.host!=='codex' || request.target.scope!==scope ||
        planPreferences(request,request.target,{},null).status!=='ready') return null;
    ticket=request.id+'-'+(request.target.edition==='voice'?'t':'e');
  }
  const settings=await readFile(path.resolve(root,'..','studio','settings.js'),'utf8');
  const data=[ticket??null,request,scope??null,batch,fields].map(o=>JSON.stringify(o)).join(',');
  let expression='(() => {\n'+settings+'\n'+firstRunHistory.toString()+'\nreturn ('+applyFirstRun.toString()+')('+
    JSON.stringify(prefs)+',leafStartupOptions(),'+data+',('+planPreferences.toString()+'));\n})()';
  let status='pending';
  return {
    get pending(){return expression!==null},
    get failed(){return status==='failed'},
    get receipt(){return request && status!=='pending' ? {schema:1,id:request.id,status} : null},
    async prepare(session) {
      if (expression===null) return;
      const result=await session.evaluate(expression);
      if (result==='defer') return;
      expression=null;
      status=request ? (['applied','already'].includes(result)?result:'failed')
                     : (result==='saved'?'applied':'failed');
      if (status==='failed') console.warn('[LeafVein] First-run preferences could not be saved.');
    }
  };
}
