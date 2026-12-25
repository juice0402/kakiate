"""工房（あそびトーク）に出す絵を作る：docs/kobo/cover.png（表紙 800x1200）・shot1〜3.png（画面の絵 480x720）・icon.png（1024・app-icon.png の写し）
使い方：node tools/build.mjs のあと python3 tools/kobo.py（--back で「ゲーム工房にもどる」の確かめだけ）"""
import shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from shot import serve

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / 'kobo'
# 表紙：タイトルの はんぺんの絵とロゴだけ（ボタンは出さない）
COVER = """
#sc-title .menu, #sc-title .foot, #sc-title #t-msg, #sc-title .sub, #sc-title > p, #devbtn { display: none !important; }
#sc-title { justify-content: center !important; align-items: center !important; gap: 0.25rem !important; }
#sc-title .mascot { width: 17.5rem !important; height: auto !important; aspect-ratio: auto !important; max-width: none !important; margin: 0 !important; }
#sc-title .logo { width: 18.5rem !important; max-width: none !important; margin: 0 !important; }
"""

def page_of(b, port, w, h, k, q):
    pg = b.new_context(locale='ja-JP', viewport={'width': w, 'height': h}, device_scale_factor=k).new_page()
    pg.goto(f'http://127.0.0.1:{port}/index.html?seed=7&lang=ja&{q}')
    pg.wait_for_function('window.__hina && __hina.ready'); pg.wait_for_timeout(900)
    return pg

def main():
    srv = serve(); port = srv.server_address[1]
    with sync_playwright() as p:
        b = p.chromium.launch()
        if '--back' in sys.argv:
            pg = b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}).new_page()
            pg.add_init_script("window.KOBO_HOME = '/kobo/gisuru-battle'")
            pg.goto(f'http://127.0.0.1:{port}/index.html?scene=settings&seed=7'); pg.wait_for_function('window.__hina && __hina.ready'); pg.wait_for_timeout(400)
            assert pg.locator('[data-kobo]').is_visible(), 'もどるボタンが出ない'
            with pg.expect_navigation(): pg.click('[data-kobo]')
            assert pg.url.endswith('/kobo/gisuru-battle'), pg.url
            pg2 = page_of(b, port, 390, 844, 1, 'scene=settings')
            assert pg2.locator('[data-kobo]').is_hidden(), '工房の外でも もどるボタンが出ている'
            print('ゲーム工房にもどる：OK（KOBO_HOME があるときだけ出る・押すと', pg.url.split('/', 3)[3], 'へ）')
            b.close(); return
        pg = page_of(b, port, 400, 600, 2, 'scene=title')
        pg.add_style_tag(content=COVER); pg.wait_for_timeout(300)
        pg.screenshot(path=str(OUT / 'cover.png'))
        # 1：ひとり練習の本物の画面（見本の絵が描きあがるのを待って、自分の紙にも描く）
        pg = page_of(b, port, 360, 540, 480 / 360, 'x=1')
        pg.click('#b-solo')
        pg.wait_for_function("() => { const k = __hina.kaki(); return k.phase === 'play' && k.lead <= 0; }", timeout=15000)
        pg.wait_for_timeout(600)
        box = pg.locator('[data-mine]').bounding_box()
        at = lambda u, v: (box['x'] + box['width'] * u, box['y'] + box['height'] * v)
        cat = [[(0.30, 0.42), (0.28, 0.16), (0.40, 0.30), (0.60, 0.30), (0.72, 0.16), (0.70, 0.42), (0.74, 0.62), (0.62, 0.82), (0.38, 0.82), (0.26, 0.62), (0.30, 0.42)],
               [(0.41, 0.50), (0.42, 0.56)], [(0.59, 0.50), (0.58, 0.56)], [(0.47, 0.64), (0.50, 0.68), (0.53, 0.64)],
               [(0.20, 0.58), (0.06, 0.54)], [(0.20, 0.66), (0.07, 0.70)], [(0.80, 0.58), (0.94, 0.54)], [(0.80, 0.66), (0.93, 0.70)]]
        for line in cat:
            pg.mouse.move(*at(*line[0])); pg.mouse.down()
            for u, v in line[1:]: pg.mouse.move(*at(u, v), steps=6)
            pg.mouse.up(); pg.wait_for_timeout(60)
        pg.wait_for_function("() => !document.querySelector('[data-ans]').disabled", timeout=20000)   # 幕が開く
        pg.wait_for_timeout(9000)   # 見本が描きあがる
        pg.mouse.move(5, 5)
        pg.screenshot(path=str(OUT / 'shot1.png'))
        for n, q in [(2, 'scene=result'), (3, 'scene=hockey')]:
            pg = page_of(b, port, 360, 540, 480 / 360, q)
            pg.screenshot(path=str(OUT / f'shot{n}.png'))
        b.close()
    shutil.copyfile(OUT / 'app-icon.png', OUT / 'icon.png')
    print('docs/kobo/ に cover.png・shot1〜3.png・icon.png')

main()
