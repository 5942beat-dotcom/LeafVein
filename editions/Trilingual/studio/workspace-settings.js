// Older installations, the wizard and the v2 exchange still supply one default.
// Explicit scene choices stay local. Pin the old opening before a first change
// to the daily default, so neither language picker silently changes the other.
function leafSceneVoices({languages,voiceKey,readVoice}){
  const key='leafvein.voice.scenes.v1';
  const valid=id=>typeof id==='string'&&Object.hasOwn(languages,id);
  const scenes=['opening','portrait','rest','complete','approval'];
  function read(){
    const result={daily:readVoice()};
    try{
      const data=JSON.parse(localStorage.getItem(key));
      if(data&&typeof data==='object'&&!Array.isArray(data))
        for(const name of scenes)if(valid(data[name]))result[name]=data[name];
    }catch{}
    result.opening??=result.daily;
    return result;
  }
  function write(name,id){
    if(name!=='daily'&&!scenes.includes(name))return false;
    if(!valid(id)&&!(id==='follow'&&name!=='daily'&&name!=='opening'))return false;
    try{
      const {daily,...next}=read();
      if(name!=='daily'){
        if(id==='follow')delete next[name];else next[name]=id;
      }
      const text=JSON.stringify(next);
      if(localStorage.getItem(key)!==text){
        localStorage.setItem(key,text);
        if(localStorage.getItem(key)!==text)return false;
      }
      if(name==='daily'){
        localStorage.setItem(voiceKey,id);
        if(localStorage.getItem(voiceKey)!==id)return false;
      }
      return true;
    }catch{return false}
  }
  return {read,write,observes:k=>k===key||k===voiceKey||k===null};
}

function leafVoicePanel(ui,body,opening,store,languages,{watch,custom,change,hear,goOpening}){
  const {button,el,icon}=ui;
  const options=[],samples=new Map();
  const titles={portrait:'点击立绘',rest:'休息提醒',complete:'任务完成',approval:'等待审批'};
  const main=el('section',body,'voice-panel');
  const cap=el('div',main,'caption','配音语言');
  const film=button(cap,'opening-link','开屏设置');
  icon(film,'next');film.onclick=goOpening;
  function group(parent,name,label,prefix,detail=false){
    const row=el('div',parent,'voice-row');
    el('span',row,'voice-label',label);
    const tabs=el('div',row,'tabs');
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label',label);
    const choices=detail?{follow:'跟随',...languages}:languages;
    for(const [id,text] of Object.entries(choices)){
      const b=button(tabs,prefix+'-'+id,text);
      b.onclick=()=>change(name,id);
      options.push({name,id,b});
    }
    if(detail){
      const test=button(row,prefix+'-try','试听'+label,'play');
      test.classList.add('voice-play');
      test.onclick=()=>hear(name);
      samples.set(name,test);
    }
  }
  group(main,'opening','开屏配音','opening-voice');
  group(main,'daily','日常配音','voice');
  const detail=button(main,'voice-details','按场景设置');
  const stamp=el('span',detail);icon(detail,'next');
  const list=el('section',main,'voice-list');
  list.id='lv-voice-list';list.hidden=true;
  detail.setAttribute('aria-controls',list.id);detail.setAttribute('aria-expanded','false');
  el('hr',body);
  const reminders=button(body,'interaction-settings','互动与提醒');
  reminders.className='caption';
  icon(reminders,'next');
  const controls=el('section',body,'voice-controls');
  controls.id='lv-voice-controls';
  reminders.setAttribute('aria-controls',controls.id);
  reminders.setAttribute('aria-expanded','true');
  function expand(advanced,showControls){
    hear(null);
    list.hidden=!advanced;
    controls.hidden=!showControls;
    detail.setAttribute('aria-expanded',String(advanced));
    reminders.setAttribute('aria-expanded',String(showControls));
    change(null);
  }
  detail.onclick=()=>expand(list.hidden,!list.hidden);
  reminders.onclick=()=>expand(false,controls.hidden);
  for(const name of Object.keys(titles)){
    if(name==='portrait'&&custom)continue;
    group(list,name,titles[name],'voice-'+name,true);
  }
  const hint=el('div',list,'frame-hint');
  const listening=el('div',list,'sample-status');
  listening.hidden=true;
  listening.setAttribute('role','status');
  const egg=custom?null:el('div',main,'frame-hint voice-egg');
  group(opening,'opening','开屏配音','film-voice');
  watch(window,'storage',e=>{if(store.observes(e.key))change()});
  function paint(voices,prefs,hasPortraitJa){
    for(const {name,id,b} of options){
      const picked=(voices[name]??'follow')===id;
      b.setAttribute('aria-pressed',String(picked));
      if(id==='follow')b.title='跟随日常配音 · '+languages[voices.daily];
    }
    const count=[...samples.keys()].filter(name=>voices[name]).length;
    stamp.textContent=count?count+' 项单独设置':'全部跟随日常';
    film.firstChild.textContent=(!['short','full'].includes(prefs.mode)?'开屏设置':prefs.sound?'开屏音量 '+prefs.volume+'%':'开屏静音');
    film.setAttribute('aria-label',film.textContent+'，前往开屏设置');
    hint.textContent='选择「跟随」就用日常配音（'+languages[voices.daily]+'）。';
    if(egg){
      const ja=(voices.portrait??voices.daily)==='ja';
      egg.hidden=list.hidden&&ja&&!!hasPortraitJa;
      egg.textContent=!hasPortraitJa?'连点彩蛋仅显示字幕。':
        ja?'连点彩蛋使用日配，提醒音量为零时只显示字幕。':'连点彩蛋仅有日配，当前只显示字幕。';
    }
  }
  function playing(scene,active,message,caption){
    listening.hidden=!active;
    const label=message||'正在试听'+titles[scene];
    listening.textContent=active?label+(caption?'\n'+caption:''):'';
    if(active&&caption&&!list.hidden)listening.scrollIntoView({block:'nearest'});
    const b=samples.get(scene);
    if(!b)return;
    b.toggleAttribute('data-playing',active);
    b.title=(active?'停止试听':'试听')+titles[scene];
    b.setAttribute('aria-label',b.title);
  }
  return {paint,playing,controls};
}


