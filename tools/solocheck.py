#!/usr/bin/env python3
"""ひとり練習を通しで遊ぶ確かめ：描く（指の追従）→ 約2秒ごとの送り → まちがい → 当てる → 5セット → 終わり → もう一度
使い方:  python3 tools/solocheck.py [--webkit] [--out フォルダ]   約1分（途中結果の7秒×4を待つ）
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
from shot import ROOT, serve, launch, page_errors

K = '() => __hina.kaki()'

async def wait_for(pg, js, ms=15000):
    await pg.wait_for_function(js, timeout=ms)

async def stroke(pg, box, pts):
    x0, y0 = box['x'] + box['width'] * pts[0][0], box['y'] + box['height'] * pts[0][1]
    await pg.mouse.move(x0, y0); await pg.mouse.down()
    for fx, fy in pts[1:]:
        await pg.mouse.move(box['x'] + box['width'] * fx, box['y'] + box['height'] * fy, steps=6)
    await pg.mouse.up()

async def main(webkit, out):
    srv = serve(); port = srv.server_address[1]; out.mkdir(parents=True, exist_ok=True); bad = []
    async with async_playwright() as p:
        b = await launch(p, webkit)
        cx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg = await cx.new_page()
        await pg.goto(f'http://127.0.0.1:{port}/index.html')
        await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
        await pg.click('#b-solo')
        for n in range(1, 6):
            await wait_for(pg, f"() => {{ const k = __hina.kaki(); return k.phase === 'play' && k.round === {n} && k.lead <= 0; }}", 20000)
            box = await pg.locator('[data-mine]').bounding_box()
            assert abs(box['width'] / box['height'] - 1.6) < 0.02, f'絵の形が 8:5 でない {box}'
            await stroke(pg, box, [(0.2, 0.3), (0.5, 0.15), (0.8, 0.3), (0.8, 0.8), (0.2, 0.8), (0.2, 0.3)])
            await stroke(pg, box, [(0.45, 0.8), (0.45, 0.55), (0.58, 0.55), (0.58, 0.8)])
            ink = await pg.evaluate("() => parseFloat(document.querySelector('[data-ink]').style.width)")
            if not ink < 100: bad.append(f'セット{n}：インクのバーがへらない（{ink}）')
            await wait_for(pg, '() => __hina.kaki().view.sent', 3000)   # はじめの絵は すぐ送る
            k = await pg.evaluate(K)
            if not (k['view']['available'] and k['peer'] > 0): bad.append(f'セット{n}：見本の絵が出ていない')
            if n == 1:
                await pg.screenshot(path=str(out / 'solo-play.png'))
                wrong = next(w for w in k['view']['options'] if w != k['answer'])
                await pg.click(f'[data-choices] button[data-w="{wrong}"]')
                await wait_for(pg, '() => __hina.kaki().view.wrong.length === 1', 2000)
                await pg.wait_for_timeout(120)   # 次のこまで択が止まる
                dis = await pg.evaluate("() => [...document.querySelectorAll('[data-choices] button')].every(b => b.disabled)")
                if not dis: bad.append('まちがえたあと、択が止まっていない')
                await pg.wait_for_timeout(5200)
            await pg.click(f'[data-choices] button[data-w="{k["answer"]}"]')
            await wait_for(pg, f"() => {{ const k = __hina.kaki(); return k.phase !== 'play' && k.view.history.length === {n}; }}", 3000)
            if n == 1: await pg.wait_for_timeout(300); await pg.screenshot(path=str(out / 'solo-result.png'))
        k = await pg.evaluate(K)
        if k['phase'] != 'done' or k['gallery'] != 5: bad.append(f'終わりにならない {k["phase"]} {k["gallery"]}')
        gain1 = k['view']['history'][0]['gain'][0][0]
        if not 100 <= gain1 <= 160: bad.append(f'セット1の点がおかしい {gain1}')   # まちがい1回＝100＋残り−15
        figs = await pg.locator('.gallery figure').count()
        if figs != 10: bad.append(f'作品が10枚でない {figs}')
        await pg.wait_for_timeout(300); await pg.screenshot(path=str(out / 'solo-done.png'))
        await pg.click('[data-again]')
        await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.round === 1; }", 3000)
        await pg.click('[data-quit]'); await pg.click('#dialog [data-ok]')
        await wait_for(pg, "() => __hina.scene() === 'title' && __hina.kaki().kind === ''", 3000)
        bad += await page_errors(pg, 'solo')
        await b.close()
    srv.shutdown()
    print('ひとり練習の通し：' + ('OK' if not bad else 'NG\n' + '\n'.join(bad)))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    a = sys.argv[1:]
    out = pathlib.Path(a[a.index('--out') + 1]) if '--out' in a else ROOT / 'tools' / 'out'
    asyncio.run(main('--webkit' in a, out))
