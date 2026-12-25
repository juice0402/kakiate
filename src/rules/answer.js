// 字で答えるときの判定（サーバーとひとり練習が同じ物を使う）。打った字は相手へ送らない・サーバーにも残さない先（試合の中）だけで使う
// 言語ごとに読み方がちがう（席ごとの言語は hello で受けとる）：日本語＝かな・韓国語＝ハングル・中国語＝漢字・ほか＝ラテン文字
// 正解の字は言葉の表（src/data/lang/）の words（名前）と alt（別の言い方）
import { WORDS } from '../data/words.js';
import { LANGS, BASE_LANG } from '../data/lang/index.js';

export const ANS_MAX = 16;   // 答えの字の数の上限（日本語・そろえたあと）
const SCRIPT = { ja: 'kana', ko: 'hangul', 'zh-Hans': 'han', 'zh-Hant': 'han' };   // ここにない言語はラテン文字
const MAX = { kana: ANS_MAX, latin: 28, hangul: 14, han: 12 };
const kindOf = (lang) => SCRIPT[lang] || 'latin';
export function cleanLang(x) { return typeof x === 'string' && Object.prototype.hasOwnProperty.call(LANGS, x) ? x : BASE_LANG; }
export function ansMax(lang = BASE_LANG) { return MAX[kindOf(lang)]; }

// 字をそろえる（日本語）：カタカナ → ひらがな・空白と「・」をとる・のばす棒をそろえる。かな（と「ー」）だけなら その字、ほかの字がまじっていたら null
function readKana(text) {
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

// ラテン文字：小文字に・アクセントの印をとる（é → e・ß → ss）・頭の冠詞をとる（the cat → cat）・空白やハイフンをつめる
const ARTICLES = { en: ['the', 'a', 'an'], de: ['der', 'die', 'das', 'ein', 'eine', 'einen'], fr: ['le', 'la', 'les', 'l', 'un', 'une', 'des'],
  es: ['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas'], 'pt-BR': ['o', 'a', 'os', 'as', 'um', 'uma'] };
function readLatin(text, lang) {
  const low = text.normalize('NFKC').toLowerCase().replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ø/g, 'o');
  const parts = low.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[\s\-_.,!?'’\u0060´・·]+/).filter(Boolean);
  if (parts.length > 1 && (ARTICLES[lang] || []).includes(parts[0])) parts.shift();
  const out = parts.join('');
  return /^[a-z0-9]+$/.test(out) && out.length <= MAX.latin ? out : null;
}
// ハングル・漢字：空白をつめる。ほかの字がまじっていたら null（漢字には英数字がまじってよい：T恤）
function readBlock(text, kind) {
  const s = text.normalize('NFKC').replace(/[\s・·]/g, '').toLowerCase();
  const ok = kind === 'hangul' ? /^[\uac00-\ud7a3]+$/ : /^[\u3400-\u4dbf\u4e00-\u9fffa-z0-9]+$/;
  return ok.test(s) && [...s].length <= MAX[kind] ? s : null;
}
// 打った字 → そろえた字（その言語の字でなければ null）
export function readAnswer(text, lang = BASE_LANG) {
  if (typeof text !== 'string' || text.length > 64) return null;
  const kind = kindOf(lang);
  if (kind === 'kana') return readKana(text);
  text = text.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '');   // 見えない字（やわらかいハイフン・幅のない空白）はとる
  return kind === 'latin' ? readLatin(text, lang) : readBlock(text, kind);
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

// くらべる形：日本語は音の形・ほかは そろえた字そのまま
export function answerKey(norm, lang = BASE_LANG) { return kindOf(lang) === 'kana' ? soundKey(norm) : norm; }

// 言語ごとの表：くらべる形 → お題の番号のならび（同じ言葉のお題が2つあってもよい）・お題の番号 → そろえた字（main）と画面の字（show）
// 中国語は、簡体と繁体のどちらで打っても当たる（もう片方の表の字も足す）
const tables = {};
const PAIR = { 'zh-Hans': 'zh-Hant', 'zh-Hant': 'zh-Hans' };
function tableOf(lang) {
  const key = cleanLang(lang);
  if (tables[key]) return tables[key];
  const L = LANGS[key], P = LANGS[PAIR[key]], map = new Map(), main = [], show = [];
  const put = (a, w) => {
    const r = readAnswer(a, key);
    if (!r) return '';
    const k = answerKey(r, key), list = map.get(k);
    if (!list) map.set(k, [w]); else if (!list.includes(w)) list.push(w);
    return r;
  };
  WORDS.forEach((id, w) => {
    const name = (L.words || {})[id] || '';
    show.push(name);
    main.push(put(name, w));
    for (const a of (L.alt || {})[id] || []) put(a, w);
    if (P) for (const a of [(P.words || {})[id], ...((P.alt || {})[id] || [])]) if (a) put(a, w);
  });
  tables[key] = { map, main, show };
  return tables[key];
}

// ゆるく見る形（表になかったとき）：複数形の s・es（英・仏・西・葡）／ドイツ語の ae・oe・ue（ä・ö・ü のかわり）
function loose(k, lang) {
  if (lang === 'de') return [k.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')];
  return [k.endsWith('es') ? k.slice(0, -2) : '', k.endsWith('s') ? k.slice(0, -1) : ''].filter((x) => x.length > 1);
}
const NONE = [];
function hitsOf(norm, lang) {
  const key = cleanLang(lang), T = tableOf(key), k = answerKey(norm, key);
  let list = T.map.get(k);
  if (!list && kindOf(key) === 'latin') for (const x of loose(k, key)) { list = T.map.get(x); if (list) break; }
  return list || NONE;
}

// そろえた字 → お題の番号（表にない言葉は -1。同じ言葉のお題が2つあるときは 先の番号）
export function wordOf(norm, lang = BASE_LANG) {
  const list = hitsOf(norm, lang);
  return list.length ? list[0] : -1;
}
// そろえた字が、お題 w の答えか
export function isHit(norm, lang, w) { return hitsOf(norm, lang).includes(w); }

// お題の番号 → 打てば当たる字（日本語は かな・ほかは画面の字。確かめの道具と、見本用）
export function answerText(w, lang = BASE_LANG) {
  const T = tableOf(lang);
  return (kindOf(cleanLang(lang)) === 'kana' ? T.main[w] : T.show[w]) || '';
}

// ヒント：1＝字の数・2＝字の数と最初の字（字の数は、空白や記号をつめた数）
export function hintOf(w, lv, lang = BASE_LANG) {
  const T = tableOf(lang), chars = [...(T.main[w] || '')], first = [...answerText(w, lang)][0] || '';
  return { n: chars.length, head: lv >= 2 ? first.toUpperCase() : '' };
}
