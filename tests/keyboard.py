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
    # 背の高いキーボード（見える高さがせまい）：ブラウザまかせにせず、答えの欄がかくれる分だけ 場面を上へ送る（src/game/kb.js）
    # 見える高さ（visualViewport.height）だけを入れかえて知らせる＝ページの大きさは変わらない端末のふり
    fake = """() => { window.__vh = innerHeight; Object.defineProperty(visualViewport, 'height', { get: () => window.__vh }); }"""
    see = "(h) => { window.__vh = h; visualViewport.dispatchEvent(new Event('resize')); }"
    for width, height, visible in [(393,723,383),(360,640,330),(390,844,400),(390,844,520)]:
        page = browser.new_page(locale='ja-JP', viewport=dict(width=width,height=height))
        page.goto(url + '?scene=play')
        page.wait_for_timeout(350)
        page.evaluate(fake)
        before = page.evaluate(bounds)
        field = page.locator('[data-ans]')
        field.focus()
        page.evaluate(see, visible); page.wait_for_timeout(120)
        after = page.evaluate(bounds)
        need = max(0, round(before[2][1] + before[2][3] + 8 - visible))   # 上げる量＝欄の下のふちが、キーボードの8px 上に出るまで
        assert all(abs((b[1] - a[1]) - need) <= 1 for a, b in zip(after, before)), (width, visible, need, before, after)
        assert after[2][1] + after[2][3] <= visible, (width, visible, after)
        assert [a[2:] for a in after] == [b[2:] for b in before], (width, visible, '大きさが変わった')
        if need: assert after[1][1] >= -1 or before[2][1] + before[2][3] - before[1][1] > visible, (width, visible, '相手の絵が上に切れた', after)
        # ブラウザが見える範囲を勝手に 175px 送ったふり（offsetTop）：その分も足して、見える所の同じ場所に出す
        page.evaluate("() => { window.__top = 175; Object.defineProperty(visualViewport, 'offsetTop', { get: () => window.__top, configurable: true }); visualViewport.dispatchEvent(new Event('scroll')); }")
        page.wait_for_timeout(120)
        pan = page.evaluate(bounds)
        assert all(abs((p[1] - 175) - a[1]) <= 1 for p, a in zip(pan, after)), (width, visible, '送られた分をもどせていない', after, pan)
        page.evaluate("() => { window.__top = 0; visualViewport.dispatchEvent(new Event('scroll')); }")
        field.blur()
        page.evaluate(see, height); page.wait_for_timeout(700)
        assert page.evaluate(bounds) == before, (width, visible, 'もどらない')
        page.close()
        print(width, height, 'キーボードの上', visible, '上げた量', need, 'OK')
    # ホームの招待コードの欄も同じ
    page = browser.new_page(locale='ja-JP', viewport=dict(width=393,height=723))
    page.goto(url + '?scene=title'); page.wait_for_timeout(350); page.evaluate(fake)
    row = "() => { const r = document.querySelector('.joinrow').getBoundingClientRect(); return [r.top, r.bottom]; }"
    b0 = page.evaluate(row)
    page.locator('#in-code').focus(); page.evaluate(see, 330); page.wait_for_timeout(120)
    b1 = page.evaluate(row)
    assert b1[1] <= 330 and abs(b1[1] - min(b0[1], 322)) <= 1, (b0, b1)
    page.locator('#in-code').blur(); page.evaluate(see, 723); page.wait_for_timeout(500)
    assert page.evaluate(row) == b0
    print('ホームの招待コード', b0, '→', b1, 'OK')
    browser.close()
