// 描く所：線の入れ物と canvas。線は [色, x, y, x, y, …]（480×300 の整数＝きまりと同じ形）
// 指の追従：pointer の間の点（getCoalescedEvents）もぜんぶ使い、足した線分だけを その場で描く（毎回ぜんぶ描きなおさない）
import { RULE, inkOf } from '../rules/match.js';
import { PEN } from '../data/game.js';
import { fitCanvas } from '../core/screen.js';

// 画面が隠れた・ほかへ行った・向きが変わった：描きかけの指をはなす（もどったあと、押していないのに線がつながらないように）
export function onLetGo(fn) {
  document.addEventListener('visibilitychange', () => { if (document.hidden) fn(); });
  for (const ev of ['pagehide', 'blur', 'orientationchange']) window.addEventListener(ev, fn);
}

function pen(cx, c) {
  cx.strokeStyle = PEN.colors[c] || PEN.colors[0];
  cx.lineWidth = c === RULE.colors - 1 ? PEN.eraser : PEN.width;
  cx.lineCap = 'round'; cx.lineJoin = 'round';
}

// canvas を w×h（CSS の大きさ）に合わせて、線をぜんぶ描く
export function showArt(cv, lines, w, h) {
  const k = fitCanvas(cv, w, h) * (w / RULE.W);
  const cx = cv.getContext('2d');
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.clearRect(0, 0, cv.width, cv.height);
  cx.setTransform(k, 0, 0, k, 0, 0);
  for (const l of lines) {
    pen(cx, l[0]);
    cx.beginPath();
    cx.moveTo(l[1], l[2]);
    for (let i = 1; i < l.length; i += 2) cx.lineTo(l[i], l[i + 1]);
    cx.stroke();
  }
  return k;
}

// 箱（幅 bw・高さ bh）に 8:5 で入る大きさ
export function fitBox(bw, bh) {
  const w = Math.max(40, Math.floor(Math.min(bw, bh * RULE.W / RULE.H)));
  return [w, Math.floor(w * RULE.H / RULE.W)];
}

export function makePad(cv, { onChange = () => {}, onFull = () => {} } = {}) {
  const s = { lines: [], color: 0, active: null, ink: 0, nums: 0, on: false, w: 80, h: 50, k: 1 };
  const cx = cv.getContext('2d');
  const redraw = () => { s.k = showArt(cv, s.lines, s.w, s.h); };
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
  const at = (e, r) => [clamp((e.clientX - r.left) / r.width * RULE.W, RULE.W), clamp((e.clientY - r.top) / r.height * RULE.H, RULE.H)];
  const seg = (c, x0, y0, x1, y1) => {
    cx.setTransform(s.k, 0, 0, s.k, 0, 0);
    pen(cx, c);
    cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke();
  };
  const stop = () => { s.active = null; };

  cv.addEventListener('pointerdown', (e) => {
    if (!s.on || s.active !== null || e.button > 0) return;
    if (s.nums + 3 > RULE.maxNums || s.lines.length >= RULE.maxLines) { onFull(); return; }
    e.preventDefault();
    s.rect = cv.getBoundingClientRect();   // 紙の位置は、線1本の間おぼえておく（動くたびに はからない。大きさが変わったら はかりなおす）
    const [x, y] = at(e, s.rect);
    s.active = e.pointerId;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 指がもう はなれた */ }
    s.lines.push([s.color, x, y]);
    s.nums += 3; if (s.color !== RULE.colors - 1) s.ink += RULE.inkLine;   // 消しゴムは描いた量に数えない
    seg(s.color, x, y, x, y);
    onChange();
  });
  cv.addEventListener('pointermove', (e) => {
    if (s.active !== e.pointerId) return;
    const l = s.lines[s.lines.length - 1];
    if (!l) return;
    const r = s.rect || (s.rect = cv.getBoundingClientRect());
    const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
    let moved = false;
    for (const ev of (evs.length ? evs : [e])) {
      const [x, y] = at(ev, r), px = l[l.length - 2], py = l[l.length - 1];
      const d = Math.hypot(x - px, y - py);
      if (d < PEN.minMove) continue;
      if (s.nums + 2 > RULE.maxNums) { onFull(); stop(); break; }
      l.push(x, y); s.nums += 2; if (l[0] !== RULE.colors - 1) s.ink += d; moved = true;
      seg(l[0], px, py, x, y);
    }
    if (moved) onChange();
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(ev, (e) => { if (s.active === e.pointerId) stop(); });
  onLetGo(stop);

  return {
    lines: () => s.lines,
    ink: () => s.ink,
    color: () => s.color,
    setColor(c) { s.color = c; },
    enable(on) { s.on = !!on; if (!on) stop(); },
    release: stop,
    undo() { stop(); if (s.lines.pop()) { s.nums = s.lines.reduce((n, l) => n + l.length, 0); s.ink = Math.max(0, inkOf(s.lines)); redraw(); onChange(); } },
    clear() { stop(); if (s.lines.length) { s.lines = []; s.nums = 0; s.ink = 0; redraw(); onChange(); } },
    set(lines) { stop(); s.lines = lines.map((l) => l.slice()); s.nums = s.lines.reduce((n, l) => n + l.length, 0); s.ink = Math.max(0, inkOf(s.lines)); redraw(); },
    size(w, h) { s.w = w; s.h = h; s.rect = null; redraw(); },
  };
}
