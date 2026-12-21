"""Run with Playwright for Python, WebKit and Google Chrome installed."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / "index.html").as_uri()
screens = [(320,480),(375,550),(390,745),(430,932),(667,300),(844,390),
           (768,1024),(1024,768),(820,1180),(1366,1024)]

def check_layout(page):
    for w,h in screens:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(120)
        for selector in ('#game','#slider','#red','#blue','#rules','#sound','#restart'):
            box = page.locator(selector).bounding_box()
            assert box and box['x']>=-1 and box['y']>=-1, (selector,box,w,h)
            assert box['x']+box['width']<=w+1 and box['y']+box['height']<=h+1,(selector,box,w,h)
            if selector in ('#rules','#sound','#restart'):
                assert min(box['width'],box['height'])>=44
        page.locator('#rules').tap(timeout=1500)
        page.get_by_text('Done').tap(timeout=1500)
        assert page.evaluate('scrollX===0 && scrollY===0')
        print('Layout passed',w,h,flush=True)

def player_break(page):
    for _ in range(24):
        if page.locator('#red.active').count():
            return
        page.locator('#restart').tap()
        page.locator('#actions .primary').tap()
        page.wait_for_timeout(150)
    raise AssertionError('No player break in 24 draws')

def exercise(page, touch):
    def drag(x,y,dx,dy,finish='end'):
        if touch:
            def send(kind,points):
                touch.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=points))
            send('Start',[dict(x=x,y=y)])
            for i in range(1,7):
                send('Move',[dict(x=x+dx*i/6,y=y+dy*i/6)])
            if finish=='cancel':
                send('Cancel',[])
            else:
                if finish=='return':
                    send('Move',[dict(x=x,y=y)])
                send('End',[])
        else:
            page.mouse.move(x,y)
            page.mouse.down()
            page.mouse.move(x+dx,y+dy,steps=6)
            if finish=='return':
                page.mouse.move(x,y)
            page.mouse.up()
        page.wait_for_timeout(100)
    assert page.locator('#difficulty span').inner_text()=='95%'
    for w,h,accuracy in [(390,745,'80%'),(844,390,'95%'),(768,1024,'100%'),(1024,768,'100%')]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(200)
        page.locator('#difficulty').tap(timeout=2000)
        page.get_by_role('button',name=accuracy,exact=True).tap()
        page.wait_for_timeout(150)
        assert page.locator('#difficulty span').inner_text()==accuracy,page.locator('body').inner_text()
        if w==390:
            page.reload()
            page.wait_for_timeout(200)
            assert page.locator('#difficulty span').inner_text()==accuracy
        player_break(page)
        page.locator('#sound').tap()
        r=page.locator('#game').bounding_box()
        def snapshot():
            return page.evaluate("document.getElementById('game').toDataURL()")
        before=snapshot()
        drag(r['x']+.5*r['width'],r['y']+.4*r['height'],.15*r['width'],0 if h>w else .24*r['height'])
        aimed=snapshot()
        assert before!=aimed,'aim did not change'
        box=page.locator('#slider').bounding_box()
        pull=[box['x']+box['width']*.5,box['y']+.08*box['height'],0,.55*box['height']]
        for end in (['cancel','return'] if touch else ['return']):
            drag(*pull,end)
            assert page.locator('#slider').get_attribute('aria-valuenow')=='0'
            assert page.locator('#playerStatus').inner_text()=='Your turn'
        drag(*pull)
        page.wait_for_function("document.querySelector('#playerStatus').textContent==='Shooting'",timeout=2000)
        assert page.evaluate('scrollX===0 && scrollY===0')
        assert snapshot()!=aimed
        page.locator('#restart').tap()
        page.locator('#actions .primary').tap()
        page.wait_for_timeout(150)
        assert snapshot()!=before, 'restart reused the previous layout'
        player_break(page)
        assert page.locator('#playerStatus').inner_text()=='Your turn'
        print('Aim, cancel, shoot and restart passed',w,h,flush=True)
    box=page.locator('#slider').bounding_box()
    drag(box['x']+box['width']*.5,box['y']+.08*box['height'],0,.86*box['height'])
    page.wait_for_function("document.querySelector('#blue').classList.contains('active')",timeout=12000)
    page.wait_for_function("Number(document.querySelector('#blue b').textContent)>0",timeout=16000)
    page.wait_for_function("document.querySelector('#red').classList.contains('active') || document.querySelector('dialog').open",timeout=90000)
    print('Bot pocketed',page.locator('#blue b').inner_text(),'blue balls',flush=True)
    print('Break and bot turn passed',flush=True)

with sync_playwright() as pw:
    for name in sys.argv[1:] or ['webkit','chrome']:
        errors=[]
        browser=pw.webkit.launch(headless=False) if name=='webkit' else pw.chromium.launch(channel='chrome',headless=False)
        page=browser.new_page(has_touch=True,is_mobile=True,viewport=dict(width=390,height=745))
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url)
        page.evaluate('document.fonts.ready')
        print(name,flush=True)
        check_layout(page)
        exercise(page,page.context.new_cdp_session(page) if name=='chrome' else None)
        assert not errors,errors
        browser.close()
