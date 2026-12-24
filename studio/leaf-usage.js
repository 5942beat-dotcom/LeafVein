// The static preview uses only sample quota numbers. The desktop can additionally
// display output speed without sending any stream data to the host or network.
function rhineUsagePanel(sample=false,onPaint){
  const node=(name,cls,value)=>{
    const el=document.createElement(name);
    if(cls)el.className=cls;
    if(value!=null)el.textContent=value;
    return el;
  };
  const host=node('div','rl09-usage');
  host.setAttribute('role','group');
  host.setAttribute('aria-label',sample?'Codex 剩余额度示例':'Codex 剩余额度');
  if(sample)host.dataset.demo='true';
  const box=node('div','rl09-stats');
  host.appendChild(box);
  const group=node('div','rl09-quota');box.appendChild(group);
  const items=[['five','5 小时剩余','5H'],['week','每周剩余','7D']].map(([key,title,abbr])=>{
    const row=node('div','rl09-row');
    const line=node('div','rl09-line');
    const value=node('span','rl09-number','—');
    line.append(node('span','rl09-caption',title),node('span','rl09-abbr',abbr),value);
    const track=node('div','rl09-track');
    track.setAttribute('aria-hidden','true');
    const fill=node('div','rl09-fill');
    track.appendChild(fill);
    const note=node('div','rl09-reset');
    row.append(line,track,note);
    group.appendChild(row);
    return {key,row,value,fill,note};
  });
  const stamp=node('div','rl09-time');
  group.appendChild(stamp);
  const two=n=>String(n).padStart(2,'0');
  const clock=t=>two(t.getHours())+':'+two(t.getMinutes());
  const resetTime=seconds=>{
    const date=new Date(seconds*1000);
    return two(date.getMonth()+1)+'/'+two(date.getDate())+' '+clock(date)+' 重置';
  };
  let last=0;
  function paint(snapshot){
    if(!quotaOn)return;
    const time=Date.now();
    const waiting=!snapshot;
    const valid=snapshot?.status==='ready'&&Number.isSafeInteger(snapshot.at)&&snapshot.at>0;
    for(const {row,key,fill,note,value} of items){
      const limit=valid?snapshot[key]:null;
      const percent=limit?.remaining;
      const reset=limit?.reset;
      const expired=Number.isSafeInteger(reset)&&reset*1000<=time;
      const ok=!expired&&Number.isFinite(percent)&&percent>=0&&percent<=100;
      row.dataset.tone=!ok?'none':percent<=20?'low':'normal';
      value.textContent=ok?percent+'%':'—';
      fill.style.width=(ok?percent:0)+'%';
      note.textContent=ok?(Number.isSafeInteger(reset)?resetTime(reset):'重置时间未提供'):
        waiting?'正在读取':!valid?'暂不可用':expired?'等待更新':'暂未提供';
    }
    stamp.textContent=sample?'示例数据':valid?clock(new Date(snapshot.at))+' 更新':waiting?'':'稍后自动重试';
    last=snapshot?.at||0;
    if(host.isConnected)onPaint?.();
  }
  const speed=node('div','rl09-speed');
  speed.setAttribute('aria-label','当前会话每秒输出的 token 数');
  const line=node('div','rl09-line');
  const value=node('span','rl09-rate','—');
  const units=node('span','rl09-unit','t/s');
  const readout=node('span','rl09-number');
  readout.append(value,units);
  line.append(node('span','rl09-caption','输出速度'),readout);
  const foot=node('div','rl09-speed-foot');
  const status=node('span','rl09-reset','等待输出');
  const chart=document.createElementNS('http://www.w3.org/2000/svg','svg');
  chart.setAttribute('viewBox','0 0 64 14');chart.setAttribute('aria-hidden','true');
  const path=document.createElementNS(chart.namespaceURI,'polyline');
  chart.appendChild(path);
  foot.append(status,chart);speed.append(line,foot);
  if(!sample)box.appendChild(speed);
  speed.hidden=true;
  let bars=[],lastRate;
  function draw(view){
    const mode=view?.mode||'idle',rate=view?.rate;
    if(mode!=='live'&&speed.dataset.mode===mode&&lastRate===rate)return;
    lastRate=rate;
    if(mode==='idle'||mode==='measured'||mode==='held')bars=[];
    if(mode==='live'){
      bars.push(rate);
      if(bars.length>16)bars.shift();
    }
    speed.dataset.mode=mode;
    const active=Number.isFinite(rate)&&rate>0;
    value.firstChild.nodeValue=active?(mode==='live'?'≈':'')+
      (rate<.1?'<0.1':rate>=1000?(rate/1000).toFixed(1)+'k':rate.toFixed(rate<100?1:0)):'—';
    status.firstChild.nodeValue=mode==='measured'?'分段均速':mode==='held'?'上段均速':
      mode==='live'?'近 3 秒估算':mode==='waiting'?'采样中':'等待输出';
    const max=Math.max(1,...bars);
    path.setAttribute('points',bars.length<2?'0,12 64,12':bars.map((v,i)=>
      (64-(bars.length-1-i)*4)+','+(12-v/max*10).toFixed(1)).join(' '));
  }
  const monitor=sample?null:leafSpeedMonitor(draw);
  let target=null,visible=false,quotaOn=true,speedOn=false;
  function attach(){
    if(!target||(!quotaOn&&!speedOn))host.remove();
    else if(host.parentElement!==target)target.appendChild(host);
    monitor?.setActive(!!target&&visible&&speedOn);
  }
  function configure(showQuota,showSpeed){
    if(sample||quotaOn===showQuota&&speedOn===showSpeed)return;
    quotaOn=showQuota;speedOn=showSpeed;
    group.hidden=!quotaOn;speed.hidden=!speedOn;
    host.setAttribute('aria-label',quotaOn&&speedOn?'Codex 剩余额度与输出速度':
      quotaOn?'Codex 剩余额度':'Codex 输出速度');
    attach();
    if(target)onPaint?.();
  }
  function mount(print=document.getElementById('leafvein-print')){
    target=print;
    attach();
  }
  paint(null);draw(null);
  return {mount,paint,configure,stamp:()=>quotaOn?last:null,
    setVisible(show){visible=show;monitor?.setActive(!!target&&visible&&speedOn)},
    routeChanged(){monitor?.routeChanged()},
    remove(){target=null;attach()}
  };
}

