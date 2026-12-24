// 合鍵や IP を、もとにもどせない短い字にする（SHA-256 の頭 12バイト）
export async function hash(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
