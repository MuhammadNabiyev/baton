"""Browser evidence for looping, visibility, reduced motion and real controls."""
import json
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts'
URL='http://127.0.0.1:5173'
report={}
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True)
    for width in [1440,390]:
        page=browser.new_page(viewport={'width':width,'height':900 if width==1440 else 844},permissions=['clipboard-read','clipboard-write'])
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(URL)
        page.wait_for_selector('.memory-row')
        page.evaluate('document.fonts.ready')
        network=page.locator('.memory-network')
        frames=[]
        start=time.monotonic()
        for seconds in [1.1,3.1,5.3,7.6,10.7,12.7,14.9,17.2,20.3]:
            time.sleep(max(0,seconds-(time.monotonic()-start)))
            page.screenshot(path=str(OUT/f'pass3-{width}-motion-{seconds:.1f}s.png'))
            frames.append(network.evaluate('''el=>({stage:el.dataset.stage,running:el.dataset.running,count:el.querySelector('.memory-count').textContent,heroBottom:document.querySelector('.hero').getBoundingClientRect().bottom+scrollY,pageHeight:document.documentElement.scrollHeight,packets:[...el.querySelectorAll('.travelling-packet')].filter(e=>Number(e.getAttribute('opacity'))>0).map(e=>({text:e.textContent,transform:e.getAttribute('transform')}))})'''))
        assert set(f['stage'] for f in frames)=={'0','1','2','3'},frames
        assert frames[-1]['running']=='true'
        assert max(f['heroBottom'] for f in frames)<=page.viewport_size['height'],frames
        assert max(f['pageHeight'] for f in frames)-min(f['pageHeight'] for f in frames)<=1,'Cycle changed page height'
        page.get_by_role('button',name='Pause cycle').click()
        frozen=network.inner_html()
        page.wait_for_timeout(350)
        assert network.inner_html()==frozen,'Pause changed network DOM'
        page.get_by_role('button',name='Resume cycle').click()
        page.locator('#memory').scroll_into_view_if_needed()
        page.wait_for_function('document.querySelector(".memory-network").dataset.running==="false"')
        frozen=network.inner_html()
        page.wait_for_timeout(350)
        assert network.inner_html()==frozen,'Offscreen diagram kept animating'
        page.get_by_role('radio',name='Reviewer',exact=False).click()
        assert page.locator('.memory-row').count()==5
        assert all('Reviewer' in t for t in page.locator('.memory-meta').all_text_contents())
        page.get_by_role('radio',name='Everyone',exact=False).click()
        page.get_by_role('searchbox',name='Search memories').fill('unmatchable-qa-query')
        assert page.locator('.memory-row').count()==0
        page.get_by_role('button',name='Clear filters').click()
        assert page.locator('.memory-row').count()==5
        total=len(page.request.get(URL+'/data/memories.json').json())
        page.get_by_role('button',name=f'Show all {total} entries').click()
        assert page.locator('.memory-row').count()==total
        page.get_by_role('button',name='Show fewer entries').click()
        page.locator('.memory-row summary').first.click()
        assert page.locator('.memory-row details').first.get_attribute('open') is not None
        page.locator('.memory-row summary').first.click()
        page.get_by_role('radio',name='Uncached',exact=True).click()
        assert page.get_by_role('radio',name='Uncached',exact=True).get_attribute('data-state')=='on'
        page.get_by_role('button',name='Copy recall preview').click()
        clipboard=page.evaluate('navigator.clipboard.readText()')
        assert 'Team rules from earlier code reviews' in clipboard and 'node scripts/test.mjs' in clipboard
        page.get_by_role('radio',name='Total tokens',exact=True).focus()
        page.keyboard.press('ArrowRight')
        page.wait_for_function('document.activeElement.textContent==="Uncached"')
        page.keyboard.press('Space')
        keyboard_page=browser.new_page(viewport={'width':width,'height':900 if width==1440 else 844})
        keyboard_page.goto(URL)
        keyboard_page.keyboard.press('Tab')
        keyboard_page.wait_for_function('document.activeElement.classList.contains("skip-link")')
        keyboard_page.keyboard.press('Enter')
        keyboard_page.wait_for_function('document.activeElement.id==="main"')
        keyboard_page.close()
        controls=page.evaluate('''()=>[...document.querySelectorAll('a,button,input,summary')].filter(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width&&r.height&&s.visibility!=='hidden'&&s.display!=='none'&&!e.closest('details:not([open]) :not(summary)')}).map(e=>({text:(e.getAttribute('aria-label')||e.textContent||e.getAttribute('placeholder')).trim().slice(0,80),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})).filter(e=>e.w<43.5||e.h<43.5)''')
        report[str(width)]={'frames':frames,'loopsVerified':True,'pauseVerified':True,'offscreenVerified':True,'filtersSearchDisclosureVerified':True,'clipboardVerified':True,'keyboardVerified':True,'smallTargets':controls,'errors':errors}
        assert not controls,controls
        page.close()
        reduced=browser.new_page(viewport={'width':width,'height':900 if width==1440 else 844},reduced_motion='reduce')
        reduced.goto(URL)
        reduced.wait_for_selector('.memory-row')
        reduced.evaluate('document.fonts.ready')
        assert reduced.locator('.memory-network').get_attribute('data-running')=='false'
        frozen=reduced.locator('.memory-network').inner_html()
        reduced.wait_for_timeout(500)
        assert reduced.locator('.memory-network').inner_html()==frozen
        reduced.screenshot(path=str(OUT/f'pass3-{width}-reduced-motion.png'),full_page=True)
        reduced.screenshot(path=str(OUT/f'pass3-{width}-reduced-motion-viewport.png'))
        report[str(width)]['reducedMotionVerified']=True
        reduced.close()
    # Exercise data states without changing any public fixture file.
    page=browser.new_page(viewport={'width':390,'height':844})
    page.route('**/data/memories.json',lambda route:route.fulfill(status=503,body='Unavailable'))
    page.goto(URL)
    page.wait_for_selector('.error-message')
    assert 'could not be loaded' in page.locator('.recall-document').inner_text()
    assert page.get_by_role('button',name='Copy recall preview').count()==0
    page.unroute('**/data/memories.json')
    page.get_by_role('button',name='Try again').click()
    page.wait_for_selector('.memory-row')
    assert page.get_by_role('button',name='Copy recall preview').count()==1
    page.route('**/data/memories.json',lambda route:route.fulfill(json=[]))
    page.reload()
    page.wait_for_function('document.querySelector(".ledger-count").textContent.includes("0 matching")')
    assert 'No recorded entries' in page.locator('.recall-document').inner_text()
    assert page.get_by_role('button',name='Copy recall preview').count()==0
    page.unroute('**/data/memories.json')
    page.route('**/data/report.json',lambda route:route.fulfill(status=503,body='Unavailable'))
    page.reload()
    page.wait_for_selector('.error-message')
    assert 'Benchmark unavailable' in page.locator('#results').inner_text()
    page.unroute('**/data/report.json')
    page.get_by_role('button',name='Try again').click()
    page.wait_for_selector('.measurement-sheet')
    report['dataStates']={'memoryErrorRetry':True,'emptyLedger':True,'reportErrorRetry':True}
    page.close()
    browser.close()
    (OUT/'pass3-browser-verification.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({key:({k:v for k,v in value.items() if k!='frames'} if isinstance(value,dict) else value) for key,value in report.items()},indent=2))
