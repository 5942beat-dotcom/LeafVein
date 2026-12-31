// Build a single plate for app startup, byte transfer and the decoded frame.
// The cold player and manual previews share the same dialog and media clock.
function leafFilmPlate(ui){
  const {el,button,icon,root}=ui;
  const screen=el('dialog',root,'cinema');
  screen.id='lv-cinema';
  screen.setAttribute('aria-label','晨露 · 开屏动画');
  const mist=el('div',screen,'film-mist');
  // The first decoded frame opens out of the dial. Keep the warm paper
  // behind it until the wave has reached every corner.
  const loading=el('div',screen,'waiting');
  const seal=el('div',loading,'film-seal');
  const dial=el('div',seal,'film-dial');
  dial.setAttribute('aria-hidden','true');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 220 220');
  const arc=document.createElementNS(svg.namespaceURI,'circle');
  for(const [k,v] of Object.entries({cx:110,cy:110,r:99,pathLength:100}))arc.setAttribute(k,v);
  const search=arc.cloneNode(false);
  search.classList.add('film-search');
  svg.append(arc,search);dial.append(svg);
  const wordmark=el('div',seal,'film-mark');
  icon(wordmark,'rhine').setAttribute('pathLength','200');
  el('strong',wordmark,'','RHINE LAB');
  el('span',wordmark,'','ECOLOGICAL SECTION');
  const readout=el('div',loading,'film-readout');
  const status=el('span',readout,'','正在准备《晨露》');
  status.setAttribute('role','status');
  const percent=el('span',readout,'film-percent');
  percent.setAttribute('aria-hidden','true');
  function progress(n){
    // The arc and readout share the same sample, including the last frame.
    arc.style.strokeDashoffset=String(100-n);
    const value=Math.floor(n);
    if(percent.textContent===value+'%')return;
    screen.toggleAttribute('data-seeking',value===0);
    percent.textContent=value+'%';
  }
  progress(0);
  // The entry and exit have different centres. Keep their transforms on
  // separate layers so neither disqualifies the other for compositing.
  const water=el('div',screen,'film-water');
  const still=el('div',water,'film-still');
  const iris=el('div',still,'film-iris');
  const paper=el('div',iris,'film-paper');
  const glint=el('div',screen,'wave-light');
  const crest=el('div',screen,'film-crest');
  crest.setAttribute('aria-hidden','true');
  const tools=el('div',screen,'projection-tools');
  const sound=button(tools,'toggle-sound','切换本次声音 · M','silent');
  const invitation=el('span',sound,'invite','开启声音');
  el('kbd',sound,'invite','M');
  function paintSound(enabled,offer=''){
    invitation.textContent=offer||'开启声音';
    sound.toggleAttribute('data-invite',!!offer);
    sound.querySelector('path').setAttribute('d',ui.icons[enabled?'speaker':'silent']);
    sound.title=(offer||((enabled?'关闭':'打开')+'本次声音'))+' · M';
    sound.setAttribute('aria-label',sound.title);
    sound.setAttribute('aria-pressed',String(enabled));
  }
  const skip=button(tools,'skip','跳过');
  el('kbd',skip,'','Esc');
  const track=el('div',screen,'movie-track');
  const fill=el('div',track);
  return {screen,seal,progress,status,tools,sound,paintSound,skip,track,fill,water,still,iris,paper,crest,glint,mist};
}

