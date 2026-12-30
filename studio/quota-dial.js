function leafMeterSvg(parent,tag,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  parent.append(el);return el;
}

function leafQuotaPoint(r,percent){
  const angle=(percent*2.72-136)*Math.PI/180;
  return [85+r*Math.sin(angle),83-r*Math.cos(angle)];
}

function leafQuotaArc(r,percent){
  const xy=p=>leafQuotaPoint(r,p).map(n=>n.toFixed(3)).join(' ');
  return 'M'+xy(0)+'A'+r+' '+r+' 0 '+(percent*2.72>180?1:0)+' 1 '+xy(percent);
}

// The picker illustrates shapes only. It works with quota access off and
// never requests a reading or writes a display permission.
function leafQuotaPreview(button,style){
  const face=leafMeterSvg(button,'svg',{viewBox:'0 0 170 146',class:'lv-gauge-example','aria-hidden':'true',focusable:'false'});
  button.prepend(face);
  const bar=style==='bar',cells=style==='cells';
  for(const [i,level] of [72,44].entries()){
    const radius=i?49:68;
    const path=amount=>bar?'M5 '+(i?98:48)+'h'+(amount*1.6):leafQuotaArc(radius,amount);
    const stroke=bar?20:i?10:12;
    const attrs={'stroke-width':stroke};
    if(cells||bar)attrs['stroke-dasharray']='3.05 .95';
    leafMeterSvg(face,'path',{...attrs,d:path(100),pathLength:100,class:'back'});
    leafMeterSvg(face,'path',{...attrs,d:path(level),pathLength:level,class:i?'week':'five'});
    if(style==='dial'){
      const [cx,cy]=leafQuotaPoint(radius,level);
      leafMeterSvg(face,'circle',{cx,cy,r:6.2,'stroke-width':4,class:i?'week':'five'});
    }
  }
}

// Three presentations of the same validated rows. SVG is decorative; the native
// readouts remain the only source for the labels, reset times and accessibility.
function leafQuotaDial(host,group,items){
  const svg=leafMeterSvg;
  const face=svg(group,'svg',{viewBox:'0 0 170 146',class:'rl09-dial','aria-hidden':'true',fill:'none'});
  group.prepend(face);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const defs=svg(face,'defs',{});
  const point=leafQuotaPoint;
  const xy=(r,v)=>point(r,v).map(n=>n.toFixed(3)).join(' ');
  svg(face,'path',{class:'ticks',d:Array.from({length:61},(_,i)=>
    'M'+xy(80,i*5/3)+'L'+xy(i%5?77.7:74.6,i*5/3)).join('')});
  const center=svg(face,'text',{class:'reading',x:85,y:86});
  const unit=svg(face,'text',{class:'period',x:85,y:104});
  const bands=items.map(({key},i)=>{
    const r=i?52:66,id='lv-quota-cells-'+key;
    const d=leafQuotaArc(r,100);
    const mask=svg(defs,'mask',{id,maskUnits:'userSpaceOnUse',x:0,y:0,width:170,height:146,'mask-type':'alpha'});
    svg(mask,'path',{d,stroke:'white','stroke-width':16,pathLength:100,'stroke-dasharray':'3.2 0.8',fill:'none'});
    const band=svg(face,'g',{class:'band '+key});
    const arc=svg(band,'g',{});
    svg(arc,'path',{d,class:'track'});
    const ink=svg(arc,'path',{d,class:'ink',pathLength:100,'stroke-dasharray':'100 100'});
    const dot=svg(band,'circle',{class:'target'});
    return {r,id,band,arc,ink,dot};
  });
  let style='cells';
  host.dataset.gauge=style;
  function draw(fresh=false){
    const cells=style==='cells';
    const end=p=>cells?Math.floor(p/4)*4+(p%4)*.8:p;
    const [five,week]=items;
    // A valid 5-hour reading, including zero, always takes priority.
    const main=five.amount===null&&week.amount!==null?1:0;
    const animate=style!=='bar'&&!reduced.matches&&!document.hidden&&face.isConnected&&!group.hidden;
    items.forEach(({row,amount,value,note},i)=>{
      const b=bands[i],blank=amount===null;
      const tone=row.dataset.tone;
      b.band.dataset.tone=tone;
      if(i===main){
        const reading=value.textContent,period=i?'每周':'5 小时';
        center.textContent=reading;
        unit.textContent=blank?note.textContent:period+(amount===0?'已用尽':'剩余');
        face.dataset.tone=tone;
        center.style.fontSize=reading.length>=6?'18px':reading.length===5?'21px':'25px';
      }
      if(cells&&!blank)b.arc.setAttribute('mask','url(#'+b.id+')');
      else b.arc.removeAttribute('mask');
      if(!fresh&&amount===b.previous)return;
      const first=fresh||b.previous==null;
      const from=end(first?0:b.previous),to=end(amount??0);
      b.ink.getAnimations().forEach(a=>a.cancel());
      b.dot.getAnimations().forEach(a=>a.cancel());
      b.ink.style.strokeDashoffset=String(100-to);
      const [x,y]=point(b.r,to);
      b.dot.setAttribute('cx',x);b.dot.setAttribute('cy',y);
      b.dot.setAttribute('r',cells?1.45:i?3:4);
      b.dot.style.display=amount>0&&(!cells||amount<1)?'':'none';
      if(animate&&!blank&&from!==to){
        const timing={duration:first?320:180,easing:'ease-out'};
        b.ink.animate([{strokeDashoffset:100-from},{strokeDashoffset:100-to}],timing);
        if(b.dot.style.display!=='none')b.dot.animate([{opacity:0,offset:.8},{opacity:1}],timing);
      }
      b.previous=amount;
    });
  }
  return {draw,set(value){
    if(!['cells','dial','bar'].includes(value)||style===value)return;
    host.dataset.gauge=style=value;draw(true);
  }};
}

