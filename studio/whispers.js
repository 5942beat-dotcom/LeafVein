// Desktop reminders. Both editions carry captions, only the voice pack has MP3s.
// No page text, input values, conversation identifiers or server events.
// One monotonic clock per workspace window. Only the accumulated durations
// survive a reapplication of the print. Only user preferences are persisted.
function leafWhisperClock(due,paint,active){
  const idle=180000,rest=600000;
  const key=Symbol.for('leafvein.foreground.v1');
  const state=document[key]??={total:0,progress:0,last:null,limit:0};
  let start=null,timer=0,quietUntil=0;
  function settle(now){
    if(start!==null){
      const delta=Math.max(0,Math.min(now,state.last+idle)-start);
      state.total+=delta;
      if(state.limit)state.progress+=delta;
      start=null;
    }
    if(state.last!==null&&now-state.last>=rest)state.progress=0;
  }
  function render(status){
    paint(Math.floor(state.total/1000),Math.ceil(Math.max(0,state.limit-state.progress)/1000),status);
  }
  function pause(reason='后台暂停'){
    clearTimeout(timer);timer=0;
    settle(performance.now());
    render(reason);
  }
  function run(){
    timer=0;
    if(!active())return pause();
    const now=performance.now();
    settle(now);
    const gap=now-state.last;
    if(gap>=idle){
      render('空闲暂停');
      if(state.progress&&gap<rest)timer=setTimeout(run,Math.ceil(rest-gap));
      return;
    }
    if(state.limit&&state.progress>=state.limit&&now>=quietUntil){
      if(due())state.progress=0;
      else quietUntil=now+1000; // Settings or an app dialog still has focus.
    }
    start=now;
    render('');
    const remaining=state.limit-state.progress;
    const next=state.limit?(remaining>0?remaining:quietUntil-now):Infinity;
    timer=setTimeout(run,Math.ceil(Math.min(1000-state.total%1000,idle-gap,next)));
  }
  function setLimit(minutes){
    settle(performance.now());
    clearTimeout(timer);timer=0;
    const limit=minutes*60000;
    if(state.limit!==limit){state.limit=limit;state.progress=0;quietUntil=0}
  }
  function touch(typing=false){
    const now=performance.now();
    if(typing)quietUntil=now+2500;
    // Key repeat and wheel bursts do not write to the DOM or reset a timer.
    if(start!==null&&now-state.last<idle){state.last=now;return}
    clearTimeout(timer);timer=0;
    settle(now);state.last=now;
    run();
  }
  return {setLimit,touch,pause};
}

