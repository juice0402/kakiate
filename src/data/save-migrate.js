// セーブの移しかえ。MIGRATE[n] は「版 n の中身 → 版 n+1 の中身」
// 審査の人もふつうの人も、前の版の上から入れる。前の版のセーブで npm test（tests/fixtures/save-v<n>.json）が通ること
// 例（版を2にするとき）：
//   1: (d) => ({ ...d, wallet: { coin: d.coins || 0 } }),
export const MIGRATE = {
};