// Live estimates concern only the visible assistant stream. The server's
// output-token counter, not this heuristic, determines the settled segment.
function leafTokenWeight(text){
  if(!text||text.length>16384)return 0;
  let count=0;
  for(const ch of text){
    const c=ch.codePointAt(0);
    if(c<=32)count+=.12;
    else if(c<128){
      if(c>=48&&c<=57)count+=.34;
      else count+=/[a-zA-Z]/.test(ch) ? .25 : .55;
    }else count+=c>=0x1f000 ? 1.9 : c>=0x3000 ? .79 : .48;
  }
  return count;
}

function leafSpeedClock(){
  // Times use performance.now(), in ms. Never mix the wall clock, server
  // timestamps, other threads or input/cached tokens into the denominator.
  let began=null,total=null,first=null,last=null,settled=null,bins=[];
  function clearStream(){
    first=last=null;bins=[];
  }
  function reset(now=null){
    began=now;total=settled=null;clearStream();
  }
  function add(weight,now){
    if(!Number.isFinite(weight)||weight<=0)return;
    if(last===null||now-last>=3000){bins=[];first=now}
    if(first===null)first=now;
    last=now;
    const at=Math.floor(now/200)*200;
    if(bins.at(-1)?.at===at)bins.at(-1).tokens+=weight;
    else bins.push({at,tokens:weight});
    if(bins.length>16)bins.shift();
  }
  function account(usage,now){
    const n=usage?.total?.outputTokens;
    if(!Number.isSafeInteger(n)||n<0||n===total)return false;
    const delta=total===null?usage?.last?.outputTokens:n-total;
    const elapsed=began===null?0:now-began;
    // Combine closely spaced updates instead of displaying a short spike.
    if(total!==null&&n>total&&elapsed<400)return false;
    total=n;began=now;
    clearStream();settled=null;
    if(Number.isSafeInteger(delta)&&delta>0&&delta<=n&&elapsed>=400&&elapsed<=600000){
      settled={time:now,rate:delta*1000/elapsed};
    }
    return true;
  }
  function read(now){
    // Keep an explicitly labelled historical value through slow tools and
    // visibility changes. It expires on a new turn, route or preference.
    const previous=settled?{mode:now-settled.time<6000?'measured':'held',rate:settled.rate}:null;
    if(last===null||now-last>=3000)return previous;
    const span=Math.min(3000,now-first);
    const recent=bins.filter(bin=>bin.at>now-3000);
    if(span<600||recent.length<2)return previous||{mode:'waiting'};
    const rate=recent.reduce((sum,b)=>sum+b.tokens,0)*1000/span;
    return {mode:'live',rate};
  }
  return {reset,clearStream,add,account,read};
}

