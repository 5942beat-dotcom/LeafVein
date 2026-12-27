(() => {
  'use strict'
  // Adapted from LeafVein studio/layout-ui.js and leaf-intro.js, MIT.
  // Copyright (c) 2026 5942beat-dotcom and LeafVein contributors. Paths: LBEILC (MIT).
  function rhineLoops(){
    return [
      'M158 77C127 48 103 15 70 15C37 15 15 39 15 70S38 128 70 128C103 128 127 96 176 52',
      'M153 73C182 99 208 128 240 128C273 128 295 105 295 73S273 15 240 15C221 15 207 23 192 38'
    ];
  }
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
  const key=Symbol.for('rhine.dew.print.v1')
  if(globalThis[key])return globalThis[key]
  // Artwork and strip coordinates from LeafVein JP (themes/ and studio/leaf-fit.css).
  // Each print measures the live AGY composer. No workspace text or IDs are needed.
  const el=document.createElement('rhine-dew-print')
  el.setAttribute('aria-hidden','true')
  el.setAttribute('data-ag-plugin-ui','rhine-dew')
  const root=el.attachShadow({mode:'open'})
  // The same component is used in the settings pane and on the print.
function dewSpeedUI(ui,parent){
  const {el}=ui
  const box=el('div',parent,'dew-speed')
  box.setAttribute('role','group')
  const line=el('div',box,'speed-line')
  el('span',line,'speed-title','输出速度')
  const value=el('strong',line,'speed-value','—')
  el('span',line,'speed-unit','t/s')
  const foot=el('div',box,'speed-foot')
  const note=el('span',foot,'speed-note')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 64 14');svg.setAttribute('aria-hidden','true')
  const plot=document.createElementNS(svg.namespaceURI,'polyline')
  svg.appendChild(plot);foot.appendChild(svg)
  const bars=[]
  let last
  function paint(reading){
    if(last===reading||!reading)return
    const {mode,note:caption,value:text,rate}=reading
    if(mode!=='live')bars.length=0
    else {
      bars.push(rate)
      if(bars.length>16)bars.shift()
    }
    last=reading
    box.dataset.mode=mode
    box.setAttribute('aria-label','输出速度 '+text+' t/s · '+caption)
    value.textContent=text
    note.textContent=caption
    const peak=Math.max(1,...bars)
    plot.setAttribute('points',bars.length<2?'0,12 64,12':bars.map((v,i)=>
      (i*64/(bars.length-1)).toFixed(2)+','+(12-v/peak*10).toFixed(1)).join(' '))
  }
  return {box,paint}
}
  const sheet=new CSSStyleSheet()
  sheet.replaceSync([
    ".dew-speed{font:12px/16px \"Segoe UI\",\"Microsoft YaHei UI\",sans-serif;color:inherit;min-width:0;box-sizing:border-box;font-variant-numeric:tabular-nums}\n.speed-line,.speed-foot{display:flex;align-items:baseline;gap:4px;white-space:nowrap}\n.speed-value{margin-left:auto;font:600 13px/16px Consolas,monospace}\n.speed-unit{font:11px/15px Consolas,monospace}\n.speed-foot{align-items:center;justify-content:space-between;margin-top:3px;opacity:.8;font-size:10.5px}\n.speed-foot svg{width:64px;height:14px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linejoin:round;stroke-linecap:round}\n.dew-speed[data-mode=live] .speed-foot svg{color:#9ba545}\n.dew-speed:not([data-mode=live]) .speed-foot svg{opacity:.45}\n.dew-speed[hidden]{display:none!important}\n.rl09-clock{font:12px/16px \"Segoe UI\",\"Microsoft YaHei UI\",sans-serif;color:inherit;min-width:0;font-variant-numeric:tabular-nums}\n.rl09-line{display:flex;align-items:center;justify-content:space-between;gap:3px}\n.rl09-caption{display:inline-flex;align-items:center;gap:6px}\n.rl09-caption::before{content:\"\";width:5px;height:5px;background:#85a635}\n.rl09-clock[data-paused] .rl09-caption::before{background:currentColor;opacity:.42}\n.rl09-number{font:600 13px/16px Consolas,monospace}\n.rl09-reset{margin-top:4px;opacity:.8;font-size:10.5px}\n.rl09-reset span:last-child{font:11px/16px Consolas,monospace}\n.meter:not([data-compact]) :is(.gauges,.dew-speed):not([hidden])~.rl09-clock{border-top:1px solid color-mix(in srgb,currentColor 19%,transparent);padding-top:9px}\n.meter[data-compact] .rl09-line{display:grid;justify-content:center;justify-items:center;gap:0;font-size:10px;line-height:13px}\n.meter[data-compact] .rl09-caption::before,.meter[data-compact] .rl09-reset{display:none}\n.meter[data-compact] .rl09-number{font-size:11px;line-height:14px}\n.meter[data-slim] .rl09-caption{font-size:0}\n.meter[data-slim] .rl09-caption::after{content:'计时';font-size:10px}\n.meter[data-slim] .rl09-number{font-size:10px;letter-spacing:-.7px}\n.meter[data-slim] .rl09-number[data-long]{font-size:9px;letter-spacing:-.8px}",
    '.gauges{display:grid;gap:12px}.meter[data-compact] .gauges{gap:8px}.meter[data-compact]{gap:9px}',
    '.meter[data-compact] .dew-speed{font-size:10px;line-height:13px;text-align:center}.meter[data-compact] .speed-line{display:grid;gap:0;justify-items:center}',
    '.meter[data-compact] .speed-title,.meter[data-compact] .speed-foot{display:none}.meter[data-compact] .speed-value{margin:0;font:600 11.5px/14px Consolas,monospace}',
    '.meter[data-compact] .speed-unit{font-size:10px;line-height:12px;opacity:.86}.meter[data-slim] .speed-value{font-size:10px;letter-spacing:-.55px}',
    '.meter[data-compact] .speed-unit::before{content:"速度 ";font:10px/12px "Microsoft YaHei UI",sans-serif}.meter[data-slim] .speed-unit::before{content:none}',
    '.meter[data-combined]:not([data-compact]) .dew-speed{border-top:1px solid color-mix(in srgb,currentColor 19%,transparent);padding-top:9px}',
    ':host{all:initial!important;display:block!important;position:absolute!important;inset:0!important;pointer-events:none!important;user-select:none!important;contain:strict!important;overflow:hidden!important;z-index:auto!important}',
    'i{position:absolute;display:block;top:50%;transform:translateY(-50%);aspect-ratio:384/864;background-image:var(--print);background-size:500% auto;background-repeat:no-repeat;pointer-events:none;mask-image:linear-gradient(0deg,transparent,black 5%,black 95%,transparent),linear-gradient(90deg,transparent,black 3%,black 96%,transparent);mask-composite:intersect}',
    '.left{left:14px;background-position:20.83333333% center;mask-image:linear-gradient(0deg,transparent 8%,black 52%,black 95%,transparent),linear-gradient(90deg,transparent,black 10%,black 78%,transparent)}',
    // LeafVein 530fa1d. Keep the upper 120/384 strip aligned to the SVG.
    ':host(:not([data-custom])) .left:not(.small){box-sizing:border-box;padding-top:calc(var(--lv-strip-width) * .3125);background-image:var(--print),var(--print);background-origin:border-box;background-clip:content-box,border-box;background-position:20.83333333% 60.185185%,20.83333333% center}',
    ':host(:not([data-custom]):not([data-mixed])) .left:not(.small){mask-image:linear-gradient(to bottom,transparent,black 4%,black min(51%,calc(17.65% + 156px)),transparent min(91%,calc(32% + 180px))),linear-gradient(to right,transparent,black 11%,black 77%,transparent)}',
    '.right{right:14px;background-position:100% center}',
    'i{visibility:var(--dew-strip-visibility,visible);will-change:var(--dew-strip-layer,auto)}',
    '.small.left{left:9px;top:16%;aspect-ratio:100/86;background-size:1920% auto;background-position:19.643% 12.8%;mask-image:radial-gradient(ellipse 50% 42%,black 77%,transparent 96%)}',
    '.small.right{right:6px;aspect-ratio:384/574;background-position:100% 51.78%;mask-image:linear-gradient(0deg,transparent,black 9%,black 92%,transparent),linear-gradient(90deg,transparent,black 4%,black 96%,transparent)}',
    '.small.right.bust{background-size:1090.909% auto;background-position:92.8326% 30.97%;mask-image:linear-gradient(0deg,transparent,black 24%,black 91%,transparent),linear-gradient(90deg,transparent,black 9%,black 91%,transparent)}',
    // The chat canvas is AGY's. With an opposite print, keep the contrast
    // inside the archive cards without recoloring native text or controls.
    ':host([data-mixed]) i{mask-image:linear-gradient(black,black)}',
    ':host([data-mixed]) .left:not(.small){clip-path:inset(3% 16% 85% 8% round 8px)}',
    ':host([data-mixed]) .left.small{clip-path:inset(4% 2% 4% 2% round 10px)}',
    ':host([data-mixed]) .right{clip-path:inset(1% 3% 1% 2% round 10px)}',
    '[hidden]{display:none!important}i,.meter{opacity:var(--opacity,1)}',
    '.meter{position:absolute;font:12px/1.35 "Segoe UI","Microsoft YaHei UI",sans-serif;display:grid;gap:12px;transform-origin:center;letter-spacing:0;color:#505343;text-align:left}',
    '.meter[data-slim]{font-size:10px;text-align:center;gap:8px}.meter[data-slim] b{display:block;float:none;font-size:12px}.meter[data-slim] em{height:2px;margin-top:2px}',
    '.meter[data-night]{color:#d7d9cb}.meter b{font:600 12px/1.35 Consolas,monospace;float:right}.meter em{display:block;margin-top:4px;height:3px;background:linear-gradient(to right,var(--tint,#939e44) var(--left),#9997 var(--left))}.meter small{display:block;opacity:.8;font-size:10.5px;margin-top:3px}.meter .tier-pill{display:inline-flex;align-items:center;gap:4px;justify-self:start;padding:1px 6px;border-radius:3px;border:1px solid color-mix(in srgb,currentColor 26%,transparent);font:700 10px/14px Consolas,monospace;letter-spacing:.08em;opacity:.9}.meter .tier-pill::before{content:"";width:4px;height:4px;background:#e78137}.meter[data-compact] .tier-pill{justify-self:center;padding:0 4px;font-size:9px;line-height:12px}'
  ].join('\n'))
  root.adoptedStyleSheets=[sheet]
  function strip(name){
    const node=document.createElement('i')
    node.className=name
    root.append(node)
    return node
  }
  const logo=strip('left'), portrait=strip('right')
  const meter=document.createElement('section')
  meter.className='meter';meter.hidden=true;root.append(meter)
  const panelKey=Symbol.for('rhine.dew.panel.v1'),extKey=Symbol.for('rhine.dew.ext.v1')
  const gauges=document.createElement('div')
  gauges.className='gauges';meter.append(gauges)
  const rate=dewSpeedUI({el(tag,parent,cls,text){
    const node=document.createElement(tag)
    node.className=cls
    if(text)node.textContent=text
    parent.append(node);return node
  }},meter)
  let quiet=false,quota=false,speed=false,overviewMode='avoid',lastOverviewAvoided=false,lastGutters={left:0,right:0},lastMeter=''
  function renderMeter(compact){
    const snapshot=globalThis[panelKey]?.measurement?.()
    let [five,week]=snapshot?.rows||[]
    // Preserve the old opt-in cache when the optional CLI isn't installed.
    if(quota&&(!snapshot||['missing','waiting'].includes(snapshot.phase))&&window.__ag_quota_bar_enabled===true)try{
      const raw=localStorage.getItem('ag-quota-cache-v1')
      if(raw&&raw.length<100000){
        const {groups,updatedAtSec}=JSON.parse(raw)
        const age=Date.now()/1000-updatedAtSec
        const group=groups?.find(g=>!(/argon/i.test(g?.displayName))&&(/gemini/i.test(g?.displayName)||g?.buckets?.some(b=>/^gemini-(weekly|5h)$/i.test(b.bucketId))))
        const bucket=t=>{
          const v=group?.buckets?.find(b=>b?.window===t||b?.bucketId==='gemini-'+t)
          if(!v||!(age>=-60&&age<900)||typeof v.remainingFraction!=='number'||v.remainingFraction<0||v.remainingFraction>1)return null
          const sec=Number(v.resetSec)
          if(sec>0&&sec*1000<=Date.now())return null
          return [Math.round(100*v.remainingFraction),Number.isFinite(sec)&&sec>0?sec:0]
        }
        five=bucket('5h');week=bucket('weekly')
      }
    }catch{}
    const nowMs=Date.now()
    const qi=globalThis[extKey]?.quotaIntel
    const tier=globalThis[panelKey]?.planTier?.()||''
    const paceBucket=Math.floor(nowMs/60000)
    const mark=JSON.stringify([compact,five,week,snapshot?.phase,paceBucket,tier])
    if(mark===lastMeter)return
    lastMeter=mark;gauges.replaceChildren()
    if(tier){
      const pill=document.createElement('span')
      pill.className='tier-pill'
      pill.textContent=compact?tier:'PLAN · '+tier
      gauges.append(pill)
    }
    for(const [index,v] of [five,week].entries()){
      const row=document.createElement('div'),number=document.createElement('b'),bar=document.createElement('em')
      row.textContent=(compact?['5H','7D']:['Gemini · 5 小时剩余','Gemini · 每周剩余'])[index]
      number.textContent=v?v[0]+'%':'—'
      bar.style.setProperty('--left',(v?.[0]||0)+'%')
      const alert=v?(qi?qi.classifyAlert(v[0]):(v[0]<=10?'critical':v[0]<=20?'warning':'normal')):'normal'
      if(alert==='critical')bar.style.setProperty('--tint','#d9534f')
      else if(alert==='warning')bar.style.setProperty('--tint','#e78137')
      row.append(number,bar)
      if(!compact){
        const when=document.createElement('small')
        const txt=v?.[1]?((qi?.formatResetCountdown(v[1]*1000,nowMs))||new Date(v[1]*1000).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+' 重置'):v?'暂无重置时间':snapshot?.phase==='loading'?'正在查询…':snapshot?.phase==='expired'?'请刷新额度':'暂无可用数据'
        when.textContent=txt
        row.append(when)
      }
      gauges.append(row)
    }
  }
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const urls={}
  const canvasStyleId='rhine-dew-canvas-css'
  const canvasSkip='dialog,[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="tooltip"],.surface-composer,[data-testid="overview-panel-host"],[data-side-panel-body],[data-testid="agent-response"],[data-testid="user-message"],button,a,input,textarea,img,svg,video,canvas,iframe'
  const canvasAncestorSkip='.surface-composer,[data-testid="overview-panel-host"],dialog,[role="dialog"],[role="alertdialog"]'
  const clearedCanvases=new Set()
  let lastThemeKey='',bgHost=null
  let pane,composer,greeting,overviewHost,overview,observer,ro,enabled=false,disposed=false,frame=0,attached=false,theme='',painting
  let trace,timer,delay
  function themeSignature(){
    const doc=document.documentElement,b=document.body
    return [doc.className,doc.getAttribute('data-ag-theme-mode')||'',doc.getAttribute('data-ag-preset')||'',doc.getAttribute('data-ag-dark-preset')||'',b?.className||'',b?.getAttribute('data-agy-theme')||'',pane?.className||''].join('|')
  }
  function bgAlpha(color){
    if(!color||color==='transparent')return 0
    const slash=color.match(/\/\s*([\d.]+)(%?)\s*\)$/)
    if(slash)return slash[2]?Number(slash[1])/100:Number(slash[1])
    const rgba=color.match(/^rgba\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([\d.]+)\s*\)$/i)
    if(rgba)return Number(rgba[1])
    if(/^hsla\(/i.test(color)){
      const m=color.match(/,\s*([\d.]+)\s*\)$/)
      if(m)return Number(m[1])
    }
    return 1
  }
  function hasOpaqueBg(cs){
    return bgAlpha(cs.backgroundColor)>0.02||(!!cs.backgroundImage&&cs.backgroundImage!=='none')
  }
  function isFullPaneCanvas(node,bounds){
    if(!node||node===pane||node===el||node.nodeType!==1||!pane?.contains(node)||node.contains(el))return false
    if(node.matches(canvasSkip)||node.closest(canvasAncestorSkip))return false
    const r=node.getBoundingClientRect()
    return r.width>=bounds.width*0.85&&r.height>=bounds.height*0.70&&r.left<=bounds.left+48&&r.right>=bounds.right-48
  }
  function ensureCanvasStyle(){
    if(document.getElementById(canvasStyleId))return
    const style=document.createElement('style')
    style.id=canvasStyleId
    style.textContent='[data-main-content-body][data-rhine-dew-host]{position:relative!important}\n[data-main-content-body] [data-rhine-dew-canvas]{background-color:transparent!important;background-image:none!important}\n[data-main-content-body][data-rhine-dew-bg]{background-color:var(--rhine-dew-pane-bg)!important}'
    // The opaque dial covers the strips. Keep their layout, but rasterize the
    // masks only during the full-circle hold. Removing the splash releases both.
    style.textContent+='\n:is(html,body):has(> rhine-dew-splash[data-opening]) rhine-dew-print{--dew-strip-layer:transform}'+
      '\n:is(html,body):has(> rhine-dew-splash[data-opening="dial"]) rhine-dew-print{--dew-strip-visibility:hidden}'
    ;(document.head||document.documentElement).append(style)
  }
  function restoreCanvases(removeStyle=false){
    for(const node of clearedCanvases)node.removeAttribute('data-rhine-dew-canvas')
    clearedCanvases.clear()
    if(bgHost){
      bgHost.removeAttribute('data-rhine-dew-host')
      bgHost.removeAttribute('data-rhine-dew-bg')
      bgHost.style.removeProperty('--rhine-dew-pane-bg')
      bgHost=null
    }
    if(removeStyle)document.getElementById(canvasStyleId)?.remove()
  }
  function revealCanvases(bounds,left,right){
    if(!pane?.isConnected)return
    if(quiet||(left<48&&right<48)){restoreCanvases(false);return}
    const sig=themeSignature()
    if(sig!==lastThemeKey){restoreCanvases(false);lastThemeKey=sig}
    for(const node of [...clearedCanvases]){
      if(!node.isConnected||!pane.contains(node)||!isFullPaneCanvas(node,bounds)){
        node.removeAttribute('data-rhine-dew-canvas')
        clearedCanvases.delete(node)
      }
    }
    ensureCanvasStyle()
    const candidates=new Set()
    for(let n=composer?.parentElement;n&&n!==pane;n=n.parentElement)candidates.add(n)
    const addPoint=(x,y)=>{
      if(x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&document.elementsFromPoint){
        for(const n of document.elementsFromPoint(x,y))candidates.add(n)
      }
    }
    if(left>=48){
      const x=bounds.left+Math.min(left*0.5,90)
      addPoint(x,bounds.top+bounds.height*0.25)
      addPoint(x,bounds.top+bounds.height*0.65)
    }
    if(right>=48){
      const x=bounds.right-Math.min(right*0.5,90)
      addPoint(x,bounds.top+bounds.height*0.68)
      addPoint(x,bounds.top+bounds.height*0.82)
    }
    const fresh=[]
    let firstBg=''
    for(const node of candidates){
      if(clearedCanvases.has(node)||!isFullPaneCanvas(node,bounds))continue
      const cs=getComputedStyle(node)
      if(!hasOpaqueBg(cs))continue
      fresh.push(node)
      if(!firstBg&&bgAlpha(cs.backgroundColor)>0.02)firstBg=cs.backgroundColor
    }
    if(getComputedStyle(pane).position==='static'){
      if(!pane.hasAttribute('data-rhine-dew-host'))pane.setAttribute('data-rhine-dew-host','')
      bgHost=pane
    }
    if(fresh.length){
      if(firstBg&&bgAlpha(getComputedStyle(pane).backgroundColor)<=0.02){
        if(pane.style.getPropertyValue('--rhine-dew-pane-bg')!==firstBg)pane.style.setProperty('--rhine-dew-pane-bg',firstBg)
        if(!pane.hasAttribute('data-rhine-dew-bg'))pane.setAttribute('data-rhine-dew-bg','')
        bgHost=pane
      }
      for(const node of fresh){
        if(!node.hasAttribute('data-rhine-dew-canvas'))node.setAttribute('data-rhine-dew-canvas','')
        clearedCanvases.add(node)
      }
    }
  }
  function clearTrace(){
    clearTimeout(delay)
    clearTimeout(timer)
    if(trace)URL.revokeObjectURL(trace)
    trace=null
    logo.style.removeProperty('mask-image')
    logo.style.removeProperty('mask-size')
    logo.style.removeProperty('mask-position')
    logo.style.removeProperty('mask-repeat')
    logo.style.removeProperty('opacity')
  }
  function drawTrace(){
    if(disposed||!el.isConnected||logo.hidden||media.matches||document.hidden){clearTrace();return}
    const base=getComputedStyle(logo).maskImage
    const small=logo.classList.contains('small')
    const duration=small?1250:2330
    trace=URL.createObjectURL(new Blob([rhineTrace(duration)],{type:'image/svg+xml'}))
    logo.style.maskImage='url("'+trace+'"),'+base
    logo.style.maskSize=(small?'384% auto':'100% 100%')+',100% 100%,100% 100%'
    logo.style.maskPosition=(small?'13.2% 2.47%':'center')+',center,center'
    logo.style.maskRepeat='no-repeat'
    logo.style.removeProperty('opacity')
    timer=setTimeout(clearTrace,duration+120)
  }
  let lastLayout=''
  function detach(){
    globalThis[panelKey]?.placeCaption?.(null)
    clearTrace()
    ro?.disconnect()
    observer?.disconnect()
    restoreCanvases(false)
    lastThemeKey=''
    el.remove()
    overviewChanges.disconnect()
    pane=composer=greeting=overviewHost=overview=null
    lastLayout=''
  }
  function reveal(wave=false){
    if(!el.isConnected||!enabled||quiet||media.matches||document.hidden)return false
    for(const part of [logo,portrait])for(const anim of part.getAnimations())anim.cancel()
    clearTrace()
    logo.style.opacity='0'
    delay=setTimeout(drawTrace,wave?665:60)
    portrait.animate([{opacity:0},{opacity:Number(portrait.style.opacity||1)}],{duration:980,delay:80,fill:'backwards',easing:'cubic-bezier(.35,.09,.31,1)'})
    return !logo.hidden
  }
  // In AGY 2.43 the host wraps the entire conversation. Only its floating
  // gutter is an obstacle. Older workspaces have a standalone overview.
  const overviewChanges=new MutationObserver(schedule)
  function trackOverview(){
    const host=pane.querySelector('[data-testid="overview-panel-host"]')
    const panel=host?.querySelector('[data-testid="overview-panel-host-gutter"]')||
      (host&&!host.contains(composer)?host:null)
    if(host===overviewHost&&panel===overview)return
    overviewChanges.disconnect()
    if(overview)ro.unobserve(overview)
    overviewHost=host;overview=panel
    if(host)overviewChanges.observe(host,{childList:true})
    if(panel){
      ro.observe(panel)
      overviewChanges.observe(panel,{childList:true,attributes:true,attributeFilter:['class','style','hidden','aria-hidden']})
    }
  }
  function avoidOverview(area,fit,bounds){
    const collision=globalThis[extKey]?.computeOverviewAvoidance
    if(overviewMode!=='avoid'||!overview||!collision||quiet||portrait.hidden||!fit?.show||fit.missing||
       !overview.clientWidth||!overview.clientHeight||overview.getAttribute('aria-hidden')==='true')return fit
    const style=getComputedStyle(overview)
    if(style.visibility!=='visible'||Number(style.opacity)===0)return fit
    const card=overview.getBoundingClientRect(),s=area.scale
    const width=fit.width/.99,height=fit.height/.98
    const cx=fit.left+fit.width/2,cy=fit.top+fit.height/2
    const rect={left:bounds.left+(cx-width/2)*s,top:bounds.top+(cy-height/2)*s,width:width*s,height:height*s}
    if(!collision({paneBounds:bounds,overviewRect:card,portraitRect:rect}).collides)return fit
    lastOverviewAvoided=true
    // Keep the full image below the card if possible. For a tall card,
    // consider the strip beside it, without encroaching on the text column.
    const gap=8/s,top=(card.bottom-bounds.top)/s+gap,bottom=area.band-gap
    const beside=(card.left-bounds.left)/s-gap
    const below=Math.min(1,(bottom-top)/height)
    const side=Math.min(1,(beside-area.rightStart)/width)
    const useSide=below<.5&&side>below
    const ratio=useSide?side:below
    if(ratio<=0||width*ratio<36)return {...fit,missing:true}
    const dx=useSide?beside-width*ratio/2-cx:0
    const dy=useSide?0:top+height*ratio/2-cy
    // Adjust only this paint, including the caption anchor. The saved
    // layout and the editor's fitted geometry must remain unchanged.
    return {...fit,size:fit.size*ratio,x:fit.x+dx,y:fit.y+dy,
      left:cx+dx-fit.width*ratio/2,top:cy+dy-fit.height*ratio/2,
      width:fit.width*ratio,height:fit.height*ratio}
  }
  function layout(){
    if(!pane?.isConnected||!composer?.isConnected||!enabled)return
    const bounds=pane.getBoundingClientRect(), box=composer.getBoundingClientRect()
    if(!bounds.width||!box.width||!bounds.height){restoreCanvases(false);logo.hidden=portrait.hidden=meter.hidden=true;lastLayout='';globalThis[panelKey]?.placeCaption?.(null);return}
    const scale=bounds.width/(pane.offsetWidth||bounds.width)
    const w=bounds.width/scale,h=bounds.height/scale
    const centre=((box.left+box.right)/2-bounds.left)/scale
    // Reserve the whole text column, even when its input is narrower.
    const half=Math.max(768,box.width/scale)/2
    let left=Math.max(0,centre-half), right=Math.max(0,w-centre-half), band=h
    // The small native window has an edge-to-edge input, but a much narrower
    // welcome message above it. Use only the space beside that known element.
    const title=greeting?.getBoundingClientRect()
    const home=!!(title?.width&&title.height&&Math.min(left,right)<218&&title.bottom<=box.top)
    if(home){
      left=(title.left-bounds.left)/scale
      right=(bounds.right-title.right)/scale
      band=Math.max(0,(box.top-bounds.top)/scale-18)
    }
    revealCanvases(bounds,left,right)
    const rgb=getComputedStyle(pane).backgroundColor.match(/[\d.]+/g)
    const nativeDark=rgb&&rgb[3]!=='0' ? (.21*rgb[0]+.72*rgb[1]+.07*rgb[2]<128)
        : document.documentElement.matches('.dark,[data-ag-theme-mode="dark"]')
    const desired=globalThis[panelKey]?.tone?.()
    const dark=desired?desired==='dark':nativeDark
    const mixed=urls.day!==urls.night&&nativeDark!==dark
    if(el.hasAttribute('data-mixed')!==mixed){
      clearTrace()
      el.toggleAttribute('data-mixed',mixed)
    }
    theme=dark?'night':'day'
    const smallL=left<258||band<480, smallR=right<182||band<420
    // Printed origin in the supplied 1920 x 1080 reference is (371.5,153.5).
    // Use the ink, not the centre of the transparent 384 x 864 strip, as the inset.
    // Custom wallpaper keeps its own alignment, since we cannot infer an arbitrary image's marks.
    const builtIn=urls.day!==urls.night
    const ax=smallL?9:14
    const topOffset=smallL?((371.5-1820*.19643)-(153.5-994*.128))/100:(51.5-45.5)/384
    const maxStrip=builtIn&&!smallL?(band-ax)/(2.25+topOffset):Infinity
    const widthL=Math.floor(Math.min(left-(smallL?22:36),smallL?Math.min(68,band*.24):band*.43,456,maxStrip))
    const widthR=Math.floor(Math.min(right-(smallR?20:36),band*(smallR ? .58 : .43),504))
    const signature=[widthL,widthR,smallL,smallR,theme,home,Math.round(band)].join(':')
    const changed=lastLayout!==signature
    lastLayout=signature
    if(smallL!==logo.classList.contains('small')&&trace)clearTrace()
    logo.hidden=widthL<36
    // The standard two prints share this crop. Imported art has no such guarantee.
    const bust=smallR&&widthR>=36&&widthR<78&&urls.day!==urls.night
    portrait.hidden=widthR<78&&!bust
    portrait.classList.toggle('bust',bust)
    logo.classList.toggle('small',smallL)
    portrait.classList.toggle('small',smallR)
    logo.style.width=Math.max(0,widthL)+'px'
    logo.style.setProperty('--lv-strip-width',Math.max(0,widthL)+'px')
    portrait.style.width=Math.max(0,widthR)+'px'
    portrait.style.top=home?Math.round(band*.5)+'px':''
    if(changed)for(const node of [logo,portrait])node.style.setProperty('--print','url("'+urls[theme]+'")')
    const a=logo.hidden?0:widthL,b=portrait.hidden?0:widthR
    const ah=a*(smallL ? .86 : 2.25)
    const ay=builtIn?ax+a*topOffset+ah/2:home?Math.round(band*(smallL ? .19 : .5)):h*(smallL ? .16 : .5)
    logo.style.top=ay+'px'
    // The compact print includes clear space above and below the actual seal.
    // Keep its fitted handles on the seal so the 10px protection rail doesn't displace it.
    const mark={cx:ax+a*(smallL ? .5 : .435),cy:ay-ah*(smallL?0:.4075),width:a*(smallL ? .93 : .63),height:ah*(smallL?(builtIn ? .5 : .94):.095)}
    const figure={cx:w-(smallR?6:14)-b*.5,cy:home?Math.round(band*.5):h*.5,width:b*.99,height:b*(smallR?574/384:2.25)*.98}
    const clock=globalThis[panelKey]?.timer?.()
    if(clock&&clock.parentNode!==meter)meter.append(clock)
    if(!clock)meter.querySelector('.rl09-clock')?.remove()
    const mw=(quota||speed||clock)&&a?(smallL?Math.min(78,a):Math.max(168,Math.round(a*.56))):0
    const qh=mw>=60?(smallL?66:105):mw>=36?82:0
    const sh=smallL?27:36
    const th=clock?(smallL?27:36)+((quota||speed)?(smallL?9:22):0):0
    const mh=!qh?0:(quota?qh:0)+(speed?sh+(quota?(smallL?9:22):0):0)+th
    const mx=smallL?ax:ax+a*.134,my=smallL?ay+ah*.47+12:mark.cy+mark.height/2+24
    const area={left:bounds.left,top:bounds.top,w,h,scale,band,compact:smallL,bust,
      leftEnd:left-5,rightStart:w-right+5,logo:mark,portrait:figure,
      meter:{cx:mx+mw/2,cy:my+mh/2,width:mw,height:mh}}
    const fit=globalThis[panelKey]?.fit?.(area)
    lastGutters={left:Math.round(left),right:Math.round(right)}
    meter.hidden=!mw||!mh
    gauges.hidden=!quota
    rate.box.hidden=!speed
    if(!quota&&lastMeter){gauges.replaceChildren();lastMeter=''}
    if(mw&&mh){
      if(quota)renderMeter(smallL)
      if(speed)rate.paint(globalThis[panelKey]?.speedReading?.())
      meter.toggleAttribute('data-compact',smallL)
      meter.toggleAttribute('data-combined',speed&&quota)
      meter.toggleAttribute('data-slim',mw<60)
      meter.toggleAttribute('data-night',nativeDark)
      Object.assign(meter.style,{left:mx+'px',top:my+'px',width:mw+'px',height:mh+'px'})
    }
    logo.style.transformOrigin=smallL?'center':'43.5% 9.25%'
    lastOverviewAvoided=false
    const printed=avoidOverview(area,fit?.portrait,bounds)
    for(const [name,node] of [['logo',logo],['portrait',portrait],['meter',meter]]){
      const use=name==='portrait'?printed:fit?.[name]
      if(quiet||use&&(use.missing||!use.show))node.hidden=true
      node.style.transform=(name==='meter'?'':'translateY(-50%) ')+(use?'translate('+use.x+'px,'+use.y+'px) scale('+use.size/100+')':'')
      node.style.setProperty('--opacity',String((use?.opacity??100)/100))
      if(node!==logo)node.style.opacity=String((use?.opacity??100)/100)
    }
    const full=!smallR&&!portrait.hidden&&urls.day!==urls.night
    globalThis[panelKey]?.placeCaption?.(full?area:null,printed,dark)
    globalThis[panelKey]?.badge?.(!meter.hidden&&el.isConnected&&Number(meter.style.opacity)>0)
    if(!attached&&el.isConnected&&!document.hidden&&!logo.hidden){
      attached=true
      // Skip only the hidden entrance under the dial. A print mounted late,
      // after the film's reveal, still needs its own entrance.
      if(globalThis[panelKey]?.enter?.()!==false&&!document.querySelector('rhine-dew-splash[data-opening="dial"]'))reveal()
    }
  }
  function sync(){
    if(disposed||!enabled||!urls.day||!urls.night)return
    const inputs=document.querySelectorAll('[data-main-content-body] .surface-composer')
    const next=Array.from(inputs).find(n=>n.clientWidth>0&&n.clientHeight>0)
    const body=next?.closest('[data-main-content-body]')
    if(!next||!body||body.matches('[data-has-browser-hole="true"]')){
      if(pane)detach()
      return
    }
    if(composer!==next||body!==pane||!el.isConnected){
      detach()
      pane=body;composer=next
      pane.prepend(el)
      ro.observe(pane);ro.observe(composer)
      observer.observe(pane,{childList:true,attributes:true,attributeFilter:['class','style','data-has-browser-hole']})
      observer.observe(document.documentElement,{attributes:true,attributeFilter:['class','data-ag-theme-mode','data-ag-preset','data-ag-dark-preset']})
      observer.observe(document.body,{attributes:true,attributeFilter:['class','data-agy-theme']})
    }
    trackOverview()
    const title=pane.querySelector('[data-testid="home-greeting"]')
    if(title!==greeting){
      if(greeting)ro.unobserve(greeting)
      if(title)ro.observe(title)
      greeting=title
    }
    layout()
  }
  function schedule(){
    if(!frame&&enabled&&!disposed)frame=requestAnimationFrame(()=>{frame=0;sync()})
  }
  ro=new ResizeObserver(schedule)
  observer=new MutationObserver(schedule)
  document.addEventListener('visibilitychange',schedule)
  window.addEventListener('resize',schedule)
  async function install(day,night){
    if(disposed)return false
    if(painting)return painting
    painting=(async()=>{
      for(const [name,encoded] of [['day',day],['night',night]]){
        if(name==='night'&&encoded===null){urls.night=urls.day;continue}
        if(typeof encoded!=='string'||encoded.length>13981016||!encoded.startsWith('iVBORw0KGgo'))throw Error('image')
        const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
        const img=new Image()
        img.src=urls[name]=URL.createObjectURL(new Blob([bytes],{type:'image/png'}))
        await img.decode()
        if(disposed||img.naturalWidth!==3840||img.naturalHeight!==2160)throw Error('image')
      }
      el.toggleAttribute('data-custom',urls.day===urls.night)
      enabled=true
      sync()
      return true
    })()
    try{return await painting}catch{dispose();return false}
  }
  function dispose(){
    disposed=true;enabled=false
    globalThis[panelKey]?.badge?.(false)
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange',schedule)
    window.removeEventListener('resize',schedule)
    detach()
    restoreCanvases(true)
    for(const url of new Set(Object.values(urls)))URL.revokeObjectURL(url)
    if(globalThis[key]===controller)delete globalThis[key]
  }
  const controller=Object.freeze({install,sync,dispose,reveal,
    configure(values){quiet=values.quiet===true;quota=values.quota===true;speed=values.speed===true;if(values.overviewAvoidance==='keep'||values.overviewAvoidance==='avoid')overviewMode=values.overviewAvoidance;sync()},
    speed(value){if(enabled&&!disposed&&speed)rate.paint(value)},
    settle(){clearTrace();for(const n of [logo,portrait])for(const a of n.getAnimations())a.cancel()},
    state:()=>({enabled,theme,connected:el.isConnected,left:logo.hidden?0:logo.offsetWidth,right:portrait.hidden?0:portrait.offsetWidth,clearedCanvases:clearedCanvases.size,overviewAvoided:lastOverviewAvoided,leftGutter:lastGutters.left,rightGutter:lastGutters.right})})
  globalThis[key]=controller
  return controller
})()
