// 部屋の招待コード（5字）。読みまちがう字（0 O 1 I L）は使わない。サーバーとゲームで同じ物を使う
export const CODE_LEN = 5;
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(rand) {
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length) % CODE_CHARS.length];
  return s;
}
// 打ちまちがいを寄せる：小文字 → 大文字・O → 0 にはしない（どちらも使わない字なので消す）
export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
}
export function validCode(s) {
  return typeof s === 'string' && s.length === CODE_LEN && [...s].every((c) => CODE_CHARS.includes(c));
}
