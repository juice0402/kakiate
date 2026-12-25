#!/usr/bin/env python3
"""総点検（codex-irai #46）で直した所を、本当のブラウザと手元の部屋のサーバーで確かめる
先に:  cd server && npm i && npm run public && npx wrangler dev --port 8799   （ゲームを直したら npm run public をもう一度）
使い方:  python3 tools/fixcheck.py [--base http://127.0.0.1:8799] [名前 …]   （名前をならべたら、その確かめだけ）
確かめ（名前）:
  slowmake  部屋を作る返事が遅い間に練習を始めても、待合に飛ばされない
  badseat   こわれた席の合鍵でも、部屋を作って入れる
  pongonly  部屋のようすが届かないとき「部屋に入っています…」のまま止まらない
  resume    ほかの部屋に入れなくても「対戦にもどる」は残る・入り直すと期限がのびる・設定へ行くと入るのをやめる
  eraser    白い紙に消しゴムだけでは、相手はまだ答えられない
  twoans    返事を待つ間に次の答えを送らない（○✕ が別の札につかない）
  lastfuda  さいごに当てられた人の紙にも、相手の正解の札が出てから結果へ進む
  vote      星 → 見送りと続けて押しても、印はサーバーが受けとったほうにつく
  bgm       曲の読みこみ中にホームへもどっても、鳴っているループは1本
  hide      描いているとちゅうで隠れてもどっても、押しなおさないのに線がのびない
  icedemo   ?scene=hockey に盤面が出て「ホーム」でもどれる
たしかめの回（codex-irai #48）の分:
  lateans   おそい返事（3秒あと）の ○ が、あとから出した別の札につかない
  latevote  星の返事がおそくて、あとから「見送る」を押しても、印は星（サーバーが受けとったほう）
  reconnect つなぎ直しで返事（pong）だけ届くとき：あきらめてホームへ（約100秒）。「対戦にもどる」は残り、もどれる
"""
import asyncio, json, sys
from playwright.async_api import async_playwright
from shot import launch, page_errors
from solocheck import stroke, wait_for
from paircheck import boot, ready_pair, K

SCENE = '() => __hina.scene()'
OPEN = "() => document.querySelector('[data-curtain]').classList.contains('open')"
MSG = "() => document.getElementById('t-msg').textContent"


async def lead_over(pg):
    """「よーい」が終わって、描けるようになるまで待つ"""
    await wait_for(pg, """() => { const k = __hina.kaki(); return k.phase === 'play' && k.lead <= 0 && document.querySelector('[data-ready]').hidden; }""", 8000)
    await pg.wait_for_timeout(120)


async def reopen(pg):
    await pg.reload(); await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)


def late(ws, m):
    try: ws.send(m)
    except Exception: pass


async def boot_proxy(b, base):
    """つなぎを間に入って見るページ。ctl['hold']＝試合のようす（s）をおくらせる秒・ctl['dead']＝次のつなぎから 返事（pong）だけ返す・ctl['ends']＝いまのつなぎの両はし"""
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
    pg = await cx.new_page()
    ctl = {'hold': 0, 'dead': False, 'ends': None}
    loop = asyncio.get_event_loop()
    def route(ws):
        if ctl['dead']:
            ws.on_message(lambda m: ws.send('{"t":"pong"}') if '"ping"' in m else None)
            return
        server = ws.connect_to_server()
        ctl['ends'] = (ws, server)
        ws.on_message(lambda m: server.send(m))
        server.on_message(lambda m: loop.call_later(ctl['hold'], late, ws, m) if ctl['hold'] and m.startswith('{"t":"s"') else ws.send(m))
    await pg.route_web_socket('**/v1/rooms/*/ws', route)
    await pg.goto(base + '/index.html?api=' + base)
    await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    return pg, ctl


async def pair(b, base, A=None):
    """2つの画面で部屋に入り、お絵描きバトルの1セット目まで"""
    A = A or await boot(b, base, 390, 844); B = await boot(b, base, 390, 844, '&p=2')
    await A.click('#b-make'); await wait_for(A, "() => __hina.scene() === 'wait' && __hina.kaki().room")
    code = (await A.evaluate(K))['code']
    await B.fill('#in-code', code); await B.click('#b-join')
    await wait_for(B, "() => __hina.scene() === 'wait'")
    await ready_pair(A, B)
    for pg in (A, B): await wait_for(pg, "() => __hina.kaki().phase === 'play' && __hina.scene() === 'play'", 8000)
    for pg in (A, B): await lead_over(pg)
    return A, B


