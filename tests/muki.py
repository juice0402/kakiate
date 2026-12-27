#!/usr/bin/env python3
"""向きの確かめ：キーボードでページの高さが ちぢむ端末（iPhone のブラウザなど）でも、「縦にしてね」の札が出ない・字が打てる
ふり：指でさわれる端末（has_touch）・?apple=1・欄に入ってから 高さだけを下げる（set_viewport_size）
見る所：ホームの招待コードの欄／ひとり練習の答えの欄／変換のとちゅうで「答える」→ 次を打つ／欄から出たあとも キーボードが残っている間
札が要るとき（スマホを本当に横にした＝幅が変わる）は、今までどおり出る
使い方:  python3 tests/muki.py        （CI には入っていない。本物の iPhone のキーボードは、ここでは ためせない）
"""
import asyncio, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from playwright.async_api import async_playwright
from shot import serve, launch

OPEN = "() => document.querySelector('[data-curtain]').classList.contains('open') && !document.querySelector('[data-ans]').disabled"
SEE = """() => { const r = document.getElementById('rotate'), c = document.documentElement.classList;
  return [!r.hidden, c.contains('is-portrait'), document.activeElement && document.activeElement.id || document.activeElement.tagName]; }"""
# 大きさ（幅・高さ）と、キーボードが出ている間の高さ。はじめの2つは 高さが幅より小さくなる・3つめは 大きいまま
SIZES = [(390, 664, 330), (375, 548, 300), (393, 750, 420)]


