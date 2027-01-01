// The light follows navigation intent. Only a confirmed pane can fade, at
// the first pre-paint layout with messages, after host scroll restoration.
function leafThreadMotion({watch,track,localTrack,head,enabled}){
  let sweep=null,fromRow=false,rapidClick=false,last=-Infinity,pending=null;
  const fades=new Set();
  const burstGap=220,arrivalLimit=1000,dotLimit=3500;
  function clearPending(){
    if(pending?.observer){
      pending.observer.disconnect();
      clearTimeout(pending.timer);
    }
    pending=null;
  }
  function clearBody(){
    clearPending();
    for(const animation of fades)animation.cancel();
    fades.clear();
  }
  // The host keeps a hidden loading marker through history fetch and the
  // virtual list's first measurement. Never change its visibility, scroll
  // position or accessible status. Draw only in our own non-interactive UI.
  let openingArea=null,openingSize=null,requestTimer=0,currentPage=null,outgoing=null;
  let lastBox=null,confirmed=false,rows,dotWatch=null;
  // Cache the last measured conversation, never a screenshot or its text.
  // This is already in window coordinates, excluding tabs and split views.
  function measured(left,top,width,height){
    if(width>=220&&height>=188)lastBox={left,top,width,height};
  }
  const status=document.createElement('div');
  status.className='thread-opening';
  status.setAttribute('aria-hidden','true');
  status.textContent='正在打开会话';
  function clearOpening(keepPosition=false){
    clearTimeout(requestTimer);requestTimer=0;
    dotWatch?.disconnect();dotWatch=null;
    openingSize?.disconnect();
    openingSize=openingArea=outgoing=null;confirmed=false;
    if(!keepPosition){
      status.remove();
      status.removeAttribute('data-request');
    }
  }
  function requestOpening(){
    // The destination can be empty for several frames before it publishes a
    // loading marker. Use the last measured seam, never force layout here.
    // A second selection can supersede an empty first destination.
    // Keep the one painted indicator instead of starting its delay again.
    const keep=status.isConnected&&!status.hasAttribute('data-request');
    const width=parseFloat(track.style.width);
    clearOpening(keep);
    if(!keep&&!(width>=220))return;
    // The sidebar can update well before the destination. Remember one
    // live element, never its contents, so a scan of the outgoing page
    // cannot consume the request. Reusing a scroller with new rows works too.
    outgoing=currentPage&&rows.first(currentPage);
    if(!keep){
      status.style.left=Math.round(parseFloat(track.style.left)+width/2)+'px';
      status.style.top=(parseFloat(track.style.top)+28)+'px';
      status.setAttribute('data-request','');
      track.after(status);
    }
    limitOpening(arrivalLimit);
  }
  function limitOpening(limit){
    requestTimer=setTimeout(()=>{
      requestTimer=0;fromRow=false;
      if(!confirmed)clearOpening();
    },limit);
  }
  function placeOpening(box){
    if(!box)return;
    const {left,top,width,height}=box;
    status.removeAttribute('data-request');
    status.style.setProperty('--opening-width',Math.min(340,Math.round(width*.68))+'px');
    status.style.left=Math.round(left+width/2)+'px';
    status.style.top=Math.round(top+Math.min(height*.34,260))+'px';
    if(!status.isConnected)track.after(status);
  }
  // The shell can drop its scroller or hide the live row before publishing
  // the next page. Check one element only while a selection is in flight.
  function departed(){
    return !!outgoing&&(!outgoing.isConnected||!currentPage?.contains(outgoing)||!rows.visible(outgoing));
  }
  function dotTranscript(lane){
    return lane?.matches('.messages-scroll[data-role="messages-scroll"]')&&lane.closest('[data-lv-dot="root"]');
  }
  // Dot can hide the entire scroller, including its own loading panel,
  // while laying out the first batch. Inert alone also means a reply is
  // focused. Only a newly selected main transcript can start this wait.
  function dotWaitTarget(lane){
    if(!lane.isConnected||lane.closest('.conversation-viewport[data-focused-room]'))return;
    if(lane.classList.contains('invisible'))return lane;
    const batch=lane.closest('.contents.invisible[inert][aria-busy="true"]');
    if(batch)return batch;
    if(lane.inert)return;
    const list=lane.querySelector(':scope > .message-list')||lane;
    // Native loading, errors, empty states and messages all own the view.
    // Check direct children only, never their text or individual tokens.
    for(let el=list.firstElementChild;el;el=el.nextElementSibling){
      if(!el.matches('[hidden],.invisible,.sr-only,[aria-hidden="true"],.typing-indicator:not([data-visible="true"])'))return;
    }
    return lane;
  }
  function waitForDot(lane){
    const target=dotWaitTarget(lane);
    if(!target)return false;
    clearOpening(true);
    // While the batch is hidden, only its reveal matters. Do not observe
    // the mounting history. Once exposed, follow an empty list until the
    // first visible child, interaction, navigation or the end of the cue.
    function observe(node){
      const hidden=node.classList.contains('invisible');
      dotWatch.observe(node,{attributeFilter:['class','inert','hidden','aria-hidden','data-visible'],
        childList:!hidden,subtree:!hidden});
      const viewport=lane.closest('.conversation-viewport');
      if(viewport&&viewport!==node)dotWatch.observe(viewport,{attributeFilter:['data-focused-room']});
    }
    dotWatch=new MutationObserver(()=>{
      const next=dotWaitTarget(lane);
      if(!next){clearOpening();return}
      dotWatch.disconnect();
      observe(next);
    });
    observe(target);
    limitOpening(dotLimit);
    showOpening(lane);
    return true;
  }
  function opening(area,ready,emptyPage,liveRows){
    const changed=currentPage!==emptyPage;
    currentPage=emptyPage;rows=liveRows;
    if(dotWatch){
      if(!changed&&!area&&dotTranscript(emptyPage))return;
      clearOpening();
    }
    if(changed&&!area&&dotTranscript(emptyPage)&&enabled(false,true)&&waitForDot(emptyPage))return;
    if(!area&&outgoing&&!departed())return true;
    outgoing=null;
    // The native marker can disappear a commit before the first readable
    // turn. Keep the original request deadline across that handoff.
    confirmed=!!area;
    const provisional=!area&&!!requestTimer&&!ready();
    if(!confirmed&&!provisional){
      if(openingArea||requestTimer||status.isConnected)clearOpening();
      return;
    }
    if(!enabled(false,!!requestTimer)){clearOpening();return}
    showOpening(area||emptyPage);
    return provisional;
  }
  function showOpening(target){
    if(openingArea===target&&openingSize)return;
    openingSize?.disconnect();
    openingSize=null;
    openingArea=target;
    // Show the cached position without waiting for ResizeObserver. A
    // display:contents portal or a zero-height placeholder is not a reason
    // to erase the last valid position in the middle of a navigation.
    if(!status.isConnected||status.hasAttribute('data-request'))placeOpening(lastBox);
    if(!target)return;
    openingSize=new ResizeObserver(()=>{
      if(openingArea!==target||!target.isConnected)return;
      if(!enabled(false,!!requestTimer)){clearOpening();return}
      const box=target.getBoundingClientRect();
      if(box.width>=220&&box.height>=188)placeOpening(box);
      else if(dotWatch)status.remove();
    });
    openingSize.observe(target);
  }
  function stopSweep(){
    releasePress();clearOpening();
    clearBody();sweep?.cancel();sweep=null;fromRow=rapidClick=false;last=-Infinity;
  }
  function fade(block,color){
    // Paint the readable starting color immediately. Holding it through
    // the first frames avoids interpolating and repainting on every one.
    const a=block.animate([{color:'color-mix(in srgb, '+color+' 70%, transparent)'},{color}],
      {id:'lv-thread-enter',delay:36,fill:'backwards',duration:108,easing:'cubic-bezier(.36,.03,.36,1)'});
    fades.add(a);
    a.onfinish=a.oncancel=()=>fades.delete(a);
  }
  function sweepLine(sample=null){
    if(!enabled(!!sample)||!track.animate||sweep?.playState==='running')return;
    // Only a deliberate preview needs to check whether the menu covers the seam.
    const covered=sample&&head.getBoundingClientRect().top<track.getBoundingClientRect().bottom;
    const ray=(covered?localTrack:track).firstElementChild;
    const end=covered?head.clientWidth+'px':track.style.width;
    if(!end||end==='0px')return;
    // Preview on the setting's own line, never on a conversation behind
    // the modal. No preference or message content is changed.
    if(sample)fade(sample,getComputedStyle(sample).color);
    sweep=ray.animate([
      {transform:'translateX(calc(-100% - 20px))',opacity:0},
      {opacity:1,offset:.1},
      {opacity:1,offset:.76},
      {transform:'translateX('+end+')',opacity:0}
    ],{duration:510,easing:'cubic-bezier(.21,.17,.4,1)'});
  }
  const threadRow='[data-app-action-sidebar-thread-row]';
  function navigationRow(e){
    if(!e.isTrusted||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const row=e.target?.closest?.(threadRow);
    if(!row||row.matches('[data-app-action-sidebar-thread-active="true"],[aria-disabled="true"],:disabled'))return;
    // Some local rows delegate their title and hit area to a native link
    // or button. Their keyboard activation already produces a trusted click.
    const target=e.target.closest('button,a,input,select,textarea,[role="button"],[contenteditable="true"],'+threadRow);
    if(target!==row&&(e.type==='keydown'||!target.matches('a[data-interactive-row-link][href],button[data-interactive-row-button]')||
        target.matches('[aria-disabled="true"],:disabled,[aria-haspopup],[aria-expanded],[download],[target]:not([target="_self"])')))return;
    return enabled(false)&&row;
  }
  // A native click may synchronously occupy the renderer. A mouse press
  // can paint a small seam cue earlier without starting a navigation. Only
  // the real click can request a placeholder or change the sweep state.
  function releasePress(){if(track.hasAttribute('data-pressed'))track.removeAttribute('data-pressed')}
  function activate(){
    const waiting=fromRow;
    clearBody();
    // Multiple row clicks may arrive before the shell publishes a single
    // page. Do not treat that late activation as the first ordinary switch.
    rapidClick=waiting||performance.now()-last<burstGap;
    fromRow=true;sweepLine();requestOpening();
  }
  watch(window,'click',e=>{if(e.button===0&&navigationRow(e))activate()},true);
  // Once the user is working in the new page, give selection and input
  // the final text color immediately. Do not wait for another frame.
  function interacting(e){
    if(!e.isTrusted)return;
    if(requestTimer&&!confirmed)clearOpening();
    if(pending||fades.size)clearBody();
  }
  watch(window,'keydown',e=>{
    releasePress();
    if(!e.repeat&&!e.isComposing&&(e.key==='Enter'||e.key===' ')&&navigationRow(e))activate();
    else {fromRow=false;interacting(e)}
  },true);
  watch(window,'pointerdown',e=>{
    releasePress();
    if(e.pointerType==='mouse'&&e.isPrimary&&e.button===0&&navigationRow(e)){
      track.setAttribute('data-pressed','');
      return;
    }
    interacting(e);
  },true);
  for(const event of ['pointerup','pointercancel','dragstart','contextmenu'])
    watch(window,event,releasePress,true);
  watch(window,'wheel',interacting,true);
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
  // Leave highlighted tokens and their ancestors at the final color. Even
  // a short inherited transition can invalidate every nested syntax span.
  // Plain pre/code pairs still fade like the surrounding paragraphs.
  const exclude='[data-viewer-placement],[data-browser-sidebar-browser-tab-id],[data-artifact-generation-boundary],'+
    '[data-app-block-preview],[data-testid="image-preview-dismiss-area"],[data-dot-sidebar],[data-dot-entity-sidebar],'+
    '[data-right-panel-composer-overlay-content]:not(.contents[data-lv-dot="layer"]),'+
    '.xterm,.monaco-editor,.cm-editor,[contenteditable]:not([contenteditable=false]),[data-ds-part="composer"],'+
    '[role="textbox"],[role="dialog"],[role="toolbar"],[role="button"],[role="link"],'+
    'a[href],dialog,button,input,select,textarea,video,iframe,pre > :not(code),code > *';
  const bubble='.rounded-2xl.text-start';
  const textBlock='p,pre,h1,h2,h3,h4,h5,h6,li,[data-markdown-text-style],'+bubble;
  // A new route may mount an empty viewport before its first batch arrives.
  // Observe only that empty pane, not a live transcript. No polling and no
  // second sweep. The first message consumes the opportunity even if busy.
  function waitForMessages(lane,selector){
    const ticket={lane,waiting:true};
    pending=ticket;
    ticket.timer=setTimeout(()=>{if(pending===ticket)clearPending()},Math.max(0,last+arrivalLimit-performance.now()));
    ticket.observer=new MutationObserver(()=>{
      if(pending!==ticket||!lane.querySelector(selector))return;
      ticket.observer.disconnect();
      ticket.started=performance.now();
      // Read geometry after layout, never from the mutation callback.
      ticket.observer=new ResizeObserver(()=>{
        if(pending!==ticket)return;
        ticket.waiting=false;
        fadeThread(lane);
      });
      ticket.observer.observe(lane);
    });
    ticket.observer.observe(lane,{childList:true,subtree:true});
  }
  function fadeThread(lane){
    if(!lane||pending?.lane!==lane||pending.waiting)return;
    if(openingArea){clearPending();return}
    const {started,observer}=pending;
    clearPending();
    const now=performance.now(),frame=document.timeline?.currentTime;
    if(!enabled(false)||!lane.isConnected||lane.closest('[data-app-shell-active-page="false"]')||
       now-last>(observer?arrivalLimit:burstGap)||!lane.animate)return;
    // Keep painting headroom on frames where activation alone has taken
    // half a frame and the host is still busy. A later switch starts fresh.
    if(frame!=null&&now-frame>=14&&now-started>=8)return;
    // Sample the actual viewport. Never traverse a transcript, dim its scroll
    // container, or touch a sibling editor, preview or a covered paragraph.
    const box=lane.getBoundingClientRect();
    const top=Math.max(0,box.top),bottom=Math.min(innerHeight,box.bottom);
    const x=(Math.max(0,box.left)+Math.min(innerWidth,box.right))/2;
    // Only the main Dot transcript marked by the layout resolver is eligible.
    // Keep the bubble background, side panes and composer at native colors.
    const dot=lane.dataset.dsPart==='thread'&&dotTranscript(lane);
    const rowSelector=dot?'article.message-row':message;
    const blockSelector=dot?textBlock+',.message-text':textBlock;
    const blocks=new Map();
    for(let y=top+8;y<bottom;y+=Math.max(18,(bottom-top)/48)){
      const hit=document.elementFromPoint(x,y);
      if(!hit||hit===lane||!lane.contains(hit))continue;
      const owner=hit.closest(rowSelector);
      if(!owner||!lane.contains(owner))continue;
      const block=hit.closest(blockSelector)||(dot?owner.querySelector('.message-bubble .message-text'):
        !owner.firstElementChild?owner:
        owner.hasAttribute('data-local-conversation-user-anchor')&&owner.querySelector(bubble));
      if(!block||!owner.contains(block)||blocks.has(block)||block.closest(exclude))continue;
      const rect=block.getBoundingClientRect();
      if(!rect.height||rect.height>box.height||rect.bottom<=top||rect.top>=bottom||
         (block.firstElementChild&&block.querySelector(exclude)))continue;
      // A short right-aligned user bubble may not cross the middle of the
      // lane. Confirm that the bubble itself is exposed at this height.
      if(!block.contains(hit)&&!block.contains(document.elementFromPoint((rect.left+rect.right)/2,y)))continue;
      if([...blocks.keys()].some(node=>node.contains(block)||block.contains(node)))continue;
      const style=getComputedStyle(block);
      if(style.opacity!=='1')continue;
      blocks.set(block,style.color);
      y=Math.max(y,rect.bottom-10);
    }
    // An existing message that was covered, excluded or off-screen must
    // never be dimmed later by a streaming update.
    if(!blocks.size&&!observer&&!lane.querySelector(rowSelector)){
      waitForMessages(lane,rowSelector);
      return;
    }
    // Read all colors before starting the first effect. Fading only the
    // foreground keeps code highlights and backgrounds intact and avoids
    // promoting text blocks to composited layers on the first switch.
    for(const [block,color] of blocks)fade(block,color);
  }
  return {opening,departed,measured,hasRequest:()=>!!requestTimer,switched,fadeThread,clearBody,stopSweep,sweepLine,requested:()=>fromRow,
    selecting:()=>!!requestTimer&&!openingArea};
}
