#!/usr/bin/env python3
"""Game Center の実績の確かめ（本当のブラウザ2つ＋手元の部屋のサーバー・約90秒）
アプリのふり（window.APP_GAMECENTER・APP_ACHIEVE・APP_ACHIEVEMENTS）をして、5セットを2人とも1回目で当てて通す →
送られた実績の id・セーブの数・設定の「Game Center」の行（ログインしている人にだけ出る）とロゴを見る。
先に:  cd server && npm i && npm run public && npx wrangler dev --port 8799
使い方:  python3 tools/gccheck.py [--out フォルダ] [--base http://127.0.0.1:8799]
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
from shot import ROOT, launch, page_errors
from solocheck import stroke, wait_for
from paircheck import boot, ready_pair

K = '() => __hina.kaki()'
APP = """() => { window.__gc = { got: [], opened: 0 }; window.APP_GAMECENTER = true;
  window.APP_ACHIEVE = (id) => { window.__gc.got.push(id); }; window.APP_ACHIEVEMENTS = () => { window.__gc.opened++; };
  dispatchEvent(new Event('app-gamecenter')); }"""
OPEN = "() => document.querySelector('[data-curtain]').classList.contains('open') && !document.querySelector('[data-ans]').disabled"

async def main(out, base):
    out.mkdir(parents=True, exist_ok=True); bad = []
    async with async_playwright() as p:
        b = await launch(p, False)
        A = await boot(b, base, 390, 844); B = await boot(b, base, 390, 844)
        # ブラウザ（アプリの外）：設定に Game Center の行は出ない・ロゴは出る
        await A.evaluate("() => __hina.go('settings')"); await A.wait_for_timeout(300)
        if await A.locator('#sc-settings [data-gc]').is_visible(): bad.append('ブラウザなのに Game Center の行が出ている')
        logo = await A.evaluate("() => { const i = document.querySelector('.kobo-logo'); const r = i.getBoundingClientRect(); return [i.complete && i.naturalWidth > 0, Math.round(r.width), Math.round(r.height), Math.round(r.bottom), innerHeight]; }")
        if not logo[0] or logo[2] < 30 or logo[3] > logo[4]: bad.append(f'設定のロゴが出ていない・はみ出している {logo}')
        if abs(logo[1] / logo[2] - 460 / 362) > 0.03: bad.append(f'ロゴのたてよこの比がちがう {logo}')
        await A.screenshot(path=str(out / 'gc-settings-web.png'))
        for pg in (A, B): await pg.evaluate(APP)
        await A.wait_for_timeout(200)
        if not await A.locator('#sc-settings [data-gc]').is_visible(): bad.append('アプリ（ログインずみ）なのに Game Center の行が出ない')
        await A.click('[data-gcopen]'); await A.wait_for_timeout(400)
        if (await A.evaluate('() => window.__gc.opened')) != 1: bad.append('「見る」で実績の画面を開いていない')
        await A.screenshot(path=str(out / 'gc-settings-app.png'))
        await A.evaluate("() => __hina.go('title')"); await A.wait_for_timeout(300)

        await A.click('#b-make')
        await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().code.length === 5")
        await B.fill('#in-code', (await A.evaluate(K))['code']); await B.click('#b-join')
        await ready_pair(A, B)
        for r in range(1, 6):
            for pg in (A, B):
                await wait_for(pg, f"() => {{ const k = __hina.kaki(); return k.phase === 'play' && k.round === {r} && k.lead <= 0; }}", 14000)
            await A.wait_for_timeout(500)   # 場面が変わった直後は、まだ紙に描けない
            for pg in (A, B):
                await stroke(pg, await pg.locator('[data-mine]').bounding_box(), [(0.2, 0.3), (0.6, 0.2), (0.8, 0.7), (0.3, 0.8)])
            for pg in (A, B):
                await wait_for(pg, '() => { const k = __hina.kaki(); return k.view.sent && k.view.available; }', 6000)
                await wait_for(pg, OPEN, 14000)
            ka, kb = await A.evaluate(K), await B.evaluate(K)
            await B.fill('[data-ans]', ka['myText']); await B.click('[data-send]')
            await wait_for(B, '() => __hina.kaki().view.hit', 4000)
            await A.fill('[data-ans]', kb['myText']); await A.click('[data-send]')
            want = 'result' if r < 5 else 'judge'
            for pg in (A, B):
                await wait_for(pg, f"() => __hina.kaki().phase === '{want}' && __hina.scene() === 'result'", 6000)
            if r < 5:
                await A.wait_for_timeout(400)
                await A.click('[data-advance]'); await wait_for(B, '() => __hina.kaki().view.peerReady', 4000); await B.click('[data-advance]')
        await A.wait_for_timeout(600)
        want = ['kakiate_all_both', 'kakiate_got_first', 'kakiate_hit_clean', 'kakiate_hit_first', 'kakiate_pair_first']
        for pg, who in ((A, 'A'), (B, 'B')):
            sent = sorted(set(await pg.evaluate('() => window.__gc.got')))
            snap = await pg.evaluate('() => __hina.snap()')
            if sent != want: bad.append(f'{who}: 送った実績がちがう {sent}')
            if sorted(snap['ach']) != want: bad.append(f"{who}: セーブの実績がちがう {sorted(snap['ach'])}")
            if (snap['gcHit'], snap['gcGot'], snap['gcPair']) != (5, 5, 1): bad.append(f"{who}: 数がちがう {snap['gcHit']} {snap['gcGot']} {snap['gcPair']}")
            bad += await page_errors(pg, who)
        # あとからログインした人：開きなおしたときと 'app-gamecenter' で、取ってある実績を全部送りなおす
        await A.evaluate("() => { window.__gc.got = []; dispatchEvent(new Event('app-gamecenter')); }")
        if sorted(await A.evaluate('() => window.__gc.got')) != want: bad.append('ログインの知らせで実績を送りなおしていない')
        await b.close()
    print('\n'.join(bad) if bad else 'OK：Game Center の実績（2人・5セット）・設定の行・ロゴ')
    return 1 if bad else 0

if __name__ == '__main__':
    a = sys.argv[1:]
    out = pathlib.Path(a[a.index('--out') + 1]) if '--out' in a else ROOT / 'tools' / 'out'
    base = a[a.index('--base') + 1] if '--base' in a else 'http://127.0.0.1:8799'
    sys.exit(asyncio.run(main(out, base)))
