"""Browser acceptance checks and review captures. Run with the Vite server on 4173."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / 'artifacts'
ARTIFACTS.mkdir(exist_ok=True)
PASS = sys.argv[1] if len(sys.argv) > 1 else '1'
URL = sys.argv[2] if len(sys.argv) > 2 else 'http://127.0.0.1:4173/'

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1, permissions=['clipboard-read', 'clipboard-write'])
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(URL)
    page.get_by_role('heading', name='Different agents. Shared knowledge.').wait_for()
    page.get_by_text('11 memories · newest first', exact=True).wait_for()
    page.evaluate('document.fonts.ready')
    page.screenshot(path=str(ARTIFACTS / f'desktop-1440-pass{PASS}.png'), full_page=True)
    page.screenshot(path=str(ARTIFACTS / f'desktop-viewport-pass{PASS}.png'))
    page.locator('#results').screenshot(path=str(ARTIFACTS / f'desktop-results-pass{PASS}.png'))
    page.locator('#memory').screenshot(path=str(ARTIFACTS / f'desktop-memory-pass{PASS}.png'))
    assert page.locator('select').count() == 0
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Desktop page overflows'

    # Radix author filter, empty state, search and expansion.
    filters = page.get_by_role('radiogroup', name='Filter memories by author')
    filters.get_by_role('radio', name='Codex').click()
    page.get_by_role('heading', name='No Codex memories yet').wait_for()
    filters.get_by_role('radio', name='Reviewer').click()
    expect(page.locator('.memory-row')).to_have_count(5)
    page.get_by_role('button', name='Show all 6 memories').click()
    expect(page.locator('.memory-row')).to_have_count(6)
    filters.get_by_role('radio', name='Everyone').click()
    page.get_by_role('searchbox', name='Search memories').fill('daysBetween')
    expect(page.locator('.memory-row')).to_have_count(2)
    page.get_by_role('searchbox', name='Search memories').fill('nothing-matches-this-query')
    page.get_by_role('heading', name='No matching memories').wait_for()
    page.get_by_role('button', name='Show every memory').click()

    # Metric controls and accessible data alternative reflect the real JSON.
    metrics = page.get_by_role('radiogroup', name='Token metric')
    metrics.get_by_role('radio', name='Uncached').click()
    page.get_by_text('Median uncached tokens by run index', exact=True).wait_for()
    page.locator('.chart-data summary').click()
    report = json.loads((ROOT / 'public/data/report.json').read_text(encoding='utf-8'))
    first_tokens = report['learningCurve']['meko'][0]['medianUncachedTokens']
    expect(page.locator('.chart-data')).to_contain_text(f'{first_tokens:,}')
    page.locator('.chart-data summary').click()
    metrics.get_by_role('radio', name='Total tokens').click()

    page.get_by_role('button', name='Copy the recall example').click()
    assert page.evaluate('navigator.clipboard.readText()').startswith('Baton recall: team knowledge for this repo')

    # Keyboard selection works in both Radix groups.
    metrics.get_by_role('radio', name='Total tokens').focus()
    page.keyboard.press('ArrowRight')
    expect(metrics.get_by_role('radio', name='Uncached')).to_be_focused()
    page.keyboard.press('Space')
    expect(metrics.get_by_role('radio', name='Uncached')).to_have_attribute('data-state', 'on')
    metrics.get_by_role('radio', name='Total tokens').click()

    page.set_viewport_size({'width': 390, 'height': 844})
    page.evaluate('window.scrollTo(0, 0)')
    page.screenshot(path=str(ARTIFACTS / f'mobile-390-pass{PASS}.png'), full_page=True)
    page.screenshot(path=str(ARTIFACTS / f'mobile-viewport-pass{PASS}.png'))
    page.locator('#results').screenshot(path=str(ARTIFACTS / f'mobile-results-pass{PASS}.png'))
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Mobile page overflows'

    # Replaced campaign data: nulls, empty collections, new author and tasks.
    nullable = {'generatedAt': None, 'totalRuns': None, 'conditions': {'baseline': None, 'meko': {'runs': 0, 'passRate': None, 'totalTokens': None}}, 'savings': {'passRatePoints': None}, 'learningCurve': {'baseline': None, 'meko': [{'n': 1, 'passRate': None}]}, 'byAgent': None, 'byTask': {'T4': None}}
    page.route('**/data/report.json', lambda route: route.fulfill(json=nullable))
    page.route('**/data/memories.json', lambda route: route.fulfill(json=[{'id': None, 'text': '[gotcha] A new note', 'agent': 'codex', 'files': None, 'createdAt': None}]))
    page.reload()
    page.get_by_text('1 memory · newest first', exact=True).wait_for()
    page.get_by_role('radiogroup', name='Filter memories by author').get_by_role('radio', name='Codex').click()
    expect(page.locator('.memory-row')).to_have_count(1)
    assert 'Time unavailable' in page.locator('.memory-row').inner_text()
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Nullable data overflows'
    page.unroute('**/data/report.json')
    page.unroute('**/data/memories.json')

    # The final-sized curve keeps both outcome rows in one accessible scroll region.
    campaign = json.loads((ROOT / 'public/data/report.json').read_text(encoding='utf-8'))
    for condition in ['baseline', 'meko']:
        template = campaign['learningCurve'][condition][0]
        campaign['learningCurve'][condition] = [dict(template, n=index) for index in range(1, 11)]
    page.route('**/data/report.json', lambda route: route.fulfill(json=campaign))
    page.reload()
    page.get_by_role('region', name='Pass outcomes by condition and run index').wait_for()
    assert page.locator('.outcome-cell').count() == 20
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Campaign-sized data overflows'
    outcomes = page.get_by_role('region', name='Pass outcomes by condition and run index')
    outcomes.focus()
    page.keyboard.press('End')
    page.unroute('**/data/report.json')

    # Failure is visible, retry recovers without losing the rest of the page.
    page.route('**/data/report.json', lambda route: route.fulfill(status=503, body='Unavailable'))
    page.reload()
    page.get_by_role('alert').filter(has_text='Could not load the benchmark report').wait_for()
    page.unroute('**/data/report.json')
    page.get_by_role('button', name='Try again', exact=False).click()
    page.get_by_role('heading', name='Does the next run get easier?').wait_for()
    page.emulate_media(reduced_motion='reduce')
    assert page.evaluate('getComputedStyle(document.documentElement).scrollBehavior') == 'auto'
    assert not errors, errors
    (ARTIFACTS / f'verification-pass{PASS}.json').write_text(json.dumps({'browser': 'Chrome via Python Playwright', 'widths': [1440, 390], 'consoleErrors': errors, 'checks': ['runtime JSON', 'author filters', 'empty state', 'search', 'expansion', 'metric switching', 'keyboard controls', 'clipboard', 'nulls', 'HTTP retry', 'no horizontal overflow', 'reduced motion']}), encoding='utf-8')
    print(f'Pass {PASS}: all browser checks passed. Screenshots: {ARTIFACTS}')
    browser.close()
