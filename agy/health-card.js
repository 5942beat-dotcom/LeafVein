const QUOTA_STALE_MS=5*60*1000;
const MAX_VERSION_LENGTH=40;
const BADGE={ok:'正常',warn:'注意',idle:'闲置'};
const SUMMARY_LABELS={
  version:'版本',
  connected:'连接',
  wallpaper:'壁纸',
  canvases:'画布清理',
  quota:'额度',
  gutter:'左右留白',
  overview:'总览规避',
  browserHole:'浏览器空洞',
  quiet:'免打扰',
  speed:'速度'
};

function isRecord(value){
  return value!==null&&typeof value==='object';
}

function validNonNegativeInteger(value){
  return Number.isInteger(value)&&value>=0&&value<=1000000;
}

function safeVersion(value){
  if(typeof value!=='string')return '未知';
  const text=value.trim();
  // Version text is deliberately narrower than general user text. This keeps
  // copied diagnostics from becoming a path, URL, or opaque identifier sink.
  if(text.length===0||text.length>MAX_VERSION_LENGTH||/[\\/\x00-\x1f\x7f-\x9f]/u.test(text))return '未知';
  if(!/^v?\d+(?:\.\d+){1,3}(?:[-+][A-Za-z0-9.-]+)?(?:\s+β?\d+)?$/iu.test(text))return '未知';
  return text;
}

function safeCount(value){
  if(validNonNegativeInteger(value))return value;
  if(Array.isArray(value)&&value.length<=1000000)return value.length;
  return null;
}

function safePixels(value){
  return validNonNegativeInteger(value)&&value<=100000?value:null;
}

function safeAge(value){
  return Number.isFinite(value)&&value>=0?value:null;
}

function item(key,label,value,level){
  return {key,label,value,level};
}

function quotaState(phase,ageMs){
  const phaseText=typeof phase==='string'?phase.trim().toLowerCase():'';
  if(phaseText==='off')return {value:'已关闭',level:'idle'};
  const age=safeAge(ageMs);
  const waiting=['idle','waiting','pending','loading'].includes(phaseText);
  const stale=['stale','expired','old'].includes(phaseText);
  if(stale||((phaseText==='ready'||waiting)&&age!==null&&age>QUOTA_STALE_MS))return {value:'已过期',level:'warn'};
  if(waiting)return {value:'等待更新',level:'idle'};
  if(phaseText==='ready'&&age!==null)return {value:'正常',level:'ok'};
  if(['error','failed'].includes(phaseText))return {value:'查询失败',level:'warn'};
  if(phaseText==='timeout')return {value:'查询超时',level:'warn'};
  if(phaseText==='invalid')return {value:'数据无效',level:'warn'};
  if(phaseText==='empty')return {value:'暂无数据',level:'warn'};
  return {value:'缺失',level:'warn'};
}

function deriveOverall(items){
  if(items.some(entry=>entry.level==='warn'))return 'warn';
  if(items.some(entry=>entry.level==='idle'))return 'idle';
  return 'ok';
}

/** Build a bounded, non-sensitive snapshot of the AGY adapter health signals. */
export function buildHealthStatus(input){
  const source=isRecord(input)?input:{};
  const version=safeVersion(source.version);
  const connected=source.connected===true;
  const wallpaperEnabled=source.wallpaperEnabled===true;
  const canvases=safeCount(source.clearedCanvases);
  const quota=quotaState(source.quotaPhase,source.quotaAgeMs);
  const left=safePixels(source.leftGutterPx);
  const right=safePixels(source.rightGutterPx);
  const guttersValid=left!==null&&right!==null;
  const items=[
    item('version','版本',version,version==='未知'?'warn':'ok'),
    item('connected','连接',connected?'已连接':'未连接',connected?'ok':'warn'),
    item('wallpaper','壁纸',wallpaperEnabled?'已启用':'未启用',wallpaperEnabled?'ok':'warn'),
    item('canvases','画布清理',canvases===null?'未知':`${canvases} 个`,canvases===null?'warn':'ok'),
    item('quota','额度',quota.value,quota.level),
    item('gutter','左右留白',guttersValid?`${left} × ${right} 像素`:'未知',guttersValid?'ok':'warn'),
    item('overview','总览规避',source.overviewAvoided===true?'已规避':'未规避',source.overviewAvoided===true?'ok':'warn'),
    item('browserHole','浏览器空洞',source.browserHole===true?'已发现':'未发现',source.browserHole===true?'warn':'ok'),
    item('quiet','免打扰',source.quiet===true?'免打扰中':'关闭',source.quiet===true?'idle':'ok'),
    item('speed','速度',source.speedEnabled===true?'已启用':'未启用',source.speedEnabled===true?'ok':'idle')
  ];
  const overall=deriveOverall(items);
  return {overall,badge:BADGE[overall],items};
}

