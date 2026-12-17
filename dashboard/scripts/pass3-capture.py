"""Reproducible pass-three screenshots and browser checks."""
import json
import time
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
PREFIX = sys.argv[1] if len(sys.argv)>1 else 'round1'
URL = sys.argv[2] if len(sys.argv)>2 else 'http://127.0.0.1:5173'
SECTIONS = {'hero': '.hero', 'recall': '#how-it-works', 'benchmark': '#results', 'ledger': '#memory', 'setup': '#try-it', 'footer': '.footer'}

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    results = []
    for width in [1440, 390]:
        page = browser.new_page(viewport={'width': width, 'height': 900 if width == 1440 else 844}, device_scale_factor=1)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(URL)
        page.wait_for_selector('.memory-row')
        page.evaluate('document.fonts.ready')
        if PREFIX == 'before':
            page.wait_for_function('document.querySelector(".handoff-story").dataset.phase === "5"')
            # Trigger incumbent viewport-bound values before a settled comparison.
            for selector in ['.deltas','#how-it-works','#results','.recall-stats','#memory','#try-it']:
                page.locator(selector).scroll_into_view_if_needed()
                page.wait_for_timeout(1500)
            page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
        page.screenshot(path=str(OUT/f'pass3-{PREFIX}-{width}-full.png'),full_page=True)
        page.screenshot(path=str(OUT/f'pass3-{PREFIX}-{width}-viewport.png'))
        for name,selector in SECTIONS.items():
            page.locator(selector).screenshot(path=str(OUT/f'pass3-{PREFIX}-{width}-{name}.png'))
        results.append({'width':width,'errors':errors,**page.evaluate('''() => ({height:document.documentElement.scrollHeight,viewport:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,heroBottom:document.querySelector('.hero').getBoundingClientRect().bottom+scrollY,sections:[...document.querySelectorAll('main>section')].map(e=>({id:e.id||'hero',height:Math.round(e.getBoundingClientRect().height)}))})''')})
        page.close()
    (OUT/f'pass3-{PREFIX}-geometry.json').write_text(json.dumps(results,indent=2))
    print(json.dumps(results,indent=2))
    browser.close()
