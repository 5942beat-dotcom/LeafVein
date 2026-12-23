// A short-lived local movie. The browser gets bytes only for the requested
// cut. Skipping it invalidates pending chunks and immediately frees the player.
function leafMovie(ui,{watch,finished}){
  const {el,button,icon,icons,root}=ui;
  const screen=el('dialog',root,'cinema');
  screen.id='lv-cinema';
  screen.setAttribute('aria-label','晨露 · 开屏动画');
  const loading=el('div',screen,'waiting');
  icon(loading,'leaf');
  const status=el('span',loading,'','正在准备晨露');
  status.setAttribute('role','status');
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
    for(const effect of prev.effects||[])effect.cancel();
    const v=prev.video;
    v.onended=v.onerror=v.onplaying=v.onwaiting=v.ontimeupdate=null;
    v.pause();v.removeAttribute('src');v.load();v.remove();
    if(prev.url)URL.revokeObjectURL(prev.url);
    prev.bytes=null;
    screen.close();screen.removeAttribute('data-playing');
    if(resume)finished(prev.preview,error);
  }
  function play(mode,prefs,preview){
    if(job||screen.open)return;
    const video=document.createElement('video');
    video.disablePictureInPicture=true;video.playsInline=true;
    video.disableRemotePlayback=true;video.muted=!prefs.sound;video.volume=prefs.volume/100;
    video.setAttribute('aria-label',mode==='short'?'晨露 · 眨眼敬礼':'晨露 · 回眸与流形');
    screen.prepend(video);
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
    const current=job={id,mode,video,preview,taken:false,offset:0};
    updateSound();
    screen.showModal();skip.focus({preventScroll:true});
    current.timer=setTimeout(()=>{if(current===job)stop(problem)},8000);
    try{window.__leafVeinOpeningReady?.('')}catch{stop(problem)}
  }
  async function run(current){
    const v=current.video;
    // Let the compositor run the progress bar and the final crossfade. Keep
    // them tied to media time even if decoding stalls during a cold launch.
    const sync=()=>{
      if(current!==job||!current.effects)return;
      for(const effect of current.effects){
        if(Math.abs(effect.currentTime-v.currentTime*1000)>65)effect.currentTime=v.currentTime*1000;
      }
    };
    v.onwaiting=()=>current.effects?.forEach(effect=>effect.pause());
    v.ontimeupdate=sync;
    v.onended=()=>{if(current===job)stop()};
    v.onerror=()=>{if(current===job)stop(problem)};
    v.onplaying=()=>{
      if(current!==job)return;
      if(current.playing){current.effects?.forEach(effect=>effect.play());sync();return}
      current.playing=true;
      screen.setAttribute('data-playing','');
      clearTimeout(current.timer);
      current.timer=setTimeout(()=>{if(current===job)stop(problem)},current.mode==='full'?18500:10500);
      if(Number.isFinite(v.duration)&&v.duration>0&&screen.animate){
        const timing={duration:v.duration*1000,fill:'both'};
        const offset=Math.max(0,1-(current.mode==='short'?0.58:0.98)/v.duration);
        current.effects=[
          fill.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],timing),
          screen.animate([{opacity:1,offset,easing:'ease-in-out'},{opacity:0}],timing)
        ];
        sync();
      }
    };
    try{
      current.url=URL.createObjectURL(new Blob([current.bytes],{type:'video/mp4'}));
      current.bytes=null;
      v.src=current.url;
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
        if(mime!=='video/mp4'||!Number.isSafeInteger(size)||size<64||size>48*1024*1024||job.bytes)return false;
        job.bytes=new Uint8Array(size);return true;
      },
      appendMedia(s){
        if(!job.bytes||typeof s!=='string'||s.length>700000)return false;
        const bytes=typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));
        if(!bytes.length||job.offset+bytes.length>job.bytes.length)return false;
        job.bytes.set(bytes,job.offset);job.offset+=bytes.length;return true;
      },
      commitMedia(){
        if(!job.bytes||job.bytes.length!==job.offset)return false;
        void run(job);return true;
      }
    };
  }
  sound.onclick=toggle;
  skip.onclick=()=>stop();
  screen.oncancel=e=>{e.preventDefault();stop()};
  screen.onkeydown=e=>e.stopPropagation();
  watch(window,'keydown',e=>{
    if(!job||e.isComposing)return;
    if(e.key==='Escape'||(e.code==='KeyM'&&!e.metaKey&&!e.ctrlKey&&!e.altKey)){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat){if(e.key==='Escape')stop();else toggle()}
    }
  },true);
  watch(document,'visibilitychange',()=>{if(document.hidden)stop('',false)});
  watch(window,'pagehide',()=>stop('',false));
  return {play,stop,active:()=>!!job,bridge:{take,receiver,fail:id=>{if(id===job?.id)stop(problem)}}};
}
