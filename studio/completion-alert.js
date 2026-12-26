// Local task-finish reminders. The event adapter reads only notification method,
// status metadata and identifiers; it never reads message or tool text.
const leafCompletionAlertDefaults=Object.freeze({enabled:false,threshold:15,backgroundOnly:true,sound:true,volume:35});
const leafCompletionThresholds=[15,30,60];

function leafCompletionPreferences(value){
  const p=value&&typeof value==='object'?value:{};
  return {
    enabled:p.enabled===true,
    threshold:leafCompletionThresholds.includes(p.threshold)?p.threshold:leafCompletionAlertDefaults.threshold,
    backgroundOnly:p.backgroundOnly!==false,
    sound:p.sound!==false,
    volume:Number.isInteger(p.volume)&&p.volume>=0&&p.volume<=100?p.volume:leafCompletionAlertDefaults.volume
  };
}

function leafCompletionFormatDuration(milliseconds){
  const seconds=Math.max(0,Math.round(Number(milliseconds)/1000)||0);
  if(seconds<60)return seconds+'s';
  const minutes=Math.floor(seconds/60),rest=seconds%60;
  if(minutes<60)return minutes+'m '+String(rest).padStart(2,'0')+'s';
  const hours=Math.floor(minutes/60),left=minutes%60;
  return hours+'h '+String(left).padStart(2,'0')+'m';
}

function leafCompletionStatus(value){
  return typeof value==='string'?value.toLowerCase().replace(/[\s-]+/g,'_'):'';
}

function leafCompletionClassify(message){
  if(!message||message.type!=='mcp-notification'||typeof message.method!=='string')return null;
  const method=message.method.toLowerCase();
  const params=message.params&&typeof message.params==='object'?message.params:{};
  const status=leafCompletionStatus(params.status??params.state??params.item?.status);
  const approval=/approval|permission|authorization|authorize/.test(method);
  if(approval){
    if(/request|requested|require|required|waiting|pending|needs/.test(method)||
       ['approval','approval_required','awaiting_approval','waiting_approval','pending_approval','needs_approval'].includes(status))
      return {kind:'approval-requested'};
    if(/approved|accepted|resolved|denied|rejected|declined|cancelled|canceled|complete|completed/.test(method)||
       ['approved','accepted','resolved','denied','rejected','declined','cancelled','canceled','complete','completed'].includes(status))
      return {kind:'approval-resolved'};
  }
  if(['waiting_approval','awaiting_approval','approval_required','needs_approval'].includes(status))
    return {kind:'approval-requested'};
  if(['approved','accepted','resolved','denied','rejected','declined','cancelled','canceled'].includes(status))
    return {kind:'approval-resolved'};
  if(['running','in_progress','working','active','started'].includes(status))
    return {kind:'start',source:'status'};
  if(['idle','completed','complete','done','success','failed','cancelled','canceled'].includes(status))
    return {kind:'complete',source:'status'};
  if(/^(turn|task)\/(?:started|begin|created)$/.test(method))return {kind:'start',source:'turn'};
  if(/^(turn|task)\/(?:completed|complete|finished|ended|failed|cancelled|canceled)$/.test(method))
    return {kind:'complete',source:'turn'};
  if(method==='item/started'||method==='item/created')
    return {kind:'start',source:'item',id:typeof params.item?.id==='string'?params.item.id:''};
  if(method==='item/agentmessage/delta')
    return {kind:'start',source:'item',id:typeof params.itemId==='string'?params.itemId:''};
  if(method==='item/completed'||method==='item/complete'||method==='item/finished')
    return {kind:'complete',source:'item',id:typeof params.item?.id==='string'?params.item.id:''};
  return null;
}

function leafCompletionMachine(){
  let phase='idle',startedAt=null,source='',activeId='';
  function snapshot(){return {phase,startedAt,source,activeId};}
  function reset(){phase='idle';startedAt=null;source='';activeId='';}
  function receive(message,now,prefs,context={}){
    const event=leafCompletionClassify(message);
    if(!event)return null;
    const at=Number.isFinite(now)?now:0;
    const settings=leafCompletionPreferences(prefs);
    if(event.kind==='start'){
      if(event.source==='turn'||phase==='idle'){
        startedAt=at;source=event.source;activeId=event.id||'';
      }else if(!activeId&&event.id)activeId=event.id;
      phase='running';
      return null;
    }
    if(event.kind==='approval-requested'){
      if(phase!=='approval'){
        if(startedAt===null)startedAt=at;
        phase='approval';
        if(settings.enabled&&!context.focused&&(!settings.backgroundOnly||context.background))
          return {kind:'approval',label:'等待审批',duration:null};
      }
      return null;
    }
    if(event.kind==='approval-resolved'){
      if(phase==='approval')phase=startedAt===null?'idle':'running';
      return null;
    }
    if(event.source==='item'&&source==='turn')return null;
    if(event.source==='item'&&activeId&&event.id&&event.id!==activeId)return null;
    if(startedAt===null||phase==='idle')return null;
    const duration=Math.max(0,at-startedAt);
    const wasApproval=phase==='approval';
    reset();
    if(!settings.enabled||context.focused||settings.backgroundOnly&&!context.background)return null;
    if(!wasApproval&&duration<settings.threshold*1000)return null;
    return {kind:'complete',label:'完成 · '+leafCompletionFormatDuration(duration),duration};
  }
  return {receive,reset,snapshot};
}

