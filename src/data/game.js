// ゲームの数字（きまりの数字は src/rules/match.js の RULE・通信は src/data/net.js・字は src/data/lang/）
// ペンの色：0 黒・1 赤・2 青・3 緑・4 黄・5 消しゴム（白でぬる）。番号は通信でも使う＝順番を変えない
export const PEN = { colors: ['#20264a', '#ff496c', '#3f7dff', '#14b78b', '#ffb522', '#ffffff'], width: 6, eraser: 24, minMove: 3 };
// ひとり練習：見本の絵は2秒ごとに少しずつ出る（steps 回でできあがり）
export const SOLO = { stepMs: 2000, steps: 6 };
// 幕：セットのはじめの10秒、相手の側（上）を赤い幕でかくす（まず下に描くと分かるように・見た目だけ＝きまりではない）
export const STAGE = { curtainMs: 10000 };
