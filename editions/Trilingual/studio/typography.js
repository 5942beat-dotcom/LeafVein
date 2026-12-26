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
    const prefs={font,monoFont,cjk:font!=='default',mono:monoFont!=='default'};
    for(const [id,[min,max,step]] of Object.entries(ranges)){
      const n=read(id);
      prefs[id]=Number.isFinite(n)?Math.round(Math.max(min,Math.min(max,n))/step)*step:
        id==='scale'?100:0;
    }
    return prefs;
  }
  function variables(input,shell){
    const {scale,message,code}=normalize(input);
    const dark=shell==='dark';
    return {
      '--ds-theme-font-scale':String(scale/100),
      '--ds-theme-color-panel':`rgba(${dark?'24, 24, 24':'251, 250, 247'}, ${message/100})`,
      '--ds-theme-color-panel-alt':`rgba(${dark?'32, 32, 32':'245, 245, 245'}, ${code/100})`
    };
  }
  return {key,fonts,monoFonts,ranges,normalize,variables};
}

function leafTypography(ui,body,watch,apply,syncSaved){
  const {el,button}=ui;
  const {key,fonts,monoFonts,ranges,normalize}=leafTypographyModel();
  let stored=true,prefs;
  const section=el('section',body,'typography');
  const caption=el('div',section,'caption','阅读排版');
  const reset=button(caption,'typography-reset','恢复默认');
  reset.onclick=()=>update();
  const choices=[];
  for(const [id,label,options] of [['font','正文字体',fonts],['monoFont','代码字体',monoFonts]]){
    el('div',section,'frame-hint',label);
    const group=el('div',section,'tabs');
    group.setAttribute('role','group');group.setAttribute('aria-label',label);
    for(const [value,title] of Object.entries(options)){
      const choice=button(group,id+'-'+value,title);
      choice.onclick=()=>update({...prefs,[id]:value});
      choices.push({id,value,choice});
    }
  }
  const sliders={};
  for(const [id,name] of [['scale','阅读字号'],['message','对话底板'],['code','代码底板']]){
    const row=el('div',section,'row');
    const label=el('label',row,'',name);
    const input=el('input',row);
    input.type='range';input.id='lv-'+id;label.htmlFor=input.id;
    [input.min,input.max,input.step]=ranges[id];
    const value=el('span',row,'number');
    input.oninput=()=>update({...prefs,[id]:input.valueAsNumber});
    sliders[id]={input,value};
  }
  el('div',section,'frame-hint','字体未安装时自动回退，底板调至 0% 恢复原背景。');
  el('hr',body);
  function sync(){
    for(const {id,value,choice} of choices)choice.setAttribute('aria-pressed',String(prefs[id]===value));
    for(const [id,{input,value}] of Object.entries(sliders)){
      const [min,max]=ranges[id];
      input.value=prefs[id];
      input.style.setProperty('--pct',(prefs[id]-min)*100/(max-min)+'%');
      value.textContent=prefs[id]+'%';input.setAttribute('aria-valuetext',value.textContent);
    }
    apply(prefs);
    // The legacy renderer rewrites data-dream-font as a boolean on theme refresh.
    // Keep a stable body-font alias alongside the two named preset attributes.
    const root=body.ownerDocument?.documentElement;
    root?.setAttribute('data-dream-font',prefs.font);
    root?.setAttribute('data-dream-body-font',prefs.font);
    root?.setAttribute('data-dream-mono-font',prefs.monoFont);
  }
  function load(){
    let input;
    try{input=JSON.parse(localStorage.getItem(key))}catch{}
    prefs=normalize(input);stored=true;sync();
  }
  function update(input){
    prefs=normalize(input);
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
