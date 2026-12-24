// Optional Japanese desktop module. The packer supplies only local MP3s.
// No page text, input values, conversation identifiers or server events.
function leafWhisperClock(due){
  const idle=3*60000,breakTime=10*60000;
  let elapsed=0,limit=0,since=null,last=null,timer=0,typingUntil=0;
  function settle(now){
    if(since!==null)elapsed+=Math.max(0,Math.min(now,last+idle)-since);
    if(last!==null&&now-last>=breakTime)elapsed=0;
    since=null;
  }
  function pause(){
    clearTimeout(timer);timer=0;
    settle(performance.now());
  }
  function reset(minutes){
    pause();limit=minutes*60000;elapsed=0;last=null;typingUntil=0;
  }
  function schedule(now){
    if(timer)return; // Ordinary activity just extends the current reading period.
    const wait=Math.max(limit-elapsed,typingUntil-now,0);
    timer=setTimeout(wake,Math.min(wait,last+idle-now));
  }
  function wake(){
    timer=0;
    const now=performance.now();
    settle(now);
    if(now>=last+idle)return;
    if(elapsed>=limit&&now>=typingUntil){
      if(due()){elapsed=0;return}
      // A native dialog or menu may be open. Do not build up missed alerts.
      typingUntil=now+10000;
    }
    since=now;schedule(now);
  }
  function touch(typing=false){
    const now=performance.now();
    settle(now);since=last=now;
    if(typing)typingUntil=now+2500;
    schedule(now);
  }
  return {reset,touch,pause};
}

