"""Render the approved branding components. No host files, code or release art enter Git."""
import base64, hashlib, re, struct, sys, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright

def check(ok, message):
    if not ok:
        raise ValueError(message)

def uri(data, kind):
    return 'data:image/'+kind+';base64,'+base64.b64encode(data).decode()

def create(web, archive, out):
    out.mkdir(parents=True, exist_ok=True)
    art=web/'画面'
    text=(web/'agy.html').read_text('utf-8-sig')
    portrait=re.search(r'<div class="profile" aria-hidden="true">.*?class="sidecode">[^<]*</span></div>', text, re.S)[0]
    brand=re.search(r'<span class="brand"><svg.*?</small></span></span>', text, re.S)[0]
    css=(web/'visual.css').read_text('utf-8-sig').replace('@import url("画面/screen.css");',(art/'screen.css').read_text('utf-8-sig'))
    css=css.replace('画面/hex.svg',uri((art/'hex.svg').read_bytes(),'svg+xml'))
    actor=(art/'salute.png').read_bytes()
    check(hashlib.sha256(actor).hexdigest()=='87d262b7b0a3fa62bca598866483ff4e9b53474822f5237f855344adf9e05656','salute.png')
    portrait=portrait.replace('画面/salute.png',uri(actor,'png'))
    check('src="data:image/png' in portrait, 'Image path changed')
    with zipfile.ZipFile(archive) as z:
        icon=z.read('rhinelab-dew/assets/logo.svg')
    markup=('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">'
            '<style>'+css+' html:root,body{background:transparent!important} body{width:520px;padding:40px}'
            '#photo{width:372px}.profile .figure{opacity:1}.profile>.orbit{opacity:.87}.profile .hex{opacity:.48}'
            '.profile .plate-line{border-color:#b7b8ab}.profile .watermark{color:#302f251c}'
            '#top{font-size:18px;display:inline-flex;line-height:1}</style>'
            '<div id="top">'+brand+'</div><div id="photo">'+portrait+'</div>')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',args=['--disable-background-networking'])
        page=browser.new_page(offline=True,java_script_enabled=True,device_scale_factor=3,viewport={'width':600,'height':810})
        page.set_content(markup)
        page.evaluate("document.fonts.ready")
        page.evaluate("Promise.all(Array.from(document.images,i=>i.decode()))")
        for key,sel in [('profile','#photo'),('mark','#top')]:
            page.locator(sel).screenshot(path=out/(key+'.png'),omit_background=True,animations='disabled')
        page.close()
        page=browser.new_page(offline=True,viewport={'width':270,'height':270})
        page.set_content('<style>html,body{margin:0}</style><img src="'+uri(icon,'svg+xml')+'">')
        page.evaluate("document.images[0].decode()")
        parts=[]
        for size in [16,24,32,48,64,128,256]:
            page.locator('img').evaluate('(el,n)=>el.width=n',size)
            parts.append((size,page.locator('img').screenshot(omit_background=True)))
        header=struct.pack('<HHH',0,1,len(parts))
        payload=b''
        for n,data in parts:
            header+=struct.pack('<BBBBHHII',n%256,n%256,0,0,1,32,len(data),6+16*len(parts)+len(payload))
            payload+=data
        (out/'Dew.ico').write_bytes(header+payload)
        browser.close()
    print({f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in out.iterdir() if f.is_file()})

if __name__=='__main__':
    create(*(Path(p) for p in sys.argv[1:]))