async def draw(pg, pts=((0.2, 0.3), (0.7, 0.6), (0.3, 0.8))):
    await stroke(pg, await pg.locator('[data-mine]').bounding_box(), pts)


async def both_reveal(A, B):
    """2人とも「答えを見る」→ 途中結果か最終審査へ"""
    for pg in (A, B):
        await wait_for(pg, "() => !document.querySelector('[data-reveal]').disabled", 8000)
        await pg.wait_for_timeout(500)   # 場面が変わった直後のボタンは受けない（連打の守り）
        await pg.click('[data-reveal]')
        await pg.locator('#dialog [data-ok]').click()
        await pg.wait_for_timeout(450)


async def c_slowmake(b, base, bad):
    pg = await boot(b, base, 390, 844)
    async def slow(route):
        await asyncio.sleep(3); await route.continue_()
    await pg.route('**/v1/rooms', slow)
    await pg.click('#b-make'); await pg.wait_for_timeout(300)
    await pg.click('#b-solo'); await pg.wait_for_timeout(4500)
    k = await pg.evaluate(K)
    if await pg.evaluate(SCENE) != 'play' or k['kind'] != 'solo': bad.append(f"slowmake：練習が止まった（{await pg.evaluate(SCENE)}・{k['kind']}）")
    bad.extend(await page_errors(pg, 'slowmake'))


async def c_badseat(b, base, bad):
    pg = await boot(b, base, 390, 844)
    await pg.evaluate("() => localStorage.setItem('kakiate.opt', JSON.stringify({ mute: false, bgm: 60, se: 80, seat: 'abc', lang: '' }))")
    await reopen(pg)
    await pg.click('#b-make')
    try: await wait_for(pg, "() => __hina.scene() === 'wait' && __hina.kaki().room", 9000)
    except Exception: bad.append(f'badseat：こわれた合鍵のままで入れない（{await pg.evaluate(MSG)}）')
    seat = json.loads(await pg.evaluate("() => localStorage.getItem('kakiate.opt')"))['seat']
    if len(seat) < 16: bad.append('badseat：合鍵が作りなおされていない')


async def c_pongonly(b, base, bad):
    pg = await boot(b, base, 390, 844)
    def fake(ws):
        ws.on_message(lambda m: ws.send('{"t":"pong"}') if '"ping"' in m else None)
    await pg.route_web_socket('**/v1/rooms/*/ws', fake)   # にせのつなぎは、次にページを開いたときから効く
    await reopen(pg)
    await pg.fill('#in-code', 'ABCDE'); await pg.click('#b-join')
    await pg.wait_for_timeout(2000)
    if '入っています' not in await pg.evaluate(MSG): bad.append('pongonly：入るとちゅうのひとことが出ていない')
    try: await wait_for(pg, f"() => !document.getElementById('t-msg').textContent.includes('入っています')", 15000)
    except Exception: bad.append('pongonly：15秒たっても「部屋に入っています…」のまま')
    if await pg.evaluate(SCENE) != 'title' or not await pg.evaluate(MSG): bad.append(f'pongonly：ホームに わけが出ていない（{await pg.evaluate(MSG)}）')
    await pg.click('#b-solo'); await pg.wait_for_timeout(500)
    if await pg.evaluate(SCENE) != 'play': bad.append('pongonly：あきらめたあと練習に入れない')


