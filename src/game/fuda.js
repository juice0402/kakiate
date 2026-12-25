// 答えの札：打った答えを、相手の絵の上に「バシッ」とたたきつけ、そのあと ○ か ✕ を上からかぶせる（見た目だけ・きまりと通信は変えない）
// 場所は毎回ちがう（左上か右上・ななめ＝右上がりも右下がりも）。まちがいの札は少しして落ちる・正解の札はセットが終わるまで残る
// 同じ部品を、相手の答えの札（自分の紙に出る・conf＝FUDA_MINE・四すみ・小さめ）にも使う
import { FUDA } from '../data/game.js';
import { se } from '../core/sound.js';
import { haptic } from '../core/app.js';

// box＝相手の絵の箱・el＝札（中に b＝字・svg＝○と✕）。onMark(ok)＝印がのった瞬間（音やひとことは呼んだ側で）
export function makeFuda(box, el, { onMark = () => {}, rand = Math.random, conf = FUDA }) {
  const text = el.querySelector('b');
  const art = box.querySelector('canvas'), base = el.className;
  let state = 'idle', slamAt = 0, timers = [], at = null;
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  let shrink = 1;
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  const between = (a, b) => a + (b - a) * rand();
  const hide = () => { stop(); state = 'idle'; el.hidden = true; el.className = base; box.classList.remove('hit'); };
  const drop = () => { stop(); state = 'out'; el.classList.add('out'); later(hide, conf.outMs); };

  // 場所は、絵（canvas）の大きさをもとに決める（箱は絵より大きいことがある＝iPad の横）
  const place = () => {
    if (!at) return;
    const x = art.offsetLeft, y = art.offsetTop, w = art.offsetWidth, h = art.offsetHeight, side = Math.round(at.side * w);
    const fs = Math.round(Math.min(conf.font[1], Math.max(conf.font[0], w * conf.font[2])) * shrink);   // 絵が大きい画面では、札も大きく（長い答えは字を小さく）
    const v = Math.max(Math.round(at.top * h), fs);   // ○ は札より大きい：絵のふちで切れないだけ はなす
    el.style.left = at.right ? 'auto' : `${x + side}px`;
    el.style.right = at.right ? `${box.clientWidth - x - w + side}px` : 'auto';
    el.style.top = at.bottom ? 'auto' : `${y + v}px`;
    el.style.bottom = at.bottom ? `${box.clientHeight - y - h + v}px` : 'auto';
    el.style.maxWidth = `${Math.round(w * 0.8)}px`;
    el.style.fontSize = `${fs}px`;
  };

  return {
    // たたきつける。返すのは、この札を見せておきたい時刻（performance.now の形）
    slam(kana) {
      hide();
      const len = [...String(kana)].length;
      shrink = len > 16 ? 0.62 : len > 10 ? 0.78 : 1;   // 長い答え（ほかの言語の2語など）は、札が絵からはみ出ないように
      el.classList.toggle('long', len > 5);                // ○ を札の長さに合わせて横にのばす
      at = { right: rand() < 0.5, bottom: conf.corners === 4 && rand() < 0.5, side: between(conf.side[0], conf.side[1]) / 100, top: between(conf.top[0], conf.top[1]) / 100 };
      place();
      el.style.setProperty('--rot', `${(rand() < 0.5 ? -1 : 1) * between(conf.tilt[0], conf.tilt[1])}deg`);
      text.textContent = kana;
      el.hidden = false;
      void el.offsetWidth;   // 動きをはじめからやり直す
      el.classList.add('in');
      if (conf.shake) box.classList.add('hit');   // 絵がすこしゆれる（自分の紙はゆらさない＝描いている線がずれる）
      state = 'wait'; slamAt = performance.now();
      se('slam'); haptic('light');
      later(() => { if (state === 'wait') drop(); }, conf.waitMs);   // 返事が来ないとき（受けとられなかった・電波）は、印なしで落とす
      return slamAt + conf.markMs + conf.showMs;
    },
    // 正誤が分かった：札が着いてから印をのせる。札がないとき（入り直しなど）は、すぐ知らせるだけ
    judge(ok) {
      if (state !== 'wait') { onMark(ok); return 0; }
      stop(); state = 'mark';
      const wait = Math.max(0, slamAt + conf.markMs - performance.now());
      later(() => {
        el.classList.add(ok ? 'ok' : 'ng');
        haptic('light');
        onMark(ok);
        if (!ok) later(drop, conf.showMs);
      }, wait);
      return performance.now() + wait + conf.showMs;
    },
    clear: hide,
    place,   // 画面の大きさが変わったとき
    state: () => state,
  };
}
