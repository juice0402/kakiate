// 見本：遊ぶ場面。出てくる玉をタップしてコイン（canvas に描く・絵はコード）
// スティックとスワイプは config.js の input に書いたときだけ動く
import { CONFIG } from '../data/config.js';
import { ROUND_SEC, SPAWN_SEC, BALL, COLORS, SWIPE_COOL, STICK_SPEED, TEXT } from '../data/game.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { bindInput } from '../core/input.js';
import { fitCanvas, onResize } from '../core/screen.js';
import { makeRng, seed } from '../core/rng.js';
import { data, markDirty } from '../core/save.js';
import { se, bgm } from '../core/sound.js';
import { haptic } from '../core/app.js';
import { point, clearGuide } from '../core/guide.js';
import { ask, closeAsk } from '../core/ui.js';

export function playScene(el) {
  const field = el.querySelector('.field'), cv = field.querySelector('canvas'), cx = cv.getContext('2d');
  const hudTime = el.querySelector('[data-time]'), hudGot = el.querySelector('[data-got]');
  const stick = CONFIG.input.includes('stick');
  const s = { balls: [], fx: [], t: 0, next: 0, got: 0, runId: '', rng: makeRng(1), w: 1, h: 1, k: 1, over: true, hold: false,
    cool: 0, left: -1, me: { x: 0, y: 0, vx: 0, vy: 0 } };

  const size = () => {
    const r = field.getBoundingClientRect();
    s.w = Math.max(1, r.width); s.h = Math.max(1, r.height); s.k = fitCanvas(cv, s.w, s.h);
  };
  onResize(() => { if (!el.hidden) size(); });

  const take = (b) => {
    const n = b.gold ? BALL.gold : 1;
    s.got += n;
    s.fx.push({ x: b.x, y: b.y, age: 0, txt: `+${n}` });
    se(b.gold ? 'gold' : 'coin');
    haptic('light');
    hudGot.textContent = s.got;
    if (!data.tutorial) { data.tutorial = true; markDirty(); clearGuide(); }
  };
  const hit = (x, y) => {
    for (let i = s.balls.length - 1; i >= 0; i--) {
      const b = s.balls[i];
      if (Math.hypot(b.x - x, b.y - y) <= BALL.r + 10) { s.balls.splice(i, 1); take(b); return; }
    }
  };
  const ballRect = () => {
    const b = s.balls[0];
    if (!b) return null;
    const r = field.getBoundingClientRect();
    return { left: r.left + b.x - BALL.r, top: r.top + b.y - BALL.r, width: BALL.r * 2, height: BALL.r * 2 };
  };

  bindInput(field, {
    tap: (x, y) => { if (!s.over && !s.hold) hit(x, y); },
    swipe: () => {
      if (s.over || s.hold || s.cool > 0) return;
      s.cool = SWIPE_COOL;
      for (const b of s.balls.splice(0)) take(b);
    },
    stick: (x, y) => { s.me.vx = x; s.me.vy = y; },
  });

  // やめる：確かめの窓のあいだは時間を止める（窓は待たない＝ボタンはすぐもどる）
  act(el.querySelector('[data-quit]'), () => {
    const my = (s.asking = (s.asking || 0) + 1);   // 連打で窓を開きなおしたときは、新しい窓の答えだけ使う
    s.hold = true;
    ask(TEXT.quit, { ok: 'やめる', cancel: 'つづける' }).then((yes) => {
      if (my !== s.asking) return;
      s.hold = false;
      if (yes) go('title');
    });
  });

  const end = () => {
    s.over = true;
    clearGuide();
    se('end');
    go('result', { got: s.got, runId: s.runId });
  };

  return {
    el,
    enter() {
      size();
      Object.assign(s, { balls: [], fx: [], t: 0, next: 0.2, got: 0, over: false, hold: false, cool: 0, left: -1 });
      s.rng = makeRng(seed() + data.plays);
      s.runId = `run-${data.plays + 1}`;
      s.me.x = s.w / 2; s.me.y = s.h * 0.75; s.me.vx = 0; s.me.vy = 0;
      hudGot.textContent = '0';
      if (!data.tutorial) point(ballRect, TEXT.tutorial);
      bgm('play');
    },
    leave() { s.over = true; clearGuide(); closeAsk(); },
    tick(dt) {
      if (s.over || s.hold) return;
      s.t += dt;
      s.cool = Math.max(0, s.cool - dt);
      if (s.t >= s.next) {
        s.next += SPAWN_SEC;
        const r = BALL.r + 8;
        if (s.w > r * 2 && s.h > r * 2) s.balls.push({ x: s.rng.range(r, s.w - r), y: s.rng.range(r, s.h - r), age: 0, gold: s.rng.next() < BALL.goldRate });
      }
      for (const b of s.balls) b.age += dt;
      s.balls = s.balls.filter((b) => b.age < BALL.life);
      for (const f of s.fx) f.age += dt;
      s.fx = s.fx.filter((f) => f.age < 0.6);
      if (stick) {
        const m = s.me;
        m.x = Math.max(16, Math.min(s.w - 16, m.x + m.vx * STICK_SPEED * dt));
        m.y = Math.max(16, Math.min(s.h - 16, m.y + m.vy * STICK_SPEED * dt));
        for (let i = s.balls.length - 1; i >= 0; i--) if (Math.hypot(s.balls[i].x - m.x, s.balls[i].y - m.y) < BALL.r + 16) take(s.balls.splice(i, 1)[0]);
      }
      const left = Math.max(0, Math.ceil(ROUND_SEC - s.t));
      if (left !== s.left) { s.left = left; hudTime.textContent = left; }
      if (s.t >= ROUND_SEC) end();
    },
    draw() {
      cx.setTransform(s.k, 0, 0, s.k, 0, 0);
      cx.clearRect(0, 0, s.w, s.h);
      for (const b of s.balls) {
        const a = Math.min(1, b.age / 0.15, (BALL.life - b.age) / 0.4);
        cx.globalAlpha = Math.max(0, a);
        cx.fillStyle = b.gold ? COLORS.gold : (COLORS[data.color] || COLORS.red);
        cx.beginPath(); cx.arc(b.x, b.y, BALL.r, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = 'rgba(255,255,255,0.35)';
        cx.beginPath(); cx.arc(b.x - BALL.r * 0.35, b.y - BALL.r * 0.35, BALL.r * 0.3, 0, Math.PI * 2); cx.fill();
      }
      cx.globalAlpha = 1;
      if (stick) { cx.fillStyle = '#e8edf5'; cx.fillRect(s.me.x - 14, s.me.y - 14, 28, 28); }
      cx.font = 'bold 18px system-ui, sans-serif';
      cx.textAlign = 'center';
      for (const f of s.fx) {
        cx.globalAlpha = 1 - f.age / 0.6;
        cx.fillStyle = '#ffe28a';
        cx.fillText(f.txt, f.x, f.y - 20 - f.age * 40);
      }
      cx.globalAlpha = 1;
    },
  };
}
