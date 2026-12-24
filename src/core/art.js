// 絵・音・字のファイル（src/data/media.js の表）を名前で引く。使うときに1枚ずつほどく（起動でぜんぶ画像にしない）
// - 出口 single：index.html の <script type="text/x-b64" id="m:名前"> を blob URL に（ほどいたら中の字は消す）
// - 出口 assets：window.__MEDIA_URL の相対パス（アプリは origin "scheme" で開くので fetch できる）
import { note } from './log.js';

const urls = new Map(), imgs = new Map();

export function hasMedia(name) {
  if (typeof document === 'undefined') return false;
  if (window.__MEDIA_URL) return !!window.__MEDIA_URL[name];
  return !!document.getElementById(`m:${name}`);
}

function blobOf(name) {
  const el = document.getElementById(`m:${name}`);
  if (!el) return null;
  const bin = atob(el.textContent.trim()), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  el.textContent = '';
  return new Blob([a], { type: el.dataset.type });
}

export function mediaUrl(name) {
  if (urls.has(name)) return urls.get(name);
  let u = null;
  try {
    if (window.__MEDIA_URL) u = window.__MEDIA_URL[name] || null;
    else { const b = blobOf(name); if (b) u = URL.createObjectURL(b); }
  } catch (e) { note('error', `絵や音をほどけない：${name}`); }
  if (!u) note('error', `絵や音がない：${name}`);
  urls.set(name, u);
  return u;
}

// 絵（なければ null。ゲームは null のときコードの絵か何も描かない）
export function img(name) {
  if (imgs.has(name)) return imgs.get(name);
  const p = new Promise((ok) => {
    const u = mediaUrl(name);
    if (!u) { ok(null); return; }
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => { note('error', `絵を読めない：${name}`); ok(null); };
    im.src = u;
  });
  imgs.set(name, p);
  return p;
}

// 音など（ArrayBuffer・なければ null）
export async function mediaBuffer(name) {
  const u = mediaUrl(name);
  if (!u) return null;
  try { const r = await fetch(u); return await r.arrayBuffer(); } catch (e) { note('error', `読めない：${name}`); return null; }
}
