// 小さな知らせ（toast）と確かめの窓（ask）。window.confirm は使わない（アプリの中では出ないことがある）
import { act } from './guard.js';

let toastTimer = null;
export function toast(msg, ms = 1600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// 確かめの窓。答えは true（ok）か false。開いているときにまた呼ばれたら、前のは false で閉じる。cancel: null でボタン1つ
let pending = null, wired = false;
export function closeAsk() { close(false); }
function close(answer) {
  const el = document.getElementById('dialog');
  if (el) el.hidden = true;
  const p = pending; pending = null;
  if (p) p(answer);
}
export function ask(text, { ok = 'はい', cancel = 'やめる', danger = false } = {}) {
  const el = document.getElementById('dialog');
  if (!el) return Promise.resolve(false);
  if (!wired) {
    wired = true;
    act(el.querySelector('[data-ok]'), () => close(true), { anyTime: true });
    act(el.querySelector('[data-cancel]'), () => close(false), { anyTime: true });
  }
  close(false);
  el.querySelector('[data-text]').textContent = text;
  const b = el.querySelector('[data-ok]');
  b.textContent = ok;
  b.classList.toggle('danger', danger);
  const c = el.querySelector('[data-cancel]');
  c.hidden = cancel === null;
  c.textContent = cancel || '';
  el.hidden = false;
  return new Promise((resolve) => { pending = resolve; });
}
export function isAsking() { return pending !== null; }
