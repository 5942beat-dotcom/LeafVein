// A short-lived local movie. The browser gets bytes only for the requested
// cut. Skipping it invalidates pending chunks and immediately frees the player.
function leafMovie(ui,{watch,finished}){
  const {el,button,icon,icons,root}=ui;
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
  svg.append(arc);dial.append(svg);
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
    const value=Math.floor(n*100);
    if(percent.textContent===value+'%')return;
    arc.style.strokeDashoffset=String(100-value);
    percent.textContent=value+'%';
  }
  const paper=el('div',screen,'film-paper');
  const glint=el('div',screen,'wave-light');
  el('div',screen,'film-crest').setAttribute('aria-hidden','true');
  const tools=el('div',screen,'projection-tools');
  const sound=button(tools,'toggle-sound','切换本次声音 · M','silent');
  const skip=button(tools,'skip','跳过');
  el('kbd',skip,'','Esc');
  const track=el('div',screen,'movie-track');
  const fill=el('div',track);
  const problem='这次未能播放《晨露》。请检查 cinema 文件夹，或改用双环。';
  let job=null;
  const updateSound=()=>{
    const v=job?.video;
    if(!v)return;
    sound.querySelector('path').setAttribute('d',icons[v.muted?'silent':'speaker']);
    sound.title=(v.muted?'打开':'关闭')+'本次声音 · M';
    sound.setAttribute('aria-label',sound.title);
    sound.setAttribute('aria-pressed',String(!v.muted));
  };
  function toggle(){
    if(!job)return;
    job.video.muted=!job.video.muted;
    updateSound();
  }
  function stop(error='',resume=true){
    if(!job)return;
    const prev=job;job=null;
    clearTimeout(prev.timer);
    clearTimeout(prev.paintTimer);
    prev.observer?.disconnect();
    for(const effect of prev.effects||[])effect.cancel();
    const v=prev.video;
    if(prev.callback!=null)v.cancelVideoFrameCallback(prev.callback);
    v.onended=v.onerror=v.onplaying=v.onwaiting=v.ontimeupdate=null;
    v.pause();v.removeAttribute('src');v.load();v.remove();
    if(prev.url)URL.revokeObjectURL(prev.url);
    prev.bytes=null;
    screen.close();screen.removeAttribute('data-playing');delete screen.dataset.cut;delete paper.dataset.wing;
    if(resume)finished(prev.preview,error);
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
    const current=job={id,mode,video,preview,frame:prefs.frame,live:prefs.live,taken:false,offset:0};
    updateSound();
    screen.showModal();skip.focus({preventScroll:true});
    current.timer=setTimeout(()=>{if(current===job)stop(problem)},8000);
    try{window.__leafVeinOpeningReady?.('')}catch{stop(problem)}
  }
  // A soft expanding hole reveals the real surface under the film. Set
  // up the layers on first paint, before the first visible ripple.
  function aperture(frame,effects){
    const ring='linear-gradient(black,black),radial-gradient(circle closest-side,black '+frame.core*100+'%,transparent 100%)';
    const diameters=[.1,frame.diameter];
    const timing={
      delay:frame.start*1000,duration:(frame.end-frame.start)*1000,
      easing:'cubic-bezier(.333333,0,.666667,1)',fill:'both'
    };
    const wave=paper.animate(diameters.map(d=>({maskImage:ring,maskSize:'100% 100%,'+d+'px '+d+'px',
      maskPosition:'0 0,'+(frame.x-d/2)+'px '+(frame.y-d/2)+'px'})),timing);
    effects.push(wave);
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
    screen.style.setProperty('--well',seal.offsetWidth*99/220);
    screen.style.setProperty('--shore',Math.ceil(Math.hypot(Math.max(x,w-x),Math.max(y,h-y)))+2);
    const f=leafFrame(w,h,current.frame,current.mode,v.videoWidth,v.videoHeight);
    Object.assign(v.style,{width:f.width+'px',height:f.height+'px',left:f.left+'px',top:f.top+'px'});
    paper.dataset.wing=f.wing;
    const time=v.currentTime*1000;
    const duration=v.duration*1000;
    for(const effect of current.effects||[])effect.cancel();
    if(!Number.isFinite(duration)||!duration||!screen.animate)return;
    const live=current.live&&CSS.supports('mask-composite','exclude')&&v.duration>=f.end;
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
  async function run(current){
    const v=current.video;
    const reveal=()=>{
      if(current!==job||current.shown)return;
      current.shown=true;
      clearTimeout(current.paintTimer);
      screen.setAttribute('data-playing','');
    };
    // All animations use the same absolute clock, including delayed ones.
    const sync=()=>{
      if(current!==job||current.handedOff||!current.effects)return;
      for(const effect of current.effects){
        if(Math.abs(effect.currentTime-v.currentTime*1000)>65)effect.currentTime=v.currentTime*1000;
      }
    };
    v.onwaiting=()=>current.effects?.forEach(effect=>{if(effect.playState!=='finished')effect.pause()});
    v.ontimeupdate=sync;
    v.onended=()=>{if(current===job)stop()};
    v.onerror=()=>{if(current===job)stop(problem)};
    v.onplaying=()=>{
      if(current!==job)return;
      if(current.playing){current.effects?.forEach(effect=>{if(effect.playState==='paused')effect.play()});sync();return}
      current.playing=true;
      clearTimeout(current.timer);
      current.timer=setTimeout(()=>{if(current===job)stop(problem)},current.mode==='full'?18500:10500);
      current.observer=new ResizeObserver(()=>compose(current));
      compose(current);
      current.observer.observe(screen);
      // Some renderers throttle callbacks for a covered video. The playing
      // event still guarantees current data, so never strand the loading UI.
      if(current.decoded||!v.requestVideoFrameCallback)reveal();
      else current.paintTimer=setTimeout(reveal,100);
    };
    try{
      current.url=URL.createObjectURL(new Blob([current.bytes],{type:'video/mp4'}));
      current.bytes=null;
      v.src=current.url;
      if(v.requestVideoFrameCallback)current.callback=v.requestVideoFrameCallback(()=>{
        current.callback=null;
        current.decoded=true;
        if(current.playing)reveal();
      });
      try{await v.play()}catch(error){
        if(current!==job)return;
        if(v.muted||error.name!=='NotAllowedError')throw error;
        // Respect the app's autoplay policy. A user gesture can restore audio.
        v.muted=true;updateSound();await v.play();
      }
    }catch{if(current===job)stop(problem)}
  }
  function take(){
    if(!job||job.taken)return null;
    job.taken=true;return {id:job.id,mode:job.mode};
  }
  function receiver(id){
    if(!job||job.id!==id||!job.taken||job.url)return null;
    return {
      beginMedia({mime,size}){
        if(job?.id!==id||job.url||mime!=='video/mp4'||!Number.isSafeInteger(size)||size<64||size>48*1024*1024||job.bytes)return false;
        job.bytes=new Uint8Array(size);return true;
      },
      appendMedia(s){
        if(job?.id!==id||!job.bytes||typeof s!=='string'||s.length>700000)return false;
        const bytes=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        if(!bytes.length||job.offset+bytes.length>job.bytes.length)return false;
        job.bytes.set(bytes,job.offset);job.offset+=bytes.length;
        progress(job.offset/job.bytes.length);
        return true;
      },
      commitMedia(){
        if(job?.id!==id||!job.bytes||job.bytes.length!==job.offset)return false;
        void run(job);return true;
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
  return {play,stop,active:()=>!!job&&!job.handedOff,bridge:{take,receiver,fail:id=>{if(id===job?.id)stop(problem)}}};
}
