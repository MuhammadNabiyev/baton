"""Export scene posters, capture final states, and verify interaction contracts."""
import json
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
URL = 'http://127.0.0.1:5173'
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
SECTIONS = {'hero': '.hero', 'recall': '#how-it-works', 'benchmark': '#results', 'ledger': '#memory', 'footer': '.footer'}

def settle(page):
    page.wait_for_selector('.memory-row')
    page.evaluate('document.fonts.ready')

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True, args=FLAGS)
    checks = {}
    # These are actual WebGL renders, including the same Html site-font labels.
    for width in ([] if '--skip-posters' in sys.argv or '--checks-only' in sys.argv else [1440, 390]):
        page = browser.new_page(viewport={'width': width, 'height': 900 if width == 1440 else 844}, device_scale_factor=2)
        page.goto(URL + '?scene=live')
        settle(page)
        page.locator('.scene-stage').scroll_into_view_if_needed()
        page.wait_for_function('Number(document.querySelector("canvas")?.dataset.time) > 5.5', timeout=90000)
        page.get_by_role('button', name='Pause memory handoff').click()
        page.wait_for_timeout(200)
        assert page.locator('.scene-label').count() == 6
        page.locator('.scene-stage').screenshot(path=str(ROOT / 'public' / ('memory-scene-mobile.png' if width == 390 else 'memory-scene.png')))
        page.close()

    for width in [1440, 390]:
        page = browser.new_page(viewport={'width': width, 'height': 900 if width == 1440 else 844}, permissions=['clipboard-read', 'clipboard-write'])
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        requests = []
        page.on('request', lambda req: requests.append(req.url))
        page.goto(URL)
        settle(page)
        page.wait_for_function('document.querySelector(".scene-poster").complete && document.querySelector(".scene-poster").naturalWidth > 0')
        if width == 1440:
            page.wait_for_function('document.querySelector(".memory-scene").dataset.ready === "true"')
        capture_start = time.monotonic()
        for target in ([] if '--checks-only' in sys.argv else [2, 5, 8]):
            if width == 1440:
                page.wait_for_function('(t) => Number(document.querySelector("canvas")?.dataset.time) >= t', arg=target, timeout=90000)
            else:
                page.wait_for_timeout(max(0, target - (time.monotonic() - capture_start)) * 1000)
            page.screenshot(path=str(OUT / f'pass4-final-{width}-{target}s.png'))
            page.locator('.scene-stage').screenshot(path=str(OUT / f'pass4-final-{width}-scene-{target}s.png'))
        if width == 1440:
            pause = page.get_by_role('button', name='Pause memory handoff')
            pause.click()
            page.wait_for_timeout(200)
            time = page.locator('canvas').get_attribute('data-time')
            page.wait_for_timeout(500)
            assert page.locator('canvas').get_attribute('data-time') == time
            page.get_by_role('button', name='Play memory handoff').click()
            page.locator('#memory').scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            time = page.locator('canvas').get_attribute('data-time')
            page.wait_for_timeout(500)
            assert page.locator('canvas').get_attribute('data-time') == time
            page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
            page.wait_for_timeout(200)
            page.evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});document.dispatchEvent(new Event("visibilitychange"))')
            page.wait_for_timeout(200)
            time = page.locator('canvas').get_attribute('data-time')
            page.wait_for_timeout(500)
            assert page.locator('canvas').get_attribute('data-time') == time
            page.evaluate('Object.defineProperty(document,"hidden",{configurable:true,get:()=>false});document.dispatchEvent(new Event("visibilitychange"))')

        for i in range(3):
            button = page.locator('.setup-code .copy-button').nth(i)
            button.click()
            page.wait_for_function('(i) => document.querySelectorAll(".setup-code .copy-button")[i].dataset.copied === "true"', arg=i)
            assert button.get_attribute('data-copied') == 'true'
            copied = page.evaluate('navigator.clipboard.readText()').replace('\r\n', '\n')
            assert copied == page.locator('.setup-code pre').nth(i).inner_text(), repr(copied)
        assert page.locator('.memory-row').count() == 5
        page.get_by_role('button', name='Show all 35 entries').click()
        assert page.locator('.memory-row').count() == 35
        page.get_by_role('button', name='Show fewer entries').click()
        page.locator('.author-filters button').filter(has_text='Reviewer').click()
        assert '6 matching entries' in page.locator('.ledger-count').inner_text()
        page.locator('.author-filters button').filter(has_text='Everyone').click()
        page.get_by_role('searchbox', name='Search memories').fill('no-such-ledger-entry')
        assert page.locator('.memory-row').count() == 0
        page.get_by_role('button', name='Clear filters').click()
        assert page.locator('.memory-row').count() == 5
        page.locator('.memory-row details').first.locator('summary').click()
        assert page.locator('.memory-row details').first.get_attribute('open') is not None
        page.locator('.memory-row details').first.locator('summary').click()
        page.locator('.author-filters button').first.focus()
        page.keyboard.press('ArrowRight')
        page.wait_for_function('document.activeElement.textContent.includes("Claude Code")')
        assert 'Claude Code' in page.evaluate('document.activeElement.textContent')
        page.keyboard.press('Space')
        page.locator('.author-filters button').first.click()
        page.evaluate('document.activeElement.blur()')
        page.mouse.move(0, 0)
        page.wait_for_timeout(2800)
        page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
        for name, selector in SECTIONS.items():
            page.locator(selector).scroll_into_view_if_needed()
            page.wait_for_timeout(700)
            page.locator(selector).screenshot(path=str(OUT / f'pass4-final-{width}-{name}.png'))
        page.evaluate('window.scrollTo({top:0,behavior:"instant"})')
        page.screenshot(path=str(OUT / f'pass4-final-{width}-viewport.png'))
        page.screenshot(path=str(OUT / f'pass4-final-{width}-full.png'), full_page=True)
        geometry = page.evaluate('''() => ({height:document.documentElement.scrollHeight,overflow:document.documentElement.scrollWidth>innerWidth,heroBottom:document.querySelector('.hero').getBoundingClientRect().bottom+scrollY,smallTargets:[...document.querySelectorAll('a,button,input,summary')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<43.5).map(e=>({text:e.textContent?.slice(0,60),height:e.getBoundingClientRect().height}))})''')
        assert not geometry['overflow']
        assert not geometry['smallTargets']
        assert geometry['heroBottom'] <= (900 if width == 1440 else 844 * 1.3)
        page.add_script_tag(path=str(ROOT / 'node_modules/.cache/axe.min.js'))
        axe = page.evaluate("async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}})")
        (OUT / f'pass4-accessibility-{width}.json').write_text(json.dumps(axe['violations'], indent=2), encoding='utf-8')
        assert not axe['violations']
        checks[str(width)] = {**geometry, 'errors': errors, 'axeViolations': len(axe['violations']), 'copy': True, 'filtersAndDisclosure': True, 'keyboardFilters': True, 'pauseOffscreenHidden': width == 1440, '3DRequested': any('Scene3D' in req for req in requests)}
        page.close()

        reduced = browser.new_page(viewport={'width':width,'height':900 if width==1440 else 844}, reduced_motion='reduce')
        reduced.goto(URL)
        settle(reduced)
        reduced.wait_for_function('document.querySelector(".scene-poster").naturalWidth > 0')
        assert reduced.locator('canvas').count() == 0
        reduced.screenshot(path=str(OUT / f'pass4-final-{width}-reduced-motion.png'))
        reduced.locator('.hero').screenshot(path=str(OUT / f'pass4-final-{width}-reduced-hero.png'))
        reduced.close()

    # Keyboard arrival and no-WebGL graceful fallback.
    page = browser.new_page()
    page.add_init_script('HTMLCanvasElement.prototype.getContext = () => null')
    page.goto(URL)
    settle(page)
    page.keyboard.press('Tab')
    assert page.evaluate('document.activeElement.className') == 'skip-link'
    page.keyboard.press('Enter')
    assert page.evaluate('document.activeElement.id') == 'main'
    assert page.locator('canvas').count() == 0
    page.screenshot(path=str(OUT / 'pass4-final-no-webgl.png'))
    checks['noWebGLAndSkipLink'] = True
    page.close()
    for name, payload in [('empty', []), ('failed', None)]:
        page = browser.new_page(reduced_motion='reduce')
        if payload is None:
            page.route('**/data/memories.json', lambda route: route.fulfill(status=500,body='unavailable'))
        else:
            page.route('**/data/memories.json', lambda route: route.fulfill(json=payload))
        page.goto(URL)
        page.wait_for_timeout(700)
        assert page.locator('.memory-row').count() == 0
        assert page.locator('#memory .empty-state').is_visible()
        if name == 'failed':
            assert page.get_by_role('button',name='Try again').count() == 1
            page.unroute('**/data/memories.json')
            page.get_by_role('button', name='Try again').click()
            page.wait_for_selector('.memory-row')
        page.screenshot(path=str(OUT / f'pass4-final-{name}.png'))
        checks[name] = True
        page.close()
    (OUT / 'pass4-browser-verification.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
    print(json.dumps(checks, indent=2))
    browser.close()