// This layer is behind the film and outside its modal. On a slow boot the
// aperture can open onto moving paper instead of a blank or inactive editor.
// On a fast boot it is retired behind the film, before the wave reaches it.
function leafArrival(css,modes){
  const slot=Symbol.for('leafvein.arrival.v1'),seen=Symbol.for('leafvein.intro.v1');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  if(document[seen]||document[slot]||reduce.matches||document.hidden||!document.documentElement||
      document.querySelector('dialog[open],[aria-modal=true],main'))return false;
  const startup=leafStartupOptions();
  if(startup.interrupted())return false;
  const prefs=startup.read(),film=modes.includes(prefs.mode);
  if(!film&&prefs.mode!=='trace')return false;
  const host=document.createElement('div');
  host.id='leafvein-arrival';
  host.toggleAttribute('data-dark',leafOpeningIsDark());
  const ui=leafLayoutUI(host,css);
  ui.trigger.hidden=true;
  const curtain=ui.el('div',ui.root,'waiting arrival'+(film?' tail':''));
  const seal=ui.el('div',curtain,'film-seal');
  const dial=ui.el('div',seal,'film-dial');
  dial.setAttribute('aria-hidden','true');
  const wordmark=ui.el('div',seal,'film-mark');
  if(!film){
    ui.icon(wordmark,'rhine');
    ui.el('strong',wordmark,'','RHINE LAB');
    ui.el('span',wordmark,'','ECOLOGICAL SECTION');
  }
  ui.el('div',curtain,'film-readout','正在打开工作区').setAttribute('role','status');
  const controller=new AbortController();
  const watch=(target,type,fn,capture=false)=>
    target.addEventListener(type,fn,{capture,signal:controller.signal});
  const pending=document[slot]={host,ui,adopted:false,release,reveal,dismiss};
  const timer=setTimeout(()=>pending.adopted?reveal():dismiss(),film?26000:12000);
  function release(){
    clearTimeout(timer);controller.abort();
    if(document[slot]===pending)delete document[slot];
    curtain.remove();
  }
  function dismiss(){
    document[seen]=true;
    pending.movie?.stop('',false);
    release();
    if(!pending.adopted)host.remove();
  }
  function reveal(){
    if(document[slot]!==pending)return;
    clearTimeout(timer);
    delete document[slot];
    if(document.hidden||reduce.matches||!curtain.animate){curtain.remove();return}
    const fade=curtain.animate([{opacity:1},{opacity:0}],{duration:220,easing:'ease-out',fill:'forwards'});
    return fade.finished.catch(()=>{}).then(()=>curtain.remove());
  }
  try{
    // The shell may keep its body hidden until session restore finishes.
    // Keep the loading surface independent of that body and its opacity.
    document.documentElement.append(host);
    watch(window,'pagehide',dismiss);
    watch(document,'visibilitychange',()=>{if(document.hidden&&!pending.adopted)dismiss()});
    watch(reduce,'change',()=>{if(reduce.matches&&!pending.adopted)dismiss()});
    watch(window,'keydown',e=>{
      if(e.key==='Escape'&&!pending.movie?.active()&&document[slot]===pending){
        if(pending.adopted)reveal();else dismiss();
      }
    },true);
    if(film){
      document[seen]=true;
      const movie=pending.movie=leafMovie(ui,{watch,finished:(_preview,_error,completed)=>{
        if(!completed)dismiss();
      }});
      movie.play(prefs.mode,{...prefs,voice:leafSceneVoices(startup).read().opening},false);
    }
    return true;
  }catch{
    dismiss();return false;
  }
}

