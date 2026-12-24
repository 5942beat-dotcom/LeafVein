// Device positions use integer tenths of a degree. Only the label uses
// the offline city catalog, never the schedule itself.
function leafDevicePoint(place){
  return place?.source==='device'&&Number.isInteger(place.lat10)&&Math.abs(place.lat10)<=900&&
    Number.isInteger(place.lon10)&&Math.abs(place.lon10)<=1800;
}
function leafNearbyLabel(cities,lat,lon){
  let label='定位地点',best=30**2;
  const scale=Math.cos(lat*Math.PI/180);
  for(const [city,,,y,x] of cities){
    const distance=((y-lat)*111)**2+((x-lon)*111*scale)**2;
    if(distance<best){best=distance;label=city+'附近'}
  }
  return label;
}

// Limit the override to the active desktop document. Codex owns its native
// preference and can update it while LeafVein is pinned to a different tone.
function leafToneOverride(){
  const html=document.documentElement;
  let forced=null,native;
  const observer=new MutationObserver(()=>{
    native=html.getAttribute('data-theme');
    write(forced);
  });
  function write(tone){
    // Do not mistake our own writes for a change made by Codex.
    observer.disconnect();
    if(html.getAttribute('data-theme')!==tone){
      if(tone===null)html.removeAttribute('data-theme');
      else html.setAttribute('data-theme',tone);
    }
    if(forced)observer.observe(html,{attributes:true,attributeFilter:['data-theme']});
  }
  return tone=>{
    if(!forced&&!tone)return;
    if(!forced||observer.takeRecords().length)native=html.getAttribute('data-theme');
    forced=tone;
    if(!tone)html.removeAttribute('data-dream-appearance');
    else if(html.dataset.dreamAppearance!==tone)html.dataset.dreamAppearance=tone;
    write(tone||native);
  };
}

