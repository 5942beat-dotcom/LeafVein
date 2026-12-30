# SPDX-License-Identifier: MIT
from pathlib import Path
from runpy import run_path

from playwright.sync_api import sync_playwright


CASES = ('queue-reminder', 'canvas', 'tab', 'font', 'home', 'reading-mount', 'canvas-overlay', 'workspace')


def main():
    tests = Path(__file__).resolve().parent
    root = tests.parent
    with sync_playwright() as pw, pw.chromium.launch(
        channel='msedge', headless=True, args=['--mute-audio', '--disable-background-networking']
    ) as browser:
        for name in CASES:
            script = tests / f'agy-{name}-browser.py'
            run = run_path(str(script))['run']
            with browser.new_context(offline=True, service_workers='block') as context:
                context.route('http*://**', lambda route: route.abort())
                if run(context.new_page(), root) is False:
                    raise AssertionError(script.name)
            print(f'PASS {script.name}')


if __name__ == '__main__':
    main()
