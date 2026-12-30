function leafSettings(ui,{artUrl,custom=false,modes,meter,metrics,onTone},{watch,enable,queue,arrival,print,storageKey,base}){
  const {root,trigger,el,button,icon,get}=ui;
  const limited=typeof leafWorkspaceLimited!=='undefined' && leafWorkspaceLimited;
  const seen=Symbol.for('leafvein.intro.v1');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {key,frames,read,voiceKey,languages,readVoice,interrupted}=leafStartupOptions();
  const skipOpening=interrupted();
  let editNumber=0,writingOpening=false;
  let voice=readVoice(),voiceStored=true;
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
  const appearance=onTone?leafAppearance(ui,body,watch,onTone,syncSaved):null;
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
  // Independent of startup choices and of the launcher's CLI permission.
  const metricKey='leafvein.meters.v1';
  let metricStored=true,quotaWanted=true;
  const toggles=el('div',body,'meter-switches');
  const quota=rowSwitch(toggles,'show-quota','剩余额度','meter');
  const speed=rowSwitch(toggles,'show-speed','输出速度','speed');
  const help=el('div',body,'meter-help');
  const gauge=leafQuotaOptions({ui,panel:body,metrics,quota,print,watch,queue,syncSaved});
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
      limited?'兼容启动时不查询剩余额度。':!meter?'本次未启用额度查询。若已在 Settings.cmd 中允许查询，请检查额度组件并重新启动叶脉。':'',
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
  const focus=rowSwitch(body,'focus','专注模式','focus');
  const note=el('div',body,'note');
  const motionRow=el('div',body,'motion-row');
  const motion=rowSwitch(motionRow,'switch-motion','切换对话动效','switch');
  const tryMotion=button(motionRow,'switch-preview','试播','play',true);
  tryMotion.setAttribute('aria-label','试播切换对话动效');
  const motionHint=el('div',body,'note');
  motionHint.id='lv-motion-hint';motion.setAttribute('aria-describedby',motionHint.id);
  if(languages){
    const row=el('div',body,'framing voice-choice','配音');
    const group=el('div',row,'tabs');
    group.setAttribute('role','group');group.setAttribute('aria-label','开屏和提醒配音');
    el('div',body,'frame-hint','开屏与休息提醒共用，字幕保持中文。');
    for(const [id,label] of Object.entries(languages)){
      const option=button(group,'voice-'+id,label);
      option.onclick=()=>{
        voice=id;
        try{localStorage.setItem(voiceKey,id);voiceStored=localStorage.getItem(voiceKey)===id}
        catch{voiceStored=false}
        sync();
      };
    }
    watch(window,'storage',e=>{
      if(e.key===voiceKey||e.key===null){voice=readVoice();voiceStored=true;sync()}
    });
  }
  const whispers=typeof leafWhispers==='function'?leafWhispers({
    ui,body,menu,print,watch,syncSaved,close,metrics,custom,voice,
    blocked:()=>disposed||quiet||ui.dialog.open||movie.active()
  }):null;
  const landing=el('div',body,'framing landing','启动后');
  const destinations=el('div',landing,'tabs');
  destinations.setAttribute('role','group');destinations.setAttribute('aria-label','启动后');
  const landings={resume:'保留上次页面',new:'进入新聊天'};
  for(const [id,label] of Object.entries(landings)){
    const option=button(destinations,'landing-'+id,label);
    option.onclick=()=>{prefs.landing=id;save('landing')};
  }
  const landingNote=el('div',body,'frame-hint','完整退出后再启动时生效。');
  landingNote.id='lv-landing-note';destinations.setAttribute('aria-describedby',landingNote.id);
  el('hr',body);
  const cap=el('div',body,'caption','开屏动效');
  const preview=button(cap,'preview','预览','play',true);
  const modesRow=el('div',body,'tabs');
  modesRow.setAttribute('role','group');modesRow.setAttribute('aria-label','开屏动效');
  const choices={off:'关闭',trace:'双环',short:'6 秒',full:'14 秒'};
  const descriptions={off:'下次打开时直接进入工作区。',trace:'档案渐显后，双环描出 · 约 2.8 秒',
    short:'晨露 · 眨眼敬礼，回到工作区时描出双环。',full:'晨露 · 流形带出工作区，左上角双环随之描出。'};
  for(const [id,name] of Object.entries(choices)){
    const choice=button(modesRow,'mode-'+id,name);
    choice.disabled=!['trace','off',...modes].includes(id);
    if(choice.disabled)choice.title='未找到对应的本地影片，请检查 cinema 文件夹';
    choice.onclick=()=>{prefs.mode=id;save('mode')};
  }
  const summary=el('div',body,'summary');summary.setAttribute('role','status');
  const audio=el('div',body,'audio');
  const framing=el('div',audio,'framing','画幅');
  const group=el('div',framing,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','开屏画幅');
  for(const [id,label] of Object.entries(frames)){
    const option=button(group,'frame-'+id,label);
    option.onclick=()=>{prefs.frame=id;save('frame')};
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
  shortcuts.className='action';
  if(limited){
    shortcuts.disabled=true;
    el('span',shortcuts,'','兼容启动时停用');
  }else{
    shortcuts.setAttribute('aria-haspopup','dialog');
    el('span',shortcuts,'','管理');icon(shortcuts,'next');
  }
  const shortcutText=limited?'再次打开时，请使用同一份叶脉启动程序。':'点「管理」可查看启动设置位置。更改快捷方式前会再次确认。';
  const entry=el('div',body,'shortcut-info',shortcutText);
  entry.setAttribute('role','status');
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
  const share=leafOpeningCopy(ui,body,menu,{limited,close,message,
    ready:()=>!disposed&&!movie.active()&&!document.querySelector('dialog[open],[aria-modal=true]'),
    stopLanding:()=>cancelLanding?.(),edition:languages?'voice':'effects',
    profile:leafPreferenceStore({startup:leafStartupOptions(),layoutKey:storageKey,base,reminders:()=>whispers.copyValues()})});
  const inbox=leafOpeningInbox({ui,menu,copy:share,stopLanding:()=>cancelLanding?.(),
    ready:()=>!limited&&!disposed&&!movie.active()&&!document.querySelector('dialog[open],[aria-modal=true]')});
  const desktopTools=leafDesktopTools(ui,body,menu,limited);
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
    if(error)message(error);
  }};
  const movie=arrival?.movie||leafMovie(ui,hooks);
  let adopting=!!arrival?.movie;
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
    for(const k of Object.keys(landings))get('landing-'+k).setAttribute('aria-pressed',String(prefs.landing===k));
    if(languages){
      for(const id of Object.keys(languages))get('voice-'+id).setAttribute('aria-pressed',String(voice===id));
      whispers?.setLanguage(voice);
    }
    focus.checked=quiet;
    if(menu.open)whispers?.describe();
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
    audio.hidden=!film;sound.checked=prefs.sound;
    live.disabled=reduced.matches;live.checked=prefs.live&&!live.disabled;
    for(const k of Object.keys(frames))get('frame-'+k).setAttribute('aria-pressed',String(prefs.frame===k));
    if(film)updateFrameHint();
    slider.value=prefs.volume;slider.style.setProperty('--pct',prefs.volume+'%');
    value.textContent=prefs.volume+'%';slider.setAttribute('aria-valuetext',value.textContent);
    syncSaved();
  }
  function syncSaved(){
    const ok=stored&&voiceStored&&metricStored&&gauge.stored()&&greeting.stored()&&(!appearance||appearance.stored())&&(!whispers||whispers.stored());
    saved.textContent=writingOpening?'正在保存…':ok?'偏好自动保存在本机':'无法保存，仅本次生效';
    saved.classList.toggle('warning',!ok);
  }
  function updateFrameHint(){
    const f=leafFrame(innerWidth,innerHeight,prefs.frame,prefs.mode);
    const copy=prefs.frame==='cover'?'等比铺满窗口，可能裁去人物或文字。':
      prefs.frame==='contain'?'保留整幅画面，空余处用浅色底纹衔接。':
      f.wing?'保留人物和标志，用浅色底纹延展画面。':'等比贴合窗口，保留人物和标志。';
    if(hint.textContent!==copy)hint.textContent=copy;
  }
  async function save(field){
    const edit=++editNumber;
    writingOpening=true;
    const result=share.editOpening(field,prefs[field]);
    sync();
    const ok=await result;
    if(disposed||edit!==editNumber)return;
    writingOpening=false;
    stored=ok;
    if(stored)prefs=read();
    sync();
  }
  function stopTrace(){trace?.finish();trace=null}
  function changeFocus(on){quiet=on;if(on)whispers?.suspend();stopTrace();sync();queue()}
  function close(){
    if(!menu.open)return;
    appearance?.close();whispers?.close();
    menu.close();trigger.setAttribute('aria-expanded','false');
  }
  function open(){
    if(menu.open||disposed||ui.dialog.open||movie.active())return;
    stopSweep();toast.hidden=true;whispers?.open();appearance?.open();sync();menu.showModal();trigger.setAttribute('aria-expanded','true');
    body.scrollTop=0;
    (menu.querySelector('.tones [aria-pressed=true]')||layout).focus({preventScroll:true});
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
    if(document[seen]||skipOpening||interrupted())return;
    if(modes.includes(prefs.mode)&&typeof window.__leafVeinOpeningReady!=='function')return;
    // A new conversation and a watcher re-attachment are not new startups.
    document[seen]=true;
    if(!ui.dialog.open&&!menu.open&&!document.querySelector('dialog[open]'))show(false);
  }
  // Only the first, verified main window of a newly launched process may
  // change pages. The user can always take over while the shell is loading.
  let cancelLanding=null,landingUsed=false;
  function ready(cold=false){
    const failed=Symbol.for('leafvein.setup-failed.v1');
    if(document[failed]){
      delete document[failed];
      message('启动偏好未能保存。请从右下角双环重新设置。');
      return;
    }
    if(skipOpening||interrupted())return;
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
  motion.onchange=()=>{prefs.switchMotion=motion.checked;save('switchMotion')};
  tryMotion.onclick=()=>sweepLine(true);
  live.onchange=()=>{prefs.live=live.checked;save('live')};
  sound.onchange=()=>{prefs.sound=sound.checked;save('sound')};
  slider.oninput=()=>{prefs.volume=slider.valueAsNumber;sync()};
  slider.onchange=()=>save('volume');
  preview.onclick=()=>{close();show(true)};
  watch(window,'storage',e=>{if(e.key===key){prefs=read();stored=true;sync()}});
  watch(window,'resize',()=>{if(menu.open&&!audio.hidden)updateFrameHint()});
  watch(document,'visibilitychange',()=>{if(document.hidden)stopSweep();else start()});
  watch(reduced,'change',()=>{if(reduced.matches){stopTrace();movie.stop()}sync()});
  function suspend(){
    greeting.cancel();close();whispers?.suspend();stopSweep();stopTrace();
    if(disposed||!adopting)movie.stop('',false);
  }
  const greeting=leafHomeGreeting({ui,panel:body,watch,closeMenu:close,syncSaved,
    blocked:editing=>movie.active()||(!editing&&(quiet||menu.open))});
  syncMeters();sync();
  return {
    greeting,gauge,
    position,start,switched,suspend,whispers,syncTone:appearance?.syncTone,quiet:()=>quiet,
    opening:{...movie.bridge,...inbox.api,ready,takeShortcut,shortcutDone,takeDesktop:desktopTools.takeDesktop,desktopDone:desktopTools.desktopDone,location:appearance?.location},
    beforeLayout(){suspend();if(quiet)changeFocus(false)},
    remove(){disposed=true;greeting.remove();inbox.remove();desktopTools.remove();cancelLanding?.();clearTimeout(toastTimer);clearTimeout(shortcutTimer);suspend();appearance?.remove()}
  };
}
