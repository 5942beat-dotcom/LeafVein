function leafHotkeys(){
  const HOTKEYS=Object.freeze([
    {id:'focus',key:'F',label:'专注模式'},
    {id:'appearance',key:'D',label:'外观切换'},
    {id:'mute',key:'M',label:'开屏声音切换'},
    // layout.js owns this binding even when efficiency shortcuts are disabled.
    {id:'layout',key:'L',label:'窗口布局',readOnly:true}
  ].map(item=>Object.freeze({...item,shortcut:'Ctrl+Alt+'+item.key})));

  function normalizeHotkeyPrefs(value){
    const enabled=value&&typeof value==='object'&&!Array.isArray(value)
      ?Object.getOwnPropertyDescriptor(value,'enabled')?.value:undefined;
    return {enabled:typeof enabled==='boolean'?enabled:true};
  }

  function matchHotkey(event){
    if(!event?.ctrlKey||!event.altKey||event.shiftKey||event.metaKey)return null;
    let key=event.key;
    if(key===undefined||key===''){
      if(typeof event.code!=='string'||!/^Key[A-Z]$/.test(event.code))return null;
      key=event.code.slice(3);
    }
    if(typeof key!=='string')return null;
    key=key.toUpperCase();
    return HOTKEYS.find(item=>!item.readOnly&&item.key===key)?.id??null;
  }

  const modal='dialog[open],[aria-modal=true]:not([hidden]):not([aria-hidden=true])';
  function blocksHotkey(node){
    if(!node)return false;
    if(node.isContentEditable||/^(input|textarea|select)$/i.test(node.tagName))return true;
    if(typeof node.closest!=='function')return false;
    if(node.closest('input,textarea,select')||node.closest(modal))return true;
    const editor=node.closest('[contenteditable]');
    return !!editor&&editor.getAttribute?.('contenteditable')?.toLowerCase()!=='false';
  }

  function shouldSuppressHotkey(event){
    if(!event||event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat)return true;
    try{
      if(blocksHotkey(event.target))return true;
      const path=typeof event.composedPath==='function'?event.composedPath():null;
      if(Array.isArray(path)&&path.some(blocksHotkey))return true;
      const target=event.currentTarget||event.target;
      const doc=event.target?.ownerDocument||event.view?.document||target?.document||target?.ownerDocument||target;
      // Follow focus into shadow roots even when composedPath is unavailable.
      const seen=new Set();
      for(let root=doc;root;root=root.activeElement?.shadowRoot){
        if(seen.has(root)||root.querySelector?.(modal)||blocksHotkey(root.activeElement))return true;
        seen.add(root);
      }
      return false;
    }catch{
      // Don't consume a keystroke if the event's DOM cannot be inspected safely.
      return true;
    }
  }

  // One live binding per target; a stale disposer must not remove its replacement.
  const bindings=new WeakMap();
  function attachHotkeys(target,handlers={}){
    if(typeof target?.addEventListener!=='function'||typeof target.removeEventListener!=='function'){
      return function dispose(){};
    }
    bindings.get(target)?.();
    function keydown(event){
      const id=matchHotkey(event);
      if(!id||typeof handlers?.[id]!=='function'||!normalizeHotkeyPrefs(handlers).enabled)return;
      if(shouldSuppressHotkey(event))return;
      event.preventDefault();
      handlers[id](event);
    }
    const options={capture:true};
    function dispose(){
      if(bindings.get(target)!==dispose)return;
      bindings.delete(target);
      target.removeEventListener('keydown',keydown,options);
    }
    target.addEventListener('keydown',keydown,options);
    bindings.set(target,dispose);
    return dispose;
  }

  return {HOTKEYS,normalizeHotkeyPrefs,matchHotkey,shouldSuppressHotkey,attachHotkeys};
}

if(typeof module!=='undefined'&&module.exports)module.exports=leafHotkeys();
