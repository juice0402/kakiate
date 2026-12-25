#!/usr/bin/env python3
"""場面のスクショを大きさごとに撮って1枚にならべ、見た目の気になる所を数える（道具の見本・ほかの道具もこの形）。

使い方:  python3 tools/shot.py [場面 ...] [--sizes phone|ipad|all|390x844,...] [--lang en] [--webkit] [--steps こま数] [--out フォルダ] [--strict]
         場面を書かないと、ページの __hina.scenes() のぜんぶ。--sizes を書かないと phone
出力:    <out>/shots.png（行＝場面・列＝大きさ）と、1枚1行「場面 大きさ：はみ出し・小さい押せる所・字のあふれ」、エラー
         ページのエラーがあれば 1 で終わる（--strict は気になる所があっても 1）
開き方:  index.html?scene=<場面>&seed=7（セーブを読まない・書かない）→ __hina.freeze(true) → __hina.step(こま数)＝いつも同じ絵
いる物:  Python の playwright（chromium。--webkit は WebKit＝iPhone・iPad と同じエンジン）と Pillow
"""
import asyncio, functools, http.server, pathlib, sys, threading
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZES = {'small': (360, 640), 'se': (375, 667), 'phone': (390, 844), 'max': (430, 932), 'land': (844, 390),
         'mini': (768, 1024), 'air': (820, 1180), 'airl': (1180, 820), 'pro': (1032, 1376)}
GROUPS = {'phone': ['phone'], 'phones': ['small', 'se', 'phone', 'max', 'land'], 'ipad': ['mini', 'air', 'airl', 'pro'], 'all': list(SIZES)}
CELL_H = 320
LANG = ''   # --lang <言語>：その言語で開く（?lang=）

# 見た目の気になる所（ページの中で数える）。#dev（調べる道具）は数えない
CHECK = r"""() => {
  const W = innerWidth, H = innerHeight, r = { over: [], small: [], clip: [], rotate: false };
  const rot = document.getElementById('rotate'); if (rot && !rot.hidden) { r.rotate = true; return r; }
  const seen = (el) => { if (el.closest('#dev,#devbtn')) return false; const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && !el.closest('[hidden]'); };
  const nm = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase()) + '「' + (el.textContent || el.value || '').trim().slice(0, 8) + '」';
  for (const el of document.querySelectorAll('body *')) {
    if (!seen(el) || ['SCRIPT', 'STYLE', 'CANVAS'].includes(el.tagName)) continue;
    const b = el.getBoundingClientRect(), leaf = !el.children.length && (el.textContent || '').trim();
    const press = el.matches('button, a, input, select, [role=button]');
    if ((press || leaf) && (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1)) r.over.push(nm(el));
    if (press && (b.width < 44 || b.height < 44)) r.small.push(nm(el) + Math.round(b.width) + 'x' + Math.round(b.height));
    if (leaf && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) r.clip.push(nm(el));
  }
  return r;
}"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def page_errors(pg, tag):
    """__hina.errors() のうち、エラーの行だけ（warn＝知らせは数えない）"""
    return [f'{tag}: {e}' for e in await pg.evaluate('() => __hina.errors()') if ' error ' in e]


async def launch(p, webkit):
    if webkit:
        return await p.webkit.launch()
    try:
        return await p.chromium.launch()
    except Exception:   # playwright の chromium がないときは、入っている Chrome で
        return await p.chromium.launch(executable_path='/usr/bin/google-chrome')


async def open_page(b, port, scene, w, h, steps, errs):
    pg = await b.new_page(locale='ja-JP', viewport={'width': w, 'height': h}, has_touch=True, is_mobile=w < 900 and not b.browser_type.name == 'firefox')
    pg.on('pageerror', lambda e: errs.append(f'{scene} {w}x{h}: {e}'))
    pg.on('console', lambda m: errs.append(f'{scene} {w}x{h}: {m.text}') if m.type == 'error' else None)
    await pg.goto(f'http://127.0.0.1:{port}/index.html?scene={scene}&seed=7{LANG}')
    await pg.wait_for_function('window.__hina && window.__hina.ready', timeout=10000)
    await pg.evaluate(f'() => {{ __hina.freeze(true); __hina.step({steps}); }}')
    await pg.wait_for_timeout(250)   # 切りかえの動き（0.16秒）が終わるまで
    return pg


async def main(scenes, sizes, webkit, steps, out, strict):
    srv = serve(); port = srv.server_address[1]; out.mkdir(parents=True, exist_ok=True)
    errs, rows, notes = [], [], []
    async with async_playwright() as p:
        b = await launch(p, webkit)
        if not scenes:
            pg = await open_page(b, port, 'title', 390, 844, 1, errs)
            scenes = await pg.evaluate('() => __hina.scenes()'); await pg.close()
        for s in scenes:
            row = []
            for key in sizes:
                w, h = SIZES[key] if key in SIZES else tuple(int(n) for n in key.split('x'))
                pg = await open_page(b, port, s, w, h, steps, errs)
                r = await pg.evaluate(CHECK)
                errs += await page_errors(pg, f'{s} {w}x{h}')
                f = out / f'{s}-{w}x{h}.png'; await pg.screenshot(path=str(f)); await pg.close()
                if r['rotate']:
                    notes.append(f'{s} {w}x{h}：「縦にしてね」の札')
                else:
                    bad = [f'{k} {len(r[k])}（{"・".join(r[k][:3])}）' for k in ('over', 'small', 'clip') if r[k]]
                    notes.append(f'{s} {w}x{h}：' + ('・'.join(bad) if bad else 'OK'))
                row.append((f, f'{s} {w}x{h}'))
            rows.append(row)
        await b.close()
    srv.shutdown()
    cells = [[(Image.open(f), t) for f, t in row] for row in rows]
    scaled = [[(im.resize((max(1, im.width * CELL_H // im.height), CELL_H)), t) for im, t in row] for row in cells]
    W = max(sum(im.width + 8 for im, _ in row) for row in scaled); H = len(scaled) * (CELL_H + 22)
    sheet = Image.new('RGB', (W, H), 'white'); d = ImageDraw.Draw(sheet); y = 0
    for row in scaled:
        x = 0
        for im, t in row:
            sheet.paste(im, (x, y + 20)); d.text((x + 2, y + 4), t, fill='black'); x += im.width + 8
        y += CELL_H + 22
    sheet.save(out / 'shots.png')
    names = {'over': 'はみ出し', 'small': '小さい押せる所', 'clip': '字のあふれ'}
    text = '\n'.join(notes)
    for k, v in names.items():
        text = text.replace(f'{k} ', v + ' ')
    print(f'{out / "shots.png"}{"（WebKit）" if webkit else ""}')
    print(text)
    print('\n'.join(errs[:10]) if errs else 'エラーなし')
    return 1 if errs or (strict and any(not n.endswith(('OK', '札')) for n in notes)) else 0


if __name__ == '__main__':
    a = sys.argv[1:]
    def opt(name, default):
        if name in a:
            i = a.index(name); v = a[i + 1]; del a[i:i + 2]; return v
        return default
    lg = opt('--lang', ''); LANG = f'&lang={lg}' if lg else ''
    sizes = opt('--sizes', 'phone'); steps = int(opt('--steps', '90')); out = pathlib.Path(opt('--out', str(ROOT / 'tools' / 'out')))
    webkit = '--webkit' in a; strict = '--strict' in a
    a = [x for x in a if x not in ('--webkit', '--strict')]
    sizes = [s for g in sizes.split(',') for s in GROUPS.get(g, [g])]
    sys.exit(asyncio.run(main(a, sizes, webkit, steps, out, strict)))