function leafSpeedMonitor(draw){
  const clock=leafSpeedClock();
  let thread='',host='',turn='',item='',done=false,visible=false;
  let timer=0,expiry=0,lastCheck=-Infinity,started=0,raw=false,seen=0;
  let activeMain=null,marker=null,element=null;
  const id=s=>typeof s==='string'&&/^[\w.-]{1,160}$/.test(s)?s:'';
  const identityWatch=new MutationObserver(()=>{if(visible&&thread)route(true)});
  function stopStream(){
    clearTimeout(timer);timer=0;item='';element=null;raw=false;seen=0;clock.clearStream();
  }
  function startTurn(tid='',at=null){
    clearTimeout(expiry);stopStream();turn=tid;done=false;clock.reset(at);draw(null);
  }
  function clear(){
    identityWatch.disconnect();marker=null;startTurn();
  }
  // The app retains inactive page trees. A composer ID survives a collapsed
  // sidebar. A local sidebar key covers read-only chats without a composer.
  function route(force=false){
    const now=performance.now();
    if(!force&&now-lastCheck<200)return !!thread;
    lastCheck=now;
    const inactive='[data-app-shell-active-page="false"]';
    if(marker?.isConnected&&activeMain?.isConnected&&activeMain.contains(marker)&&
       !marker.closest(inactive)&&marker.getAttribute('data-above-composer-conversation-id')===thread)return true;
    const active=':not('+inactive+' *)';
    const main=document.querySelector('main[data-ds-part="main"]'+active);
    const composer=main?.querySelector('[data-above-composer-conversation-id]'+active);
    const row=main?.isConnected&&document.querySelector('[data-app-action-sidebar-thread-active="true"][data-app-action-sidebar-thread-id]'+active);
    const key=row?.getAttribute('data-app-action-sidebar-thread-id')||'';
    const rail=key.startsWith('local:')?id(key.slice(6)):'';
    const here=id(composer?.getAttribute('data-above-composer-conversation-id'));
    const current=main&&!main.querySelector('[data-ds-part="home"]'+active)?(here||rail):'';
    const origin=current&&current===rail?row.getAttribute('data-app-action-sidebar-thread-host-id'):'';
    const nextHost=origin||'local';
    if(current!==thread||nextHost!==host||main!==activeMain){
      clear();thread=current;host=nextHost;activeMain=main;
    }
    marker=here&&here===current?composer:null;
    // While holding a previous rate there is no polling. Watch the two
    // identifiers that can change without replacing a cached page.
    identityWatch.disconnect();
    const identity=marker||row;
    if(thread&&identity){
      identityWatch.observe(identity,{attributeFilter:marker?['data-above-composer-conversation-id']:
        ['data-app-action-sidebar-thread-id','data-app-action-sidebar-thread-active','data-app-action-sidebar-thread-host-id']});
      const page=(marker||main).closest('[data-app-shell-active-page]');
      if(page)identityWatch.observe(page,{attributeFilter:['data-app-shell-active-page']});
    }
    return !!thread;
  }
  // Some hosts deliver deltas to a separate channel. Only look at the new
  // portion of the exact assistant item announced after the meter started.
  // No generic transcript observer, no use of innerText (which forces layout).
  function sampleItem(now){
    if(!item||raw||!activeMain||now-started>120000)return false;
    const candidates='[data-local-conversation-item-target-ids~="'+item+'"],'+
      '[data-history-message-id="'+item+'"],[data-message-id="'+item+'"]';
    if(!element?.isConnected||!element.matches(candidates)||!activeMain.contains(element)){
      element=activeMain.querySelector('[data-ds-part="thread"] :is('+candidates+'):not([data-app-shell-active-page="false"] *)');
    }
    const el=element;
    if(!el||el.closest('[hidden],[inert],[aria-hidden="true"],[data-app-shell-active-page="false"],'+
      '[data-local-conversation-user-anchor],[data-message-author-role="user"],[contenteditable="true"]')){
      return now-started<3600;
    }
    const text=el.textContent||'';
    if(text.length>seen)clock.add(leafTokenWeight(text.slice(seen)),now);
    seen=Math.max(seen,text.length);
    return true;
  }
  function schedule(){
    if(!document.hidden&&!timer)timer=setTimeout(refresh,400);
  }
  function refresh(){
    timer=0;
    if(!visible||document.hidden||!route(true))return;
    const now=performance.now(),poll=sampleItem(now);
    const view=clock.read(now);
    draw(view);
    if(poll||view?.mode==='live'||view?.mode==='waiting')schedule();
  }
  // One expiration per usage update, no periodic work while waiting on tools.
  function markPrevious(){
    if(!visible||!route(true))return;
    const view=clock.read(performance.now());
    if(view?.mode==='held')draw(view);
  }
  function receive(e){
    if(e.source!==window||e.origin!==location.origin)return;
    const msg=e.data;
    if(msg?.type!=='mcp-notification')return;
    const op=msg.method;
    if(op!=='turn/started'&&op!=='turn/completed'&&op!=='item/started'&&op!=='item/completed'&&
       op!=='item/agentMessage/delta'&&op!=='thread/tokenUsage/updated')return;
    // A hidden Chromium surface still receives valid usage notifications.
    // Keep counts and timing only. Never sample hidden assistant text.
    if(document.hidden&&op.startsWith('item/'))return;
    const p=msg.params;
    if(!p||(op==='item/started'&&p.item?.type!=='agentMessage')||
       (op==='item/completed'&&p.item?.id!==item))return;
    if(!route(op!=='item/agentMessage/delta')||msg.hostId!==host||p.threadId!==thread)return;
    const now=performance.now(),tid=id(p.turnId??p.turn?.id);
    if(!tid)return;
    if(op==='turn/started'){
      if(turn===tid)return;
      startTurn(tid,now);draw({mode:'waiting'});return;
    }
    if(turn&&turn!==tid)return;
    if(!turn)turn=tid;
    if(op==='thread/tokenUsage/updated'){
      if(!clock.account(p.tokenUsage,now))return;
      stopStream();
      const view=clock.read(now);
      draw(view||(done?null:{mode:'waiting'}));
      clearTimeout(expiry);
      if(view)expiry=setTimeout(markPrevious,6001);
      return;
    }
    if(done)return;
    if(op==='turn/completed'){
      done=true;stopStream();
      draw(clock.read(now));
      return;
    }
    if(op==='item/started'&&id(p.item.id)){
      item=p.item.id;started=now;raw=false;seen=0;element=null;schedule();
    }else if(op==='item/completed'){
      item='';element=null;seen=0;
    }else if(op==='item/agentMessage/delta'&&id(p.itemId)&&typeof p.delta==='string'){
      // Stick to one source per item if the host starts sending deltas late.
      if(item&&(item!==p.itemId||seen>0))return;
      raw=true;item=p.itemId;element=null;
      clock.add(leafTokenWeight(p.delta),now);schedule();
    }
  }
  function suspend(){
    clear();activeMain=null;host=thread='';lastCheck=-Infinity;
  }
  function visibilityChanged(){
    // An occluded, minimized or restored window is still the same turn.
    stopStream();
    if(!visible||!route(true))return;
    const view=clock.read(performance.now());
    draw(view||(turn&&!done?{mode:'waiting'}:null));
  }
  function setActive(next){
    if(visible===next)return;
    visible=next;
    if(next){
      window.addEventListener('message',receive);
      document.addEventListener('visibilitychange',visibilityChanged);
    }else{
      window.removeEventListener('message',receive);
      document.removeEventListener('visibilitychange',visibilityChanged);
      suspend();
    }
  }
  return {setActive,routeChanged(){if(visible&&thread)route(true)}};
}
