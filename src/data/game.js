// ゲームの数字（きまりの数字は src/rules/match.js の RULE・通信は src/data/net.js・字は src/data/lang/）
// ペンの色：0 黒・1 赤・2 青・3 緑・4 黄・5 消しゴム（白でぬる）。番号は通信でも使う＝順番を変えない
export const PEN = { colors: ['#20264a', '#ff496c', '#3f7dff', '#14b78b', '#ffb522', '#ffffff'], width: 6, eraser: 24, minMove: 3 };
// ひとり練習：見本の絵は5秒ごとに少しずつ出る（steps 回でできあがり）
export const SOLO = { stepMs: 5000, steps: 4 };
// 途中結果などで、残りの秒が小さいときに字を目立たせる
export const HURRY_SEC = 10;