function leafWhispers({ui,print,body,menu,watch,syncSaved,blocked,close}){
  const pack=null /* LEAFVEIN_SPEECH */;
  const {el,button}=ui;
  const key='leafvein.whispers.v1',intervals=[30,45,50,60,90];
  const {clips}=pack;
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
      minutes:intervals.includes(p?.minutes)?p.minutes:50,
      volume:Number.isInteger(p?.volume)&&p.volume>=0&&p.volume<=100?p.volume:35
    };
  }
  const group=el('section',body,'whispers');
  const row=el('div',group,'switch whisper-head');
  const options=button(row,'whisper-options','缪缪的悄悄话','ripple',true);
  const summary=el('span',options);
  const test=button(row,'whisper-try','试听','play',true);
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
  const times=el('div',controls,'framing','提醒间隔');
  const choices=el('div',times,'tabs');
  choices.setAttribute('role','group');choices.setAttribute('aria-label','提醒间隔（分钟）');
  for(const n of intervals){
    const b=button(choices,'whisper-'+n,String(n));
    b.setAttribute('aria-label',n+' 分钟');b.title=n+' 分钟';
    b.onclick=()=>{if(prefs.minutes!==n)save({...prefs,minutes:n})};
  }
  el('span',times,'','分钟');
  const level=el('div',controls,'row');
  const label=el('label',level,'','提醒音量');
  const slider=el('input',level);
  slider.id='lv-whisper-volume';label.htmlFor=slider.id;
  slider.type='range';slider.min=0;slider.max=100;slider.step=1;
  const value=el('span',level,'number');
  const hint=el('div',controls,'note');
  const onPrint=button(controls,'whisper-print','在档案中预览','portrait',true);
  hint.id='lv-whisper-hint';toggle.setAttribute('aria-describedby',hint.id);
  const sample=el('div',group,'whisper-sample');
  const words=el('span',sample);words.setAttribute('role','status');
  const next=button(sample,'whisper-next','换一句');
  sample.hidden=true;

  // Keep subtitles on the print behind native panes and menus.
  const note=el('div',print,'rl09-whisper');
  note.hidden=true;note.setAttribute('aria-hidden','true');
  const first=el('span',note),second=el('span',note);
  function place(geo,v){
    let visible=false;
    if(geo&&!geo.compact&&v.show&&!v.missing&&v.opacity>0&&!ui.dialog.open){
      // The layout handles use the inner 96% x 92% of the 384 x 864 plate.
      const w=v.width/.96,h=v.height/.92;
      const x=v.left+v.width/2-.3924*w,y=v.top+v.height/2+.3062*h;
      const size=Math.min(15.6,Math.max(11.5,w*.0345));
      visible=w>=204&&x>=geo.w/2+378&&x+w*.788<=geo.w&&y>size*2&&y+size*2<=geo.h;
      if(visible){
        const css='left:'+x+'px;top:'+y+'px;width:'+w*.788+'px;font-size:'+size+'px';
        if(note.getAttribute('style')!==css)note.setAttribute('style',css);
      }
    }
    if(visible===room)return;
    room=visible;
    if(!room){clock.pause();if(current&&!current.manual)stop()}
    if(menu.open)describe();
  }
  function describe(){
    onPrint.hidden=!room||blocked();
    hint.textContent=!prefs.enabled?'已关闭定时提醒，仍可试听。':
      blocked()?'专注期间暂停提醒。':
      !room?'人物档案未完整显示，定时提醒已暂停。':
      '只计前台用时。空闲 3 分钟暂停，离开 10 分钟后重新计时。';
  }
  function output(){
    const n=slider.valueAsNumber;
    slider.style.setProperty('--pct',n+'%');
    value.textContent=n?n+'%':'字幕';
    slider.setAttribute('aria-valuetext',n?n+'%':'仅字幕');
    if(current?.audio)current.audio.volume=n/100;
    if(!current)playLabel(false);
  }
  function refresh(){
    toggle.checked=prefs.enabled;
    summary.textContent=prefs.enabled?prefs.minutes+' 分钟':'';
    const title='提醒间隔 '+prefs.minutes+' 分钟，'+(prefs.volume?'音量 '+prefs.volume+'%':'仅字幕');
    options.title=title;options.setAttribute('aria-label','缪缪的悄悄话设置，'+title);
    slider.value=prefs.volume;output();if(menu.open)describe();
    for(const b of choices.children)b.setAttribute('aria-pressed',String(+b.textContent===prefs.minutes));
  }
  function apply(p){
    if(!prefs||p.enabled!==prefs.enabled||p.minutes!==prefs.minutes){
      stop();clock.reset(p.minutes);
    }
    prefs=p;refresh();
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
    const action=playing?'停止':prefs?.volume===0?'预览':'试听';
    test.lastChild.textContent=action;
    test.setAttribute('aria-label',action+'缪缪的悄悄话');
  }
  function stop(){
    const job=current;current=null;
    if(job){
      clearTimeout(job.finish);clearTimeout(job.cue);
      if(job.audio){
        job.audio.onended=job.audio.onerror=job.audio.ontimeupdate=null;
        job.audio.pause();job.audio.removeAttribute('src');job.audio.load();
      }
      if(job.url)URL.revokeObjectURL(job.url);
    }
    note.hidden=true;sample.hidden=true;
    playLabel(false);
  }
  function speak(clip,manual){
    stop();
    const job=current={manual};
    if(manual){
      playLabel(true);
      sample.hidden=false;words.textContent=clip.first+(clip.second||'');
    }else{
      first.textContent=clip.first;second.textContent=clip.second||'';
      second.hidden=!clip.second;second.style.visibility='hidden';
      note.hidden=false;
    }
    const showSecond=()=>{if(job===current)second.style.visibility='visible'};
    function after(ms){
      clearTimeout(job.finish);
      job.finish=setTimeout(()=>{if(current===job)stop()},ms);
    }
    // Keep the message readable with a muted slider, a device change or a
    // blocked autoplay. Do not retry stale audio on the next interaction.
    function captionOnly(failed){
      if(current!==job||job.fallback)return;
      job.fallback=true;
      if(failed){
        if(job.audio){job.audio.onerror=null;job.audio.pause()}
        if(manual)words.textContent+='（未能播放日配）';
      }
      if(!manual&&clip.cue)job.cue=setTimeout(showSecond,clip.cue);
      after(Math.max(4200,(clip.cue||0)+3300));
    }
    if(!prefs.volume){captionOnly(false);return}
    try{
      const bytes=Uint8Array.from(atob(clip.mp3),ch=>ch.charCodeAt(0));
      job.url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      const a=job.audio=new Audio(job.url);
      a.volume=prefs.volume/100;
      a.onerror=()=>captionOnly(true);
      a.onended=()=>{if(current===job){showSecond();after(manual?600:2100)}};
      if(!manual&&clip.cue)a.ontimeupdate=()=>{
        if(a.currentTime*1000>=clip.cue){showSecond();a.ontimeupdate=null}
      };
      after(8500);
      a.play().catch(()=>captionOnly(true));
    }catch{captionOnly(true)}
  }
  function preview(){
    if(!menu.open||document.hidden||!document.hasFocus())return;
    cursor=(cursor+1)%clips.length;speak(clips[cursor],true);
  }
  test.onclick=()=>current?stop():preview();
  next.onclick=preview;
  onPrint.onclick=()=>{
    if(!room||!menu.open||blocked())return;
    const clip=clips[Math.max(0,cursor)];
    close();speak(clip,false);
  };
  toggle.onchange=()=>{
    expand(toggle.checked);
    save({...prefs,enabled:toggle.checked});
  };
  slider.oninput=output;
  slider.onchange=()=>save({...prefs,volume:slider.valueAsNumber});
  function ready(){
    return room&&prefs.enabled&&!menu.open&&!blocked()&&print.isConnected&&
      !document.hidden&&document.hasFocus();
  }
  function remind(){
    if(!ready()||current)return false;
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
  const clock=leafWhisperClock(remind);
  function suspend(){clock.pause();stop()}
  apply(read());
  watch(window,'storage',e=>{
    if(e.key===key||e.key===null){stored=true;apply(read());syncSaved()}
  });
  watch(window,'blur',suspend);
  watch(document,'visibilitychange',()=>{if(document.hidden)suspend()});
  watch(window,'pagehide',suspend);
  function activity(e){
    if(!e.isTrusted||!prefs.enabled||!room||menu.open)return;
    if(ready())clock.touch(e.type==='keydown');
  }
  // Observe activity, never keys or values. No interval running in the background.
  for(const type of ['keydown','pointerdown','wheel'])watch(window,type,activity,true);
  return {
    place,suspend,describe,stored:()=>stored,
    open(){suspend();cursor=-1;expand(false);describe()},
    close(){stop()}
  };
}
