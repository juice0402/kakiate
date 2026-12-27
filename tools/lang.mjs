#!/usr/bin/env node
// 言葉の表の道具（Node の標準だけ）
// - 日本語（もと）は src/data/lang/ja.js と ja-words.js を手で直す
// - ほかの言語は i18n/<言語>.json（画面の字）と i18n/<言語>-words.json（お題。値は「名前 | 別の言い方 | …」）を直す
//   → この道具が src/data/lang/<言語>.js と <言語>-words.js を作りなおす（自動で作るファイル・手で直さない）
// - i18n/ja.json と i18n/ja-words.json は、翻訳の係（codex-irai の【翻訳】）に見せる日本語の写し（これも この道具が作る）
// 使い方:
//   node tools/lang.mjs                作りなおす（写しと、ほかの言語の .js）
//   node tools/lang.mjs --check        ずれていたら 1 で終わる（npm test が呼ぶ）
//   node tools/lang.mjs --report       気になる所をならべる（足りない字・{0} の数・同じ答えのお題・打てない字）
//   node tools/lang.mjs --take <フォルダ>  翻訳の係が作った <言語>.json を i18n/ に取りこむ（画面の字かお題かは中身で見分ける）
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'i18n'), OUT = join(ROOT, 'src/data/lang');
// 言語のならび（メニューの順）と、その言語での名前
export const NAMES = { en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español', 'pt-BR': 'Português (Brasil)', ko: '한국어', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文' };
const SKIP = ['name', 'words', 'alt'];   // 写しに入れない（name は上の表・お題は別のファイル）
const HEAD = (lang, kind) => `// 自動で作るファイル・手で直さない（元は i18n/${lang}${kind}.json・node tools/lang.mjs）`;
const ident = (lang) => lang.toUpperCase().replace(/-/g, '_');
const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const mod = (p) => import(`${pathToFileURL(join(ROOT, p)).href}?t=${Date.now()}`);

async function loadJa() {
  const { JA } = await mod('src/data/lang/ja.js');
  const ui = {};
  for (const [k, v] of Object.entries(JA)) if (!SKIP.includes(k)) ui[k] = v;
  return { JA, ui, words: { ...JA.words } };
}

// お題の値「名前 | 別の言い方 | …」→ [名前, [別の言い方…]]
export function splitWord(v) {
  const list = String(v || '').split('|').map((s) => s.trim()).filter(Boolean);
  return [list[0] || '', list.slice(1)];
}

const lit = (v) => JSON.stringify(v);
function uiFile(lang, ui, ja, hasWords) {
  const id = ident(lang), rows = [];
  for (const k of Object.keys(ja)) if (ui[k] !== undefined) rows.push(`  ${k}: ${lit(ui[k])},`);
  // お題は <言語>-words.js の1本の字から、はじめて使うときに作る（src/data/lang/pack.js）
  return [HEAD(lang, ''), hasWords ? `import { ${id}_RAW } from './${lang}-words.js';\nimport { withWords } from './pack.js';` : null,
    hasWords ? `export const ${id} = withWords({` : `export const ${id} = {`, `  name: ${lit(NAMES[lang])},`, ...rows,
    hasWords ? `}, ${id}_RAW);` : '};', ''].filter((x) => x !== null).join('\n');
}
function wordsFile(lang, words, ids) {
  // 小さく持つ：お題の表（src/data/words.js の WORDS）と同じ順に、1行に「名前|別の言い方|…」。id は書かない（pack.js の unpack が id をつける）
  const id = ident(lang), rows = [];
  for (const w of ids) {
    const [name, rest] = splitWord(words[w]);
    const line = name ? [name, ...rest].join('|') : '';
    if (/[\n]/.test(line)) throw new Error(`${lang} ${w}：改行が入っている`);
    rows.push(line);
  }
  return [HEAD(lang, '-words'), `export const ${id}_RAW = ${lit(rows.join('\n'))};`, ''].join('\n');
}

