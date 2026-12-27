// Desktop-only preferences belong to this app profile, independently of the
// wallpaper. Focus mode is temporary and never changes CLI permission.
function leafStartupOptions(){
  const key='leafvein.startup.v1';
  // Use the limited's language preference without rewriting the startup settings.
  const voiceKey='leafvein.voice.v1';
  const languages=null /* VOICE_LANGUAGES */;
  function readVoice(){
    try{
      const id=localStorage.getItem(voiceKey);
      if(Object.hasOwn(languages,id))return id;
    }catch{}
    return 'ja';
  }
  const defaults={mode:'trace',sound:false,volume:45,frame:'auto',live:true,switchMotion:true,landing:'resume'};
  const frames={auto:'自适应',contain:'完整',cover:'铺满'};
  function read(){
    try{
      const p=JSON.parse(localStorage.getItem(key));
      if(p&&['off','trace','short','full'].includes(p.mode)&&typeof p.sound==='boolean'&&
         Number.isInteger(p.volume)&&p.volume>=1&&p.volume<=100)
        return {mode:p.mode,sound:p.sound,volume:p.volume,
          frame:typeof p.frame==='string'&&Object.hasOwn(frames,p.frame)?p.frame:defaults.frame,
          live:typeof p.live==='boolean'?p.live:defaults.live,
          switchMotion:typeof p.switchMotion==='boolean'?p.switchMotion:defaults.switchMotion,
          landing:p.landing==='new'?'new':'resume'};
    }catch{}
    return {...defaults};
  }
  return {key,frames,read,voiceKey,languages,readVoice};
}
function leafSettings(ui,{artUrl,custom=false,modes,meter,metrics,onTone,onTypography},{watch,enable,queue,arrival,print}){
  const {root,trigger,el,button,icon,get}=ui;
  const limited=typeof leafWorkspaceLimited!=='undefined' && leafWorkspaceLimited;
  const seen=Symbol.for('leafvein.intro.v1');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {key,frames,read,voiceKey,languages,readVoice}=leafStartupOptions();
  let voice=readVoice(),voiceStored=true;
  let prefs=read(),quiet=false,trace=null,toastTimer=0,stored=true,disposed=false,settingsReady=false;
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
  const tablist=el('div',card,'settings-tabs');
  tablist.setAttribute('role','tablist');tablist.setAttribute('aria-label','设置分组');
  const body=el('div',card,'content');
  const groups={workspace:'工作区',appearance:'外观排版',alerts:'提醒开屏'};
  const ids=Object.keys(groups);
  const panels={};
  for(const [index,id] of ids.entries()){
    const tab=button(tablist,'tab-'+id,groups[id]);
    const panel=panels[id]=el('div',body);
    panel.id='lv-panel-'+id;
    tab.setAttribute('role','tab');tab.setAttribute('aria-controls',panel.id);
    panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
    tab.onclick=()=>{if(panel.hidden)selectTab(id)};
    tab.onkeydown=e=>{
      if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
      e.preventDefault();
      const step=e.key==='ArrowRight'?1:-1;
      selectTab(ids[(index+step+ids.length)%ids.length]);
    };
  }
  const {workspace,appearance:appearancePanel,alerts}=panels;
  function selectTab(id){
    if(!ids.includes(id))id='workspace';
    if(menu.open&&!appearancePanel.hidden&&id!=='appearance')appearance?.cancel();
    tablist.dataset.active=id;
    for(const name of ids){
      const tab=get('tab-'+name),active=name===id;
      tab.setAttribute('aria-selected',String(active));
      tab.tabIndex=active?0:-1;
      panels[name].hidden=!active;
    }
    body.scrollTop=0;
    if(menu.open)get('tab-'+id).focus({preventScroll:true});
  }
  selectTab('workspace');
  // Appearance and typography each append their own separator.
  const appearance=onTone?leafAppearance(ui,appearancePanel,watch,onTone,syncSaved):null;
  const typography=onTypography&&typeof leafTypography==='function'?leafTypography(ui,appearancePanel,watch,onTypography,syncSaved):null;
  const themeSlots=typeof leafThemeSlotsUI==='function'?leafThemeSlotsUI({ui,body:appearancePanel,watch,syncSaved}):null;
  const layout=button(workspace,'edit','窗口布局','tune',true);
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
  // Independent of startup choices and of the launcher's CLI permission.
  const metricKey='leafvein.meters.v1';
  let metricStored=true,quotaWanted=true;
  const toggles=el('div',workspace,'meter-switches');
  const quota=rowSwitch(toggles,'show-quota','剩余额度','meter');
  const speed=rowSwitch(toggles,'show-speed','输出速度','speed');
  const help=el('div',workspace,'meter-help');
  help.id='lv-meter-help';
  for(const sw of [quota,speed])sw.setAttribute('aria-describedby',help.id);
  quota.disabled=!meter;
  function loadMeters(){
    let p;
    try{p=JSON.parse(localStorage.getItem(metricKey))}catch{}
    quotaWanted=p?.quota!==false;
    quota.checked=!!meter&&quotaWanted;
    // Permission to read CLI quota never enables assistant text sampling.
    speed.checked=p?.speed===true;
    metricStored=true;
  }
  function syncMeters(){
    metrics?.configure(quota.checked,speed.checked);
    help.textContent=[
      limited?'兼容启动时不查询剩余额度。':!meter?'显示额度需要在 Settings.cmd 中允许查询。':'',
      speed.checked?'t/s 为每秒输出的 token 数。≈ 为本机近 3 秒估算，收到用量后显示分段均速。':
        '开启测速后，在本机统计当前助手新增的文字，不保存正文。'
    ].filter(Boolean).join(' ');
    help.hidden=!help.textContent;
  }
  loadMeters();
  quota.onchange=speed.onchange=()=>{
    if(meter)quotaWanted=quota.checked;
    const data=JSON.stringify({quota:quotaWanted,speed:speed.checked});
    try{localStorage.setItem(metricKey,data);metricStored=localStorage.getItem(metricKey)===data}
    catch{metricStored=false}
    syncMeters();syncSaved();
  };
  watch(window,'storage',e=>{
    if(e.key===metricKey||e.key===null){loadMeters();syncMeters();syncSaved()}
  });
  const focus=rowSwitch(workspace,'focus','专注模式','focus');
  const note=el('div',workspace,'note');
  const motionRow=el('div',workspace,'motion-row');
  const motion=rowSwitch(motionRow,'switch-motion','切换对话动效','switch');
  const tryMotion=button(motionRow,'switch-preview','试播','play',true);
  tryMotion.setAttribute('aria-label','试播切换对话动效');
  const motionHint=el('div',workspace,'note');
  motionHint.id='lv-motion-hint';motion.setAttribute('aria-describedby',motionHint.id);
  const landing=el('div',workspace,'framing landing','启动后');
  const destinations=el('div',landing,'tabs');
  destinations.setAttribute('role','group');destinations.setAttribute('aria-label','启动后');
  const landings={resume:'保留上次页面',new:'进入新聊天'};
  for(const [id,label] of Object.entries(landings)){
    const option=button(destinations,'landing-'+id,label);
    option.onclick=()=>{prefs.landing=id;save()};
  }
  const landingNote=el('div',workspace,'frame-hint','完整退出后再启动时生效。');
  landingNote.id='lv-landing-note';destinations.setAttribute('aria-describedby',landingNote.id);
  const voiceRow=el('div',alerts,'framing voice-choice','配音语言');
  const voiceGroup=el('div',voiceRow,'tabs');
  voiceGroup.setAttribute('role','group');voiceGroup.setAttribute('aria-label','配音语言');
  for(const [id,label] of Object.entries(languages)){
    const option=button(voiceGroup,'voice-'+id,label);
    option.onclick=()=>{
      voice=id;
      try{localStorage.setItem(voiceKey,id);voiceStored=localStorage.getItem(voiceKey)===id}
      catch{voiceStored=false}
      sync();
    };
  }
  el('div',alerts,'frame-hint','开屏、休息、任务完成和审批共用一种配音。');
  watch(window,'storage',e=>{
    if(e.key===voiceKey||e.key===null){voice=readVoice();voiceStored=true;sync()}
  });
  el('div',alerts,'caption','提醒');
  const quietHours=typeof leafQuietHoursUI==='function'?leafQuietHoursUI({ui,body:alerts,watch,syncSaved}):null;
  const whispers=typeof leafWhispers==='function'?leafWhispers({
    ui,body:alerts,menu,print,watch,syncSaved,close,metrics,custom,voice,languages,
    blocked:()=>disposed||quiet||ui.dialog.open||movie.hasMedia()||!!quietHours?.suppressed()
  }):null;
  const completion=typeof leafCompletionAlert==='function'?leafCompletionAlert({
    ui,body:alerts,menu,watch,syncSaved,voice,
    blocked:()=>disposed||!!quietHours?.suppressed(),focused:()=>quiet,
    hold:()=>ui.dialog.open||movie.hasMedia()
  }):null;
  el('hr',alerts);
  const cap=el('div',alerts,'caption','开屏动效');
  const preview=button(cap,'preview','预览','play',true);
  const modesRow=el('div',alerts,'tabs');
  modesRow.setAttribute('role','group');modesRow.setAttribute('aria-label','开屏动效');
  const choices={off:'关闭',trace:'双环',short:'6 秒',full:'14 秒'};
  const descriptions={off:'下次打开时直接进入工作区。',trace:'档案渐显后，双环描出 · 约 2.8 秒',
    short:'晨露 · 眨眼敬礼，回到工作区时描出双环。',full:'晨露 · 流形带出工作区，左上角双环随之描出。'};
  for(const [id,name] of Object.entries(choices)){
    const choice=button(modesRow,'mode-'+id,name);
    choice.disabled=!['trace','off',...modes].includes(id);
    if(choice.disabled)choice.title='未找到对应的本地影片，请检查 cinema 文件夹';
    choice.onclick=()=>{prefs.mode=id;save()};
  }
  const summary=el('div',alerts,'summary');summary.setAttribute('role','status');
  const audio=el('div',alerts,'audio');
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
  el('hr',workspace);
  const shortcuts=button(workspace,'shortcuts','启动快捷方式','shortcut',true);
  shortcuts.className='action';
  if(limited){
    shortcuts.disabled=true;
    el('span',shortcuts,'','兼容启动时停用');
  }else{
    shortcuts.setAttribute('aria-haspopup','dialog');
    el('span',shortcuts,'','管理');icon(shortcuts,'next');
  }
  const shortcutText=limited?'再次打开时，请使用同一份叶脉启动程序。':'点「管理」可查看启动设置位置。更改快捷方式前会再次确认。';
  const entry=el('div',workspace,'shortcut-info',shortcutText);
  entry.setAttribute('role','status');
  const hotkeys=typeof leafHotkeysUI==='function'?leafHotkeysUI({
    ui,body:workspace,watch,syncSaved,
    actions:{
      focus:()=>changeFocus(!quiet),
      appearance:()=>{
        const dark=document.documentElement.getAttribute('data-dream-shell')==='dark';
        get(dark?'tone-light':'tone-dark')?.click();
      },
      mute:()=>{prefs.sound=!prefs.sound;save()}
    }
  }):null;
  const health=typeof leafHealthUI==='function'?leafHealthUI({ui,body:workspace}):null;
  let shortcutUntil=0,shortcutTimer=0;
  function shortcutDone(ok){
    clearTimeout(shortcutTimer);shortcutUntil=0;
    if(disposed||limited)return;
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
  const hooks={watch,prepareMark(){
    if(disposed||quiet||reduced.matches||!artUrl){arrival?.reveal();return}
    trace=rhineEntry(artUrl,true,arrival?.reveal);
    trace?.hold();
    return trace;
  },finished:(preview,error)=>{
    if(preview&&!disposed&&!document.hidden){open();get('preview').focus({preventScroll:true})}
    whispers?.resume();
    completion?.resume?.();
    if(error)message(error);
  }};
  const movie=arrival?.movie||leafMovie(ui,hooks);
  let adopting=!!arrival?.movie;
  watch(ui.dialog,'close',()=>completion?.resume());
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
  let appliedVoice;
  function sync(){
    if(appliedVoice!==voice){
      whispers?.setLanguage(voice);
      completion?.setLanguage(voice);
      if(completion)health?.setVoiceCounts(completion.counts());
      appliedVoice=voice;
    }
    const film=['full','short'].includes(prefs.mode);
    const missing=film&&!modes.includes(prefs.mode);
    for(const k of Object.keys(choices))get('mode-'+k).setAttribute('aria-pressed',String(prefs.mode===k));
    for(const k of Object.keys(landings))get('landing-'+k).setAttribute('aria-pressed',String(prefs.landing===k));
    focus.checked=quiet;
    if(menu.open)whispers?.describe();
    completion?.sync();quietHours?.sync();hotkeys?.sync();themeSlots?.sync();
    note.hidden=!quiet;
    note.textContent='已暂时隐藏档案、标志和数据，布局保留。';
    motion.checked=prefs.switchMotion;
    motion.disabled=quiet||reduced.matches;
    tryMotion.disabled=motion.disabled;
    motionHint.textContent=reduced.matches?'系统已减少动态效果，切换动效暂停。':
      quiet?'退出专注模式后恢复动效偏好。':
      prefs.switchMotion?'光带沿对话栏上沿掠过。':'已关闭，试播不会更改设置。';
    if(motion.disabled||!prefs.switchMotion)stopSweep();
    summary.textContent=missing?'找不到选中的影片。请检查 cinema 文件夹。':
      reduced.matches&&film?'系统已减少动态效果。可手动预览影片，水波转场已暂停。':
      reduced.matches&&prefs.mode==='trace'?'系统已减少动态效果，双环描线已暂停。':
      quiet&&prefs.mode==='trace'?'退出专注模式后可预览双环。':descriptions[prefs.mode];
    preview.disabled=missing||prefs.mode==='off'||(!film&&(reduced.matches||quiet));
    for(const id of Object.keys(languages))get('voice-'+id).setAttribute('aria-pressed',String(id===voice));
    audio.hidden=!film;sound.checked=prefs.sound;
    live.disabled=reduced.matches;live.checked=prefs.live&&!live.disabled;
    for(const k of Object.keys(frames))get('frame-'+k).setAttribute('aria-pressed',String(prefs.frame===k));
    if(film)updateFrameHint();
    slider.value=prefs.volume;slider.style.setProperty('--pct',prefs.volume+'%');
    value.textContent=prefs.volume+'%';slider.setAttribute('aria-valuetext',value.textContent);
    syncSaved();
  }
  function syncSaved(){
    if(!settingsReady)return;
    const ok=stored&&voiceStored&&metricStored&&(!appearance||appearance.stored())&&(!whispers||whispers.stored())&&
      (!completion||completion.stored())&&(!typography||typography.stored())&&
      (!quietHours||quietHours.stored())&&(!hotkeys||hotkeys.stored())&&(!themeSlots||themeSlots.stored());
    saved.textContent=ok?'偏好自动保存在本机':'无法保存，仅本次生效';
    saved.classList.toggle('warning',!ok);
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
  function changeFocus(on){quiet=on;if(on)whispers?.suspend();stopTrace();sync();queue()}
  function close(){
    if(!menu.open)return;
    appearance?.close();whispers?.close();completion?.close();
    menu.close();trigger.setAttribute('aria-expanded','false');
  }
  function open(){
    if(menu.open||disposed||ui.dialog.open||movie.active())return;
    stopSweep();toast.hidden=true;whispers?.open();appearance?.open();sync();menu.showModal();trigger.setAttribute('aria-expanded','true');
    selectTab(tablist.dataset.active);
  }
  function show(preview){
    if(prefs.mode==='off'||(reduced.matches&&!preview))return;
    stopSweep();stopTrace();
    if(prefs.mode==='trace'){
      if(!quiet){trace=rhineEntry(artUrl,true,arrival?.reveal);trace?.start()}
    }else if(modes.includes(prefs.mode)){
      movie.play(prefs.mode,{...prefs,voice},preview);
    }else message('未找到《晨露》影片。可在右下角切换开屏动效。');
  }
  function start(){
    if(disposed||document.hidden||!trigger.isConnected||trigger.hidden)return;
    if(adopting){
      adopting=false;
      movie.adopt(hooks);
      return;
    }
    if(document[seen])return;
    if(modes.includes(prefs.mode)&&typeof window.__leafVeinOpeningReady!=='function')return;
    // A new conversation and a watcher re-attachment are not new startups.
    document[seen]=true;
    if(!ui.dialog.open&&!menu.open&&!document.querySelector('dialog[open]'))show(false);
  }
  // Only the first, verified main window of a newly launched process may
  // change pages. The user can always take over while the shell is loading.
  let cancelLanding=null,landingUsed=false;
  function ready(cold=false){
    start();
    if(landingUsed||disposed)return;
    landingUsed=true;
    // A sound choice made on the modal plate is not workspace interaction.
    const plateChoice=movie.active()&&movie.choseSound();
    if(cold!==true||prefs.landing!=='new'||(!plateChoice&&navigator.userActivation?.hasBeenActive))return;
    const until=performance.now()+5000;
    const pending=new AbortController();
    let timer=0;
    cancelLanding=()=>{
      clearTimeout(timer);
      pending.abort();
      cancelLanding=null;
    };
    // A restored thread can temporarily mount an editor before the client
    // resolves its ownership. Give it time to settle without inspecting text.
    const hasDraft=shell=>{
      if(shell.querySelector('[data-testid="composer-attachment"],[data-testid="attachment-thumbnail"],[data-testid="remove-attachment"],textarea'))return true;
      for(const input of shell.querySelectorAll('[contenteditable=true]')){
        if(!input.getClientRects().length||input.matches(':empty'))continue;
        const p=input.firstElementChild;
        if(input.childNodes.length!==1||p?.tagName!=='P'||p.childNodes.length!==p.children.length||
           Array.from(p.children).some(n=>!n.matches('br,span.ProseMirror-widget[aria-hidden=true][contenteditable=false],img.ProseMirror-separator')))return true;
      }
      return false;
    };
    // While the modal plays, the app cannot focus the page it opens.
    // Return the caret once, only on an empty new page with no other focus.
    const focusNewChat=()=>{
      const filmFocus=document.activeElement===root.host&&get('cinema').contains(root.activeElement);
      if(disposed||document.hidden||!document.hasFocus()||(!filmFocus&&document.activeElement!==document.body)||
         menu.open||ui.dialog.open||document.querySelector('dialog[open],[aria-modal=true]'))return;
      const main=document.querySelector('main[data-ds-part="main"]');
      if(!main||main.querySelector('[data-ds-part="thread"]')||hasDraft(main))return;
      const editors=main.querySelectorAll('[data-ds-part="composer"] [contenteditable=true]');
      const field=editors[0];
      if(editors.length===1&&field.isContentEditable&&!field.closest('[inert],[aria-disabled=true]')&&
         field.checkVisibility({visibilityProperty:true,opacityProperty:true}))field.focus({preventScroll:true});
    };
    const tryLanding=()=>{
      if(disposed||document.hidden||menu.open||ui.dialog.open||prefs.landing!=='new'||
         document.querySelector('dialog[open],[aria-modal=true]')||performance.now()>=until)return cancelLanding();
      const shell=document.querySelector('main[data-ds-part="main"]');
      // With the sidebar closed, Codex moves the action into the active
      // page's own titlebar. Never search message content for a named button.
      const sidebar=document.querySelector('aside[data-ds-part="sidebar"]');
      const nav=sidebar?.getClientRects().length?sidebar:null;
      // In a shared local frame only the active inner lane carries "true".
      // The header is its sibling. Never consider a cached, inactive frame.
      const group=nav||shell?.closest(
        ':is([data-app-shell-active-page=true],[data-app-shell-shared-local-frame=true]) [data-app-shell-page-surface=true]');
      const target=nav?'[data-sidebar-primary-navigation] [data-sidebar-nav-list] button':
        'header[data-app-shell-titlebar=true][data-ds-part=header] [data-app-shell-header-slot=start] '+
        '[data-app-shell-control-edge=left] button[aria-label]';
      const actions=Array.from(group?.querySelectorAll(target)||[]).filter(b=>
        b.type==='button'&&!b.matches(':disabled,[aria-disabled=true]')&&
        !b.closest('[data-app-action-sidebar-thread-row],[inert],[aria-hidden=true],main,article,[data-message-author-role]')&&
        b.checkVisibility({visibilityProperty:true,opacityProperty:true})&&
        /^(新聊天|新对话|新建聊天|新建对话|New chat|New thread|New conversation)$/i.test(
          (b.getAttribute('aria-label')||b.textContent).trim()));
      const thread=shell?.querySelector('[data-ds-part="thread"]');
      if(!thread||thread.closest('[data-app-shell-active-page=false]')||!actions.length||hasDraft(shell)){
        timer=setTimeout(tryLanding,200);return;
      }
      cancelLanding();
      if(actions.length!==1)return;
      if(movie.active())get('cinema').addEventListener('close',focusNewChat,{once:true});
      actions[0].click();
    };
    const options={capture:true,passive:true,signal:pending.signal};
    for(const name of ['pointerdown','keydown','beforeinput','wheel'])window.addEventListener(name,e=>{
      if(e.isTrusted&&!e.composedPath().includes(root))cancelLanding();
    },options);
    document.addEventListener('visibilitychange',cancelLanding,options);
    tryLanding();
  }
  function position({left,top,w,h,scale=1,paperTop},editor){
    const right=Math.max(0,innerWidth-left-w*scale),bottom=Math.max(0,innerHeight-top-h*scale);
    const small=w<865;
    // These values come from the existing pane measurement. No DOM reads
    // are needed in the click handler, even with a preview open on the right.
    track.style.left=Math.ceil(left)+'px';
    track.style.width=Math.max(0,Math.floor(left+w*scale)-Math.ceil(left))+'px';
    track.style.top=Math.round(top+Math.max(0,(paperTop??0)*scale-3))+'px';
    trigger.toggleAttribute('data-small',small);
    const x=right+(small?0:18);
    let y=bottom+(small?Math.min(166,Math.round(h*.34)):17);
    if(small&&editor?.width&&editor.right>innerWidth-right-27){
      // Leave six pixels above the input and keep the 23 x 37 tab below the toolbar.
      const limit=innerHeight-top-(paperTop??0)*scale-39;
      y=Math.max(y,Math.min(limit,innerHeight-editor.top+6));
    }
    trigger.style.right=x+'px';trigger.style.bottom=y+'px';
    whispers?.anchor(x,y,w*scale,small);
    menu.style.setProperty('--dock-right',Math.max(10,Math.min(right+18,innerWidth-368))+'px');
    menu.style.setProperty('--dock-bottom',Math.max(10,Math.min(bottom+59,innerHeight-498))+'px');
  }
  trigger.onclick=open;
  get('dismiss').onclick=get('done').onclick=close;
  menu.oncancel=e=>{e.preventDefault();if(!appearance?.cancel())close()};
  menu.onclick=e=>{if(e.target===menu)close()};
  menu.onkeydown=e=>{
    e.stopPropagation();
    // Repeated native dialog cancel events need not be cancelable. Dismiss
    // the inline location picker first, leaving the settings dialog open.
    if(e.key==='Escape'&&!e.isComposing&&(e.repeat||appearance?.cancel()))e.preventDefault();
  };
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
  watch(window,'resize',()=>{
    if(menu.open&&!audio.hidden)updateFrameHint();
    if(health&&!health.controls.hidden)health.syncWindow();
  });
  watch(document,'visibilitychange',()=>{
    if(document.hidden){
      stopSweep();
      // On hide, the movie releases media without the normal finished callback.
      completion?.resume();
    }else start();
  });
  watch(reduced,'change',()=>{if(reduced.matches){stopTrace();movie.stop()}sync()});
  function suspend(){
    close();whispers?.suspend();completion?.suspend();stopSweep();stopTrace();
    if(disposed||!adopting)movie.stop('',false);
  }
  settingsReady=true;
  syncMeters();sync();
  return {
    position,start,switched,suspend,whispers,completion,quiet:()=>quiet,
    syncTone(){appearance?.syncTone();if(health&&!health.controls.hidden)health.syncWindow()},
    opening:{...movie.bridge,ready,takeShortcut,shortcutDone,location:appearance?.location},
    beforeLayout(){suspend();if(quiet)changeFocus(false)},
    remove(){disposed=true;completion?.remove();cancelLanding?.();clearTimeout(toastTimer);clearTimeout(shortcutTimer);suspend();quietHours?.remove();hotkeys?.remove();health?.remove();appearance?.remove()}
  };
}
