#!/usr/bin/env python3
"""2つの画面で対戦を確かめる（本当のブラウザ2つ＋手元の部屋のサーバー）
部屋をつくる → コードで参加 → 描く → 相手に届く → リロードして「対戦にもどる」→ 当てる → 途中結果 → 出る → 終了
先に:  cd server && npm i && npm run public && npx wrangler dev --port 8799   （ゲームを直したら npm run public をもう一度）
使い方:  python3 tools/paircheck.py [--webkit] [--out フォルダ] [--base http://127.0.0.1:8799]
"""
import asyncio, pathlib, sys
from PIL import Image
from playwright.async_api import async_playwright
from shot import ROOT, CHECK, launch, page_errors
from solocheck import stroke, wait_for

K = '() => __hina.kaki()'

async def boot(b, base, w, h, more=''):
    cx = await b.new_context(locale='ja-JP', viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True)
    pg = await cx.new_page()
    await pg.goto(base + '/index.html?api=' + base + more)
    await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    return pg

async def ready_pair(a, b, shot=None):
    button = '[data-lobby-ready]'
    for pg in (a, b):
        await pg.locator(button).wait_for(state='visible', timeout=6000)
    await b.wait_for_timeout(400)
    await a.click(button)
    await b.locator('[data-peer-state].ok').wait_for(timeout=3000)
    assert await b.evaluate("() => __hina.scene() === 'wait'")
    if shot:
        await b.screenshot(path=str(shot))
        await a.wait_for_timeout(400)
        await a.click(button)
        await b.locator('[data-peer-state].ok').wait_for(state='hidden', timeout=3000)
    await b.click(button)
    if shot:
        await a.locator('[data-peer-state].ok').wait_for(timeout=3000)
        await a.wait_for_timeout(400)
        await a.click(button)

