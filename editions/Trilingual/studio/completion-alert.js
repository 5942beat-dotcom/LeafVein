// Local task-finish reminders. Only inspect event names, status and identifiers.
// Never read message or tool text, agent names or thread history.
const leafCompletionAlertDefaults=Object.freeze({enabled:false,threshold:15,backgroundOnly:true,sound:true,volume:35});
const leafCompletionThresholds=[15,30,60];
const leafCompletionParentWaitMs=2500;

function leafCompletionPreferences(value){
  const p=value&&typeof value==='object'?value:{};
  return {
    enabled:p.enabled===true,
    threshold:leafCompletionThresholds.includes(p.threshold)?p.threshold:leafCompletionAlertDefaults.threshold,
    backgroundOnly:p.backgroundOnly!==false,
    sound:p.sound!==false,
    volume:Number.isInteger(p.volume)&&p.volume>=0&&p.volume<=100?p.volume:leafCompletionAlertDefaults.volume
  };
}

function leafCompletionStatus(value){
  return typeof value==='string'?value.trim().replace(/([a-z])([A-Z])/g,'$1_$2').toLowerCase().replace(/[\s-]+/g,'_'):'';
}

function leafCompletionRequestId(id){
  return Number.isSafeInteger(id)||(typeof id==='string'&&id.length>0&&id.length<=256);
}

function leafCompletionClassify(message){
  const isRequest=message?.type==='mcp-request';
  if(!isRequest&&message?.type!=='mcp-notification')return null;
  const packet=isRequest?message.request:message;
  if(typeof packet?.method!=='string')return null;
  const method=packet.method.toLowerCase();
  const p=packet.params??{};
  const approvalMethod=/^item\/(?:commandexecution|filechange|permissions)\/requestapproval$/.test(method);
  if(isRequest||method==='serverrequest/resolved'){
    if(typeof p.threadId!=='string'||!p.threadId)return null;
    if(isRequest&&(!approvalMethod||typeof p.turnId!=='string'||!p.turnId))return null;
    const requestId=isRequest?packet.id:p.requestId;
    if(!leafCompletionRequestId(requestId))return null;
    return {kind:isRequest?'approval-requested':'approval-resolved',requestId};
  }
  if(method==='thread/started')return {kind:'thread'};
  // Native agents can emit activity instead of the legacy spawn tool.
  // Interactions can target the parent, so they do not establish ownership.
  if((method==='item/started'||method==='item/completed')&&p.item?.type==='subAgentActivity'&&
     (p.item.kind==='started'||p.item.kind==='completed'))return {kind:'activity'};
  if(method==='item/completed'&&p.item?.type==='collabAgentToolCall'&&
     p.item.tool==='spawnAgent'&&['completed','failed'].includes(p.item.status))return {kind:'spawn'};
  // A command, tool or assistant message can finish many times in a turn.
  // Its status must never be interpreted as the outcome of the whole task.
  if(method==='item/started'||method==='item/created'||method==='item/agentmessage/delta'){
    const id=p.item?.id??p.itemId;
    if((p.item?.type&&p.item.type!=='agentMessage')||typeof id!=='string'||!id)return null;
    return {kind:'start',source:'item',id};
  }
  const status=leafCompletionStatus(p.status??p.state);
  const resolved=/^(approved|accepted|resolved|denied|rejected|declined|cancelled|canceled|complete|completed|failed)$/;
  const waiting=/^(approval|approval_required|awaiting_approval|waiting_approval|pending_approval|needs_approval)$/;
  const approval=method.match(/^(?:(?:item|task|turn)\/)?(?:approval|permission|authorization)(?:\/request)?\/(\w+)$/);
  if(approval||approvalMethod){
    if(resolved.test(approval?.[1])||resolved.test(status))return {kind:'approval-resolved'};
    if(!approval||/^(request|requested|require|required|waiting|pending|needs)$/.test(approval[1])||waiting.test(status))
      return {kind:'approval-requested'};
    return null;
  }
  const route=method.match(/^(turn|task)\/(started|begin|created|complete|completed|finished|ended|failed|cancelled|canceled|interrupted|aborted|status(?:\/changed)?)$/);
  if(!route)return null;
  const [,unit,action]=route;
  const nested=p[unit];
  const states=[nested?.status,nested?.state,p.status,p.state].filter(x=>x!=null).map(leafCompletionStatus);
  const failed=/^(failed|failure|error|interrupted|cancelled|canceled|aborted|stopped|timed_out|rejected|denied)$/;
  if(failed.test(action)||states.some(x=>failed.test(x))||nested?.error||p.error)return {kind:'abort',unit};
  if(states.some(x=>waiting.test(x)))return {kind:'approval-requested'};
  if(/^(started|begin|created)$/.test(action))return {kind:'start',source:'turn',unit};
  // Thread idle, status updates and item completions are not final confirmations.
  if(action.startsWith('status'))return null;
  if(!states.every(x=>/^(completed|complete|done|success|succeeded)$/.test(x)))return {kind:'abort',unit};
  return {kind:'complete',source:'turn',unit};
}