// The print is behind the app. Only the visible, protected left margin gets
// interactive controls in the shadow host. Settings also work in split panes.
function leafQuotaOptions({ui,panel,metrics,quota,print,watch,queue,syncSaved}){
  const {el,button,root}=ui;
  const key='leafvein.gauge.v1';
  const styles=[['cells','分格环'],['dial','连续环'],['bar','原版条形']];
  const row=el('div',panel,'lv-gauge-setting');
  el('div',row,'lv-gauge-label','额度样式');
  const tabs=el('div',row,'lv-gauge-choices');
  const rail=el('div',root,'lv-gauge-rail');rail.hidden=true;
  let current,stored=true;
  for(const group of [tabs,rail]){
    group.setAttribute('role','group');
    group.setAttribute('aria-label','额度样式');
    for(const [value,title] of styles){
      const control=button(group,(group===tabs?'gauge-':'rail-')+value,group===rail&&value==='bar'?'条形':title);
      if(group===tabs)leafQuotaPreview(control,value);
      control.dataset.style=value;
      control.title=title;
      control.onclick=()=>{
        if(current===value&&stored)return;
        try{localStorage.setItem(key,value);stored=localStorage.getItem(key)===value}catch{stored=false}
        apply(value);syncSaved();queue();
      };
    }
  }
  function apply(value){
    current=styles.some(([v])=>v===value)?value:'cells';
    for(const group of [tabs,rail])for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.style===current));
    metrics?.setGauge(current);
  }
  function load(){
    let value;
    try{value=localStorage.getItem(key)}catch{}
    stored=true;apply(value);
  }
  load();
  watch(window,'storage',e=>{if(e.key===key||e.key===null){load();syncSaved();queue()}});
  // The quota artwork is click-through. Check its bounds without installing
  // a transparent mouse target over the conversation, speed or timer.
  let zone=null,x,y;
  function hide(){if(!rail.hidden)rail.hidden=true}
  function inside(){
    return x>=zone.left&&x<zone.right&&y>=(rail.hidden?zone.entry:zone.top)&&y<zone.bottom;
  }
  watch(window,'pointermove',e=>{
    if(!zone)return;
    x=e.clientX;y=e.clientY;
    if(e.pointerType==='touch'||!inside())return hide();
    if(rail.hidden&&!e.buttons&&!root.querySelector('dialog[open]')&&!document.querySelector('dialog:modal')){
      rail.hidden=false;
    }
  },true);
  watch(window,'pointerout',e=>{if(!e.relatedTarget)hide()},true);
  watch(window,'pointercancel',hide,true);
  watch(window,'blur',hide);
  watch(root,'focusin',e=>{if(e.target.closest('dialog[open]'))hide()});
  function place(geo,box,blocked){
    if(!geo||!box||blocked||!quota.checked||!box.show||box.missing||box.opacity<=0||
       geo.meter.width<124||box.width<116||box.left<2||box.top<35||box.left+box.width>geo.w/2-370){
      zone=null;hide();return;
    }
    const group=print.querySelector('.rl09-quota');
    const factor=geo.scale*box.size/100;
    const left=geo.left+geo.scale*box.left,top=geo.top+geo.scale*box.top;
    // The reserved strip joins the hit area only after entering the reading.
    // Cache client coordinates on layout changes, never reflow on pointer moves.
    const inset=group?parseFloat(getComputedStyle(group).paddingTop):0;
    if(!inset||!group.offsetHeight){zone=null;hide();return}
    zone={left,top,right:left+geo.meter.width*factor,entry:top+inset*factor,bottom:top+group.offsetHeight*factor};
    if(!rail.hidden&&!inside())hide();
    rail.style.left=left+'px';
    rail.style.top=top+'px';
    rail.style.width=geo.meter.width+'px';
    rail.style.transform='scale('+factor+')';
    rail.style.opacity=String(box.opacity/100);
  }
  return {place,stored:()=>stored};
}
