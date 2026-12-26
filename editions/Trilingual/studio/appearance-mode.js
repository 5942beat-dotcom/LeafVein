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

// The early loader and the settings panel share the same read-only resolver.
// Only the settings panel may write preferences or request a native theme.
function leafAppearanceOptions(){
  const key='leafvein.appearance.v1';
  const choices={follow:'跟随 Codex',light:'浅色',dark:'深色',solar:'日出日落'};
  let cities;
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
    return {mode:'light',place:null};
  }
  function desired({mode,place}){
    if(mode==='follow')return null;
    if(mode!=='solar')return mode;
    const {lat,lon}=locate(place);
    return leafSolar(Date.now(),lat,lon).tone;
  }
  return {key,choices,catalog,locate,read,desired};
}

function leafOpeningIsDark(){
  const {read,desired}=leafAppearanceOptions();
  const root=document.documentElement;
  const tone=desired(read())||root.getAttribute('data-theme');
  if(tone==='dark'||tone==='light')return tone==='dark';
  if(root.classList.contains('electron-dark'))return true;
  if(root.classList.contains('electron-light'))return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}
