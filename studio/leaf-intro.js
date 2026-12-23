// The reveal follows the two centre-out paths of assets/marks.js (RhineLabUI MIT).
// Everything revealed is the existing print. No layer occupies the text or hit region.
function rhineTrace(duration){
  // Fractions of the same timeline as the portrait. The wordmark follows the last stroke.
  const ease='calcMode="spline" keyTimes="0;1" keySplines=".38 .08 .36 1" fill="freeze"';
  const show=(attribute,from,to,begin,length)=>
    '<animate attributeName="'+attribute+'" values="'+from+';'+to+'" begin="'+Math.round(begin*duration)+'ms" dur="'+Math.round(length*duration)+'ms" '+ease+'/>';
  const stroke=(d,delay)=>'<path d="'+d+'" pathLength="100" stroke="white" fill="none" stroke-width="28" stroke-dasharray="100 100" stroke-dashoffset="100">'+show('stroke-dashoffset',100,0,delay,.39)+'</path>';
  const box=(x,y,w,h,b,d=.093)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" opacity="0">'+show('opacity',0,1,b,d)+'</rect>';
  const wipe=(x,y,w,h,b,d)=>'<rect x="'+x+'" y="'+y+'" width="0" height="'+h+'">'+show('width',0,w,b,d)+'</rect>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="384" height="864" viewBox="0 0 384 864" preserveAspectRatio="none" fill="white">'+
    '<g transform="translate(51 45) scale(.229032258)">'+
    rhineLoops().map(d=>stroke(d,.02)).join('')+
    box(29,30,81,79,.238)+box(207,51,71,38,.289)+'</g>'+
    box(135,42,6,39,.35,.12)+wipe(149,40,135,25,.412,.28)+wipe(150,67,144,15,.47,.265)+
    box(47,99,15,15,.565)+wipe(63,98,99,19,.60,.20)+wipe(163,102,65,12,.69,.154)+
    [236,246,256].map((x,i)=>box(x-4.9,101,9.8,13,.78+.065*i,.088)).join('')+
    box(0,120,384,744,.58,.40)+box(0,0,384,120,.96,.04)+'</svg>';
}

// This controller is per document. Shell rerenders and conversation switches
// must never repeat the entrance. A new offline preview may explicitly replay it.
function rhineEntry(artURL, replay=false, reveal) {
  const duration=2800;
  const seen=Symbol.for('rl09.entered');
  if(!artURL || (document[seen]===duration && !replay)){reveal?.();return null}
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  let main=null,mask=null,timer=0,frame=0,done=false,held=false,requested=false,ready=false;
  const finish=()=>{
    if(done)return;
    done=true;
    clearTimeout(timer);cancelAnimationFrame(frame);
    document.removeEventListener('visibilitychange',onVisibility);
    media.removeEventListener('change',finish);
    if(main){
      main.removeAttribute('data-rl09-entry');
      main.removeAttribute('data-rl09-reveal');
      main.style.removeProperty('--rl09-trace');
      main.style.removeProperty('--rl09-length');
    }
    if(mask)URL.revokeObjectURL(mask);
    mask=null;main=null;
    reveal?.();
  };
  function visible(){
    if(!main?.isConnected||!main.clientWidth||!main.clientHeight)return false;
    if(!main.checkVisibility({visibilityProperty:true,opacityProperty:true,contentVisibilityAuto:true}))return false;
    const rect=main.getBoundingClientRect();
    return rect.bottom>0&&rect.right>0&&rect.top<innerHeight&&rect.left<innerWidth;
  }
  // An SVG mask's own clock begins on creation. Give the visible paper a
  // paint first, even if decoding or the last frame finished while hidden.
  function draw(){
    if(done)return;
    if(!visible()){frame=requestAnimationFrame(draw);return}
    mask=URL.createObjectURL(new Blob([rhineTrace(duration)],{type:'image/svg+xml'}));
    main.style.setProperty('--rl09-length',duration+'ms');
    main.style.setProperty('--rl09-trace','url("'+mask+'")');
    main.setAttribute('data-rl09-entry',held?'mark':'play');
    clearTimeout(timer);
    timer=setTimeout(finish,duration+120);
  }
  function paperFrame(){
    if(done)return;
    if(!visible()){frame=requestAnimationFrame(paperFrame);return}
    if(!held&&!main.hasAttribute('data-rl09-reveal'))main.setAttribute('data-rl09-reveal','');
    // A hidden portrait is a valid layout (narrow pane or user choice).
    // Otherwise let its first visible frame precede the left stroke.
    const portrait=getComputedStyle(main,'::after');
    if(parseFloat(portrait.width)>0&&Number(portrait.getPropertyValue('--lv-end')||1)>0&&
       Number(portrait.opacity)===0){
      frame=requestAnimationFrame(paperFrame);return;
    }
    Promise.resolve(reveal?.()).then(()=>{
      if(done)return;
      ready=true;
      clearTimeout(timer);
      if(requested)queueDraw();
    });
  }
  function queueDraw(){
    timer=setTimeout(finish,12000);
    frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(draw)});
  }
  function prepare(hold){
    const el=document.getElementById('leafvein-print');
    if(!el||media.matches||document.hidden){finish();return}
    main=el;held=hold;
    main.setAttribute('data-rl09-entry',held?'hold':'wait');
    timer=setTimeout(finish,12000);
    // The bundled night print can override the day's blob in CSS.
    const art=getComputedStyle(main,'::after').backgroundImage;
    const image=new Image();
    image.src=art.startsWith('url("data:image/png;base64,')&&art.endsWith('")')?art.slice(5,-2):artURL;
    image.decode().then(()=>{
      if(!done)frame=requestAnimationFrame(paperFrame);
    }).catch(finish);
  }
  function hold(){
    if(!done&&!main)prepare(true);
  }
  function start(){
    if(done||requested||document.hidden)return;
    document[seen]=duration;
    requested=true;
    if(!main)prepare(false);
    else if(ready)queueDraw();
  }
  function onVisibility(){
    if(document.hidden)finish();
    else if(!main)start();
  }
  document.addEventListener('visibilitychange',onVisibility);
  media.addEventListener('change',finish);
  return {hold,start,finish};
}
