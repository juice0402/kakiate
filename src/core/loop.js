// ゲームの時間。1こま 1/60 秒で進める（同じ操作なら同じ結果）。1回に進めるのは 0.1 秒まで＝もどったときに大きく飛ばない
// 隠れたら main.js が pause・もどったら resume。#shot（スクショ）は freeze で止める。step(n) は道具とテストが n こま進める
import { safe } from './log.js';

const STEP = 1 / 60;
const ticks = [], draws = [];
const st = { on: false, paused: false, frozen: false, acc: 0, last: 0, time: 0, fps: 0, fpsT: 0, fpsN: 0 };

export function onTick(fn) { ticks.push(fn); }
export function onDraw(fn) { draws.push(fn); }

function tick() {
  st.time += STEP;
  for (const f of ticks) safe(() => f(STEP), 'tick');
}
function draw() { for (const f of draws) safe(f, 'draw'); }

function frame(t) {
  requestAnimationFrame(frame);
  const dt = st.last ? Math.min((t - st.last) / 1000, 0.1) : 0;
  st.last = t;
  st.fpsN++;
  if (t - st.fpsT >= 1000) { st.fps = Math.round((st.fpsN * 1000) / (t - st.fpsT)); st.fpsN = 0; st.fpsT = t; }
  if (!st.paused && !st.frozen) {
    st.acc += dt;
    let n = 0;
    while (st.acc >= STEP && n < 6) { tick(); st.acc -= STEP; n++; }
    if (n === 6) st.acc = 0;
  }
  draw();
}

export function start() {
  if (st.on) return;
  st.on = true; st.last = 0;
  requestAnimationFrame(frame);
}
export function pause() { st.paused = true; }
export function resume() { st.paused = false; st.last = 0; st.acc = 0; }
export function freeze(on) { st.frozen = !!on; }
export function step(n = 1) { for (let i = 0; i < n; i++) tick(); draw(); }
export function fps() { return st.fps; }
export function time() { return st.time; }
