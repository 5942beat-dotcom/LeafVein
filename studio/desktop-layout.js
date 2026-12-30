// Codex supplies the title, meter and protected controls to the common editor.
function leafLayoutUI(host,css,desktop=true){
  return leafLayoutControls(host,css,{title:'叶脉设置',meterTitle:desktop?'数据':'额度',speedIcon:'M2 13h4l3-8 5 14 3-9 2 3h3'});
}

// The native tools use only one trusted, foreground click. A late response
// cannot grant the next request or leave controls permanently disabled.
function leafDesktopTools({button,el,icon},body,menu,limited){
  const controls=new Map();
  let pending=null,until=0,timer=0,disposed=false;
  function tool(id,label,symbol){
    const row=button(body,id,label,symbol,true);
    row.className='action';
    row.setAttribute('aria-haspopup','dialog');
    el('span',row,'',limited?'兼容启动时停用':'打开');
    icon(row,'next');
    row.disabled=limited;
    controls.set(id,row);
    row.onclick=e=>{
      if(disposed||pending||row.disabled||!e.isTrusted||!navigator.userActivation?.isActive)return;
      pending=id;until=performance.now()+2000;
      for(const item of controls.values())item.disabled=true;
      info.hidden=false;info.removeAttribute('data-problem');
      info.textContent='正在打开'+label+'…';
      timer=setTimeout(()=>desktopDone(id,'failed'),5000);
      try{window.__leafVeinOpeningReady(id)}catch{desktopDone(id,'failed')}
    };
  }
  tool('migration','更新旧版快捷方式','pair');
  tool('updates','检查更新','show');
  tool('diagnostics','诊断与反馈','speed');
  const info=el('div',body,'shortcut-info');
  info.setAttribute('role','status');info.hidden=true;
  function takeDesktop(id){
    if(disposed||pending!==id||!until||performance.now()>until||!menu.open||
       document.hidden||!document.hasFocus()||!navigator.userActivation?.isActive)return false;
    until=0;
    return true;
  }
  function desktopDone(id,result){
    if(disposed||pending!==id)return;
    until=0;clearTimeout(timer);
    if(result==='open'){
      info.textContent='已打开独立窗口，可用 Alt + Tab 切换。';
      return;
    }
    for(const item of controls.values())item.disabled=limited;
    pending=null;
    info.hidden=result==='done';
    if(!info.hidden){
      info.setAttribute('data-problem','');
      info.textContent='未能确认窗口状态，请先查看任务栏再试。';
    }
  }
  return {takeDesktop,desktopDone,remove(){disposed=true;clearTimeout(timer)}};
}

// Merge only the field edited by this control. A second document may have
// already accepted a transfer, or a newer build may own additional fields.
function leafSaveOpening(key,read,prefs,field){
  const raw=localStorage.getItem(key);
  const prior=raw===null?{}:JSON.parse(raw);
  if(!prior||typeof prior!=='object'||Array.isArray(prior))return false;
  const current=read();
  if(Object.hasOwn(prior,'mode')&&
    (prior.mode!==current.mode||prior.sound!==current.sound||prior.volume!==current.volume))return false;
  const next=leafStartupOptions().merge(prior,current,{[field]:prefs[field]});
  if(localStorage.getItem(key)!==raw)return false;
  const text=JSON.stringify(next);
  localStorage.setItem(key,text);
  return localStorage.getItem(key)===text;
}
