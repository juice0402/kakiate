// ゲームの数字（きまりの数字は src/rules/match.js の RULE・通信は src/data/net.js・字は src/data/lang/）
// ペンの色：0 黒・1 赤・2 青・3 緑・4 黄・5 消しゴム（白でぬる）。番号は通信でも使う＝順番を変えない
export const PEN = { colors: ['#20264a', '#ff496c', '#3f7dff', '#14b78b', '#ffb522', '#ffffff'], width: 6, eraser: 24, minMove: 3 };
// ひとり練習：見本の絵は2秒ごとに少しずつ出る（steps 回でできあがり）。delayMs＝描きはじめるまで（幕が開いたあとも、できあがっていく所が見えるように＝本番の「少しずつ届く」感じ）
export const SOLO = { stepMs: 2000, steps: 6, delayMs: 4000 };
// 幕：セットのはじめの10秒、相手の側（上）を赤い幕でかくす（まず下に描くと分かるように・見た目だけ＝きまりではない）
// 利用規約とプライバシーポリシーのページ（ios-kobo の GitHub Pages・元の文は docs/kobo/online.json）。ver＝文を大きく変えたら上げる（もう一度「同意して始める」を出す）
export const LEGAL = { ver: 1, terms: 'https://juice0402.github.io/ios-kobo/kakiate/terms.html', privacy: 'https://juice0402.github.io/ios-kobo/kakiate/privacy.html' };
export const STAGE = { curtainMs: 10000 };
// App Store のお店（アプリ版）：ウェブ版を iPhone・iPad で開いた人に、ホームの右上の小さい札で知らせる（src/game/index.js の storeChip・アプリの中では出さない）
// open＝お店のページが開けるようになったら true にする（リリースのあと・RELEASES.md に版を足す）。それまでは出さない。見た目の確かめは `?store=ask`
export const STORE = { url: 'https://apps.apple.com/jp/app/id6852297286', open: false };
// 答えの札（見た目だけ）：side・top＝箱のはしからの場所（%）・tilt＝かたむき（度）・font＝字の大きさ［小さい・大きい・絵の幅にかける数］・markMs＝たたきつけてから ○✕ がのるまで・showMs＝印を見せる間・waitMs＝返事を待つ間・outMs＝落ちる動き
// FUDA_MINE＝相手の答えの札（自分の紙に出る）：描くじゃまにならないように、小さく・四すみのどこかに
export const FUDA_MINE = { side: [1, 5], top: [2, 6], tilt: [4, 13], font: [14, 22, 0.046], corners: 4, markMs: 340, showMs: 950, waitMs: 2600, outMs: 280 };
export const FUDA = { shake: true, side: [3, 14], top: [13, 25], tilt: [5, 15], font: [19, 30, 0.062], markMs: 340, showMs: 950, waitMs: 2600, outMs: 280 };