function leafCompletionAlert({ui,body,menu,watch,syncSaved,blocked,focused,voices}={}){
  const key='leafvein.completion-alert.v1';
  const {root,el,button,icon}=ui;
  const pack=voices??(typeof leafCompletionVoices!=='undefined'?leafCompletionVoices:null);
  const voiceLists={
    complete:Array.isArray(pack?.complete)?pack.complete.filter(Boolean):[],
    approval:Array.isArray(pack?.approval)?pack.approval.filter(Boolean):[]
  };
  let prefs,stored=true,disposed=false,timer=0,audioContext=null,currentAudio=null,currentUrl='',playing=false;
  const cursors={complete:-1,approval:-1};
  function read(){
    try{return leafCompletionPreferences(JSON.parse(localStorage.getItem(key)))}catch{return leafCompletionPreferences()}
  }
  prefs=read();
  const section=el('section',body,'completion-alert-settings');
  const row=el('div',section,'switch completion-head');
  const options=button(row,'completion-options','任务完成提醒','ripple',true);
  const optionSummary=el('span',options,'completion-summary','15 秒');
  const arrow=el('span',options,'completion-arrow','⌄');arrow.setAttribute('aria-hidden','true');
  const test=button(row,'completion-try','▶ 试听','',true);
  const toggle=el('input',row);toggle.type='checkbox';toggle.id='lv-completion-alert';
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','任务完成提醒');
  const controls=el('div',section,'completion-controls audio');
  controls.id='lv-completion-alert-controls';options.setAttribute('aria-controls',controls.id);
  const thresholdRow=el('div',controls,'framing','最小耗时');
  const thresholds=el('div',thresholdRow,'tabs');thresholds.setAttribute('role','group');
  thresholds.setAttribute('aria-label','最小耗时');
  for(const seconds of leafCompletionThresholds){
    const choice=button(thresholds,'completion-threshold-'+seconds,seconds+' 秒');
    choice.title='运行至少 '+seconds+' 秒后提醒';
    choice.onclick=()=>save({...prefs,threshold:seconds});
  }
  const switches=el('div',controls,'completion-switches');
  const background=el('label',switches,'switch','仅后台');
  const backgroundToggle=el('input',background);backgroundToggle.type='checkbox';
  backgroundToggle.id='lv-completion-background';backgroundToggle.setAttribute('role','switch');
  const sound=el('label',switches,'switch','提示声音');
  const soundToggle=el('input',sound);soundToggle.type='checkbox';soundToggle.id='lv-completion-sound';
  soundToggle.setAttribute('role','switch');
  const volumeRow=el('div',controls,'row');
  const volumeLabel=el('label',volumeRow,'','音量');
  const slider=el('input',volumeRow);slider.type='range';slider.id='lv-completion-volume';
  slider.min=0;slider.max=100;slider.step=1;volumeLabel.htmlFor=slider.id;
  const volumeValue=el('span',volumeRow,'number');
  const voiceStatus=el('div',controls,'note','');voiceStatus.id='lv-completion-voice-status';voiceStatus.setAttribute('role','status');
  const alert=el('div',root,'completion-alert');alert.hidden=true;alert.setAttribute('role','status');
  alert.setAttribute('aria-live','polite');
  const dot=el('span',alert,'completion-alert-dot');dot.setAttribute('aria-hidden','true');
  const message=el('span',alert,'completion-alert-message');
  function expand(show){controls.hidden=!show;options.setAttribute('aria-expanded',String(show))}
  expand(false);
  function save(next){
    prefs=leafCompletionPreferences(next);refresh();
    try{const json=JSON.stringify(prefs);localStorage.setItem(key,json);stored=localStorage.getItem(key)===json}
    catch{stored=false}
    syncSaved?.();
  }
  function refresh(){
    toggle.checked=prefs.enabled;backgroundToggle.checked=prefs.backgroundOnly;soundToggle.checked=prefs.sound;
    optionSummary.textContent=prefs.threshold+' 秒';
    slider.value=prefs.volume;slider.style.setProperty('--pct',prefs.volume+'%');
    volumeValue.textContent=prefs.volume+'%';slider.setAttribute('aria-valuetext',prefs.volume+'%');
    if(currentAudio)currentAudio.volume=prefs.sound?prefs.volume/100:0;
    voiceStatus.textContent=voiceLists.complete.length||voiceLists.approval.length?
      '本机语音 · '+(voiceLists.complete.length+voiceLists.approval.length)+' 条':'柔和提示音（语音放 audio/completion）';
    for(const choice of thresholds.children)choice.setAttribute('aria-pressed',String(choice.textContent===prefs.threshold+' 秒'));
  }
  function tone(){
    if(!prefs.sound||prefs.volume<=0)return;
    try{
      const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
      audioContext??=new Ctx();
      const now=audioContext.currentTime,gain=audioContext.createGain();
      gain.gain.setValueAtTime(0.0001,now);gain.gain.linearRampToValueAtTime(.055*prefs.volume/100,now+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,now+.58);gain.connect(audioContext.destination);
      for(const [frequency,offset] of [[740,0],[1110,.035],[1480,.07]]){
        const oscillator=audioContext.createOscillator(),level=audioContext.createGain();
        oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,now+offset);
        level.gain.setValueAtTime(.38,now+offset);level.gain.exponentialRampToValueAtTime(.0001,now+.52+offset);
        oscillator.connect(level);level.connect(gain);oscillator.start(now+offset);oscillator.stop(now+.62+offset);
      }
      audioContext.resume?.().catch(()=>{});
    }catch{}
  }
  function stopPlayback(){
    const audio=currentAudio,url=currentUrl;
    currentAudio=null;currentUrl='';playing=false;
    if(audio){try{audio.onended=null;audio.onerror=null;audio.pause?.();audio.src=''}catch{}}
    if(url){try{URL.revokeObjectURL(url)}catch{}}
  }
  function decode(data){
    const binary=atob(data);const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  function playVoice(kind){
    if(!prefs.sound||prefs.volume<=0)return false;
    const list=voiceLists[kind]?.length?voiceLists[kind]:voiceLists.complete;
    if(!list.length)return false;
    const cursorKind=voiceLists[kind]?.length?kind:'complete';
    const item=list[cursors[cursorKind]=((cursors[cursorKind]+1)%list.length)];
    try{
      stopPlayback();
      const blob=new Blob([decode(item.data)],{type:item.mime});
      const url=URL.createObjectURL(blob),audio=new Audio(url);
      currentUrl=url;currentAudio=audio;playing=true;audio.volume=prefs.volume/100;
      const failed=()=>{if(currentAudio!==audio)return;stopPlayback();tone()};
      audio.onended=()=>{if(currentAudio===audio)stopPlayback()};audio.onerror=failed;
      const result=audio.play?.();result?.catch?.(failed);
      return true;
    }catch{stopPlayback();return false}
  }
  function play(kind='complete'){if(!playVoice(kind))tone()}
  function show(event){
    if(disposed||focused?.()||blocked?.())return;
    message.textContent=event.label;alert.hidden=false;alert.setAttribute('data-visible','true');
    clearTimeout(timer);timer=setTimeout(()=>{alert.hidden=true;alert.removeAttribute('data-visible')},5200);
    play(event.kind);
  }
  const machine=leafCompletionMachine();
  function receive(event){
    if(disposed||event.source!==window||event.origin!==location.origin)return;
    const result=machine.receive(event.data,performance.now(),prefs,{
      background:document.hidden||!document.hasFocus(),
      focused:!!focused?.()
    });
    if(result)show(result);
  }
  toggle.onchange=()=>{expand(toggle.checked);save({...prefs,enabled:toggle.checked})};
  options.onclick=()=>expand(controls.hidden);
  backgroundToggle.onchange=()=>save({...prefs,backgroundOnly:backgroundToggle.checked});
  soundToggle.onchange=()=>save({...prefs,sound:soundToggle.checked});
  slider.oninput=()=>{prefs=leafCompletionPreferences({...prefs,volume:slider.valueAsNumber});refresh()};
  slider.onchange=()=>save({...prefs,volume:slider.valueAsNumber});
  test.onclick=()=>{if(playing)stopPlayback();else play('complete')};
  refresh();
  watch(window,'message',receive);
  return {
    stored:()=>stored,
    sync:refresh,
    suspend(){alert.hidden=true;machine.reset();stopPlayback()},
    close(){clearTimeout(timer);alert.hidden=true;stopPlayback()},
    resume(){},
    remove(){disposed=true;clearTimeout(timer);stopPlayback();audioContext?.close?.().catch?.(()=>{});section.remove();alert.remove()}
  };
}

if(typeof globalThis==='object')globalThis.__leafVeinCompletionAlert={
  defaults:leafCompletionAlertDefaults,thresholds:leafCompletionThresholds,
  preferences:leafCompletionPreferences,formatDuration:leafCompletionFormatDuration,
  classify:leafCompletionClassify,machine:leafCompletionMachine,alert:leafCompletionAlert
};
