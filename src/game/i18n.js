// 言葉：t('名前', 入れる物…)・お題の名前 wordName(番号)・画面の data-t を入れる applyText
// 言語は ?lang=<言語> → 設定（opt.lang）→ 端末の言語 → 日本語 の順。表にない言葉は日本語で出す
import { LANGS, BASE_LANG } from '../data/lang/index.js';
import { WORDS } from '../data/words.js';
import { opt } from '../core/save.js';

const st = { lang: BASE_LANG };

// 中国語は地域で字がちがう：台湾・香港・マカオと Hant は繁体・ほかは簡体
function zhOf(low, list) {
  const hant = /hant|-tw|-hk|-mo/.test(low) ? 'zh-Hant' : 'zh-Hans';
  return list.includes(hant) ? hant : null;
}
export function pickLang(want, list = Object.keys(LANGS)) {
  for (const w of want) {
    if (!w) continue;
    const s = String(w);
    if (list.includes(s)) return s;
    const low = s.toLowerCase();
    const hit = (low.startsWith('zh') && zhOf(low, list)) || list.find((k) => k.toLowerCase() === low) || list.find((k) => low.startsWith(`${k.toLowerCase()}-`)) || list.find((k) => k.toLowerCase().startsWith(`${low.split('-')[0]}-`));
    if (hit) return hit;
  }
  return BASE_LANG;
}

export function initLang() {
  const q = new URLSearchParams(location.search).get('lang');
  st.lang = pickLang([q, opt.lang, ...(navigator.languages || [navigator.language])]);
  document.documentElement.lang = st.lang;
  document.title = t('title');
  applyText(document);
}

// 言語のならび（設定のメニュー用）：[[記号, その言語での名前], …]
export function langList() { return Object.keys(LANGS).map((k) => [k, LANGS[k].name]); }

export function lang() { return st.lang; }

export function fill(s, args) { return String(s).replace(/\{(\d)\}/g, (m, n) => (args[n] === undefined ? '' : args[n])); }

export function t(key, ...args) {
  const v = LANGS[st.lang][key] !== undefined ? LANGS[st.lang][key] : LANGS[BASE_LANG][key];
  if (v === undefined) return key;
  return typeof v === 'string' ? fill(v, args) : v;
}

export function wordName(i) {
  const id = WORDS[i];
  const w = LANGS[st.lang].words || {};
  return w[id] || LANGS[BASE_LANG].words[id] || '';
}

// data-t＝中の字・data-t-ph＝placeholder・data-t-label＝aria-label
export function applyText(root) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of root.querySelectorAll('[data-t-ph]')) el.placeholder = t(el.dataset.tPh);
  for (const el of root.querySelectorAll('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel));
}
