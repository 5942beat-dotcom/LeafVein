const minuteMs=60000;

function clampMinutes(value,min,max,fallback){
  return Number.isFinite(value)?Math.max(min,Math.min(max,Math.trunc(value))):fallback;
}

export function normalizeBreakSchedule(raw){
  const quiet=raw?.quietHours;
  return {
    enabled:raw?.enabled===true,
    intervalMinutes:clampMinutes(raw?.intervalMinutes,15,180,45),
    snoozeMinutes:clampMinutes(raw?.snoozeMinutes,5,30,10),
    quietHours:{
      enabled:quiet?.enabled===true,
      startMinute:clampMinutes(quiet?.startMinute,0,1439,22*60),
      endMinute:clampMinutes(quiet?.endMinute,0,1439,8*60)
    },
    mode:['silent','japanese'].includes(raw?.mode)?raw.mode:'normal'
  };
}

function validMinute(value){
  return Number.isInteger(value)&&value>=0&&value<1440;
}

// Local wall time, start inclusive and end exclusive. Equal endpoints are empty.
export function isInQuietHours(dateOrMs,quietHours){
  if(quietHours?.enabled!==true)return false;
  const {startMinute:start,endMinute:end}=quietHours;
  if(!validMinute(start)||!validMinute(end))return false;
  const date=Number.isFinite(dateOrMs)?new Date(dateOrMs):dateOrMs;
  if(!(date instanceof Date))return false;
  const minute=date.getHours()*60+date.getMinutes();
  return start<=end?minute>=start&&minute<end:minute>=start||minute<end;
}

function validMs(value){
  return Number.isFinite(value)&&Number.isFinite(new Date(value).getTime());
}

export function computeNextBreakAt(input){
  const {lastBreakMs,nowMs,snoozeUntilMs,schedule}=input??{};
  const {enabled,intervalMinutes,quietHours}=normalizeBreakSchedule(schedule);
  const idle={due:false,nextAtMs:null,remainingMs:0,suppressedByQuietHours:false};
  if(!enabled)return {...idle,reason:'disabled'};
  if(!validMs(nowMs))return {...idle,reason:'invalid-time'};

  const intervalAt=(validMs(lastBreakMs)?lastBreakMs:nowMs)+intervalMinutes*minuteMs;
  const snoozed=validMs(snoozeUntilMs)&&snoozeUntilMs>intervalAt;
  let nextAtMs=snoozed?snoozeUntilMs:intervalAt;
  // Check the actual delivery time, including overdue reminders after a pause.
  const delivery=new Date(Math.max(nowMs,nextAtMs));
  const suppressedByQuietHours=isInQuietHours(delivery,quietHours);
  if(suppressedByQuietHours){
    const end=quietHours.endMinute;
    const tomorrow=delivery.getHours()*60+delivery.getMinutes()>=end;
    nextAtMs=delivery.setHours(Math.floor(end/60)+(tomorrow?24:0),end%60,0,0);
  }
  if(!validMs(nextAtMs))return {...idle,reason:'invalid-time'};
  const due=!suppressedByQuietHours&&nextAtMs<=nowMs;
  const reason=suppressedByQuietHours?'quiet-hours':due?'due':snoozed?'snoozed':'interval';
  return {due,nextAtMs,remainingMs:Math.max(0,nextAtMs-nowMs),suppressedByQuietHours,reason};
}
