// キーボードの間の画面：ブラウザまかせの「画面送り」をやめて、打つ欄がキーボードにかくれる分だけ 自分で場面を上へ送る
// - ブラウザは、打つ欄がキーボードにかくれると、見える範囲を勝手に動かす（キーボードの高さで動く量がちがう・動きすぎて 相手の絵が切れる）
// - ここでは：見える高さ（visualViewport）から、欄の下のふちがキーボードのすぐ上に出る いちばん小さい量だけ 場面を上げる（かくれないときは 0＝動かない）。
//   ブラウザが動かした分（offsetTop）は もどす。もどらなければ、その分も足して 同じ場所に見せる
const vv = window.visualViewport;
const GAP = 8;
let undoAt = -1e9;

// 動かす前の、ページの上からの場所（transform は入らない）
function topOf(el) {
  let y = 0;
  for (let e = el; e; e = e.offsetParent) y += e.offsetTop;
  return y;
}

// scene＝動かす場面・box＝キーボードの上に出したい部品（欄とボタンの行）・h＝見える高さ・top＝ブラウザが動かした量。返すのは上げた量
export function lift(scene, box, h, top = 0) {
  const a = scene.getBoundingClientRect(), b = box.getBoundingClientRect();
  const bottom = topOf(scene) + (b.bottom - a.top);   // 欄の下のふち（動かす前の場所）
  const up = Math.max(0, Math.round(bottom + GAP - h));
  // ブラウザが動かした分をもどす（0.3秒に1回まで＝ブラウザと取り合いにしない）
  if (top > 0.5 && performance.now() - undoAt > 300) { undoAt = performance.now(); try { window.scrollTo(0, 0); } catch (e) { /* もどせない所 */ } }
  const y = Math.round(top) - up;
  const tf = y ? `translateY(${y}px)` : '';
  if (scene.style.transform !== tf) scene.style.transform = tf;
  return up;
}

export function drop(scene) {
  if (scene.style.transform) scene.style.transform = '';
  if (vv && vv.offsetTop > 0.5) { try { window.scrollTo(0, 0); } catch (e) { /* もどせない所 */ } }
}

// 1つの欄を見はる（ホームの招待コードなど）：その欄にいて、見える高さが 120px より せまくなったら（キーボードが出たら）lift・出たら drop
export function pinField(input, scene, box) {
  let base = innerHeight, timer = 0, on = false;
  const fit = () => {
    if (!on) return;
    const h = vv ? vv.height : innerHeight;
    if (base - h > 120) lift(scene, box, h, vv ? vv.offsetTop : 0); else drop(scene);
  };
  input.addEventListener('focus', () => { clearTimeout(timer); if (!on) base = innerHeight; on = true; fit(); });
  input.addEventListener('blur', () => { timer = setTimeout(() => { on = false; drop(scene); }, 250); });
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
}

// 指でさわりつづける所（紙・リンク）：iOS の ルーペ（長押し・2度押しで出る拡大鏡）や えらぶ動きを出さない。pointer のイベントは そのまま届く
export function calm(el) {
  el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
}
