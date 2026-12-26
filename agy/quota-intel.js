import {classifyQuotaAlert,computeQuotaPacing} from '../studio/pacing.js';

const minute=60000;
const hour=60*minute;
const day=24*hour;
export const QUOTA_WINDOWS=Object.freeze({'5h':5*hour,weekly:7*day});
export const QUOTA_POOL_IDS=Object.freeze(['gemini-5h','gemini-weekly','3p-5h','3p-weekly']);

function windowFor(poolId){
  if(!QUOTA_POOL_IDS.includes(poolId))return undefined;
  return QUOTA_WINDOWS[poolId.split('-')[1]];
}

function timestamp(value){
  return Number.isSafeInteger(value)&&value>=0&&value<=8640000000000000;
}

/** Accept a normalized row plus nowMs, or Studio's explicit windowMs/resetsAt. */
export function computePoolPacing(input){
  const {poolId,remainingPercent,resetMs,resetsAt=resetMs,windowMs=windowFor(poolId),nowMs}=input??{};
  return computeQuotaPacing({
    remainingPercent,windowMs,
    resetsAt:timestamp(resetsAt)?resetsAt:undefined,
    nowMs:timestamp(nowMs)?nowMs:undefined,
  });
}

export {classifyQuotaAlert as classifyAlert};

export function formatResetCountdown(resetMs,nowMs=Date.now()){
  if(!timestamp(resetMs)||!timestamp(nowMs)||resetMs===0)return '';
  const left=resetMs-nowMs;
  if(left< -minute)return '';
  if(left<minute)return '即将重置';
  const days=Math.floor(left/day);
  const hours=Math.floor(left%day/hour);
  const minutes=Math.floor(left%hour/minute);
  if(days)return `${days} 天${hours?` ${hours} 小时`:''}后重置`;
  if(hours)return `${hours} 小时${minutes?` ${minutes} 分`:''}后重置`;
  return `${minutes} 分后重置`;
}

function parseReset(value){
  // Only accept absolute ISO times, never local dates or numeric strings.
  if(typeof value!=='string')return value;
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value))return NaN;
  // Date.parse rolls some impossible dates (e.g. February 30) into March.
  const date=value.slice(0,10);
  const midnight=Date.parse(date);
  if(!Number.isFinite(midnight)||new Date(midnight).toISOString().slice(0,10)!==date)return NaN;
  if(value.slice(11,13)>'23')return NaN;
  return Date.parse(value);
}

function bucketFor(buckets,poolId){
  if(Array.isArray(buckets))return buckets.find(row=>row?.poolId===poolId);
  return buckets?.[poolId];
}

/**
 * Read {at,status,buckets} with buckets keyed by pool ID or an array of
 * {poolId,remainingFraction,resetTime}. Keep only display-safe fields. Set
 * graceMs to 60000 for display, or zero to reject all past reset times.
 */
export function normalizeQuotaSample(raw,nowMs=Date.now(),options={}){
  const at=raw?.at===undefined?nowMs:raw.at;
  const grace=options?.graceMs;
  const graceMs=Number.isSafeInteger(grace)&&grace>=0?grace:2*minute;
  if(!timestamp(nowMs)||!timestamp(at)||at>nowMs+graceMs)return {at:null,status:'unavailable',rows:[]};
  if(raw?.status!==undefined&&raw.status!=='ready'){
    const status=raw.status==='loading'||raw.status==='error'?raw.status:'unavailable';
    return {at,status,rows:[]};
  }
  const rows=[];
  for(const poolId of QUOTA_POOL_IDS){
    const bucket=bucketFor(raw?.buckets??raw,poolId);
    const fraction=bucket?.remainingFraction;
    if(!Number.isFinite(fraction)||fraction<0||fraction>1)continue;
    const reset=parseReset(bucket.resetMs??bucket.resetTime??null);
    if(reset!==null&&(!timestamp(reset)||reset===0||reset<nowMs-graceMs||reset>nowMs+windowFor(poolId)+graceMs))continue;
    rows.push({poolId,remainingPercent:fraction*100,resetMs:reset});
  }
  return {at,status:rows.length?'ready':'unavailable',rows};
}

export function suggestPoolSwitch(rows){
  for(const window of ['5h','weekly']){
    const fromPool=`gemini-${window}`;
    const toPool=`3p-${window}`;
    const from=bucketFor(rows,fromPool)?.remainingPercent;
    const to=bucketFor(rows,toPool)?.remainingPercent;
    if(!Number.isFinite(from)||from<0||from>20||!Number.isFinite(to)||to<50||to>100)continue;
    const period=window==='5h'?'5 小时':'本周';
    return {shouldSwitch:true,fromPool,toPool,reason:`Gemini ${period}额度较低，可考虑切换到第三方模型。`};
  }
  return {shouldSwitch:false};
}

function interval(value,fallback){
  return Number.isSafeInteger(value)&&value>0&&value<=2147483647?value:fallback;
}

/** Accept ready samples with normalized rows or raw buckets (resetMs or resetTime in
 * epoch milliseconds or ISO with a timezone). First read is immediate. Never spin on an in-flight read or a reset
 * already in the past when the provider sampled it. */
export function computeNextRefreshMs(input={}){
  const {sample,nowMs=Date.now(),activeIntervalMs,retryIntervalMs,staleMs}=input??{};
  const retry=interval(retryIntervalMs,30000);
  if(!timestamp(nowMs))return retry;
  if(!sample)return 0;
  if(sample.status!=='ready')return retry;
  let delay=interval(activeIntervalMs,300000);
  const at=sample.at===undefined?nowMs:sample.at;
  if(!timestamp(at))return retry;
  const age=Math.max(0,nowMs-at);
  delay=Math.min(delay,Math.max(0,interval(staleMs,900000)-age));
  const buckets=sample.rows??sample.buckets;
  for(const bucket of Object.values(buckets??{})){
    const reset=parseReset(bucket?.resetMs??bucket?.resetTime);
    if(!timestamp(reset)||reset===0)continue;
    delay=Math.min(delay,reset<=at?retry:Math.max(0,reset-nowMs));
  }
  return delay;
}
