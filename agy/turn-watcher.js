export const TURN_STATES=Object.freeze(['idle','running','approval','completed']);

const DEFAULT_MIN_DURATION_SEC=15;
const VALID_MIN_DURATIONS=new Set([15,30,60]);

export function normalizeMinDurationSec(value){
  return VALID_MIN_DURATIONS.has(value)?value:DEFAULT_MIN_DURATION_SEC;
}

export function createTurnWatcher({minDurationSec=DEFAULT_MIN_DURATION_SEC,now=Date.now}={}){
  let state=TURN_STATES[0];
  let routeKey;
  let routeToken;
  let hasRoute=false;
  let startedAt=null;
  let minimum=normalizeMinDurationSec(minDurationSec);

  function normalizeRouteToken(value){
    return value===undefined||value===null||value===''?null:value;
  }

  function currentTime(){
    const value=typeof now==='function'?now():Date.now();
    return Number.isFinite(value)?value:0;
  }

  function clearRun(){
    state=TURN_STATES[0];
    startedAt=null;
  }

  function elapsedSinceStart(at){
    return startedAt===null?0:Math.max(0,at-startedAt);
  }

  function startRun(at,approvalOpen,route,background,events){
    startedAt=at;
    state=TURN_STATES[1];
    if(approvalOpen){
      state=TURN_STATES[2];
      events.push({type:'approval',routeKey:route,elapsedMs:0,at,background});
    }
  }

  function finish(snapshot,at,events){
    const elapsedMs=elapsedSinceStart(at);
    if(startedAt!==null&&elapsedMs>=minimum*1000){
      events.push({
        type:'complete',
        routeKey,
        elapsedMs,
        at,
        background:!!snapshot.hidden||snapshot.focused===false
      });
    }
    clearRun();
  }

  function update(snapshot={}){
    const at=currentTime();
    const route=snapshot?.routeKey;
    const nextRouteToken=normalizeRouteToken(route);
    const busy=snapshot?.busy===true;
    const approvalOpen=snapshot?.approvalOpen===true;
    const background=!!snapshot?.hidden||snapshot?.focused===false;
    const events=[];

    if(!hasRoute){
      routeKey=route;
      routeToken=nextRouteToken;
      hasRoute=true;
    }else if(!Object.is(routeToken,nextRouteToken)){
      routeKey=route;
      routeToken=nextRouteToken;
      clearRun();
    }

    if(state===TURN_STATES[0]){
      if(busy)startRun(at,approvalOpen,routeKey,background,events);
      else if(approvalOpen)state=TURN_STATES[2];
      return events;
    }

    if(!busy){
      finish(snapshot,at,events);
      return events;
    }

    if(state===TURN_STATES[1]&&approvalOpen){
      state=TURN_STATES[2];
      events.push({type:'approval',routeKey,elapsedMs:elapsedSinceStart(at),at,background});
    }else if(state===TURN_STATES[2]&&!approvalOpen){
      if(startedAt===null){
        startedAt=at;
      }
      state=TURN_STATES[1];
    }
    return events;
  }

  function getState(){return state}
  function setMinDurationSec(sec){minimum=normalizeMinDurationSec(sec);return minimum}
  function reset(){routeKey=undefined;routeToken=undefined;hasRoute=false;clearRun()}

  return {update,getState,setMinDurationSec,reset};
}
