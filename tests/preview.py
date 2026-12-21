"""Run the shot preview checks in visible WebKit and Chrome windows."""
from pathlib import Path
import sys
from tempfile import gettempdir
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv)>1 else (Path(__file__).resolve().parents[1] / "index.html").as_uri()
with sync_playwright() as pw:
    for name in ['webkit','chrome']:
        browser = pw.webkit.launch(headless=False) if name=='webkit' else pw.chromium.launch(channel='chrome',headless=False)
        page = browser.new_page(viewport=dict(width=390,height=745),is_mobile=True,has_touch=True)
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url)
        page.locator('#rules').tap()
        switch=page.get_by_role('switch',name='Shot preview')
        assert switch.get_attribute('aria-checked')=='false'
        switch.tap()
        assert switch.get_attribute('aria-checked')=='true'
        page.wait_for_timeout(500)
        page.screenshot(path=Path(gettempdir()) / f'{name}-preview-settings.png')
        page.get_by_text('Done').tap()
        page.wait_for_function("document.querySelector('#red.active')!==null",timeout=14000)
        page.wait_for_timeout(1500)
        assert page.locator('#playerStatus').inner_text()=='50% power'
        page.screenshot(path=Path(gettempdir()) / f'{name}-preview-start.png')
        def canvas():
            return page.evaluate("document.getElementById('game').toDataURL()")
        start=canvas()
        box=page.locator('#slider').bounding_box()
        x=box['x']+box['width']/2
        y=box['y']+box['height']*.08
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x,y+box['height']*.225,steps=12)
        page.wait_for_timeout(500)
        pulled=canvas()
        assert start!=pulled
        assert page.locator('#playerStatus').inner_text()!='50% power'
        page.screenshot(path=Path(gettempdir()) / f'{name}-preview-pull.png')
        page.mouse.move(x,y,steps=8)
        page.mouse.up()
        page.wait_for_timeout(250)
        assert canvas()==start
        page.reload()
        page.locator('#rules').tap()
        assert switch.get_attribute('aria-checked')=='true'
        switch.tap()
        page.get_by_text('Done').tap()
        page.wait_for_function("document.querySelector('#red.active')!==null",timeout=14000)
        page.wait_for_function("document.querySelector('#playerStatus').textContent==='Your turn'",timeout=1500)
        assert not errors,errors
        print(name,'toggle, pull, cancel, reload, disable passed',flush=True)
        browser.close()
