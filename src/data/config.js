// ゲームの設定（ひな形の部品がここを見る）。新しいゲームは id と name を tools/new-game.mjs が入れかえる
export const CONFIG = {
  id: 'kakiate',            // 記号（英小文字・数字）。セーブのキーの頭（<id>.v<版>）
  name: 'ギスるバトル',        // ゲームの名前
  search: 'ギスるバトルの試しのページ。2人で同時に絵を描いて、相手の絵が何かを字で当てる「お絵描きバトル」と、線を引いてパックをはね返す「お絵描きホッケー」の対戦ゲーム。スマホを縦に持って指で描く。このページではひとり練習が遊べる。',   // 試しのページの説明（tools/build.mjs --artifact）
  saveVersion: 1,            // セーブの版。形を変えたら1つ上げて src/data/save-migrate.js に移しかえを足す
  orientation: 'portrait',   // 'portrait'（縦）・'landscape'（横）・'both'
  input: ['tap'],            // 使う操作：'tap'（いつも）・'stick'（左下のスティック）・'swipe'
  tapGlow: true,             // タップした所をうすく光らせる
  exit: 'single',            // 出口：'single'（index.html 1つ）・'assets'（index.html＋assets/。3MBをこえそうなとき）
  css: ['src/core/base.css', 'src/game/game.css', 'src/mobile.css', 'src/game/room.css'],   // ビルドがこの順に <style> へ入れる
  start: 'title',            // はじめの場面
  maxWidth: 520,             // 縦のゲームの列の幅の上限（iPad・横で まん中に置く）
  offlineMaxHours: 8,        // 留守の間のごほうびの上限（時間）
  buttonGapMs: 350,          // 同じボタンを受けない間
  afterChangeMs: 250,        // 画面を切りかえたあと、ボタンを受けない間
  busyTimeoutMs: 5000,       // 処理中の印が自動でほどけるまで
  maxCoin: 999999999,        // お金の上限
  grantMax: 10000,           // ずっと1回だけのごほうびの印の上限（wallet.grant。届いたら新しい id は受けない）
  runKeep: 50,               // 1回の遊びの結果の印を残す数（wallet.grantRun）
};
