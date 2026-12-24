// QR コード（game/qr.js）の 点検：決まった 形・中身を 読みもどせる こと・見本との つき合わせ
// 見本＝12/22 に べつの 道具で 確かめた 形の 指紋（zxing で ぜんぶ 読めた・うめ草の ない 4つは segno の 出す 形と 1マスも ちがわない）
// npm test（world-reroll の tools/qrCheck.mjs と同じ）
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { qrMatrix, qrSvg } from '../src/game/qr.js';

const rep = (c, n) => c.repeat(n);
const KNOWN = [['A', 1, 3, 'bc9009ae87ca68f1'], ['HELLO WORLD', 1, 4, '2d21897bf5a7ac60'], ['https://reroll-api.juice-juice-0402.workers.dev/?room=AB3DE', 4, 0, '9394a4573786ceff'],
  [rep('x', 14), 1, 0, 'ca4e5f8669011ed0'], [rep('w', 62), 4, 4, 'eecf285ff8c4a578'], [rep('q', 63), 5, 4, '2f4b75e2ac2eea5b'], ['ペンギン?room=AAAAA', 2, 3, '6923d9505e99bbd1'], [rep('m', 106), 6, 1, 'f8a4ec7516e69774']];
const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4], DATA = [0, 16, 28, 44, 64, 86, 108];

// 読む 側の 決まりで 中身を 読みもどす（作る 側と べつに 書いた：決まった 形を よけて 右下から・マスクを 外す・かたまりを ほどく）
function read(m) {
  const n = m.length, v = (n - 17) / 4, fn = Array.from({ length: n }, () => new Uint8Array(n)), mark = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) fn[y][x] = 1; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
  if (v > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(n - 7 + dx, n - 7 + dy);
  for (let i = 0; i < n; i++) { mark(i, 6); mark(6, i); }
  for (let i = 0; i < 9; i++) { mark(i, 8); mark(8, i); }
  for (let i = 0; i < 8; i++) { mark(n - 1 - i, 8); mark(8, n - 1 - i); }
  // 形式の 15ビット（左上の まわり）→ マスクの 番号
  let f = 0; const fmt = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  fmt.forEach(([x, y], i) => { f |= m[y][x] << i; });
  f ^= 0x5412; const mask = f >> 10 & 7; assert.equal(f >> 13, 0, '誤り訂正の 段は M');
  const bits = []; let up = true;
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++) { const y = up ? n - 1 - i : i; for (const xx of [x, x - 1]) if (!fn[y][xx]) bits.push(m[y][xx] ^ (MASK[mask](xx, y) ? 1 : 0)); }
    up = !up;
  }
  const words = []; for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  const nb = BLOCKS[v], size = DATA[v] / nb, data = [];
  for (let b = 0; b < nb; b++) for (let i = 0; i < size; i++) data.push(words[i * nb + b]);
  const all = data.flatMap(w => [7, 6, 5, 4, 3, 2, 1, 0].map(i => w >> i & 1)), num = (at, k) => all.slice(at, at + k).reduce((a, b) => a << 1 | b, 0);
  assert.equal(num(0, 4), 4, 'バイトの 文字');
  const len = num(4, 8), bytes = []; for (let i = 0; i < len; i++) bytes.push(num(12 + i * 8, 8));
  return { text: new TextDecoder().decode(new Uint8Array(bytes)), mask, v };
}

test('見本と 同じ 形（型番・マスク・1マスずつ）', () => {
  for (const [text, v, mask, sum] of KNOWN) {
    const m = qrMatrix(text);
    assert.deepEqual([m.v, m.mask, m.length], [v, mask, 17 + 4 * v], text.slice(0, 20));
    assert.equal(createHash('sha256').update(m.map(r => r.join('')).join('\n')).digest('hex').slice(0, 16), sum, text.slice(0, 20));
  }
});
test('1〜106文字 ぜんぶ 読みもどせる・目玉と 点線が 決まりどおり', () => {
  for (let len = 1; len <= 106; len++) {
    const text = Array.from({ length: len }, (_, i) => 'https://a.b/?room=AZ09-_~%'[(i * 7 + len) % 26]).join(''), m = qrMatrix(text), n = m.length, got = read(m);
    assert.equal(got.text, text); assert.equal(got.mask, m.mask);
    for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      assert.equal(m[y].slice(x, x + 7).join(''), '1111111'); assert.equal(m[y + 3].slice(x, x + 7).join(''), '1011101'); assert.equal(m[y + 1].slice(x, x + 7).join(''), '1000001');
    }
    for (let i = 8; i < n - 8; i++) { assert.equal(m[6][i], +(i % 2 === 0)); assert.equal(m[i][6], +(i % 2 === 0)); }
    assert.equal(m[n - 8][8], 1);
    assert.ok(m.every(r => r.length === n && r.every(d => d === 0 || d === 1)));
  }
});
test('入らない 長さは null・SVG は 白い ふち 4マスつき', () => {
  assert.equal(qrMatrix(rep('n', 107)), null); assert.equal(qrSvg(rep('n', 107)), '');
  const svg = qrSvg('https://reroll-api.juice-juice-0402.workers.dev/?room=AB3DE');
  assert.match(svg, /^<svg viewBox="0 0 41 41"/); assert.match(svg, /<rect width="41" height="41" fill="#fff"\/>/); assert.ok(svg.includes('M4 4h1v1h-1z'));
});
