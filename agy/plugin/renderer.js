(() => {
  'use strict';
  const key = Symbol.for('rhine.dew.v1');
  const workspacePath = /^\/(?:c\/[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\/?)?$/;
  if (globalThis[key]) return globalThis[key];

  // LBEILC / RhineLabUI, src/brand.ts. Copyright (c) 2026 LBEILC.
  // MIT, distributed with LICENSE-RhineLabUI.txt.
  const loops = 'M156 75C127 48 103 15 70 15C37 15 15 39 15 70S38 128 70 128C103 128 127 96 176 52M155 75C182 99 208 128 240 128C273 128 295 105 295 73S273 15 240 15C221 15 207 23 192 38';
  const trace = 'M295 73C295 41 273 15 240 15C221 15 207 23 192 38C186 43 181 47 176 52C127 96 103 128 70 128C38 128 15 101 15 70C15 39 37 15 70 15C103 15 127 48 156 75C182 99 208 128 240 128C273 128 295 105 295 73Z';
  const signs = 'M44 70h50M69 45v50M219 70h44';
  const arch = 'M-15 11C-7.6 3.6 -8.7 -14.3 0 -14.3C8.7 -14.3 7.6 3.6 15 11C17.4 13.8 14.1 16 10.2 12C6.3 8 4.5 1 0 1C-4.5 1 -6.3 8 -10.2 12C-14.1 16 -17.4 13.8 -15 11Z';
  const cuts = {
    short: { seconds: 6, x: 190, y: 234, wave: 4.19, span: 1.31, lead: 95, reveal: 510, softness: 39 },
    full: { seconds: 14, x: 542.24, y: 227.30, wave: 12.34, span: 1.25, lead: 165, reveal: 730, softness: 86 }
  };
  const clamp = t => Math.max(0, Math.min(1, t));
  const smooth = t => t * t * (3 - 2 * t);
  const css =  `
    :host{all:initial!important;position:fixed!important;inset:0!important;display:block!important;isolation:isolate!important;
      z-index:2147483647!important;pointer-events:none!important;contain:strict!important;color-scheme:light!important}
    *,*::before,*::after{box-sizing:border-box}
    [hidden]{display:none!important}
    .scene{position:absolute;inset:0;overflow:hidden;user-select:none;color:#171a15;line-height:1;
      font-family:"Segoe UI","Microsoft YaHei UI",sans-serif;-webkit-app-region:no-drag}
    .surface,.paper,.veil,.flare,video{position:absolute;inset:0;width:100%;height:100%}
    .surface{background:linear-gradient(150deg,#f8f7f2,#ebe9e1)}
    .surface:before{content:"";position:absolute;inset:0;
      background:repeating-linear-gradient(150deg,#8c826009 0,transparent 12px,#fff5 13px,transparent 17px)}
    video{display:block;object-fit:contain;object-position:center;background:transparent}
    .reading{position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;width:226px;
      color:#494d43;font:13px/1.35 "Segoe UI","Microsoft YaHei UI",sans-serif;letter-spacing:.1px}
    .reading b{font:600 14px/1.4 Consolas,monospace;float:right}
    .reading i{display:block;margin:5px 0 17px;height:3px;background:linear-gradient(90deg,#8b983e var(--left),#dcded8 var(--left))}
    .paper{background:linear-gradient(148deg,#fbfaf7,#eeece4)}
    .dial{position:absolute;width:max(0px,min(clamp(164px,29vmin,232px),100vh - 96px,100vw - 28px));aspect-ratio:1;top:50%;left:50%;
      transform:translate(-50%,-50%);container-type:inline-size}
    .ring{display:block;width:100%;height:100%;overflow:visible}
    .word{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column}
    .word svg{position:absolute;top:32.27%;display:block;width:39.09%;height:auto}
    .word b{position:absolute;top:55.9%;margin-left:1.27cqw;letter-spacing:1.27cqw;font-size:5.45cqw;font-weight:650}
    .word small{position:absolute;top:64.8%;font-size:3.91cqw;letter-spacing:.27cqw;color:#686a5e}
    .readout{position:absolute;top:107%;width:100%;display:flex;align-items:baseline;justify-content:center;white-space:nowrap;
      gap:10px;letter-spacing:.05em;font-size:clamp(11px,5.8cqw,16px);color:#525349}
    /* Reserve the tracking as well as all four characters in "100%". */
    .percent{font-family:Consolas,monospace;color:#272a20;font-weight:500;min-width:calc(4ch + .25em);text-align:right}
    .brand{position:absolute;bottom:9%;width:100%;display:flex;align-items:center;justify-content:center;
      color:#64675a;font-size:clamp(11px,2.15vh,16px);font-weight:600;letter-spacing:.015em;gap:.55em}
    .brand svg{width:1.1em;height:1.1em}
    .flare{pointer-events:none}
    .paper:not([hidden]) ~ .flare{will-change:opacity}
    .veil{pointer-events:auto;touch-action:none}
    .seal{position:absolute;left:clamp(10px,1.8vw,24px);top:clamp(10px,3vh,34px);
      padding:10px 15px;background:#faf9f3f5;border:1px solid #bdbdb381;border-radius:7px;
      box-shadow:0 2px 12px #2822120d;opacity:0}
    /* Prepare the translucent end mark behind the opaque movie surface
       while the dial is up. This avoids its first paint during the exit. */
    .paper:not([hidden]) ~ .seal{z-index:-1;opacity:.5}
    .seal svg{display:block;width:clamp(40px,5vw,68px)}
    .actions{position:absolute;right:clamp(12px,2.4vw,42px);bottom:clamp(10px,3.5vh,38px);display:flex;
      background:#faf9f4f5;border:1px solid #16171126;box-shadow:0 3px 18px #39322212;
      padding:3px;border-radius:8px;opacity:0;transition:opacity .16s}
    .actions.show,.actions:focus-within{opacity:1;pointer-events:auto}
    .actions button{border:0;font:500 13px/1.1 "Segoe UI","Microsoft YaHei UI",sans-serif;
      color:#20231c;padding:9px 11px;display:flex;align-items:center;gap:10px;cursor:pointer;
      border-radius:5px;background:transparent;user-select:none}
    .actions button:hover,.actions button:focus-visible{background:#e3e2d8}
    .actions button:focus-visible{outline:1px solid #746d50}
    kbd{color:#6d7063;font:12px Consolas,monospace}
    @media (max-height:345px){.brand{display:none}.readout{top:102%}.actions{bottom:4px;right:4px}}
    @media (prefers-reduced-motion:reduce){.actions{transition:none}}
  `;

  function element(parent, tag, name, value) {
    const e = document.createElement(tag);
    if (name) e.className = name;
    if (value) e.textContent = value;
    parent.append(e);
    return e;
  }
  function svg(parent, tag, attrs) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.append(e);
    return e;
  }
  function mark(parent, animate = false) {
    const logo = svg(parent,'svg',{ viewBox:'0 0 310 145', fill:'none', stroke:'currentColor', 'aria-hidden':true });
    const stroke = svg(logo,'path',{d:animate ? trace : loops,'stroke-width':26,pathLength:100});
    const symbols = svg(logo,'path',{d:signs,'stroke-width':15});
    return {stroke, symbols};
  }
  function paint(s) {
    const host = document.createElement('rhine-dew-splash');
    s.host = host;
    host.setAttribute('data-ag-plugin-ui','rhine-dew');
    if (s.automatic) host.setAttribute('data-opening', 'dial');
    const shadow = host.attachShadow({mode:'open'});
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    const scene = element(shadow, 'div', 'scene');
    const surface = element(scene,'div','surface');
    const video = element(surface,'video');
    video.playsInline = true;
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    video.disableRemotePlayback = true;
    video.muted = s.muted;
    video.volume = s.volume / 100;
    video.setAttribute('aria-label','晨露 · 缪尔赛思');
    const paper = element(scene,'div','paper');
    const dial = element(paper,'div','dial');
    const ring = svg(dial,'svg',{class:'ring',viewBox:'0 0 220 220', fill:'none','aria-hidden':true});
    const circle = {cx:110,cy:110,r:96};
    svg(ring,'circle',{...circle,stroke:'#bdbdaf','stroke-width':.85});
    svg(ring,'circle',{...circle,r:94,stroke:'#fff','stroke-width':2});
    for (let i=0; i<60; i++) {
      svg(ring,'line',{x1:110,x2:110,y1:6,y2:i%5 ? 4 : 0,stroke:i%5 ? '#bdbdae' : '#646859',
        'stroke-width':i%5 ? .7 : 1,transform:'rotate('+i*6+' 110 110)'});
    }
    const arc = svg(ring,'circle',{...circle,stroke:'#d58539','stroke-width':1.9,transform:'rotate(-90 110 110)',
      pathLength:100,'stroke-dasharray':100,'stroke-dashoffset':100});
    const point = svg(ring,'circle',{cx:110,cy:14,r:3.6,fill:'#c9a353'});
    const word = element(dial,'div','word');
    mark(word);
    element(word,'b','','RHINE LAB');
    element(word,'small','','ECOLOGICAL SECTION');
    const readout = element(dial,'div','readout');
    readout.setAttribute('role','status');
    const caption = element(readout,'span','','正在载入《晨露》');
    const percent = element(readout,'span','percent','0%');
    const brand = element(paper,'div','brand');
    const glyph = svg(brand,'svg',{viewBox:'-16 -16 32 32','aria-hidden':true});
    svg(glyph,'path',{d:arch, fill:'currentColor'});
    element(brand,'span','','Antigravity');
    const flare = element(scene,'div','flare');
    const veil = element(scene,'div','veil');
    const actions = element(scene,'div','actions');
    const sound = element(actions,'button');
    const label = element(sound,'span');
    element(sound,'kbd','','M');
    const skip = element(actions,'button');
    element(skip,'span','','跳过');
    element(skip,'kbd','','Esc');
    const seal = element(scene,'div','seal');
    const {stroke,symbols} = mark(seal,true);
    Object.assign(s, {scene,surface,video,paper,arc,point,caption,percent,flare,veil,actions,
      sound,label,skip,seal,stroke,symbols});
    scene.tabIndex = -1;
    scene.setAttribute('role','dialog');
    scene.setAttribute('aria-label','晨露开屏');
    s.returnTo = document.activeElement;
    (document.body || document.documentElement).append(host);
  }


  let current = null;
  let last = {phase:'idle',reason:'',time:0,decoded:false,muted:false,audible:false,
    active:false,width:0,height:0,frames:0};

  function status() {
    const s = current;
    if (!s) return {...last};
    const v = s.video;
    const q = v?.getVideoPlaybackQuality?.();
    return {
      phase:s.phase, reason:s.reason, time:v?.currentTime || 0, decoded:s.decoded, muted:s.muted,
      audible:!!(v && !v.paused && !v.ended && !v.seeking && v.readyState >= 3 && !v.muted && v.volume > 0),
      active:true, width:v?.videoWidth || 0, height:v?.videoHeight || 0,
      frames:Math.max(s.frames, q ? q.totalVideoFrames - q.droppedVideoFrames : 0)
    };
  }
  function finish(s, reason, phase = 'done') {
    if (!s || s !== current) return false;
    last = {...status(), phase, reason, active:false, audible:false};
    const print=globalThis[Symbol.for('rhine.dew.print.v1')];
    if (reason==='ended'&&!s.revealed) print?.reveal();
    else if (reason!=='ended') print?.settle();
    current = null;
    if (s.native && typeof globalThis.__rhineDewEvent1 === 'function') {
      try { globalThis.__rhineDewEvent1('{"action":"opening-ended"}'); } catch {}
    }
    s.abort.abort();
    clearTimeout(s.deadline);
    clearTimeout(s.promptTimer);
    clearTimeout(s.readyTimer);
    clearTimeout(s.controlsTimer);
    cancelAnimationFrame(s.raf);
    if (s.frameId != null) s.video.cancelVideoFrameCallback(s.frameId);
    releaseKeyboard(s, reason !== 'pagehide' && reason !== 'host-prompt');
    s.host?.remove();
    if (s.video) {
      s.video.pause();
      s.video.removeAttribute('src');
      s.video.load();
    }
    if (s.url) URL.revokeObjectURL(s.url);
    s.buffer = null;
    return true;
  }
  function fail(s, reason) {
    finish(s, reason, 'error');
    return false;
  }
  function stop(reason = 'stopped') {
    return finish(current, String(reason));
  }

  // Keep the movie and its contact point in one coordinate system.
  // LeafVein studio/framing.js, MIT. See LICENSE-LeafVein.txt.
  // Geometry is in CSS pixels throughout. The movie, the opening in the paper
  // and the edge fades always share the same source-to-window transform.
  function leafFrame(w,h,mode,cut,sw=1920,sh=1080){
    const fit=Math.min(w/sw,h/sh),fill=Math.max(w/sw,h/sh);
    // 16:9 master, critical ink at 3.6% on the left and the small satellite
    // bead within 1% of the right edge. Keep both on narrow displays. A little
    // more paper can be trimmed vertically, below the raised hand.
    const safe=Math.min(w/(.984*sw),h/(.923*sh));
    const scale=mode==='contain'?fit:mode==='cover'?fill:Math.min(fill,safe);
    const width=sw*scale,height=sh*scale;
    const dx=w-width,dy=h-height;
    const left=dx<0?dx*(mode==='cover' ? .59 : .86):dx/2;
    const top=dy<0?dy*(mode==='cover' ? .32 : .35):dy*.46;
    const full=cut==='full';
    // The long cut opens from the bead when it reaches the AGY glyph on the
    // enlarged workspace. The short cut follows its existing ripple.
    const x=left+width*(full?542.24:190)/960;
    const y=top+height*(full?227.30:234)/540;
    const corner=Math.hypot(Math.max(x,w-x),Math.max(y,h-y));
    // Do not outrun the photographed wave on the short cut. A tall split
    // view may need more travel to clear its paper margins, never less.
    const core=full ? .89 : .967;
    const radius=full?Math.max(corner*1.01,width*750/960):Math.max(corner*1.003,width*Math.hypot(770,306)*1.04/960*.988);
    return {left,top,width,height,x,y,diameter:2*radius/core,core,
      wing:dx>.5?'x':dy>.5?'y':'',start:full?12.34:4.19,end:full?13.59:5.5};
  }
  function frameMovie(s) {
    const w=s.scene.clientWidth,h=s.scene.clientHeight;
    if(!w||!h)return;
    const f=s.framing=leafFrame(w,h,s.frame,s.mode);
    Object.assign(s.video.style,{inset:'auto',left:f.left+'px',top:f.top+'px',width:f.width+'px',height:f.height+'px'});
  }
  // The live reading is a local overlay. It never enters the two encoded movies.
  // Project the card using the same glass plane and clock as film/src/timeline.py.
  function tintReading(s,time){
    const full=s.mode==='full';
    const start=full?9.58:4.19;
    const panel=globalThis[Symbol.for('rhine.dew.panel.v1')];
    const view=time>=start&&panel?.currentReading?.();
    if(!view||!s.framing||s.live&&time>=s.cut.wave+s.cut.span){
      if(s.reading)s.reading.hidden=true;
      return;
    }
    const tag=view.join('/');
    if(!s.reading){
      s.reading=element(s.surface,'div','reading');
      s.reading.setAttribute('aria-hidden','true');
    }
    const box=s.reading;
    if(tag!==s.readingTag){
      box.replaceChildren();
      for(let i=0;i<2;i++){
        const row=element(box,'div','',i?'Gemini · 每周剩余':'Gemini · 5 小时剩余');
        const left=view[i];
        element(row,'b','',left==null?'—':left>0&&left<1?'<1%':left+'%');
        element(row,'i').style.setProperty('--left',(view[i]||0)+'%');
      }
      s.readingTag=tag;
    }
    const {left,top,width}=s.framing,k=width/960;
    const ease=(a,b,x)=>smooth(clamp((x-a)/(b-a)));
    let opacity;
    if(full){
      const u=Math.floor(time*30+.001)/30,dt=u-7.8,q=ease(11.05,12.68,u);
      const form=ease(1.35,2.21,dt),lift=ease(2.16,3.51,dt);
      const x=(190+56*form+lift*24)*(1-q)+480*q,y=(234+33*form+6*lift)*(1-q)+270*q;
      const slope=(1-q)*(.75+.25*form),rim=1-ease(.54,.994,q);
      const scale=k*((20+399*form)*(1+.051*lift)*(1-q)+960*q)/440;
      const sx=(960-26*rim)/1920*440/960,sy=(540-26*rim)/1080*440/960;
      box.style.transform='translate('+(left+x*k)+'px,'+(top+y*k)+'px) rotate('+(-.035*slope)+'rad) scale('+scale+') matrix3d(1,0,0,'+(-.00032*slope)+',0,1,0,'+(.000028*slope)+',0,0,1,0,0,0,0,1) scale('+sx+','+sy+') translate(-634px,-278px)';
      opacity=ease(9.75,10.16,u)*(.78+.22*ease(.11,.56,q));
    }else{
      box.style.transform='translate('+(left+163*k)+'px,'+(top+131*k)+'px) scale('+(k*.5)+')';
      opacity=ease(4.60,4.76,time);
    }
    box.hidden=opacity<=0;
    box.style.opacity=String(opacity);
  }
  function ripple(s, layer, x, y, reach, feather, progress) {
    const edge = reach * progress;
    const inner = edge - Math.min(edge, feather);
    // A fixed radius keeps all stops (including edge + 5px) inside the
    // gradient even as the wave passes the farthest corner of the viewport.
    const circle = 'radial-gradient(circle '+(reach+6)+'px at '+x+'px '+y+'px, transparent ';
    layer.style.maskImage = circle + inner + 'px, #000 ' + edge + 'px)';
    // Fade the original two stops together. Changing the entire layer's
    // opacity mid-wave can trigger a new compositing path on the first play.
    const alpha = clamp(progress*12)*clamp((1-progress)*5);
    s.flare.style.background = circle + Math.max(0, edge-10) + 'px, rgba(249,255,255,'+(99/255*alpha)+') ' +
      Math.max(0, edge-1.5) + 'px, rgba(193,213,199,'+(59/255*alpha)+') ' + edge + 'px, transparent '+(edge+5)+'px)';
    s.flare.style.opacity = '1';
  }
  const present=selector=>Array.from(document.querySelectorAll(selector)).some(el=>el.clientWidth&&el.clientHeight&&getComputedStyle(el).visibility!=='hidden');
  const hostPrompt=()=>present('dialog[open],[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"],input[type="password"],[data-testid*="sign-in"],[data-testid*="login"]');
  // A prompt may arrive while the file is still being transferred or before
  // the compositor presents its first frame. Do not tie this guard to rAF.
  function checkHost(s){
    if(current!==s)return false;
    if(!s.host.isConnected)finish(s,'detached');
    else if(hostPrompt())finish(s,'host-prompt');
    return current===s;
  }
  function watchPrompt(s){
    if(s.phase==='waiting'||!checkHost(s))return;
    s.promptTimer=setTimeout(()=>watchPrompt(s),225);
  }
  const hostReady=()=>present('[data-main-content-body],.surface-composer,[data-testid="home-greeting"],[role="alert"]')||hostPrompt();
  // Never cover a visible sign-in prompt or wait on a normal manual preview.
  function completeVideo(s){
    if(current!==s)return;
    if(!s.automatic||s.revealed||hostReady()||document.hidden){finish(s,'ended');return;}
    cancelAnimationFrame(s.raf);
    s.phase='waiting';
    s.video.hidden=s.sound.hidden=s.percent.hidden=true;
    s.paper.hidden=s.veil.hidden=s.actions.hidden=false;
    s.paper.style.maskImage=s.surface.style.maskImage='none';
    s.surface.style.opacity='1';
    s.flare.style.opacity='0';
    s.caption.textContent='正在打开工作区';
    s.arc.setAttribute('stroke-dasharray','27 73');
    s.arc.style.transformOrigin='110px 110px';
    if(!s.reduce)s.arc.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:1550,iterations:Infinity});
    const until=performance.now()+4500;
    const checkReady=()=>{
      if(current!==s)return;
      if(document.hidden||hostReady()||performance.now()>=until){finish(s,'ended');return;}
      s.readyTimer=setTimeout(checkReady,95);
    };
    checkReady();
  }
  function draw(s, now) {
    if (s !== current) return;
    if (!s.host.isConnected) return finish(s, 'detached');
    const cut = s.cut;
    const time = s.video.currentTime;
    if(s.reading||time>=(s.mode==='full'?9.58:4.19))tintReading(s,time);
    if (!s.paper.hidden) {
      const t = clamp((now-s.start-cut.lead)/cut.reveal);
      if (t >= 1 || s.reduce || time >= cut.wave) {
        s.paper.hidden = true;
        s.flare.style.opacity = '0';
      } else if (t > 0) {
        const w = s.scene.clientWidth, h = s.scene.clientHeight;
        const band = Math.min(w,h)*.095;
        ripple(s, s.paper, w/2, h/2, Math.hypot(w,h)/2+band, band, t*(1.5-.5*t*t));
      }
    }
    if (s.live && time >= cut.wave && !s.revealed && s.automatic && !hostReady())s.live=false;
    if (s.live && time >= cut.wave) {
      if (!s.revealed) {
        s.revealed=true;
        if (globalThis[Symbol.for('rhine.dew.print.v1')]?.reveal(true)) s.seal.hidden=true;
      }
      const t = clamp((time-cut.wave)/cut.span);
      if (s.reduce) {
        s.surface.style.opacity = String(1-smooth(t));
      } else if (t < 1) {
        const w = s.scene.clientWidth, h = s.scene.clientHeight;
        const {width,x,y,core,diameter}=s.framing;
        const k = width/960;
        const d = diameter*core*.5;
        ripple(s, s.surface, x, y, d + cut.softness*k, cut.softness*k, smooth(t));
        s.surface.style.opacity = String(1-smooth(clamp((t-.68)/.32)));
      } else {
        s.surface.style.opacity = '0';
        s.flare.style.opacity = '0';
      }
      if (t >= .9) {
        releaseKeyboard(s);
        s.actions.hidden = s.veil.hidden = true;
        const start = cut.wave + .9*cut.span;
        const z = clamp((time-start)/(cut.seconds-start));
        s.seal.style.opacity = String(clamp(z*10)*clamp((1-z)*4));
        s.stroke.setAttribute('stroke-dasharray', (s.reduce ? 97 : 97*smooth(clamp(z/.6)))+' 100');
        s.symbols.style.opacity = String(s.reduce ? 1 : clamp((z-.2)*4));
      }
    }
    s.raf = requestAnimationFrame(next => draw(s,next));
  }

  function showControls(s) {
    clearTimeout(s.controlsTimer);
    s.actions.classList.add('show');
    if (!s.forced) s.controlsTimer = setTimeout(() => s.actions.classList.remove('show'), 1600);
  }
  function soundLabel(s) {
    s.label.textContent = (s.native?s.muted:s.video.muted) ? '开启声音' : '静音';
    s.sound.setAttribute('aria-label', s.label.textContent);
  }
  function toggleSound(s) {
    if(s.native){
      s.muted=!s.muted;
      soundLabel(s);showControls(s);
      return;
    }
    s.muted = !s.video.muted;
    s.video.muted = s.muted;
    s.forced = false;
    s.reason = '';
    soundLabel(s);
    showControls(s);
    if (!s.muted && !s.preparing && s.video.paused) attempt(s);
  }
  function releaseKeyboard(s, restore = true) {
    if (s.released) return;
    s.released = true;
    const target = s.returnTo;
    s.returnTo = null;
    if (!restore || document.activeElement !== s.host || !target?.isConnected || hostPrompt()) return;
    target.focus?.({preventScroll:true});
  }
  function bind(s) {
    const on = (target,type,fn,capture = false) =>
      target.addEventListener(type,fn,{signal:s.abort.signal,capture});
    on(window,'pagehide',() => finish(s,'pagehide'));
    on(window,'resize',()=>frameMovie(s));
    frameMovie(s);
    // Keep the workspace draft out of the keyboard path while the veil
    // covers it. AGY may focus its composer after the opening has begun.
    on(window,'focusin',event => {
      if (s.released || event.target === s.host || !checkHost(s)) return;
      s.returnTo = event.target;
      s.scene.focus({preventScroll:true});
    },true);
    on(window,'keydown',event => {
      if (s.released || !checkHost(s)) return;
      event.stopImmediatePropagation();
      const focused = s.host.shadowRoot.activeElement;
      if (event.isComposing) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        const skip = s.sound.hidden || focused === s.sound || (focused !== s.skip && event.shiftKey);
        (skip ? s.skip : s.sound).focus({preventScroll:true});
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        if (focused !== s.sound && focused !== s.skip) event.preventDefault();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === 'Escape') finish(s,'escape');
      else if ((event.key === 'm' || event.key === 'M') && s.phase !== 'waiting') toggleSound(s);
    },true);
    s.scene.focus({preventScroll:true});
    on(s.scene,'pointermove',() => showControls(s));
    on(s.scene,'click',event => {
      event.stopPropagation();
      if (s.sound.contains(event.target)) toggleSound(s);
      else if (event.target === s.veil || s.skip.contains(event.target)) finish(s,'skip');
    });
    on(s.video,'ended',() => completeVideo(s));
    on(s.video,'error',() => fail(s,'media-error-'+(s.video.error?.code || 0)));
    soundLabel(s);
  }
  function setDeadline(s, reason = 'load-timeout', ms = 45000) {
    clearTimeout(s.deadline);
    s.deadline = setTimeout(() => fail(s,reason),ms);
  }
  function prepare(s, total) {
    const duration = 2800, hold = 180, perPercent = duration/100;
    let start, previous, fullAt, shown = 0, lastDelta = 0, priorDelta = 0;
    function tick(now) {
      if (s !== current) return;
      if (!s.host.isConnected) return finish(s,'detached');
      start ??= now;
      const delta = now - (previous ?? now);
      previous = now;
      // Start with an empty dial. The shortest of three frames filters a pair
      // of startup stalls. Let sustained throttling recover beyond that window
      // (two ~275 ms hitches), even when fast and slow frames alternate.
      const elapsed = now - start;
      const cadence = Math.min(delta, lastDelta, priorDelta);
      const overdue = elapsed - shown*perPercent - 550;
      // A 20 ms frame can still show every integer. Speed up only within
      // the one-point budget unless the window is consistently slower.
      const budget = Math.max(perPercent, cadence, 1.5*overdue);
      const step = lastDelta ? Math.min(1.5*delta, budget) : 0;
      priorDelta = lastDelta;
      lastDelta = delta;
      const ready = s.url && s.video.readyState >= 2;
      // Work in percent throughout. Whole-percent advances must land on the
      // same digit as the SVG stroke, including after a stall.
      const limit = Math.min(100*s.count/total, ready ? 100 : 99);
      const p = s.reduce ? limit : Math.min(limit, elapsed/perPercent, shown+step/perPercent);
      if (p !== shown) {
        shown = p;
        // Subtraction can round across an integer boundary. Use the actual
        // SVG offset as the common source for the pointer and integer label.
        const offset = 100-p, painted = 100-offset;
        s.arc.setAttribute('stroke-dashoffset',offset);
        s.point.setAttribute('transform','rotate('+painted*3.6+' 110 110)');
        const label = Math.floor(painted)+'%';
        if (s.percent.textContent !== label) s.percent.textContent = label;
      }
      if (p === 100) {
        fullAt ??= now;
        // Paint 100% first. A throttled window might cross the entire hold
        // in one frame, so release the print before either route into playback.
        if (s.automatic && (now > fullAt || s.reduce) && s.host.getAttribute('data-opening') === 'dial')
          s.host.setAttribute('data-opening', 'movie');
        if (s.reduce || now-fullAt >= hold) return startVideo(s);
        // Warm both gradients on the flare alone.
        // Its rim ends at x = -11px. Masking the paper here would change text antialiasing.
        if (now > fullAt && !s.flare.style.maskImage) ripple(s, s.flare, -32, 0, 256, 24, 1/16);
      } else fullAt = null;
      s.raf = requestAnimationFrame(tick);
    }
    s.raf = requestAnimationFrame(tick);
  }
  function begin(mode, muted, total, options={}) {
    if (current || typeof window === 'undefined' || window !== window.top ||
        location.protocol !== 'http:' || !['127.0.0.1','localhost'].includes(location.hostname) ||
        !workspacePath.test(location.pathname) || !document.documentElement ||
        (mode !== 'short' && mode !== 'full') || !Number.isSafeInteger(total) ||
        total <= 0 || total > 64 * 1024 * 1024 || hostPrompt()) return false;
    const s = {cut:cuts[mode],mode,muted:!!muted,forced:false,abort:new AbortController(),
      frame:['contain','cover'].includes(options.frame)?options.frame:'auto',live:options.live!==false,automatic:options.automatic===true,
      volume:Number.isInteger(options.volume)?clamp(options.volume/100)*100:45,
      count:0,phase:'loading',preparing:true,reason:'',decoded:false,frames:0,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches};
    current = s;
    try {
      s.buffer = new Uint8Array(total);
      paint(s);
      // A window first opened in the background may already have started
      // the wallpaper entrance. The movie will reveal it on its own timeline.
      if (s.automatic) globalThis[Symbol.for('rhine.dew.print.v1')]?.settle?.();
      bind(s);
      s.promptTimer=setTimeout(()=>watchPrompt(s),225);
      setDeadline(s);
      prepare(s,total);
      return true;
    } catch {
      return fail(s,'mount-failed');
    }
  }
  function chunk(data) {
    const s = current;
    if (!s || !s.buffer) return -1;
    try {
      const left = s.buffer.length-s.count;
      if (typeof data !== 'string' || data.length > Math.ceil(left/3)*4) throw new Error();
      if (Uint8Array.fromBase64) {
        const bytes = Uint8Array.fromBase64(data);
        s.buffer.set(bytes,s.count);
        s.count += bytes.length;
      } else {
        const raw = atob(data);
        if (raw.length > left) throw new Error();
        for (let i=0;i<raw.length;i++) s.buffer[s.count++] = raw.charCodeAt(i);
      }
      return s.count;
    } catch {
      fail(s,'invalid-chunk');
      return -1;
    }
  }
  function attempt(s) {
    if (!checkHost(s)) return;
    s.preparing = false;
    s.video.play().catch(err => {
      if (s !== current) return;
      if (err.name === 'NotAllowedError' && !s.video.muted) {
        s.forced = s.video.muted = true;
        s.reason = 'autoplay-muted';
        soundLabel(s);
        showControls(s);
        attempt(s);
      } else fail(s,'play-'+err.name);
    });
  }
  function play() {
    const s = current;
    if (!s?.buffer) return false;
    if (s.count !== s.buffer.length) return fail(s,'incomplete-media');
    try {
      s.url = URL.createObjectURL(new Blob([s.buffer],{type:'video/mp4'}));
      s.buffer = null;
      s.phase = 'buffering';
      // A second window can throttle this one's animation frames. An early
      // decode must not shorten the wait. Grant one grace period at expiry.
      clearTimeout(s.deadline);
      s.deadline = setTimeout(() => {
        if (s !== current) return;
        if (s.video.readyState < 2) fail(s,'decode-timeout');
        else setDeadline(s,'buffer-timeout',3000);
      },8000);
      s.video.src = s.url;
      s.video.load();
      return true;
    } catch {
      return fail(s,'play-failed');
    }
  }
  function startVideo(s) {
    try {
      s.flare.style.maskImage = '';
      const v = s.video;
      const firstFrame = (now,meta) => {
        if (s !== current) return;
        s.frameId = null;
        s.start = now;
        s.decoded = true;
        s.frames = meta?.presentedFrames || 1;
        s.phase = 'playing';
        draw(s, now);
      };
      if (v.requestVideoFrameCallback) s.frameId = v.requestVideoFrameCallback(firstFrame);
      else v.addEventListener('playing',() => {
        s.raf = requestAnimationFrame(firstFrame);
      },{once:true,signal:s.abort.signal});
      setDeadline(s,'play-timeout',(s.cut.seconds+12)*1000);
      attempt(s);
    } catch {
      fail(s,'play-failed');
    }
  }

  function soundState(){
    const s=current;
    if(!s)return {active:false,preparing:false};
    return {active:true,preparing:s.preparing,mode:s.mode,volume:Math.round(s.volume),forced:s.forced,native:!!s.native,muted:s.muted,
      direct:!s.video.muted&&!s.video.paused,elementMuted:s.video.muted,paused:s.video.paused||s.video.seeking||s.video.readyState<3,time:s.video.currentTime};
  }
  function setNative(on){
    const s=current;
    if(!s||!s.video.muted)return false;
    if(on&&(!s.forced||s.muted))return false;
    if(!on&&!s.native)return false;
    s.native=on;s.forced=!on;
    s.reason=on?'native-audio':'autoplay-muted';
    soundLabel(s);showControls(s);
    return true;
  }
  const controller = Object.freeze({begin,chunk,play,status,stop,soundState,setNative});
  globalThis[key] = controller;
  return controller;
})()
