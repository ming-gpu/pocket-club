"""Show the bot solving blocked positions in a visible browser."""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.webkit.launch(headless=False)
    page = browser.new_page(viewport={"width": 440, "height": 785}, is_mobile=True, has_touch=True)
    page.goto((root / "index.html").as_uri())
    page.evaluate("document.fonts.ready")
    page.wait_for_function("document.querySelector('#red').classList.contains('active')",timeout=12000)
    page.wait_for_timeout(1500)
    page.locator('#difficulty').tap()
    page.get_by_role('button',name='100%',exact=True).tap()
    page.wait_for_timeout(400)
    page.add_script_tag(path=str(root / "tests" / "blocked.js"))
    for name in ['Combination', 'Bank shot', 'One cushion', 'Two cushions']:
        result = page.evaluate("name => replay(name)",name)
        print(name,result,flush=True)
        assert result["made"] and result["expected"], result
    page.wait_for_timeout(1200)
    browser.close()
