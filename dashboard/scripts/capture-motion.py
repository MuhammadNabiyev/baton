"""Capture the replay with Chrome; inspect actual painted frames, not DOM alone."""
import html
import json
import time
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'artifacts/design-pass2-motion'
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    for width in [1440, 390]:
        for reduced in [False, True]:
            out = BASE / f'{width}-{"reduced" if reduced else "normal"}'
            out.mkdir(parents=True, exist_ok=True)
            page = browser.new_page(viewport={'width': width, 'height': 1000}, reduced_motion='reduce' if reduced else 'no-preference')
            page.goto('http://127.0.0.1:4173/')
            page.evaluate('document.fonts.ready')
            page.wait_for_function('document.querySelector(".handoff-story").dataset.phase === "5" && !document.querySelector(".replay-button").disabled')
            page.locator('.handoff-story').evaluate('(el) => el.scrollIntoView({block:"start",behavior:"instant"})')
            box = page.locator('.handoff-story').bounding_box()
            frames = []
            def capture(name, requested, start=None):
                if start:
                    time.sleep(max(0, requested - (time.monotonic() - start)))
                actual = time.monotonic() - start if start else 0
                page.screenshot(path=str(out / name), clip=box, animations='allow')
                actual = time.monotonic() - start if start else 0
                state = page.locator('.handoff-story').evaluate('''el => ({phase:el.dataset.phase, parts:[...el.querySelectorAll('.memory-slip,.prompt-recall,.handoff-check')].map(x=>({name:x.className,opacity:getComputedStyle(x).opacity,transform:getComputedStyle(x).transform}))})''')
                frames.append({'path':name, 'requestedSeconds':requested, 'actualSeconds':round(actual,3), **state})
            capture('frame-00-before.png', 0)
            page.get_by_role('button', name='Replay handoff animation').click()
            start = time.monotonic()
            for index, seconds in enumerate([0.05, 0.6, 1.2, 2.1, 3, 4, 5.2], 1):
                capture(f'frame-{index:02d}.png', seconds, start)
            report = {'interaction':'Replay handoff animation', 'region':'.handoff-story', 'viewportWidth':width, 'reducedMotion':reduced, 'setup':['Load runtime JSON', 'Wait for completed state', 'Scroll demonstration into view'], 'frames':frames, 'geometry':box, 'timing':{'arrivalSeconds':0 if reduced else 0.55, 'ease':[0.16,1,0.3,1], 'sequenceSeconds':0 if reduced else 4.35}, 'findings':[], 'limitations':['Screenshots do not establish sustained 60 fps or performance on low-end devices.', 'Scope: hero replay. Other UI behavior is covered separately by verify-motion.py.']}
            (out / 'report.json').write_text(json.dumps(report, indent=2))
            thumbs = []
            for frame in frames:
                img = Image.open(out / frame['path']).convert('RGB')
                img.thumbnail((260, 430))
                tile = Image.new('RGB', (280, 470), '#f8f9f5')
                tile.paste(img, ((280-img.width)//2, 24))
                ImageDraw.Draw(tile).text((12, 450), f"{frame['path']} / {frame['actualSeconds']} s", fill='#193e35')
                thumbs.append(tile)
            strip = Image.new('RGB',(280*len(thumbs),470),'#f8f9f5')
            for index,tile in enumerate(thumbs): strip.paste(tile,(index*280,0))
            strip.save(out / 'filmstrip.png')
            images = ','.join(json.dumps(frame['path']) for frame in frames)
            (out / 'index.html').write_text(f'<html lang="en"><meta charset="utf-8"><title>Handoff motion review</title><body style="background:#f8f9f5;color:#193e35;font:16px sans-serif"><h1>{width}px {"Reduced motion" if reduced else "Normal motion"}</h1><label>Frame <input type="range" min="0" max="7" value="0" oninput="document.querySelector(\'img\').src=frames[this.value]"></label><p><img src="frame-00-before.png" alt="Handoff captured frame"></p><script>const frames=[{images}];</script></body></html>')
            page.close()
            print(out)
    browser.close()
