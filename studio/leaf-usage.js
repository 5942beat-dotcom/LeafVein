// Both the desktop panel and the isolated preview render only normalized numbers.
// This view never reads the conversation or opens a network connection.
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
    box.appendChild(row);
    return {key,row,value,fill,note};
  });
  const stamp=node('div','rl09-time');
  box.appendChild(stamp);
  const two=n=>String(n).padStart(2,'0');
  const clock=t=>two(t.getHours())+':'+two(t.getMinutes());
  const resetTime=seconds=>{
    const date=new Date(seconds*1000);
    return two(date.getMonth()+1)+'/'+two(date.getDate())+' '+clock(date)+' 重置';
  };
  let last=0;
  function paint(snapshot){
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
  function mount(){
    const main=document.querySelector('main[data-ds-part="main"]');
    // Cached conversations stay connected even while their page is hidden.
    if(main&&host.parentElement!==main)main.appendChild(host);
  }
  paint(null);
  return {mount,paint,stamp:()=>last,remove:()=>host.remove()};
}
