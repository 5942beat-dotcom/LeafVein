function leafHotkeysUI({ui,body,watch,syncSaved,actions}={}){
  const key='leafvein.hotkeys.v1';
  const root=body||ui?.root||null;
  const target=typeof window!=='undefined'?window:null;
  let storage=null;
  try{storage=target?.localStorage||((typeof localStorage!=='undefined')?localStorage:null)}catch{}
  let engine=null;
  try{if(typeof leafHotkeys==='function')engine=leafHotkeys()}catch{}
  const normalize=engine?.normalizeHotkeyPrefs||function(value){
    const enabled=value&&typeof value==='object'&&!Array.isArray(value)
      ?Object.getOwnPropertyDescriptor(value,'enabled')?.value:undefined;
    return {enabled:typeof enabled==='boolean'?enabled:true};
  };
  let prefs=read();
  let stored=true,disposed=false,suspended=false,expanded=false;
  const cleanups=[];
  const el=(tag,parent,className='',text='')=>{
    if(typeof ui?.el==='function')return ui.el(tag,parent,className,text);
    const node=typeof document!=='undefined'?document.createElement(tag):null;
    if(!node)return null;
    if(className)node.className=className;
    if(text)node.textContent=text;
    parent?.append?.(node);
    return node;
  };
  function read(){
    try{return normalize(JSON.parse(storage?.getItem?.(key)||'null'))}
    catch{return normalize(null)}
  }
  function write(){
    const data=JSON.stringify(prefs);
    try{
      storage?.setItem?.(key,data);
      stored=storage?.getItem?.(key)===data;
    }catch{stored=false}
    syncSaved?.();
  }
  function listen(type,handler){
    try{
      if(typeof watch==='function'){
        const off=watch(target,type,handler);
        if(typeof off==='function')cleanups.push(off);
        return;
      }
      if(target?.addEventListener){
        target.addEventListener(type,handler);
        cleanups.push(()=>target.removeEventListener(type,handler));
      }
    }catch{}
  }

  const head=el('div',root,'switch hotkey-head');
  const options=el('button',head,'','');
  if(options){
    options.id='lv-hotkey-options';options.type='button';
    options.setAttribute('aria-label','效率快捷键');
    options.setAttribute('aria-controls','lv-hotkeys-controls');
    options.setAttribute('aria-expanded','false');
    if(typeof ui?.icon==='function'){
      try{ui.icon(options,'shortcut')}catch{}
    }else el('span',options,'hotkey-icon','⌨');
    el('span',options,'hotkey-title','效率快捷键');
  }
  const state=el('span',options,'hotkey-state');
  const arrow=el('span',options,'hotkey-arrow','⌄');
  arrow?.setAttribute('aria-hidden','true');
  const enabledSwitch=el('input',head);
  if(enabledSwitch){
    enabledSwitch.id='lv-hotkeys-enabled';enabledSwitch.type='checkbox';
    enabledSwitch.setAttribute('role','switch');
  }
  const controls=el('div',root,'hotkey-controls');
  if(controls){controls.id='lv-hotkeys-controls';controls.hidden=true}
  const rows=[['F','专注'],['D','外观'],['M',engine?.HOTKEYS?.find(k=>k.id==='mute')?.label||'开屏声音切换'],['L','布局']];
  for(const [letter,label] of rows){
    const row=el('div',controls,'hotkey-row');
    const chord=el('kbd',row,'','Ctrl+Alt+'+letter);
    chord?.setAttribute('aria-label','Ctrl Alt '+letter);
    el('span',row,'hotkey-label',label);
  }

  const forward=name=>event=>{
    try{if(typeof actions?.[name]==='function')actions[name](event)}catch{}
  };
  const handlers={
    enabled:true,
    focus:forward('focus'),
    appearance:forward('appearance'),
    mute:forward('mute')
  };
  let disposeHotkeys=()=>{};
  function bind(){
    if(!engine||typeof engine.attachHotkeys!=='function'||!target||suspended||disposed)return;
    disposeHotkeys();
    handlers.enabled=prefs.enabled;
    disposeHotkeys=engine.attachHotkeys(target,handlers)||(()=>{});
  }
  function sync(next=prefs){
    if(disposed)return;
    prefs=normalize(next);
    handlers.enabled=prefs.enabled;
    if(enabledSwitch)enabledSwitch.checked=prefs.enabled;
    if(state)state.textContent=prefs.enabled?'已开':'已关';
    bind();
    syncSaved?.();
  }
  function toggle(){
    expanded=!expanded;
    if(controls)controls.hidden=!expanded;
    options?.setAttribute('aria-expanded',String(expanded));
  }
  options?.addEventListener?.('click',toggle);
  const onEnabledChange=()=>{
    if(disposed)return;
    prefs={enabled:!!enabledSwitch.checked};write();sync(prefs);
  };
  enabledSwitch?.addEventListener?.('change',onEnabledChange);
  listen('storage',event=>{
    if(disposed||event?.key!==key&&event?.key!==null)return;
    stored=true;sync(read());
  });
  sync(prefs);

  function suspend(){
    if(disposed||suspended)return;
    suspended=true;disposeHotkeys();disposeHotkeys=()=>{};
  }
  function remove(){
    if(disposed)return;
    disposed=true;suspended=true;disposeHotkeys();disposeHotkeys=()=>{};
    for(const off of cleanups.splice(0))try{off()}catch{}
    options?.removeEventListener?.('click',toggle);
    enabledSwitch?.removeEventListener?.('change',onEnabledChange);
    head?.remove?.();controls?.remove?.();
  }
  return {stored:()=>stored,sync,suspend,remove,enabled:()=>prefs.enabled};
}

if(typeof module!=='undefined'&&module.exports)module.exports=leafHotkeysUI;
