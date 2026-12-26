const holeSelector='[data-has-browser-hole="true"]';
const finite=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const size=n=>Math.max(0,finite(n));
const clamp=(n,max)=>Math.min(max,Math.max(0,n));
const visible=rect=>size(rect?.width)>0&&size(rect?.height)>0;

export function isBrowserHoleActive(pane){
  try{
    return pane?.dataset?.hasBrowserHole==='true'||pane?.getAttribute?.('data-has-browser-hole')==='true'||
      !!pane?.matches?.(holeSelector)||!!pane?.querySelector?.(holeSelector);
  }catch{return false}
}

// Rects share viewport coordinates. Return CSS pixels local to this pane;
// offsetWidth, when supplied, is its width before the preview transform.
export function computePaneGeometry({paneRect,composerRect,greetingRect=null,overviewRect=null,
  floatingComposer=false,minTextHalfWidth=384}={}){
  const width=size(paneRect?.width),outer=size(paneRect?.offsetWidth);
  // offsetWidth rounds to an integer even without a transform.
  const scaled=width>0&&outer>0&&Math.abs(width-outer)>.5;
  const scale=scaled?width/outer:1;
  const w=scaled?outer:width,h=size(paneRect?.height)/scale;
  const x=finite(paneRect?.left,finite(paneRect?.x)),y=finite(paneRect?.top,finite(paneRect?.y));
  function local(rect){
    if(!visible(rect))return null;
    const width=rect.width/scale,height=rect.height/scale;
    const start=(finite(rect.left,finite(rect.x,x+(w-width)*scale/2))-x)/scale;
    const viewTop=finite(rect.top,finite(rect.y,y+(h-height)*scale)),viewBottom=viewTop+rect.height;
    const l=clamp(start,w),r=clamp(start+width,w);
    const t=clamp((viewTop-y)/scale,h),b=clamp((viewBottom-y)/scale,h);
    return r>l&&b>t?{l,r,t,viewTop,viewBottom}:null;
  }
  const composer=local(composerRect),candidate=local(greetingRect),overview=local(overviewRect);
  const greeting=composer&&candidate&&candidate.viewBottom<=composer.viewTop?candidate:null;
  const home=!!greeting;
  // Fit the protected column around the union of both elements. Shift it
  // inward at a pane edge so the opposite gutter never claims text space.
  const start=Math.min(composer?.l??w,greeting?.l??w);
  const end=Math.max(composer?.r??0,greeting?.r??0);
  const half=Math.min(w/2,Math.max(size(minTextHalfWidth),(end-start)/2));
  const centre=Math.max(half,Math.min(w-half,(start+end)/2));
  const left=Math.max(0,centre-half),right=Math.max(0,w-centre-half);
  // The vertical band ends at the first fixed obstruction. A floating
  // editor overlays the wallpaper instead of shortening it.
  const band=Math.min(greeting?.t??h,floatingComposer?h:composer?.t??h);
  // A left sidebar cannot cover the right-side controls. For panels on
  // the right (including full-width trays), clear the shorter axis.
  let overviewInsetRight=0,overviewInsetBottom=0;
  if(overview&&overview.l>=w-overview.r){
    const across=w-overview.l,up=h-overview.t;
    if(across<=up)overviewInsetRight=across;
    else overviewInsetBottom=up;
  }
  // Studio's 1120px compact breakpoint leaves 176px beside a 768px column.
  const compactLeft=left<=176,compactRight=right<=176;
  const triggerTight=w<865||right-overviewInsetRight<27;
  return {w,h,scale,centre,half,left,right,band,home,compactLeft,compactRight,triggerTight,
    overviewInsetRight,overviewInsetBottom};
}

export function shouldPauseWallpaper({paneRect,composerRect,hasBrowserHole,quiet}={}){
  if(hasBrowserHole)return {paused:true,reason:'browser-hole'};
  if(quiet)return {paused:true,reason:'quiet'};
  if(!paneRect||!composerRect)return {paused:true,reason:'missing-pane'};
  if(!visible(paneRect)||!visible(composerRect))return {paused:true,reason:'zero-bounds'};
  return {paused:false,reason:'ok'};
}

// Bind a recalculation once with onSettle, or supply it to trigger(fn).
// Each pane owns its pending work, even when the scheduler is shared.
export function createSettleDebouncer({delayMs=220,schedule=setTimeout,cancel=clearTimeout,onSettle}={}){
  let pending=null,disposed=false;
  function clear(){
    const job=pending;
    pending=null;
    if(job)cancel(job.id);
    return job;
  }
  function trigger(fn=onSettle){
    if(disposed)return;
    clear();
    const job={fn};
    pending=job;
    job.id=schedule(()=>{
      if(pending!==job)return;
      pending=null;
      job.fn?.();
    },size(delayMs));
  }
  function flush(){
    const job=clear();
    job?.fn?.();
  }
  function dispose(){
    disposed=true;
    clear();
  }
  return {trigger,flush,dispose};
}
