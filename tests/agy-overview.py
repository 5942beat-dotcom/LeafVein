"""Exercise the packaged wallpaper in a local, offline AGY layout fixture."""
from pathlib import Path
import base64, json, sys, zipfile
from playwright.sync_api import sync_playwright

def exercise(browser, folder, dist, edition):
    with zipfile.ZipFile(dist/("MorningDew-1.0.1"+edition+"-win-x64.zip")) as bundle:
        def read(name):return bundle.read("rhinelab-dew/"+name)
        original=Path(__file__).resolve().parents[1]/"agy"/"plugin"/"wallpaper.js"
        assert read("wallpaper.js")==original.read_bytes()
        wallpaper=read("wallpaper.js").decode("utf8")
        model=read("sidecars/opening/layout-model.mjs").decode("utf8")
        ext=read("dew-agy-ext.js").decode("utf8")
        images=[base64.b64encode(read("assets/"+name+".png")).decode("ascii") for name in ("day","night")]
    label=edition.strip("-") or "Effects"
    page=browser.new_page(offline=True,reduced_motion="reduce",viewport={"width":2412,"height":1036})
    errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    # AGY 2.43.1 nests both the conversation and a small floating card in a full-size host.
    page.set_content("""<!doctype html><meta charset=utf-8><style>
        body{margin:0} main{position:absolute;inset:46px 8px 8px 257px;background:white;overflow:hidden}
        #host{position:relative;width:100%;height:100%;display:flex}
        .conversation{position:absolute;inset:0}
        .surface-composer{position:absolute;width:768px;bottom:20px;left:50%;transform:translateX(-50%);height:80px;border-radius:12px;background:#f4f4f3}
        #card{position:absolute;right:12px;top:12px;width:320px;height:265px;z-index:30;background:#fafafa;box-shadow:0 3px 12px #bbb;border-radius:12px}
        </style><main data-main-content-body><div id=host data-testid=overview-panel-host>
        <div class=conversation><div class=surface-composer></div></div><div aria-hidden=true></div>
        <div id=card data-testid=overview-panel-host-gutter></div></div></main>""")
    assert page.evaluate(ext)
    page.evaluate("""async source=>{
      const {leafLayoutModel}=await import('data:text/javascript;charset=utf-8,'+encodeURIComponent(source))
      const model=leafLayoutModel()
      window.saved=model.defaults()
      window.original=JSON.stringify(saved)
      globalThis[Symbol.for('rhine.dew.panel.v1')]={
          fit:area=>model.solve(saved,area),placeCaption:(geo,value)=>window.caption=geo&&value
      }
      window.card=document.querySelector('#card');window.wrapper=document.querySelector('#host')
      window.snapshot=()=>{
        const node=document.querySelector('rhine-dew-print').shadowRoot.querySelector('.right')
        const box=n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height].map(Math.round)}
        const r=node.getBoundingClientRect(), o=card.getBoundingClientRect()
        const hit=r.right>o.left&&r.left<o.right&&r.bottom>o.top&&r.top<o.bottom
        const state=paper.state()
        return {overview:box(card),portrait:box(node),avoid:state.overviewAvoided,visible:!node.hidden && r.width>0,
          overlap:hit,settings:JSON.stringify(saved)===original,connected:state.connected,
          caption:!caption||Math.abs((r.left+r.right)*.5-document.querySelector('main').getBoundingClientRect().x-(caption.left+caption.width/2))<1}
      }
    }""",model)
    paper=page.evaluate_handle(wallpaper)
    assert page.evaluate("async ([controller,images])=>{window.paper=controller;return await paper.install(...images)}",[paper,images])
    results={}
    def check(case,visible=True,avoid=False):
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))")
        r=page.evaluate("()=>snapshot()")
        assert r["connected"] and r["visible"]==visible and r["avoid"]==avoid,(label,case,r)
        assert r["caption"] and (not avoid or not r["overlap"]),(label,case,r)
        results[case]=r
        return r
    first=check("reported-geometry",avoid=True)
    assert first["overview"]==[2072,58,320,265] and first["portrait"][1]>=331 and first["portrait"][2]>=300,first
    if edition:page.screenshot(path=str(folder/"overview.png"))
    page.evaluate("card.remove()")
    plain=check("host-without-card")
    assert plain["portrait"][2]>first["portrait"][2]
    page.evaluate("wrapper.append(card)")
    check("reopened",avoid=True)
    page.evaluate("card.style.height='680px'")
    check("tall-card",avoid=True)
    page.evaluate("card.hidden=true")
    check("collapsed")
    page.evaluate("card.hidden=false;card.style.height='265px';card.style.opacity='0'")
    check("transparent")
    page.evaluate("card.style.opacity='1';card.style.visibility='hidden'")
    check("invisible")
    page.evaluate("card.style.visibility='visible'")
    check("restored",avoid=True)
    page.evaluate("paper.configure({overviewAvoidance:'keep'})")
    assert check("explicit-keep")["portrait"]==plain["portrait"]
    page.evaluate("paper.configure({overviewAvoidance:'avoid',quiet:true})")
    check("focus",False)
    page.evaluate("paper.configure({overviewAvoidance:'avoid'})")
    check("exit-focus",avoid=True)
    page.evaluate("card.remove();wrapper.removeAttribute('data-testid');card.dataset.testid='overview-panel-host';wrapper.parentElement.append(card);paper.sync()")
    check("standalone",avoid=True)
    page.evaluate("card.remove();wrapper.dataset.testid='overview-panel-host';card.dataset.testid='overview-panel-host-gutter';wrapper.append(card);paper.sync()")
    page.set_viewport_size({"width":1600,"height":900})
    check("smaller",avoid=True)
    page.set_viewport_size({"width":2412,"height":1036})
    page.evaluate("wrapper.replaceWith(wrapper.cloneNode(true));window.wrapper=document.querySelector('#host');window.card=document.querySelector('#card');paper.sync()")
    check("switch-conversation",avoid=True)
    assert all(r["settings"] for r in results.values())
    page.evaluate("saved.portrait.show=false;paper.sync()")
    check("explicit-hide",False)
    page.evaluate("paper.dispose()")
    assert not page.locator("rhine-dew-print").count() and not errors,errors
    page.close()
    print(label,len(results),"cases",first,flush=True)
    return results

if __name__=="__main__":
    assert __debug__
    dist,folder=map(Path,sys.argv[1:])
    folder.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge",headless=True,args=["--disable-background-networking"])
        evidence={ed:exercise(browser,folder,dist,ed) for ed in ("-Voice","")}
        browser.close()
    (folder/"overview.json").write_text(json.dumps(evidence,ensure_ascii=False,indent=2),encoding="utf8")