async def c_resume(b, base, bad):
    pg = await boot(b, base, 390, 844)
    await pg.click('#b-make'); await wait_for(pg, "() => __hina.scene() === 'wait' && __hina.kaki().room")
    code = (await pg.evaluate(K))['code']
    await reopen(pg)
    if await pg.locator('#b-resume').is_hidden(): bad.append('resume：開きなおしたあと「対戦にもどる」が出ない')
    other = 'ZZZZZ' if code != 'ZZZZZ' else 'YYYYY'
    await pg.fill('#in-code', other); await pg.click('#b-join')
    await wait_for(pg, "() => document.getElementById('t-msg').textContent.includes('見つからなかった')", 9000)
    if await pg.locator('#b-resume').is_hidden(): bad.append('resume：ほかの部屋に入れなかっただけで「対戦にもどる」が消えた')
    # 期限の3秒前に入り直す → 期限がのびる（開きなおしても、まだ出ている）
    await pg.evaluate("""() => { const k = Object.keys(localStorage).find((x) => /^kakiate\\.v\\d+$/.test(x)); const j = JSON.parse(localStorage.getItem(k));
        j.data.roomAt = Date.now() - (15 * 60e3 - 3000); localStorage.setItem(k, JSON.stringify(j)); }""")
    await reopen(pg)
    await pg.click('#b-resume')
    try: await wait_for(pg, "() => __hina.scene() === 'wait' && __hina.kaki().room", 9000)
    except Exception: bad.append(f'resume：「対戦にもどる」で入れない（{await pg.evaluate(MSG)}）')
    await pg.wait_for_timeout(3500)
    await reopen(pg)
    if await pg.locator('#b-resume').is_hidden(): bad.append('resume：入り直したのに、期限がのびていない')
    # 入るとちゅうで設定へ：待合に飛ばない（サーバーからの便りを 2.5秒おくらせる）
    loop = asyncio.get_event_loop()
    def late(ws, m):
        try: ws.send(m)
        except Exception: pass
    def slow(ws):
        server = ws.connect_to_server()
        ws.on_message(lambda m: server.send(m))
        server.on_message(lambda m: loop.call_later(2.5, late, ws, m))
    await pg.route_web_socket('**/v1/rooms/*/ws', slow)
    await reopen(pg)
    await pg.click('#b-resume'); await pg.wait_for_timeout(300)
    await pg.click('#b-settings'); await pg.wait_for_timeout(4000)
    if await pg.evaluate(SCENE) != 'settings': bad.append(f'resume：設定を見ている間に ほかの場面へ飛んだ（{await pg.evaluate(SCENE)}）')
    bad.extend(await page_errors(pg, 'resume'))


async def c_eraser(b, base, bad):
    A, B = await pair(b, base)
    await A.locator('[data-tools] .pen.eraser').click()
    await draw(A); await draw(A, ((0.1, 0.2), (0.9, 0.2), (0.9, 0.9)))
    await wait_for(B, OPEN, 14000); await B.wait_for_timeout(2600)
    if (await B.evaluate(K))['view']['available']: bad.append('eraser：消しゴムだけで、相手が答えられるようになった')
    await A.locator('[data-tools] .pen').first.click(); await draw(A)
    try: await wait_for(B, '() => __hina.kaki().view.available', 5000)
    except Exception: bad.append('eraser：ペンで描いても、相手が答えられない')


async def c_twoans(b, base, bad):
    A, B = await pair(b, base)
    await draw(B); await wait_for(A, OPEN, 14000); await wait_for(A, '() => __hina.kaki().view.available', 5000)
    await A.wait_for_timeout(300)
    # 1つ目を送った直後（返事の前）に2つ目を送る
    await A.evaluate("""() => { const f = document.querySelector('[data-answer]'), i = document.querySelector('[data-ans]');
        i.value = 'ばいおりん'; f.requestSubmit(); i.value = 'たいこ'; f.requestSubmit(); }""")
    await wait_for(A, '() => __hina.kaki().view.miss === 1', 3000)
    await A.wait_for_timeout(700)
    v = (await A.evaluate(K))['view']
    left = await A.evaluate("() => document.querySelector('[data-ans]').value")
    if v['miss'] != 1 or left != 'たいこ': bad.append(f"twoans：返事を待つ間の答えが送られた（miss {v['miss']}・欄「{left}」）")
    fu = await A.evaluate("() => { const f = document.querySelector('[data-fuda]'); return [f.textContent.trim(), f.classList.contains('ng')]; }")
    if fu != ['ばいおりん', True]: bad.append(f'twoans：✕ が別の札についた（{fu}）')
    # 返事が来たあとは、次を送れる
    await A.wait_for_timeout(900)
    await A.press('[data-ans]', 'Enter')
    try: await wait_for(A, '() => __hina.kaki().view.miss === 2', 3000)
    except Exception: bad.append('twoans：返事のあとの答えが送れない')


