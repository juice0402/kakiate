#!/usr/bin/env python3
"""重さをはかる：場面ごとに起動・fps・長い処理・DOMの数をはかる。

使い方:  python3 tools/perf.py [場面 ...] [--webkit]
         場面を書かないと __hina.scenes() のぜんぶ
出力:    1場面1行と「出口 index.html <KB>・assets <KB>」、エラー
         数はソフト描画なので前とあとのくらべ用。エラーがあるときだけ1
いる物:  shot.py と同じ（Python の playwright。--webkit は WebKit）
"""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
from shot import SIZES, launch, open_page, page_errors, serve

ROOT = pathlib.Path(__file__).resolve().parent.parent
LONGTASK = """() => { window.__longtasks=[]; try { new PerformanceObserver(xs => __longtasks.push(...xs.getEntries().map(x => x.duration))).observe({entryTypes:['longtask']}); } catch (_) {} }"""
MEASURE = r"""() => new Promise(resolve => { let n=0, start=performance.now(); const run=() => { n++; if (performance.now()-start >= 3000) resolve({frames:n, ms:performance.now()-start, tasks:window.__longtasks||[], dom:document.querySelectorAll('*').length}); else requestAnimationFrame(run); }; requestAnimationFrame(run); })"""

def sizes():
    index = (ROOT / 'index.html').stat().st_size / 1024
    assets = sum(f.stat().st_size for f in (ROOT / 'assets').rglob('*') if f.is_file()) / 1024 if (ROOT / 'assets').exists() else 0
    return index, assets

async def main(scenes, webkit):
    srv = serve(); port = srv.server_address[1]; errs = []
    async with async_playwright() as p:
        browser = await launch(p, webkit)
        if not scenes:
            probe = await open_page(browser, port, '', *SIZES['phone'], 1, errs); scenes = await probe.evaluate('() => __hina.scenes()'); await probe.close()
        for scene in scenes:
            pg = await browser.new_page(locale='ja-JP', viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            pg.on('pageerror', lambda e, scene=scene: errs.append(f'{scene}: {e}'))
            pg.on('console', lambda m, scene=scene: errs.append(f'{scene}: {m.text}') if m.type == 'error' else None)
            await pg.add_init_script(LONGTASK); await pg.goto(f'http://127.0.0.1:{port}/index.html?scene={scene}&seed=7')
            await pg.wait_for_function('window.__hina && __hina.ready', timeout=10000); result = await pg.evaluate(MEASURE)
            tasks = [x for x in result['tasks'] if x >= 50]; maximum = max(tasks, default=0); boot = await pg.evaluate('() => __hina.bootMs')
            errs += await page_errors(pg, scene)
            print(f'{scene} 起動 {boot}ms・{result["frames"] * 1000 / result["ms"]:.0f}fps・長い処理 {len(tasks)}こ 最大 {maximum:.0f}ms・DOM {result["dom"]}')
            await pg.close()
        await browser.close()
    srv.shutdown(); index, assets = sizes(); print(f'出口 index.html {index:.0f}KB・assets {assets:.0f}KB'); print('\n'.join(errs[:10]) if errs else 'エラーなし')
    return 1 if errs else 0

if __name__ == '__main__':
    args = sys.argv[1:]; webkit = '--webkit' in args; args = [x for x in args if x != '--webkit']; sys.exit(asyncio.run(main(args, webkit)))
