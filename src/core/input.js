// 操作：タップ・スティック・スワイプを pointer（タッチ・マウス・ペン）で1つに。使うのは CONFIG.input に書いた物だけ
// - タップ：TAP_MOVE px 以内・TAP_MS 以内／スワイプ：SWIPE_MOVE px 以上・SWIPE_MS 以内で上下左右
// - スティック：左下の4分の1に指を置くと、そこが中心（STICK_R px で いっぱい）
// - 指は1本ずつ別に数える（スティックを倒しながら別の指でタップできる・クリッカーの2本指の連打も入る）。
//   UI のボタンは guard.act が守る（同じボタン・切りかえの直後は受けない）ので、2本の指で別々のボタンを押しても二重にならない
// - 指のとちゅうの切れ（pointercancel）・隠れた・向きが変わった → 押している指を全部はなした扱い（倒れたままにならない）
import { CONFIG } from '../data/config.js';
import { safe } from './log.js';

export const TAP_MOVE = 10, TAP_MS = 300, SWIPE_MOVE = 30, SWIPE_MS = 400, STICK_R = 50;

// 指をはなしたときの判定。返すのは { type: 'tap' }・{ type: 'swipe', dir }・null
export function classify(dx, dy, ms, swipe = true) {
  const d = Math.hypot(dx, dy);
  if (d <= TAP_MOVE && ms <= TAP_MS) return { type: 'tap' };
  if (swipe && d >= SWIPE_MOVE && ms <= SWIPE_MS) {
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    return { type: 'swipe', dir };
  }
  return null;
}

// スティックの向き（-1〜1）
export function stickVec(dx, dy) {
  const d = Math.hypot(dx, dy);
  if (d < 4) return { x: 0, y: 0 };
  const k = Math.min(1, d / STICK_R) / d;
  return { x: dx * k, y: dy * k };
}

const bound = new Set();
export function releaseAll() { for (const b of bound) b.release(); }

// el の上の操作を受ける。h：{ tap(x, y), swipe(dir), stick(x, y), down(x, y) }。x・y は el の中の位置（CSS の px）
export function bindInput(el, h = {}) {
  const use = new Set(CONFIG.input);
  const ptrs = new Map();
  let stickId = null, base = null, knob = null, glows = 0;
  const pos = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  const call = (name, ...a) => { if (h[name]) safe(() => h[name](...a), `input.${name}`); };

  const glow = (p) => {
    if (!CONFIG.tapGlow || glows >= 8) return;
    const g = document.createElement('i');
    g.className = 'tapglow'; g.style.left = `${p.x}px`; g.style.top = `${p.y}px`;
    el.appendChild(g); glows++;
    setTimeout(() => { g.remove(); glows--; }, 420);
  };
  const stickUi = (p) => {
    if (!base) {
      base = document.createElement('div'); base.className = 'stick';
      knob = document.createElement('div'); knob.className = 'stick-knob';
      base.appendChild(knob); el.appendChild(base);
    }
    base.hidden = !p;
    if (p) { base.style.left = `${p.x}px`; base.style.top = `${p.y}px`; knob.style.transform = 'translate(0px, 0px)'; }
  };
  const endStick = () => { if (stickId === null) return; stickId = null; stickUi(null); call('stick', 0, 0); };

  const down = (e) => {
    const p = pos(e);
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* なくてよい */ }
    if (use.has('stick') && stickId === null && p.x < p.w * 0.5 && p.y > p.h * 0.5) {
      stickId = e.pointerId; ptrs.set(e.pointerId, { x0: p.x, y0: p.y, t0: performance.now(), stick: true });
      stickUi(p);
      return;
    }
    ptrs.set(e.pointerId, { x0: p.x, y0: p.y, t0: performance.now() });
    call('down', p.x, p.y);
  };
  const move = (e) => {
    const s = ptrs.get(e.pointerId);
    if (!s || !s.stick) return;
    const p = pos(e), v = stickVec(p.x - s.x0, p.y - s.y0);
    if (knob) knob.style.transform = `translate(${v.x * STICK_R}px, ${v.y * STICK_R}px)`;
    call('stick', v.x, v.y);
  };
  const up = (e) => {
    const s = ptrs.get(e.pointerId);
    if (!s) return;
    ptrs.delete(e.pointerId);
    if (s.stick) { endStick(); return; }
    const p = pos(e), r = classify(p.x - s.x0, p.y - s.y0, performance.now() - s.t0, use.has('swipe'));
    if (r && r.type === 'tap') { glow(p); call('tap', p.x, p.y); }
    else if (r && r.type === 'swipe') call('swipe', r.dir);
  };
  const cancel = (e) => { const s = ptrs.get(e.pointerId); ptrs.delete(e.pointerId); if (s && s.stick) endStick(); };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('lostpointercapture', cancel);
  const api = {
    release() { ptrs.clear(); endStick(); },
    destroy() {
      api.release(); bound.delete(api);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
    },
  };
  bound.add(api);
  return api;
}
