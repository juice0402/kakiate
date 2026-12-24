// QR コードを作る（計算だけ・外の部品なし）：バイトの文字・誤り訂正 M・型番 1〜6（106文字まで）。待合の招待（src/game/wait.js）
// qrMatrix(文字) → 0／1 の行のならび（.v 型番・.mask えらんだマスク）・入らなければ null。qrSvg(文字) → SVG の文字（白いふち4マスつき）
// あそび工房の world-reroll の game/qr.js と同じ物。点検は tests/qr.test.mjs（読みもどしと、べつの道具で確かめた見本とのつき合わせ）
const TOTAL = [0, 26, 44, 70, 100, 134, 172], EC = [0, 10, 16, 26, 18, 24, 16], BLOCKS = [0, 1, 1, 1, 2, 2, 4];   // 型番ごと：ぜんぶの 語・1かたまりの 訂正の 語・かたまりの 数
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
// 誤り訂正の n語（リード・ソロモン）
function rs(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); } g = next; }
  const r = new Array(n).fill(0);
  for (const d of data) { const f = d ^ r.shift(); r.push(0); for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], f); }
  return r;
}
const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
// 形式の 15ビット（誤り訂正 M＝00 と マスクの 番号）
function format(mask) { let r = mask << 10; for (let i = 14; i >= 10; i--) if (r >> i & 1) r ^= 0x537 << (i - 10); return ((mask << 10) | r) ^ 0x5412; }
// 読みにくさの 点（小さい ほど よい）：同じ 色の ならび・2×2・目玉に 似た 形・黒の 割合
function penalty(m) {
  const n = m.length; let p = 0, dark = 0;
  const lines = [];
  for (let i = 0; i < n; i++) { let row = '', col = ''; for (let j = 0; j < n; j++) { row += m[i][j]; col += m[j][i]; dark += m[i][j]; } lines.push(row, col); }
  for (const s of lines) {
    for (const run of s.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  return p + Math.floor(Math.abs(dark * 20 / (n * n) - 10)) * 10;
}

export function qrMatrix(text) {
  const bytes = typeof TextEncoder === 'undefined' ? [...unescape(encodeURIComponent(text))].map(c => c.charCodeAt(0)) : [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 6 && bytes.length > TOTAL[v] - EC[v] * BLOCKS[v] - 2) v++;
  if (v > 6) return null;
  // 中身：種類 0100・長さ 8ビット・文字・おわり・うめ草
  const D = TOTAL[v] - EC[v] * BLOCKS[v], bits = [], push = (val, k) => { for (let i = k - 1; i >= 0; i--) bits.push(val >> i & 1); };
  push(4, 4); push(bytes.length, 8); for (const b of bytes) push(b, 8);
  push(0, Math.min(4, D * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b, 0));
  for (let i = 0; data.length < D; i++) data.push(i % 2 ? 0x11 : 0xec);
  // かたまりごとに 訂正の 語を 作り、たがいちがいに ならべる
  const size = D / BLOCKS[v], blocks = [], ecs = [], code = [];
  for (let b = 0; b < BLOCKS[v]; b++) { const part = data.slice(b * size, (b + 1) * size); blocks.push(part); ecs.push(rs(part, EC[v])); }
  for (let i = 0; i < size; i++) for (const b of blocks) code.push(b[i]);
  for (let i = 0; i < EC[v]; i++) for (const e of ecs) code.push(e[i]);
  // 決まった 形（目玉 3つ・小さい 目印・点線・形式の 場所）
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => new Array(n).fill(0)), fn = Array.from({ length: n }, () => new Uint8Array(n));
  const set = (x, y, d) => { m[y][x] = d ? 1 : 0; fn[y][x] = 1; }, ring = (dx, dy) => Math.max(Math.abs(dx), Math.abs(dy));
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy; if (x >= 0 && y >= 0 && x < n && y < n) set(x, y, ring(dx, dy) !== 2 && ring(dx, dy) !== 4);
  }
  if (v > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(n - 7 + dx, n - 7 + dy, ring(dx, dy) !== 1);
  for (let i = 8; i < n - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  for (let i = 0; i < 9; i++) { if (!fn[8][i]) set(i, 8, 0); if (!fn[i][8]) set(8, i, 0); }
  for (let i = 0; i < 8; i++) { set(n - 1 - i, 8, 0); set(8, n - 1 - i, i === 7); }   // 左下の いちばん 上は いつも 黒
  // 中身を 右下から 2列ずつ、上下に 折り返して 置く（たての 点線の 列は とばす）
  const out = []; for (const c of code) for (let i = 7; i >= 0; i--) out.push(c >> i & 1);
  let k = 0, up = true;
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let i = 0; i < n; i++) { const y = up ? n - 1 - i : i; for (const xx of [x, x - 1]) if (!fn[y][xx]) m[y][xx] = k < out.length ? out[k++] : 0; }
    up = !up;
  }
  // 8つの マスクを ためして、いちばん 読みやすい 物を えらぶ
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const t = m.map((row, y) => row.map((d, x) => fn[y][x] ? d : d ^ (MASK[mask](x, y) ? 1 : 0))), f = format(mask), bit = i => f >> i & 1;
    for (let i = 0; i <= 5; i++) t[i][8] = bit(i);
    t[7][8] = bit(6); t[8][8] = bit(7); t[8][7] = bit(8);
    for (let i = 9; i < 15; i++) t[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) t[8][n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) t[n - 15 + i][8] = bit(i);
    const p = penalty(t);
    if (!best || p < best.p) best = { p, t, mask };
  }
  return Object.assign(best.t, { v, mask: best.mask });
}

export function qrSvg(text, quiet = 4) {
  const m = qrMatrix(text); if (!m) return '';
  const n = m.length, s = n + quiet * 2; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  return `<svg viewBox="0 0 ${s} ${s}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
