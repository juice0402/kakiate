// セーブ（localStorage）。キー <id>.v<版>（中身 { v, at, data }）・設定は <id>.opt
// - 読むときは形の表（src/data/save-shape.js）でそろえる＝こわれた値でも止まらない
// - こわれた JSON は <キー>.broken に写して新しく始める・前の版のセーブは save-migrate.js で移す（前のキーは1つ前の版まで残す）
// - 書くのは変わったときだけ・1秒に1回まで＋隠れたとき（main.js が flush）。?scene= で開いたときは読まない・書かない
import { CONFIG } from '../data/config.js';
import { SAVE_SHAPE, OPT_SHAPE } from '../data/save-shape.js';
import { MIGRATE } from '../data/save-migrate.js';
import { clean, fresh } from './shape.js';
import { note } from './log.js';

// キーは毎回 CONFIG から作る（テストで版を変えて移しかえを確かめられるように）
export function saveKey(v = CONFIG.saveVersion) { return `${CONFIG.id}.v${v}`; }
const optKey = () => `${CONFIG.id}.opt`;
export const data = fresh(SAVE_SHAPE);   // ゲームはこれを読み書きする（入れかえない。お金は wallet.js から）
export const opt = fresh(OPT_SHAPE);     // 設定
const st = { off: false, dirty: false, lastWrite: 0, timer: null, status: 'new', away: 0 };

const store = () => { try { return globalThis.localStorage || null; } catch (e) { return null; } };
function get(key) { try { const s = store(); return s ? s.getItem(key) : null; } catch (e) { return null; } }
function set(key, val) {
  try { const s = store(); if (s) { s.setItem(key, val); return true; } } catch (e) { note('warn', `セーブを書けない：${e && e.message}`); }
  return false;
}
function del(key) { try { const s = store(); if (s) s.removeItem(key); } catch (e) { /* なくてよい */ } }
function parse(text) { try { return JSON.parse(text); } catch (e) { return undefined; } }
function replace(target, obj) { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, obj); }

// 開いたときに1回。返すのは 'new'・'loaded'・'migrated'・'broken'・'off'
export function load({ off = false, now = Date.now() } = {}) {
  st.off = off;
  replace(opt, fresh(OPT_SHAPE));
  replace(data, fresh(SAVE_SHAPE));
  st.away = 0;
  if (off) return (st.status = 'off');
  const o = parse(get(optKey()));
  if (o !== undefined) replace(opt, clean(OPT_SHAPE, o));
  let status = 'new', raw = null;
  const KEY = saveKey();
  const text = get(KEY);
  if (text !== null) {
    const s = parse(text);
    if (s && typeof s === 'object' && s.data && typeof s.data === 'object') { raw = s.data; status = 'loaded'; }
    else { set(`${KEY}.broken`, text); status = 'broken'; note('warn', 'セーブがこわれていたので新しく始めた'); }
  } else {
    for (let v = CONFIG.saveVersion - 1; v >= 1; v--) {
      const t = get(`${CONFIG.id}.v${v}`);
      if (t === null) continue;
      const s = parse(t);
      try {
        if (!s || !s.data) throw new Error('こわれている');
        let d = s.data;
        for (let k = v; k < CONFIG.saveVersion; k++) {
          if (typeof MIGRATE[k] !== 'function') throw new Error(`MIGRATE[${k}] がない`);
          d = MIGRATE[k](d);
        }
        raw = d; status = 'migrated';
      } catch (e) {
        note('error', `セーブの移しかえ v${v}：${e.message}`); set(`${CONFIG.id}.v${v}.broken`, t); status = 'broken';
      }
      break;
    }
  }
  replace(data, clean(SAVE_SHAPE, raw));
  // 留守の時間：時計が戻っていてもマイナスにしない・上限つき
  if (data.lastAt) st.away = Math.max(0, Math.min(now - data.lastAt, CONFIG.offlineMaxHours * 3600e3));
  if (status === 'migrated' || status === 'broken') write(now);
  if (status === 'migrated') for (let v = CONFIG.saveVersion - 2; v >= 1; v--) del(`${CONFIG.id}.v${v}`);
  return (st.status = status);
}

function write(now) {
  data.lastAt = now;
  const ok = set(saveKey(), JSON.stringify({ v: CONFIG.saveVersion, at: now, data }));
  st.dirty = false; st.lastWrite = now;
  return ok;
}

// 中身を変えたら呼ぶ（まとめて1秒に1回まで書く）
export function markDirty() {
  if (st.off) return;
  st.dirty = true;
  if (st.timer) return;
  const wait = Math.max(0, 1000 - (Date.now() - st.lastWrite));
  st.timer = setTimeout(() => { st.timer = null; flush(); }, wait);
  if (st.timer && st.timer.unref) st.timer.unref();
}

// 変わっていれば今すぐ書く（隠れたとき・pagehide・画面の切りかえ）
export function flush() { if (st.dirty) saveNow(); }

export function saveNow() {
  if (st.off) return false;
  if (st.timer) { clearTimeout(st.timer); st.timer = null; }
  return write(Date.now());
}

export function saveOpt() { if (!st.off) set(optKey(), JSON.stringify(opt)); }

// 「データを消して最初から」（設定は残す）
export function resetAll() {
  replace(data, fresh(SAVE_SHAPE));
  if (st.off) return;
  try {
    const s = store(), keys = [];
    for (let i = 0; s && i < s.length; i++) keys.push(s.key(i));
    for (const k of keys) if (k && k.startsWith(`${CONFIG.id}.v`)) del(k);
  } catch (e) { /* 消せなくても上書きする */ }
  saveNow();
}

export function snap() { return JSON.parse(JSON.stringify(data)); }
export function status() { return st.status; }
export function awayMs() { return st.away; }
export function isOff() { return st.off; }
