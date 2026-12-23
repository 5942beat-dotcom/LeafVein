// Coordinates are CSS-pixel offsets from the native responsive print, not
// absolute screen positions. Screen fitting never rewrites a saved preference.
function leafLayoutModel(){
  const layers=['portrait','logo','meter'];
  const limits={x:[-4096,4096],y:[-4096,4096],size:[40,175],opacity:[5,100]};
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const blank=()=>({x:0,y:0,size:100,opacity:100,show:true});
  const defaults=()=>({v:1,protect:true,pair:true,portrait:blank(),logo:blank(),meter:blank()});
  function read(raw){
    if(!raw || raw.v!==1 || typeof raw.protect!=='boolean' || typeof raw.pair!=='boolean')return null;
    const result=defaults();
    result.protect=raw.protect;result.pair=raw.pair;
    for(const k of layers){
      const value=raw[k];
      if(typeof value?.show!=='boolean')return null;
      for(const [prop,[lo,hi]] of Object.entries(limits)){
        if(!Number.isInteger(value[prop])||value[prop]<lo||value[prop]>hi)return null;
        result[k][prop]=value[prop];
      }
      result[k].show=value.show;
    }
    return result;
  }
  function parse(text){
    if(typeof text!=='string'||text.length>1024)return null;
    try{return read(JSON.parse(text))}catch{return null}
  }
  function fit(key,raw,frame,screen,protect){
    const {w,h}=screen,{cx,cy,width,height}=frame;
    const side=key==='portrait'?'right':'left';
    const l=protect&&side==='right'?w/2+378:4;
    const r=protect&&side==='left'?w/2-378:w-4;
    const t=protect?40:5,b=h-5;
    const limit=protect?Math.floor(100*Math.min((r-l)/Math.max(1,width),(b-t)/Math.max(1,height))):175;
    const cap=clamp(limit,40,175);
    const size=Math.min(raw.size,cap);
    const hw=width*size/200,hh=height*size/200;
    const horizontal=protect?hw:Math.min(18,hw);
    const vertical=protect?hh:Math.min(18,hh);
    function bounds(start,end,center,margin){
      const a=Math.max(-4096,Math.ceil(start+margin-center)),z=Math.min(4096,Math.floor(end-margin-center));
      return a<=z?[a,z]:[0,0];
    }
    const xRange=bounds(l,r,cx,horizontal),yRange=bounds(t,b,cy,vertical);
    const x=clamp(raw.x,...xRange),y=clamp(raw.y,...yRange);
    // Once the gutter can no longer carry a recognizable silhouette or
    // seal, collapse the layer without changing the saved size.
    const minWidth=screen.compact&&key==='portrait'?64:screen.compact&&key==='logo'?28:10;
    const missing=width<minWidth||height<10||h<90||(protect&&limit<40);
    return {key,x,y,size,cap,xRange,yRange,opacity:raw.opacity,show:raw.show,missing,
      limited:!missing&&(x!==raw.x||y!==raw.y||size!==raw.size),
      left:cx+x-hw,top:cy+y-hh,width:2*hw,height:2*hh};
  }
  function solve(value,geometry){
    const result={};
    for(const key of layers)result[key]=fit(key,value[key],geometry[key],geometry,value.protect);
    const {logo,meter}=result;
    if(value.pair && logo.show && meter.show && !logo.missing && !meter.missing &&
       logo.left<meter.left+meter.width && meter.left<logo.left+logo.width){
      const [first,last]=logo.top+logo.height/2<=meter.top+meter.height/2?[logo,meter]:[meter,logo];
      const gap=Math.ceil(first.top+first.height+8-last.top);
      if(gap>0){
        const down=Math.min(gap,last.yRange[1]-last.y);
        const up=Math.min(gap-down,first.y-first.yRange[0]);
        last.y+=down;last.top+=down;first.y-=up;first.top-=up;
        meter.separated=logo.separated=!!(down||up);
      }
    }
    return result;
  }
  // Linking changes only relative motion. Size and opacity always belong to
  // the selected layer. Intersect both bounds to keep the measured gap.
  function axes(state,fitted,key){
    const a=fitted[key],other=key==='meter'?'logo':'meter';
    const pair=state.pair && key!=='portrait' && a.show && fitted[other].show && !a.missing && !fitted[other].missing;
    const keys=pair?[key,other]:[key];
    const range=axis=>{
      const min=Math.max(...keys.map(k=>fitted[k][axis+'Range'][0]-fitted[k][axis]));
      const max=Math.min(...keys.map(k=>fitted[k][axis+'Range'][1]-fitted[k][axis]));
      return [a[axis]+min,a[axis]+max];
    };
    return {keys,x:range('x'),y:range('y'),size:[40,a.cap],opacity:[5,100]};
  }
  function edit(state,fitted,key,patch){
    const next=read(state),ranges=axes(state,fitted,key),a=fitted[key];
    for(const prop of Object.keys(limits)){
      if(!Number.isFinite(patch[prop]))continue;
      const value=clamp(Math.round(patch[prop]),...ranges[prop]);
      if(prop==='x'||prop==='y'){
        for(const k of ranges.keys)next[k][prop]=fitted[k][prop]+value-a[prop];
      }else next[key][prop]=value;
    }
    return next;
  }
  return {layers,defaults,read,parse,solve,axes,edit,clamp};
}