function leafSettings(ui,{artUrl,custom=false,modes,meter,metrics,onTone,onTypography},{watch,enable,queue,arrival,print,storageKey,base}){
  const {root,trigger,el,button,icon,get}=ui;
  const limited=typeof leafWorkspaceLimited!=='undefined' && leafWorkspaceLimited;
  const seen=Symbol.for('leafvein.intro.v1');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const startup=leafStartupOptions();
  const {key,frames,read,languages,interrupted}=startup;
  const voiceStore=leafSceneVoices(startup);
  const skipOpening=interrupted();
  let editNumber=0,writingOpening=false;
  let voices=voiceStore.read(),voiceStored=true;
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
  const groups={workspace:'工作区',appearance:'外观',opening:'开屏',alerts:'声音',tools:'工具'};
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
  const {workspace,appearance:appearancePanel,opening,alerts,tools}=panels;
  function selectTab(id){
    if(!ids.includes(id))id='workspace';
    if(menu.open&&!appearancePanel.hidden&&id!=='appearance')appearance?.cancel();
    if(menu.open&&!alerts.hidden&&id!=='alerts'){
      whispers?.close();completion?.close();
    }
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
  const spine=!custom&&typeof leafSpineRuntime==='function'
    ?leafSpinePortrait(leafSpineRuntime,ui,appearancePanel,print,watch):null;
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
  const gauge=leafQuotaOptions({ui,panel:workspace,metrics,quota,print,watch,queue,syncSaved});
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
  const focus=rowSwitch(workspace,'focus','专注模式','focus');
  const note=el('div',workspace,'note');
  const motionRow=el('div',workspace,'motion-row');
  const motion=rowSwitch(motionRow,'switch-motion','切换对话动效','switch');
  const tryMotion=button(motionRow,'switch-preview','试播','play',true);
  tryMotion.setAttribute('aria-label','试播切换对话动效');
  const motionHint=el('div',workspace,'note');
  motionHint.id='lv-motion-hint';motion.setAttribute('aria-describedby',motionHint.id);
  const landing=el('div',opening,'framing landing','启动后');
  const destinations=el('div',landing,'tabs');
  destinations.setAttribute('role','group');destinations.setAttribute('aria-label','启动后');
  const landings={resume:'保留上次页面',new:'进入新聊天'};
  for(const [id,label] of Object.entries(landings)){
    const option=button(destinations,'landing-'+id,label);
    option.onclick=()=>{prefs.landing=id;save('landing')};
  }
  const landingNote=el('div',opening,'frame-hint','完整退出后再启动时生效。');
  landingNote.id='lv-landing-note';destinations.setAttribute('aria-describedby',landingNote.id);
  const movieSection=el('section',opening,'opening-mode');
  opening.prepend(movieSection);
  const filmLanguage=document.createElement('div');filmLanguage.className='film-language';
  const voicePanel=leafVoicePanel(ui,alerts,filmLanguage,voiceStore,languages,{
    watch,custom,goOpening:()=>selectTab('opening'),
    change(name,id){
      if(name!==null){
        voiceStored=name===undefined||voiceStore.write(name,id);
        const latest=voiceStore.read();
        if(name&&!voiceStored){
          if(id==='follow')delete latest[name];else latest[name]=id;
        }
        voices=latest;
      }
      sync();
    },
    hear(name){
      if(name===null){whispers?.stopPreview();completion?.close();return}
      if(name==='complete'||name==='approval'){
        whispers?.stopPreview();completion?.preview(name);
      }else if(whispers){
        whispers.previewScene(name);
      }
    }
  });
  const interactions=voicePanel.controls;
  const portraitToggle=!custom&&typeof leafWhispers==='function'?
    rowSwitch(interactions,'portrait-voice','点击立绘播放语音','portrait'):null;
  if(portraitToggle){
    const help=el('div',interactions,'frame-hint portrait-note','音量跟随「缪缪的悄悄话」。');
    help.id='lv-portrait-hint';portraitToggle.setAttribute('aria-describedby',help.id);
  }
  const quietSlot=el('div',interactions,'quiet-slot');
  const quietHours=typeof leafQuietHoursUI==='function'?leafQuietHoursUI({ui,body:quietSlot,watch,syncSaved}):null;
  const whispers=typeof leafWhispers==='function'?leafWhispers({
    ui,body:interactions,menu,print,watch,syncSaved,close,metrics,custom,voice:voices.rest??voices.daily,languages,portraitToggle,
    portraitVoice:voices.portrait??voices.daily,onSample:voicePanel.playing,
    alertPlaying:()=>completion?.playing(),stopAlertPreview:()=>completion?.close(),
    blocked:()=>disposed||quiet||ui.dialog.open||movie.hasMedia(),
    suppressed:()=>!!quietHours?.suppressed()
  }):null;
  const completion=typeof leafCompletionAlert==='function'?leafCompletionAlert({
    ui,body:interactions,menu,watch,syncSaved,voice:voices.complete??voices.daily,
    approvalVoice:voices.approval??voices.daily,onSample:voicePanel.playing,
    beforePlay:()=>{whispers?.stopPortrait();whispers?.stopPreview()},
    onVoice:whispers?.alertVoice,
    blocked:()=>disposed||!!quietHours?.suppressed(),focused:()=>quiet,
    hold:()=>ui.dialog.open||movie.hasMedia()
  }):null;
  const cap=el('div',movieSection,'caption','开屏动效');
  const preview=button(cap,'preview','预览','play',true);
  const modesRow=el('div',movieSection,'tabs');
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
  const summary=el('div',movieSection,'summary');summary.setAttribute('role','status');
  const audio=el('div',movieSection,'audio');
  audio.append(filmLanguage);
  const sound=rowSwitch(audio,'sound','播放开屏声音','speaker');
  const level=el('div',audio,'row');
  const label=el('label',level,'','音量');
  const slider=el('input',level);slider.id='lv-volume';label.htmlFor=slider.id;
  slider.type='range';slider.min=1;slider.max=100;slider.step=1;
  const value=el('span',level,'number');
  const filmHint=el('div',audio,'frame-hint','开屏已静音，选择配音不会开启声音。');
  const framing=el('div',audio,'framing','画幅');
  const group=el('div',framing,'tabs');
  group.setAttribute('role','group');group.setAttribute('aria-label','开屏画幅');
  for(const [id,label] of Object.entries(frames)){
    const option=button(group,'frame-'+id,label);
    option.onclick=()=>{prefs.frame=id;save('frame')};
  }
  const hint=el('div',audio,'frame-hint');hint.setAttribute('role','status');
  const live=rowSwitch(audio,'live','水波展开当前工作区','ripple');
  movieSection.append(document.createElement('hr'));
  interactions.append(quietSlot);
  el('hr',workspace);
  el('div',tools,'caption','启动与快捷方式');
  const shortcuts=button(tools,'shortcuts','启动快捷方式','shortcut',true);
  shortcuts.className='action';
  if(limited){
    shortcuts.disabled=true;
    el('span',shortcuts,'','兼容启动时停用');
  }else{
    shortcuts.setAttribute('aria-haspopup','dialog');
    el('span',shortcuts,'','管理');icon(shortcuts,'next');
  }
  const shortcutText=limited?'再次打开时，请使用同一份叶脉启动程序。':'点「管理」可查看启动设置位置。更改快捷方式前会再次确认。';
  const entry=el('div',tools,'shortcut-info',shortcutText);
  entry.setAttribute('role','status');
  const hotkeys=typeof leafHotkeysUI==='function'?leafHotkeysUI({
    ui,body:workspace,watch,syncSaved,
    actions:{
      focus:()=>changeFocus(!quiet),
      appearance:()=>{
        const dark=document.documentElement.getAttribute('data-dream-shell')==='dark';
        get(dark?'tone-light':'tone-dark')?.click();
      },
      mute:()=>{prefs.sound=!prefs.sound;save('sound')}
    }
  }):null;
  const transfer=el('section',tools,'transfer');
  el('hr',transfer);el('div',transfer,'caption','与晨露共享');
  el('hr',tools);el('div',tools,'caption','更新与诊断');
  const health=typeof leafHealthUI==='function'?leafHealthUI({ui,body:tools}):null;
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
  const share=leafOpeningCopy(ui,transfer,menu,{limited,close,message,
    ready:()=>!disposed&&!movie.active()&&!document.querySelector('dialog[open],[aria-modal=true]'),
    stopLanding:()=>cancelLanding?.(),edition:languages?'voice':'effects',
    profile:leafPreferenceStore({startup:leafStartupOptions(),layoutKey:storageKey,base,reminders:()=>whispers.copyValues()})});
  const inbox=leafOpeningInbox({ui,menu,copy:share,stopLanding:()=>cancelLanding?.(),
    ready:()=>!limited&&!disposed&&!movie.active()&&!document.querySelector('dialog[open],[aria-modal=true]')});
  const desktopTools=leafDesktopTools(ui,tools,menu,limited);
  tools.insertBefore(get('migration'),transfer);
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
    if(menu.open){
      clearTimeout(toastTimer);
      saved.textContent=text;
      toastTimer=setTimeout(syncSaved,5200);
      return;
    }
    toast.hidden=false;toast.textContent=text;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.hidden=true},5200);
  }
  function sync(){
    voicePanel.paint(voices,prefs,whispers?.hasPortraitJa);
    whispers?.setLanguage(voices.rest??voices.daily,voices.portrait??voices.daily);
    if(completion){
      completion.setLanguage(voices.complete??voices.daily,voices.approval??voices.daily);
      health?.setVoiceCounts(completion.counts());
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
    level.hidden=!prefs.sound;filmHint.hidden=prefs.sound;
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
    const ok=stored&&voiceStored&&metricStored&&gauge.stored()&&greeting.stored()&&(!appearance||appearance.stored())&&(!whispers||whispers.stored())&&
      (!completion||completion.stored())&&(!typography||typography.stored())&&
      (!quietHours||quietHours.stored())&&(!hotkeys||hotkeys.stored())&&(!themeSlots||themeSlots.stored());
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
      movie.play(prefs.mode,{...prefs,voice:voices.opening},preview);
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
    greeting.cancel();close();whispers?.suspend();completion?.suspend();stopSweep();stopTrace();
    if(disposed||!adopting)movie.stop('',false);
  }
  settingsReady=true;
  const greeting=leafHomeGreeting({ui,panel:appearancePanel,watch,closeMenu:close,syncSaved,
    blocked:editing=>movie.active()||(!editing&&(quiet||menu.open))});
  syncMeters();sync();
  return {
    greeting,gauge,spine,
    position,start,switched,suspend,whispers,completion,quiet:()=>quiet,
    syncTone(){appearance?.syncTone();if(health&&!health.controls.hidden)health.syncWindow()},
    opening:{...movie.bridge,...inbox.api,ready,takeShortcut,shortcutDone,takeDesktop:desktopTools.takeDesktop,desktopDone:desktopTools.desktopDone,location:appearance?.location},
    beforeLayout(){suspend();if(quiet)changeFocus(false)},
    remove(){disposed=true;spine?.clear();greeting.remove();inbox.remove();desktopTools.remove();completion?.remove();cancelLanding?.();clearTimeout(toastTimer);clearTimeout(shortcutTimer);suspend();quietHours?.remove();hotkeys?.remove();health?.remove();appearance?.remove()}
  };
}
