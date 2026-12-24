"""ローカルの部屋で2人対戦。python tools/hockeycheck.py http://127.0.0.1:8799 [--webkit]"""
import asyncio, sys
from playwright.async_api import async_playwright
from paircheck import boot, ready_pair, K
from shot import launch, page_errors
from solocheck import wait_for

async def main(base):
    async with async_playwright() as p:
        browser = await launch(p, '--webkit' in sys.argv)
        a = await boot(browser, base, 360, 640)
        b = await boot(browser, base, 768, 1024)
        await a.click('#b-make')
        await a.wait_for_selector('[data-modes]')
        await a.wait_for_timeout(450)
        await a.click('[data-mode=hockey]')
        await a.wait_for_selector('[data-mode=hockey][aria-pressed=true]')
        await b.fill('#in-code', (await a.evaluate(K))['code'])
        await b.click('#b-join')
        await b.wait_for_selector('[data-mode=hockey][aria-pressed=true]')
        await ready_pair(a, b)
        for pg in [a, b]:
            await pg.wait_for_selector('[data-rink]', timeout=5000)
            r = await pg.locator('[data-rink]').bounding_box()
            assert abs(r['width']/r['height'] - 360/560) < .01 and r['y'] + r['height'] <= pg.viewport_size['height'], r
        state = (await a.evaluate(K))['view']['ice']
        defender = a if state['vy'] > 0 else b
        r = await defender.locator('[data-rink]').bounding_box()
        # 最初のサーブが通る所へ水平の線を描く
        x = 180 + 150 * state['vx']/state['vy']
        await defender.mouse.move(r['x']+(max(2,x-60))*r['width']/360, r['y']+430*r['height']/560)
        await defender.mouse.down()
        await defender.mouse.move(r['x']+(min(358,x+60))*r['width']/360, r['y']+430*r['height']/560, steps=4)
        await defender.mouse.up()
        for pg in [a, b]:
            await wait_for(pg, '() => __hina.kaki().view.ice.seq >= 1', 4000)
            await pg.wait_for_function("() => document.querySelector('[data-ice-note]').textContent.includes('ラリー')", timeout=5000)
        await b.reload()
        await b.wait_for_timeout(500)
        await b.click('#b-resume')
        await b.wait_for_selector('[data-rink]', timeout=5000)
        for pg in [a, b]:
            await pg.wait_for_selector('[data-ice-end]', timeout=24000)
        score = (await a.evaluate(K))['view']['ice']['score']
        assert score == (await b.evaluate(K))['view']['ice']['score'] and max(score) == 3
        await a.click('[data-ice-swap]')
        await b.click('[data-ice-swap]')
        await a.wait_for_selector('[data-mode=draw][aria-pressed=true]', timeout=5000)
        await ready_pair(a, b)
        for pg in [a, b]:
            await wait_for(pg, "() => __hina.kaki().phase === 'play'", 5000)
            assert not await page_errors(pg, 'hockey')
        print('ホッケー：両画面で反射・復帰・得点一致・同じ部屋でお絵描きへ OK', score)
        await browser.close()

if __name__ == '__main__':
    asyncio.run(main(sys.argv[1]))
