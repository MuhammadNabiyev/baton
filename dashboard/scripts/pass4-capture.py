"""Capture the physical scene, section review and motion states in Chrome."""
import json
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
OUT.mkdir(exist_ok=True)
ROUND = sys.argv[1] if len(sys.argv) > 1 else 'round1'
URL = 'http://127.0.0.1:5173'
SECTIONS = {'hero': '.hero', 'recall': '#how-it-works', 'benchmark': '#results', 'ledger': '#memory', 'footer': '.footer'}
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    geometry = []
    for width in [1440, 390]:
        page = browser.new_page(viewport={'width': width, 'height': 900 if width == 1440 else 844}, device_scale_factor=1)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '?scene=live')
        page.wait_for_selector('.memory-row')
        page.evaluate('document.fonts.ready')
        page.wait_for_selector('.scene-live canvas', timeout=60000)
        page.wait_for_function('Number(document.querySelector("canvas").dataset.time) > 0.5', timeout=60000)
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / f'pass4-{ROUND}-{width}-viewport.png'))
        page.locator('.scene-stage').screenshot(path=str(OUT / f'pass4-{ROUND}-{width}-scene.png'))
        for name, selector in SECTIONS.items():
            page.locator(selector).screenshot(path=str(OUT / f'pass4-{ROUND}-{width}-{name}.png'))
        page.screenshot(path=str(OUT / f'pass4-{ROUND}-{width}-full.png'), full_page=True)
        geometry.append({'width': width, 'errors': errors, **page.evaluate('''() => ({height:document.documentElement.scrollHeight, overflow:document.documentElement.scrollWidth>innerWidth,heroBottom:document.querySelector('.hero').getBoundingClientRect().bottom+scrollY,canvas:document.querySelector('canvas')?.dataset.time})''')})
        page.close()
    (OUT / f'pass4-{ROUND}-geometry.json').write_text(json.dumps(geometry, indent=2))
    print(json.dumps(geometry, indent=2))
    browser.close()
