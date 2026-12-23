// Desktop-only preferences belong to this app profile, independently of the
// wallpaper. Focus mode is temporary and never changes CLI permission.
function leafSettings(ui,{artUrl,modes,meter},{watch,enable,queue}){
  const {root,trigger,el,button,icon,get}=ui;
  const key='leafvein.startup.v1',seen=Symbol.for('leafvein.intro.v1');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const defaults={mode:'trace',sound:false,volume:45,frame:'auto',live:true,switchMotion:true};
  const frames={auto:'自适应',contain:'完整',cover:'铺满'};
  function read(){
    try{
      const p=JSON.parse(localStorage.getItem(key));
      if(p&&['off','trace','short','full'].includes(p.mode)&&typeof p.sound==='boolean'&&
         Number.isInteger(p.volume)&&p.volume>=1&&p.volume<=100)
        return {mode:p.mode,sound:p.sound,volume:p.volume,
          frame:typeof p.frame==='string'&&Object.hasOwn(frames,p.frame)?p.frame:defaults.frame,
          live:typeof p.live==='boolean'?p.live:defaults.live,
          switchMotion:typeof p.switchMotion==='boolean'?p.switchMotion:defaults.switchMotion};
    }catch{}
    return {...defaults};
  }
  let prefs=read(),quiet=false,trace=null,toastTimer=0,stored=true,disposed=false;
  function makeTrack(parent){
    const line=el('div',parent,'thread-track');
    line.setAttribute('aria-hidden','true');
    el('div',line,'thread-ray');
    return line;
  }
  const track=makeTrack(root);track.id='lv-switch-track';
  let sweep=null,fromRow=false;
  const menu=el('dialog',root,'menu');
  menu.id='lv-settings';menu.setAttribute('aria-labelledby','lv-settings-title');
  trigger.setAttribute('aria-controls',menu.id);
  const card=el('section',menu,'dock');
  const head=el('header',card);
  ui.heading(head,'叶脉设置','lv-settings-title');
  el('span',head,'section-code','RL / 09').setAttribute('aria-hidden','true');
  button(head,'dismiss','关闭设置 · Esc','close');
  const localTrack=makeTrack(head);
  const body=el('div',card,'content');
  el('div',body,'caption','工作区');
  const layout=button(body,'edit','窗口布局','tune',true);
  layout.className='action';
  el('kbd',layout,'','Ctrl + Alt + L');icon(layout,'next');
  layout.setAttribute('aria-keyshortcuts','Control+Alt+L');
  const rowSwitch=(parent,id,name,symbol)=>{
    const row=el('label',parent,'switch');
    icon(row,symbol);row.append(name);
    const sw=el('input',row);
    sw.type='checkbox';sw.setAttribute('role','switch');sw.id='lv-'+id;
    return sw;
  };
  const focus=rowSwitch(body,'focus','专注模式','focus');
  const note=el('div',body,'note');
  const motionRow=el('div',body,'motion-row');
  const motion=rowSwitch(motionRow,'switch-motion','切换对话动效','switch');
  const tryMotion=button(motionRow,'switch-preview','试播','play',true);
  tryMotion.setAttribute('aria-label','试播切换对话动效');
  const motionHint=el('div',body,'note');
  motionHint.id='lv-motion-hint';motion.setAttribute('aria-describedby',motionHint.id);
  el('hr',body);
  const cap=el('div',body,'caption','开屏动效');
  const preview=button(cap,'preview','预览','play',true);
  const modesRow=el('div',body,'tabs');
  modesRow.setAttribute('role','group');modesRow.setAttribute('aria-label','开屏动效');
  const choices={off:'关闭',trace:'双环',short:'6 秒',full:'14 秒'};
  const descriptions={off:'下次打开时直接进入工作区。',trace:'双环描出，档案渐显 · 约 2.8 秒',
    short:'晨露 · 眨眼敬礼，指尖泛起水波。',full:'晨露 · 从回眸到流形带出工作区。'};
  for(const [id,name] of Object.entries(choices)){
    const choice=button(modesRow,'mode-'+id,name);
    choice.disabled=!['trace','off',...modes].includes(id);
    if(choice.disabled)choice.title='未找到对应的本地影片，请检查 cinema 文件夹';
    choice.onclick=()=>{prefs.mode=id;save()};
  }
  const summary=el('div',body,'summary');summary.setAttribute('role','status');
  const audio=el('div',body,'audio');
  const framing=el('div',audio,'framing','画幅');
  const group=el('div',framing,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','开屏画幅');
  for(const [id,label] of Object.entries(frames)){
    const option=button(group,'frame-'+id,label);
    option.onclick=()=>{prefs.frame=id;save()};
  }
  const hint=el('div',audio,'frame-hint');hint.setAttribute('role','status');
  const live=rowSwitch(audio,'live','水波展开当前工作区','ripple');
  const sound=rowSwitch(audio,'sound','播放声音','speaker');
  const level=el('div',audio,'row');
  const label=el('label',level,'','音量');
  const slider=el('input',level);slider.id='lv-volume';label.htmlFor=slider.id;
  slider.type='range';slider.min=1;slider.max=100;slider.step=1;
  const value=el('span',level,'number');
  el('hr',body);
  const shortcuts=button(body,'shortcuts','启动快捷方式','shortcut',true);
  shortcuts.className='action';shortcuts.setAttribute('aria-haspopup','dialog');
  el('span',shortcuts,'','管理');icon(shortcuts,'next');
  const shortcutText='新建、替换或还原，确认后生效。';
  const entry=el('div',body,'shortcut-info',shortcutText);
  entry.setAttribute('role','status');
  let shortcutUntil=0,shortcutTimer=0;
  function shortcutDone(ok){
    clearTimeout(shortcutTimer);shortcutUntil=0;
    if(disposed)return;
    if(ok==='open'){entry.textContent='请在 Windows 窗口中选择启动入口。';return}
    shortcuts.disabled=false;
    entry.toggleAttribute('data-problem',!ok);
    entry.textContent=ok?shortcutText:'未能打开管理窗口。请运行安装目录里的 Shortcut.cmd。';
    if(!ok&&!menu.open)message(entry.textContent);
  }
  function takeShortcut(){
    if(!shortcutUntil||performance.now()>shortcutUntil||disposed||!menu.open||document.hidden||
       !document.hasFocus()||!navigator.userActivation.isActive)return false;
    shortcutUntil=0;
    return true;
  }
  shortcuts.onclick=e=>{
    if(!e.isTrusted||!navigator.userActivation.isActive||shortcuts.disabled)return;
    if(typeof window.__leafVeinOpeningReady!=='function'){shortcutDone(false);return}
    shortcuts.disabled=true;
    entry.removeAttribute('data-problem');entry.textContent='正在打开快捷方式管理…';
    shortcutUntil=performance.now()+2000;
    shortcutTimer=setTimeout(()=>shortcutDone(false),5000);
    try{window.__leafVeinOpeningReady('shortcuts')}catch{shortcutDone(false)}
  };
  const foot=el('footer',card);
  const saved=el('span',foot,'saved');saved.setAttribute('role','status');
  button(foot,'done','完成');
  const toast=el('div',root,'toast');toast.setAttribute('role','status');toast.hidden=true;
  const movie=leafMovie(ui,{watch,finished:(preview,error)=>{
    if(preview&&!disposed&&!document.hidden){open();get('preview').focus({preventScroll:true})}
    if(error)message(error);
  }});
  // One narrow compositor animation, never a transition on a conversation.
  // A trusted row click can start it before the client restores the pane.
  function stopSweep(){
    sweep?.cancel();sweep=null;fromRow=false;
  }
  function sweepLine(sample=false){
    if(disposed||document.hidden||trigger.hidden||quiet||reduced.matches||movie.active()||
       ui.dialog.open||(!sample&&(!prefs.switchMotion||menu.open))||!track.animate)return;
    if(sweep?.playState==='running')return;
    // Only a deliberate preview needs to check whether the menu covers the seam.
    const covered=sample&&head.getBoundingClientRect().top<track.getBoundingClientRect().bottom;
    const ray=(covered?localTrack:track).firstElementChild;
    const end=covered?head.clientWidth+'px':track.style.width;
    if(!end||end==='0px')return;
    sweep=ray.animate([
      {transform:'translateX(calc(-100% - 20px))',opacity:0},
      {opacity:1,offset:.14},
      {opacity:1,offset:.69},
      {transform:'translateX('+end+')',opacity:0}
    ],{duration:560,easing:'cubic-bezier(.25,.1,.36,1)'});
  }
  const threadRow='[data-app-action-sidebar-thread-row]';
  watch(window,'click',e=>{
    if(!prefs.switchMotion||!e.isTrusted)return;
    fromRow=false;
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const row=e.target?.closest?.(threadRow);
    if(!row||row.getAttribute('data-app-action-sidebar-thread-active')==='true'||
       e.target.closest('button,a,input,select,textarea,[role="button"],[contenteditable="true"],'+threadRow)!==row)return;
    fromRow=true;sweepLine();
  },true);
  watch(window,'keydown',()=>{fromRow=false},true);
  function switched(){
    // The ensuing page mutation belongs to this click. A page activated
    // from a shortcut instead gets a single sweep at mount time.
    if(!fromRow)sweepLine();
    fromRow=false;
  }
  function message(text){
    if(menu.open){summary.textContent=text;return}
    toast.hidden=false;toast.textContent=text;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},5200);
  }
  function sync(){
    const film=['full','short'].includes(prefs.mode);
    const missing=film&&!modes.includes(prefs.mode);
    for(const k of Object.keys(choices))get('mode-'+k).setAttribute('aria-pressed',String(prefs.mode===k));
    focus.checked=quiet;
    note.hidden=!quiet;
    note.textContent=meter?'已隐藏档案、标志和额度，布局保留。':'已隐藏档案和标志，布局保留。';
    motion.checked=prefs.switchMotion;
    motion.disabled=quiet||reduced.matches;
    tryMotion.disabled=motion.disabled;
    motionHint.textContent=reduced.matches?'系统已减少动态效果，切换动效暂停。':
      quiet?'退出专注模式后恢复动效偏好。':
      prefs.switchMotion?'光带沿对话栏上沿掠过。':'已关闭，试播不会更改设置。';
    if(motion.disabled||!prefs.switchMotion)stopSweep();
    summary.textContent=missing?'找不到选中的影片。请检查 cinema 文件夹。':
      reduced.matches&&prefs.mode!=='off'?'系统已减少动态效果，本次不自动播放。':
      quiet&&prefs.mode==='trace'?'退出专注模式后可预览双环。':descriptions[prefs.mode];
    preview.disabled=missing||prefs.mode==='off'||(!film&&(reduced.matches||quiet));
    audio.hidden=!film;sound.checked=prefs.sound;live.checked=prefs.live;
    for(const k of Object.keys(frames))get('frame-'+k).setAttribute('aria-pressed',String(prefs.frame===k));
    if(film)updateFrameHint();
    slider.value=prefs.volume;slider.style.setProperty('--pct',prefs.volume+'%');
    value.textContent=prefs.volume+'%';slider.setAttribute('aria-valuetext',value.textContent);
    saved.textContent=stored?'偏好自动保存在本机':'无法保存，仅本次生效';
    saved.classList.toggle('warning',!stored);
  }
  function updateFrameHint(){
    const f=leafFrame(innerWidth,innerHeight,prefs.frame,prefs.mode);
    const copy=prefs.frame==='cover'?'等比铺满窗口，可能裁去人物或文字。':
      prefs.frame==='contain'?'保留整幅画面，空余处用浅色底纹衔接。':
      f.wing?'保留人物和标志，用浅色底纹延展画面。':'等比贴合窗口，保留人物和标志。';
    if(hint.textContent!==copy)hint.textContent=copy;
  }
  function save(){
    try{
      const data=JSON.stringify(prefs);localStorage.setItem(key,data);
      stored=localStorage.getItem(key)===data;
    }catch{stored=false}
    sync();
  }
  function stopTrace(){trace?.finish();trace=null}
  function changeFocus(on){quiet=on;stopTrace();sync();queue()}
  function close(){
    if(!menu.open)return;
    menu.close();trigger.setAttribute('aria-expanded','false');
  }
  function open(){
    if(menu.open||disposed||ui.dialog.open||movie.active())return;
    stopSweep();toast.hidden=true;sync();menu.showModal();trigger.setAttribute('aria-expanded','true');
    body.scrollTop=0;
    layout.focus({preventScroll:true});
  }
  function show(preview){
    if(prefs.mode==='off'||(reduced.matches&&!preview))return;
    stopSweep();stopTrace();
    if(prefs.mode==='trace'){
      if(!quiet){trace=rhineEntry(artUrl,true);trace?.start()}
    }else if(modes.includes(prefs.mode)){
      movie.play(prefs.mode,prefs,preview);
    }else message('未找到《晨露》影片。可在右下角切换开屏动效。');
  }
  function start(){
    if(disposed||document[seen]||document.hidden||!trigger.isConnected||trigger.hidden)return;
    if(modes.includes(prefs.mode)&&typeof window.__leafVeinOpeningReady!=='function')return;
    // A new conversation and a watcher re-attachment are not new startups.
    document[seen]=true;
    if(!ui.dialog.open&&!menu.open&&!document.querySelector('dialog[open]'))show(false);
  }
  function position({left,top,w,h,scale=1,paperTop}){
    const right=Math.max(0,innerWidth-left-w*scale),bottom=Math.max(0,innerHeight-top-h*scale);
    const small=w<865;
    // These values come from the existing pane measurement. No DOM reads
    // are needed in the click handler, even with a preview open on the right.
    track.style.left=Math.ceil(left)+'px';
    track.style.width=Math.max(0,Math.floor(left+w*scale)-Math.ceil(left))+'px';
    track.style.top=Math.round(top+Math.max(0,(paperTop??0)*scale-3))+'px';
    trigger.toggleAttribute('data-small',small);
    const x=right+(small?0:18),y=bottom+(small?Math.min(166,Math.round(h*.34)):17);
    trigger.style.right=x+'px';trigger.style.bottom=y+'px';
    menu.style.setProperty('--dock-right',Math.max(10,Math.min(right+18,innerWidth-368))+'px');
    menu.style.setProperty('--dock-bottom',Math.max(10,Math.min(bottom+59,innerHeight-498))+'px');
  }
  trigger.onclick=open;
  get('dismiss').onclick=get('done').onclick=close;
  menu.oncancel=e=>{e.preventDefault();close()};
  menu.onclick=e=>{if(e.target===menu)close()};
  menu.onkeydown=e=>e.stopPropagation();
  layout.onclick=enable;
  focus.onchange=()=>changeFocus(focus.checked);
  motion.onchange=()=>{prefs.switchMotion=motion.checked;save()};
  tryMotion.onclick=()=>sweepLine(true);
  live.onchange=()=>{prefs.live=live.checked;save()};
  sound.onchange=()=>{prefs.sound=sound.checked;save()};
  slider.oninput=()=>{prefs.volume=slider.valueAsNumber;prefs.sound=true;sync()};
  slider.onchange=save;
  preview.onclick=()=>{close();show(true)};
  watch(window,'storage',e=>{if(e.key===key){prefs=read();stored=true;sync()}});
  watch(window,'resize',()=>{if(menu.open&&!audio.hidden)updateFrameHint()});
  watch(document,'visibilitychange',()=>{if(document.hidden)stopSweep();else start()});
  watch(reduced,'change',()=>{if(reduced.matches){stopTrace();movie.stop()}sync()});
  function suspend(){close();stopSweep();stopTrace();movie.stop('',false)}
  sync();
  return {
    position,start,switched,suspend,quiet:()=>quiet,opening:{...movie.bridge,ready:start,takeShortcut,shortcutDone},
    beforeLayout(){suspend();if(quiet)changeFocus(false)},
    remove(){disposed=true;clearTimeout(toastTimer);clearTimeout(shortcutTimer);suspend()}
  };
}
