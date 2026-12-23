"""Offline layout interaction, keyboard, PNG and project round trips."""
import argparse
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
from zlib import crc32

from playwright.sync_api import expect, sync_playwright


def move(page, locator, dx, dy):
    box = locator.bounding_box()
    x, y = (box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=8)
    page.mouse.up()


def check(p, infile, dest, pictures):
    errors = []
    p.set_default_timeout(5500)
    p.context.set_offline(True)
    p.on("pageerror", lambda e: errors.append(str(e)[:120]))
    p.on("request", lambda r: errors.append(r.method)
         if r.url.startswith(("http:", "https:", "ws:", "wss:")) else None)
    p.goto(infile.resolve().as_uri())
    expect(p.locator("#projection")).to_have_attribute("data-tone", "light")
    root = p.locator("#leafvein-layout")

    def ui(q):
        return root.locator("#lv-" + q)

    def number(q, value):
        ui(q).fill(str(value))
        ui(q).press("Enter")
        expect(ui(q)).to_have_value(str(value))

    def snapshot():
        return p.evaluate("windowLayout.snapshot()")

    layer = root.locator('.target[data-key="portrait"]')
    modal = root.locator("dialog")
    default = snapshot()
    p.locator("#layout").click()
    expect(modal).to_be_visible()
    expect(ui("tab-portrait")).to_be_focused()
    move(p, layer, 0, 14)
    assert int(ui("y").input_value()) > 10
    p.keyboard.press("Control+z")
    expect(ui("y")).to_have_value("0")
    p.keyboard.press("Control+Shift+z")
    assert int(ui("y").input_value()) > 10
    move(p, layer.locator('[data-i="3"]'), -15, -35)
    assert int(ui("size").input_value()) < 100
    ui("visible").click()
    expect(layer).to_be_hidden()
    ui("visible").click()
    ui("protect").click()
    number("x", -115)
    number("opacity", 72)
    ui("center").click()
    expect(ui("x")).to_have_value("0")
    expect(ui("opacity")).to_have_value("72")
    p.keyboard.press("Escape")
    assert snapshot() == default
    expect(p.locator("#layout")).to_be_focused()

    p.keyboard.press("Control+Alt+l")
    ui("tab-logo").click()
    p.keyboard.press("Shift+ArrowUp")
    expect(ui("y")).to_have_value("-10")
    ui("tab-meter").click()
    expect(ui("y")).to_have_value("-10")
    number("size", 90)
    if pictures:
        pictures.mkdir(parents=True, exist_ok=True)
        p.mouse.move(0, 0)
        p.wait_for_timeout(250)
        p.screenshot(path=pictures/"layout.png", clip=p.locator("#device").bounding_box())
    ui("tab-logo").click()
    expect(ui("size")).to_have_value("100")
    p.keyboard.press("Control+Enter")
    expect(modal).to_be_hidden()
    result = snapshot()
    assert result["logo"]["y"] == result["meter"]["y"] == -10
    assert result["meter"]["size"] == 90 and result["logo"]["size"] == 100

    with p.expect_download() as project:
        p.locator("#save").click()
    project.value.save_as(dest/"project.json")
    saved = json.loads((dest/"project.json").read_text("utf-8"))
    assert saved["layout"] == result
    p.locator("#export").click()
    with p.expect_download(timeout=15000) as dl:
        p.locator('[data-out="wallpaper"]').click()
    dl.value.save_as(dest/"transfer.png")
    contents = (dest/"transfer.png").read_bytes()
    length = struct.unpack_from(">I", contents, 33)[0]
    chunk = contents[37:41+length]
    assert chunk.startswith(b'tEXtLeafVein.Layout\0') and length < 1100
    assert struct.unpack_from(">I", contents, 41+length)[0] == crc32(chunk)
    assert json.loads(chunk.split(b'\0', 1)[1]) == result

    p.locator("#layout").click()
    ui("reset").click()
    ui("save").click()
    assert snapshot() == default
    p.locator("#project").set_input_files(dest/"project.json")
    expect(p.locator("#toast")).to_have_text("已载入工程。")
    assert snapshot() == result
    broken = json.loads(json.dumps(saved))
    broken["layout"]["logo"]["x"] = "120px"
    p.locator("#project").set_input_files(
        dict(name="out.json", mimeType="application/json", buffer=json.dumps(broken).encode()))
    expect(p.locator("#toast")).to_contain_text("布局参数有误")
    assert snapshot() == result
    del saved["layout"]
    p.locator("#project").set_input_files(
        dict(name="previous.json", mimeType="application/json", buffer=json.dumps(saved).encode()))
    expect(p.locator("#toast")).to_have_text("已载入工程。")
    assert snapshot() == default
    if pictures:
        p.locator('.tones [data-tone="dark"]').click()
        expect(p.locator("#projection")).to_have_attribute("data-tone", "dark")
        p.mouse.move(0, 0)
        p.wait_for_timeout(2650)
        p.screenshot(path=pictures/"studio.png")
    p.locator("#meter").uncheck()
    p.locator("#layout").click()
    ui("tab-meter").click()
    expect(ui("visible")).to_be_disabled()
    expect(root.locator(".hint")).to_contain_text("预览额度面板")
    p.keyboard.press("Escape")
    p.locator("#meter").check()
    for w, h in ((1280, 800), (768, 945), (390, 844), (320, 630)):
        p.set_viewport_size(dict(width=w, height=h))
        p.keyboard.press("Control+Alt+l")
        expect(modal).to_be_visible()
        position = root.locator(".panel").bounding_box()
        assert position["x"] >= 0 and position["x"] + position["width"] <= w + 1
        assert position["y"] >= 0 and position["y"] + position["height"] <= h + 1
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        p.keyboard.press("Escape")
    assert not errors, errors
    print("PASS  drag, resize, undo, focus, keyboard, linked layers, export, old and invalid projects, narrow layouts")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("file", type=Path)
    parser.add_argument("--pictures", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as folder, sync_playwright() as w:
        browser = w.chromium.launch()
        page = browser.new_page(viewport=dict(width=1536, height=936), reduced_motion="reduce",
                                device_scale_factor=2 if args.pictures else 1)
        check(page, args.file, Path(folder), args.pictures)
        if args.pictures:
            (args.pictures/"transfer.png").write_bytes((Path(folder)/"transfer.png").read_bytes())
        browser.close()
