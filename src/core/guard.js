// 連打の守り（UI のボタン用。遊ぶ所のタップ＝クリッカーの連打は止めない）
// - act(ボタン, 中身)：中身が終わるまで受けない・同じボタンは buttonGapMs 受けない・切りかえ中とその直後は受けない・エラーでも finally でもどす
// - busy(名前)：処理中の印。busyTimeoutMs で自動でほどける（ほどけたら記録に1行）＝「処理中のまま止まる」を起こさない
import { CONFIG } from '../data/config.js';
import { note } from './log.js';
import { isChanging, sinceChange } from './scene.js';

const now = () => performance.now();
const busyT = new Map();

export function busy(name, on = true) {
  if (busyT.has(name)) { clearTimeout(busyT.get(name)); busyT.delete(name); }
  if (!on) return;
  const t = setTimeout(() => {
    busyT.delete(name);
    note('warn', `処理中「${name}」が ${CONFIG.busyTimeoutMs}ms でほどけた`);
  }, CONFIG.busyTimeoutMs);
  if (t && t.unref) t.unref();
  busyT.set(name, t);
}
export function isBusy(name) { return name ? busyT.has(name) : busyT.size > 0; }

// anyTime：切りかえの直後でも受ける（確かめの窓のボタンなど）
export function act(el, fn, { gap = CONFIG.buttonGapMs, anyTime = false } = {}) {
  let last = -1e9, acting = false;
  const handler = async (ev) => {
    const t = now();
    if (acting || el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (t - last < gap) return false;
    if (!anyTime && (isChanging() || sinceChange() < CONFIG.afterChangeMs)) return false;
    last = t; acting = true;
    el.classList.add('is-acting');
    let timer = null;
    try {
      const r = fn(ev);
      if (r && typeof r.then === 'function') {
        r.catch((e) => note('error', `ボタン：${e && e.message}`));
        await Promise.race([r, new Promise((ok) => {
          timer = setTimeout(() => { note('warn', `ボタンの処理が ${CONFIG.busyTimeoutMs}ms で終わらない`); ok(); }, CONFIG.busyTimeoutMs);
        })]);
      }
    } catch (e) {
      note('error', `ボタン：${e && e.message}`);
    } finally {
      if (timer) clearTimeout(timer);
      acting = false;
      el.classList.remove('is-acting');
    }
    return true;
  };
  el.addEventListener('click', handler);
  return handler;
}
