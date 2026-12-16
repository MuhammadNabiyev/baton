"""Hold runtime JSON responses to verify loading geometry, then replace it."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/design-pass2-review2'
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    results = []
    for width in [1440, 390]:
        page = browser.new_page(viewport={'width': width, 'height': 1000}, reduced_motion='reduce')
        pending = []
        page.route('**/data/*.json', lambda route: pending.append(route))
        page.goto('http://127.0.0.1:4173/', wait_until='domcontentloaded')
        page.locator('.ledger-skeleton').wait_for()
        page.evaluate('document.fonts.ready')
        geometry = 'Object.fromEntries(["#how-it-works","#results","#memory","#try-it"].map(s=>[s,document.querySelector(s).getBoundingClientRect().top+scrollY]))'
        before = page.evaluate(geometry)
        page.screenshot(path=str(OUT / f'{width}-loading.png'), full_page=True)
        for route in pending:
            route.fulfill(path=str(ROOT / 'public/data' / route.request.url.split('/')[-1]))
        page.wait_for_function('document.querySelector(".memory-row")')
        after = page.evaluate(geometry)
        changes = {key: round(after[key] - before[key], 2) for key in before}
        results.append({'width': width, 'sectionMovementPixels': changes})
        print(results[-1])
        page.close()
    (OUT / 'loading-geometry.json').write_text(json.dumps(results, indent=2))
    browser.close()
