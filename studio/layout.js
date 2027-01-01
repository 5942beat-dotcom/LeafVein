// No local API, clipboard polling or new port. Only a validated set of numbers
// and booleans can cross the PNG / storage boundary into CSS variables.
function leafWindowLayout({css,storageKey='',seed='',studio=false,desktop=null,beforeOpen=()=>{},onSave=()=>{}}){
  const model=leafLayoutModel();
  const {clamp}=model,base=model.parse(seed)||model.defaults();
  const arrival=desktop&&document[Symbol.for('leafvein.arrival.v1')];
  const host=arrival?.host||document.createElement('div');
  host.id='leafvein-layout';
  const ui=arrival?.ui||leafLayoutUI(host,css,!!desktop);
  if(arrival)arrival.adopted=true;
  const {root,get,dialog,trigger,header,panel,field,frames,tabs,numbers,sliders}=ui;
  let saved=base,live,main,geo,fit,frame=0,selected='portrait',focusBefore=null,placing=null;
  let moving=null,editing=null,external=false,disposed=false;
  let undo=[],redo=[];
  const events=new AbortController();
  const watch=(target,event,fn,capture=false)=>target.addEventListener(event,fn,{capture,signal:events.signal});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const px=n=>n+'px';
  // Keep the artwork and its inherited variables out of the conversation tree.
  const print=studio?document.getElementById('leafvein-print'):document.createElement('div');
  if(!studio)print.id='leafvein-print';
  const measured=new WeakMap();
  const put=(node,k,val,fallback)=>{
    if(val===fallback)val='';
    if(node.style.getPropertyValue(k)!==val)node.style.setProperty(k,val);
  };
  const bounds=(node,left,top)=>{
    node.style.left=px(Math.round(left));node.style.top=px(Math.round(top));
  };
  const setPressed=(node,on)=>node.setAttribute('aria-pressed',String(on));
  const settings=desktop?leafSettings(ui,desktop,{watch,enable,queue,arrival,print,storageKey,base}):null;
  function readSaved(){
    try{return model.parse(localStorage.getItem(storageKey))||base}catch{return base}
  }
  if(storageKey)saved=readSaved();
  live=saved;
  const paper=document.createElement('div');
  paper.className='lv-paper';
  paper.setAttribute('aria-hidden','true');
  let reading=false;
  // The shell also owns preview tabs. Keep the print, settings and editor in
  // the same coordinates as the conversation rather than the full workspace.
  function conversation(root,activating){
    if(studio)return root;
    const surfaces=root.querySelectorAll('[data-ds-part="thread"],[data-ds-part="home"]');
    if(surfaces.length===1)return surfaces[0];
    for(const node of surfaces){
      if(node.clientWidth&&node.clientHeight)return node;
    }
    if(surfaces.length)return surfaces[0]; // Observe a page that is still being laid out.
    // The composer can mount before the scroll area. Its first full-width
    // ancestor on the left is a better boundary than the input itself.
    // A loading shell has no real boundary yet. Leave the previous gutters
    // in place until the scroller mounts or the normal editor pass runs.
    if(activating)return null;
    const editor=root.querySelector('[data-ds-part="composer"]:not([data-app-shell-active-page="false"] *)');
    if(!editor)return null;
    const edge=root.getBoundingClientRect().left+root.clientLeft;
    for(let n=editor.parentElement;n&&n!==root;n=n.parentElement){
      if(n.clientWidth&&Math.abs(n.getBoundingClientRect().left-edge)<2)return n;
    }
    return null;
  }
  function place({left,top,w,h,scale,compact,paperTop}){
    put(print,'left',px(left));put(print,'top',px(top));
    put(print,'width',px(w));put(print,'height',px(h));
    put(print,'transform',scale===1?'':'scale('+scale+')');
    print.toggleAttribute('data-lv-compact',compact);
    if(pane?.dataset.dsPart==='thread'){
      reading=true;
      if(paperTop!=null)put(paper,'top',px(paperTop));
    }else if(pane?.dataset.dsPart==='home')reading=false;
    if(!reading)paper.remove();
    else if(paper.parentElement!==print)print.append(paper);
  }
  function measure(){
    const width=main.clientWidth,h=main.clientHeight,rect=main.getBoundingClientRect();
    const outer=main.offsetWidth;
    const scale=outer&&Math.abs(rect.width-outer)>.5?rect.width/outer:1;
    const origin=rect.left+main.clientLeft*scale,top=rect.top+main.clientTop*scale;
    const area=pane?.getBoundingClientRect();
    const inset=n=>n<2?0:Math.min(width,Math.round(n));
    // A detached or hidden scroll area reports a zero rectangle between
    // routes. Keep the last valid gutters until its replacement lays out.
    const valid=!studio&&area?.width&&scale;
    const start=valid?inset((area.left-origin)/scale):geo?.start??0;
    const end=valid?inset(width-(area.right-origin)/scale):geo?.end??0;
    const w=Math.max(0,width-start-end),left=origin+start*scale;
    const compact=!studio&&(w<=1120||matchMedia('(max-width:1440px)').matches);
    const paperTop=valid?Math.max(0,(area.top-top)/scale):null;
    const areaBox={left,top,w,h,scale,start,end,compact,paperTop};
    // Dot's responsive transcript can be wider than the Codex column.
    // Reserve the actual column, including its horizontal offset and padding.
    if(valid&&pane.matches('.messages-scroll')){
      const column=pane.querySelector('.message-list')?.getBoundingClientRect();
      if(column?.width){
        areaBox.leftEnd=Math.max(0,(column.left-left)/scale-8);
        areaBox.rightStart=Math.min(w,(column.right-left)/scale+8);
      }
    }
    if(!studio)place(areaBox);
    const num=n=>parseFloat(n)||0;
    function strip(name){
      const style=getComputedStyle(print,name);
      const width=num(style.width),height=num(style.height);
      return {width,height,x:name==='::before'?num(style.left):w-width-num(style.right),
        y:num(style.top)+num(style.marginTop)-height/2};
    }
    const a=strip('::before'),b=strip('::after');
    const logo=compact?
      {cx:a.x+a.width/2,cy:a.y+a.height/2,width:a.width*.93,height:a.height*.94}:
      {cx:a.x+a.width*.435,cy:a.y+a.height*.0925,width:a.width*.63,height:a.height*.095};
    const portrait={cx:b.x+b.width/2,cy:b.y+b.height/2,width:b.width*.96,height:b.height*(compact?.97:.92)};
    const node=print.querySelector(':scope > .rl09-usage');
    const stats=node?.querySelector('.rl09-stats');
    const meter={cx:0,cy:0,width:0,height:0};
    if(stats&&stats.offsetWidth&&node.offsetWidth){
      const s=getComputedStyle(node),pad=getComputedStyle(stats);
      meter.width=num(pad.width);meter.height=num(pad.height);
      meter.cx=num(s.left)+num(pad.left)+meter.width/2;
      meter.cy=num(s.top)+num(s.marginTop)-(compact?0:num(s.height)/2)+num(pad.top)+meter.height/2;
    }
    return {...areaBox,logo,portrait,meter};
  }
  function syncAppearance(){
    const dark=studio?main.closest('.projection')?.dataset.tone==='dark':document.documentElement.dataset.dreamShell==='dark';
    if(host.hasAttribute('data-dark')!==dark)host.toggleAttribute('data-dark',dark);
    settings?.syncTone?.();
  }
  function positionPanel(){
    const gap=10;
    const compact=studio&&geo.w*geo.scale<800;
    const free=innerWidth-geo.left-geo.w*geo.scale-2*gap;
    const right=compact&&free>=292;
    const below=compact&&!right;
    const bottom=geo.top+geo.h*geo.scale+gap;
    panel.style.width=right?px(Math.min(352,Math.floor(free))):'';
    panel.style.maxHeight=below?px(Math.max(Math.min(innerHeight-20,230),innerHeight-bottom-gap)):'';
    const W=panel.offsetWidth,H=panel.offsetHeight;
    const x=placing?.x??(right?innerWidth-W-gap:below?(innerWidth-W)/2:geo.left+(geo.w*geo.scale-W)/2);
    const y=placing?.y??(below?bottom:geo.top+(geo.h*geo.scale-H)/2);
    bounds(panel,clamp(x,gap,Math.max(gap,innerWidth-W-gap)),clamp(y,gap,Math.max(gap,innerHeight-H-gap)));
  }
  function hint(text,warn=false){
    ui.hint.classList.toggle('warning',warn);
    if(ui.help.textContent!==text)ui.help.textContent=text;
  }
  function renderTools(){
    const active=fit[selected],ranges=model.axes(live,fit,selected);
    const {scale,left,top,w,h}=geo;
    for(const [i,line] of ui.guide.entries()){
      line.hidden=!live.protect||w<818;
      bounds(line,left+(w/2+(i?378:-378))*scale,top);
      line.style.height=px(h*scale);
    }
    for(const k of model.layers){
      const box=fit[k],n=frames[k],focus=k===selected;
      const on=box.show&&!box.missing;
      n.hidden=!on;
      if(on){
        // Keep the resize handles clear of both remaining percentages.
        const pad=k==='meter'?7:0;
        bounds(n,left+scale*box.left-pad,top+scale*box.top-pad);
        n.style.width=px(box.width*scale+2*pad);n.style.height=px(box.height*scale+2*pad);
        n.toggleAttribute('data-active',focus);
        n.toggleAttribute('data-inside',top+scale*box.top<32);
        n.toggleAttribute('data-below',k==='meter'&&box.top>=fit.logo.top&&
          top+scale*(box.top+box.height)+pad+32<innerHeight);
        n.querySelector('.title span').textContent=box.size+'%';
        setPressed(n,focus);
      }
      setPressed(tabs[k],focus);
      tabs[k].classList.toggle('muted',!on);
    }
    ui.eye(active.show);
    field.disabled=active.missing||!active.show;
    get('visible').disabled=active.missing;
    get('pair').checked=live.pair;
    get('pair').disabled=fit.meter.missing||fit.logo.missing||!fit.logo.show||!fit.meter.show;
    get('protect').checked=live.protect;
    get('center').disabled=!active.x&&!active.y;
    get('undo').disabled=!undo.length;
    get('redo').disabled=!redo.length;
    for(const [prop,input] of Object.entries(numbers)){
      const [min,max]=ranges[prop];
      const value=active.missing?live[selected][prop]:active[prop];
      input.min=min;input.max=max;
      if(root.activeElement!==input||!editing)input.value=value;
      const slider=sliders[prop];
      if(slider){
        slider.min=min;slider.max=max;slider.value=value;
        slider.style.setProperty('--pct',(max>min?(value-min)*100/(max-min):0)+'%');
      }
    }
    if(external)hint('另一窗口刚保存了布局。取消可载入它，保存会用当前调整覆盖它。',true);
    else if(selected==='meter'&&!print.querySelector(':scope > .rl09-usage:not([hidden])')){
      hint(studio?'先在工坊里打开“预览额度面板”，再调整额度。':'请先在叶脉设置中打开剩余额度或输出速度。',true);
    }else if(active.missing)hint('这里留给装饰的空间不够。试试放宽窗口，或收起侧栏。',true);
    else if(!active.show)hint('这一层已隐藏。点右上方的眼睛图标可重新显示。');
    else if(!live.protect)hint('正文保护已关闭。装饰可以移到文字下方，点“位置归零”可移回原处。',true);
    else if(active.limited)hint('已按窗口可用空间调整位置或大小。拉宽窗口可腾出更多空间。');
    else if(active.separated)hint('已为标志和数据留出间隔。关闭联动后可以单独排列。');
    else if(selected!=='portrait'&&ranges.keys.length===2)hint('移动时两层保持间距。调节大小或不透明度只影响选中的一层。');
    else hint('拖动图框或拉动四角。选中后可用方向键微调，按住 Shift 一次移动 10 像素。');
    positionPanel();
  }
  function paint(){
    if(!main?.isConnected||!geo)return;
    fit=model.solve(live,geo);
    for(const k of model.layers){
      const v=fit[k],p='--lv-'+k+'-';
      put(print,p+'x',px(v.x),'0px');put(print,p+'y',px(v.y),'0px');put(print,p+'s',String(v.size/100),'1');
      put(print,p+'a',v.show&&!v.missing&&!settings?.quiet()?String(v.opacity/100):'0','1');
    }
    desktop?.metrics?.setVisible(fit.meter.show&&!fit.meter.missing&&fit.meter.opacity>0&&!settings?.quiet());
    settings?.gauge.place(geo,fit.meter,dialog.open||settings.quiet());
    settings?.whispers?.place(geo,fit.portrait);
    if(dialog.open)renderTools();
  }
  function update(){
    if(!main?.isConnected)return;
    geo=measure();
    if(!studio&&pane&&geo.paperTop!=null&&geo.w&&geo.h)measured.set(pane,geo);
    present();
  }
  function present(){
    syncAppearance();
    const wasHidden=trigger.hidden;
    trigger.hidden=studio||!geo.w||!geo.h||dialog.open;
    positionControls();
    if(geo.w&&geo.h)paint();
    else {settings?.whispers?.place(null);settings?.gauge.place(null)}
    if(wasHidden&&!trigger.hidden)settings?.start();
  }
  function positionControls(){
    settings?.position(geo,geo.w<800?watchedEditor?.getBoundingClientRect():null);
  }
  function queue(){
    if(!frame&&!disposed)frame=requestAnimationFrame(()=>{frame=0;update()});
  }
  // ResizeObserver already runs before paint. Deferring this by a frame leaves
  // the old decorations on top of the text while dragging the splitter.
  const sizeWatcher=new ResizeObserver(studio?queue:entries=>{
    // Typing can grow the composer without resizing its pane. Only its tab
    // can move in that case, and only if the side gutter is too narrow.
    if(entries.length===1&&entries[0].target===watchedEditor){
      if(geo?.w<800&&main?.isConnected)positionControls();
    }else update();
    settings?.motionFeedback.fadeThread(pane);
  });
  let watchedStats=null,pane=null,threadPage=null,watchedEditor=null;
  function mount(threadHint,{restoring=false,started,composer}={}){
    if(disposed||!document.body)return;
    const next=document.querySelector('main[data-ds-part="main"]');
    if(!next){
      sizeWatcher.disconnect();main=pane=watchedStats=threadPage=watchedEditor=null;
      if(!studio)print.remove();
      desktop?.metrics?.mount(null);
      trigger.hidden=true;settings?.greeting.mount(null);settings?.gauge.place(null);settings?.suspend(true);return;
    }
    const lane=!studio&&threadHint&&next.contains(threadHint)?threadHint:conversation(next,started!=null);
    settings?.greeting.mount(next);
    // The renderer already knows the active composer. On a page flip its
    // replacement is resolved by the next coalesced pass. No need to walk
    // the hidden histories for an editor still marked on the outgoing page.
    const previous=watchedEditor&&next.contains(watchedEditor)&&
      !watchedEditor.closest('[data-app-shell-active-page="false"]')?watchedEditor:null;
    const editor=studio?null:started!=null?previous:composer!==undefined?composer:
      next.querySelector('[data-ds-part="composer"]:not([data-app-shell-active-page="false"] *)');
    desktop?.metrics?.mount(print);
    const stats=print.querySelector(':scope > .rl09-usage > .rl09-stats');
    const changed=next!==main||pane!==lane||watchedStats!==stats||
      !host.isConnected||!print.isConnected;
    if(!host.isConnected)document.body.append(host);
    if(changed){
      // Cached local threads can share the same main. Their page wrapper
      // survives scroll-area replacement and changes on actual navigation.
      const thread=lane?.dataset.dsPart==='thread';
      const page=thread?lane.closest('[data-app-shell-active-page]'):null;
      // The shell can evict the outgoing page in the same commit as the
      // switch. A trusted row activation confirms that navigation, but a
      // replacement scroller on the same page still isn't a switch.
      const requested=settings?.motionFeedback.requested();
      const switched=thread&&main&&((main!==next&&(main.isConnected||requested))||
        (threadPage&&page&&page!==threadPage&&(threadPage.isConnected||requested)));
      if(pane!==lane)settings?.motionFeedback.clearBody();
      threadPage=page;
      if(!print.isConnected&&!studio)document.body.append(print);
      main=next;pane=lane;watchedStats=stats;watchedEditor=editor;
      sizeWatcher.disconnect();sizeWatcher.observe(main);
      if(pane&&pane!==main)sizeWatcher.observe(pane);
      if(editor&&editor!==pane)sizeWatcher.observe(editor,{box:'border-box'});
      // Changing pane width resizes the meter itself. Its live data updates
      // request a refresh directly, so it need not feed back into this observer.
      if(studio&&stats)sizeWatcher.observe(stats);
      // Only a retained pane has known margins. Its new observation corrects
      // a resize while hidden before paint, without forcing the app to lay
      // out a whole conversation in the page-change mutation callback.
      const last=!studio&&!dialog.open&&measured.get(pane);
      if(last){
        geo=last;place(geo);present();
      }else if(started==null||!geo||dialog.open||(lane&&!thread))update();
      // A new thread or loading shell receives its first ResizeObserver callback
      // before paint. Reading dimensions here would force an extra layout
      // in the middle of the host's virtual-list mount.
      if(switched&&!restoring)settings?.motionFeedback.switched(lane,started);
      desktop?.metrics?.routeChanged();
    }else{
      // A late editor should not reset the pane observation or force the
      // just-mounted history through another measurement and paint.
      if(editor!==watchedEditor){
        if(watchedEditor&&watchedEditor!==pane&&watchedEditor!==main)sizeWatcher.unobserve(watchedEditor);
        watchedEditor=editor;
        if(editor&&editor!==pane&&editor!==main)sizeWatcher.observe(editor,{box:'border-box'});
        else if(geo?.w<800)positionControls();
        desktop?.metrics?.routeChanged();
      }
      syncAppearance();
    }
    settings?.start();
  }
  function remember(prev){
    if(same(prev,live))return;
    undo.push(prev);if(undo.length>50)undo.shift();redo=[];
  }
  function commitEdit(){
    if(!editing)return;
    remember(editing.before);editing=null;
    if(dialog.open)renderTools();
  }
  function replace(next){
    const prev=live;live=next;remember(prev);paint();
  }
  function rewind(forward){
    commitEdit();
    const source=forward?redo:undo,target=forward?undo:redo;
    if(!source.length)return;
    target.push(live);live=source.pop();paint();
  }
  function choose(key){
    commitEdit();selected=key;paint();
  }
  function enable(){
    if(disposed||dialog.open)return;
    settings?.beforeLayout();beforeOpen();mount();update();
    if(!main?.isConnected||!geo?.w||!geo?.h)return;
    if(storageKey)saved=readSaved();
    live=saved;focusBefore=root.activeElement||document.activeElement;placing=null;
    undo=[];redo=[];moving=null;editing=null;external=false;
    host.setAttribute('data-editing','');
    dialog.showModal();update();tabs[selected].focus({preventScroll:true});
  }
  function close(save){
    if(!dialog.open)return;
    if(save){
      commitEdit();
      if(storageKey)try{
        const value=JSON.stringify(live);
        localStorage.setItem(storageKey,value);
        if(localStorage.getItem(storageKey)!==value)throw Error();
      }catch{hint('当前窗口无法保存设置。你可以继续调整，或取消这次修改。',true);return}
      saved=live;
    }else live=saved;
    moving=null;editing=null;external=false;
    dialog.close();host.removeAttribute('data-editing');update();
    if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
    if(save)onSave();
  }
  for(const k of model.layers){
    tabs[k].onclick=()=>{choose(k);if(!frames[k].hidden)frames[k].focus({preventScroll:true})};
  }
  function nudge(dx,dy){
    const a=fit[selected];
    if(a.missing||!a.show)return;
    const change={};if(dx)change.x=a.x+dx;if(dy)change.y=a.y+dy;
    replace(model.edit(live,fit,selected,change));
    warnIfLimited(change);
  }
  function warnIfLimited(change){
    const bounds=model.axes(live,fit,selected);
    if(!Object.entries(change).some(([name,n])=>Math.round(n)<bounds[name][0]||Math.round(n)>bounds[name][1]))return;
    if(live.protect&&change.opacity===undefined&&!(change.size<40)){
      hint('已到正文保护线或窗口边缘。可先缩小图层，或关闭正文保护。',true);
    }else hint('到达可调范围的边界了。',true);
  }
  function beginMove(event,key){
    if(moving||event.button!==0||!event.isPrimary)return;
    if(!key && event.target.closest('button'))return;
    event.preventDefault();
    commitEdit();
    const target=key?frames[key]:header;
    if(key){choose(key);target.focus({preventScroll:true})}
    const pin=event.target.closest('.handle');
    const pr=panel.getBoundingClientRect();
    moving={key,target,before:live,fitted:fit,pointer:event.pointerId,sx:event.clientX,sy:event.clientY,
      panel:{x:pr.left,y:pr.top},corner:pin?Number(pin.dataset.i):null,scale:geo.scale||1};
    target.setPointerCapture(event.pointerId);
  }
  function drag(event){
    const m=moving;
    if(!m||event.pointerId!==m.pointer)return;
    const x=event.clientX-m.sx,y=event.clientY-m.sy;
    if(!m.key){placing={x:m.panel.x+x,y:m.panel.y+y};positionPanel();return}
    const a=m.fitted[m.key],dx=x/m.scale,dy=y/m.scale;
    const snap=n=>!event.altKey&&Math.abs(n)<3?0:n;
    const change={};
    if(m.corner===null){
      if(Math.abs(dx)>.5)change.x=snap(a.x+dx);
      if(Math.abs(dy)>.5)change.y=snap(a.y+dy);
    }else{
      // Project pointer motion onto the diagonal. The opposite axes always
      // scale by the same factor, including on a scaled workbench preview.
      const u=a.width*(m.corner%2?1:-1)/2,v=a.height*(m.corner>1?1:-1)/2;
      const next=a.size*(1+(dx*u+dy*v)/(u*u+v*v));
      change.size=!event.altKey&&Math.abs(next-100)<2?100:next;
    }
    live=model.edit(m.before,m.fitted,m.key,change);paint();
    warnIfLimited(change);
  }
  function endMove(event,cancel=false){
    if(!moving||event.pointerId!==moving.pointer)return;
    const m=moving;moving=null;
    if(m.key){
      if(cancel)live=m.before;else remember(m.before);
    }else if(cancel)placing=m.panel;
    if(m.target.hasPointerCapture(m.pointer))m.target.releasePointerCapture(m.pointer);
    paint();
  }
  header.onpointerdown=e=>beginMove(e,null);
  for(const k of model.layers)frames[k].onpointerdown=e=>beginMove(e,k);
  dialog.onpointermove=drag;
  dialog.onpointerup=e=>endMove(e);
  dialog.onpointercancel=e=>endMove(e,true);
  dialog.onlostpointercapture=e=>endMove(e,true);
  for(const input of [...Object.values(numbers),...Object.values(sliders)]){
    const k=input.dataset.prop;
    input.oninput=()=>{
      if(!editing)editing={before:live,fit,key:selected};
      if(!Number.isFinite(input.valueAsNumber)){live=editing.before;paint();return}
      live=model.edit(editing.before,editing.fit,editing.key,{[k]:input.valueAsNumber});
      paint();
      warnIfLimited({[k]:input.valueAsNumber});
    };
    input.onchange=commitEdit;
    input.onblur=commitEdit;
    if(input.type==='number')input.onfocus=()=>input.select();
  }
  get('undo').onclick=()=>rewind(false);get('redo').onclick=()=>rewind(true);
  get('center').onclick=()=>replace(model.edit(live,fit,selected,{x:0,y:0}));
  get('visible').onclick=()=>{
    const value=model.read(live);value[selected].show=!value[selected].show;replace(value);
  };
  for(const k of ['pair','protect'])get(k).onchange=()=>replace({...live,[k]:get(k).checked});
  get('reset').onclick=()=>replace(model.defaults());
  get('save').onclick=()=>close(true);
  get('cancel').onclick=get('close').onclick=()=>close(false);
  dialog.oncancel=e=>{e.preventDefault();close(false)};
  function keys(e){
    if(e.isComposing||e.defaultPrevented)return;
    const cmd=e.ctrlKey||e.metaKey,ctrlL=e.ctrlKey&&e.altKey&&!e.shiftKey&&e.code==='KeyL';
    if(!dialog.open){
      if(!ctrlL||e.repeat||!main?.isConnected||document.querySelector('dialog[open]'))return;
      e.preventDefault();e.stopImmediatePropagation();enable();return;
    }
    const input=root.activeElement?.tagName==='INPUT'?root.activeElement:null;
    const arrows={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]};
    if(e.key==='Escape'||ctrlL){
      if(!e.repeat)close(false);
    }else if(cmd&&e.key==='Enter')close(true);
    else if(cmd&&['KeyZ','KeyY'].includes(e.code)&&!(editing&&input?.type==='number')){
      rewind(e.shiftKey||e.code==='KeyY');
    }else if(input?.type==='number'&&e.key==='Enter'){
      commitEdit();input.blur();
    }else if(!input&&Object.hasOwn(arrows,e.key)&&!cmd&&!e.altKey){
      if(root.activeElement?.classList.contains('target'))choose(root.activeElement.dataset.key);
      const [x,y]=arrows[e.key],n=e.shiftKey?10:1;nudge(x*n,y*n);
    }else if((e.key===' '||e.key==='Enter')&&root.activeElement?.classList.contains('target')){
      choose(root.activeElement.dataset.key);
    }else{
      // Keep native Tab, number, slider and button handling inside the editor.
      // Host keyboard shortcuts must not act on the conversation underneath.
      return;
    }
    e.preventDefault();e.stopImmediatePropagation();
  }
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  watch(window,'keydown',keys,true);
  watch(window,'resize',queue);
  watch(window,'scroll',()=>{if(studio&&dialog.open)queue()},true);
  if(storageKey)watch(window,'storage',e=>{
    if(e.key!==storageKey)return;
    saved=readSaved();
    if(dialog.open)external=true;else live=saved;
    paint();
  });
  function remove(){
    if(disposed)return;
    disposed=true;
    settings?.remove();
    if(dialog.open)dialog.close();
    events.abort();sizeWatcher.disconnect();cancelAnimationFrame(frame);
    if(!studio)print.remove();
    else for(const k of model.layers)for(const v of ['x','y','s','a'])print.style.removeProperty('--lv-'+k+'-'+v);
    arrival?.release();
    host.remove();main=null;
  }
  return {
    waiting:settings?.motionFeedback.opening,selecting:settings?.motionFeedback.selecting,
    departed:settings?.motionFeedback.departed,
    print,mount,remove,syncAppearance,open:enable,refresh:queue,opening:settings?.opening,
    serialize:()=>same(saved,model.defaults())?'':JSON.stringify(saved),
    snapshot:()=>model.read(saved),
    load(value){
      const config=value===undefined?model.defaults():model.read(value);
      if(!config)throw Error('工程中的布局参数有误。');
      if(dialog.open)close(false);
      live=saved=config;update();
    }
  };
}
