// 案内（チュートリアル）。画面をふさがない：さす所を光る枠でかこみ、ふきだしを出すだけ（ほかの所も押せる）
// 位置合わせは毎こま（エラーでも止まらない）。target は要素か、{ left, top, width, height }（画面の中の位置）を返す関数
import { onDraw } from './loop.js';

let cur = null, ring = null, bubble = null;

function ensure() {
  if (ring) return;
  ring = document.createElement('div'); ring.className = 'guide-ring'; ring.hidden = true;
  bubble = document.createElement('div'); bubble.className = 'guide-bubble'; bubble.hidden = true;
  document.body.append(ring, bubble);
}

export function point(target, text) {
  ensure();
  cur = { target, text };
  bubble.textContent = text;
}
export function clearGuide() {
  cur = null;
  if (ring) { ring.hidden = true; bubble.hidden = true; }
}
export function guiding() { return cur !== null; }

onDraw(() => {
  if (!cur) return;
  const t = typeof cur.target === 'function' ? cur.target() : cur.target;
  const r = t && (t.getBoundingClientRect ? (t.isConnected ? t.getBoundingClientRect() : null) : t);
  if (!r || !r.width) { ring.hidden = true; bubble.hidden = true; return; }
  const pad = 6;
  Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  ring.hidden = false; bubble.hidden = false;
  const bw = bubble.offsetWidth, bh = bubble.offsetHeight, W = innerWidth;
  const above = r.top - bh - 14 > 40;
  const x = Math.max(8, Math.min(W - bw - 8, r.left + r.width / 2 - bw / 2));
  const y = above ? r.top - bh - 14 : r.top + r.height + 14;
  bubble.style.left = `${x}px`; bubble.style.top = `${y}px`;
});