function leafCompletionCanNotify(settings,context){
  return settings.enabled&&!context.focused&&(!settings.backgroundOnly||context.background);
}

function leafCompletionMachine(cancelApproval,cancelCompletions,releasePeer){
  // Both request identities and child threads can outlive a single turn.
  const runs=new Map(),seen=new Set(),earlyResolutions=new Set(),children=new Set(),historyLimit=256;
  function remember(recent,identity){
    if(recent.has(identity))return;
    if(recent.size>=historyLimit)recent.delete(recent.values().next().value);
    recent.add(identity);
  }
  function markChild(host,child,parent){
    if(child===parent||![child,parent].every(x=>typeof x==='string'&&x.length<=256&&x.trim().length>0))return;
    const key=JSON.stringify([host,child]);
    remember(children,key);
    // The relation can also arrive after the child's turn has retired.
    cancelCompletions?.(key);
    // The parent's spawn result can arrive after the child's first turn starts.
    const active=runs.get(key);
    if(active)active.child=true;
  }
  function observeThread(host,thread){
    if(thread)markChild(host,thread.id,thread.parentThreadId??thread.source?.subAgent?.thread_spawn?.parent_thread_id);
  }
  function retire(key){
    const run=runs.get(key);
    if(!run)return;
    if(run.pending)for(const notice of run.pending.values())cancelApproval?.(notice);
    runs.delete(key);
    releasePeer?.(run);
  }
  function resolve(run,requestId){
    const notice=run.pending.get(requestId);
    run.pending.delete(requestId);
    if(!run.pending.size)run.phase='running';
    cancelApproval?.(notice);
  }
  function snapshot(){
    const last=Array.from(runs.values()).at(-1);
    return last?{phase:last.phase,startedAt:last.startedAt,source:last.source,activeId:last.activeId}:
      {phase:'idle',startedAt:null,source:'',activeId:''};
  }
  function reset(){runs.clear();seen.clear();earlyResolutions.clear();children.clear()}
  function receive(message,now,prefs,context={}){
    const host=message?.hostId??'';
    if(typeof host!=='string'||host.length>256)return null;
    // On reattachment the host can include the relationship in its reply
    // without re-emitting thread/started. Never request or infer missing data.
    if(message?.type==='mcp-response'){
      const method=message.requestMethod;
      if(!['thread/start','thread/read','thread/resume','thread/list'].includes(method))return null;
      const reply=message.message;
      if(!reply||reply.error!=null)return null;
      if(method==='thread/list'){
        const page=reply.result?.data;
        if(Array.isArray(page)){
          for(let i=0;i<Math.min(page.length,historyLimit);i++)observeThread(host,page[i]);
        }
      }else observeThread(host,reply.result?.thread);
      return null;
    }
    const event=leafCompletionClassify(message);
    if(!event)return null;
    const p=(message.type==='mcp-request'?message.request:message).params??{};
    const thread=p.threadId??p.thread?.id??'';
    const ids=[p.turnId,p.turn?.id,p.taskId,p.task?.id].filter(x=>x!=null);
    const id=ids[0]??'';
    if([thread,id].some(x=>typeof x!=='string'||x.length>256)||ids.some(x=>x!==id))return null;
    if(p.thread?.id===thread)observeThread(host,p.thread);
    if(event.kind==='thread')return null;
    if(event.kind==='activity'){
      markChild(host,p.item.agentThreadId,p.threadId);
      return null;
    }
    const key=JSON.stringify([host,thread]);
    if(event.kind==='spawn'){
      const {senderThreadId,receiverThreadIds,status}=p.item;
      if(senderThreadId!==thread||!thread.trim()||!Array.isArray(receiverThreadIds)||receiverThreadIds.length>historyLimit)return null;
      if(status==='completed'){
        for(const child of receiverThreadIds)markChild(host,child,thread);
      }else{
        // A failed attempt establishes no relationship. Only end the extra
        // wait for its named receivers and the matching live sender turn.
        const sender=runs.get(key);
        if(id&&sender?.id===id){
          for(const child of receiverThreadIds){
            if(typeof child==='string'&&child.length<=256&&child.trim()&&child!==thread)
              releasePeer?.(sender,JSON.stringify([host,child]));
          }
        }
      }
      return null;
    }
    const at=Number.isFinite(now)?now:0;
    const settings=leafCompletionPreferences(prefs);
    const notify=leafCompletionCanNotify(settings,context);
    let run=runs.get(key);
    function begin(source){
      // Bound retained state even if a host stops delivering terminal events.
      if(run)retire(key);
      else if(runs.size>=64)retire(runs.keys().next().value);
      run={host,phase:'running',startedAt:at,source,activeId:event.id||'',id,unit:event.unit,child:children.has(key)};
      runs.set(key,run);
    }
    if(event.kind==='start'){
      if(event.source==='item'){
        if(!run)begin('item');
      }else if(!run||!id||run.id!==id||(run.unit&&run.unit!==event.unit))begin('turn');
      else if(!run.unit){
        // An approval or item can arrive before the matching start envelope.
        Object.assign(run,{startedAt:at,source:'turn',activeId:'',unit:event.unit});
      }
      return null;
    }
    // Resolutions carry the request and thread IDs, but usually no turn ID.
    const requestId=event.requestId??p.requestId??undefined;
    if(event.kind==='approval-resolved'){
      // A resolution can overtake the original request in the renderer.
      if(leafCompletionRequestId(requestId)){
        if(id||run?.id)remember(seen,JSON.stringify([host,thread,id||run.id,requestId]));
        else remember(earlyResolutions,JSON.stringify([host,thread,requestId]));
      }
      if(run?.pending?.has(requestId)&&(!id||id===run.id))resolve(run,requestId);
      return null;
    }
    if(run&&(run.id!==id||(run.unit&&event.unit&&run.unit!==event.unit)))return null;
    if(event.kind==='approval-requested'){
      if(requestId!==undefined){
        if(!leafCompletionRequestId(requestId))return null;
        const identity=JSON.stringify([host,thread,id,requestId]);
        // A resolution received before any turn has no turn ID. Bind it once
        // to the matching request, so a later turn can reuse the same number.
        if(earlyResolutions.delete(JSON.stringify([host,thread,requestId]))){
          remember(seen,identity);
          return null;
        }
        if(seen.has(identity)||run?.pending?.has(requestId))return null;
        remember(seen,identity);
      }else if(run?.phase==='approval')return null;
      if(!run)begin('approval');
      const pending=run.pending??=new Map();
      // Bind an earlier anonymous waiting notification to the actual request.
      if(pending.has(undefined)){
        pending.set(requestId,pending.get(undefined));
        pending.delete(undefined);
        return null;
      }
      if(pending.size>=64)resolve(run,pending.keys().next().value);
      const notice={kind:'approval',duration:null};
      pending.set(requestId,notice);
      run.phase='approval';
      return notify?notice:null;
    }
    if(!run)return null;
    retire(key);
    if(event.kind!=='complete'||run.child||!notify||(run.source==='item'&&!run.id))return null;
    const duration=Math.max(0,at-run.startedAt);
    if(duration<settings.threshold*1000)return null;
    const notice={kind:'complete',duration};
    // Capture the overlapping runs by identity. A later turn on the same
    // thread cannot prolong confirmation of an already finished turn.
    if(cancelCompletions&&thread.trim()){
      notice.threadKey=key;
      notice.peers=new Set(Array.from(runs.values()).filter(peer=>peer.host===host));
      notice.waitForParent=notice.peers.size>0;
    }
    return notice;
  }
  return {receive,reset,snapshot};
}

