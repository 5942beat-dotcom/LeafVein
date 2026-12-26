"""Exercise the built offline workbench, including real downloads and reimports.

python tests/studio.py dist/Studio.html
Requires Playwright and its Chromium browser. No live app or login is needed.
"""
import argparse
import base64
import json
from pathlib import Path
import struct
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect


ROOT = Path(__file__).resolve().parents[1]


def run_node(script, *args):
    process = subprocess.run(["node", ROOT / script, *args], capture_output=True,
                             text=True, encoding="utf-8", timeout=35)
    assert process.returncode == 0, process.stderr[:600]
    return json.loads(process.stdout)


def export(page, kind, output):
    page.locator("#export").click()
    with page.expect_download(timeout=12000) as dl:
        page.locator(f'button[data-out="{kind}"]').click()
    dl.value.save_as(output)


def confirm_project(page, pictures):
    dialog = page.get_by_role("dialog", name="将原图保存到工程中？")
    cancel = page.get_by_role("button", name="取消", exact=True)
    include = page.get_by_role("button", name="包含原图并保存", exact=True)
    downloads = []
    page.on("download", lambda item: downloads.append(item))
    for tone, key in (("light", "Enter"), ("dark", "Escape")):
        page.locator(f'.tones [data-tone="{tone}"]').click()
        page.locator("#save").click()
        expect(dialog).to_have_attribute("data-tone", tone)
        expect(dialog).to_contain_text("完整原图")
        expect(dialog).to_contain_text("授权")
        expect(cancel).to_be_focused()
        if pictures:
            dialog.screenshot(path=pictures / f"save-{tone}.png")
        page.keyboard.press(key)
        expect(dialog).to_be_hidden()
        expect(page.locator("#save")).to_be_focused()
    original_size = page.viewport_size
    page.set_viewport_size(dict(width=320, height=280))
    page.locator("#save").click()
    expect(cancel).to_be_in_viewport(ratio=1)
    expect(include).to_be_in_viewport(ratio=1)
    assert dialog.evaluate("d=>[d,d.querySelector('.dialogPage')].every(e=>e.scrollWidth<=e.clientWidth+1)")
    page.locator("#close").click()
    page.set_viewport_size(original_size)
    page.locator("#export").click()
    expect(page.locator("#saveActions")).to_be_hidden()
    page.keyboard.press("Escape")
    assert not downloads, "A dismissed prompt downloaded the original image"
    page.locator("#save").click()
    page.keyboard.press("Tab")
    expect(include).to_be_focused()
    with page.expect_download(timeout=15000) as dl:
        page.keyboard.press("Enter")
    expect(dialog).to_be_hidden()
    assert len(downloads) == 1
    return dl.value


