"""Run axe in the requested Chrome browser at both target widths."""
import json
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'node_modules' / '.cache'
CACHE.mkdir(parents=True, exist_ok=True)
AXE = CACHE / 'axe.min.js'
if not AXE.exists():
    urllib.request.urlretrieve('https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.3/axe.min.js', AXE)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    page = browser.new_page(reduced_motion="reduce")
    for width in [1440, 390]:
        page.set_viewport_size({'width': width, 'height': 1000})
        page.goto('http://127.0.0.1:4173/')
        page.get_by_text('11 memories · newest first', exact=True).wait_for()
        page.evaluate('document.fonts.ready')
        page.add_script_tag(path=str(AXE))
        result = page.evaluate("async () => await axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']}})")
        output = {'width': width, 'violations': result['violations'], 'passes': len(result['passes']), 'incomplete': [r['id'] for r in result['incomplete']]}
        (ROOT / 'artifacts' / f'accessibility-{width}.json').write_text(json.dumps(output, indent=2), encoding='utf-8')
        print(json.dumps({'width': width, 'passes': output['passes'], 'violations': [{'id': item['id'], 'impact': item['impact'], 'elements': [{'target': node['target'], 'summary': node.get('failureSummary')} for node in item['nodes']]} for item in result['violations']]}))
    browser.close()
