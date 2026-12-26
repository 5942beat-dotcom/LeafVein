// SPDX-License-Identifier: MIT
export function bgAlpha(color){
  const text=String(color??'').trim().toLowerCase();
  if(!text||text==='transparent')return 0;
  const match=/^(rgba?|hsla?|hwb|(?:ok)?lab|(?:ok)?lch|color)\(([^()]*)\)$/.exec(text);
  if(!match)return 0;
  const [channels,slash,...extra]=match[2].split('/');
  if(extra.length)return 0;
  const parts=channels.trim().split(/\s*,\s*|\s+/);
  if(match[1]==='color')parts.shift(); // color space, e.g. display-p3
  const alpha=slash??(parts.length===4&&channels.includes(',')?parts.pop():'1');
  if(parts.length!==3||parts.includes(''))return 0;
  const value=alpha.trim();
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?%?$/.test(value))return 0;
  const n=value.endsWith('%')?Number(value.slice(0,-1))/100:Number(value);
  return Math.max(0,Math.min(1,n));
}

export function hasOpaqueBg(style){
  const image=style?.backgroundImage?.trim().toLowerCase();
  return bgAlpha(style?.backgroundColor)>0.02||!!(image&&image!=='none');
}

// Accept both DOMRects and the layout model's left/top/width/height boxes.
function box(rect){
  if(!rect)return null;
  // A DOMRect can have ordered edges even when its width or height is negative.
  const {width,height}=rect;
  if(width!==undefined&&(!Number.isFinite(width)||width<=0))return null;
  if(height!==undefined&&(!Number.isFinite(height)||height<=0))return null;
  const left=rect.left??rect.x??0,top=rect.top??rect.y??0;
  const right=rect.right??left+width,bottom=rect.bottom??top+height;
  if(![left,top,right,bottom,right-left,bottom-top].every(Number.isFinite)||right<=left||bottom<=top)return null;
  return {left,top,right,bottom,width:right-left,height:bottom-top};
}

export function isFullPaneCanvasRect(rect,paneBounds){
  const r=box(rect),p=box(paneBounds);
  if(!r||!p||Math.abs(r.left-p.left)>48||Math.abs(r.right-p.right)>48)return false;
  const width=Math.min(r.right,p.right)-Math.max(r.left,p.left);
  const height=Math.min(r.bottom,p.bottom)-Math.max(r.top,p.top);
  return width>=p.width*0.85&&height>=p.height*0.70;
}

// The caller supplies the measured overview host. Report the visible intersection
// even in keep mode; only avoidance changes the portrait's position or visibility.
export function computeOverviewAvoidance({paneBounds,overviewRect,portraitRect,mode='avoid'}={}){
  const p=box(paneBounds),o=box(overviewRect),r=box(portraitRect);
  const result={collides:false,overlapArea:0,shiftY:0,hidePortrait:false,mode:mode==='keep'?'keep':'avoid'};
  if(!p||!o||!r)return result;
  const width=Math.min(p.right,o.right,r.right)-Math.max(p.left,o.left,r.left);
  const height=Math.min(p.bottom,o.bottom,r.bottom)-Math.max(p.top,o.top,r.top);
  if(width<=0||height<=0)return result;
  result.collides=true;
  result.overlapArea=width*height;
  if(result.mode==='avoid'){
    const needed=o.bottom-r.top;
    result.shiftY=Math.min(needed,Math.max(0,p.bottom-r.bottom));
    result.hidePortrait=result.shiftY<needed;
  }
  return result;
}

const host='data-lv-agy-host',canvas='data-lv-agy-canvas',bg='data-lv-agy-bg';
const overlays=['[data-testid="overview-panel-host"]','dialog','[role="dialog"]','[role="alertdialog"]','[aria-modal="true"]'];
const css=`[${host}][${bg}], [${host}] [${bg}], [${host}] [${canvas}] {
  background-color: transparent !important;
  background-image: none !important;
}`;

function themeSignature(doc,pane){
  return JSON.stringify([doc.documentElement,doc.body,pane].map(node=>[
    node?.className,node?.getAttribute('data-theme'),node?.getAttribute('data-color-mode'),
    node?.getAttribute('data-vscode-theme-id'),node?.getAttribute('style')
  ]));
}

