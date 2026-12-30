import {randomUUID} from 'node:crypto';
import {workspace} from './desktop-actions.mjs';
import {preferencePipe} from './desktop-pipe.mjs';
import {planPreferences} from './preferences.mjs';

const api='window.__CODEX_DREAM_SKIN_STATE__?.opening';
const results=new Set(['applied','already','declined','deferred','unsupported','failed']);
const terminal=new Set(['applied','already','declined','unsupported']);
const capacity=64;
const bound=(value,host,scope,edition)=>{
  if(value?.schema!==2||value?.kind!=='copy'||planPreferences(value,{host,scope,edition},{},null,true).status!=='ready')
    throw Error('Invalid preference request');
  return value;
};

// One file notification per verified host run. A background or hidden page
// never consumes an item. Later keeps it on disk for an explicit check or the
// next matching session, while a second item can still be shown this session.
export function preferenceWatch(root,scope,transport=preferencePipe){
  if(!['workspace','isolated'].includes(scope))throw Error('Invalid preference scope');
  const windows=new Map(),skipped=new Set(),life=new AbortController();
  let controller=null,checking=false,manual=false,displaying=false,retry=0,timer,active=null,paused=false,version=0;
  const send=(line,apply,signal=life.signal)=>transport(root,scope,line,apply,signal);
  const live=w=>!paused&&!life.signal.aborted&&!w.session.closed&&windows.get(w.session)===w;
  function call(w,op,...params){
    if(!live(w))return;
    return w.session.evaluate('('+workspace+')?'+api+'?.'+op+'?.('+params.map(x=>JSON.stringify(x)).join(',')+'):null');
  }
  function cancel(){
    clearTimeout(timer);timer=null;
    version++;
    controller?.abort();
  }
  function schedule(ms=150){
    clearTimeout(timer);
    if(life.signal.aborted||!windows.size||active||paused||manual)return;
    timer=setTimeout(start,ms);timer.unref?.();
  }
  function forget(w){
    if(windows.get(w.session)!==w)return;
    windows.delete(w.session);
    if(active?.w===w)active=null;
    if(!windows.size)cancel();
    else schedule();
  }
  async function present(w,request){
    if(!live(w)||active||displaying)return 'busy';
    displaying=true;
    const epoch=version;
    try{
      if(!await call(w,'canReviewPreferences')||epoch!==version||!live(w))return 'busy';
      return await show(w,request,epoch);
    }finally{displaying=false}
  }
  async function show(w,request,epoch){
    const status=await call(w,'preferencesPreview',request);
    if(epoch!==version||!live(w))return 'busy';
    if(status==='review'){
      active={w,request};
      return 'review';
    }
    if(status==='already'){
      const reply=await send('apply '+JSON.stringify(request),async()=>
        await call(w,'preferencesReceipt',request)==='already'?'already':'deferred');
      return reply==='already'||reply==='applied'?'already':'busy';
    }
    return status==='failed'?'failed':'busy';
  }

  // Another instance can finish a deferred item. Ask only when a new item
  // arrives at capacity. No periodic status checks, no eviction by age.
  async function makeRoom(signal){
    if(skipped.size<capacity)return true;
    const ids=[...skipped];
    const reply=await send('settled '+ids.join(','),null,signal);
    if(signal.aborted||reply==='none')return false;
    const done=reply.split(',');
    if(new Set(done).size!==done.length||!done.every(id=>ids.includes(id)))return false;
    for(const id of done)skipped.delete(id);
    return skipped.size<capacity;
  }

  async function start(){
    if(checking||manual||displaying||active||life.signal.aborted||paused||!windows.size)return;
    checking=true;
    const epoch=version;
    controller=new AbortController();
    let delay=200;
    try{
      const raw=await send('watch'+(skipped.size?' '+[...skipped].join(','):''),null,controller.signal);
      if(epoch!==version)return;
      if(raw==='none'){retry=0;return}
      const request=JSON.parse(raw);
      bound(request,'codex',scope,request?.target?.edition);
      if(skipped.has(request.id)||!await makeRoom(controller.signal)){
        delay=60000;
        return;
      }
      for(const w of windows.values()){
        if(epoch!==version||active)return;
        const status=await present(w,request);
        if(status==='review'||status==='already'){
          if(status==='already')skipped.delete(request.id);
          retry=0;return;
        }
        if(status==='failed'){
          await call(w,'preferencesReport','failed');
          skipped.add(request.id);
          return;
        }
      }
      // A film, settings window or another app can legitimately have focus.
      // Back off after the first minute. Foreground events wake us earlier.
      delay=Math.min(60000,1000*2**Math.min(6,retry++));
    }catch{
      if(epoch===version)delay=Math.min(60000,2000*2**Math.min(5,retry++));
    }finally{
      checking=false;controller=null;
      schedule(epoch===version?delay:150);
    }
  }

  // One ID per explicit selection in this dialog. If the pipe breaks after
  // publication, an explicit retry must reach the same mailbox record.
  async function publish(w,{target,changes}){
    const selection=JSON.stringify([target,changes]);
    const id=w.outgoing?.selection===selection?w.outgoing.id:randomUUID().replaceAll('-','');
    const request=bound({schema:2,id,kind:'copy',target,changes},'agy',target?.scope,target?.edition);
    w.outgoing={selection,id};
    const text=JSON.stringify(request);
    const started=performance.now();
    let raw;
    try{
      raw=await send('send '+text);
    }catch{
      // Never re-post automatically. After a quick transport error there
      // is room for one bounded status lookup before the dialog times out.
      if(!live(w)||performance.now()-started>=3000)return {};
      try{
        const signal=AbortSignal.any([life.signal,AbortSignal.timeout(2000)]);
        const state=await send('status '+text,null,signal);
        if(state==='deferred')return {status:'sent'};
        if(terminal.has(state))return {status:'sent',receipt:state};
      }catch{}
      return {};
    }
    if(terminal.has(raw))return {status:'sent',receipt:raw};
    const echo=bound(JSON.parse(raw),'agy',target.scope,target.edition);
    const normalized=x=>JSON.stringify(planPreferences(x,target,{},null,true).changes);
    return echo.id===id&&normalized(echo)===normalized(request)?{status:'sent'}:{};
  }
  async function submit(w){
    const action=await call(w,'takePreferences');
    if(!live(w)||!action)return;
    let status='failed',receipt=null;
    try{
      if(action.type==='review'){
        const item=active;
        if(!item||item.w!==w||item.request.id!==action.id||typeof action.accepted!=='boolean')return;
        status=await send('apply '+JSON.stringify(item.request),async()=>{
          if(active!==item||!live(w))return 'deferred';
          const saved=await call(w,'commitPreferences',action.id,action.accepted);
          if(['already','failed','deferred'].includes(saved))return saved;
          return saved===(action.accepted?'applied':'declined')?saved:'failed';
        });
        if(!results.has(status))status='failed';
        item.completed=terminal.has(status);
        if(item.completed)skipped.delete(item.request.id);
      }else if(action.type==='send'){
        const result=await publish(w,action);
        status=result.status??'failed';
        receipt=result.receipt??null;
      }
    }finally{await call(w,'preferencesDone',status,receipt)}
  }

  function attach(session,legacy){
    let current={session,legacy};
    const previous=windows.get(session);
    if(previous)forget(previous);
    windows.set(session,current);
    function mounted(w){
      // Never delay workspace startup waiting for storage recovery.
      Promise.resolve().then(()=>call(w,'recoverPreferences')).catch(()=>{}).finally(()=>schedule(500));
    }
    session.on?.('Page.frameNavigated',event=>{
      if(event.frame?.parentId||windows.get(session)!==current||life.signal.aborted)return;
      forget(current);
      // Navigation invalidates the preview and all its clicks, not this
      // verified browser. Every subsequent call checks the new document.
      current={session,legacy};
      windows.set(session,current);
      mounted(current);
    });
    mounted(current);
    return async function handle(action){
      const w=current;
      if(!live(w))return;
      try{
        if(action.startsWith('preferences-closed:')){
          if(active?.w===w&&action==='preferences-closed:'+active.request.id){
            const item=active;
            active=null;
            if(!item.completed&&skipped.size<capacity)skipped.add(item.request.id);
            retry=0;schedule();
          }
          return;
        }
        if(action==='preferences-awake'){
          const item=active;
          if(item?.w===w&&await call(w,'reviewingPreferences',item.request.id)===false&&active===item){
            active=null;retry=1;
          }
          if(retry&&!active){retry=0;schedule()}
          return;
        }
        if(w.working)return;
        w.working=true;
        try{
          if(action==='preferences-submit')return await submit(w);
          if(action==='preferences-send'){
            const edition=await call(w,'preferencesEdition');
            if(!['effects','voice'].includes(edition))return;
            const status=await call(w,'openPreferences',{host:'codex',scope,edition});
            if(status==='review')w.outgoing=null;
            if(status!=='review')await call(w,'preferencesReport',status);
          }else if(action==='preferences-check'&&await call(w,'checkPreferences')===true){
            if(!live(w))return;
            if(active||displaying||manual)return await call(w,'preferencesReport','busy');
            manual=true;cancel();
            try{
              const raw=await send('pending');
              if(!live(w))return;
              let status;
              if(raw==='none')status=legacy?await legacy('auto'):'none';
              else{
                const req=JSON.parse(raw);
                bound(req,'codex',scope,req?.target?.edition);
                status=await present(w,req);
                if(status==='already')skipped.delete(req.id);
              }
              if(status!=='review')await call(w,'preferencesReport',status);
            }finally{manual=false;schedule()}
          }
        }finally{w.working=false}
      }catch{try{await call(w,'preferencesReport','failed')}catch{}}
    };
  }
  function prune(sessions,suspended){
    const pages=new Set(sessions.values());
    for(const w of windows.values())if(w.session.closed||!pages.has(w.session))forget(w);
    if(paused!==suspended){
      paused=suspended;
      if(paused){active=null;cancel()}else schedule();
    }
  }
  return {attach,prune,close(){life.abort();cancel();windows.clear();active=null}};
}