function leafCompletionAlert({ui,body,menu,watch,syncSaved,blocked,hold,focused,voices,voice='ja',beforePlay,onVoice,approvalVoice=voice,onSample}={}){
  const key='leafvein.completion-alert.jp.v1';
  const {el,button}=ui;
  const pack=voices??(typeof leafCompletionVoices!=='undefined'?leafCompletionVoices:null);
  const labels={ja:'日配',zh:'中配',en:'英配'};
  const ids=Object.keys(labels);
  const legacy=(Array.isArray(pack?.complete)||Array.isArray(pack?.approval))&&
    !ids.some(id=>Object.hasOwn(pack,id));
  const sources=legacy?{ja:pack}:pack;
  const languages=new Map();
  for(const id of ids){
    const source=sources?.[id];
    languages.set(id,{
      label:labels[id],
      complete:Array.isArray(source?.complete)?source.complete.filter(Boolean):[],
      approval:Array.isArray(source?.approval)?source.approval.filter(Boolean):[],
      cursors:{complete:-1,approval:-1,previewComplete:-1,previewApproval:-1}
    });
  }
  const selected={
    complete:languages.get(voice)??languages.get('ja'),
    approval:languages.get(approvalVoice)??languages.get('ja')
  };
  let prefs,stored=true,disposed=false,audioContext=null,current=null;
  const queue=[],queueLimit=8;
  function read(){
    // Preserve the existing installation's opt-in and subsequent user choices.
    try{
      const saved=localStorage.getItem(key);
      if(saved!==null)return leafCompletionPreferences(JSON.parse(saved));
      const previous=leafCompletionPreferences(JSON.parse(localStorage.getItem('leafvein.completion-alert.v1')));
      return previous;
    }catch{return leafCompletionPreferences()}
  }
  prefs=read();
  const section=el('section',body,'completion-alert-settings');
  const row=el('div',section,'switch completion-head');
  const options=button(row,'completion-options','任务与审批','protect',true);
  const optionSummary=el('span',options,'completion-summary','15 秒');
  const test=button(row,'completion-try','试听','play',true);
  const toggle=el('input',row);toggle.type='checkbox';toggle.id='lv-completion-alert';
  toggle.setAttribute('role','switch');toggle.setAttribute('aria-label','任务完成与等待审批提醒');
  const controls=el('div',section,'completion-controls audio');
  controls.id='lv-completion-alert-controls';options.setAttribute('aria-controls',controls.id);
  const thresholdRow=el('div',controls,'framing','最小耗时');
  const thresholds=el('div',thresholdRow,'tabs');thresholds.setAttribute('role','group');
  thresholds.setAttribute('aria-label','最小耗时');
  for(const seconds of leafCompletionThresholds){
    const choice=button(thresholds,'completion-threshold-'+seconds,seconds+' 秒');
    choice.title='运行至少 '+seconds+' 秒后提醒';
    choice.onclick=()=>save({...prefs,threshold:seconds});
  }
  const switches=el('div',controls,'completion-switches');
  const background=el('label',switches,'switch','仅后台');
  const backgroundToggle=el('input',background);backgroundToggle.type='checkbox';
  backgroundToggle.id='lv-completion-background';backgroundToggle.setAttribute('role','switch');
  const sound=el('label',switches,'switch','提示声音');
  const soundToggle=el('input',sound);soundToggle.type='checkbox';soundToggle.id='lv-completion-sound';
  soundToggle.setAttribute('role','switch');
  const volumeRow=el('div',controls,'row');
  const volumeLabel=el('label',volumeRow,'','音量');
  const slider=el('input',volumeRow);slider.type='range';slider.id='lv-completion-volume';
  slider.min=0;slider.max=100;slider.step=1;volumeLabel.htmlFor=slider.id;
  const volumeValue=el('span',volumeRow,'number');
  const voiceStatus=el('div',controls,'note','');voiceStatus.id='lv-completion-voice-status';voiceStatus.setAttribute('role','status');
  el('div',controls,'note','通知由 ChatGPT 显示，叶脉只播放提醒音。缺少对应语音时使用柔和提示音。');
  function expand(show){controls.hidden=!show;options.setAttribute('aria-expanded',String(show))}
  expand(false);
  function save(next){
    prefs=leafCompletionPreferences(next);refresh();
    try{const json=JSON.stringify(prefs);localStorage.setItem(key,json);stored=localStorage.getItem(key)===json}
    catch{stored=false}
    syncSaved?.();
  }
  function counts(){
    return {completeVoiceCount:selected.complete.complete.length,approvalVoiceCount:selected.approval.approval.length};
  }
  function refreshVoiceStatus(){
    const {completeVoiceCount,approvalVoiceCount}=counts();
    const detail=selected.complete===selected.approval?
      selected.complete.label+' · 完成 '+completeVoiceCount+' 条 · 审批 '+approvalVoiceCount+' 条':
      '完成 '+selected.complete.label+' '+completeVoiceCount+' 条 · 审批 '+selected.approval.label+' '+approvalVoiceCount+' 条';
    voiceStatus.textContent=detail+(!completeVoiceCount&&!approvalVoiceCount?' · 柔和提示音':'');
  }
  function setLanguage(id,approvalId=id){
    const complete=languages.get(id),approval=languages.get(approvalId);
    if(disposed||!complete||!approval||(complete===selected.complete&&approval===selected.approval))return;
    const previous=current?.preview&&selected[current.kind];
    Object.assign(selected,{complete,approval});
    if(previous&&previous!==selected[current.kind])stopPlayback();
    refreshVoiceStatus();
  }
  function refresh(){
    toggle.checked=prefs.enabled;backgroundToggle.checked=prefs.backgroundOnly;soundToggle.checked=prefs.sound;
    optionSummary.textContent=prefs.threshold+' 秒';
    slider.value=prefs.volume;slider.style.setProperty('--pct',prefs.volume+'%');
    volumeValue.textContent=prefs.volume+'%';slider.setAttribute('aria-valuetext',prefs.volume+'%');
    test.disabled=!prefs.sound||prefs.volume===0;
    test.title=test.disabled?'开启任务提示声音并调高音量后可试听':'试听任务完成';
    for(const kind of ['complete','approval']){
      const control=ui.get?.('voice-'+kind+'-try');
      if(!control)continue;
      control.disabled=test.disabled;
      control.title=test.disabled?test.title:control.getAttribute('aria-label');
    }
    if(!prefs.enabled||!prefs.sound||prefs.volume===0){
      discardQueued();
      if(!current?.preview||!prefs.sound||prefs.volume===0)stopPlayback();
    }else if(current?.audio)current.audio.volume=prefs.volume/100;
    refreshVoiceStatus();
    for(const choice of thresholds.children)choice.setAttribute('aria-pressed',String(choice.textContent===prefs.threshold+' 秒'));
  }
  function finish(playback){
    if(current!==playback)return;
    stopPlayback();
    dispatch();
  }
  function tone(){
    const playback=current;
    try{
      const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return finish(playback);
      audioContext??=new Ctx();
      const now=audioContext.currentTime,gain=audioContext.createGain();
      playback.gain=gain;
      gain.gain.setValueAtTime(0.0001,now);gain.gain.linearRampToValueAtTime(.055*prefs.volume/100,now+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,now+.58);gain.connect(audioContext.destination);
      for(const [frequency,offset] of [[740,0],[1110,.035],[1480,.07]]){
        const oscillator=audioContext.createOscillator(),level=audioContext.createGain();
        playback.last=oscillator;
        oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,now+offset);
        level.gain.setValueAtTime(.38,now+offset);level.gain.exponentialRampToValueAtTime(.0001,now+.52+offset);
        oscillator.connect(level);level.connect(gain);oscillator.start(now+offset);oscillator.stop(now+.62+offset);
      }
      playback.last.onended=()=>finish(playback);
      audioContext.resume?.()?.catch?.(()=>finish(playback));
    }catch{finish(playback)}
  }
  function stopPlayback(){
    if(!current)return;
    const {audio,url,gain,last,kind,preview}=current;
    current=null;
    if(preview){
      onSample?.(kind,false);
      test.removeAttribute?.('data-playing');
      if(test.lastChild)test.lastChild.textContent='试听';
      test.setAttribute('aria-label','试听任务完成');
    }
    if(last)last.onended=null;
    if(gain){try{gain.disconnect()}catch{}}
    if(audio){
      onVoice?.(false);
      try{audio.onplaying=audio.onwaiting=audio.onpause=audio.onended=audio.onerror=null;audio.pause?.();audio.removeAttribute?.('src');audio.load?.()}catch{}
    }
    if(url){try{URL.revokeObjectURL(url)}catch{}}
  }
  function decode(data){
    const binary=atob(data);const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  function play(kind,preview=false,threadKey){
    beforePlay?.();
    const playback=current={kind,preview};
    // Resolve the language at playback time, including for queued notices.
    if(preview){
      onSample?.(kind,true,'试听 · '+selected[kind].label+' · '+(kind==='complete'?'任务完成':'等待审批'));
      test.setAttribute('data-playing','');
      if(test.lastChild)test.lastChild.textContent='停止';
      test.setAttribute('aria-label','停止试听');
    }
    const {cursors,[kind]:list}=selected[kind];
    // Never borrow another language or category for a missing clip.
    if(!list.length)return tone();
    const cursor=preview?(kind==='complete'?'previewComplete':'previewApproval'):kind;
    const item=list[cursors[cursor]=(cursors[cursor]+1)%list.length];
    const failed=()=>{
      if(current!==playback)return;
      stopPlayback();
      if(!preview&&(blocked?.()||!leafCompletionCanNotify(prefs,context())))return dispatch();
      current={kind,preview};
      tone();
    };
    try{
      const blob=new Blob([decode(item.data)],{type:item.mime});
      const url=playback.url=URL.createObjectURL(blob);
      const audio=playback.audio=new Audio(url);
      audio.volume=prefs.volume/100;
      playback.waitingThread=threadKey;
      audio.onplaying=()=>{
        if(current!==playback)return;
        playback.waitingThread=null;
        onVoice?.(true);
      };
      audio.onwaiting=audio.onpause=()=>{if(current===playback)onVoice?.(false)};
      audio.onended=()=>finish(playback);audio.onerror=failed;
      audio.play()?.catch?.(failed);
    }catch{failed()}
  }
  function discardQueued(matches=()=>true){
    for(let i=queue.length-1;i>=0;i--){
      const notice=queue[i];
      if(!matches(notice,i))continue;
      if(notice.timer!=null)clearTimeout(notice.timer);
      queue.splice(i,1);
    }
  }
  const machine=leafCompletionMachine(
    notice=>discardQueued(item=>item===notice),
    threadKey=>{
      discardQueued(item=>item.threadKey===threadKey);
      if(current?.waitingThread===threadKey)stopPlayback();
    },
    (peer,threadKey)=>{
      for(const item of queue){
        if(threadKey===undefined||item.threadKey===threadKey)item.peers?.delete(peer);
      }
    }
  );
  function context(){
    return {background:document.hidden||!document.hasFocus(),focused:!!focused?.()};
  }
  function armConfirmation(notice,delay){
    notice.timer=setTimeout(()=>{
      if(disposed||!queue.includes(notice))return;
      notice.timer=null;
      dispatch();
    },delay);
  }
  function dispatch(notice){
    if(disposed)return;
    if(notice){
      if(!prefs.sound||prefs.volume===0||blocked?.())return;
      // Waiting completions share the queue bound and approval priority.
      const index=notice.kind==='approval'?queue.findIndex(item=>item.kind==='complete'):-1;
      if(index===-1)queue.push(notice);
      else queue.splice(index,0,notice);
      if(queue.length>queueLimit)discardQueued((_,i)=>i>=queueLimit);
      if(notice.waitForParent&&queue.includes(notice)){
        notice.parentDeadline=performance.now()+2*leafCompletionParentWaitMs;
        armConfirmation(notice,leafCompletionParentWaitMs);
      }
    }
    if(!queue.length)return;
    // A resume or another voice ending cannot release a confirmation early.
    // Recheck eligibility when each notice becomes ready and before playback.
    if(!notice&&(blocked?.()||!leafCompletionCanNotify(prefs,context()))){
      discardQueued(item=>item.timer==null);
      return;
    }
    discardQueued(item=>item.timer==null&&item.kind==='complete'&&item.duration<prefs.threshold*1000);
    // Keep the original eligibility checkpoint. Only a still-overlapping
    // run warrants more time for thread metadata or a spawn result. Bound
    // the total wait even when background timers fire late or a peer stalls.
    for(const item of queue){
      if(item.timer!=null||item.extended||!item.peers?.size)continue;
      item.extended=true;
      const remaining=item.parentDeadline-performance.now();
      if(remaining>0)armConfirmation(item,remaining);
    }
    const ready=queue.findIndex(item=>item.timer==null);
    if(ready===-1||hold?.())return;
    // Prioritize waiting requests without cutting off an automatic voice.
    if(current&&!current.preview)return;
    if(current)stopPlayback();
    const [next]=queue.splice(ready,1);
    play(next.kind,false,next.threadKey);
  }
  function receive(event){
    if(disposed||event.source!==window||event.origin!==location.origin)return;
    const previous=current;
    const result=machine.receive(event.data,performance.now(),prefs,context());
    // Finish processing all receiver IDs before replacing a cancelled load.
    // The host owns the notification, its actions and dismissal.
    if(result||(previous&&!current))dispatch(result);
    // Process the entire event first, including a ready main completion and
    // every receiver cancellation, before releasing extended confirmations.
    let released=false;
    for(const item of queue){
      if(!item.extended||item.timer==null||item.peers.size)continue;
      clearTimeout(item.timer);
      item.timer=null;
      released=true;
    }
    if(released)dispatch();
  }
  toggle.onchange=()=>{expand(toggle.checked);save({...prefs,enabled:toggle.checked})};
  options.onclick=()=>expand(controls.hidden);
  backgroundToggle.onchange=()=>save({...prefs,backgroundOnly:backgroundToggle.checked});
  soundToggle.onchange=()=>save({...prefs,sound:soundToggle.checked});
  slider.oninput=()=>{prefs=leafCompletionPreferences({...prefs,volume:slider.valueAsNumber});refresh()};
  slider.onchange=()=>save({...prefs,volume:slider.valueAsNumber});
  function preview(kind){
    if(current?.preview){
      const same=current.kind===kind;stopPlayback();
      if(same)return;
    }
    if(disposed||current||!prefs.sound||prefs.volume===0||hold?.())return;
    play(kind,true);
  }
  test.onclick=()=>preview('complete');
  refresh();
  watch(window,'message',receive);
  watch(window,'storage',e=>{
    if(disposed||!(e.key===key||e.key===null))return;
    prefs=read();stored=true;
    refresh();syncSaved?.();
  });
  return {
    stored:()=>stored,playing:()=>!!current,
    setLanguage,counts,preview,
    sync:refresh,
    suspend(){if(current?.preview)stopPlayback()},
    close(){if(current?.preview)stopPlayback()},
    resume(){dispatch()},
    remove(){
      if(disposed)return;
      disposed=true;
      window.removeEventListener?.('message',receive);
      discardQueued();machine.reset();stopPlayback();
      try{audioContext?.close?.()?.catch?.(()=>{})}catch{}
      audioContext=null;section.remove();
    }
  };
}

if(typeof globalThis==='object')globalThis.__leafVeinCompletionAlert={
  defaults:leafCompletionAlertDefaults,thresholds:leafCompletionThresholds,
  preferences:leafCompletionPreferences,
  classify:leafCompletionClassify,machine:leafCompletionMachine,alert:leafCompletionAlert
};
