"""Show both opening turns and check that each break passes control correctly."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else (Path(__file__).resolve().parents[1] / "index.html").as_uri()
with sync_playwright() as pw:
    for name in ['webkit','chrome']:
        browser = pw.webkit.launch(headless=False) if name=='webkit' else pw.chromium.launch(channel='chrome',headless=False)
        page = browser.new_page(viewport=dict(width=390,height=745),is_mobile=True,has_touch=True)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url)
        seen=set()
        for attempt in range(24):
            if attempt:
                page.locator('#restart').tap()
                page.locator('#actions .primary').tap()
            page.wait_for_timeout(300)
            starter=page.locator('.score.active').get_attribute('id')
            assert page.locator('#notice').text_content()==('Bot breaks' if starter=='blue' else 'You break')
            assert page.locator('#difficulty span').inner_text()=='95%'
            if starter in seen:
                continue
            seen.add(starter)
            if starter=='blue':
                page.wait_for_function("document.querySelector('#red.active')!==null",timeout=12000)
                assert page.locator('#playerStatus').inner_text()=='Your turn'
            else:
                page.wait_for_timeout(1100)
                box=page.locator('#slider').bounding_box()
                x=box['x']+box['width']/2
                y=box['y']+box['height']*.08
                page.mouse.move(x,y)
                page.mouse.down()
                page.mouse.move(x,y+box['height']*.86,steps=20)
                page.mouse.up()
                page.wait_for_function("document.querySelector('#blue.active')!==null",timeout=12000)
            print(name,starter,'broke and passed the turn',flush=True)
            page.wait_for_timeout(450)
            if len(seen)==2:
                break
        assert seen=={'blue','red'} and not errors,errors
        browser.close()