def check(page, work, infile, sample, pictures):
    errors, network = [], []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.on("request", lambda r: network.append(r.method)
            if r.url.startswith(("https:", "http:", "ws:", "wss:")) else None)
    def unexpected_dialog(dialog):
        errors.append(f"Unexpected native prompt: {dialog.type}")
        dialog.dismiss()
    page.on("dialog", unexpected_dialog)
    page.context.set_offline(True)
    page.goto(infile.resolve().as_uri())
    expect(page.locator("#projection")).to_have_attribute("data-tone", "light")
    assert page.evaluate("window.ready") and not errors, errors
    is_print = page.locator('[data-source="print"]').count() == 1
    expect(page.locator("#info")).to_contain_text("示例")
    expect(page.locator(".rl09-usage")).to_be_visible()
    if pictures:
        pictures.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=pictures / "day.png")
    page.locator("#about").click()
    page.locator("details summary").click()
    expect(page.locator("#dialog pre")).to_contain_text("叶脉 LeafVein 禁止有偿再分发许可协议 1.0")
    expect(page.locator("#dialog pre")).to_contain_text("MIT License")
    expect(page.locator("#dialog pre")).to_contain_text("Copyright (c) 2026 5942beat-dotcom and LeafVein contributors")
    expect(page.locator("#dialog pre")).to_contain_text("Permission is hereby granted, free of charge")
    expect(page.locator("#dialog pre")).to_contain_text("鹰角")
    page.locator("#close").click()
    expect(page.locator("#about")).to_be_focused()
    page.locator('.tones [data-tone="dark"]').click()
    expect(page.locator("#projection")).to_have_attribute("data-tone", "dark")
    if not is_print:
        assert page.evaluate("Array.from(art.getContext('2d').getImageData(1920,1080,1,1).data)") == [24,24,24,255]
    assert page.locator('#projection').evaluate('e=>getComputedStyle(e).backgroundColor') == 'rgb(24, 24, 24)'
    assert page.locator('.composer').evaluate('e=>getComputedStyle(e).backgroundColor') == 'rgb(40, 40, 40)'
    if is_print:
        # The night variant is a separately composed image, with no inversion.
        assert page.evaluate("""()=>{
          const test=makeCanvas(3840,2160), c=test.getContext('2d');
          c.drawImage(nightPlate,0,0);
          const out=art.getContext('2d');
          return [[1920,1080,1,1],[3400,735,120,150]].every(rect=>{
            const actual=out.getImageData(...rect).data;
            return c.getImageData(...rect).data.every((n,i)=>n===actual[i]);
          });
        }""")
    if pictures:
        page.screenshot(path=pictures / "night.png")
    page.locator('#views [data-view="portrait"]').click()
    expect(page.locator("#info")).to_contain_text("右栏")
    page.locator('#views [data-view="paper"]').click()
    expect(page.locator("#sheet")).to_be_visible()
    page.locator('#views [data-view="app"]').click()
    page.locator("#meter").uncheck()
    expect(page.locator(".rl09-usage")).to_be_hidden()
    for kind, name in (("skin","theme.zip"),("wallpaper","image.png"),("colors","palette.txt")):
        export(page, kind, work / name)
    png = (work/"image.png").read_bytes()
    assert struct.unpack(">II",png[16:24]) == (3840,2160)
    assert len(png) <= 10485760
    color = (work/"palette.txt").read_text("utf-8")
    # Exercise manual copying without reading or writing the desktop clipboard.
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})")
    page.locator("#copy").click()
    field = page.get_by_role("textbox", name="Codex 配色")
    expect(field).to_be_focused()
    expect(field).to_have_value(color)
    assert field.evaluate("e=>e.selectionStart===0 && e.selectionEnd===e.value.length")
    page.keyboard.press("Escape")
    expect(page.locator("#copy")).to_be_focused()
    assert color.startswith("codex-theme-v1:")
    palette = json.loads(color.split(":",1)[1])
    assert palette["variant"] == "dark"
    assert palette["theme"]["surface"] == "#181818" and palette["theme"]["accentSource"] == "chatgpt"
    assert palette["theme"]["semanticColors"] == {
        "diffAdded":"#40C977", "diffRemoved":"#FA423E", "skill":"#AD7BF9"}
    source, stage = work/"source", work/"stage"
    stage.mkdir()
    with ZipFile(work/"theme.zip") as z:
        assert not z.testzip()
        assert sorted(z.namelist()) == ["background.png", "theme.css", "theme.json"]
        assert z.read("background.png") == png
        assert json.loads(z.read("theme.json"))["id"] == "leafvein"
        z.extractall(source)
    assert run_node("engine/assets/theme-package-validator.mjs","--source",source,
                    "--stage",stage,"--client-version","1.10.2","--platform","windows")["safeCssStatus"] == "validated"
    assert run_node("engine/scripts/injector.mjs","--check-payload","--theme-dir",stage)["pass"]
    page.locator('[data-source="ginkgo"]').click()
    page.locator("#picture").set_input_files(sample)
    expect(page.locator('[data-source="custom"]')).to_have_attribute("aria-pressed", "true", timeout=12000)
    page.locator("#label").fill("TEST 03")
    page.locator("#dots").uncheck()
    page.locator("#opacity").press("ArrowRight")
    doc = work/"local.json"
    confirm_project(page, pictures).save_as(doc)
    model = json.loads(doc.read_text(encoding="utf-8"))
    assert model["settings"]["opacity"] == 43 and model["picture"].startswith("data:image/")
    assert base64.b64decode(model["picture"].split(",",1)[1]) == sample.read_bytes()
    page.locator("#reset").click()
    page.locator("#project").set_input_files(doc)
    expect(page.locator("#label")).to_have_value("TEST 03",timeout=12000)
    expect(page.locator("#dots")).not_to_be_checked()
    expect(page.locator("#opacity")).to_have_value("43")
    page.locator("#picture").set_input_files(dict(name="bad.png",mimeType="image/png",buffer=b"not an image file"*8))
    expect(page.locator("#toast")).to_have_text("无法识别图片格式。")
    model["settings"]["zoom"] = 151
    model["picture"] = None
    bad = work/"bad.json"
    bad.write_text(json.dumps(model),encoding="utf-8")
    page.locator("#project").set_input_files(bad)
    expect(page.locator("#toast")).to_have_text("工程格式或参数有误。")
    expect(page.locator("#label")).to_have_value("TEST 03")
    page.locator("#play").click()
    expect(page.locator("#toast")).to_contain_text("减少动态")
    page.emulate_media(reduced_motion="no-preference")
    page.locator("#play").click()
    expect(page.locator("main")).to_have_attribute("data-rl09-entry","play")
    assert page.locator("main").evaluate("e=>e.style.getPropertyValue('--rl09-length')") == "2800ms"
    expect(page.locator("main[data-rl09-entry]")).to_have_count(0, timeout=5000)
    for width,height in [(1024,768),(390,844)]:
        page.set_viewport_size(dict(width=width,height=height))
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
    assert not errors and not network,(errors,network)
    print("PASS  offline Studio, light/dark, copy fallback, 3 exports, engine, cancel/confirm, original image, round trip, invalid inputs, reduced motion, 2.8 s reveal, layout")


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("file",type=Path)
    ap.add_argument("--sample",type=Path,default=ROOT/"themes/background.png")
    ap.add_argument("--pictures",type=Path)
    args=ap.parse_args()
    with TemporaryDirectory() as tmp, sync_playwright() as p:
        browser=p.chromium.launch()
        page=browser.new_page(viewport=dict(width=1536,height=960),reduced_motion="reduce")
        check(page,Path(tmp),args.file,args.sample,args.pictures)
        browser.close()