async def run(p):
    srv = serve(); port = srv.server_address[1]; bad = []
    b = await launch(p, False)
    base = f'http://127.0.0.1:{port}/index.html?apple=1'

    async def card(pg, tag, want=False):
        on, tall, _ = await pg.evaluate(SEE)
        if on != want: bad.append(f'{tag}：「縦にしてね」の札が {"出ている" if on else "出ていない"}')
        if not want and not tall: bad.append(f'{tag}：横の画面あつかい（is-landscape）になった')

    async def one(w, h, kb, tag):
        cx = await b.new_context(locale='ja-JP', viewport={'width': w, 'height': h}, has_touch=True)
        pg = await cx.new_page()
        await pg.goto(base)
        await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
        if not await pg.evaluate('navigator.maxTouchPoints > 0'): bad.append(f'{tag}：指でさわれる端末のふりになっていない')

        # 1) ホームの招待コードの欄
        await pg.focus('#in-code'); await pg.set_viewport_size({'width': w, 'height': kb}); await pg.wait_for_timeout(700)
        await card(pg, f'{tag} 招待コードの欄')
        await pg.keyboard.type('ab'); v = await pg.input_value('#in-code')
        if len(v) != 2: bad.append(f'{tag} 招待コードの欄：字が入らない（{v!r}）')
        # 欄から出たあとも、キーボードが しばらく残る端末（高さは ちぢんだまま）
        await pg.evaluate("document.getElementById('in-code').blur()"); await pg.wait_for_timeout(800)
        await card(pg, f'{tag} 招待コードの欄から出たあと（キーボードが残っている）')
        await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(300)
        await card(pg, f'{tag} キーボードが ひっこんだあと')
        await pg.fill('#in-code', '')

        # 2) ひとり練習の答えの欄
        await pg.click('#b-solo')
        await pg.wait_for_function(OPEN, timeout=20000)
        await pg.wait_for_function('() => __hina.kaki().view.available', timeout=10000)
        await pg.click('[data-ans]'); await pg.set_viewport_size({'width': w, 'height': kb}); await pg.wait_for_timeout(300)
        await card(pg, f'{tag} 答えの欄')

        # 3) 変換のとちゅうで「答える」→ もう1つの欄へ移る → 0.5秒より あとでも札が出ない・次が打てる（2回＝もとの欄へ もどる回も）
        for i, word in enumerate(['ばいおりん', 'ひみつのことば']):
            await pg.evaluate("(x) => { const a = document.querySelector('[data-ans]'); a.dispatchEvent(new CompositionEvent('compositionstart')); a.value = x; }", word)
            await pg.click('[data-send]'); await pg.wait_for_timeout(900)
            await card(pg, f'{tag} 答えたあと（{i + 1}回目）')
            # 欄から欄へ移っただけ：高さは止めたまま（紙を ちぢめて描きなおさない＝アプリの中でも同じ道を通る）
            vh = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--vh').trim()")
            if vh != f'{h}px': bad.append(f'{tag} 答えたあと（{i + 1}回目）：打っている間に画面の高さが変わった（--vh {vh}）')
            await pg.keyboard.type('abc'); v = await pg.input_value('[data-ans]')
            if v != 'abc': bad.append(f'{tag} 答えたあと（{i + 1}回目）：続けて打った字が入らない（{v!r}）')
            await pg.fill('[data-ans]', '')
            await pg.wait_for_function(f'() => __hina.kaki().view.miss === {i + 1}', timeout=4000)
            await pg.wait_for_timeout(2700)   # 返事待ちの間（ANS_WAIT）をあける

        # 4) 答えの欄から出て、キーボードが ひっこむ → 紙の大きさが もとにもどる（高さを止めたままに なっていない）
        await pg.evaluate("document.querySelector('[data-ans]').blur()")
        await pg.set_viewport_size({'width': w, 'height': h}); await pg.wait_for_timeout(800)
        await card(pg, f'{tag} 答えの欄から出たあと')
        vh = await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--vh').trim()")
        if vh != f'{h}px': bad.append(f'{tag} 答えの欄から出たあと：画面の高さが もどっていない（--vh {vh}）')
        await cx.close()


    for w, h, kb in SIZES:
        tag = f'{w}x{h}→{kb}'
        try: await one(w, h, kb, tag)
        except Exception as e: bad.append(f'{tag}：とちゅうで止まった（{str(e).splitlines()[0][:90]}）')

    # 5) 本当に横にした（幅が変わる）ときは、今までどおり札が出る。縦にもどすと消える。欄に入っている間に回しても同じ
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, has_touch=True)
    pg = await cx.new_page()
    await pg.goto(base); await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    for field in [False, True]:
        t = '欄に入ったまま回す' if field else '回す'
        if field: await pg.focus('#in-code')
        await pg.set_viewport_size({'width': 844, 'height': 390}); await pg.wait_for_timeout(300)
        await card(pg, f'{t}：横', True)
        await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.wait_for_timeout(300)
        await card(pg, f'{t}：縦にもどした')
    await cx.close()

    # 6) 指でさわらない端末（パソコン）は今までどおり：窓の高さだけを幅より小さくすると、札が出る
    cx = await b.new_context(locale='ja-JP', viewport={'width': 500, 'height': 800})
    pg = await cx.new_page()
    await pg.goto(base); await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    await pg.set_viewport_size({'width': 500, 'height': 400}); await pg.wait_for_timeout(300)
    await card(pg, 'パソコンの窓を低くした', True)
    await cx.close()

    # 7) 幅まで変わる端末（欄に入るとページが拡大される など）：スマホそのものが縦なら、ページが横長に見えても札を出さない
    #    端末の向き（screen.orientation）は、ここでは にせ物を入れる（window.__so）。横に持ちかえたら札が出る
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 664}, screen={'width': 390, 'height': 844}, has_touch=True)
    await cx.add_init_script("window.__so = 'portrait-primary'; Object.defineProperty(screen, 'orientation', { get: () => ({ type: window.__so }), configurable: true });")
    pg = await cx.new_page()
    await pg.goto(base); await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    for field in [True, False]:
        t = '幅も変わる（欄に入っている）' if field else '幅も変わる（欄の外）'
        if field: await pg.focus('#in-code')
        else: await pg.evaluate("document.activeElement.blur()")
        await pg.set_viewport_size({'width': 354, 'height': 300}); await pg.wait_for_timeout(700)
        await card(pg, t)
        await pg.set_viewport_size({'width': 390, 'height': 664}); await pg.wait_for_timeout(300)
        await card(pg, f'{t}：もどした')
    await pg.evaluate("window.__so = 'landscape-primary'")
    await pg.set_viewport_size({'width': 844, 'height': 390}); await pg.wait_for_timeout(300)
    await card(pg, '端末を横に持ちかえた', True)
    await pg.evaluate("window.__so = 'portrait-primary'")
    await pg.set_viewport_size({'width': 390, 'height': 664}); await pg.wait_for_timeout(300)
    await card(pg, '端末を縦にもどした')
    await cx.close()

    await b.close(); srv.shutdown()
    return bad


async def main():
    async with async_playwright() as p:
        bad = await run(p)
    print('\n'.join(bad) if bad else f'OK 向き（キーボードで高さが ちぢむ端末のふり・{len(SIZES)}つの大きさ）')
    sys.exit(1 if bad else 0)

asyncio.run(main())