// A short-lived local movie. The browser gets bytes only for the requested
// cut. Skipping it invalidates pending chunks and immediately frees the player.
function leafMovie(ui,{watch,finished,prepareMark,offline=false}){
  const {screen,seal,progress,tools,sound,paintSound,skip,track,fill,water,still,iris,paper,crest,glint,mist}=leafFilmPlate(ui);
  const motion=matchMedia('(prefers-reduced-motion: no-preference)');
  const lap=2800,loadLimit=8000;
  screen.style.setProperty('--film-lap',lap+'ms');
  const problem='这次未能播放《晨露》。请检查 cinema 文件夹，或改用双环。';
  let job=null;
  const updateSound=()=>{
    const v=job?.video;
    if(!v)return;
    const muted=job.output?job.output.muted:v.muted;
    screen.dataset.audio=job.output?(job.output.started?'windows':'preparing'):muted?'muted':'inline';
    paintSound(!muted,job.needsGesture?'开启声音':'');
  };
  function toggle(){
    if(!job)return;
    if(job.output){
      // Only one path may be audible. The video stays muted throughout
      // native playback, including when M is pressed during setup.
      job.output.muted=!job.output.muted;
      job.output.wake();
    }else job.video.muted=!job.video.muted;
    if(!job.playing&&!job.preview)job.choseSound=true;
    job.needsGesture=false;
    updateSound();
  }
  // Native sound is offered only for an opted-in cold start, after
  // play() actually reports NotAllowedError. It follows this same video.
  function prepareAudio(current){
    const v=current.video;
    let waiting=null,heartbeat,deadline,dirty=true;
    const startMuted=()=>v.play().catch(()=>{if(job===current)stop(problem)});
    function wake(){
      dirty=true;
      if(waiting)waiting();
    }
    function release(){
      clearTimeout(deadline);
      current.output=null;
      wake();
    }
    function fallback(){
      const state=current.output;
      if(!state)return;
      release();
      current.needsGesture=!state.muted;
      updateSound();
      if(!state.started)void startMuted();
    }
    function control(action){
      const state=current.output;
      if(!state||document.hidden)return null;
      if(action==='failed'){fallback();return null}
      clearTimeout(deadline);
      deadline=setTimeout(fallback,2200);
      if(action==='start'&&!state.started){
        state.started=true;
        updateSound();
        void startMuted();
        return true;
      }
      if(action!=='clock'||!state.started||waiting)return null;
      return new Promise(resolve=>{
        waiting=()=>{
          waiting=null;dirty=false;clearTimeout(heartbeat);
          if(!current.output||document.hidden)return resolve(null);
          const active=current.playing&&!v.paused&&!v.ended&&v.readyState>=3&&!state.muted;
          resolve({ms:Math.round(v.currentTime*1000),gain:active?Math.round(v.volume*100):0});
        };
        if(dirty)waiting();else heartbeat=setTimeout(waiting,300);
      });
    }
    current.output={started:false,muted:false,control,wake,release};
    deadline=setTimeout(fallback,1600);
    updateSound();
  }
  // Transfer the prepared mark to the workspace once, even when the
  // animation ends before the audio or a resize replaces the water effect.
  function enterWorkspace(current){
    current.complete=true;
    current.mark?.start();
    current.mark=null;
  }
  function stop(error='',resume=true){
    if(!job)return;
    const prev=job;job=null;
    prev.cancelLoading?.();
    prev.output?.release();
    prev.mark?.finish();
    clearTimeout(prev.timer);
    clearTimeout(prev.paintTimer);
    closeIris(prev);
    prev.observer?.disconnect();
    for(const effect of prev.effects||[])effect.cancel();
    const v=prev.video;
    if(prev.callback!=null)v.cancelVideoFrameCallback(prev.callback);
    v.onended=v.onerror=v.onplaying=v.onwaiting=v.onpause=v.ontimeupdate=null;
    v.pause();v.removeAttribute('src');v.load();v.remove();
    if(prev.url)URL.revokeObjectURL(prev.url);
    prev.bytes=null;
    screen.close();screen.removeAttribute('data-playing');delete screen.dataset.cut;delete screen.dataset.audio;delete paper.dataset.wing;
    if(resume)finished(prev.preview,error,prev.complete);
  }
  // Connect only when the print has actually mounted. A short film may
  // already have finished while Codex was restoring a large conversation.
  function adopt(hooks){
    ({finished,prepareMark}=hooks);
    const mark=prepareMark();
    if(job&&!job.handedOff)job.mark=mark;
    else mark?.start();
  }
  function armTimeout(current,ms){
    clearTimeout(current.timer);
    current.timer=setTimeout(()=>{if(current===job)stop(problem)},ms);
  }
  // Start the dial on the first painted frame, concurrently with byte transfer.
  // Neither the media clock nor the Windows sound clock runs under the seal.
  function loading(current){
    return new Promise(resolve=>{
      const deadline=performance.now()+loadLimit;
      let first,last,frame,completeAt,value=0,buffered=false;
      current.cancelLoading=()=>{cancelAnimationFrame(frame);resolve(false)};
      function tick(now){
        first??=now;
        last??=now;
        const elapsed=now-first;
        if(!buffered&&current.video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA){
          buffered=true;
          // A late first frame still needs time to close the ring, start the
          // sound helper (up to 1600 ms) and receive the playing event.
          const grace=3200;
          if(now+grace>deadline)armTimeout(current,grace);
        }
        // Never outrun delivered bytes or show 100% before the first frame.
        // Ease late data into the dial at most four times as fast as a normal lap.
        const target=Math.min(current.received,buffered?100:99,elapsed*100/lap);
        const next=Math.min(target,value+(now-last)*400/lap);
        last=now;
        if(next!==value){value=next;progress(value)}
        if(value===100)completeAt??=now;
        // Let the completed circle remain visible briefly before the wave.
        if(!motion.matches||(completeAt!=null&&now-completeAt>=180)){
          current.cancelLoading=null;
          resolve(true);
          return;
        }
        frame=requestAnimationFrame(tick);
      }
      frame=requestAnimationFrame(tick);
    });
  }
  function play(mode,prefs,preview){
    if(job?.handedOff)stop('',false);
    if(job||screen.open)return;
    const video=document.createElement('video');
    video.disablePictureInPicture=true;video.playsInline=true;
    video.disableRemotePlayback=true;video.muted=!prefs.sound;video.volume=prefs.volume/100;
    video.setAttribute('aria-label',mode==='short'?'晨露 · 眨眼敬礼':'晨露 · 回眸与流形');
    progress(0);
    screen.dataset.cut=mode;
    paper.prepend(video);
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
    // Snapshot the language for this transfer. The duration still drives framing.
    const cut=mode+(prefs.voice==='zh'?'-zh':prefs.voice==='en'?'-en':'');
    const current=job={id,mode,cut,video,preview,frame:prefs.frame,live:prefs.live,taken:false,offset:0};
    current.received=offline?100:0;
    current.autoSound=!preview&&!video.muted&&video.volume>0;
    updateSound();
    screen.showModal();
    if(motion.matches)current.loading=loading(current);
    skip.focus({preventScroll:true});
    armTimeout(current,loadLimit);
    // The standalone preview is opened from the extracted directory. It has
    // no desktop signal or native audio helper. Use only the fixed local movie selections.
    if(offline){
      void run(current,false);
      return;
    }
    try{window.__leafVeinOpeningReady?.('')}catch{stop(problem)}
  }
  // A static circular cut can move on the compositor even while the shell
  // restores a long conversation. Keep the one real video stationary. At
  // perspective 1px, z = 1 - k projects the inner layer at exactly 1/k
  // throughout the outer layer's scale animation, with no per-frame script.
  function expand(outer,inner,origin,k,timing,effects){
    outer.style.transformOrigin=inner.style.transformOrigin=origin;
    const wave=outer.animate([{transform:'scale(1)'},{transform:'scale('+k+')'}],timing);
    effects.push(wave,inner.animate([
      {transform:'perspective(1px) translateZ(0px)'},
      {transform:'perspective(1px) translateZ('+(1-k)+'px)'}
    ],timing));
    return wave;
  }
  function aperture(frame,effects){
    const origin=frame.x+'px '+frame.y+'px';
    // Keep the soft edge resolvable on the small static mask, including in
    // split windows. The glint follows exactly the same two diameters.
    const factor=Math.min(64,Math.max(1,frame.diameter*(1-frame.core)/2));
    const diameters=[frame.diameter/factor,frame.diameter];
    const ring='radial-gradient(circle '+diameters[0]/2+'px at '+origin+',transparent '+frame.core*100+'%,black 100%)';
    const timing={
      delay:frame.start*1000,duration:(frame.end-frame.start)*1000,
      // Keep the 4K movie unmasked until the handoff actually begins.
      easing:'cubic-bezier(.333333,0,.666667,1)',fill:'forwards'
    };
    const wave=expand(water,still,origin,factor,timing,effects);
    // Do not mask the movie before the bead moves. Apply the gradient
    // once at the cue instead of resizing a viewport mask on every frame.
    effects.push(water.animate([{maskImage:ring},{maskImage:ring}],{
      delay:timing.delay,duration:0,fill:'forwards'
    }));
    // Fine lines on the moving waterline. One set of keyframes keeps the
    // reflected light and the aperture concentric during a live resize.
    const edge=frame.core*100;
    const light='radial-gradient(circle closest-side,transparent '+(edge-3)+'%,#fff8e91c '+(edge-.55)+
      '%,#fffcf3a6 '+edge+'%,#d4bc893b '+(edge+.36)+'%,transparent '+(edge+.8)+
      '%,#fffcf082 '+(edge+1.55)+'%,transparent '+(edge+1.92)+'%)';
    // Raster one small reflection. Resizing a screen-sized gradient every
    // frame is especially costly on a high-DPI cold start.
    const tile=1024;
    Object.assign(glint.style,{width:tile+'px',height:tile+'px',left:frame.x-tile/2+'px',
      top:frame.y-tile/2+'px',backgroundImage:light});
    effects.push(glint.animate(diameters.map(d=>({transform:'scale('+d/tile+')'})),timing));
    effects.push(mist.animate([{opacity:1},{opacity:.8,offset:.36},{opacity:0}],timing));
    return wave;
  }
  function compose(current){
    const v=current.video;
    const w=screen.clientWidth,h=screen.clientHeight;
    if(!w||!h||current!==job||current.handedOff)return;
    if(w===current.w&&h===current.h)return;
    current.w=w;current.h=h;
    // The readout sits beside the seal in shallow windows. Measure the
    // actual ring, including its flex offset, once per new viewport size.
    const x=seal.offsetLeft+seal.offsetWidth/2,y=seal.offsetTop+seal.offsetHeight/2;
    screen.style.setProperty('--spring-x',x+'px');
    screen.style.setProperty('--spring-y',y+'px');
    current.spring={origin:x+'px '+y+'px',well:seal.offsetWidth*99/220,
      shore:Math.ceil(Math.hypot(Math.max(x,w-x),Math.max(y,h-y)))+2};
    if(current.iris)unseal(current);
    const f=leafFrame(w,h,current.frame,current.mode,v.videoWidth,v.videoHeight);
    Object.assign(v.style,{width:f.width+'px',height:f.height+'px',left:f.left+'px',top:f.top+'px'});
    paper.dataset.wing=f.wing;
    const time=v.currentTime*1000;
    const duration=v.duration*1000;
    for(const effect of current.effects||[])effect.cancel();
    // A deliberate preview may still play the film with reduced motion.
    // Keep its framing and skip the extra full-screen effects in that case.
    if(!motion.matches||!Number.isFinite(duration)||!duration||!screen.animate)return;
    const live=current.live&&CSS.supports('mask-image','radial-gradient(transparent,black)')&&v.duration>=f.end;
    const effects=current.effects=[
      fill.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration,fill:'both'})
    ];
    if(live){
      // Continue the cut's audio tail without keeping a transparent modal
      // in front of a working composer. A manual preview returns to settings.
      const wave=aperture(f,effects);
      if(current.mode==='full'){
        // The miniature is part of the footage. Pull it out of focus as
        // the bead leaves her hand, before its tiny chrome can double up
        // with the user's real title bar, side rail or composer.
        const blur=Math.max(3,Math.min(10,f.width/190));
        effects.push(v.animate([{filter:'blur(0px)'},{filter:'blur('+blur+'px)'}],{
          delay:(f.start+.035)*1000,duration:655,easing:'ease-in-out',fill:'forwards'
        }));
      }
      wave.onfinish=()=>{
        if(current!==job||effects!==current.effects||current.handedOff)return;
        current.handedOff=true;
        current.observer.disconnect();
        enterWorkspace(current);
        screen.close();
        if(current.preview){
          current.preview=false;
          finished(true,'');
        }
      };
      for(const bar of [tools,track])effects.push(bar.animate([{opacity:1},{opacity:0}],{
        delay:(f.end-.85)*1000,duration:340,fill:'forwards'
      }));
    }else{
      const fade=Math.min(duration,current.mode==='short'?580:980);
      effects.push(screen.animate([{opacity:1},{opacity:0}],{
        delay:duration-fade,duration:fade,fill:'forwards',easing:'ease-in-out'
      }));
    }
    for(const effect of effects){
      if(v.paused||v.readyState<3)effect.pause();
      effect.currentTime=time;
    }
  }
  function closeIris(current){
    for(const effect of current.iris||[])effect.cancel();
    current.iris=null;
    screen.removeAttribute('data-unsealing');
  }
  function unseal(current){
    // Resizing changes the dial's position. Keep its existing timeline and
    // retire the old effects without letting their finish events win.
    const elapsed=current.iris?.[0].currentTime||0;
    if(!motion.matches||!screen.animate||!current.spring?.well){closeIris(current);return}
    for(const effect of current.iris||[])effect.cancel();
    const effects=current.iris=[];
    const {origin,well,shore}=current.spring;
    const short=current.mode==='short';
    const gather=short?95:165, spread=short?510:730;
    screen.style.setProperty('--gather',gather+'ms');
    screen.style.setProperty('--spread',spread+'ms');
    screen.style.setProperty('--well',well+'px');
    screen.setAttribute('data-unsealing','');
    const timing={delay:gather,duration:spread,fill:'both',easing:'cubic-bezier(.333333,.5,.666667,1)'};
    const wave=expand(iris,paper,origin,shore/well,timing,effects);
    effects.push(crest.animate([well,shore].map(r=>({transform:'scale('+r/460.8+')'})),timing));
    wave.onfinish=()=>{
      if(current===job&&effects===current.iris)closeIris(current);
    };
    if(elapsed)for(const effect of effects)effect.currentTime=elapsed;
  }
  async function run(current,allowAudio){
    const v=current.video;
    const reveal=()=>{
      if(current!==job||current.shown)return;
      current.shown=true;
      progress(100);
      current.mark??=prepareMark?.();
      clearTimeout(current.paintTimer);
      unseal(current);
      screen.setAttribute('data-playing','');
    };
    // All animations use the same absolute clock, including delayed ones.
    const sync=()=>{
      if(current!==job||current.handedOff||!current.effects)return;
      for(const effect of current.effects){
        if(Math.abs(effect.currentTime-v.currentTime*1000)>65)effect.currentTime=v.currentTime*1000;
      }
    };
    v.onpause=()=>current.output?.wake();
    v.onwaiting=()=>{
      current.output?.wake();
      current.effects?.forEach(effect=>{if(effect.playState!=='finished')effect.pause()});
    };
    v.ontimeupdate=sync;
    v.onended=()=>{
      if(current!==job)return;
      // Without a live aperture the original film fades to the workspace.
      enterWorkspace(current);
      stop();
    };
    v.onerror=()=>{if(current===job)stop(problem)};
    v.onplaying=()=>{
      if(current!==job)return;
      const resumed=current.playing;
      current.playing=true;
      current.output?.wake();
      if(resumed){current.effects?.forEach(effect=>{if(effect.playState==='paused')effect.play()});sync();return}
      armTimeout(current,current.mode==='full'?18500:10500);
      current.observer=new ResizeObserver(()=>compose(current));
      compose(current);
      current.observer.observe(screen);
      // Some renderers throttle callbacks for a covered video. The playing
      // event still guarantees current data, so never strand the loading UI.
      if(current.decoded||!v.requestVideoFrameCallback)reveal();
      else current.paintTimer=setTimeout(reveal,100);
    };
    try{
      v.preload='auto';
      if(offline){
        v.src='cinema/'+current.cut+'.mp4';
      }else{
        current.url=URL.createObjectURL(new Blob([current.bytes],{type:'video/mp4'}));
        current.bytes=null;
        v.src=current.url;
      }
      if(v.requestVideoFrameCallback)current.callback=v.requestVideoFrameCallback(()=>{
        current.callback=null;
        current.decoded=true;
        if(current.playing)reveal();
      });
      if(current.loading){
        const complete=await current.loading;
        if(!complete||current!==job)return false;
      }
      try{await v.play()}catch(error){
        if(current!==job)return;
        if(v.muted||error.name!=='NotAllowedError')throw error;
        v.muted=true;
        if(allowAudio&&current.autoSound&&!document.hidden){
          prepareAudio(current);
          return 'audio';
        }
        current.needsGesture=true;updateSound();await v.play();
      }
    }catch{if(current===job)stop(problem)}
    return true;
  }
  function take(){
    if(!job||job.taken)return null;
    job.taken=true;return {id:job.id,mode:job.cut,sound:job.autoSound};
  }
  function receiver(id){
    if(!job||job.id!==id||!job.taken||job.url)return null;
    return {
      beginMedia({mime,size}){
        if(job?.id!==id||job.url||mime!=='video/mp4'||!Number.isSafeInteger(size)||size<64||size>48*1024*1024||job.bytes)return false;
        job.bytes=new Uint8Array(size);return true;
      },
      appendMedia(s,position=job?.offset){
        if(job?.id!==id||!job.bytes||position!==job.offset||typeof s!=='string'||s.length>700000)return false;
        const bytes=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        if(!bytes.length||job.offset+bytes.length>job.bytes.length)return false;
        job.bytes.set(bytes,job.offset);job.offset+=bytes.length;
        job.received=Math.floor(job.offset*100/job.bytes.length);
        if(!job.loading)progress(job.received);
        return true;
      },
      commitMedia(allowAudio=false){
        if(job?.id!==id||!job.bytes||job.bytes.length!==job.offset)return false;
        if(allowAudio===true&&job.autoSound)return run(job,true);
        void run(job,false);return true;
      }
    };
  }
  sound.onclick=toggle;
  skip.onclick=()=>stop();
  screen.oncancel=e=>{e.preventDefault();stop()};
  screen.onkeydown=e=>e.stopPropagation();
  watch(window,'keydown',e=>{
    if(!job||job.handedOff||e.isComposing)return;
    if(e.key==='Escape'||(e.code==='KeyM'&&!e.metaKey&&!e.ctrlKey&&!e.altKey)){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat){if(e.key==='Escape')stop();else toggle()}
    }
  },true);
  watch(document,'visibilitychange',()=>{if(document.hidden)stop('',false)});
  watch(window,'pagehide',()=>stop('',false));
  // The workspace can take over while an opening still owns its audio tail.
  return {play,stop,adopt,hasMedia:()=>!!job,active:()=>!!job&&!job.handedOff,choseSound:()=>!!job?.choseSound,
    bridge:{take,receiver,audio:(id,action)=>job&&job.id===id?job.output?.control(action):null,
      fail:id=>{if(id===job?.id)stop(problem)}}};
}
