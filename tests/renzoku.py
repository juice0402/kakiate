#!/usr/bin/env python3
"""続けて答える確かめ：変換のとちゅうで「答える」を押しても、さいごは答えの欄にいる（iPhone・iPad のふり ?apple=1 は、見えない足場の欄へ移ってもどる）・欄が空になる・すぐ次が打てる
使い方:  python3 tests/renzoku.py        （CI には入っていない。本物の iPad のキーボードは、ここでは ためせない）
"""
import asyncio, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from playwright.async_api import async_playwright
from shot import serve, launch

OPEN = "() => document.querySelector('[data-curtain]').classList.contains('open') && !document.querySelector('[data-ans]').disabled"
# 変換のとちゅうのふり：compositionstart を出して字を入れ、「答える」を押す。欄から出た回数（blur）も数える
SEND = """(word) => { const a = document.querySelector('[data-ans]'); window.__blur = 0;
  if (!window.__seen) { window.__seen = 1; a.addEventListener('blur', () => { window.__blur++; }); }
  a.dispatchEvent(new CompositionEvent('compositionstart')); a.value = word; }"""

async def run(p, apple):
    srv = serve(); port = srv.server_address[1]; bad = []
    b = await launch(p, False)
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844})
    pg = await cx.new_page()
    await pg.goto(f'http://127.0.0.1:{port}/index.html' + ('?apple=1' if apple else ''))
    await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    await pg.click('#b-solo')
    await pg.wait_for_function(OPEN, timeout=20000)
    await pg.wait_for_function('() => __hina.kaki().view.available', timeout=10000)   # 見本の絵が出てから答えられる
    for i, w in enumerate(['ばいおりん', 'ひみつのことば']):
        if i == 0: await pg.click('[data-ans]')   # 欄に入るのは はじめの1回だけ（あとは出したまま続ける）
        await pg.evaluate(SEND, w); await pg.click('[data-send]'); await pg.wait_for_timeout(80)
        st = await pg.evaluate("() => [document.activeElement === document.querySelector('[data-ans]'), document.querySelector('[data-ans]').value, window.__blur, __hina.kaki().view.miss]")
        if st[0] is not True or st[1] != '' or st[2] != 1: bad.append(f'{i + 1}回目：欄にいる・空・出た回数 = {st[:3]}（出た回数は 1 のはず）')
        hopv = await pg.evaluate("() => { const h = document.querySelector('[data-hop]'), r = h.getBoundingClientRect(); return [h.value, Math.round(r.width), getComputedStyle(h).fontSize]; }")
        if hopv != ['', 1, '16px']: bad.append(f'{i + 1}回目：足場の欄がちがう {hopv}')
        # すぐ次が打てる（本当のキー入力が欄に入る）
        await pg.keyboard.type('abc'); v = await pg.input_value('[data-ans]')
        if v != 'abc': bad.append(f'{i + 1}回目：続けて打った字が入らない（{v!r}）')
        await pg.fill('[data-ans]', '')
        await pg.wait_for_function(f'() => __hina.kaki().view.miss === {i + 1}', timeout=4000)
        await pg.wait_for_timeout(2700)   # 返事待ちの間（ANS_WAIT）をあける
    await b.close(); srv.shutdown()
    return bad

async def main():
    async with async_playwright() as p:
        bad = [f'iPad のふり：{x}' for x in await run(p, True)] + [f'ふつう：{x}' for x in await run(p, False)]
    print('\n'.join(bad) if bad else 'OK 続けて答える（iPad のふり・ふつう）')
    sys.exit(1 if bad else 0)

asyncio.run(main())
