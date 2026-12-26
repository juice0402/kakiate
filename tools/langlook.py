#!/usr/bin/env python3
"""言語ごとの見た目の点検：長い言葉を入れた場面（ホーム・2人の待合・対戦・結果・設定）を作って、はみ出し・切れ・場面ごとの高さのずれを数える。

使い方:  python3 tools/langlook.py [--lang fr,de] [--sizes 360x640,390x844] [--shots フォルダ] [--webkit]
         書かないと 9つの言語 × 360x640・390x844
出力:    1行1こ「言語 大きさ 場面：気になる所」。なければ「OK」。あれば 1 で終わる
しくみ:  index.html?scene=<場面>&lang=<言語> を開いて止め（freeze）、ページの中で src/ の場面をもう1つ作り、状態を入れかえてはかる
         （2人の待合・審査・招待は、ふつうの見本では出ないため）。お題は、その言語でいちばん長い名前を使う
きっかけ: codex-irai #44（12/25・8言語の見た目のズレ 14こ）。言葉や見た目を足したら回す
"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from shot import serve, launch

LANGS = ['ja', 'en', 'de', 'fr', 'es', 'pt-BR', 'ko', 'zh-Hans', 'zh-Hant']

# どの場面でも使う道具（ページの中）
HELP = r"""
window.__ll = {
  bad: [],
  say(m) { this.bad.push(m); },
  box(el) { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; },
  r(n) { return Math.round(n); },
  // 字が箱からあふれていないか（かくれた分も）
  clip(el, name) { if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) this.say(`${name} の字が切れる（${el.clientWidth}x${el.clientHeight} に ${el.scrollWidth}x${el.scrollHeight}）「${(el.textContent || '').trim().slice(0, 14)}」`); },
  // 中の物が外の箱から出ていないか
  inside(el, out, name) { const a = this.box(el), o = this.box(out); if (a.l < o.l - 1 || a.r > o.r + 1) this.say(`${name} が箱から ${this.r(Math.max(o.l - a.l, a.r - o.r))}px 出る「${(el.textContent || '').trim().slice(0, 14)}」`); },
  // 入力例（placeholder）が欄に入るか
  // rem・weight＝CSS の ::placeholder の字の大きさと太さ（WebKit は getComputedStyle で入力例の値を返さないので、決めた数と --ph ではかる）
  ph(el, name, rem, weight) {
    const box = getComputedStyle(el), c = document.createElement('canvas').getContext('2d');
    const px = parseFloat(el.style.getPropertyValue('--ph')) || rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
    c.font = `${weight} ${px}px ${box.fontFamily}`;
    const s = el.placeholder, need = c.measureText(s).width;
    const room = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight);
    if (need > room + 1) this.say(`${name} の入力例が切れる（${this.r(room)} に ${this.r(need)}）「${s.slice(0, 14)}」`);
  },
  // 行の数（字の行）
  lines(el) { const r = document.createRange(); r.selectNodeContents(el); let n = 0, bottom = -1e9;
    for (const x of [...r.getClientRects()].filter((x) => x.width > 1).sort((a, b) => a.top - b.top)) { if (x.top > bottom - 4) n++; bottom = Math.max(bottom, x.bottom); } return n; },
  same(vals, name) { const v = Object.values(vals).map((x) => this.r(x)); if (Math.max(...v) - Math.min(...v) > 1) this.say(`${name} が場面で変わる（${Object.entries(vals).map(([k, x]) => k + ' ' + this.r(x)).join('・')}）`); },
  async mods() {
    __hina.freeze(true);
    const flow = await import('/src/game/flow.js'), i18n = await import('/src/game/i18n.js'), W = (await import('/src/data/words.js')).WORDS;
    i18n.initLang();
    const long = W.map((x, k) => k).sort((a, b) => i18n.wordName(b).length - i18n.wordName(a).length).slice(0, 12);
    return { g: flow.game, demo: flow.demo, t: i18n.t, wordName: i18n.wordName, long };
  },
  wait(ms) { return new Promise((f) => setTimeout(f, ms)); },
  // 場面の箱を、まっさらな写しに取りかえる（ページがもう作った場面の、ボタンの受け口や見張りを外す。同じ箱に場面を2つ作ると、お題を書きあう）
  fresh(sel) { const old = document.querySelector(sel), el = old.cloneNode(true); for (const t of el.querySelectorAll('[data-tools]')) t.replaceChildren(); old.replaceWith(el); return el; },
  // 画面の外へ出ていないか
  onScreen(el, name) { const b = this.box(el); if (b.w && (b.l < -1 || b.r > innerWidth + 1)) this.say(`${name} が画面の外へ ${this.r(Math.max(-b.l, b.r - innerWidth))}px 出る`); },
};
"""

TITLE = r"""async () => {
  const L = window.__ll, $ = (id) => document.getElementById(id);
  const a = L.box($('b-howto')).h, b = L.box($('b-settings')).h;
  if (L.lines($('b-howto')) > 1 || L.lines($('b-settings')) > 1) L.say(`下の2つのボタンが2行（高さ ${L.r(a)}・${L.r(b)}）`);
  for (const id of ['b-make', 'b-join', 'b-solo', 'b-howto', 'b-settings']) L.clip($(id), '#' + id);
  L.ph($('in-code'), '招待コードの欄', 0.9375, 400);
  const lt = document.querySelector('.logo-text');
  if (lt && !lt.hidden) { for (const el of lt.children) if (L.lines(el) > 1) L.say(`ロゴの「${el.textContent}」が ${L.lines(el)}行`); L.inside(lt, document.querySelector('#sc-title'), 'ロゴ'); for (const el of lt.children) L.inside(el, document.querySelector('#sc-title'), 'ロゴの字'); }
  return L.bad;
}"""

SETTINGS = r"""async () => {
  const L = window.__ll, hs = {};
  [...document.querySelectorAll('#sc-settings .list li')].forEach((li, k) => { hs['行' + (k + 1)] = L.box(li).h; for (const c of li.children) L.inside(c, li, '設定の行' + (k + 1)); });
  L.same(hs, '設定の行の高さ');
  return L.bad;
}"""

WAIT = r"""async () => {
  const L = window.__ll, m = await L.mods(), g = m.g, el = L.fresh('#sc-wait');
  const w = (await import('/src/game/wait.js')).waitScene(el);
  g.kind = 'net'; g.net = 'ok'; g.code = 'ABCDE';
  const set = (room) => { g.room = Object.assign({ mode: 'draw', lobby: 1, on: [true, true], ready: [false, false], you: 0, n: 2 }, room); g.rev++; w.tick(); };
  w.enter({});
  const card = el.querySelector('.card'), btn = el.querySelector('[data-lobby-ready]'), pair = el.querySelector('[data-pair]');
  // 相手が来る前：遊びの札
  set({ on: [true, false], n: 1 }); await L.wait(60);
  for (const b of el.querySelectorAll('.modecard')) { L.inside(b, card, '遊びの札（招待中）'); for (const c of b.children) if (getComputedStyle(c).display !== 'none') L.inside(c, b, '遊びの札の中（招待中）'); }
  // 2人：準備の組み合わせで、札とボタンが動かないか
  const top = {}, ph = {};
  for (const [name, ready, mode] of [['まだ', [false, false], 'draw'], ['相手だけ', [false, true], 'draw'], ['自分だけ', [true, false], 'draw'], ['2人', [true, true], 'draw'], ['ホッケー', [false, false], 'hockey']]) {
    set({ ready, mode }); await L.wait(60);
    top[name] = L.box(btn).t; ph[name] = L.box(pair).h;
    for (const d of pair.children) { L.inside(d, card, `準備の札（${name}）`); for (const c of d.children) L.inside(c, d, `準備の札の中（${name}）`); if (L.lines(d) > 1) L.say(`準備の札が ${L.lines(d)}行（${name}）`); }
    for (const b of el.querySelectorAll('.modecard')) L.inside(b, card, `遊びの札（${name}）`);
    L.clip(el.querySelector('[data-state]'), `待合のひとこと（${name}）`); L.clip(btn, `準備のボタン（${name}）`);
  }
  L.same(top, '待合のボタンの場所'); L.same(ph, '準備の札の高さ');
  return L.bad;
}"""

RESULT = r"""async () => {
  const L = window.__ll, m = await L.mods(), g = m.g, el = L.fresh('#sc-result');
  m.demo('result'); g.net = 'ok';
  const r = (await import('/src/game/result.js')).resultScene(el); r.enter({});
  // いちばん長いお題を入れる
  g.view.history.forEach((h, k) => { h.words = [m.long[(k * 2) % m.long.length], m.long[(k * 2 + 1) % m.long.length]]; });
  const off = { solo: false, ready: false, peerReady: false, again: false, peerAgain: false, swap: false, peerSwap: false, peerGone: false, gotStar: false };
  const show = async (v) => { Object.assign(g.view, off, v); g.galRev++; g.rev++; r.tick(); await L.wait(40); r.tick(); };
  const foot = el.querySelector('.res-foot'), note = el.querySelector('[data-note]'), gal = el.querySelector('[data-gallery]');
  const fh = {}, bt = {}, adv = {}, bar = {};
  // はじめの1つは、ひとり練習の見本から いきなり2人の審査へ（左右のボタンが出る前に題をはかると、切れる）
  const states = [['審査（はじめ）', { phase: 'judge' }], ['途中', { phase: 'result' }], ['途中・相手OK', { phase: 'result', peerReady: true }], ['途中・自分OK', { phase: 'result', ready: true }],
    ['審査', { phase: 'judge' }], ['審査・待ち', { phase: 'judge', ready: true }],
    ['終わり', { phase: 'done' }], ['終わり・星', { phase: 'done', gotStar: true }], ['終わり・自分もう一度', { phase: 'done', again: true }], ['終わり・相手もう一度', { phase: 'done', peerAgain: true }],
    ['終わり・招待', { phase: 'done', peerSwap: true }], ['終わり・自分ホッケー', { phase: 'done', swap: true }], ['終わり・相手退出', { phase: 'done', peerGone: true }]];
  for (const [name, v] of states) {
    await show(v);
    fh[name] = L.box(foot).h;
    const btns = [...foot.querySelectorAll('.row2:not([hidden]) .btn:not([hidden])')];
    bt[name] = Math.min(...btns.map((b) => L.box(b).t));
    L.clip(note, `結果のひとこと（${name}）`);
    for (const b of btns) { L.clip(b, `結果のボタン（${name}）`); L.inside(b, foot, `結果のボタン（${name}）`); }
    for (const d of foot.querySelectorAll('[data-res-pair] > div')) { L.inside(d, foot, `2人の札（${name}）`); for (const c of d.children) L.inside(c, d, `2人の札の中（${name}）`); if (L.lines(d) > 1) L.say(`2人の札が ${L.lines(d)}行（${name}）`); }
    for (const h of gal.querySelectorAll('.galhead')) L.clip(h, `作品の見出し（${name}）`);
    for (const f of gal.querySelectorAll('figure')) { const c = f.querySelector('figcaption'); if (c && getComputedStyle(c).display !== 'none') { L.inside(c, f, `作品の名前（${name}）`); L.clip(c, `作品の名前（${name}）`); if (L.box(c).h > L.box(f).h * 0.62) L.say(`作品の名前が絵の ${L.r(L.box(c).h / L.box(f).h * 100)}% をかくす（${name}）`); } }
    if (v.phase === 'result') adv[name] = L.box(el.querySelector('[data-advance]')).w;
    L.inside(el.querySelector('.res-title h2'), el.querySelector('.res-title'), `結果の題（${name}）`);
    L.clip(el.querySelector('.res-title h2'), `結果の題（${name}）`); bar[name] = L.box(el.querySelector('.roombar')).h;
  }
  L.same(bar, '結果の上の帯の高さ'); L.same(fh, '結果の下の箱の高さ'); L.same(bt, '結果のボタンの場所'); L.same(adv, '「次へOK」のボタンの幅');
  return L.bad;
}"""

PLAY = r"""async () => {
  const L = window.__ll, m = await L.mods(), g = m.g, el = L.fresh('#sc-play');
  m.demo('play'); g.net = 'ok';
  const p = (await import('/src/game/play.js')).playScene(el); p.enter({});
  const tick = async () => { g.rev++; p.tick(); await L.wait(50); p.tick(); };
  const topic = el.querySelector('[data-topic]'), row = el.querySelector('.toprow'), status = el.querySelector('[data-status]'), hint = el.querySelector('[data-hint]');
  const boxO = el.querySelector('[data-box="other"]'), boxM = el.querySelector('[data-box="mine"]');
  await tick();
  const base = { o: L.box(boxO).h, m: L.box(boxM).h };
  // 長いお題（新しいセット）
  const hs = { 'ふつう・相手': base.o, 'ふつう・自分': base.m };
  for (const [n, w] of m.long.slice(0, 3).entries()) {
    g.view.word = w; g.view.round += 1; await tick();
    const tb = L.box(topic), tools = [...row.querySelectorAll('.tool')].map((x) => L.box(x).l);
    if (tb.r > Math.min(...tools) + 1) L.say(`お題がボタンの下に ${L.r(tb.r - Math.min(...tools))}px 入る「${topic.textContent.slice(0, 16)}」`);
    if (L.lines(topic) > 1) L.say(`お題が ${L.lines(topic)}行「${topic.textContent.slice(0, 16)}」`);
    if (!topic.textContent.includes(m.wordName(w))) L.say('お題の名前が出ていない');
    hs['長いお題' + n + '・自分'] = L.box(boxM).h;
    for (const x of el.querySelectorAll('.tool, .bar .btn, .sheet, [data-topic]')) L.onScreen(x, '対戦の部品（長いお題）');
  }
  // 長いヒント・相手の長いまちがい3つ
  const dot = m.t('hintDot'), name = m.wordName(m.long[0]);
  g.view.available = true; g.view.hit = 0; g.view.lock = 0; g.view.lead = 0;
  g.view.hint = { head: name[0], n: name.length }; await tick();
  L.clip(status, 'ヒントの行'); hs['長いヒント・相手'] = L.box(boxO).h;
  g.view.hint = null; g.view.solved = 0; g.view.peerSaid = m.long.slice(0, 3).map((w) => m.wordName(w)); await tick();
  L.clip(hint, '相手の答えの行'); if (!hint.textContent.includes([...m.wordName(m.long[2])].slice(0, 15).join('')))   // 長い字は16字で「…」（play.js の PEER_SHOWN）
    L.say('相手のいちばん新しい答えが出ていない');
  hs['相手の答え3つ・自分'] = L.box(boxM).h; hs['相手の答え3つ・相手'] = L.box(boxO).h;
  L.same({ a: hs['ふつう・相手'], b: hs['長いヒント・相手'], c: hs['相手の答え3つ・相手'] }, '相手の紙の高さ');
  L.same(Object.fromEntries(Object.entries(hs).filter(([k]) => k.endsWith('自分'))), '自分の紙の高さ');
  L.ph(el.querySelector('[data-ans]'), '答えの欄', 1.0625, 700);
  for (const b of el.querySelectorAll('.bar .btn')) { L.clip(b, '上の帯のボタン'); }
  L.inside(el.querySelector('.bar [data-reveal]'), el, '「答えを見る」');
  return L.bad;
}"""

# 答えの判定（ラテン文字の言語）：長い字の末尾が落ちて、ちがう答えが当たりにならないか。ここだけ、ページのほんものの場面を動かす
ANSWER = r"""async () => {
  const L = window.__ll, a = document.querySelector('[data-ans]'), k = () => __hina.kaki();
  if (!['en', 'de', 'fr', 'es', 'pt-BR'].includes(document.documentElement.lang)) return L.bad;
  __hina.freeze(false); await L.wait(400);
  const ans = k().answer;
  if (a.maxLength > 0) L.say('答えの欄に maxlength がある（貼りつけた字の末尾が切れて、ちがう答えが当たりになる）');
  for (const n of [32, 40, 58]) { a.value = ans.padEnd(n, '-') + 'dog'; a.form.requestSubmit(); await L.wait(500); if (k().view.hit) L.say(`長い答え（${n + 3}字）の末尾が落ちて当たりになる`); }
  a.value = ans + ' '.repeat(70) + 'dog'; a.form.requestSubmit(); await L.wait(300); if (k().view.hit) L.say('長すぎる答えが当たりになる');
  a.value = ans.toUpperCase(); a.form.requestSubmit(); await L.wait(500);
  if (!k().view.hit) L.say('正しい答えが当たりにならない');
  return L.bad;
}"""

SCENES = [('play', ANSWER), ('title', TITLE), ('settings', SETTINGS), ('wait', WAIT), ('result', RESULT), ('play', PLAY)]


async def main(langs, sizes, shots, webkit, only):
    srv = serve(); port = srv.server_address[1]; out = []
    async with async_playwright() as p:
        b = await launch(p, webkit)
        for lg in langs:
            for w, h in sizes:
                for scene, js in SCENES:
                    if only and scene not in only: continue
                    pg = await b.new_page(locale='ja-JP', viewport={'width': w, 'height': h}, has_touch=True, is_mobile=w < 900)
                    errs = []
                    pg.on('pageerror', lambda e: errs.append(str(e)))
                    await pg.goto(f'http://127.0.0.1:{port}/index.html?scene={scene}&seed=7&lang={lg}')
                    await pg.wait_for_function('window.__hina && window.__hina.ready', timeout=10000)
                    await pg.evaluate('() => { __hina.freeze(true); __hina.step(30); }')
                    await pg.wait_for_timeout(250)
                    await pg.evaluate(HELP)
                    try:
                        bad = await pg.evaluate(js)
                    except Exception as e:
                        bad = [f'道具のエラー：{str(e)[:200]}']
                    bad += [f'ページのエラー：{e[:160]}' for e in errs]
                    seen = []
                    for x in bad:
                        if x not in seen: seen.append(x)
                    out += [f'{lg} {w}x{h} {scene}：{x}' for x in seen]
                    if shots:
                        shots.mkdir(parents=True, exist_ok=True); await pg.screenshot(path=str(shots / f'{lg}-{w}x{h}-{scene}.png'))
                    await pg.close()
        await b.close()
    srv.shutdown()
    print('\n'.join(out) if out else 'OK')
    print(f'気になる所 {len(out)}こ（{len(langs)}言語 × {len(sizes)}つの大きさ）')
    return 1 if out else 0


if __name__ == '__main__':
    a = sys.argv[1:]
    def opt(name, default):
        if name in a:
            i = a.index(name); v = a[i + 1]; del a[i:i + 2]; return v
        return default
    langs = opt('--lang', ','.join(LANGS)).split(',')
    sizes = [tuple(int(n) for n in s.split('x')) for s in opt('--sizes', '360x640,390x844').split(',')]
    shots = opt('--shots', ''); only = opt('--scene', '')
    sys.exit(asyncio.run(main(langs, sizes, pathlib.Path(shots) if shots else None, '--webkit' in a, only.split(',') if only else None)))
