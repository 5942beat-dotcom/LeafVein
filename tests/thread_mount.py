"""Offline regression for a loading page, same-shell remount and late editor.

Run python tests/thread_mount.py <package-directory> for either edition.
"""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

from navigation import SHELL, install, load


PAGE = SHELL + """
<script>
// Observe the browser boundaries, independent of the layout implementation.
const NativeResize = ResizeObserver;
current().style.setProperty('--preview','240px');
const probe = {reads:[], resets:[], editorObserved:false, sizes:[]};
let stage='', inMutation=false;
window.MutationObserver=class extends MutationObserver {
  constructor(callback){
    super(function(...args){
      inMutation=true;
      try {return callback.apply(this,args)} finally {inMutation=false}
    });
  }
};
function guard(name,read){
  return function(...args){
    if(stage && inMutation && this.closest('main'))probe.reads.push(stage+':'+this.tagName+'.'+name);
    return read.apply(this,args);
  }
}
for(const key of ['getBoundingClientRect','getClientRects'])
  Element.prototype[key]=guard(key,Element.prototype[key]);
for(const type of ['client','offset','scroll']){
  const proto=type==='offset'?HTMLElement.prototype:Element.prototype;
  for(const dim of ['Width','Height','Left','Top']){
    const key=type+dim,prop=Object.getOwnPropertyDescriptor(proto,key);
    Object.defineProperty(proto,key,{...prop,get:guard(key,prop.get)});
  }
}
window.ResizeObserver=class extends NativeResize {
  observe(node,options){
    if(stage==='editor'){
      if(node.matches('main,.thread-scroll-container'))probe.resets.push(node.tagName);
      if(node.matches('.composer-surface-chrome'))probe.editorObserved=true;
    }
    return super.observe(node,options);
  }
};
const firstSize=node=>new Promise((resolve,reject)=>{
  // This test observer was created after installation. Its first delivery
  // sees the decorations as positioned by the renderer in the same pass.
  const watch=new NativeResize(()=>{
    watch.disconnect();
    clearTimeout(deadline);
    const width=n=>n.getBoundingClientRect().width;
    probe.sizes.push([stage,width(node),width(carrier())]);
    // Replace the next pane outside the current observer delivery loop.
    requestAnimationFrame(resolve);
  });
  const deadline=setTimeout(()=>reject(Error('No resize for '+stage)),2000);
  watch.observe(node);
});
async function remount(){
  const main=pages[1].querySelector('main'),lane=main.querySelector('.lane');
  probe.before=carrier().getBoundingClientRect().width;
  stage='loading';
  lane.innerHTML='<span hidden data-thread-opening-pending></span>';
  select(1);
  await firstSize(main);
  probe.marked=main.dataset.dsPart==='main';
  for(const [phase,preview] of [['arrive',710],['replace',780]]){
    stage=phase;
    main.style.setProperty('--preview',preview+'px');
    const thread=route().querySelector('.thread-scroll-container');
    lane.replaceChildren(thread);
    await firstSize(thread);
    probe.marked &&= thread.dataset.dsPart==='thread';
  }
  stage='editor';
  const editor=route().querySelector('.composer-surface-chrome');
  const draft=document.createElement('textarea');
  draft.value='Draft';
  editor.append(draft);
  lane.append(editor);
  draft.focus();
  draft.setSelectionRange(1,4);
}
</script>"""


def exercise(page, fixture, script):
    install(page, fixture, script)
    page.evaluate("remount()")
    page.wait_for_function("probe.editorObserved")
    result = page.evaluate("""async () => {
      // A disconnected observer would also report zero re-registrations.
      // Verify it still follows a splitter drag with the editor focused.
      stage='split';
      current().style.setProperty('--preview','820px');
      await firstSize(current().querySelector('.thread-scroll-container'));
      const draft=current().querySelector('textarea');
      return {...probe, errors:renderErrors, focused:document.activeElement===draft,
        draft:[draft.value,draft.selectionStart,draft.selectionEnd]};
    }""")
    print(json.dumps(result), flush=True)
    assert not result['errors'] and result['marked']
    assert result['before'] == 1120
    assert result['sizes'] == [['loading', 1360, result['before']],
                               ['arrive', 650, 650], ['replace', 580, 580],
                               ['split', 540, 540]]
    assert result['focused'] and result['draft'] == ['Draft', 1, 4]
    assert not result['reads'] and not result['resets'], result


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture = Path(temp) / 'mount.html'
        fixture.write_text(PAGE, encoding='utf8')
        browser = pw.chromium.launch()
        page = browser.new_page(viewport=dict(width=1680, height=920))
        page.context.set_offline(True)
        page.set_default_timeout(3500)
        exercise(page, fixture, load(Path(sys.argv[1]).resolve(), Path(temp)))
        browser.close()
        print('PASS first resize, transition, replacement and late editor')
