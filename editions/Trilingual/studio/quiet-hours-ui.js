// Local quiet-hours preferences. The snooze deadline never leaves this window.
function leafQuietHoursUI({ui,body,watch,syncSaved}={}){
  const key='leafvein.quiet-hours.v1';
  const presets=[
    {startMinute:22*60,endMinute:8*60,label:'22:00–08:00'},
    {startMinute:23*60,endMinute:7*60,label:'23:00–07:00'},
    {startMinute:0,endMinute:8*60,label:'00:00–08:00'},
    {startMinute:12*60,endMinute:14*60,label:'12:00–14:00'}
  ];
  const fallback={enabled:false,startMinute:22*60,endMinute:8*60};
  const {el,button}=ui;
  let prefs,stored=true,disposed=false,snoozeUntilMs=0,snoozeTimer=0;
  const section=el('section',body,'quiet-hours');
  const row=el('div',section,'switch quiet-head');
  const options=button(row,'quiet-options','免打扰时段','silent',true);
  const summary=el('span',options,'quiet-summary');
  const arrow=el('span',options,'quiet-arrow','⌄');
  arrow.setAttribute('aria-hidden','true');
  const snoozeButton=button(row,'quiet-snooze','延后 15 分');
  const toggle=el('input',row);
  toggle.type='checkbox';toggle.id='lv-quiet-enabled';
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','免打扰时段');
  const controls=el('div',section,'quiet-controls');
  controls.id='lv-quiet-controls';options.setAttribute('aria-controls',controls.id);
  const choices=el('div',controls,'tabs');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','免打扰时段预设');
  const status=el('div',controls,'note');status.setAttribute('role','status');
  const clock=()=>Date.now();
  const validMinute=value=>Number.isInteger(value)&&value>=0&&value<1440;
  const normalize=value=>{
    const input=value&&typeof value==='object'?value:{};
    return {
      enabled:input.enabled===true,
      startMinute:validMinute(input.startMinute)?input.startMinute:fallback.startMinute,
      endMinute:validMinute(input.endMinute)?input.endMinute:fallback.endMinute
    };
  };
  function read(){
    try{
      if(typeof localStorage==='undefined')throw Error();
      const raw=localStorage.getItem(key);
      return normalize(raw===null?fallback:JSON.parse(raw));
    }catch{stored=false;return {...fallback}}
  }
  function formatMinute(value){
    return String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
  }
  function labelFor(value){
    return formatMinute(value.startMinute)+'–'+formatMinute(value.endMinute);
  }
  function localQuiet(nowMs,quiet){
    if(quiet?.enabled!==true||!validMinute(quiet.startMinute)||!validMinute(quiet.endMinute)||
       quiet.startMinute===quiet.endMinute)return false;
    const date=nowMs instanceof Date?nowMs:new Date(nowMs);
    if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return false;
    const minute=date.getHours()*60+date.getMinutes();
    return quiet.startMinute<quiet.endMinute?
      minute>=quiet.startMinute&&minute<quiet.endMinute:
      minute>=quiet.startMinute||minute<quiet.endMinute;
  }
  function inQuiet(nowMs){
    try{
      if(typeof isInQuietHours==='function')return isInQuietHours(nowMs,prefs);
    }catch{}
    return localQuiet(nowMs,prefs);
  }
  function activeSnooze(nowMs){
    if(!snoozeUntilMs)return false;
    if(nowMs>=snoozeUntilMs){snoozeUntilMs=0;return false}
    return true;
  }
  function clearSnoozeTimer(){clearTimeout(snoozeTimer);snoozeTimer=0}
  function scheduleSnoozeRefresh(){
    clearSnoozeTimer();
    if(!snoozeUntilMs)return;
    snoozeTimer=setTimeout(()=>{snoozeTimer=0;if(!disposed)refresh()},Math.max(1,snoozeUntilMs-clock()+1));
  }
  function expand(show){
    controls.hidden=!show;options.setAttribute('aria-expanded',String(show));
  }
  function save(next){
    prefs=normalize(next);refresh();
    try{
      if(typeof localStorage==='undefined')throw Error();
      const data=JSON.stringify(prefs);localStorage.setItem(key,data);stored=localStorage.getItem(key)===data;
    }catch{stored=false}
    syncSaved?.();
  }
  function refresh(){
    if(disposed)return;
    const now=clock(),snoozed=activeSnooze(now);
    toggle.checked=prefs.enabled;
    const range=labelFor(prefs);
    summary.textContent=range+' / '+(prefs.enabled?'已开':'已关');
    options.setAttribute('aria-label','免打扰时段，'+summary.textContent);
    snoozeButton.textContent=snoozed?'取消延后':'延后 15 分';
    snoozeButton.setAttribute('aria-label',snoozed?'取消延后':'延后 15 分钟');
    status.textContent=snoozed?'已延后至 '+new Date(snoozeUntilMs).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):
      (prefs.enabled?'已开启 · '+range:'已关闭 · '+range);
    for(const choice of choices.children){
      const selected=choice.dataset.start===String(prefs.startMinute)&&choice.dataset.end===String(prefs.endMinute);
      choice.setAttribute('aria-pressed',String(selected));
    }
    scheduleSnoozeRefresh();
  }
  for(const preset of presets){
    const choice=button(choices,'quiet-'+preset.startMinute+'-'+preset.endMinute,preset.label);
    choice.dataset.start=String(preset.startMinute);choice.dataset.end=String(preset.endMinute);
    choice.setAttribute('aria-label',preset.label);
    choice.onclick=()=>save({enabled:true,...preset});
  }
  function snooze(minutes=15){
    const now=clock();
    if(activeSnooze(now))snoozeUntilMs=0;
    else{
      const duration=Number.isFinite(minutes)&&minutes>0?Math.trunc(minutes):15;
      snoozeUntilMs=now+duration*60000;
    }
    refresh();return snoozeUntilMs;
  }
  function validMs(value){
    return Number.isFinite(value)&&Number.isFinite(new Date(value).getTime());
  }
  function resolveNow(value){
    if(value===undefined){
      const milliseconds=clock();
      return validMs(milliseconds)?milliseconds:null;
    }
    const milliseconds=value instanceof Date?value.getTime():value;
    return validMs(milliseconds)?milliseconds:null;
  }
  function suppressed(nowMs){
    const now=resolveNow(nowMs);
    if(now===null)return false;
    const hadSnooze=!!snoozeUntilMs,snoozed=activeSnooze(now);
    if(hadSnooze&&!snoozed)refresh();
    return snoozed||inQuiet(now);
  }
  options.onclick=()=>expand(controls.hidden);
  snoozeButton.onclick=()=>snooze();
  toggle.onchange=()=>save({...prefs,enabled:toggle.checked});
  prefs=read();expand(false);refresh();
  if(typeof watch==='function')watch(window,'storage',event=>{
    if(event.key===key||event.key===null){prefs=read();refresh();syncSaved?.()}
  });
  return {
    suppressed,
    snooze,
    stored:()=>stored,
    sync:refresh,
    remove(){disposed=true;clearSnoozeTimer();section.remove()}
  };
}

if(typeof globalThis==='object')globalThis.leafQuietHoursUI=leafQuietHoursUI;
