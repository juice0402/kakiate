// 線はポインターイベントで直接描画する。自動更新は実時間を読むUIだけ。
// 手動のstepは従来通り1/60秒。ゲームの制限時間と同期は実時間のまま。
import { safe } from './log.js';

const STEP = 1 / 60;
const ticks = [], draws = [];
const st = { on: false, paused: false, frozen: false, delay: 0, timer: null, last: 0, time: 0, fps: 0, fpsT: 0, fpsN: 0 };

export function onTick(fn) { ticks.push(fn); }
export function onDraw(fn) { draws.push(fn); }

function tick(dt = STEP) {
  st.time += dt;
  for (const f of ticks) safe(() => f(dt), 'tick');
}
function draw() { for (const f of draws) safe(f, 'draw'); }

function schedule() {
  if (!st.on || st.paused || st.frozen || !st.delay || st.timer !== null) return;
  st.timer = setTimeout(frame, st.delay);
}

function frame() {
  st.timer = null;
  const t = performance.now();
  const dt = Math.min((t - st.last) / 1000, 0.1);
  st.last = t;
  st.fpsN++;
  if (t - st.fpsT >= 1000) {
    st.fps = Math.round(st.fpsN * 1000 / (t - st.fpsT));
    st.fpsN = 0; st.fpsT = t;
  }
  tick(dt);
  draw();
  schedule();
}

function reset() {
  if (st.timer !== null) clearTimeout(st.timer);
  st.timer = null;
  st.last = st.fpsT = performance.now();
  st.fps = st.fpsN = 0;
  schedule();
}

// 画面切り替えの途中で呼ばれても、次の更新は1件だけ予約する。
export function setIntervalMs(ms) { st.delay = ms; reset(); }
export function start() { if (!st.on) { st.on = true; reset(); } }
export function pause() { st.paused = true; reset(); }
export function resume() { st.paused = false; reset(); }
export function freeze(on) { st.frozen = !!on; reset(); }
export function step(n = 1) { for (let i = 0; i < n; i++) tick(); draw(); }
export function fps() { return st.fps; }
export function time() { return st.time; }
