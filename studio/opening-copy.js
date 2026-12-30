// The sender and receiver share the same view. The current workspace owns all
// raw storage, a trusted click and the preview snapshot. The desktop helper
// receives only an explicit selection, never a profile or a file name.
function leafOpeningCopy(ui,body,menu,{edition,limited,profile,close,ready,message,stopLanding}){
  const actions=new Map(),events=new AbortController();
  const {el,button,icon}=ui;
  let disposed=false,intent=null,shown=null,confirmation=null;
  const live=()=>!limited&&!disposed&&window===window.top&&!document.hidden&&
    document.hasFocus()&&ui.root.host.isConnected;
  const free=()=>live()&&!menu.open&&!ui.dialog.open&&ready()&&!document.querySelector('dialog:modal');
  // Only observe editing state, never the composer's contents. The host
  // often autofocuses an empty editor, which need not block a delivery.
  let editor=null,composing=false,until=0,wakeTimer;
  const isEditor=el=>el!==ui.root.host&&(el?.isContentEditable||
    el?.matches?.('textarea,input,[role=textbox]'));
  function editing(){
    // Focus can predate this panel or return without another input event.
    const active=document.activeElement;
    if(!active?.isConnected||!isEditor(active))return false;
    if(active===editor&&(composing||performance.now()<until))return true;
    if(active.matches('input')&&!['text','search','email','url','tel','password'].includes(active.type))return false;
    if(active.matches('textarea,input'))return active.textLength>0;
    if(active.matches(':empty,.is-editor-empty'))return false;
    // Empty rich editors can retain a paragraph, a break and caret widgets.
    const first=active.firstElementChild;
    const line=active.childNodes.length===1&&first?.matches('p,div')?first:active;
    if(line.matches('.is-editor-empty'))return false;
    if(line.childNodes.length!==line.children.length)return true;
    for(const child of line.children){
      if(!child.matches('br,span.ProseMirror-widget[aria-hidden=true][contenteditable=false],img.ProseMirror-separator'))return true;
    }
    return false;
  }
  function wakeIfIdle(){if(!editing())wake()}
  function activity(e){
    const el=e.target;
    if(e.type==='focusout'){
      if(editor!==el&&!isEditor(el))return;
      if(editor===el){editor=null;composing=false;until=0}
      clearTimeout(wakeTimer);
      wakeTimer=setTimeout(wakeIfIdle,100);
      return;
    }
    if(el!==document.activeElement||!isEditor(el))return;
    if(editor!==el)composing=false;
    editor=el;
    if(e.type==='compositionstart'||e.isComposing)composing=true;
    if(e.type==='compositionend')composing=false;
    until=performance.now()+1200;
    clearTimeout(wakeTimer);
    if(!composing)wakeTimer=setTimeout(wakeIfIdle,1250);
  }
  const gesture=()=>live()&&navigator.userActivation?.isActive;
  const command=payload=>window.__leafVeinOpeningReady(payload);
  const label={sent:'已送达晨露，等对方确认。',applied:'已应用收到的偏好。',already:'这些偏好已处理。',
    'remote-applied':'晨露已应用这份偏好。','remote-already':'晨露已处理这份偏好。',
    'remote-declined':'晨露已拒绝这份偏好。','remote-unsupported':'晨露当前版本不支持这份偏好。',
    declined:'已拒绝，保留当前设置。',none:'暂时没有收到新偏好。',
    unsupported:'当前版本不支持这组偏好。',failed:'未能确认结果，请重新查看收到的偏好。',
    busy:'请稍后再试。',deferred:'下次打开工作区时再提醒。'};
  function report(status){
    if(!disposed&&Object.hasOwn(label,status))message(label[status]);
  }
  function action(id,text,symbol){
    const item=button(body,id,text,symbol,true);
    item.className='action';item.disabled=!!limited;
    item.setAttribute('aria-haspopup','dialog');
    if(limited)el('span',item,'','兼容启动时停用');
    icon(item,'next');actions.set(id,item);
    item.onclick=e=>{
      if(!e.isTrusted||!gesture()||!menu.open||intent||shown||item.disabled)return;
      intent={id,until:performance.now()+2000};
      try{command(id)}catch{cancelIntent();report('failed');return}
      intent.timer=setTimeout(()=>{cancelIntent();report('failed')},2200);
    };
  }
  function cancelIntent(){
    if(intent)clearTimeout(intent.timer);
    intent=null;
  }
  action('preferences-send','向晨露复制偏好','pair');
  action('preferences-check','查看收到的偏好','show');
  function acceptClick(id){
    if(!intent||intent.id!==id||!actions.has(id))return false;
    const allowed=gesture()&&menu.open&&!shown&&performance.now()<=intent.until;
    cancelIntent();
    if(allowed)close();
    return allowed;
  }

  function settle(status){
    const choice=confirmation;
    confirmation=null;
    if(choice){clearTimeout(choice.timer);choice.resolve(status)}
  }
  function submit(answer){
    if(!shown||confirmation||!gesture()||!free())return 'deferred';
    const send=shown.type==='send';
    if(send){
      const current=profile.values();
      if(!answer?.changes||!Object.entries(answer.changes).every(([k,v])=>
        Object.hasOwn(current,k)&&JSON.stringify(current[k])===JSON.stringify(v)))return 'deferred';
    }else if(typeof answer!=='boolean')return 'failed';
    return new Promise(resolve=>{
      confirmation={answer,resolve,until:performance.now()+3200,claimed:false,
        timer:setTimeout(()=>settle('failed'),6500)};
      try{command('preferences-submit')}catch{settle('failed')}
    });
  }
  function show(item,options){
    stopLanding();
    shown=item;
    try{
      item.dispose=leafPreferenceDialog(ui.root,{...options,submit,dailyVoice:true,
        dark:ui.root.host.hasAttribute('data-dark'),onClose(status){
          if(shown!==item)return;
          shown=null;settle('deferred');
          if(disposed)return;
          if(item.type==='review'){
            // A deferral belongs to this workspace run. It is not a receipt.
            // The document can close in the same turn. No second read from
            // this page should be needed to remember a deliberate deferral.
            try{command('preferences-closed:'+item.request.id)}catch{}
          }
          if(item.type!=='send'||status!=='deferred')report(status==='sent'&&item.receipt?'remote-'+item.receipt:status);
        }});
      return 'review';
    }catch{shown=null;return 'failed'}
  }
  function matches(target){
    return target?.host==='codex'&&target.edition===edition&&['workspace','isolated'].includes(target.scope);
  }
  // The C# mailbox serializes the final acknowledgment per recipient. A
  // second renderer can still mount while the first is saving. Serialize
  // crash recovery against that save in the same browser storage partition.
  async function exclusive(work,fallback,wait=false){
    try{
      if(!navigator.locks)return work(false);
      const options=wait?{signal:AbortSignal.timeout(2200)}:{ifAvailable:true};
      return await navigator.locks.request('leafvein.preferences.v2',options,lock=>lock?work(true):fallback);
    }catch{return fallback}
  }
  function openSend(target){
    if(!matches(target)||!acceptClick('preferences-send')||!free())return 'busy';
    return exclusive(locked=>{
      if(!free()||shown)return 'busy';
      try{
        if(profile.recover?.(locked)===false)return 'busy';
        return show({type:'send'},{mode:'send',source:target,values:profile.values()});
      }catch{return 'failed'}
    },'busy');
  }
  function preview(request){
    if(!matches(request?.target)||!free()||editing()||shown||intent||document[Symbol.for('leaf.opening.review.v1')]?.isConnected)return 'busy';
    return exclusive(locked=>{
      if(!free()||editing()||shown||intent)return 'busy';
      try{
        if(profile.recover?.(locked)===false)return 'busy';
        const view=profile.preview(request);
        if(view.status!=='preview')return view.status;
        return show({type:'review',request,view},{mode:'review',target:request.target,
          before:view.before,after:view.after});
      }catch{return 'failed'}
    },'busy');
  }
  function take(){
    const c=confirmation;
    if(!c||c.claimed||!shown||performance.now()>c.until||!gesture()||!free())return null;
    c.claimed=true;
    if(shown.type==='send')return {type:'send',...c.answer};
    return {type:'review',id:shown.request.id,accepted:c.answer};
  }
  function commit(id,accepted){
    const c=confirmation;
    if(!c?.claimed||c.used||performance.now()>c.until||!free()||shown?.type!=='review'||
        shown.request.id!==id||c.answer!==accepted||typeof accepted!=='boolean')return 'deferred';
    c.used=true;
    return exclusive(()=>{
      if(c!==confirmation||!free()||performance.now()>c.until||shown?.request?.id!==id)return 'deferred';
      try{return profile.save(shown.request,shown.view,accepted)}
      catch{return 'failed'}
    },'deferred');
  }
  function checkReceipt(request){
    if(disposed||limited||!matches(request?.target))return 'deferred';
    try{return profile.preview(request).status==='already'?'already':'deferred'}
    catch{return 'failed'}
  }
  function recovered(){
    if(limited||disposed)return false;
    return exclusive(locked=>!disposed&&profile.recover?.(locked)!==false,false);
  }
  function wake(){
    if(!shown&&live())try{command('preferences-awake')}catch{}
  }
  // A renderer can disappear between a click and the Web Locks callback.
  // Keep the last edit per control and flush only outstanding ones on exit.
  // Never take over a still-pending transfer in an unloading document.
  const edits=new Map();
  function writeEdit(field,edit,locked){
    if(edits.get(field)!==edit)return edit.saved;
    edits.delete(field);
    if(disposed||profile.recover(locked)===false)return false;
    const {key,read}=leafStartupOptions();
    edit.saved=leafSaveOpening(key,read,{[field]:edit.value},field);
    return edit.saved;
  }
  function flushEdits(){
    // Only the normal lock holder can decide whether a journal is stale.
    // A page restored from the back/forward cache can still finish its queue.
    try{if(!edits.size||profile.writing())return}catch{return}
    for(const [field,edit] of edits){
      try{writeEdit(field,edit,false)}catch{}
    }
  }
  window.addEventListener('pagehide',flushEdits,{capture:true,signal:events.signal});
  if(!limited){
    for(const name of ['beforeinput','input','compositionstart','compositionend','focusout'])
      document.addEventListener(name,activity,{capture:true,signal:events.signal});
    // Opening the menu or returning from an existing modal requires no polling.
    for(const [host,name] of [[window,'focus'],[document,'visibilitychange'],[menu,'close'],[ui.dialog,'close']])
      host.addEventListener(name,wake,{signal:events.signal});
  }
  return {
    editing,
    // Capture just the edited field. Recovery can synchronously notify the UI
    // and replace the currently displayed object before the write begins.
    editOpening(field,value){
      const edit={value,saved:false};
      edits.set(field,edit);
      return exclusive(locked=>writeEdit(field,edit,locked),false,true).finally(()=>{
        if(edits.get(field)===edit)edits.delete(field);
      });
    },
    api:{preferencesEdition:()=>edition,openPreferences:openSend,checkPreferences:()=>acceptClick('preferences-check'),
      preferencesPreview:preview,takePreferences:take,commitPreferences:commit,preferencesReport:report,
      recoverPreferences:recovered,preferencesReceipt:checkReceipt,
      preferencesDone(status,receipt){
        if(!confirmation?.claimed)return;
        if(shown?.type==='send'&&status==='sent')shown.receipt=receipt;
        settle(status);
      },
      reviewingPreferences:id=>shown?.type==='review'&&shown.request.id===id,
      canReviewPreferences:()=>!shown&&!intent&&free()&&!editing()},
    remove(){flushEdits();disposed=true;events.abort();clearTimeout(wakeTimer);cancelIntent();shown?.dispose?.();settle('deferred')}
  };
}