function leafAppearance(ui,body,watch,onTone,onSave){
  const {el,button,get}=ui,key='leafvein.appearance.v1';
  const choices={follow:'跟随 Codex',light:'浅色',dark:'深色',solar:'日出日落'};
  const override=leafToneOverride();
  let cities,stored=true,timer=0,disposed=false;
  const catalog=()=>cities??=leafCities();
  function locate(place){
    if(typeof place==='string'){
      const row=catalog().find(c=>c[0]===place);
      if(row)return {name:row[0],lat:row[3],lon:row[4]};
    }else if(Array.isArray(place)&&place.length===2&&place.every(Number.isFinite)){
      const [lat,lon]=place;
      if(Math.abs(lat)<=90&&Math.abs(lon)<=180)return {name:'自定位置',lat,lon};
    }else if(leafDevicePoint(place)){
      const lat=place.lat10/10,lon=place.lon10/10;
      return {name:leafNearbyLabel(catalog(),lat,lon),lat,lon};
    }
    return null;
  }
  function read(){
    try{
      const p=JSON.parse(localStorage.getItem(key));
      if(typeof p?.mode==='string'&&Object.hasOwn(choices,p.mode)){
        const place=locate(p.place)?p.place:null;
        if(p.mode!=='solar'||place!==null)return {mode:p.mode,place};
      }
    }catch{}
    return {mode:'follow',place:null};
  }
  let prefs=read();
  const caption=el('div',body,'caption','外观');
  const status=el('span',caption,'tone-status');
  status.setAttribute('role','status');
  const tabs=el('div',body,'tabs tones');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','外观');
  for(const [id,label] of Object.entries(choices)){
    const b=button(tabs,'tone-'+id,label);
    b.onclick=()=>{
      if(id==='solar'&&!prefs.place){editor.open();return}
      select(id,prefs.place);
    };
  }
  const info=el('section',body,'daylight');
  const skyline=el('div',info,'skyline');
  const city=el('strong',skyline);
  const hours=el('span',skyline);
  const change=button(skyline,'location-change','更换');
  change.setAttribute('aria-label','更换位置');
  const detail=el('div',info,'solar-note');
  detail.setAttribute('role','status');
  const editor=leafPlaceEditor(ui,body,catalog,()=>prefs.place,
    place=>select(place?'solar':'follow',place),()=>{info.hidden=true},cancel);
  change.onclick=editor.open;
  el('hr',body);

  function syncTone(){
    const dark=document.documentElement.dataset.dreamShell==='dark';
    const text=dark?'当前深色':'当前浅色';
    if(status.textContent!==text)status.textContent=text;
  }
  function clock(ms){
    const d=new Date(ms);
    return [d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
  }
  function update(notify=true){
    clearTimeout(timer);
    if(disposed)return;
    let tone=prefs.mode==='follow'?null:prefs.mode;
    info.hidden=tone!=='solar'||editor.active();
    if(tone==='solar'){
      const now=Date.now(),{name,lat,lon}=locate(prefs.place);
      const {today,next,tomorrow,tone:daylight}=leafSolar(now,lat,lon);
      tone=daylight;
      city.textContent=name;
      hours.textContent=today.length?today.map(e=>(e.tone==='light'?'日出 ':'日落 ')+clock(e.at)).join('  '):
        tone==='light'?'全天日照':'全天无日出';
      detail.textContent=next?((next.at<tomorrow?'今天':'明天')+' '+clock(next.at)+' 转为'+choices[next.tone]+' · 设备时间'):
        '明天没有日出日落，保持'+choices[tone];
      // Recompute at the boundary or midnight. Bound drift if the system
      // clock changes in the foreground without sending a resume event.
      const due=Math.min(tomorrow,next?.at??Infinity);
      timer=setTimeout(refresh,Math.max(1,Math.min(1800000,due-Date.now())));
    }
    override(tone);
    for(const id of Object.keys(choices))get('tone-'+id).setAttribute('aria-pressed',String(id===prefs.mode));
    if(notify)onTone();
  }
  function select(mode,place){
    const editing=editor.active();
    editor.close();
    prefs={mode,place};
    try{
      const data=JSON.stringify(prefs);
      localStorage.setItem(key,data);
      stored=localStorage.getItem(key)===data;
    }catch{stored=false}
    update();onSave();
    if(editing)get('tone-'+mode).focus({preventScroll:true});
  }
  function refresh(){
    if(prefs.mode==='solar')update();
  }
  watch(window,'storage',e=>{
    if(e.key!==key&&e.key!==null)return;
    editor.close();prefs=read();stored=true;
    update();onSave();
  });
  watch(document,'visibilitychange',()=>{if(!document.hidden)refresh()});
  watch(window,'pageshow',refresh);
  watch(window,'focus',refresh);
  update(false);
  function cancel(){
    if(!editor.active())return false;
    editor.close();
    info.hidden=prefs.mode!=='solar';
    (info.hidden?get('tone-solar'):change).focus({preventScroll:true});
    return true;
  }
  return {
    syncTone,stored:()=>stored,cancel,location:editor.location,
    open(){refresh();syncTone()},
    close:editor.close,
    remove(){disposed=true;editor.close();clearTimeout(timer);override(null)}
  };
}

function leafPlaceEditor(ui,body,catalog,getPlace,choose,onOpen,cancel){
  const {el,button,get}=ui;
  const panel=el('section',body,'place-editor');
  panel.id='lv-location';panel.hidden=true;panel.setAttribute('aria-label','日照位置');
  const solar=get('tone-solar'),change=get('location-change');
  function expanded(on){
    for(const b of [solar,change]){
      b.setAttribute('aria-controls',panel.id);
      b.setAttribute('aria-expanded',String(on));
    }
  }
  expanded(false);
  const header=el('div',panel,'place-header');
  const title=el('strong',header);
  const method=button(header,'location-method','输入经纬度');
  const back=button(header,'location-cancel','取消');
  const location=leafLocationChoice(ui,panel,choose);
  const picker=el('div',panel);
  const query=el('input',picker);
  query.id='lv-city';query.type='text';query.autocomplete='off';query.spellcheck=false;
  query.maxLength=40;query.placeholder='输入城市或拼音';query.setAttribute('aria-label','搜索城市');
  const results=el('div',picker,'city-list');
  const noMatch=el('div',picker,'place-error');
  noMatch.setAttribute('role','status');
  const custom=el('div',panel);
  const fields=el('div',custom,'place-fields');
  const coordinate=(id,label,max)=>{
    const row=el('label',fields,'',label);
    const input=el('input',row);
    input.type='number';input.step='any';input.min=-max;input.max=max;
    input.id='lv-'+id;input.required=true;input.placeholder=-max+' 至 '+max;
    input.setAttribute('aria-label',label);input.autocomplete='off';
    return input;
  };
  const lat=coordinate('latitude','纬度',90),lon=coordinate('longitude','经度',180);
  const footer=el('div',custom,'place-footer');
  el('span',footer,'','南纬、西经用负数');
  const confirm=button(footer,'location-apply','使用此位置');
  const error=el('div',panel,'place-error');error.setAttribute('role','alert');
  const bottom=el('div',panel,'place-footer');
  el('span',bottom,'','手动选址无需定位权限。');
  const forget=button(bottom,'location-forget','清除位置');
  forget.title='清除位置并跟随 Codex';
  forget.onclick=()=>choose(null);
  back.onclick=cancel;

  function search(){
    const input=query.value.toLowerCase().replace(/[\s'’·-]/g,'').replace(/省|自治区/g,'').replace(/[市县区]$/,'');
    const common=['北京','上海','广州','深圳','杭州','成都'];
    const cities=catalog();
    const exact=input?cities.filter(([name,province,keys])=>
      name===input||province+name===input||keys.split(' ').includes(input)):[];
    const matches=!input?common.map(name=>cities.find(c=>c[0]===name)):exact.length?exact:
      cities.filter(([name,province,keys])=>(province+name).includes(input)||keys.split(' ').some(k=>k.startsWith(input)));
    results.replaceChildren();
    results.hidden=!matches.length;
    noMatch.hidden=!!matches.length;
    noMatch.textContent=matches.length?'':'未找到城市。可选附近城市，或输入经纬度。';
    for(const [name,province] of matches){
      const b=el('button',results,'',name);b.type='button';
      if(name!==province)el('small',b,'',province);
      b.onclick=()=>choose(name);
    }
    results.scrollTop=0;
  }
  query.oninput=search;
  query.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Enter'){
      e.preventDefault();
      if(results.childElementCount===1)results.firstElementChild.click();
      else results.firstElementChild?.focus();
    }else if(e.key==='ArrowDown'){e.preventDefault();results.firstElementChild?.focus()}
  };
  results.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const columns=matchMedia('(max-width:294px)').matches?1:2;
    const step={ArrowUp:-columns,ArrowDown:columns,ArrowLeft:-1,ArrowRight:1}[e.key];
    const index=Array.from(results.children).indexOf(e.target)+step;
    (index<0?query:results.children[index])?.focus();
  };
  confirm.onclick=()=>{
    for(const coord of [lat,lon]){
      if(!coord.validity.valid||!Number.isFinite(coord.valueAsNumber)){
        error.textContent='请填写'+coord.min+' 至 '+coord.max+' 之间的'+(coord===lat?'纬度':'经度')+'。';
        coord.focus();return;
      }
    }
    choose([lat,lon].map(i=>Number(i.valueAsNumber.toFixed(2))));
  };
  custom.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();confirm.click()}
  };
  custom.oninput=()=>{error.textContent=''};
  function switchMethod(coords){
    title.textContent=coords?'自定位置':getPlace()?'更换位置':'选择位置';
    method.textContent=coords?'搜索城市':'输入经纬度';
    method.setAttribute('aria-label',method.textContent);
    picker.hidden=coords;custom.hidden=!coords;
    error.textContent='';
    if(!coords)search();
    (coords?lat:query).focus({preventScroll:true});
  }
  method.onclick=()=>{location.reset();switchMethod(custom.hidden)};
  function open(){
    onOpen();
    const place=getPlace();
    location.prepare(leafDevicePoint(place));
    forget.hidden=!place;
    panel.hidden=false;expanded(true);
    if(Array.isArray(place))[lat.value,lon.value]=place;
    switchMethod(Array.isArray(place));
  }
  function close(){
    if(panel.hidden)return;
    location.reset();
    panel.hidden=true;expanded(false);
    query.value=lat.value=lon.value='';
    results.replaceChildren();error.textContent='';
  }
  return {open,close,active:()=>!panel.hidden,location:location.bridge};
}

