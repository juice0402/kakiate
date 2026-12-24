// 答えの札：打った答えを、相手の絵の上に「バシッ」とたたきつけ、そのあと ○ か ✕ を上からかぶせる（見た目だけ・きまりと通信は変えない）
// 場所は毎回ちがう（左上か右上・ななめ）。まちがいの札は少しして落ちる・正解の札はセットが終わるまで残る
import { FUDA } from '../data/game.js';
import { se } from '../core/sound.js';
import { haptic } from '../core/app.js';

// box＝相手の絵の箱・el＝札（中に b＝字・svg＝○と✕）。onMark(ok)＝印がのった瞬間（音やひとことは呼んだ側で）
export function makeFuda(box, el, { onMark, rand = Math.random }) {
  const text = el.querySelector('b');
  const art = box.querySelector('canvas');
  let state = 'idle', slamAt = 0, timers = [], at = null;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  const between = (a, b) => a + (b - a) * rand();
  const hide = () => { stop(); state = 'idle'; el.hidden = true; el.className = 'fuda'; box.classList.remove('hit'); };
  const drop = () => { stop(); state = 'out'; el.classList.add('out'); later(hide, FUDA.outMs); };

  // 場所は、絵（canvas）の大きさをもとに決める（箱は絵より大きいことがある＝iPad の横）
  const place = () => {
    if (!at) return;
    const x = art.offsetLeft, w = art.offsetWidth, side = Math.round(at.side * w);
    el.style.left = at.right ? 'auto' : `${x + side}px`;
    el.style.right = at.right ? `${box.clientWidth - x - w + side}px` : 'auto';
    el.style.top = `${art.offsetTop + Math.round(at.top * art.offsetHeight)}px`;
    el.style.maxWidth = `${Math.round(w * 0.8)}px`;
    el.style.fontSize = `${Math.round(Math.min(FUDA.font[1], Math.max(FUDA.font[0], w * FUDA.font[2])))}px`;   // 絵が大きい画面では、札も大きく
  };

  return {
    // たたきつける。返すのは、この札を見せておきたい時刻（performance.now の形）
    slam(kana) {
      hide();
      at = { right: rand() < 0.5, side: between(FUDA.side[0], FUDA.side[1]) / 100, top: between(FUDA.top[0], FUDA.top[1]) / 100 };
      place();
      el.style.setProperty('--rot', `${(rand() < 0.5 ? -1 : 1) * between(FUDA.tilt[0], FUDA.tilt[1])}deg`);
      text.textContent = kana;
      el.hidden = false;
      void el.offsetWidth;   // 動きをはじめからやり直す
      el.classList.add('in'); box.classList.add('hit');
      state = 'wait'; slamAt = performance.now();
      se('slam'); haptic('light');
      later(() => { if (state === 'wait') drop(); }, FUDA.waitMs);   // 返事が来ないとき（受けとられなかった・電波）は、印なしで落とす
      return slamAt + FUDA.markMs + FUDA.showMs;
    },
    // 正誤が分かった：札が着いてから印をのせる。札がないとき（入り直しなど）は、すぐ知らせるだけ
    judge(ok) {
      if (state !== 'wait') { onMark(ok); return 0; }
      stop(); state = 'mark';
      const wait = Math.max(0, slamAt + FUDA.markMs - performance.now());
      later(() => {
        el.classList.add(ok ? 'ok' : 'ng');
        haptic('light');
        onMark(ok);
        if (!ok) later(drop, FUDA.showMs);
      }, wait);
      return performance.now() + wait + FUDA.showMs;
    },
    clear: hide,
    place,   // 画面の大きさが変わったとき
    state: () => state,
  };
}
