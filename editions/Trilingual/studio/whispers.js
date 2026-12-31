// Desktop reminders. All three sets of captions and MP3s are embedded locally.
// No page text, input values, conversation identifiers or server events.
// One monotonic clock per workspace window. Only the accumulated durations
// survive a reapplication of the print. Nothing is written to disk.
function leafWhisperClock(due,paint,active,suppressed){
  const idle=180000,rest=600000;
  const key=Symbol.for('leafvein.foreground.v1');
  const state=document[key]??={total:0,progress:0,last:null,limit:0};
  let start=null,timer=0,quietUntil=0,silenced=false;
  function settle(now){
    const wasSilenced=silenced;
    silenced=!!state.limit&&suppressed();
    if(start!==null){
      const delta=Math.max(0,Math.min(now,state.last+idle)-start);
      state.total+=delta;
      // A tick crossing either quiet boundary must not charge the reminder.
      if(state.limit&&!wasSilenced&&!silenced)state.progress+=delta;
      start=null;
    }
    // Drop an overdue reminder waiting for typing or a menu to finish.
    if(silenced&&state.progress>=state.limit)state.progress=0;
    if(state.last!==null&&now-state.last>=rest)state.progress=0;
  }
  function render(status){
    paint(Math.floor(state.total/1000),Math.ceil(Math.max(0,state.limit-state.progress)/1000),status,silenced);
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
    const reminders=state.limit&&!silenced;
    if(reminders&&state.progress>=state.limit&&now>=quietUntil){
      if(due())state.progress=0;
      else quietUntil=now+1000; // Settings or an app dialog still has focus.
    }
    start=now;
    render('');
    const remaining=state.limit-state.progress;
    const next=reminders?(remaining>0?remaining:quietUntil-now):Infinity;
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

// Only entry is timed. Until a qualifying triple, retain at most two recent
// taps. Once inside, advance on every second tap, regardless of reading time.
function leafPortraitReplies(){
  const replies=[
    [7, '咦？博士，你叫我呀？'],
    [3, '让我猜猜……', '你在试我是不是水分身？'],
    [11,'轻一点嘛。', '水分身也是会怕痒的哦。'],
    [10,'噗……骗你的！', '怕痒的当然是我本人啦。'],
    [9, '好啦，轮到我了。', '博士，手指借我一下？'],
    [6, '……戳！', '嘿嘿，这下扯平啦。'],
    [5, '还来？那我叫帮手喽。'],
    [6, '杯子里的那位，', '快，帮我按住博士的手！'],
    [4, '……博士。', '你把我的帮手喝掉啦？'],
    [9, '嗯，算啦。', '至少你有好好喝水。']
  ];
  const recent=[];
  let step=-1,held=null;
  return {
    get held(){return held},
    reset(){recent.length=0;step=-1;held=null},
    tap(now,recordings){
      if(step<0){
        while(recent.length&&now-recent[0]>=10000)recent.shift();
        recent.push(now);
        if(recent.length<3)return 'ordinary';
        recent.length=0;
      }
      step=(step+1)%(2*replies.length);
      if(step%2)return null;
      const [face,first,second]=replies[step/2];
      held={name:'立绘彩蛋',face,first,second,mp3:recordings?.[step/2]};
      return held;
    }
  };
}

// The portrait is part of a pointer-transparent print. Observe a completed
// primary tap without overlaying the app, redirecting input or reading text.
function leafPortraitTap({print,watch,available,play,onPlace}){
  let geo,box,press,composing=false,outline,pen;
  function place(area,portrait){
    onPlace?.(geo,box,area,portrait);
    geo=area;box=portrait;
  }
  function inside(x,y){
    if(!geo||!box?.show||box.missing||!box.opacity||!box.width)return false;
    const s=geo.scale||1;
    const u=(x-geo.left)/s,v=(y-geo.top)/s;
    if(u<0||v<0||u>=geo.w||v>=geo.h||u<box.left||u>box.left+box.width||
       v<box.top||v>box.top+box.height)return false;
    // Invert the layout handles' inset. The 384 x 864 strip starts at y=108
    // in the 1920 x 1080 print. Compact shows 574 units aligned at 51.78%.
    const factor=384*.96/box.width;
    const px=(u-box.left-box.width/2)*factor+192;
    const cy=geo.compact?287+(1080-574)*.5178-108:432;
    const py=(v-box.top-box.height/2)*factor+cy;
    if(!outline){
      // Only the supplied art. Exclude the nameplate, border and blank paper.
      outline=new Path2D('M150 207L160 224Q178 195 205 211L205 195L233 248L241 258L233 269L246 329'+
        'L263 327L298 288L290 267L306 274Q304 262 324 274L323 290'+
        'L340 281L324 304L335 366L317 338L310 315L283 368L302 417L298 461'+
        'L315 550L280 520L263 565L266 598L106 598L91 555L96 500'+
        'L75 544L55 522L63 465L112 375L80 347L54 334L52 302L77 282L124 274L150 247Z '+
        'M77 337L58 365L49 365L56 392L23 508L12 646L36 518L71 399L88 368Z');
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=1;
      pen=canvas.getContext('2d');
    }
    return pen?.isPointInPath(outline,px,py)===true;
  }
  function accepts(e){
    if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
       composing||!inside(e.clientX,e.clientY)||!available())return false;
    const el=e.target;
    if(!(el instanceof Element)||!el.closest('main[data-ds-part="main"]')||el.isContentEditable||
       el.closest('a,button,input,select,textarea,label,summary,video,audio,iframe,canvas,dialog,article,pre,'+
         '[draggable=true],[role=button],[role=link],[role=menu],[role=menuitem],[role=dialog],'+
         '[role=textbox],[role=option],[role=slider],[data-ds-part="composer"]'))return false;
    const style=getComputedStyle(print,'::after');
    return style.content!=='none'&&style.backgroundImage!=='none'&&+style.opacity>0&&
      style.visibility==='visible';
  }
  const clear=()=>{press=null};
  const moved=e=>Math.hypot(e.clientX-press.x,e.clientY-press.y)>5;
  watch(window,'compositionstart',()=>{composing=true;clear()},true);
  watch(window,'compositionend',()=>{composing=false},true);
  watch(window,'blur',()=>{composing=false;clear()});
  watch(window,'pointerdown',e=>{
    clear();
    if(e.isPrimary&&accepts(e))press={x:e.clientX,y:e.clientY,id:e.pointerId,target:e.target};
  },true);
  // Native double/triple clicks on the empty margin can select text in the
  // middle of the page. Only suppress that selection for another valid tap.
  watch(window,'mousedown',e=>{
    if(press&&e.detail>1&&press.target===e.target&&e.button===0)press.repeat=true;
  },true);
  watch(window,'selectstart',e=>{if(press?.repeat&&e.cancelable)e.preventDefault()},true);
  watch(window,'pointermove',e=>{if(press&&e.pointerId===press.id&&moved(e))clear()},true);
  for(const name of ['pointercancel','dragstart','scroll'])watch(window,name,clear,true);
  watch(window,'click',e=>{
    const same=press&&press.target===e.target&&!moved(e)&&e.detail>0&&
      (e.pointerId===undefined||press.id===e.pointerId);
    clear();
    // A previous double-click can leave a selection until the next press.
    // Reject selections made by this gesture, after native click handling.
    if(same&&accepts(e)&&window.getSelection()?.isCollapsed!==false)play(e);
  });
  return {place,clear};
}

// A single, short-lived water ring acknowledges a real portrait tap, including
// taps that advance the easter egg silently. It never captures input or runs idle.
function leafPortraitRipple({root,watch,toggle,voiceToggle,hint,syncSaved}){
  const key='leafvein.portrait-ripple.v1';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const forced=matchMedia('(forced-colors: active)');
  let current=null,stored=true;
  function stop(){
    const item=current;current=null;
    if(item){item.motion.cancel();item.ring.remove()}
  }
  function onPlace(geo,box,area,portrait){
    if(!current||!geo||!box)return;
    if(!area||!portrait||
      ['left','top','w','h','scale','compact'].some(k=>geo[k]!==area[k])||
      ['left','top','width','height','show','missing','opacity'].some(k=>box[k]!==portrait[k]))
      stop();
  }
  function refresh(){
    if(reduced.matches||forced.matches||!voiceToggle.checked||!toggle.checked)stop();
    toggle.disabled=!voiceToggle.checked||reduced.matches||forced.matches;
    hint.textContent=reduced.matches?'已减少动态效果；水波暂停。':
      forced.matches?'高对比度模式下暂停水波。':
      !voiceToggle.checked?'打开立绘互动后可使用。':'只在点中立绘时显示；不改变音量。';
  }
  function reload(){
    try{toggle.checked=localStorage.getItem(key)==='true';stored=true}
    catch{toggle.checked=false;stored=false}
    refresh();
  }
  reload();
  toggle.onchange=()=>{
    const value=String(toggle.checked);
    try{localStorage.setItem(key,value);stored=localStorage.getItem(key)===value}
    catch{stored=false}
    refresh();syncSaved();
  };
  watch(window,'storage',e=>{if(e.key===key||e.key===null){reload();syncSaved()}});
  for(const media of [reduced,forced])watch(media,'change',refresh);
  for(const event of ['blur','pagehide','resize'])watch(window,event,stop);
  watch(document,'visibilitychange',()=>{if(document.hidden)stop()});
  function pulse(x,y){
    if(!toggle.checked||toggle.disabled||!voiceToggle.checked||reduced.matches||forced.matches||
       document.hidden||!document.hasFocus()||!root.isConnected||
       !Number.isFinite(x)||!Number.isFinite(y)||!Element.prototype.animate)return;
    stop();
    const ring=document.createElement('div');
    ring.className='rl09-portrait-ripple';ring.setAttribute('aria-hidden','true');
    ring.style.left=x+'px';ring.style.top=y+'px';
    try{
      root.append(ring);
      const motion=ring.animate([
        {transform:'translate(-50%,-50%) scale(.24)',opacity:.95},
        {transform:'translate(-50%,-50%) scale(.68)',opacity:.73,offset:.35},
        {transform:'translate(-50%,-50%) scale(1.12)',opacity:0}
      ],{duration:540,easing:'cubic-bezier(.15,.65,.35,1)'});
      current={ring,motion};
      motion.onfinish=()=>{if(current?.motion===motion)stop()};
    }catch{ring.remove()} // Optional feedback must never swallow a valid click.
  }
  return {pulse,stop,onPlace,refresh,stored:()=>stored};
}

function leafWhispers({ui,print,body,menu,watch,syncSaved,blocked,suppressed,close,metrics,custom=false,voice='ja',languages,portraitToggle,rippleToggle,rippleHint,alertPlaying,portraitVoice=voice,onSample,stopAlertPreview}){
  const pack=null /* LEAFVEIN_SPEECH */;
  const {el,button}=ui;
  const key='leafvein.whispers.v1',intervals=[30,45,50,60,90];
  let clips=pack.languages[voice],repeatSample=false;
  const replies=leafPortraitReplies();
  const portraitJa=Array.isArray(pack.portraitJa)&&pack.portraitJa.length===10&&pack.portraitJa.every(Boolean)?pack.portraitJa:null;
  const expressions={'散步':9,'喝水':3,'休息':2,'糖果':6,'歇脚':4,'撑伞':10,'烦恼':8,'放松':9};
  function face(id){
    // Paint both opacities from the same expression immediately. The next
    // audio may not be playable yet while the previous light layer fades.
    const pair=pack.expressions?.[id];
    if(pair&&print.getAttribute('data-lv-expression')===String(id))return;
    if(!pair){
      if(print.hasAttribute('data-lv-expression')){
        print.removeAttribute('data-lv-expression');
        print.style.removeProperty('--lv-speaking-face');
        for(const color of ['day','night'])print.style.removeProperty('--lv-expression-'+color);
      }
      return;
    }
    for(const color of ['day','night']){
      print.style.setProperty('--lv-expression-'+color,'url("data:image/png;base64,'+pair[color]+'")');
    }
    const bright=pack.speaking?.faces[id];
    if(bright)print.style.setProperty('--lv-speaking-face','url("data:image/png;base64,'+bright+'")');
    else print.style.removeProperty('--lv-speaking-face');
    print.setAttribute('data-lv-expression',String(id));
  }
  function edition(){
    return languages[current?.scene==='portrait'?portraitVoice:voice];
  }
  function setLanguage(id,portraitId=id){
    if(!Object.hasOwn(pack.languages,id)||!Object.hasOwn(pack.languages,portraitId))return;
    const restChanged=id!==voice,portraitChanged=portraitId!==portraitVoice;
    if(!restChanged&&!portraitChanged)return;
    if(portraitChanged)replies.reset();
    if(current&&(current.scene==='portrait'?portraitChanged:restChanged))stop();
    voice=id;portraitVoice=portraitId;clips=pack.languages[id];
    repeatSample=cursor>=0;
    result.hidden=true;result.textContent='';delete document[reportKey];
    describe();
  }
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
  function paint(seconds,left,paused,silenced){
    if(silenced&&current&&!current.manual){replies.reset();stop()}
    const message=paused||(!prefs.enabled?'提醒已关':silenced?'免打扰中':left?'下次提醒':'稍后提醒');
    const time=duration(seconds),next=prefs.enabled&&!silenced&&left?duration(left):'';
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
  const level=el('div',controls,'row');
  const label=el('label',level,'','提醒音量');
  const slider=el('input',level);
  slider.id='lv-whisper-volume';label.htmlFor=slider.id;
  slider.type='range';slider.min=0;slider.max=100;slider.step=1;
  const value=el('span',level,'number');
  const hint=el('div',controls,'note');
  const playRow=el('div',controls,'whisper-launch');
  const onPrint=button(playRow,'whisper-print','窗内播放','portrait',true);
  const where=el('span',playRow);
  const result=el('div',controls,'note whisper-result');
  const reportKey=Symbol.for('leafvein.reminder.result');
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
  const retry=button(note,'whisper-retry','点此播放'+edition(),'speaker',true);
  retry.hidden=true;
  let compact='',mounted=false,frameReady=false;
  // The stock print and its expressions are already translucent. Keep the
  // original layout value untouched, even if it changes during a long line.
  let speakingLayer,portraitShown=false,alertSpeech=false;
  const reducedSpeech=!custom&&pack.speaking?matchMedia('(prefers-reduced-motion: reduce)'):null;
  let lit=false,fade=null;
  function finishFade(){
    fade?.motion.cancel();fade=null;
    if(!lit)speakingLayer?.remove();
  }
  function lightPortrait(on,immediate=false){
    if(!speakingLayer)return;
    const changed=lit!==on;
    lit=on;
    if(on&&speakingLayer.parentNode!==print)print.append(speakingLayer);
    if(immediate||reducedSpeech.matches||!speakingLayer.animate)return finishFade();
    if(!changed)return;
    // Another line can start before the last one has faded. Reverse from the
    // displayed opacity without briefly removing the face or restarting at zero.
    // Read the eased progress of our own effect. Resolving computed style here
    // would also flush changes to the new expression and caption.
    const from=fade?fade.from+(fade.to-fade.from)*(fade.motion.effect.getComputedTiming().progress??0):Number(!on);
    const to=Number(on);
    if(from===to)return finishFade();
    fade?.motion.cancel();
    const motion=speakingLayer.animate([{opacity:from},{opacity:to}],{
      duration:(on?180:250)*Math.sqrt(Math.abs(to-from)),
      easing:on?'cubic-bezier(.25,.05,.3,1)':'ease-in-out',fill:'both'
    });
    fade={motion,from,to};
    motion.onfinish=()=>{if(fade?.motion===motion)finishFade()};
  }
  if(reducedSpeech)watch(reducedSpeech,'change',()=>{if(reducedSpeech.matches)finishFade()});
  function showSpeaker(){
    if(custom||!pack.speaking)return;
    const talking=current?.speaking&&(current.audio?.volume??current.gain?.gain.value)>0;
    if(!portraitShown||document.hidden||blocked())return lightPortrait(false,true);
    if(!talking&&!alertSpeech)return lightPortrait(false);
    if(!speakingLayer){
      speakingLayer=document.createElement('div');
      speakingLayer.className='lv-speaking';
      speakingLayer.setAttribute('aria-hidden','true');
      speakingLayer.style.backgroundImage='url("data:image/png;base64,'+pack.speaking.body+'")';
    }
    lightPortrait(true);
  }
  function alertVoice(on){alertSpeech=on;showSpeaker()}
  function anchor(x,y,width,small){
    compact='right:'+Math.max(4,x)+'px;bottom:'+(y+(small?47:43))+'px;max-width:'+Math.max(1,width-(small?12:32))+'px';
  }
  function place(geo,v){
    portrait?.place(geo,v);
    portraitShown=!!(geo&&v.show&&!v.missing&&v.opacity);
    if(!portraitShown)stopPortrait();
    showSpeaker();
    let css='';
    if(!custom&&geo&&!geo.compact&&v.show&&!v.missing&&v.opacity>0&&!ui.dialog.open){
      const w=v.width/.96,h=v.height/.92;
      const x=v.left+v.width/2-.3924*w,y=v.top+v.height/2+.3062*h;
      const size=Math.min(16,Math.max(12,w*.035));
      if(w>=210&&x>=geo.w/2+378&&x+w*.788<=geo.w&&y>size*2&&y+size*2<=geo.h){
        const s=geo.scale||1;
        css='left:'+(geo.left+x*s)+'px;top:'+(geo.top+y*s)+'px;width:'+w*.788*s+'px;font-size:'+size*s+'px';
      }
    }
    const before=room;
    room=!!css;
    note.toggleAttribute('data-compact',!room);
    const style=css||compact;
    if(note.getAttribute('style')!==style)note.setAttribute('style',style);
    if(before!==room&&menu.open)describe();
    mounted=!!geo;
    const ready=mounted&&!blocked();
    if(ready===frameReady)return;
    frameReady=ready;
    if(ready)resume();else suspend();
  }
  function describe(){
    const label='点此播放'+edition();
    retry.lastChild.textContent=label;retry.setAttribute('aria-label',label);
    const silenced=suppressed();
    onPrint.disabled=blocked()||silenced;
    const clip=clips[Math.max(0,cursor)];
    const caption=(prefs.volume?'窗内播放':'窗内预览')+' · '+clip.name;
    onPrint.lastChild.textContent=caption;
    onPrint.setAttribute('aria-label',caption);
    hint.textContent=blocked()?'专注期间暂停提醒。':
      silenced?'免打扰期间暂停提醒，仍可试听。':
      !prefs.enabled?'定时提醒已关闭，仍可试听。':
      '空闲 3 分钟暂停，10 分钟后重算提醒间隔。';
    where.textContent=room?'生态科上方':'双环旁';
  }
  function output(){
    const n=slider.valueAsNumber;
    slider.style.setProperty('--pct',n+'%');
    value.textContent=n?n+'%':'字幕';
    slider.setAttribute('aria-valuetext',n?n+'%':'仅字幕');
    if(current?.audio)current.audio.volume=n/100;
    if(current?.gain)current.gain.gain.value=n/100;
    if(current?.speaking)showSpeaker();
    if(!current)playLabel(false);
  }
  function refresh(){
    toggle.checked=prefs.enabled;showTimer.checked=prefs.timer;
    metrics?.setClock(prefs.timer?readout:null);
    summary.textContent=prefs.enabled?prefs.minutes+' 分钟':'';
    const title='提醒间隔 '+prefs.minutes+' 分钟，'+(prefs.volume?'音量 '+prefs.volume+'%':'仅字幕');
    options.title=title;options.setAttribute('aria-label','缪缪的悄悄话设置，'+title);
    slider.value=prefs.volume;output();if(menu.open)describe();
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
    const action=playing?'停止':prefs?.volume===0?'预览':'试听';
    test.lastChild.textContent=action;
    test.setAttribute('aria-label',action+'缪缪的悄悄话');
  }
  function release(job){
    clearTimeout(job.watchdog);
    if(job.speaking){job.speaking=false;showSpeaker()}
    if(job.audio){
      const a=job.audio;job.audio=null;
      a.onended=a.onerror=a.onplaying=a.onwaiting=a.onpause=a.ontimeupdate=null;
      a.pause();a.removeAttribute('src');a.load();
    }
    if(job.ctx){
      job.ctx.close().catch(()=>{});job.ctx=job.gain=null;
    }
    if(job.url){URL.revokeObjectURL(job.url);job.url=null}
  }
  function stop(nextPortrait=false){
    const job=current;current=null;
    if(job?.manual)onSample?.(job.scene,false);
    if(job){
      if(!job.fallback&&!job.done)report(job.clip,'已停止');
      clearTimeout(job.finish);clearTimeout(job.cue);release(job);
      // A following portrait line replaces both complete heads in place.
      // Still release the old player and its cues before starting another.
      if(job.fromPortrait&&!nextPortrait)face(null);
    }
    if(!nextPortrait||!job?.fromPortrait)note.hidden=true;
    retry.hidden=sample.hidden=true;
    playLabel(false);
  }
  function finishAfter(job,ms){
    clearTimeout(job.finish);
    job.finish=setTimeout(()=>{
      if(current!==job)return;
      stop();
      // A timed reminder can borrow the caption without ending the exchange.
      if(!job.manual&&!job.fromPortrait&&replies.held)speak(replies.held,false,{portrait:true,restore:true});
    },ms);
  }
  // Window previews use the reminder caption but yield to alerts like menu samples.
  function speak(clip,manual,{portrait:fromPortrait=false,restore=false,printPreview=false,
                              scene=fromPortrait?'portrait':'rest'}={}){
    stop(fromPortrait);
    const job=current={manual,clip,fromPortrait,scene,printPreview};
    retry.lastChild.textContent='点此播放'+edition();
    retry.setAttribute('aria-label',retry.lastChild.textContent);
    const held=clip===replies.held;
    if(fromPortrait)face(clip.face||expressions[clip.name]);
    if(manual){
      playLabel(true);
      const caption=clip.first+(clip.second||'');
      sample.hidden=false;words.textContent=caption;
      const label=(prefs.volume?'试听':'字幕')+' · '+edition()+' · '+clip.name;
      onSample?.(scene,true,label,prefs.volume?'':caption);
    }else{
      first.textContent=clip.first;second.textContent=clip.second||'';
      second.hidden=!clip.second;second.style.visibility='hidden';
      note.hidden=false;
    }
    const showSecond=()=>{if(job===current)second.style.visibility='visible'};
    function cue(){
      clearTimeout(job.cue);
      if(!manual&&clip.second){
        if(clip.cue)job.cue=setTimeout(showSecond,clip.cue);
        else showSecond();
      }
    }
    function captionOnly(reason){
      if(current!==job||job.fallback)return;
      job.fallback=true;release(job);
      if(reason){
        report(clip,'未能播放'+edition()+'，'+reason);
        if(manual)words.textContent+='（未能播放'+edition()+'）';
        else retry.hidden=false;
      }else report(clip,'仅字幕');
      if(held){clearTimeout(job.finish);return}
      finishAfter(job,reason?10500:Math.max(4400,(clip.cue||0)+3500));
    }
    // Captions have their own deadline even if the audio device stalls.
    cue();
    // Returning from a rest reminder restores only the face and words.
    if(restore){job.done=true;return}
    if(!prefs.volume||!clip.mp3){captionOnly('');return}
    function playing(){
      if(current!==job||job.fallback)return;
      job.speaking=true;showSpeaker();
      clearTimeout(job.watchdog);cue();report(clip,edition()+'播放中');
    }
    function silent(){
      if(job!==current||!job.speaking)return;
      job.speaking=false;showSpeaker();
    }
    function ended(){
      if(current!==job||job.fallback)return;
      silent();
      clearTimeout(job.watchdog);job.done=true;showSecond();report(clip,edition()+'已播完');
      if(held){clearTimeout(job.finish);release(job);return}
      finishAfter(job,manual?600:2400);
    }
    report(clip,'正在准备'+edition());
    if(held)job.finish=setTimeout(()=>captionOnly('音频未就绪'),10500);
    else finishAfter(job,10500);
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
      a.onplaying=playing;a.onended=ended;a.onwaiting=a.onpause=silent;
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
    if(!current||current.manual||!foreground()||suppressed()||alertPlaying?.())return;
    speak(current.clip,false,{portrait:current.fromPortrait,printPreview:current.printPreview});
  };
  function preparePreview(){
    if(!menu.open||document.hidden)return false;
    stopAlertPreview?.();
    return !alertPlaying?.();
  }
  function preview(scene='rest'){
    if(!preparePreview())return;
    if(!repeatSample)cursor=(cursor+1)%clips.length;
    repeatSample=false;describe();
    const sampleClips=scene==='portrait'?pack.languages[portraitVoice]:clips;
    speak(sampleClips[cursor],true,{scene});
  }
  test.onclick=()=>current?stop():preview();
  next.onclick=()=>preview(current?.scene);
  function previewScene(scene){
    if(current?.manual&&current.scene===scene)return stop();
    if(!current||current.manual)preview(scene);
  }
  onPrint.onclick=()=>{
    if(blocked()||suppressed()||!preparePreview())return;
    const clip=clips[Math.max(0,cursor)];
    close();speak(clip,false,{printPreview:true});
  };
  toggle.onchange=()=>{
    expand(toggle.checked);
    save({...prefs,enabled:toggle.checked});
  };
  showTimer.onchange=()=>save({...prefs,timer:showTimer.checked});
  slider.oninput=output;
  slider.onchange=()=>save({...prefs,volume:slider.valueAsNumber});
  function popupOpen(){
    if(menu.open||ui.root.querySelector('dialog[open]'))return true;
    for(const popup of document.querySelectorAll('dialog[open],[aria-modal=true],[role=menu],[role=listbox]')){
      if(popup.getClientRects().length&&popup.getAttribute('aria-hidden')!=='true')return true;
    }
    return false;
  }
  function nextClip(from=clips){
    if(!order.length){
      order=Array.from(from.keys());
      for(let i=order.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [order[i],order[j]]=[order[j],order[i]];
      }
      if(order[0]===previous)[order[0],order[1]]=[order[1],order[0]];
    }
    previous=order.shift();
    return from[previous];
  }
  function remind(){
    if(!prefs.enabled||!active()||alertPlaying?.()||popupOpen())return false;
    if(current&&(current.clip!==replies.held||(!current.done&&!current.fallback)))return false;
    speak(nextClip(),false);
    return true;
  }
  // Direct playback never enables timed reminders or resets the interval.
  // Keep this Codex-only switch outside the shared preference payload.
  let portraitStored=true;
  const ripple=portraitToggle&&rippleToggle&&!custom?leafPortraitRipple({
    root:ui.root,watch,toggle:rippleToggle,voiceToggle:portraitToggle,hint:rippleHint,syncSaved
  }):null;
  function stopPortrait(){
    ripple?.stop();replies.reset();portrait?.clear();
    if(current?.fromPortrait)stop();
  }
  const portrait=portraitToggle&&!custom?leafPortraitTap({
    print,watch,onPlace:ripple?.onPlace,
    available:()=>portraitToggle.checked&&(!current||current.fromPortrait)&&foreground()&&!blocked()&&
      !suppressed()&&!alertPlaying?.()&&!popupOpen(),
    play(e){
      ripple?.pulse(e.clientX,e.clientY);
      const response=replies.tap(performance.now(),portraitVoice==='ja'?portraitJa:null);
      if(response==='ordinary'){
        if(!current||current.done||current.audio?.ended)speak(nextClip(pack.languages[portraitVoice]),false,{portrait:true});
      }else if(response)speak(response,false,{portrait:true});
    }
  }):null;
  if(portrait){
    const pref='leafvein.portrait-voice.v1';
    function reload(){
      try{portraitToggle.checked=localStorage.getItem(pref)!=='false';portraitStored=true}
      catch{portraitToggle.checked=false;portraitStored=false}
      if(!portraitToggle.checked)stopPortrait();
      ripple?.refresh();
    }
    reload();
    portraitToggle.onchange=()=>{
      if(!portraitToggle.checked)stopPortrait();
      ripple?.refresh();
      const value=String(portraitToggle.checked);
      try{localStorage.setItem(pref,value);portraitStored=localStorage.getItem(pref)===value}
      catch{portraitStored=false}
      syncSaved();
    };
    watch(window,'storage',e=>{if(e.key===pref||e.key===null){reload();syncSaved()}});
  }
  const clock=leafWhisperClock(remind,paint,active,suppressed);
  function foreground(){
    return mounted&&print.isConnected&&!document.hidden&&document.hasFocus();
  }
  function active(){
    return (prefs.enabled||prefs.timer)&&foreground()&&!blocked();
  }
  function resume(){
    showSpeaker();
    if(active())clock.touch();
    else clock.pause(!prefs.enabled&&!prefs.timer?'计时已关':mounted&&blocked()?'暂停计时':'后台暂停');
  }
  function suspend(){
    clock.pause(mounted&&blocked()?'暂停计时':'后台暂停');ripple?.stop();replies.reset();portrait?.clear();stop();
    lightPortrait(false,true);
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
    hasPortraitJa:!!portraitJa,
    previewScene,stopPreview(){if(current?.manual||current?.printPreview)stop()},
    place,anchor,setLanguage,stopPortrait,alertVoice,copyValues:read,suspend(){frameReady=false;suspend()},resume,describe,stored:()=>stored&&portraitStored&&(!ripple||ripple.stored()),
    open(){ripple?.stop();replies.reset();stop();cursor=-1;repeatSample=false;expand(false);describe()},
    close(){ripple?.stop();replies.reset();stop()}
  };
}
