#!/usr/bin/env python3
"""ひとり練習を通しで遊ぶ確かめ：描く（指の追従）→ 約2秒ごとの送り → まちがい → 当てる → 5セット → 終わり → もう一度
使い方:  python3 tools/solocheck.py [--webkit] [--out フォルダ]   途中結果では次へを押す
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
from shot import ROOT, serve, launch, page_errors

K = '() => __hina.kaki()'

async def wait_for(pg, js, ms=15000):
    await pg.wait_for_function(js, timeout=ms)

async def stroke(pg, box, pts):
    # leadは毎回時計から算出。次の画面更新で「よーい」が消え、描画を受け付けてから指を置く。
    await wait_for(pg, """() => document.querySelector("[data-ready]").hidden""", 3000)
    x0, y0 = box['x'] + box['width'] * pts[0][0], box['y'] + box['height'] * pts[0][1]
    await pg.mouse.move(x0, y0); await pg.mouse.down()
    for fx, fy in pts[1:]:
        await pg.mouse.move(box['x'] + box['width'] * fx, box['y'] + box['height'] * fy, steps=6)
    await pg.mouse.up()

async def main(webkit, out):
    srv = serve(); port = srv.server_address[1]; out.mkdir(parents=True, exist_ok=True); bad = []
    async with async_playwright() as p:
        b = await launch(p, webkit)
        cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, device_scale_factor=2)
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
            if await pg.locator('[data-ink],[data-timer]').count(): bad.append('旧ゲージが残っている')
            # 幕：セットのはじめは相手の側がかくれていて、答えの欄は使えない（10秒で開く）
            if n == 1:
                if await pg.locator('[data-curtain].open').count() or not await pg.locator('[data-ans]').is_disabled(): bad.append('はじめの幕が出ていない')
                await pg.screenshot(path=str(out / 'solo-curtain.png'))
            await wait_for(pg, "() => document.querySelector('[data-curtain]').classList.contains('open') && !document.querySelector('[data-ans]').disabled", 14000)
            await wait_for(pg, '() => __hina.kaki().view.sent', 3000)   # はじめの絵は すぐ送る
            k = await pg.evaluate(K)
            if not (k['view']['available'] and k['peer'] > 0): bad.append(f'セット{n}：見本の絵が出ていない')
            # ペン：セットのはじめは いつも黒。赤にしておいて、次のセットで黒にもどるのを見る
            pen = await pg.evaluate("[...document.querySelectorAll('[data-tools] .pen')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')")
            if pen != 0: bad.append(f'セット{n}：はじめのペンが黒でない（{pen}番）')
            await pg.click('[data-tools] .pen:nth-child(2)')
            if await pg.evaluate("document.querySelector('[data-tools] .pen:nth-child(2)').getAttribute('aria-pressed')") != 'true': bad.append(f'セット{n}：赤のペンがえらべない')
            if n == 1:
                await pg.screenshot(path=str(out / 'solo-play.png'))
                # かなでない字は送らない（まちがいに数えない）・カタカナはひらがなにそろえて数える
                await pg.fill('[data-ans]', '林檎'); await pg.click('[data-send]'); await pg.wait_for_timeout(150)
                st = await pg.locator('[data-status]').inner_text()
                if 'ひらがな' not in st or (await pg.evaluate(K))['view']['miss'] != 0: bad.append(f'かなでない字の知らせが出ない（{st}）')
                await pg.fill('[data-ans]', 'バイオリン'); await pg.press('[data-ans]', 'Enter')
                await wait_for(pg, '() => __hina.kaki().view.miss === 1', 2000)
                # 札：たたきつけたあと ✕ がのる → そのとき「ちがうみたい…」→ 少しして札は落ちる
                fu = await pg.evaluate("() => { const f = document.querySelector('[data-fuda]'); return [f.hidden, f.textContent.trim()]; }")
                if fu != [False, 'ばいおりん']: bad.append(f'答えの札が出ない（{fu}）')
                try: await wait_for(pg, "() => document.querySelector('[data-fuda]').classList.contains('ng') && document.querySelector('[data-status]').textContent.includes('ちがう')", 1500)
                except Exception: bad.append('札に ✕ がのらない・まちがいの知らせが出ない（' + await pg.locator('[data-status]').inner_text() + '）')
                try: await wait_for(pg, "() => document.querySelector('[data-fuda]').hidden", 2500)
                except Exception: bad.append('まちがいの札が消えない')
                if await pg.locator('[data-said]').count(): bad.append('まちがえた答えのならびが残っている')
                if await pg.input_value('[data-ans]') != '': bad.append('送ったあと、欄が空になっていない')
                await pg.screenshot(path=str(out / 'solo-miss.png'))
            await pg.fill('[data-ans]', k['answer'])
            if n % 2: await pg.click('[data-send]')
            else: await pg.press('[data-ans]', 'Enter')
            await wait_for(pg, f"() => {{ const k = __hina.kaki(); return k.phase !== 'play' && k.view.history.length === {n}; }}", 3000)
            if n == 1 and not await pg.evaluate("() => __hina.scene() === 'play' && document.querySelector('[data-fuda]').matches('.fuda:not([hidden])')"): bad.append('正解の札の間、対戦の場面にいない')
            await wait_for(pg, "() => __hina.scene() === 'result'", 3000)   # 札の ○ を見せてから結果へ（長くても1.6秒）
            if n == 1: await pg.wait_for_timeout(300); await pg.screenshot(path=str(out / 'solo-result.png'))
            if n < 5:
                await pg.wait_for_timeout(350)
                await pg.click('[data-advance]')
        k = await pg.evaluate(K)
        if k['phase'] != 'done' or k['gallery'] != 5: bad.append(f'終わりにならない {k["phase"]} {k["gallery"]}')
        assert 'score' not in k['view'] and 'gain' not in k['view']['history'][0]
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