export function createCanvasShield({doc=globalThis.document,win=doc?.defaultView??globalThis.window,
  paneSelector,canvasSkipSelector,ancestorSkipSelector,styleId='lv-agy-canvas-shield'}={}){
  let style=null,current=null,signature=null,ownsHost=false;
  const marked=new Map();

  function connected(node){
    return !!node&&(!node.ownerDocument||node.ownerDocument===doc)&&
      (node.isConnected??doc.documentElement?.contains?.(node)??true);
  }
  function excluded(node){
    return overlays.some(selector=>node.closest(selector))||
      (canvasSkipSelector&&node.closest(canvasSkipSelector))||
      (ancestorSkipSelector&&node.closest(ancestorSkipSelector));
  }
  function unmark(node,attr){
    if(node.getAttribute(attr)==='')node.removeAttribute(attr);
  }
  function restore(removeStyle=false){
    if(ownsHost)unmark(current,host);
    ownsHost=false;
    for(const [node,attr] of marked)unmark(node,attr);
    marked.clear();
    current=null;
    signature=null;
    if(removeStyle&&style){style.remove();style=null}
    else if(style&&!style.disabled)style.disabled=true;
  }

  function update({pane,composer,bounds,left,right,quiet}={}){
    if(quiet)return restore();
    pane??=paneSelector&&doc?.querySelector(paneSelector);
    if(!doc?.head||!win?.getComputedStyle||!connected(pane)||excluded(pane)||composer?.contains(pane))return restore();
    const frame=box(bounds??pane.getBoundingClientRect());
    if(!frame)return restore();
    const theme=themeSignature(doc,pane);
    // Our own CSS masks the original computed backgrounds. Only unmask them
    // for a new pane/theme, never on every MutationObserver callback.
    if(current!==pane||signature!==theme)restore();
    current=pane;
    signature=theme;
    const existing=doc.getElementById(styleId);
    if(existing&&existing!==style)return restore();
    if(!existing){
      if(!style||!style.parentNode){
        style=doc.createElement('style');
        style.id=styleId;
        style.textContent=css;
        doc.head.appendChild(style);
      }else if(style.id!==styleId)style.id=styleId;
    }

    const next=new Map(),seen=new Set();
    function inPane(node){
      return connected(node)&&pane.contains(node)&&(!paneSelector||node.closest(paneSelector)===pane)&&!excluded(node);
    }
    function consider(node,attr){
      if(seen.has(node))return;
      seen.add(node);
      if(node!==pane){
        if(!inPane(node)||composer?.contains(node))return;
        if(!isFullPaneCanvasRect(node.getBoundingClientRect(),frame))return;
      }
      if(marked.has(node)||hasOpaqueBg(win.getComputedStyle(node)))next.set(node,attr);
    }
    consider(pane,bg);
    // A composer in a nested pane or modal must not enlist its outer ancestors.
    if(inPane(composer)){
      for(let node=composer.parentElement;node&&node!==pane;node=node.parentElement)consider(node,bg);
    }

    // Gutter widths are local to the pane; hit testing uses viewport pixels.
    // Walk the entire stack to catch opaque siblings behind transparent layers.
    if(doc.elementsFromPoint){
      const inset=width=>Math.min(width/2,24,frame.width/2);
      const xs=[];
      if((left??48)>0)xs.push(frame.left+inset(left??48));
      if((right??48)>0)xs.push(frame.right-inset(right??48));
      for(const x of xs){
        for(const fraction of [0.2,0.5,0.8]){
          for(const node of doc.elementsFromPoint(x,frame.top+frame.height*fraction))consider(node,canvas);
        }
      }
    }
    for(const [node,attr] of marked){
      if(next.get(node)!==attr){unmark(node,attr);marked.delete(node)}
    }
    if(!pane.hasAttribute(host)){pane.setAttribute(host,'');ownsHost=true}
    for(const [node,attr] of next){
      if(!node.hasAttribute(attr)){
        node.setAttribute(attr,'');
        marked.set(node,attr);
      }
    }
    if(style.disabled)style.disabled=false;
  }
  return {update,restore,dispose:()=>restore(true)};
}
