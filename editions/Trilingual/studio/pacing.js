const PACING_EPSILON=1e-9;

function clamp(value,min=0,max=1){
  return Math.max(min,Math.min(max,value));
}

function safeUsedRatio(remainingPercent){
  const remaining=Number.isFinite(remainingPercent)
    ? clamp(remainingPercent,0,100)/100
    : 1;
  return 1-remaining;
}

function unavailable(usedRatio){
  return {elapsedRatio:0,usedRatio,delta:usedRatio,status:'unavailable'};
}

/**
 * Compare quota consumption with the portion of a fixed reset window already
 * elapsed. All timestamps use the same millisecond unit as nowMs/windowMs.
 */
export function computeQuotaPacing(input={}){
  const {remainingPercent,resetsAt,windowMs,nowMs}=input&&typeof input==='object'?input:{};
  const usedRatio=safeUsedRatio(remainingPercent);
  if(!Number.isFinite(windowMs)||windowMs<=0||!Number.isFinite(nowMs)||!Number.isFinite(resetsAt)){
    return unavailable(usedRatio);
  }

  const untilReset=resetsAt-nowMs;
  const rawElapsed=1-untilReset/windowMs;
  const elapsedRatio=clamp(rawElapsed);
  const delta=usedRatio-elapsedRatio;

  // A stale reset cannot describe the current window. Keep the clamped ratios
  // useful to callers, but make the result explicit instead of guessing pace.
  if(untilReset<=0||untilReset>windowMs){
    return {elapsedRatio,usedRatio,delta,status:'unavailable'};
  }
  const status=Math.abs(delta)<=PACING_EPSILON
    ? 'balanced'
    : delta<0?'surplus':'fast';
  return {elapsedRatio,usedRatio,delta,status};
}

/** Return the low-quota tone for a remaining percentage. */
export function classifyQuotaAlert(remainingPercent){
  if(!Number.isFinite(remainingPercent))return 'normal';
  const remaining=clamp(remainingPercent,0,100);
  return remaining<=10?'critical':remaining<=20?'warning':'normal';
}

/**
 * Normalize persisted pacing settings without allowing malformed data to
 * disable the indicator. Only an explicit boolean false turns it off.
 */
export function normalizePacingPreferences(raw){
  if(typeof raw==='boolean')return {enabled:raw};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {enabled:true};
  for(const key of ['enabled','pacingEnabled','quotaPacing','showPacing']){
    if(typeof raw[key]==='boolean')return {enabled:raw[key]};
  }
  return {enabled:true};
}
