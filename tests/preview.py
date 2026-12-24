"""Run with python tests/preview.py <extracted release directory>."""
from pathlib import Path
from tempfile import TemporaryDirectory
import shutil
import sys
import time

from playwright.sync_api import expect, sync_playwright


def check(root):
    entry = root / "开屏预览.html"
    assert entry.is_file(), "Use an extracted build with both films"
    errors, external = [], []
    with sync_playwright() as pw, TemporaryDirectory() as scratch:
        browser = pw.chromium.launch(args=["--mute-audio"])
        try:
            page = browser.new_page(offline=True, reduced_motion="no-preference")
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on("request", lambda r: external.append(r.url) if r.url.startswith(("https:", "http:")) else None)

            # The preview must fail visibly if someone copies just the HTML.
            single = Path(scratch) / entry.name
            shutil.copyfile(entry, single)
            page.goto(single.as_uri())
            page.locator('.cut[data-cut="full"]').click()
            expect(page.locator("#error")).to_contain_text("cinema", timeout=10000)
            expect(page.locator("#setup")).to_be_visible()

            page.goto(entry.as_uri())
            for width in (375, 820, 1440):
                page.set_viewport_size({"width": width, "height": 720})
                assert page.locator("#setup").evaluate("e => e.scrollWidth <= e.clientWidth")
            page.locator("#tone").click()
            expect(page.locator("html[data-dark]")).to_have_count(1)

            for cut, duration in (("short", 6), ("full", 14)):
                page.locator("#sound").set_checked(cut == "short")
                page.locator(f'.cut[data-cut="{cut}"]').click()
                video = page.locator("#host #lv-cinema video")
                expect(video).to_have_count(1)
                deadline = time.monotonic() + 10
                while not video.evaluate("v => v.currentTime > 0 && v.readyState >= 2"):
                    if time.monotonic() >= deadline:
                        raise AssertionError(f"{cut} did not start")
                    page.wait_for_timeout(50)
                assert video.evaluate("v => [v.videoWidth, v.videoHeight, Math.round(v.duration), v.muted]") == [
                    3840, 2160, duration, cut != "short"
                ]
                page.keyboard.press("m")
                assert video.evaluate("v => v.muted") == (cut == "short")
                size = page.locator("#measure").inner_text()
                page.keyboard.press("ArrowLeft")
                expect(page.locator("#measure")).not_to_have_text(size)
                page.keyboard.press("ArrowRight")
                expect(page.locator("#measure")).to_have_text(size)
                if cut == "full":
                    page.keyboard.press("Escape")
                else:
                    # The hold state is already present while the film is playing.
                    mark = page.locator('#leafvein-print:is([data-rl09-entry="mark"],[data-rl09-entry="play"])')
                    expect(mark).to_be_attached(timeout=11000)
                expect(video).to_have_count(0)
                page.locator("#again").click()
                expect(page.locator("#setup")).to_be_visible()
                expect(page.locator("#error")).to_be_empty()
            assert not page.evaluate("localStorage.length")
            assert not errors and not external, (errors, external)
        finally:
            browser.close()
    print("Offline preview passed:", root.name)


if __name__ == "__main__":
    check(Path(sys.argv[1]).resolve(strict=True))