// User gestures only open the native prompt. A one-use ID binds its reply
// to the same picker, including when the renderer was replaced mid-request.
function leafLocationChoice(ui,panel,choose){
  const {el,icon,get}=ui;
  const action=el('button',panel,'locate-device');
  action.type='button';action.id='lv-location-device';
  action.setAttribute('aria-haspopup','dialog');
  icon(action,'locate');
  const label=el('span',action);
  const hint=el('small',action,'','询问后使用一次');
  icon(action,'next');
  const notice=el('div',panel,'locate-notice');
  notice.id='lv-location-feedback';notice.setAttribute('role','status');
  action.setAttribute('aria-describedby',notice.id);
  const failures={
    denied:'Windows 未授权定位。可手动选址，或在系统的「隐私和安全性 → 位置」中检查权限。',
    cancelled:'已取消定位，可以直接选择城市。',
    busy:'另一扇窗口正在请求定位，请稍后重试。',
    timeout:'定位超时，请重试或手动选择城市。',
    unavailable:'暂时无法获取位置，请检查 Windows 定位服务，或手动选址。'
  };
  let pending=null,timer=0;
  function visible(){
    return !panel.hidden&&get('settings')?.open&&panel.isConnected;
  }
  function reset(cancel=true){
    clearTimeout(timer);
    const previous=pending;
    pending=null;
    action.disabled=false;
    hint.textContent='询问后使用一次';
    notice.textContent='';
    if(cancel&&previous){
      try{window.__leafVeinOpeningReady?.('location-cancel')}catch{}
    }
  }
  function expired(){
    reset();
    if(visible())notice.textContent=failures.timeout;
  }
  action.onclick=e=>{
    if(!e.isTrusted||!navigator.userActivation?.isActive||!visible()||pending)return;
    if(typeof window.__leafVeinOpeningReady!=='function'){
      notice.textContent=failures.unavailable;return;
    }
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    pending={id,until:performance.now()+3000,phase:'requested'};
    action.disabled=true;
    hint.textContent='正在打开…';notice.textContent='';
    timer=setTimeout(expired,5500);
    try{window.__leafVeinOpeningReady('location')}
    catch{reset(false);notice.textContent=failures.unavailable}
  };
  function take(){
    if(pending?.phase!=='requested'||!visible()||document.hidden||!document.hasFocus()||
       !navigator.userActivation?.isActive||performance.now()>pending.until)return;
    pending.phase='claimed';
    return {id:pending.id,dark:document.documentElement.dataset.dreamShell==='dark'};
  }
  function finish(id,result){
    if(!pending||pending.id!==id||!visible())return false;
    if(pending.phase==='claimed'&&result?.status==='waiting'){
      pending.phase='waiting';
      clearTimeout(timer);
      timer=setTimeout(expired,145000);
      hint.textContent='在弹窗中确认';
      notice.textContent='请在「叶脉定位」中选择是否允许。没看到弹窗时，可按 Alt + Tab 切换到它。';
      return true;
    }
    if(pending.phase!=='waiting'&&!(pending.phase==='claimed'&&result?.status==='busy'))return false;
    reset(false);
    const point={source:'device',lat10:result?.lat10,lon10:result?.lon10};
    if(result?.status==='ok'&&leafDevicePoint(point)){
      choose(point);
      return true;
    }
    notice.textContent=Object.hasOwn(failures,result?.status)?failures[result.status]:failures.unavailable;
    return false;
  }
  return {bridge:{take,finish},reset,prepare(previous){
    label.textContent=previous?'重新定位':'使用当前位置';
    action.setAttribute('aria-label',label.textContent);
  }};
}