async def main(webkit, out, base):
    out.mkdir(parents=True, exist_ok=True); bad = []
    async with async_playwright() as p:
        b = await launch(p, webkit)
        A = await boot(b, base, 390, 844)      # スマホ
        B = await boot(b, base, 768, 1024)     # iPad mini
        await A.click('#b-make')
        await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().code.length === 5")
        code = (await A.evaluate(K))['code']
        if (await A.locator('[data-code]').inner_text()).strip() != code: bad.append('待合のコードがちがう')
        if await A.locator('[data-qr] svg').count() != 1: bad.append('待合に QR が出ていない')
        await A.screenshot(path=str(out / 'pair-wait.png'))
        await B.fill('#in-code', code.lower()); await B.click('#b-join')   # 小文字で打っても入れる
        await ready_pair(A, B, out / 'pair-ready.png')
        for pg in (A, B):
            await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.round === 1 && k.lead <= 0; }", 12000)
        boxA = await A.locator('[data-mine]').bounding_box(); boxB = await B.locator('[data-mine]').bounding_box()
        await stroke(A, boxA, [(0.2, 0.3), (0.5, 0.15), (0.8, 0.3), (0.8, 0.8), (0.2, 0.8), (0.2, 0.3)])
        await stroke(B, boxB, [(0.5, 0.2), (0.65, 0.75), (0.25, 0.4), (0.75, 0.4), (0.35, 0.75), (0.5, 0.2)])
        for pg, who in ((A, 'A'), (B, 'B')):
            await wait_for(pg, '() => { const k = __hina.kaki(); return k.view.sent && k.view.available && k.peer > 0; }', 4000)
        await A.wait_for_timeout(200)
        await A.screenshot(path=str(out / 'pair-a.png')); await B.screenshot(path=str(out / 'pair-b.png'))

        # B がリロード →「対戦にもどる」→ 同じ席・自分の絵と相手の絵がもどる
        await B.reload(); await wait_for(B, '() => window.__hina && __hina.ready'); await B.wait_for_timeout(350)
        if await B.locator('#b-resume').is_hidden(): bad.append('リロードのあと「対戦にもどる」が出ない')
        await wait_for(A, '() => __hina.kaki().room.on[1] === false', 4000)
        await A.wait_for_timeout(150)
        if '相手' not in await A.locator('[data-hint]').inner_text(): bad.append('相手が切れた知らせが出ない')
        await B.click('#b-resume')
        await wait_for(B, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.peer > 0; }", 6000)
        await B.wait_for_timeout(300)
        painted = await B.evaluate('''() => {
            const cv = document.querySelector('[data-mine]');
            return cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data.some((v,i,a) => i%4===0 && v<220 && a[i+3]>0);
        }''')
        if not painted: bad.append('復帰した自分の紙に線がない')

        ka, kb = await A.evaluate(K), await B.evaluate(K)
        await A.fill('[data-ans]', 'ばいおりん'); await A.press('[data-ans]', 'Enter')
        await wait_for(A, '() => __hina.kaki().view.miss === 1', 3000)
        await wait_for(B, '() => __hina.kaki().view.peerSaid.length === 1', 3000)
        await B.wait_for_timeout(150)
        seen = await B.locator('[data-hint]').inner_text()
        if 'ばいおりん' not in seen or '？？？' in seen: bad.append(f'相手のまちがいの出し方がちがう（{seen}）')
        # 札：答えた人（A）は相手の絵の上・描いた人（B）は自分の紙の上（12/26〜 打った字のまま）
        FU = "(k) => { const f = document.querySelector(k); return [f.hidden, f.textContent.trim(), f.classList.contains('ng'), f.classList.contains('ok')]; }"
        try: await wait_for(B, "() => document.querySelector('[data-fuda-mine]').classList.contains('ng')", 2000)
        except Exception: bad.append('描いた人の紙に、相手の札と ✕ が出ない')
        fb = await B.evaluate(FU, '[data-fuda-mine]')
        await B.screenshot(path=str(out / 'pair-said.png'))   # 相手の打った字：自分の紙の札と、下の1行
        if fb[:2] != [False, 'ばいおりん']: bad.append(f'描いた人の紙の札がちがう（{fb}）')
        try: await wait_for(B, "() => document.querySelector('[data-fuda-mine]').hidden", 3000)
        except Exception: bad.append('描いた人の紙の ✕ の札が消えない')
        await B.fill('[data-ans]', ka['myText']); await B.click('[data-send]')
        await wait_for(B, '() => __hina.kaki().view.hit', 3000)
        await wait_for(A, '() => __hina.kaki().view.solved', 3000)
        try: await wait_for(A, "() => document.querySelector('[data-fuda-mine]').classList.contains('ok')", 2000)
        except Exception: bad.append('当てられた人の紙に ○ の札が出ない')
        fa = await A.evaluate(FU, '[data-fuda-mine]')
        if fa[1] != ka['myText']: bad.append(f'当てられた人の紙の札の字がちがう（{fa}・{ka["myText"]}）')
        await A.fill('[data-ans]', kb['myText']); await A.press('[data-ans]', 'Enter')
        for pg in (A, B):
            await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'result' && k.gallery === 1 && __hina.scene() === 'result'; }", 4000)
        await A.wait_for_timeout(400)
        figs = await A.locator('.gallery figure').count()
        if figs != 2: bad.append(f'途中結果の絵が2枚でない {figs}')
        await A.screenshot(path=str(out / 'pair-result.png'))
        ka = await A.evaluate(K)

        await A.wait_for_timeout(350)
        await A.click('[data-advance]')
        await wait_for(B, "() => __hina.kaki().view.peerReady")
        await A.wait_for_timeout(7500)
        assert (await B.evaluate(K))['phase'] == 'result'
        await A.click('[data-advance]')
        await wait_for(B, "() => !__hina.kaki().view.peerReady")
        await B.click('[data-advance]')
        await wait_for(A, "() => __hina.kaki().view.peerReady")
        await A.wait_for_timeout(350)
        await A.click('[data-advance]')
        # 次のセットで A が出る → B も終了
        for pg in (A, B):
            await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.round === 2; }", 10000)
        await A.wait_for_timeout(400)
        # 白紙での相談。1人では答えは出ず、取り消しもできる。
        await A.click('[data-reveal]'); await A.click('#dialog [data-ok]')
        await wait_for(B, "() => __hina.kaki().view.peerReveal")
        assert (await B.evaluate(K))['phase'] == 'play'
        await A.wait_for_timeout(400); await A.click('[data-reveal]')
        await wait_for(B, "() => !__hina.kaki().view.peerReveal")
        await wait_for(A, "() => !__hina.kaki().view.reveal")
        await A.wait_for_timeout(450)  # 同じボタンの連打防止（350ms）が解けてから再申請
        for pg in (B,A):
            await pg.click('[data-reveal]'); await pg.click('#dialog [data-ok]')
        for pg in (A,B):
            await wait_for(pg, "() => __hina.kaki().phase === 'result' && __hina.kaki().gallery === 2")
        await A.wait_for_timeout(400)
        for pg in (A,B): await pg.click('[data-advance]')
        await wait_for(A, "() => __hina.kaki().round === 3")
        await A.wait_for_timeout(400)
        await A.click('[data-quit]'); await A.click('#dialog [data-ok]')
        await wait_for(A, "() => __hina.scene() === 'title'", 3000)
        await wait_for(B, "() => { const k = __hina.kaki(); return k.phase === 'done' && k.view.loser === 0 && k.view.peerGone; }", 4000)
        await B.wait_for_timeout(400)
        if not await B.locator('[data-again]').is_disabled(): bad.append('相手が出たのに「もう一度」が押せる')
        await B.screenshot(path=str(out / 'pair-done.png'))
        if not await A.locator('#b-resume').is_hidden(): bad.append('出たあとも「対戦にもどる」が出ている')
        # 招待の住所（QR の中身）で開くと、コードを打たずにそのまま入る
        await A.click('#b-make')
        await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().code.length === 5 && !!__hina.kaki().room")
        code2 = (await A.evaluate(K))['code']
        C = await boot(b, base, 390, 844, '&room=' + code2)
        await ready_pair(A, C)
        for pg in (A, C):
            await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.round === 1; }", 8000)
        if 'room=' in await C.evaluate('() => location.search'): bad.append('入ったあとも住所に ?room= が残っている')
        # 同じブラウザのもう1つのタブで同じ部屋にもどる → 古いタブは席をゆずってホームへ（2つのタブで席を取り合わない）
        C2 = await C.context.new_page()
        await C2.goto(base + '/index.html?api=' + base)
        await wait_for(C2, '() => window.__hina && __hina.ready'); await C2.wait_for_timeout(350)
        await C2.click('#b-resume')
        await wait_for(C2, "() => __hina.kaki().phase === 'play'", 6000)
        await wait_for(C, "() => __hina.scene() === 'title' && __hina.kaki().kind === ''", 6000)
        if 'ほかの画面' not in await C.locator('#t-msg').inner_text(): bad.append('席をゆずった知らせが出ない')
        await C2.wait_for_timeout(1500)
        k2 = await C2.evaluate(K)
        if not (k2['phase'] == 'play' and k2['net'] == 'ok'): bad.append(f'新しいタブが落ちついていない {k2["phase"]} {k2["net"]}')
        # 途中結果の間にリロード →「対戦にもどる」で、作品がもどる
        for pg in (A, C2): await wait_for(pg, '() => __hina.kaki().lead <= 0', 6000)   # 「よーい」の間は描けない
        await A.wait_for_timeout(100)
        ka2 = await A.evaluate(K)
        boxA = await A.locator('[data-mine]').bounding_box(); boxC = await C2.locator('[data-mine]').bounding_box()
        await stroke(A, boxA, [(0.2, 0.2), (0.8, 0.8)]); await stroke(C2, boxC, [(0.2, 0.8), (0.8, 0.2)])
        for pg in (A, C2): await wait_for(pg, '() => { const k = __hina.kaki(); return k.view.sent && k.view.available; }', 5000)
        kc2 = await C2.evaluate(K)
        await A.fill('[data-ans]', kc2['myText']); await A.click('[data-send]')
        await wait_for(A, '() => __hina.kaki().view.hit', 3000)
        await C2.fill('[data-ans]', ka2['myText']); await C2.press('[data-ans]', 'Enter')
        await wait_for(C2, "() => __hina.kaki().phase === 'result'", 4000)
        await C2.reload(); await wait_for(C2, '() => window.__hina && __hina.ready'); await C2.wait_for_timeout(350)
        await C2.click('#b-resume')
        await wait_for(C2, "() => { const k = __hina.kaki(); return (k.phase === 'result' || k.phase === 'play') && k.view.history.length === 1 && k.gallery === 1; }", 6000)
        bad += await page_errors(C, 'C'); bad += await page_errors(C2, 'C2')
        # 通報：対戦の画面の旗 → 確かめの窓 → 通報した人はホームへ・された人には「相手は部屋を出たよ」だけ → そのあと同じ部屋に入れない
        await A.evaluate("() => __hina.go('title')"); await wait_for(A, "() => __hina.scene() === 'title' && __hina.kaki().kind === ''", 3000)   # ホームに行くと試合を出る
        D = await boot(b, base, 360, 640)
        await A.wait_for_timeout(300); await A.click('#b-make')
        await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().code.length === 5 && !!__hina.kaki().room")
        code3 = (await A.evaluate(K))['code']
        await D.fill('#in-code', code3); await D.press('#in-code', 'Enter')   # キーボードの「開く」でも参加
        await ready_pair(A, D)
        for pg in (A, D): await wait_for(pg, "() => { const k = __hina.kaki(); return k.phase === 'play' && k.lead <= 0; }", 12000)
        boxA = await A.locator('[data-mine]').bounding_box()
        await stroke(A, boxA, [(0.2, 0.2), (0.8, 0.8), (0.2, 0.8)])
        await wait_for(D, '() => __hina.kaki().peer > 0', 5000)
        await D.wait_for_timeout(200); await D.screenshot(path=str(out / 'pair-report.png'))
        r = await D.evaluate(CHECK)
        if r['over'] or r['small'] or r['clip']: bad.append(f'通報の旗のある画面（360x640）の見た目 {r}')
        await D.click('#sc-play [data-report]')
        if '通報' not in await D.locator('#dialog [data-text]').inner_text(): bad.append('通報の確かめの窓が出ない')
        await D.click('#dialog [data-ok]')
        await wait_for(D, "() => __hina.scene() === 'title' && __hina.kaki().kind === ''", 6000)
        if '通報したよ' not in await D.locator('#t-msg').inner_text(): bad.append('通報したあとの知らせが出ない')
        if not await D.locator('#b-resume').is_hidden(): bad.append('通報したあとも「対戦にもどる」が出ている')
        await wait_for(A, "() => { const k = __hina.kaki(); return __hina.scene() === 'result' && k.phase === 'done' && k.view.peerGone && k.view.loser === null; }", 4000)   # 結果の場面に切りかわるのも待つ（さいごの札を見せる1こまの待ちがある）
        await A.wait_for_timeout(300)
        if '通報' in await A.locator('#sc-result [data-note]').inner_text(): bad.append('通報された人に通報と伝えている')
        if await A.locator('#sc-result [data-report]').is_hidden(): bad.append('結果の画面に通報のボタンがない')
        r = await A.evaluate(CHECK)
        if r['over'] or r['small'] or r['clip']: bad.append(f'結果の画面の見た目 {r}')
        await A.click('[data-home]'); await wait_for(A, "() => __hina.scene() === 'title'", 3000)
        await A.wait_for_timeout(300); await A.click('#b-make')
        await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().code.length === 5 && !!__hina.kaki().room")
        code4 = (await A.evaluate(K))['code']
        await D.fill('#in-code', code4); await D.click('#b-join')
        await wait_for(D, "() => document.querySelector('#t-msg').textContent.includes('いっぱい')", 6000)
        if await D.evaluate("() => __hina.scene()") != 'title': bad.append('ブロックした相手の部屋に入れてしまった')
        bad += await page_errors(D, 'D')
        for pg, who in ((A, 'A'), (B, 'B')): bad += await page_errors(pg, who)
        await b.close()
    ims = [Image.open(out / f'pair-{n}.png') for n in ('a', 'b', 'result', 'done')]
    hh = 844; ims = [i.resize((round(i.width * hh / i.height), hh)) for i in ims]
    sheet = Image.new('RGB', (sum(i.width for i in ims) + 10 * (len(ims) - 1), hh), 'white'); x = 0
    for i in ims: sheet.paste(i, (x, 0)); x += i.width + 10
    sheet.save(out / 'pair.png')
    print('2つの画面の対戦：' + ('OK' if not bad else 'NG\n' + '\n'.join(bad)))
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    a = sys.argv[1:]
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    asyncio.run(main('--webkit' in a, pathlib.Path(opt('--out', str(ROOT / 'tools' / 'out'))), opt('--base', 'http://127.0.0.1:8799')))
