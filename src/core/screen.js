// 画面：大きさ・向き・セーフエリア・拡大しない・「縦にしてね」の札
// - CSS 変数：--vh・--vw（いまの大きさ）・--maxw（縦のゲームの列の幅）。セーフエリアは base.css の --sa-t など
// - html の印：is-portrait / is-landscape・is-phone / is-tablet・is-app（App Store のアプリの中）
// - 大きさが変わったら1回だけ並べなおす（resize・orientationchange・visualViewport をまとめる）
// - キーボードで向きを変えない（12/27 iPhone のブラウザ：キーボードでページの高さが幅より小さくなり、「縦にしてね」の札が出て打てなかった）：
//   ① 字を打つ欄（どの欄でも）にいる間は高さを止める。欄から欄へ移っただけなら止めたまま
//   ② 指でさわる端末は、高さだけが ちぢんでも縦のまま（回すと幅が変わるので、そのときに決めなおす）。確かめは python3 tests/muki.py
//   ③ スマホは、端末そのものの向き（screen.orientation・window.orientation）が縦なら、ページが横長に見えても縦（幅まで変わる端末でも札を出さない）
import { CONFIG } from '../data/config.js';
import { safe } from './log.js';

export const info = { w: 0, h: 0, portrait: true, phone: true, inApp: false };
const fns = [];
let queued = false, holdHeight = false, release = 0;

// 字を打つ欄（キーボードが出る物）
const isField = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable
  || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|file|color|image|hidden)$/.test(el.type)));
const touch = () => (navigator.maxTouchPoints || 0) > 0;
// スマホ（画面そのものの短い辺が 600 より小さい・指でさわる）が、いま縦に持たれているか。分からない端末は false（ページの形で決める）
function heldTall() {
  try {
    if (!touch() || Math.min(screen.width, screen.height) >= 600) return false;
    const so = screen.orientation && screen.orientation.type;
    if (typeof so === 'string') return so.indexOf('portrait') === 0;
    if (typeof window.orientation === 'number') return window.orientation % 180 === 0;
  } catch (e) { /* 聞けない端末 */ }
  return false;
}

function measure() {
  const w = innerWidth, h = innerHeight, root = document.documentElement;
  // 縦か横か：幅が同じまま 高さだけが ちぢんだ（キーボード・ツールバー）なら、縦のまま。高さが幅より大きければ いつでも縦
  const portrait = h >= w || (w === info.w && info.portrait && touch()) || heldTall();
  Object.assign(info, { w, h, portrait, phone: Math.min(w, h) < 600, inApp: window.APP_PLATFORM === 'ios' });
  root.style.setProperty('--vh', `${h}px`);
  root.style.setProperty('--vw', `${w}px`);
  root.classList.toggle('is-portrait', info.portrait);
  root.classList.toggle('is-landscape', !info.portrait);
  root.classList.toggle('is-short', h <= 740);
  root.classList.toggle('is-phone', info.phone);
  root.classList.toggle('is-tablet', !info.phone);
  root.classList.toggle('is-app', info.inApp);
  // ウェブでスマホの向きがちがうときだけ札（アプリは向きを固定・iPad はどちらでも遊べる形にする）
  const want = CONFIG.orientation;
  const wrong = want !== 'both' && info.phone && !info.inApp && (want === 'portrait' ? !info.portrait : info.portrait);
  const rot = document.getElementById('rotate');
  if (rot) rot.hidden = !wrong;
}

function queue() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    // 字の欄にいる間はキーボードやツールバーで高さを変えない。幅が変わる回転や分割表示は反映。
    // 欄が、出た知らせ（focusout）なしで消えた・使えなくなったときは、ここで止めるのをやめる
    if (holdHeight && !release && !isField(document.activeElement)) holdHeight = false;
    if (innerWidth === info.w && (innerHeight === info.h || holdHeight)) return;
    measure();
    for (const f of fns) safe(() => f(info), 'resize');
  });
}

export function onResize(fn) { fns.push(fn); }

export function initScreen() {
  // 字の欄（答えの欄2つ・招待コードなど どれでも）にいる間は、高さを止める
  document.addEventListener('focusin', (e) => {
    if (!isField(e.target)) return;
    clearTimeout(release); release = 0;
    holdHeight = true;
  });
  document.addEventListener('focusout', (e) => {
    if (!isField(e.target)) return;
    clearTimeout(release);
    // 閉じるアニメーションや、かな変換で一瞬だけフォーカスが外れる場合を待つ。その間に ほかの欄へ移っていたら、止めたまま
    release = setTimeout(() => {
      release = 0;
      if (isField(document.activeElement)) return;
      holdHeight = false; queue();
    }, 500);
  });
  // 列の幅は rem で（iPad は字といっしょに少し広く）
  document.documentElement.style.setProperty('--maxw', CONFIG.maxWidth ? `${CONFIG.maxWidth / 16}rem` : 'none');
  measure();
  addEventListener('resize', queue);
  addEventListener('orientationchange', queue);
  // ソフトキーボードで見える範囲だけ変わる間はキャンバスを描き直さない。
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => {
    if (innerWidth !== info.w || innerHeight !== info.h) queue();
  });
  // 拡大しない（ダブルタップ・ピンチ・iOS のジェスチャー）・長押しのメニューを出さない
  const stop = (e) => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
  document.addEventListener('contextmenu', stop);
  document.addEventListener('touchmove', (e) => { if (e.scale !== undefined && e.scale !== 1) e.preventDefault(); }, { passive: false });
}

// canvas を端末の倍率（2まで）に合わせる。返すのは倍率（描くときに ctx.setTransform(k, 0, 0, k, 0, 0)）
export function fitCanvas(cv, w, h) {
  const k = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  return k;
}

export function reducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
