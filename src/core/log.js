// エラーと知らせの記録（50件の輪）。ゲームは止めない。?dev=1 の道具と tools/ の道具が errors() で見る
const ring = [];

export function note(kind, msg) {
  const line = `${new Date().toISOString().slice(11, 19)} ${kind} ${String(msg).slice(0, 300)}`;
  ring.push(line);
  if (ring.length > 50) ring.shift();
  if (kind === 'error' && typeof console !== 'undefined') console.warn(line);
}

export function errors() { return ring.slice(); }

// 中でエラーが出てもゲームを止めない（毎こまの処理・案内・音など）
export function safe(fn, where) {
  try { return fn(); } catch (e) { note('error', `${where}: ${e && e.message}`); return undefined; }
}

// ページ全体のエラーをひろう（main.js が1回だけ呼ぶ）
export function catchAll() {
  addEventListener('error', (e) => note('error', `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', (e) => note('error', `promise: ${e.reason && (e.reason.message || e.reason)}`));
}
