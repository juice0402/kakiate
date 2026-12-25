#!/usr/bin/env python3
"""セーブの確かめ：開きなおし・前の版・こわれたセーブを順に確かめる。

使い方:  python3 tools/savecheck.py [--webkit]
出力:    3つを1行ずつ。ちがう所やだめな数はパスで出し、どれかだめなら1
いる物:  shot.py と同じ（Python の playwright。--webkit は WebKit）
"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
from shot import SIZES, launch, open_page, page_errors, serve
from mash import FINITE, MASH

ROOT = pathlib.Path(__file__).resolve().parent.parent

def differences(a, b, path=''):
    if path == 'lastAt': return []
    if type(a) is not type(b): return [path or '$']
    if isinstance(a, dict):
        keys = set(a) | set(b); return sum((differences(a.get(k), b.get(k), f'{path}.{k}'.strip('.')) for k in sorted(keys)), [])
    if isinstance(a, list):
        if len(a) != len(b): return [path + '.length']
        return sum((differences(x, y, f'{path}[{i}]') for i, (x, y) in enumerate(zip(a, b))), [])
    return [] if a == b else [path or '$']

async def page(context, port, errs, tag):
    pg = await context.new_page(); pg.on('pageerror', lambda e: errs.append(f'{tag}: {e}'))
    pg.on('console', lambda m: errs.append(f'{tag}: {m.text}') if m.type == 'error' else None)
    await pg.goto(f'http://127.0.0.1:{port}/index.html'); await pg.wait_for_function('window.__hina && __hina.ready', timeout=10000)
    await pg.wait_for_timeout(300); return pg

async def main(webkit):
    srv = serve(); port = srv.server_address[1]; errs, failed = [], False
    async with async_playwright() as p:
        browser = await launch(p, webkit)
        probe = await open_page(browser, port, '', *SIZES['phone'], 1, errs); await probe.close()
        context = await browser.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}, has_touch=True)
        first = await page(context, port, errs, '開きなおし A'); await first.evaluate(MASH, [10000, 7])
        await first.evaluate('() => __hina.saveNow()'); snap_a = await first.evaluate('() => __hina.snap()'); await first.close()
        second = await page(context, port, errs, '開きなおし B'); snap_b = await second.evaluate('() => __hina.snap()'); await second.close()
        diff = differences(snap_a, snap_b); failed |= bool(diff)
        print('開きなおし ' + ('同じ' if not diff else 'ちがう ' + '・'.join(diff)))
        fixtures = sorted((ROOT / 'tests' / 'fixtures').glob('save-v*.json')); old_bad = []
        for fixture in fixtures:
            version = int(fixture.stem.removeprefix('save-v')); data = fixture.read_text()
            c = await browser.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844})
            # cfg.id はページが持つ約束から読み、同じ origin を一度作ってからセーブを入れる。
            pg = await c.new_page(); await pg.goto(f'http://127.0.0.1:{port}/index.html?seed=7'); await pg.wait_for_function('window.__hina && __hina.ready')
            cfg = await pg.evaluate('() => __hina.cfg'); await pg.close()
            await c.add_init_script(f"localStorage.setItem({json.dumps(cfg['id'] + '.v' + str(version))}, {json.dumps(data)});")   # 開く前にセーブを入れる（add_init_script は引数を取らないので字に）
            pg = await page(c, port, errs, f'前の版 v{version}'); status = await pg.evaluate('() => __hina.saveStatus()'); bad = await pg.evaluate(FINITE)
            hook_errs = await page_errors(pg, '')
            if status not in ('loaded', 'migrated') or bad or hook_errs: old_bad.append(f'v{version}({status}' + (':' + '・'.join(bad) if bad else '') + ')')
            await pg.close(); await c.close()
        failed |= bool(old_bad); print('前の版 ' + ('OK' if not old_bad else 'だめ ' + '・'.join(old_bad)))
        c = await browser.new_context(locale='ja-JP', viewport={'width': 390, 'height': 844}); probe = await c.new_page()
        await probe.goto(f'http://127.0.0.1:{port}/index.html?seed=7'); await probe.wait_for_function('window.__hina && __hina.ready'); cfg = await probe.evaluate('() => __hina.cfg'); await probe.close()
        await c.add_init_script(f"localStorage.setItem({json.dumps(cfg['id'] + '.v' + str(cfg['saveVersion']))}, {json.dumps('{"v":1,"data":{')});")
        pg = await page(c, port, errs, 'こわれたセーブ'); status = await pg.evaluate('() => __hina.saveStatus()'); hook_errs = await page_errors(pg, '')
        broken_ok = status == 'broken' and not hook_errs; failed |= not broken_ok
        print(f'こわれたセーブ {"OK" if broken_ok else "だめ " + status}'); await pg.close(); await c.close(); await context.close(); await browser.close()
    srv.shutdown();
    if errs: print('\n'.join(errs[:10])); failed = True
    return 1 if failed else 0

if __name__ == '__main__':
    sys.exit(asyncio.run(main('--webkit' in sys.argv[1:])))
