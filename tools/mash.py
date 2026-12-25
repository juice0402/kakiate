#!/usr/bin/env python3
"""連打の確かめ：画面をでたらめにさわり、止まらず最初の場面にもどれるか確かめる。

使い方:  python3 tools/mash.py [秒] [--sizes air,phone] [--scene 場面] [--rounds 2] [--webkit] [--out フォルダ]
         秒を書かないと40。場面を書かないと __hina.cfg.start
出力:    大きさと round ごとに、回数・動いているか・セーブの数・もどれたか。最後にエラー
         <out>/mash-<幅>x<高さ>.png。止まる・もどれない・数がだめ・エラーなら1
いる物:  shot.py と同じ（Python の playwright。--webkit は WebKit）
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
from shot import SIZES, launch, open_page, page_errors, serve

ROOT = pathlib.Path(__file__).resolve().parent.parent

MASH = r"""async ([ms, seed]) => {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const wait = n => new Promise(r => setTimeout(r, n)), n = { btn: 0, tap: 0, two: 0, swipe: 0, cancel: 0 };
  const at = (x, y) => document.elementFromPoint(x, y); let id = 10, i = 0, end = performance.now() + ms;
  const pe = (el, type, pid, x, y, primary = true) => el && el.dispatchEvent(new PointerEvent(type,
    { pointerId: pid, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: primary }));
  while (performance.now() < end) {
    const x = 4 + rnd() * (innerWidth - 8), y = 4 + rnd() * (innerHeight - 8), r = rnd(), el = at(x, y);
    if (r < .25) {
      const bs = [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled && !b.closest('#dev,#devbtn,#bootfail'));
      if (bs.length) { const b = bs[Math.floor(rnd() * bs.length)]; for (let k = 1 + Math.floor(rnd() * 3); k; k--) { b.click(); n.btn++; } }
    } else if (r < .60) {
      for (let k = rnd() < .35 ? 2 : 1; k; k--) { const p = ++id; pe(el, 'pointerdown', p, x, y); pe(el, 'pointerup', p, x, y); n.tap++; }
    } else if (r < .75) {
      const a = ++id, b = ++id, x2 = Math.max(4, Math.min(innerWidth - 4, x + rnd() * 100 - 50)), e2 = at(x2, y);
      pe(el, 'pointerdown', a, x, y); pe(e2, 'pointerdown', b, x2, y, false); pe(el, 'pointerup', a, x, y); pe(e2, 'pointerup', b, x2, y, false); n.two++;
    } else if (r < .92) {
      const p = ++id, dx = rnd() * 80 - 40, dy = rnd() * 80 - 40; pe(el, 'pointerdown', p, x, y);
      for (let k = 1; k <= 6; k++) pe(at(x + dx * k / 6, y + dy * k / 6) || el, 'pointermove', p, x + dx * k / 6, y + dy * k / 6);
      pe(at(x + dx, y + dy) || el, 'pointerup', p, x + dx, y + dy); n.swipe++;
    } else { const p = ++id; pe(el, 'pointerdown', p, x, y); pe(el, 'pointercancel', p, x, y); n.cancel++; }
    if (++i % 4 === 0) await wait(16);
  }
  return n;
}"""

FINITE = r"""() => {
  const bad = []; const walk = (v, p) => {
    if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) bad.push(p || '$');
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, p ? p + '.' + k : k);
  }; walk(__hina.snap(), ''); return bad;
}"""

async def normal_page(browser, port, scene, width, height, errs, tag):
    pg = await browser.new_page(locale='ja-JP', viewport={'width': width, 'height': height}, has_touch=True,
                                is_mobile=width < 900 and browser.browser_type.name != 'firefox')
    pg.on('pageerror', lambda e: errs.append(f'{tag}: {e}'))
    pg.on('console', lambda m: errs.append(f'{tag}: {m.text}') if m.type == 'error' else None)
    await pg.goto(f'http://127.0.0.1:{port}/index.html')
    await pg.wait_for_function('window.__hina && __hina.ready', timeout=10000)
    if scene: await pg.evaluate('(s) => __hina.go(s)', scene)
    await pg.wait_for_timeout(300)
    return pg

async def is_alive(pg):
    try:
        return await pg.evaluate("() => new Promise(r => { const t=setTimeout(() => r(false), 1000); requestAnimationFrame(() => { clearTimeout(t); r(true); }); })")
    except Exception:
        return False

async def returned(pg):
    return await pg.evaluate(r"""async () => {
      const d = document.querySelector('#dialog:not([hidden])'); if (d) { const b = d.querySelector('[data-cancel],[data-ok]'); if (b) b.click(); }
      __hina.go(__hina.cfg.start); await new Promise(r => setTimeout(r, 400));
      const bs = [...document.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled && !b.closest('#dev,#devbtn,#bootfail'));
      if (!bs.length) return false; const b = bs[0], q = b.getBoundingClientRect();
      const e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return e === b || b.contains(e);
    }""")

async def main(secs, sizes, scene, rounds, webkit, out):
    srv = serve(); port = srv.server_address[1]; out.mkdir(parents=True, exist_ok=True); errs, failed = [], False
    async with async_playwright() as p:
        browser = await launch(p, webkit)
        # 見本と同じ開き方も使い、道具との約束がそろっていることを先に確かめる。
        probe = await open_page(browser, port, scene, 390, 844, 1, errs); await probe.close()
        for key in sizes:
            width, height = SIZES[key] if key in SIZES else tuple(int(x) for x in key.split('x'))
            for rnd in range(1, rounds + 1):
                tag = f'{width}x{height} round {rnd}'; pg = await normal_page(browser, port, scene, width, height, errs, tag)
                actual = scene or await pg.evaluate('() => __hina.cfg.start')
                if not scene: await pg.evaluate('(s) => __hina.go(s)', actual); await pg.wait_for_timeout(300)
                total = {k: 0 for k in ('btn', 'tap', 'two', 'swipe', 'cancel')}; left = secs; changed = False
                while left > 0:
                    span = min(5, left); got = await pg.evaluate(MASH, [span * 1000, rnd * 1009 + int(left)])
                    for k, value in got.items(): total[k] += value
                    left -= span
                    if not changed and left <= secs / 2:
                        await pg.set_viewport_size({'width': height, 'height': width}); await pg.wait_for_timeout(50)
                        await pg.set_viewport_size({'width': width, 'height': height}); changed = True
                    if left > 0:
                        await pg.evaluate("() => { Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); }")
                        await pg.wait_for_timeout(30)
                        await pg.evaluate("() => { Object.defineProperty(document, 'hidden', {value:false, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); }")
                alive = await is_alive(pg); bad = await pg.evaluate(FINITE); back = await returned(pg)
                errs += await page_errors(pg, tag)
                await pg.screenshot(path=str(out / f'mash-{width}x{height}.png'))
                print(f'{tag} さわった ' + ' '.join(f'{k}{v}' for k, v in total.items()) +
                      f'・{"動いている" if alive else "止まった"}・セーブの数 {"OK" if not bad else "だめ " + "・".join(bad)}・{"もどれた" if back else "もどれない"}')
                failed |= not alive or bool(bad) or not back; await pg.close()
        await browser.close()
    srv.shutdown(); print('\n'.join(errs[:10]) if errs else 'エラーなし')
    return 1 if failed or errs else 0

if __name__ == '__main__':
    args = sys.argv[1:]
    def opt(name, default):
        if name in args: i = args.index(name); value = args[i + 1]; del args[i:i + 2]; return value
        return default
    sizes = opt('--sizes', 'air,phone').split(','); scene = opt('--scene', ''); rounds = int(opt('--rounds', '2'))
    out = pathlib.Path(opt('--out', str(ROOT / 'tools' / 'out'))); webkit = '--webkit' in args
    args = [x for x in args if x != '--webkit']; sys.exit(asyncio.run(main(int(args[0]) if args else 40, sizes, scene, rounds, webkit, out)))