function findItem(status,key){
  if(!isRecord(status)||!Array.isArray(status.items))return null;
  return status.items.find(entry=>isRecord(entry)&&entry.key===key)||null;
}

function approvedText(value,allowed,fallback){
  return allowed.includes(value)?value:fallback;
}

function summaryValue(status,key){
  const value=findItem(status,key)?.value;
  if(key==='version')return safeVersion(value);
  if(key==='connected')return approvedText(value,['已连接','未连接'],'未知');
  if(key==='wallpaper')return approvedText(value,['已启用','未启用'],'未知');
  if(key==='canvases'){
    if(typeof value==='string'&&/^(?:0|[1-9]\d{0,6}) 个$/u.test(value))return value;
    return '未知';
  }
  if(key==='quota')return approvedText(value,['正常','缺失','已过期','等待更新','查询失败','查询超时','数据无效','暂无数据'],'未知');
  if(key==='gutter'){
    if(typeof value==='string'&&/^\d{1,6} × \d{1,6} 像素$/u.test(value))return value;
    return '未知';
  }
  if(key==='overview')return approvedText(value,['已规避','未规避'],'未知');
  if(key==='browserHole')return approvedText(value,['已发现','未发现'],'未知');
  if(key==='quiet')return approvedText(value,['免打扰中','关闭'],'未知');
  if(key==='speed')return approvedText(value,['已启用','未启用'],'未知');
  return '未知';
}

/** Remove control characters and collapse all whitespace to one plain space. */
export function sanitizeSummaryLine(text){
  return String(text??'')
    .replace(/[\x00-\x1f\x7f-\x9f]/gu,' ')
    .replace(/\s+/gu,' ')
    .trim();
}

/** Format only the allow-listed health fields, never arbitrary input text. */
export function formatHealthSummaryText(status){
  const overall=isRecord(status)&&['ok','warn','idle'].includes(status.overall)?status.overall:'warn';
  const badge=BADGE[overall];
  const lines=['LeafVein 健康摘要',`状态：${badge}`];
  for(const key of Object.keys(SUMMARY_LABELS)){
    lines.push(`${SUMMARY_LABELS[key]}：${summaryValue(status,key)}`);
  }
  return lines.map(sanitizeSummaryLine).join('\n');
}

/** Create a small stateful model for a UI card without requiring a DOM. */
export function createHealthCardModel(options={}){
  let onCopy=null;
  try{
    onCopy=isRecord(options)&&typeof options.onCopy==='function'?options.onCopy:null;
  }catch{
    onCopy=null;
  }
  let status=buildHealthStatus({});
  function update(input){
    status=buildHealthStatus(input);
    return status;
  }
  function getSummaryText(){
    return formatHealthSummaryText(status);
  }
  async function copy(){
    try{
      const writer=onCopy||
        (typeof navigator!=='undefined'&&navigator.clipboard&&typeof navigator.clipboard.writeText==='function'?
          text=>navigator.clipboard.writeText(text):null);
      if(!writer)return false;
      const result=await writer(getSummaryText());
      return result!==false;
    }catch{return false}
  }
  return {update,getSummaryText,copy};
}
