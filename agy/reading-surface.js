// Keep the preset names and slider steps in sync with studio/typography.js.
// Only the bundled stylesheet supplies font stacks and selectors.
export const BODY_FONT_PRESETS=Object.freeze({default:'默认',yahei:'雅黑',noto:'思源',wenkai:'文楷',pingfang:'苹方'});
export const CODE_FONT_PRESETS=Object.freeze({default:'默认',cascadia:'Cascadia',jetbrains:'JB Mono',sarasa:'更纱'});
export const DEFAULT_READING_SURFACE=Object.freeze({
  bodyFont:'default',codeFont:'default',fontScale:100,chatBacking:0,codeBacking:0,thinkingSoftness:0
});

export function normalizeReadingSurface(raw){
  if(raw===null||typeof raw!=='object'||Array.isArray(raw))return {...DEFAULT_READING_SURFACE};
  // Read only stored data, never inherited preferences or accessor functions.
  const read=id=>Object.getOwnPropertyDescriptor(raw,id)?.value;
  function preset(id,choices){
    const value=read(id);
    return typeof value==='string'&&Object.hasOwn(choices,value)?value:'default';
  }
  function slider(id,min=0,max=100){
    const value=read(id);
    return Number.isFinite(value)?Math.round(Math.max(min,Math.min(max,value))/5)*5:DEFAULT_READING_SURFACE[id];
  }
  return {
    bodyFont:preset('bodyFont',BODY_FONT_PRESETS),
    codeFont:preset('codeFont',CODE_FONT_PRESETS),
    fontScale:slider('fontScale',90,125),
    chatBacking:slider('chatBacking'),
    codeBacking:slider('codeBacking'),
    thinkingSoftness:slider('thinkingSoftness')
  };
}

// Flat map: custom properties carry numeric values, attributes opt into rules.
export function buildReadingSurfaceVars(prefs){
  return surfaceVars(normalizeReadingSurface(prefs));
}

function surfaceVars({bodyFont,codeFont,fontScale,chatBacking,codeBacking,thinkingSoftness}){
  return {
    '--lv-agy-font-scale':fontScale+'%',
    '--lv-agy-chat-backing':chatBacking+'%',
    '--lv-agy-code-backing':codeBacking+'%',
    '--lv-agy-thinking-softness':String(thinkingSoftness),
    'data-lv-agy-body-font':bodyFont,
    'data-lv-agy-code-font':codeFont,
    'data-lv-agy-font-scale':String(fontScale!==100),
    'data-lv-agy-chat-backing':String(chatBacking>0),
    'data-lv-agy-code-backing':String(codeBacking>0),
    'data-lv-agy-thinking-softness':String(thinkingSoftness>0)
  };
}

// Restore only our keys, leaving unrelated host changes made while mounted intact.
function captureSurface(root,keys){
  const {style}=root;
  const hadStyle=root.hasAttribute('style');
  const restore=keys.map(name=>{
    if(name.startsWith('--')){
      const value=style.getPropertyValue(name),priority=style.getPropertyPriority(name);
      return ()=>value?style.setProperty(name,value,priority):style.removeProperty(name);
    }
    const value=root.getAttribute(name);
    return ()=>value===null?root.removeAttribute(name):root.setAttribute(name,value);
  });
  return ()=>{
    for(const reset of restore)reset();
    if(!hadStyle&&!style.length)root.removeAttribute('style');
  };
}

function readFontBase(doc,root){
  let size;
  try{
    size=(doc.defaultView??globalThis).getComputedStyle?.(root)?.fontSize;
  }catch{return}
  if(typeof size!=='string'||!/^\d*\.?\d+px$/.test(size))return;
  const px=Number.parseFloat(size);
  if(Number.isFinite(px)&&px>0)return size;
}

export function createReadingSurface({doc=document,cssText='',styleId='lv-agy-reading-surface'}={}){
  const existing=doc.getElementById(styleId);
  if(existing&&existing.localName!=='style')throw new Error(`Expected a style element for ${styleId}`);
  const style=existing||doc.createElement('style');
  const originalText=style.textContent;
  style.id=styleId;
  style.textContent=cssText;
  if(!existing)(doc.head||doc.documentElement).appendChild(style);

  const baseKey='--lv-agy-font-base';
  let prefs=DEFAULT_READING_SURFACE,root,restore,fontBase,disposed=false;
  function apply(input){
    if(disposed)return;
    prefs=normalizeReadingSurface(input);
    sync();
  }
  function sync(){
    if(disposed)return;
    const values=surfaceVars(prefs);
    const target=doc.querySelector('[data-main-content-body]')||doc.documentElement;
    if(root!==target){
      restore?.();
      root=target;
      restore=captureSurface(root,[...Object.keys(values),baseKey,'--lv-agy-font-ratio','data-lv-agy-font-measured']);
      // Measure once per mount with our scaling rule inactive.
      if(root.getAttribute('data-lv-agy-font-scale')==='true')root.removeAttribute('data-lv-agy-font-scale');
      fontBase=readFontBase(doc,root);
    }
    if(fontBase){
      values[baseKey]=fontBase;
      values['--lv-agy-font-ratio']=String(prefs.fontScale/100);
      values['data-lv-agy-font-measured']='true';
    }
    for(const [name,value] of Object.entries(values)){
      if(name.startsWith('--')){
        if(root.style.getPropertyValue(name)!==value)root.style.setProperty(name,value);
      }else if(root.getAttribute(name)!==value)root.setAttribute(name,value);
    }
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    restore?.();
    if(existing)style.textContent=originalText;
    else style.remove();
  }
  sync();
  return {apply,sync,getPrefs:()=>({...prefs}),dispose};
}
