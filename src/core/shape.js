// セーブの形の表を書く道具。clean(形, 中身) は「既定の値に、よい値だけを重ねる」
// NaN・Infinity・マイナス（範囲の外）・型ちがい・知らない項目は既定の値に。こわれた値でもゲームが止まらない
export const int = (min, max, def = min) => ({ k: 'int', clean: (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.trunc(v))) : def) });
export const num = (min, max, def = min) => ({ k: 'num', clean: (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def) });
export const bool = (def = false) => ({ k: 'bool', clean: (v) => (typeof v === 'boolean' ? v : def) });
// 字。choices を書いたら、その中のどれかだけ
export const str = (maxLen, def = '', choices = null) => ({ k: 'str', clean: (v) => {
  if (typeof v !== 'string') return def;
  if (choices) return choices.includes(v) ? v : def;
  return v.slice(0, maxLen);
} });
// 並び（中身はどれも item の形）。長すぎたら頭から maxLen まで
export const list = (item, maxLen) => ({ k: 'list', clean: (v) => (Array.isArray(v) ? v.slice(0, maxLen).map((x) => cleanAny(item, x)) : []) });
// 名前 → 値（名前は英数字・_・- だけ・64字まで）。多すぎたら新しい方から maxKeys まで残す
export const map = (item, maxKeys) => ({ k: 'map', clean: (v) => {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  const keys = Object.keys(v).filter((key) => /^[\w-]{1,64}$/.test(key)).slice(-maxKeys);
  for (const key of keys) out[key] = cleanAny(item, v[key]);
  return out;
} });

function cleanAny(shape, v) {
  if (shape && typeof shape.clean === 'function') return shape.clean(v);
  if (shape && typeof shape === 'object') return clean(shape, v);
  throw new Error('形の表が読めない');
}

// 形（入れ子のオブジェクトでよい）にそって、中身をそろえる。返すのは新しいオブジェクト
export function clean(shape, raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const key of Object.keys(shape)) out[key] = cleanAny(shape[key], src[key]);
  return out;
}

// 既定の値だけのもの（はじめて遊ぶ人・最初から）
export function fresh(shape) { return clean(shape, undefined); }