async def c_lastfuda(b, base, bad):
    A, B = await pair(b, base)
    await draw(A); await draw(B)
    for pg in (A, B): await wait_for(pg, OPEN, 14000); await wait_for(pg, '() => __hina.kaki().view.available', 5000)
    ka, kb = await A.evaluate(K), await B.evaluate(K)
    await A.fill('[data-ans]', kb['myText']); await A.press('[data-ans]', 'Enter')
    await wait_for(A, '() => __hina.kaki().view.hit', 3000)
    await A.wait_for_timeout(2000)
    # B が当てる（さいご）→ A の紙に、B の正解の札（○）が出てから結果へ
    await A.evaluate("""() => { window.__seen = { ok: false, scene: '' }; const f = document.querySelector('[data-fuda-mine]');
        const t = setInterval(() => { if (!f.hidden && f.classList.contains('ok') && __hina.scene() === 'play') __seen.ok = true; if (__hina.scene() === 'result') { __seen.scene = 'result'; clearInterval(t); } }, 30); }""")
    await B.fill('[data-ans]', ka['myText']); await B.press('[data-ans]', 'Enter')
    t0 = asyncio.get_event_loop().time()
    await wait_for(A, "() => __seen.scene === 'result'", 6000)
    took = asyncio.get_event_loop().time() - t0
    seen = await A.evaluate('() => __seen')
    if not seen['ok']: bad.append(f'lastfuda：さいごに当てられた人の紙に ○ の札が出ないまま結果へ（{took:.2f}秒）')
    st = await B.evaluate("() => document.querySelector('[data-status]').textContent")
    if 'あなたの番' in st: bad.append(f'lastfuda：当てたあとも前の案内が残る（{st}）')


async def to_judge(A, B):
    for r in range(5):
        for pg in (A, B): await wait_for(pg, f"() => {{ const k = __hina.kaki(); return k.phase === 'play' && k.round === {r + 1} && __hina.scene() === 'play'; }}", 10000)
        await both_reveal(A, B)
        if r < 4:
            for pg in (A, B): await wait_for(pg, "() => __hina.kaki().phase === 'result' && __hina.scene() === 'result'", 6000)
            await A.wait_for_timeout(450)
            await A.click('[data-advance]'); await B.wait_for_timeout(450); await B.click('[data-advance]')
    for pg in (A, B): await wait_for(pg, "() => __hina.kaki().phase === 'judge' && __hina.scene() === 'result'", 6000)
    await A.wait_for_timeout(500)


async def c_vote(b, base, bad):
    A, B = await pair(b, base)
    await to_judge(A, B)
    # 星 → 見送りを続けて（guard をとおらない速さで）：印は星に
    await A.evaluate("() => { document.querySelector('[data-star]').click(); document.querySelector('[data-skip]').click(); }")
    await A.wait_for_timeout(250)
    await A.evaluate("() => document.querySelector('[data-skip]').click()")
    await wait_for(A, '() => __hina.kaki().view.ready', 3000); await A.wait_for_timeout(300)
    picked = await A.evaluate("() => ['star', 'skip'].filter((k) => document.querySelector(`[data-${k}]`).classList.contains('picked'))")
    await B.click('[data-skip]')
    await wait_for(B, "() => __hina.kaki().phase === 'done'", 4000)
    got = (await B.evaluate(K))['view']['gotStar']
    if picked != ['star'] or not got: bad.append(f'vote：自分の印 {picked}・相手に届いた星 {got}（そろって星のはず）')
    for pg in (A, B): bad.extend(await page_errors(pg, 'vote'))


