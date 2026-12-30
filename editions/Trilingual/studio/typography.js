// Desktop preferences, independent of the current print. Font stacks and
// selectors live in the bundled stylesheet, never in the stored record.
function leafTypographyModel(){
  const key='leafvein.typography.v1';
  const fonts=Object.freeze({default:'默认',yahei:'雅黑',noto:'思源',wenkai:'文楷',pingfang:'苹方'});
  const monoFonts=Object.freeze({default:'默认',cascadia:'Cascadia',jetbrains:'JB Mono',sarasa:'更纱'});
  const ranges={scale:[90,125,5],message:[0,100,5],code:[0,100,5]};
  function preset(choices,value,legacy){
    if(value===undefined)return legacy;
    return typeof value==='string'&&Object.hasOwn(choices,value)?value:'default';
  }
  function normalize(input){
    const read=id=>input!=null&&Object.hasOwn(input,id)?input[id]:undefined;
    const font=preset(fonts,read('font'),read('cjk')===true?'yahei':'default');
    const monoFont=preset(monoFonts,read('monoFont'),read('mono')===true?'cascadia':'default');
    // A stored preset (including an older cjk/mono choice) is not an opt-in.
    const fontEnabled=read('fontEnabled')===true;
    const prefs={fontEnabled,font,monoFont,cjk:fontEnabled&&font!=='default',mono:fontEnabled&&monoFont!=='default'};
    for(const [id,[min,max,step]] of Object.entries(ranges)){
      const n=read(id);
      prefs[id]=Number.isFinite(n)?Math.round(Math.max(min,Math.min(max,n))/step)*step:
        id==='scale'?100:0;
    }
    return prefs;
  }
  function effective(input){
    const {fontEnabled,font,monoFont,cjk,mono,scale,message,code}=normalize(input);
    return {font:fontEnabled?font:'default',monoFont:fontEnabled?monoFont:'default',
      cjk,mono,scale:fontEnabled?scale:100,message,code};
  }
  function variables({scale,message,code},shell){
    const dark=shell==='dark';
    return {
      '--ds-theme-font-scale':scale===100?null:String(scale/100),
      '--ds-theme-color-panel':`rgba(${dark?'24, 24, 24':'251, 250, 247'}, ${message/100})`,
      '--ds-theme-color-panel-alt':`rgba(${dark?'32, 32, 32':'245, 245, 245'}, ${code/100})`
    };
  }
  return {key,fonts,monoFonts,ranges,normalize,effective,variables};
}

function leafTypography(ui,body,watch,apply,syncSaved){
  const {el,button}=ui;
  const {key,fonts,monoFonts,ranges,normalize}=leafTypographyModel();
  let stored=true,prefs;
  const section=el('section',body,'typography');
  const caption=el('div',section,'caption','阅读排版');
  const reset=button(caption,'typography-reset','恢复默认');
  reset.onclick=()=>update();
  const label=el('label',section,'switch','字体替换');
  const toggle=el('input',label);
  toggle.type='checkbox';toggle.id='lv-font-enabled';toggle.setAttribute('role','switch');
  const hint=el('div',section,'frame-hint');
  hint.id='lv-font-hint';toggle.setAttribute('aria-describedby',hint.id);
  const controls=el('div',section,'typography-controls');
  controls.id='lv-font-controls';toggle.setAttribute('aria-controls',controls.id);
  toggle.onchange=()=>update({fontEnabled:toggle.checked});
  const choices=[];
  for(const [id,label,options] of [['font','正文字体',fonts],['monoFont','代码字体',monoFonts]]){
    el('div',controls,'frame-hint',label);
    const group=el('div',controls,'tabs');
    group.setAttribute('role','group');group.setAttribute('aria-label',label);
    for(const [value,title] of Object.entries(options)){
      const choice=button(group,id+'-'+value,title);
      choice.onclick=()=>update({[id]:value});
      choices.push({id,value,choice});
    }
  }
  const sliders={};
  for(const [id,name] of [['scale','阅读字号'],['message','对话底板'],['code','代码底板']]){
    const row=el('div',id==='scale'?controls:section,'row');
    const label=el('label',row,'',name);
    const input=el('input',row);
    input.type='range';input.id='lv-'+id;label.htmlFor=input.id;
    [input.min,input.max,input.step]=ranges[id];
    const value=el('span',row,'number');
    input.oninput=()=>update({[id]:input.valueAsNumber});
    sliders[id]={input,value};
  }
  el('div',section,'frame-hint','底板调至 0% 恢复原背景。');
  el('hr',body);
  function sync(){
    toggle.checked=prefs.fontEnabled;
    controls.hidden=!prefs.fontEnabled;
    hint.textContent=prefs.fontEnabled?'未安装的字体会自动回退。':'使用 ChatGPT 原生字体和字号。';
    for(const {id,value,choice} of choices)choice.setAttribute('aria-pressed',String(prefs[id]===value));
    for(const [id,{input,value}] of Object.entries(sliders)){
      const [min,max]=ranges[id];
      input.value=prefs[id];
      input.style.setProperty('--pct',(prefs[id]-min)*100/(max-min)+'%');
      value.textContent=prefs[id]+'%';input.setAttribute('aria-valuetext',value.textContent);
    }
    apply(prefs);
  }
  function current(){
    let raw;
    try{raw=localStorage.getItem(key)}catch{return prefs??normalize()}
    try{return normalize(JSON.parse(raw))}catch{return normalize()}
  }
  function load(){
    prefs=current();stored=true;sync();
  }
  function update(change){
    // A different window can save before its storage event is delivered.
    // A panel edit must never restore a stale opt-in or a discarded preset.
    const base=stored?current():prefs;
    prefs=change===undefined?normalize():normalize({...base,...change});
    sync();
    try{
      const data=JSON.stringify(prefs);
      localStorage.setItem(key,data);stored=localStorage.getItem(key)===data;
    }catch{stored=false}
    syncSaved();
  }
  watch(window,'storage',e=>{
    if(e.key===key||e.key===null){load();syncSaved()}
  });
  load();
  return {stored:()=>stored};
}
