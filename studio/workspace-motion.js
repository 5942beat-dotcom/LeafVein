// The light follows navigation intent. Only a confirmed pane can fade, and
// only at its first pre-paint size observation, after host scroll restoration.
function leafThreadMotion({watch,track,localTrack,head,enabled}){
  let sweep=null,fromRow=false,rapidClick=false,last=-Infinity,pending=null;
  const fades=new Set();
  const burstGap=220;
  function clearBody(){
    pending=null;
    for(const animation of fades)animation.cancel();
    fades.clear();
  }
  function stopSweep(){
    clearBody();sweep?.cancel();sweep=null;fromRow=rapidClick=false;last=-Infinity;
  }
  function sweepLine(sample=false){
    if(!enabled(sample)||!track.animate||sweep?.playState==='running')return;
    // Only a deliberate preview needs to check whether the menu covers the seam.
    const covered=sample&&head.getBoundingClientRect().top<track.getBoundingClientRect().bottom;
    const ray=(covered?localTrack:track).firstElementChild;
    const end=covered?head.clientWidth+'px':track.style.width;
    if(!end||end==='0px')return;
    sweep=ray.animate([
      {transform:'translateX(calc(-100% - 20px))',opacity:0},
      {opacity:1,offset:.14},
      {opacity:1,offset:.69},
      {transform:'translateX('+end+')',opacity:0}
    ],{duration:560,easing:'cubic-bezier(.25,.1,.36,1)'});
  }
  const threadRow='[data-app-action-sidebar-thread-row]';
  watch(window,'click',e=>{
    if(!e.isTrusted||!enabled(false))return;
    const waiting=fromRow;
    fromRow=false;
    if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const row=e.target?.closest?.(threadRow);
    if(!row||row.getAttribute('data-app-action-sidebar-thread-active')==='true'||
       e.target.closest('button,a,input,select,textarea,[role="button"],[contenteditable="true"],'+threadRow)!==row)return;
    clearBody();
    // Multiple row clicks may arrive before the shell publishes a single
    // page. Do not treat that late activation as the first ordinary switch.
    rapidClick=waiting||performance.now()-last<burstGap;
    fromRow=true;sweepLine();
  },true);
  watch(window,'keydown',()=>{fromRow=false},true);
  watch(window,'blur',stopSweep);
  watch(window,'pagehide',stopSweep);
  function switched(lane,started){
    clearBody();
    if(!enabled(false)){stopSweep();return}
    const now=performance.now();
    if(!fromRow)sweepLine();
    if(!(fromRow&&rapidClick)&&now-last>=burstGap)pending={lane,started:started??now};
    fromRow=rapidClick=false;
    last=now;
  }
  const message='[data-message-author-role],[data-local-conversation-user-anchor],[data-local-conversation-final-assistant]';
  const exclude='[data-viewer-placement],[data-browser-sidebar-browser-tab-id],[data-artifact-generation-boundary],'+
    '[data-app-block-preview],[data-testid="image-preview-dismiss-area"],[data-right-panel-composer-overlay-content],'+
    '.xterm,.monaco-editor,.cm-editor,[contenteditable]:not([contenteditable=false]),[data-ds-part="composer"],'+
    '[role="textbox"],[role="dialog"],[role="toolbar"],[role="button"],dialog,button,input,select,textarea,video,iframe';
  function fadeThread(lane){
    if(!lane||pending?.lane!==lane)return;
    const {started}=pending;
    pending=null;
    const now=performance.now(),frame=document.timeline?.currentTime;
    if(!enabled(false)||!lane.isConnected||lane.closest('[data-app-shell-active-page="false"]')||
       now-last>burstGap||!lane.animate)return;
    // In dense panes the additional hit testing and paint cost about 3 ms.
    // Keep that headroom when this frame has already used 14 ms and page
    // activation took at least half a frame. A later switch starts fresh.
    if(frame!=null&&now-frame>=14&&now-started>=8)return;
    // Sample the actual viewport. Never traverse a transcript, dim its scroll
    // container, or touch a sibling editor, preview or a covered paragraph.
    const box=lane.getBoundingClientRect();
    const top=Math.max(0,box.top),bottom=Math.min(innerHeight,box.bottom);
    const x=(Math.max(0,box.left)+Math.min(innerWidth,box.right))/2;
    const blocks=new Set();
    for(let y=top+8;y<bottom;y+=Math.max(18,(bottom-top)/48)){
      const hit=document.elementFromPoint(x,y);
      if(!hit||hit===lane||!lane.contains(hit)||hit.closest(exclude))continue;
      const owner=hit.closest(message);
      if(!owner||!lane.contains(owner))continue;
      const block=hit.closest('p,pre,h1,h2,h3,h4,h5,h6,li,[data-markdown-text-style],.rounded-2xl.text-start')||
        (!owner.firstElementChild?owner:null);
      if(!block||!owner.contains(block)||blocks.has(block))continue;
      const rect=block.getBoundingClientRect();
      if(rect.height>box.height||rect.bottom<=top||rect.top>=bottom||block.querySelector(exclude)||
         getComputedStyle(block).opacity!=='1')continue;
      if([...blocks].some(node=>node.contains(block)||block.contains(node)))continue;
      blocks.add(block);
      y=Math.max(y,rect.bottom-10);
    }
    for(const block of blocks){
      const a=block.animate([{opacity:.82},{opacity:1}],
        {id:'lv-thread-enter',duration:140,easing:'cubic-bezier(.2,.72,.3,1)'});
      fades.add(a);
      a.onfinish=a.oncancel=()=>fades.delete(a);
    }
  }
  return {switched,fadeThread,clearBody,stopSweep,sweepLine};
}
