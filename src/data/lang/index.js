// 言葉の表のならび（メニューの順）。日本語がもと。ほかの言語は i18n/<言語>.json と i18n/<言語>-words.json を直して node tools/lang.mjs（.js は自動で作る）
// 言語を足すとき：tools/lang.mjs の NAMES と、ここに1行（claude/code-rules.md の G）
import { JA } from './ja.js';
import { EN } from './en.js';
import { DE } from './de.js';
import { FR } from './fr.js';
import { ES } from './es.js';
import { PT_BR } from './pt-BR.js';
import { KO } from './ko.js';
import { ZH_HANS } from './zh-Hans.js';
import { ZH_HANT } from './zh-Hant.js';

export const LANGS = { ja: JA, en: EN, de: DE, fr: FR, es: ES, 'pt-BR': PT_BR, ko: KO, 'zh-Hans': ZH_HANS, 'zh-Hant': ZH_HANT };
export const BASE_LANG = 'ja';
