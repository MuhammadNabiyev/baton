"""Pass-two visual evidence and behavior checks against the production build."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts' / f'design-pass2-review{sys.argv[1] if len(sys.argv) > 1 else "1"}'
OUT.mkdir(parents=True, exist_ok=True)
URL = 'http://127.0.0.1:4173/'

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    errors = []
    evidence = []
    for reduced in [False, True]:
        for width, height in [(1440, 1000), (390, 844)]:
            context = browser.new_context(viewport={'width': width, 'height': height}, reduced_motion='reduce' if reduced else 'no-preference', permissions=['clipboard-read', 'clipboard-write'])
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(URL)
            page.wait_for_function('document.querySelector(".ledger-count").textContent.includes("newest first")')
            page.evaluate('document.fonts.ready')
            prefix = f'{width}-{"reduced" if reduced else "motion"}'
            if not reduced:
                page.wait_for_timeout(1000)
                page.screenshot(path=str(OUT / f'{prefix}-1s.png'))
                page.locator('.handoff-story').screenshot(path=str(OUT / f'{prefix}-handoff-1s.png'), animations='allow')
                page.wait_for_timeout(1800)
                page.screenshot(path=str(OUT / f'{prefix}-3s.png'))
                page.locator('.handoff-story').screenshot(path=str(OUT / f'{prefix}-handoff-3s.png'), animations='allow')
                page.wait_for_function('document.querySelector(".handoff-story").dataset.phase === "5"')
                page.get_by_role('button', name='Replay handoff animation').click()
                expect(page.locator('.handoff-story')).to_have_attribute('data-replay', '1')
                page.wait_for_function('document.querySelector(".handoff-story").dataset.phase === "5"')
            else:
                expect(page.locator('.handoff-story')).to_have_attribute('data-phase', '5')
            page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
            page.screenshot(path=str(OUT / f'{prefix}-hero.png'))
            for selector, name in [('#how-it-works', 'mechanism'), ('#results', 'evidence'), ('#memory', 'ledger'), ('#try-it', 'install')]:
                page.locator(selector).evaluate('(el) => el.scrollIntoView({block:"start",behavior:"instant"})')
                page.wait_for_timeout(1500 if not reduced else 100)
                page.screenshot(path=str(OUT / f'{prefix}-{name}.png'))
                if name == 'evidence':
                    page.locator('.chart-panel').screenshot(path=str(OUT / f'{prefix}-chart.png'))
            page.screenshot(path=str(OUT / f'{prefix}-full.png'), full_page=True)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'Overflow at {width}'
            assert page.locator('select,input[type=date]').count() == 0
            assert page.locator('.handoff-story').is_visible()
            # Meaningful highlights change by keyboard and by the scroll position.
            for index in [0, 1, 2]:
                button = page.locator('.workflow button').nth(index)
                button.focus()
                page.keyboard.press('Enter')
                expect(button).to_have_attribute('aria-pressed', 'true')
                expect(page.locator('.recall-segment').nth(index)).to_have_attribute('data-active', 'true')
            filters = page.get_by_role('radiogroup', name='Filter memories by author')
            filters.get_by_role('radio', name='Reviewer').click()
            page.wait_for_timeout(400)
            assert page.locator('.memory-row').count() > 0
            page.screenshot(path=str(OUT / f'{prefix}-ledger-filtered.png'))
            filters.get_by_role('radio', name='Codex').click()
            page.get_by_role('heading', name='No Codex memories yet').wait_for()
            page.get_by_role('button', name='Show every memory').click()
            metric = page.get_by_role('radiogroup', name='Token metric')
            metric.get_by_role('radio', name='Total tokens').focus()
            page.keyboard.press('ArrowRight')
            expect(metric.get_by_role('radio', name='Uncached')).to_be_focused()
            page.keyboard.press('Space')
            expect(metric.get_by_role('radio', name='Uncached')).to_have_attribute('data-state', 'on')
            page.get_by_role('button', name='Copy the recall example').click()
            assert page.evaluate('navigator.clipboard.readText()').startswith('Baton recall:')
            evidence.append({'width': width, 'reducedMotion': reduced, 'noOverflow': True})
            context.close()
    # Loading, HTTP errors, malformed JSON, independent resource recovery and empties.
    context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/data/*.json', lambda route: route.fulfill(status=503, body='Unavailable'))
    page.goto(URL)
    expect(page.get_by_role('alert')).to_have_count(2)
    page.screenshot(path=str(OUT / '390-errors.png'), full_page=True)
    page.unroute('**/data/*.json')
    for _ in range(2):
        page.get_by_role('button', name='Try again', exact=False).first.click()
    page.wait_for_function('document.querySelector(".ledger-count").textContent.includes("newest first")')
    page.route('**/data/memories.json', lambda route: route.fulfill(json=[]))
    page.reload()
    page.get_by_role('heading', name='No memories yet').wait_for()
    page.screenshot(path=str(OUT / '390-empty.png'))
    page.unroute('**/data/memories.json')
    page.route('**/data/memories.json', lambda route: route.fulfill(body='{bad', content_type='application/json'))
    page.reload()
    page.get_by_role('alert').filter(has_text='Could not load the memory ledger').wait_for()
    assert not errors, errors
    (OUT / 'verification.json').write_text(json.dumps({'browser': 'Python Playwright, channel=chrome', 'views': evidence, 'consoleErrors': errors}, indent=2))
    print(f'Visual and behavioral checks passed: {OUT}')
    browser.close()
