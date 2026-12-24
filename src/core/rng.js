// 乱数（種つき）。同じ種なら同じ並び＝スクショとテストがいつも同じになる。用途ごとに makeRng で分ける
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),   // a 以上 b 以下
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

// ふつうの遊びは時刻から、#shot（スクショ）とテストは決まった種から（main.js が setSeed する）
let seedNow = (Date.now() >>> 0);
export function setSeed(n) { seedNow = n >>> 0; }
export function seed() { return seedNow; }