async def c_bgm(b, base, bad):
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
    pg = await cx.new_page()
    await pg.add_init_script("""(() => { window.__loops = { start: 0, stop: 0 };
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const dec = AC.prototype.decodeAudioData;
      AC.prototype.decodeAudioData = function (buf, ok, ng) { const p = dec.call(this, buf).then((x) => new Promise((r) => setTimeout(() => r(x), 2100))); if (ok) p.then(ok, ng); return p; };
      const S = AudioBufferSourceNode.prototype, st = S.start, sp = S.stop;
      S.start = function (...a) { if (this.loop) __loops.start++; return st.apply(this, a); };
      S.stop = function (...a) { if (this.loop) __loops.stop++; return sp.apply(this, a); };
    })()""")
    await pg.goto(base + '/index.html?api=' + base)
    await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(350)
    await pg.click('#b-solo'); await pg.wait_for_timeout(400)
    await pg.click('[data-quit]'); await pg.locator('#dialog [data-ok]').click()
    await pg.wait_for_timeout(3500)
    n = await pg.evaluate('() => __loops')
    if n['start'] - n['stop'] != 1: bad.append(f"bgm：鳴っているループが {n['start'] - n['stop']} 本（1本のはず・始めた {n['start']}・止めた {n['stop']}）")
    await pg.click('#b-solo'); await pg.wait_for_timeout(3500)
    n = await pg.evaluate('() => __loops')
    if n['start'] - n['stop'] != 1: bad.append(f"bgm：練習に入りなおしたあと {n['start'] - n['stop']} 本")
    await cx.close()


async def c_hide(b, base, bad):
    pg = await boot(b, base, 390, 844)
    await pg.click('#b-solo'); await wait_for(pg, "() => __hina.scene() === 'play'")
    await lead_over(pg)
    dark = """(at) => { const cv = document.querySelector('[data-mine]'), r = cv.getBoundingClientRect(), k = cv.width / r.width;
        const d = cv.getContext('2d').getImageData(Math.round(at[0] * r.width * k) - 3, Math.round(at[1] * r.height * k) - 3, 7, 7).data;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i] < 200) return true; return false; }"""
    ev = """([type, fx, fy]) => { const cv = document.querySelector('[data-mine]'), r = cv.getBoundingClientRect();
        cv.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, bubbles: true, cancelable: true, button: 0, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy })); }"""
    await pg.evaluate(ev, ['pointerdown', 0.1, 0.3]); await pg.evaluate(ev, ['pointermove', 0.5, 0.3])
    await pg.evaluate("() => { dispatchEvent(new Event('pagehide')); dispatchEvent(new Event('blur')); }")
    await pg.evaluate(ev, ['pointermove', 0.9, 0.9]); await pg.wait_for_timeout(150)
    if not await pg.evaluate(dark, [0.3, 0.3]): bad.append('hide：隠れる前に描いた線が消えた')
    if await pg.evaluate(dark, [0.7, 0.6]): bad.append('hide：隠れてもどったあと、押しなおさないのに線がのびた')


async def c_icedemo(b, base, bad):
    cx = await b.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
    pg = await cx.new_page()
    await pg.goto(base + '/index.html?scene=hockey')
    await wait_for(pg, '() => window.__hina && __hina.ready'); await pg.wait_for_timeout(500)
    puck = await pg.evaluate("""() => { const cv = document.querySelector('[data-rink]'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 190 && d[i + 1] < 220 && d[i + 2] < 90) n++; return n; }""")
    if puck < 50: bad.append(f'icedemo：盤面にパックが見えない（黄色の点 {puck}）')
    await pg.click('[data-ice-home]'); await pg.locator('#dialog [data-ok]').click(); await pg.wait_for_timeout(500)
    if await pg.evaluate(SCENE) != 'title': bad.append(f'icedemo：「ホーム」でもどれない（{await pg.evaluate(SCENE)}）')
    bad.extend(await page_errors(pg, 'icedemo'))
    await cx.close()


