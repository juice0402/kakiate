// 字で答えるときの判定（サーバーとひとり練習が同じ物を使う）。打った字は相手へ送らない・サーバーにも残さない先（試合の中）だけで使う
// いまは日本語だけ：ひらがなかカタカナで答える。正解の字は言葉の表（src/data/lang/ja.js）の words（もと）と alt（別の言い方）
// ほかの言語を足すとき：readAnswer と soundKey を言語ごとに分ける（席ごとの言語を hello で受けとる）
import { WORDS } from '../data/words.js';
import { LANGS, BASE_LANG } from '../data/lang/index.js';

export const ANS_MAX = 16;   // 答えの字の数の上限（そろえたあと）

// 字をそろえる：カタカナ → ひらがな・空白と「・」をとる・のばす棒をそろえる。かな（と「ー」）だけなら その字、ほかの字がまじっていたら null
export function readAnswer(text) {
  if (typeof text !== 'string' || text.length > 64) return null;
  const s = text.normalize('NFKC').replace(/[\s・]/g, '').replace(/[-‐−–—~〜]/g, 'ー');
  let out = '';
  for (const ch of s) {
    let c = ch.codePointAt(0);
    if (c >= 0x30a1 && c <= 0x30f6) c -= 0x60;
    if (!((c >= 0x3041 && c <= 0x3096) || c === 0x30fc)) return null;
    out += String.fromCodePoint(c);
  }
  return out.length >= 1 && out.length <= ANS_MAX ? out : null;
}

// 音でくらべる形：のばす音のゆれをそろえる（けーき＝けえき・たいよう＝たいよー・とけい＝とけー）
const ROWS = ['あかさたなはまやらわがざだばぱぁゃゎ', 'いきしちにひみりぎじぢびぴぃ', 'うくすつぬふむゆるぐずづぶぷぅゅゔ', 'えけせてねへめれげぜでべぺぇ', 'おこそとのほもよろをごぞどぼぽぉょ'];
function vowelOf(ch) {
  for (let i = 0; i < ROWS.length; i++) if (ROWS[i].includes(ch)) return 'あいうえお'[i];
  return '';
}
export function soundKey(kana) {
  let out = '';
  for (const ch of kana) {
    const v = out ? vowelOf(out[out.length - 1]) : '';
    if (ch === 'ー') out += v;
    else if (ch === 'う' && v === 'お') out += 'お';
    else if (ch === 'い' && v === 'え') out += 'え';
    else out += ch;
  }
  return out;
}

// 言語ごとの表：音の形 → お題の番号・お題の番号 → もとの字
const tables = {};
function tableOf(lang) {
  const key = LANGS[lang] ? lang : BASE_LANG;
  if (tables[key]) return tables[key];
  const L = LANGS[key], map = new Map(), main = [];
  WORDS.forEach((id, w) => {
    const list = [L.words[id], ...((L.alt || {})[id] || [])];
    main.push(readAnswer(list[0]) || '');
    for (const a of list) { const k = readAnswer(a); if (k && !map.has(soundKey(k))) map.set(soundKey(k), w); }
  });
  tables[key] = { map, main };
  return tables[key];
}

// そろえた字 → お題の番号（表にない言葉は -1）
export function wordOf(kana, lang = BASE_LANG) {
  const w = tableOf(lang).map.get(soundKey(kana));
  return w === undefined ? -1 : w;
}

// お題の番号 → もとの字（確かめの道具と、見本用）
export function answerText(w, lang = BASE_LANG) { return tableOf(lang).main[w] || ''; }

// ヒント：1＝字の数・2＝字の数と最初の字
export function hintOf(w, lv, lang = BASE_LANG) {
  const chars = [...answerText(w, lang)];
  return { n: chars.length, head: lv >= 2 ? chars[0] || '' : '' };
}
