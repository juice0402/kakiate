#!/usr/bin/env python3
"""対戦の画面の重さをはかる：ひとり練習で「何もしない間」と「描きつづける間」の、毎こまの書きこみと CPU。

perf.py は見本の場面が止まっているときの重さ。こちらは遊んでいる間の重さ（電池と熱）。
使い方:  python3 tools/loadcheck.py [--strict] [--tablet]
         --strict  何もしない間に、毎秒 5回より多く DOM を書きかえていたら 1 で終わる
         --tablet  iPad の大きさ（1024×1366）ではかる
出力:    2行。CPU は 4倍おそくした作業場の数（ソフト描画）なので、前とあとのくらべ用
           何もしない：書きこみ <毎秒>（多い順に3つ）・スタイル計算 <毎秒>・CPU <%>
           描きつづける：レイアウト <毎秒>・スタイル計算 <毎秒>・CPU <%>・長い処理 <こ>
いる物:  shot.py と同じ（Python の playwright）
"""
import asyncio, math, sys
from playwright.async_api import async_playwright
from shot import serve, launch

IDLE_SEC, DRAW_SEC = 4, 6
WATCH = """(ms) => new Promise((done) => {
  const n = {};
  const mo = new MutationObserver((list) => { for (const m of list) {
    const e = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    const who = e ? (e.id || Object.keys(e.dataset || {})[0] || e.nodeName.toLowerCase()) : '?';
    const k = (m.attributeName || 'text') + '@' + who; n[k] = (n[k] || 0) + 1;
  } });
  mo.observe(document.documentElement, { attributes: true, childList: true, characterData: true, subtree: true });
  setTimeout(() => { mo.disconnect(); done(n); }, ms);
})"""
LONG = "() => { window.__long = []; try { new PerformanceObserver((xs) => __long.push(...xs.getEntries().map((x) => x.duration))).observe({ entryTypes: ['longtask'] }); } catch (_) {} }"

async def metrics(cdp):
    return {x['name']: x['value'] for x in (await cdp.send('Performance.getMetrics'))['metrics']}

def per_sec(a, b, key, sec):
    return (b[key] - a[key]) / sec

async def main(strict, tablet):
    w, h, dpr = (1024, 1366, 2) if tablet else (390, 844, 3)
    srv = serve(); port = srv.server_address[1]
    async with async_playwright() as p:
        browser = await launch(p, False)
        cx = await browser.new_context(locale='ja-JP', viewport={'width': w, 'height': h}, device_scale_factor=dpr)
        pg = await cx.new_page(); await pg.add_init_script(LONG)
        cdp = await cx.new_cdp_session(pg)
        await cdp.send('Performance.enable'); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
        await pg.goto(f'http://127.0.0.1:{port}/index.html')
        await pg.wait_for_function('() => window.__hina && __hina.ready', timeout=10000); await pg.wait_for_timeout(400)
        await pg.click('#b-solo')
        await pg.wait_for_function("() => { const k = __hina.kaki(); return k.phase === 'play' && k.lead <= 0; }", timeout=20000)

        # 何もしない間：字が変わる（1秒に1回の時計など）ほかは、書きかえないのがよい
        a = await metrics(cdp); muts = await pg.evaluate(WATCH, IDLE_SEC * 1000); b = await metrics(cdp)
        writes = sum(muts.values()) / IDLE_SEC
        top = '・'.join(f'{k} {v / IDLE_SEC:.0f}' for k, v in sorted(muts.items(), key=lambda x: -x[1])[:3]) or 'なし'
        print(f'何もしない：書きこみ 毎秒 {writes:.0f}（{top}）・スタイル計算 毎秒 {per_sec(a, b, "RecalcStyleCount", IDLE_SEC):.0f}・CPU {per_sec(a, b, "TaskDuration", IDLE_SEC) * 100:.0f}%')

        # 描きつづける間：うずまきを描く（60回動くごとに指をはなす）
        box = await pg.locator('[data-mine]').bounding_box()
        loop = asyncio.get_event_loop(); a = await metrics(cdp); t0 = loop.time(); n = 0
        await pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); await pg.mouse.down()
        while loop.time() - t0 < DRAW_SEC:
            n += 1; r = 0.12 + 0.3 * ((n % 40) / 40)
            await pg.mouse.move(box['x'] + box['width'] * (0.5 + r * math.cos(n * 0.35)), box['y'] + box['height'] * (0.5 + r * math.sin(n * 0.35)))
            if n % 60 == 0: await pg.mouse.up(); await pg.mouse.down()
        await pg.mouse.up(); sec = loop.time() - t0; b = await metrics(cdp)
        long = [x for x in await pg.evaluate('() => window.__long || []') if x >= 50]
        print(f'描きつづける：レイアウト 毎秒 {per_sec(a, b, "LayoutCount", sec):.0f}・スタイル計算 毎秒 {per_sec(a, b, "RecalcStyleCount", sec):.0f}・CPU {per_sec(a, b, "TaskDuration", sec) * 100:.0f}%・長い処理 {len(long)}こ（動き {n}回）')
        await browser.close()
    srv.shutdown()
    if strict and writes > 5:
        print(f'NG：何もしない間に毎秒 {writes:.0f}回 書きかえている（{top}）'); return 1
    return 0

if __name__ == '__main__':
    sys.exit(asyncio.run(main('--strict' in sys.argv, '--tablet' in sys.argv)))
