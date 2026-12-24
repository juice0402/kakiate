// 画面：大きさ・向き・セーフエリア・拡大しない・「縦にしてね」の札
// - CSS 変数：--vh・--vw（いまの大きさ）・--maxw（縦のゲームの列の幅）。セーフエリアは base.css の --sa-t など
// - html の印：is-portrait / is-landscape・is-phone / is-tablet・is-app（App Store のアプリの中）
// - 大きさが変わったら1回だけ並べなおす（resize・orientationchange・visualViewport をまとめる）
import { CONFIG } from '../data/config.js';
import { safe } from './log.js';

export const info = { w: 0, h: 0, portrait: true, phone: true, inApp: false };
const fns = [];
let queued = false, holdHeight = false;

function measure() {
  const w = innerWidth, h = innerHeight, root = document.documentElement;
  Object.assign(info, { w, h, portrait: h >= w, phone: Math.min(w, h) < 600, inApp: window.APP_PLATFORM === 'ios' });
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
    // 回答中はキーボードやツールバーで高さを変えない。幅が変わる回転や分割表示は反映。
    if (innerWidth === info.w && (innerHeight === info.h || holdHeight)) return;
    measure();
    for (const f of fns) safe(() => f(info), 'resize');
  });
}

export function onResize(fn) { fns.push(fn); }

export function initScreen(overlayInput) {
  if (overlayInput) {
    let release;
    overlayInput.addEventListener('focus', () => {
      clearTimeout(release);
      holdHeight = true;
    });
    overlayInput.addEventListener('blur', () => {
      // 閉じるアニメーションや、かな変換で一瞬だけフォーカスが外れる場合を待つ。
      release = setTimeout(() => { holdHeight = false; queue(); }, 500);
    });
  }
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
