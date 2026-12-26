#!/usr/bin/env python3
"""同意の窓の確かめ（src/game/agree.js）：はじめてオンライン対戦を使う前に出る・「同意して始める」までサーバーに何も送らない
使い方:  python3 tools/agreecheck.py [--webkit]   手元の部屋のサーバー（127.0.0.1:8799）がいる
自動で動かすブラウザは ふだん同意ずみとして進む → ここでは ?agree=ask で窓を出す
"""
import asyncio, json, sys
from playwright.async_api import async_playwright
from shot import serve, launch, page_errors

API = 'http://127.0.0.1:8799'
SHOWN = "() => !document.getElementById('agree').hidden"
GONE = "() => document.getElementById('agree').hidden"

async def fresh(b, port, extra=''):
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844})
    pg = await cx.new_page(); sent = []
    pg.on('request', lambda r: sent.append(r.url) if '/v1/' in r.url else None)
    pg.on('websocket', lambda w: sent.append(w.url))
    await pg.goto(f'http://127.0.0.1:{port}/index.html?agree=ask&api={API}{extra}')
    await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(400)
    return cx, pg, sent

async def main(webkit):
    srv = serve(); port = srv.server_address[1]; bad = []
    def ok(cond, msg):
        if not cond: bad.append(msg)
    async with async_playwright() as p:
        b = await launch(p, webkit)
        # 1 部屋をつくる：窓が出る → やめる＝何も送らない → もう一度 → 同意して始める＝部屋ができる・同意が残る
        cx, pg, sent = await fresh(b, port)
        await pg.click('#b-make'); await pg.wait_for_function(SHOWN, timeout=3000)
        href = await pg.eval_on_selector_all('#agree .links a', 'xs => xs.map(a => a.href)')
        ok(len(href) == 2 and href[0].endswith('/terms.html#ja') and href[1].endswith('/privacy.html#ja'), f'リンクがちがう {href}')
        ok(await pg.eval_on_selector_all('#agree .links a', "xs => xs.every(a => a.target === '_blank')"), 'リンクが別の画面で開かない')
        await pg.wait_for_timeout(800); ok(not sent, f'同意の前にサーバーへ送った {sent[:2]}')
        await pg.click('#agree [data-cancel]'); await pg.wait_for_function(GONE, timeout=3000); await pg.wait_for_timeout(600)
        ok(not sent, f'「やめる」のあとにサーバーへ送った {sent[:2]}')
        ok(await pg.evaluate('() => __hina.scene()') == 'title', '「やめる」でホームにいない')
        ok(not json.loads(await pg.evaluate("() => localStorage.getItem('kakiate.opt') || '{}'")).get('agree'), '「やめる」なのに同意が残った')
        await pg.wait_for_timeout(500); await pg.click('#b-make'); await pg.wait_for_function(SHOWN, timeout=3000)
        await pg.click('#agree [data-ok]')
        await pg.wait_for_function("() => __hina.scene() === 'wait'", timeout=15000)
        ok(any('/v1/rooms' in u for u in sent), '同意のあとに部屋を作っていない')
        ok(json.loads(await pg.evaluate("() => localStorage.getItem('kakiate.opt')")).get('agree') == 1, '同意が設定に残っていない')
        code = await pg.evaluate('() => __hina.kaki().code')
        # 2 同意ずみ：開きなおしても窓は出ない（「対戦にもどる」）
        await pg.reload(); await pg.wait_for_function('() => window.__hina && __hina.ready'); await pg.wait_for_timeout(400)
        await pg.click('#b-resume'); await pg.wait_for_function("() => __hina.scene() === 'wait'", timeout=15000)
        ok(await pg.evaluate(GONE), '同意ずみなのに窓が出た')
        errs = await page_errors(pg, 'つくる')
        # 3 招待の住所（?room=）：はじめての人には、入る前に窓。やめる＝何も送らない・コードは欄に残る → 参加する → 同意 → 入れる
        cx2, pg2, sent2 = await fresh(b, port, f'&room={code}&p=2')
        await pg2.wait_for_function(SHOWN, timeout=3000); await pg2.wait_for_timeout(800)
        ok(not sent2, f'招待：同意の前にサーバーへ送った {sent2[:2]}')
        await pg2.click('#agree [data-cancel]'); await pg2.wait_for_function(GONE, timeout=3000); await pg2.wait_for_timeout(600)
        ok(not sent2 and await pg2.input_value('#in-code') == code, '招待：「やめる」のあと コードが欄にない か 送っている')
        await pg2.click('#b-join'); await pg2.wait_for_function(SHOWN, timeout=3000); await pg2.click('#agree [data-ok]')
        await pg2.wait_for_function("() => __hina.scene() === 'wait' && __hina.kaki().room && __hina.kaki().room.n === 2", timeout=15000)
        errs += await page_errors(pg2, '招待')
        await cx.close(); await cx2.close()
        # 4 ひとり練習：窓は出ない・サーバーにも送らない
        cx, pg, sent = await fresh(b, port)
        await pg.click('#b-solo'); await pg.wait_for_function("() => __hina.scene() === 'play'", timeout=8000)
        ok(await pg.evaluate(GONE) and not sent, 'ひとり練習で窓が出た か サーバーへ送った')
        await cx.close()
        # 5 設定の「利用規約・プライバシー」：読むだけの形（とじるだけ）・同意は変わらない
        cx, pg, sent = await fresh(b, port)
        await pg.click('#b-settings'); await pg.wait_for_function("() => __hina.scene() === 'settings'"); await pg.wait_for_timeout(400)
        await pg.click('[data-legal]'); await pg.wait_for_function(SHOWN, timeout=3000)
        ok(await pg.evaluate("() => document.querySelector('#agree [data-ok]').hidden && document.querySelector('#agree [data-note]').hidden"), '設定から開いたのに「同意して始める」が出ている')
        await pg.click('#agree [data-cancel]'); await pg.wait_for_function(GONE, timeout=3000)
        ok(not json.loads(await pg.evaluate("() => localStorage.getItem('kakiate.opt') || '{}'")).get('agree') and not sent, '設定から見ただけで同意になった')
        errs += await page_errors(pg, '設定')
        await cx.close(); await b.close()
    srv.shutdown()
    for e in bad + errs: print('NG', e)
    print('同意の窓：' + ('OK' if not bad and not errs else f'NG {len(bad) + len(errs)}こ'))
    sys.exit(1 if bad or errs else 0)

asyncio.run(main('--webkit' in sys.argv))
