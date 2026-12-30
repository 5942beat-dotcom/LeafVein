// Runs inside a verified workspace only. A preview or receipt may leave this
// adapter. The profile record, any other settings and account data never do.
import {planPreferences} from './preferences.mjs';
import {workspace} from './desktop-actions.mjs';

export function receiveOpening(request,scope,startup,approval,plan=planPreferences) {
  const stop=status=>({status});
  try {
    if(request?.kind!=='copy')return stop('unsupported');
    const target={host:'codex',scope,edition:startup.languages?'voice':'effects'};
    const initial=plan(request,target,{},null,true);
    if(initial.status!=='ready')return stop(initial.status);
    if(startup.interrupted())return stop('deferred');
    const raw=localStorage.getItem(startup.key);
    const prior=raw===null?{}:JSON.parse(raw);
    if(!prior||typeof prior!=='object'||Array.isArray(prior))return stop('failed');
    const saved=startup.read();
    if(Object.hasOwn(prior,'mode') &&
        (prior.mode!==saved.mode||prior.sound!==saved.sound||prior.volume!==saved.volume))return stop('failed');
    const ids=Object.hasOwn(prior,'copyReceipts')?prior.copyReceipts:[];
    if(!Array.isArray(ids)||ids.length>128||ids.some(id=>typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id)))
      return stop('failed');
    if(ids.includes(request.id))return stop('already');
    const before=saved.mode, after=initial.changes.mode, previous=ids.at(-1)??null;
    if(!approval)return {status:'preview',id:request.id,before,after,previous};
    if(approval.id!==request.id||approval.before!==before||approval.after!==after||
        approval.previous!==previous)return stop('deferred');
    const result=plan(request,target,{mode:before},previous,approval.confirmed);
    if(result.status!=='ready')return stop(result.status);
    // The startup reader requires a complete opening tuple. Never enable
    // dormant audio when copying just the cut. Preserve unrelated fields.
    const next=startup.merge(prior,saved,{mode:after,
      sound:saved.sound && (['short','full'].includes(before) || !['short','full'].includes(after)),
      copyReceipts:[...ids.slice(-127),request.id]});
    const value=JSON.stringify(next);
    if(localStorage.getItem(startup.key)!==raw)return stop('deferred');
    // One storage operation commits both mode and receipt. When a read is
    // interrupted the next delivery will see the receipt and return already.
    localStorage.setItem(startup.key,value);
    if(localStorage.getItem(startup.key)!==value || startup.read().mode!==after)return stop('failed');
    try{window.dispatchEvent(new StorageEvent('storage',{key:startup.key}));}catch{}
    return stop('applied');
  }catch{return stop('failed');}
}

export function openingExpression(request,scope,approval,guard=false) {
  if(!['workspace','isolated'].includes(scope)||request?.kind!=='copy'||
      planPreferences(request,{host:'codex',scope,edition:request?.target?.edition},{},null,true).status!=='ready')
    throw new Error('Invalid opening handoff.');
  const args=[request,scope,approval??null].map(v=>JSON.stringify(v));
  return "(()=>{const ui=window.__CODEX_DREAM_SKIN_STATE__?.opening;"+
    "if(!("+workspace+")||document.hidden||typeof ui?.startup!=='function')return {status:'deferred'};"+
    (guard ? "if(ui.takeDecision?.("+JSON.stringify(request.id)+","+JSON.stringify(approval.confirmed)+")!==true)return {status:'deferred'};" : "")+
    "return ("+receiveOpening.toString()+")("+args[0]+","+args[1]+",ui.startup(),"+args[2]+",("+planPreferences.toString()+"));})()";
}
