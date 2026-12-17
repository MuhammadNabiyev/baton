"""WCAG checks on rendered pages, including expanded source disclosures."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
AXE=ROOT/'node_modules/.cache/axe.min.js'
with sync_playwright() as p:
    browser=p.chromium.launch(channel='chrome',headless=True)
    for width in [1440,390]:
        page=browser.new_page(viewport={'width':width,'height':900 if width==1440 else 844},reduced_motion='reduce')
        page.goto('http://127.0.0.1:5173')
        page.wait_for_selector('.memory-row')
        page.evaluate('document.fonts.ready')
        page.add_script_tag(path=str(AXE))
        outputs=[]
        for state in ['default','expanded']:
            if state=='expanded':page.evaluate('document.querySelectorAll("details").forEach(e=>e.open=true)')
            r=page.evaluate("async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}})")
            output={'state':state,'violations':r['violations'],'passes':len(r['passes']),'incomplete':[{'id':i['id'],'nodes':[n['target'] for n in i['nodes']]} for i in r['incomplete']]}
            outputs.append(output)
            print(json.dumps({'width':width,'state':state,'passes':output['passes'],'violations':[{'id':i['id'],'nodes':[{'target':n['target'],'summary':n.get('failureSummary')} for n in i['nodes']]} for i in r['violations']]}))
        (ROOT/'artifacts'/f'pass3-accessibility-{width}.json').write_text(json.dumps(outputs,indent=2),encoding='utf-8')
        page.close()
    browser.close()