// いまの i18n/ から、作るファイルのならび { 相対パス: 中身 }
async function plan() {
  const { ui, words } = await loadJa();
  const files = { 'i18n/ja.json': json(ui), 'i18n/ja-words.json': json(words) };
  const langs = [];
  for (const lang of Object.keys(NAMES)) {
    const pu = join(DIR, `${lang}.json`), pw = join(DIR, `${lang}-words.json`);
    if (!existsSync(pu) && !existsSync(pw)) continue;
    langs.push(lang);
    const hasWords = existsSync(pw);
    files[`src/data/lang/${lang}.js`] = uiFile(lang, existsSync(pu) ? read(pu) : {}, ui, hasWords);
    if (hasWords) files[`src/data/lang/${lang}-words.js`] = wordsFile(lang, read(pw), Object.keys(words));
  }
  return { files, langs, ui, words };
}

async function report() {
  const { langs, ui, words } = await plan();
  const { readAnswer, answerKey } = await mod('src/rules/answer.js');
  const ph = (s) => (String(s).match(/\{\d\}|\n/g) || []).sort().join('');
  let n = 0;
  const say = (s) => { n++; console.log(s); };
  for (const lang of langs) {
    const pu = join(DIR, `${lang}.json`), u = existsSync(pu) ? read(pu) : {};
    for (const [k, v] of Object.entries(ui)) {
      if (u[k] === undefined) { say(`${lang} ${k}：訳がない（日本語で出る）`); continue; }
      if (Array.isArray(v) ? !Array.isArray(u[k]) || u[k].length !== v.length : ph(v) !== ph(u[k])) say(`${lang} ${k}：{0} や改行の数がちがう → ${lit(u[k])}`);
    }
    const pw = join(DIR, `${lang}-words.json`);
    if (!existsSync(pw)) { say(`${lang}：お題の表がない（日本語で出る）`); continue; }
    const w = read(pw), seen = new Map();
    for (const id of Object.keys(words)) {
      const [name, rest] = splitWord(w[id]);
      if (!name) { say(`${lang} お題 ${id}：名前がない`); continue; }
      [name, ...rest].forEach((a, i) => {
        const r = readAnswer(a, lang);
        if (!r) { say(`${lang} お題 ${id}：打てない字か長すぎる → ${lit(a)}`); return; }
        const key = answerKey(r, lang), was = seen.get(key);
        if (was && was.id !== id && (i === 0 || was.main)) say(`${lang} お題 ${id}：「${a}」は ${was.id} と同じ答え${i === 0 && was.main ? '（どちらも名前）' : ''}`);
        if (!was || (i === 0 && !was.main)) seen.set(key, { id, main: i === 0 });
      });
    }
  }
  console.log(`気になる所 ${n}こ（言語 ${langs.length}）`);
}

function take(dir) {
  mkdirSync(DIR, { recursive: true });
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const lang = f.replace(/\.json$/, '');
    if (!NAMES[lang]) { console.log(`とばす：${f}`); continue; }
    const data = read(join(dir, f)), kind = data.make !== undefined ? '' : '-words';
    writeFileSync(join(DIR, `${lang}${kind}.json`), json(data));
    console.log(`取りこんだ：i18n/${lang}${kind}.json（${Object.keys(data).length}こ）`);
  }
}

const args = process.argv.slice(2);
if (args[0] === '--take') { take(args[1]); }
if (args[0] === '--report') { await report(); } else {
  const { files, langs } = await plan();
  const check = args[0] === '--check';
  let bad = 0;
  for (const [p, body] of Object.entries(files)) {
    const full = join(ROOT, p), now = existsSync(full) ? readFileSync(full, 'utf8') : null;
    if (now === body) continue;
    if (check) { bad++; console.error(`ずれている：${p}（node tools/lang.mjs で作りなおす）`); } else { mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, body); console.log(`作った：${p}`); }
  }
  if (check && bad) process.exit(1);
  if (!check) console.log(`言語 ${langs.length}（${langs.join('・') || 'まだない'}）`);
}
