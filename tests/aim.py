"""Check tap and hold controls and cue layering in visible mobile browsers."""
import math
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else (Path(__file__).resolve().parents[1] / "index.html").as_uri()


def check_buttons(page, name):
    page.evaluate("""() => {
        const draw = Paint.frame;
        Paint.frame = (state, time) => {
            window.angle = state.angle;
            draw(state, time);
        };
    }""")
    for w, h in [(320, 480), (667, 300), (844, 390), (768, 1024), (1024, 768), (390, 745)]:
        page.set_viewport_size(dict(width=w, height=h))
        page.wait_for_timeout(200)
        for _ in range(24):
            if page.locator('#red.active').count():
                break
            assert page.locator('#aim-left').is_disabled()
            page.locator('#restart').tap()
            page.locator('#actions .primary').tap()
            page.wait_for_timeout(150)
        page.wait_for_function('window.angle !== undefined')
        initial = page.evaluate('window.angle')
        for side, delta in [('left', -0.1), ('right', 0)]:
            button = page.locator('#aim-' + side)
            box = button.bounding_box()
            assert min(box['width'], box['height']) >= 44, box
            assert box['x'] >= 0 and box['x'] + box['width'] <= w, box
            assert box['y'] >= 0 and box['y'] + box['height'] <= h, box
            assert button.evaluate("""button => {
                const b = button.getBoundingClientRect();
                return [...document.querySelectorAll('nav, .score, #slider, #game, .fine-aim button')]
                    .filter(el => el !== button).every(el => {
                        const r = el.getBoundingClientRect();
                        return r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom;
                    });
            }"""), (w, h, side)
            button.tap(timeout=1800)
            page.wait_for_timeout(100)
            turn = math.degrees(page.evaluate('window.angle') - initial)
            assert abs(turn - delta) < 1e-6, (w, h, side, turn)
        page.screenshot(path=f'verification/aim-{name}-{w}.png')
        print(name, w, h, 'tap and layout passed', flush=True)
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    if name == 'chrome':
        touch = page.context.new_cdp_session(page)
        touch.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[dict(x=x, y=y)]))
        page.wait_for_timeout(650)
        touch.send('Input.dispatchTouchEvent', dict(type='touchCancel', touchPoints=[]))
    else:
        page.mouse.move(x, y)
        page.mouse.down()
        page.wait_for_timeout(650)
        page.mouse.up()
    page.wait_for_timeout(100)
    held = page.evaluate('window.angle')
    assert math.degrees(held - initial) >= 0.3
    page.wait_for_timeout(300)
    assert page.evaluate('window.angle') == held


def check_layer(page, name):
    pixels = page.evaluate("""() => {
        const canvas = document.querySelector('#game');
        const ctx = canvas.getContext('2d');
        const state = {balls: [Pool.ball(0, 'cue', 400, 800)], phase: 'aim',
            effects: [], angle: -Math.PI/2, pull: 0};
        function render() {
            Paint.frame(state, performance.now());
            return Array.from(ctx.getImageData(505*canvas.width/1010,1055*canvas.height/1810,1,1).data);
        }
        const cue = render();
        state.balls.push(Pool.ball(1, 'red', 400, 950));
        const draw = Paint.frame;
        Paint.frame = () => draw(state, performance.now());
        return [cue, render()];
    }""")
    assert pixels[0][3] == 255 and pixels[0] == pixels[1], pixels
    page.wait_for_timeout(150)
    page.screenshot(path=f'verification/layer-{name}.png')
    page.wait_for_timeout(800)
    print(name, 'hold, release and cue above red passed', flush=True)


Path('verification').mkdir(exist_ok=True)
with sync_playwright() as pw:
    for name in ['webkit', 'chrome']:
        browser = pw.webkit.launch(headless=False) if name == 'webkit' else pw.chromium.launch(channel='chrome', headless=False)
        page = browser.new_page(viewport=dict(width=390, height=745), is_mobile=True, has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.evaluate('document.fonts.ready')
        check_buttons(page, name)
        check_layer(page, name)
        assert not errors, errors
        browser.close()