function leafWhispers({ui,print,body,menu,watch,syncSaved,blocked,close,metrics,custom=false,voice}){
  const pack=null /* LEAFVEIN_SPEECH */;
  const {el,button}=ui;
  const {voiced}=pack;
  let clips=pack.languages?.[voice]??pack.clips;
  const edition=()=>voice==='zh'?'中配':voice==='en'?'英配':'日配';
  let repeatSample=false;
  function setLanguage(id){
    if(!pack.languages||id===voice||!Object.hasOwn(pack.languages,id))return;
    stop();
    voice=id;clips=pack.languages[id];repeatSample=cursor>=0;
    // Keep the timer, shuffle order and chosen line while dropping stale playback state.
    result.hidden=true;result.textContent='';delete document[reportKey];
    describe();
  }
  // Never let enabling silent reminders opt someone into scheduled audio.
  const key=voiced?'leafvein.whispers.v1':'leafvein.whispers.captions.v1';
  const intervals=[30,45,50,60,90];
  let prefs,stored=true,room=false,current=null,cursor=-1;
  let order=[],previous=-1;
  function read(){
    let p;
    try{
      const raw=localStorage.getItem(key);
      p=raw===null?{enabled:pack.enabled}:JSON.parse(raw);
    }catch{stored=false}
    return {
      enabled:p?.enabled===true,
      timer:typeof p?.timer==='boolean'?p.timer:pack.enabled||p?.enabled===true,
      minutes:intervals.includes(p?.minutes)?p.minutes:50,
      volume:voiced?(Number.isInteger(p?.volume)&&p.volume>=0&&p.volume<=100?p.volume:35):0
    };
  }
  const group=el('section',body,'whispers');
  const row=el('div',group,'switch whisper-head');
  const options=button(row,'whisper-options','缪缪的悄悄话','ripple',true);
  const summary=el('span',options);
  const test=button(row,'whisper-try',voiced?'试听':'预览','play',true);
  const toggle=el('input',row);
  toggle.type='checkbox';toggle.setAttribute('role','switch');toggle.id='lv-whispers';
  toggle.setAttribute('aria-label','缪缪的悄悄话');
  const controls=el('div',group,'audio');
  controls.id='lv-whisper-controls';options.setAttribute('aria-controls',controls.id);
  function expand(show){
    controls.hidden=!show;
    options.setAttribute('aria-expanded',String(show));
  }
  expand(false);
  options.onclick=()=>expand(controls.hidden);
  const timerRow=el('label',controls,'switch whisper-timer','显示前台计时');
  const showTimer=el('input',timerRow);
  showTimer.type='checkbox';showTimer.setAttribute('role','switch');showTimer.id='lv-show-timer';
  const counters=el('div',controls,'whisper-times');
  const total=el('span',counters,'','前台累计 ');
  const elapsed=el('strong',total,'','00:00');
  const until=el('span',counters);
  const readout=document.createElement('div');readout.className='rl09-clock';
  const top=el('div',readout,'rl09-line');
  el('span',top,'rl09-caption','前台累计');
  const number=el('span',top,'rl09-number','00:00');
  const footer=el('div',readout,'rl09-line rl09-reset');
  const status=el('span',footer,'','下次提醒');
  const remaining=el('span',footer,'','50:00');
  function duration(s){
    const two=n=>String(n).padStart(2,'0');
    return (s>=3600?Math.floor(s/3600)+':':'')+two(Math.floor(s/60)%60)+':'+two(s%60);
  }
  function paint(seconds,left,paused){
    const message=paused||(!prefs.enabled?'提醒已关':left?'下次提醒':'稍后提醒');
    const time=duration(seconds),next=prefs.enabled&&left?duration(left):'';
    // Fixed-width numbers. Text updates don't disturb the artwork or its measurements.
    const write=(node,text)=>{if(node.textContent!==text)node.textContent=text};
    write(number,time);write(status,message);write(remaining,next);
    readout.toggleAttribute('data-paused',!!paused);
    write(elapsed,time);write(until,message+(next?' '+next:''));
  }
  const times=el('div',controls,'framing','提醒间隔');
  const choices=el('div',times,'tabs');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','提醒间隔（分钟）');
  for(const n of intervals){
    const b=button(choices,'whisper-'+n,String(n));
    b.setAttribute('aria-label',n+' 分钟');b.title=n+' 分钟';
    b.onclick=()=>{if(prefs.minutes!==n)save({...prefs,minutes:n})};
  }
  el('span',times,'','分钟');
  let slider,value;
  if(voiced){
    const level=el('div',controls,'row');
    const label=el('label',level,'','提醒音量');
    slider=el('input',level);
    slider.id='lv-whisper-volume';label.htmlFor=slider.id;
    slider.type='range';slider.min=0;slider.max=100;slider.step=1;
    value=el('span',level,'number');
    slider.oninput=output;
    slider.onchange=()=>save({...prefs,volume:slider.valueAsNumber});
  }
  const hint=el('div',controls,'note');
  const playRow=el('div',controls,'whisper-launch');
  const onPrint=button(playRow,'whisper-print',voiced?'窗内播放':'窗内预览','portrait',true);
  const where=el('span',playRow);
  const result=el('div',controls,'note whisper-result');
  const reportKey=Symbol.for(key+'.result');
  result.setAttribute('role','status');
  function report(clip,message){
    const t=new Date();
    const time=[t.getHours(),t.getMinutes(),t.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
    result.textContent=document[reportKey]=time+'  '+clip.name+' · '+message;
    result.hidden=false;
  }
  result.textContent=document[reportKey]||'';result.hidden=!result.textContent;
  hint.id='lv-whisper-hint';toggle.setAttribute('aria-describedby',hint.id);
  const sample=el('div',group,'whisper-sample');
  const words=el('span',sample);words.setAttribute('role','status');
  const next=button(sample,'whisper-next','换一句');
  sample.hidden=true;

  // Keep the caption in the same foreground layer as LeafVein's double ring.
  // The print itself sits behind the client's opaque content and can be clipped.
  const note=el('div',ui.root,'rl09-whisper');
  note.hidden=true;note.setAttribute('role','status');
  const first=el('span',note),second=el('span',note);
  const retry=button(note,'whisper-retry','点此播放语音','speaker',true);
  retry.hidden=true;
  let compact='',art='',mounted=false,frameReady=false;
  function position(){
    const before=room;
    room=!!(art&&!custom);
    const card=!room||!retry.hidden;
    note.toggleAttribute('data-compact',card);
    const style=card?compact:art;
    if(note.getAttribute('style')!==style)note.setAttribute('style',style);
    if(before!==room&&menu.open)describe();
  }
  function anchor(x,y,width,small){
    compact='right:'+Math.max(4,x)+'px;bottom:'+(y+(small?47:43))+'px;max-width:'+Math.max(1,width-(small?12:32))+'px';
    position();
  }
  function place(geo,v){
    art='';
    if(geo&&!geo.compact&&v.show&&!v.missing&&v.opacity>0&&!ui.dialog.open){
      const w=v.width/.96,h=v.height/.92;
      const x=v.left+v.width/2-.3924*w,y=v.top+v.height/2+.3062*h;
      const size=Math.min(16,Math.max(12,w*.035));
      if(w>=204&&x>=geo.w/2+378&&x+w*.788<=geo.w&&y>size*2&&y+size*2<=geo.h){
        const s=geo.scale||1;
        art='left:'+(geo.left+x*s)+'px;top:'+(geo.top+y*s)+'px;width:'+w*.788*s+'px;font-size:'+size*s+'px';
      }
    }
    position();
    mounted=!!geo;
    const ready=mounted&&!blocked();
    if(ready===frameReady)return;
    frameReady=ready;
    if(ready)resume();else suspend();
  }
  function describe(){
    onPrint.disabled=blocked();
    const clip=clips[Math.max(0,cursor)];
    const caption=(prefs.volume?'窗内播放':'窗内预览')+' · '+clip.name;
    onPrint.lastChild.textContent=caption;
    onPrint.setAttribute('aria-label',caption);
    hint.textContent=blocked()?'专注期间暂停提醒。':
      !prefs.enabled?(prefs.volume?'提醒已关闭。试听会播放'+edition()+'。':'提醒已关闭，仍可预览字幕。'):
      (voiced?'':'仅字幕 · ')+'空闲 3 分钟暂停，10 分钟后重算提醒间隔。';
    where.textContent=room?'生态科上方':'双环旁';
  }
  function output(){
    const n=slider.valueAsNumber;
    slider.style.setProperty('--pct',n+'%');
    value.textContent=n?n+'%':'字幕';
    slider.setAttribute('aria-valuetext',n?n+'%':'仅字幕');
    if(current?.audio)current.audio.volume=n/100;
    if(current?.gain)current.gain.gain.value=n/100;
    if(!current)playLabel(false);
  }
  function refresh(){
    toggle.checked=prefs.enabled;showTimer.checked=prefs.timer;
    metrics?.setClock(prefs.timer?readout:null);
    summary.textContent=prefs.enabled?prefs.minutes+' 分钟':'';
    const title='提醒间隔 '+prefs.minutes+' 分钟，'+(prefs.volume?'音量 '+prefs.volume+'%':'仅字幕');
    options.title=title;options.setAttribute('aria-label','缪缪的悄悄话设置，'+title);
    if(slider){slider.value=prefs.volume;output()}
    if(menu.open)describe();
    for(const b of choices.children)b.setAttribute('aria-pressed',String(+b.textContent===prefs.minutes));
  }
  function apply(p){
    if(!prefs||p.enabled!==prefs.enabled||p.minutes!==prefs.minutes)stop();
    prefs=p;
    clock.setLimit(p.enabled?p.minutes:0);
    refresh();resume();
  }
  function save(p){
    apply(p);
    try{
      const json=JSON.stringify(prefs);
      localStorage.setItem(key,json);stored=localStorage.getItem(key)===json;
    }catch{stored=false}
    syncSaved();
  }
  function playLabel(playing){
    test.toggleAttribute('data-playing',playing);
    const action=playing?'停止':voiced&&prefs?.volume?'试听':'预览';
    test.lastChild.textContent=action;
    test.setAttribute('aria-label',action+'缪缪的悄悄话');
  }
  function release(job){
    clearTimeout(job.watchdog);
    if(job.audio){
      const a=job.audio;job.audio=null;
      a.onended=a.onerror=a.onplaying=a.ontimeupdate=null;
      a.pause();a.removeAttribute('src');a.load();
    }
    if(job.ctx){
      job.ctx.close().catch(()=>{});job.ctx=job.gain=null;
    }
    if(job.url){URL.revokeObjectURL(job.url);job.url=null}
  }
  function stop(){
    const job=current;current=null;
    if(job){
      if(!job.fallback&&!job.done)report(job.clip,'已停止');
      clearTimeout(job.finish);clearTimeout(job.cue);release(job);
    }
    retry.hidden=note.hidden=sample.hidden=true;
    position();
    playLabel(false);
  }
  function speak(clip,manual){
    stop();
    const job=current={manual,clip};
    if(manual){
      playLabel(true);
      sample.hidden=false;words.textContent=clip.first+(clip.second||'');
    }else{
      first.textContent=clip.first;second.textContent=clip.second||'';
      second.hidden=!clip.second;second.style.visibility='hidden';
      note.hidden=false;
    }
    const showSecond=()=>{if(job===current)second.style.visibility='visible'};
    function cue(){
      clearTimeout(job.cue);
      if(!manual&&clip.cue)job.cue=setTimeout(showSecond,clip.cue);
    }
    function after(ms){
      clearTimeout(job.finish);
      job.finish=setTimeout(()=>{if(current===job)stop()},ms);
    }
    function captionOnly(reason){
      if(current!==job||job.fallback)return;
      job.fallback=true;release(job);
      if(reason){
        report(clip,'未能播放'+edition()+'，'+reason);
        if(manual)words.textContent+='（未能播放'+edition()+'）';
        else {retry.hidden=false;position()}
      }else report(clip,'仅字幕');
      after(reason?10500:Math.max(4400,(clip.cue||0)+3500));
    }
    // Captions have their own deadline even if the audio device stalls.
    cue();
    if(!voiced||!prefs.volume){captionOnly('');return}
    function playing(){
      if(current!==job||job.fallback)return;
      clearTimeout(job.watchdog);cue();report(clip,edition()+'播放中');
    }
    function ended(){
      if(current!==job||job.fallback)return;
      clearTimeout(job.watchdog);job.done=true;showSecond();report(clip,edition()+'已播完');
      after(manual?600:2400);
    }
    report(clip,'正在准备'+edition());
    after(10500);
    job.watchdog=setTimeout(()=>captionOnly('音频未就绪'),1800);
    let bytes;
    // Some desktop builds have no usable media element for local MP3s.
    // Decode the same local clip once. Never retry a denied autoplay.
    async function decode(){
      if(current!==job||job.fallback||job.decoding)return;
      job.decoding=true;
      release(job);
      job.watchdog=setTimeout(()=>captionOnly('音频未就绪'),1500);
      try{
        const ctx=job.ctx=new AudioContext();
        const [buffer]=await Promise.all([ctx.decodeAudioData(bytes.buffer),ctx.resume()]);
        if(job!==current||job.fallback||ctx!==job.ctx)return;
        const source=ctx.createBufferSource();
        const gain=job.gain=ctx.createGain();
        gain.gain.value=prefs.volume/100;
        source.buffer=buffer;source.connect(gain);gain.connect(ctx.destination);
        source.onended=ended;source.start();playing();
      }catch{captionOnly('音频不可用')}
    }
    try{
      bytes=Uint8Array.from(atob(clip.mp3),ch=>ch.charCodeAt(0));
      job.url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      const a=job.audio=new Audio(job.url);
      a.volume=prefs.volume/100;
      a.onerror=decode;
      a.onplaying=playing;a.onended=ended;
      if(!manual&&clip.cue)a.ontimeupdate=()=>{
        if(a.currentTime*1000>=clip.cue){showSecond();a.ontimeupdate=null}
      };
      a.play().catch(e=>{
        if(job.audio!==a)return;
        if(e.name==='NotAllowedError')captionOnly('请点按播放');
        else decode();
      });
    }catch{captionOnly('音频不可用')}
  }
  retry.onclick=()=>{
    if(current&&!current.manual&&foreground())speak(current.clip,false);
  };
  function preview(advance){
    if(!menu.open||document.hidden)return;
    if(advance||!repeatSample)cursor=(cursor+1)%clips.length;
    repeatSample=false;describe();speak(clips[cursor],true);
  }
  test.onclick=()=>current?stop():preview();
  next.onclick=()=>preview(true);
  onPrint.onclick=()=>{
    if(!menu.open||blocked())return;
    const clip=clips[Math.max(0,cursor)];
    close();speak(clip,false);
  };
  toggle.onchange=()=>{
    expand(toggle.checked);
    save({...prefs,enabled:toggle.checked});
  };
  showTimer.onchange=()=>save({...prefs,timer:showTimer.checked});
  function remind(){
    if(!prefs.enabled||menu.open||current||!active())return false;
    for(const popup of document.querySelectorAll('dialog[open],[aria-modal=true],[role=menu]')){
      if(popup.getClientRects().length&&popup.getAttribute('aria-hidden')!=='true')return false;
    }
    if(!order.length){
      order=Array.from(clips.keys());
      for(let i=order.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [order[i],order[j]]=[order[j],order[i]];
      }
      if(order[0]===previous)[order[0],order[1]]=[order[1],order[0]];
    }
    previous=order.shift();
    speak(clips[previous],false);
    return true;
  }
  const clock=leafWhisperClock(remind,paint,active);
  function foreground(){
    return mounted&&print.isConnected&&!document.hidden&&document.hasFocus();
  }
  function active(){
    return (prefs.enabled||prefs.timer)&&foreground()&&!blocked();
  }
  function resume(){
    if(active())clock.touch();
    else clock.pause(!prefs.enabled&&!prefs.timer?'计时已关':mounted&&blocked()?'暂停计时':'后台暂停');
  }
  function suspend(){
    clock.pause(mounted&&blocked()?'暂停计时':'后台暂停');stop();
  }
  apply(read());
  watch(window,'storage',e=>{
    if(e.key===key||e.key===null){stored=true;apply(read());syncSaved()}
  });
  watch(window,'blur',suspend);
  watch(window,'focus',resume);
  watch(document,'visibilitychange',()=>document.hidden?suspend():resume());
  watch(window,'pagehide',suspend);
  watch(window,'pageshow',resume);
  function activity(e){
    if(e.isTrusted&&active())clock.touch(e.type==='keydown'&&!menu.open);
  }
  for(const type of ['keydown','pointerdown','wheel'])watch(window,type,activity,true);
  return {
    place,anchor,setLanguage,suspend(){frameReady=false;suspend()},resume,describe,stored:()=>stored,
    open(){stop();cursor=-1;repeatSample=false;expand(false);describe()},
    close(){stop()}
  };
}
