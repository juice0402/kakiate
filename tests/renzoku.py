#!/usr/bin/env python3
"""続けて答える確かめ：変換のとちゅうで「答える」を押しても、さいごは答えの欄にいる・欄が空になる・すぐ次が打てる
アプリの中のふり（?apple=1）は、もう1つの答えの欄へ移って そちらを使いつづける（見えている欄はいつも1つ・data-ans がついているほう）
iPhone・iPad のブラウザのふり（?apple=2・指で「答える」をタップ）は 2段：指がふれたときに欄から出て、はなしたときに同じ欄へ入りなおす（欄は入れかえない）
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

async def run(p, kind):   # kind＝'ipad'・'iphone'・''（ふつう）
    srv = serve(); port = srv.server_address[1]; bad = []
    b = await launch(p, False)
    apple = kind == 'ipad'; phone = kind == 'iphone'
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, has_touch=phone)
    pg = await cx.new_page()
    await pg.goto(f'http://127.0.0.1:{port}/index.html' + ('?apple=1' if apple else '?apple=2' if phone else ''))
    await pg.evaluate("""() => { window.__ev = []; for (const n of ['focusin', 'focusout', 'submit']) document.addEventListener(n, () => window.__ev.push(n), true); }""")
    await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    await pg.click('#b-solo')
    await pg.wait_for_function(OPEN, timeout=20000)
    await pg.wait_for_function('() => __hina.kaki().view.available', timeout=10000)   # 見本の絵が出てから答えられる
    for i, w in enumerate(['ばいおりん', 'ひみつのことば']):
        if i == 0: await pg.click('[data-ans]')   # 欄に入るのは はじめの1回だけ（あとは出したまま続ける）
        await pg.evaluate('window.__ev.length = 0'); await pg.evaluate(SEND, w)
        if phone: await pg.tap('[data-send]')
        else: await pg.click('[data-send]')
        await pg.wait_for_timeout(80)
        st = await pg.evaluate("""() => { const a = document.querySelector('[data-ans]'), all = [...document.querySelectorAll('.ansbox')];
          return [document.activeElement === a, a.value, all.filter((x) => !x.hidden).length, all.length, document.querySelectorAll('[data-ans]').length, all.indexOf(a)]; }""")
        if st[:5] != [True, '', 1, 2, 1]: bad.append(f'{i + 1}回目：欄にいる・空・見えている欄の数・欄の数・data-ans の数 = {st[:5]}')
        if apple and st[5] != (i + 1) % 2: bad.append(f'{i + 1}回目：アプリの中のふりなのに、もう1つの欄へ移っていない（いまの欄 {st[5]}）')
        if not apple and st[5] != 0: bad.append(f'{i + 1}回目：欄を入れかえない端末なのに、欄が入れかわった')
        if phone:   # 2段：欄から出る（指がふれたとき）→ 送る → 入りなおす（はなしたとき）の順
            ev = await pg.evaluate('window.__ev')
            if ev != ['focusout', 'submit', 'focusin']: bad.append(f'{i + 1}回目：2段の順がちがう（{ev}）')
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
        bad = [f'アプリの中のふり：{x}' for x in await run(p, 'ipad')] + [f'ブラウザのふり：{x}' for x in await run(p, 'iphone')] + [f'ふつう：{x}' for x in await run(p, '')]
    print('\n'.join(bad) if bad else 'OK 続けて答える（アプリの中のふり・iPhone と iPad のブラウザのふり・ふつう）')
    sys.exit(1 if bad else 0)

asyncio.run(main())
