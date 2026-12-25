"""Run after build with python3 tests/keyboard.py [--webkit]."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url = Path(__file__).resolve().parents[1].joinpath("index.html").as_uri()
bounds = """() => ['.bar','[data-other]','[data-answer]','[data-mine]','.tools']
.map(s => { const el = document.querySelector(s);
  const {x,y,width,height} = el.getBoundingClientRect();
  return [x,y,width,height,el.width,el.height]; })"""

with sync_playwright() as pw:
    browser = (pw.webkit if '--webkit' in sys.argv else pw.chromium).launch()
    for width, height, visible in [(768,940,620),(390,844,480),(375,667,370),(820,1180,730)]:
        page = browser.new_page(locale='ja-JP', viewport=dict(width=width,height=height))
        page.goto(url + '?scene=play&kb=280')
        page.wait_for_timeout(350)
        before = page.evaluate(bounds)
        assert before[2][1]+before[2][3] <= visible, before
        page.evaluate("""() => {
            window.changes = 0;
            for (const el of document.querySelectorAll('.paper canvas'))
              new MutationObserver(() => changes++).observe(el, {attributes:true,attributeFilter:['width','height']});
        }""")
        field = page.locator('[data-ans]')
        field.focus()
        field.fill('やま')
        for h in [height, height+24, height-60, visible, visible+25, visible]:
            page.set_viewport_size(dict(width=width,height=h))
            page.wait_for_timeout(80)
            after = page.evaluate(bounds)
            assert before == after, (width,h,before,after)
        field.blur()
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_timeout(600)
        assert page.evaluate(bounds) == before and page.evaluate('changes') == 0
        assert field.input_value() == 'やま'
        field.focus()
        page.set_viewport_size(dict(width=height,height=width))
        page.wait_for_timeout(150)
        assert page.evaluate("document.documentElement.classList.contains('is-landscape')")
        page.close()
        print(width,height,'OK')
    browser.close()