async def c_lateans(b, base, bad):
    A, ctl = await boot_proxy(b, base)
    A, B = await pair(b, base, A)
    await draw(B); await wait_for(A, OPEN, 14000); await wait_for(A, '() => __hina.kaki().view.available', 5000)
    kb = await B.evaluate(K)
    ctl['hold'] = 3.2
    await A.fill('[data-ans]', kb['myText']); await A.press('[data-ans]', 'Enter')
    await A.wait_for_timeout(2800)
    await A.fill('[data-ans]', 'ひみつのことば'); await A.press('[data-ans]', 'Enter')
    await A.wait_for_timeout(150)
    now = await A.evaluate("() => document.querySelector('[data-fuda]').textContent.trim()")
    if now != 'ひみつのことば': bad.append(f'lateans：2つ目の札が出ていない（{now}）')
    await wait_for(A, '() => __hina.kaki().view.hit', 4000); await A.wait_for_timeout(600)
    fu = await A.evaluate("() => { const f = document.querySelector('[data-fuda]'); return [f.textContent.trim(), f.classList.contains('ok'), f.hidden]; }")
    if fu != [kb['myText'], True, False]: bad.append(f"lateans：○ のついた札がちがう（{fu}・正解は {kb['myText']}）")
    ctl['hold'] = 0


async def c_latevote(b, base, bad):
    A, ctl = await boot_proxy(b, base)
    A, B = await pair(b, base, A)
    await to_judge(A, B)
    ctl['hold'] = 3.6
    await A.click('[data-star]'); await A.wait_for_timeout(3200)
    try: await A.click('[data-skip]', timeout=300)   # 3秒たって、もう一度えらべるようになった所で「見送る」
    except Exception: pass
    await wait_for(A, '() => __hina.kaki().view.ready', 6000); await A.wait_for_timeout(400)
    ctl['hold'] = 0
    picked = await A.evaluate("() => ['star', 'skip'].filter((k) => document.querySelector(`[data-${k}]`).classList.contains('picked'))")
    await B.click('[data-skip]')
    await wait_for(B, "() => __hina.kaki().phase === 'done'", 6000)
    got = (await B.evaluate(K))['view']['gotStar']
    if picked != ['star'] or not got: bad.append(f'latevote：自分の印 {picked}・相手に届いた星 {got}（そろって星のはず）')


async def c_reconnect(b, base, bad):
    pg, ctl = await boot_proxy(b, base)
    await pg.click('#b-make'); await wait_for(pg, "() => __hina.scene() === 'wait' && __hina.kaki().room")
    code = (await pg.evaluate(K))['code']
    ctl['dead'] = True
    ws, server = ctl['ends']
    for end in (server, ws):
        r = end.close()
        if asyncio.iscoroutine(r): await r
    try: await wait_for(pg, "() => __hina.kaki().net === 'retry'", 20000)
    except Exception: bad.append('reconnect：切れたのに「つなぎ直しています」にならない')
    try: await wait_for(pg, "() => __hina.scene() === 'title'", 110000)
    except Exception: bad.append('reconnect：110秒たっても つなぎ直しをあきらめない')
    await pg.wait_for_timeout(400)
    if not await pg.evaluate(MSG): bad.append('reconnect：ホームに わけが出ていない')
    if await pg.locator('#b-resume').is_hidden(): bad.append('reconnect：あきらめたあと「対戦にもどる」が消えた')
    else:
        ctl['dead'] = False
        await pg.click('#b-resume')
        try: await wait_for(pg, f"() => __hina.scene() === 'wait' && __hina.kaki().room && __hina.kaki().code === '{code}'", 9000)
        except Exception: bad.append(f'reconnect：「対戦にもどる」で入れない（{await pg.evaluate(MSG)}）')


CHECKS = {k[2:]: v for k, v in list(globals().items()) if k.startswith('c_')}


async def main(base, names):
    bad = []
    async with async_playwright() as p:
        b = await launch(p, False)
        for name in names or CHECKS:
            n = len(bad)
            try: await CHECKS[name](b, base, bad)
            except Exception as e: bad.append(f'{name}：止まった（{type(e).__name__}: {str(e)[:160]}）')
            print(f"{'OK' if len(bad) == n else 'NG'}  {name}", flush=True)
            for cx in b.contexts: await cx.close()
        await b.close()
    print('総点検の直しの確かめ：' + ('OK' if not bad else 'NG'))
    for x in bad: print(x)
    return 1 if bad else 0


if __name__ == '__main__':
    a = sys.argv[1:]
    base = a[a.index('--base') + 1] if '--base' in a else 'http://127.0.0.1:8799'
    names = [x for x in a if x in CHECKS]
    sys.exit(asyncio.run(main(base, names)))
