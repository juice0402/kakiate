// ビルド：src/ と media/ → index.html（と assets/）。Node の標準だけ
//   node tools/build.mjs              作る
//   node tools/build.mjs --check      作りなおした結果が今の index.html（と assets/）と同じでなければ落とす（CI・npm test）
//   node tools/build.mjs --artifact 出力.html   試しのページ（いつも1ファイル・右下に道具のボタン）
// - src/main.js から import をたどって1つの <script> にまとめる（モジュールごとに関数でつつむ＝名前がぶつからない）
//   書き方の決まり（ちがうとビルドが止めて場所を言う）：import と export は行の頭から1行で／import は { } か * as だけ／
//   export するのは function・const・class・{ } だけ（let・default は使わない）／import がまわらない
// - CSS は CONFIG.css の順に <style> へ。url(media:<名前>) は字などのファイルに置きかえる。backdrop-filter があれば止める
// - 絵と音（src/data/media.js の表）：exit 'single' は index.html に base64 で（使うときに1枚ずつほどく＝src/core/art.js）、
//   'assets' は assets/<名前>.<印8字>.<拡張子>（相対パス・ビルドのたびに今使う物だけ）
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve } from 'node:path';
import { posix } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' };
const HEAD = '<!-- 自動で作るファイル・手で直さない（元は src/ と media/・node tools/build.mjs） -->';

const fail = (msg) => { const e = new Error(msg); e.build = true; throw e; };

// 1行の中の、エスケープされていない ` の数（テンプレート文字列の中かどうかを数える）
function ticks(line) {
  let n = 0;
  for (let i = 0; i < line.length; i++) if (line[i] === '`' && line[i - 1] !== '\\') n++;
  return n;
}

function resolveSpec(rel, spec, where) {
  if (!/^\.\.?\//.test(spec) || !spec.endsWith('.js')) fail(`${where}：import は './〜.js' か '../〜.js' の形で（${spec}）`);
  return posix.normalize(posix.join(posix.dirname(rel), spec));
}

// 1つのモジュールを、関数の中で動く形にする。返すのは { code, deps }
export function transform(src, rel) {
  const out = [], names = [], deps = [];
  let inTpl = false, n = 0;
  for (const line of src.split('\n')) {
    n++;
    const where = `${rel}:${n}`;
    if (!inTpl) {
      if (/^import[\s{*'"]/.test(line)) {
        let m;
        if ((m = line.match(/^import\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"];?\s*$/))) {
          const p = resolveSpec(rel, m[2], where); deps.push(p);
          const parts = m[1].split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/^(\w+)\s+as\s+(\w+)$/, '$1: $2'));
          out.push(`const { ${parts.join(', ')} } = __m[${JSON.stringify(p)}];`);
        } else if ((m = line.match(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/))) {
          const p = resolveSpec(rel, m[2], where); deps.push(p);
          out.push(`const ${m[1]} = __m[${JSON.stringify(p)}];`);
        } else if ((m = line.match(/^import\s+['"]([^'"]+)['"];?\s*$/))) {
          deps.push(resolveSpec(rel, m[1], where));
        } else fail(`${where}：import は1行で「import { a, b } from './x.js';」か「import * as X from './x.js';」の形に`);
        continue;
      }
      if (/^export\s/.test(line)) {
        let m;
        if ((m = line.match(/^export\s+((?:async\s+)?function\*?\s*(\w+))/))) { names.push(m[2]); out.push(line.replace(/^export\s+/, '')); }
        else if ((m = line.match(/^export\s+(const|class)\s+(\w+)/))) { names.push(m[2]); out.push(line.replace(/^export\s+/, '')); }
        else if ((m = line.match(/^export\s*\{([^}]*)\}\s*;?\s*$/))) {
          for (const s of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
            const a = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/); if (!a) fail(`${where}：export { } の中が読めない（${s}）`);
            names.push(a[2] ? `${a[2]}: ${a[1]}` : a[1]);
          }
        } else fail(`${where}：export は function・const・class・{ } だけ（let・var・default は使わない）`);
        continue;
      }
      if (/^\s*$/.test(line)) continue;                         // 空行
      if (/^\s*\/\//.test(line) && !line.includes('`')) continue; // 行の頭からのコメント
    }
    if (/\bimport\s*\(/.test(line) && !inTpl && !/^\s*\/\//.test(line)) fail(`${where}：import( ) は使わない`);
    if (ticks(line) % 2) inTpl = !inTpl;
    out.push(line);
  }
  out.push(`return { ${names.join(', ')} };`);
  return { code: out.join('\n'), deps };
}

// src/main.js から import をたどって並べる（使うものが先）
export function bundle(root, entry = 'src/main.js') {
  const done = new Map(), order = [], walking = [];
  const visit = (rel, from) => {
    if (done.has(rel)) return;
    if (walking.includes(rel)) fail(`import がまわっている：${[...walking.slice(walking.indexOf(rel)), rel].join(' → ')}`);
    const file = join(root, rel);
    if (!existsSync(file)) fail(`${from}：${rel} がない`);
    walking.push(rel);
    const { code, deps } = transform(readFileSync(file, 'utf8'), rel);
    for (const d of deps) visit(d, rel);
    walking.pop(); done.set(rel, code); order.push(rel);
  };
  visit(entry, '(はじめ)');
  const body = order.map((rel) => `// ${rel}\n__m[${JSON.stringify(rel)}] = (function () {\n${done.get(rel)}\n})();`).join('\n');
  return { js: `(function () {\n'use strict';\nconst __m = {};\n${body}\n})();`, modules: order };
}

function readMedia(root, list) {
  const seen = new Set();
  return list.map((m) => {
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(m.name || '')) fail(`media.js：名前は英小文字・数字・_・- で（${m.name}）`);
    if (seen.has(m.name)) fail(`media.js：名前が2つある（${m.name}）`);
    if (!['A', 'C'].includes(m.kind)) fail(`media.js：${m.name} の kind は A か C（B はアプリに入れない）`);
    seen.add(m.name);
    const file = join(root, m.file || '');
    if (!m.file || !existsSync(file)) fail(`media.js：${m.name} のファイルがない（${m.file}）`);
    const ext = extname(m.file).toLowerCase();
    if (!MIME[ext]) fail(`media.js：${m.name} の形（${ext}）は使えない`);
    const buf = readFileSync(file);
    return { name: m.name, ext, mime: MIME[ext], buf, hash: createHash('sha256').update(buf).digest('hex').slice(0, 8) };
  });
}

// ページを組み立てる。返すのは { html, files（assets/ の中身）, report }
export async function buildPage(root, { artifact = false } = {}) {
  const { CONFIG } = await import(pathToFileURL(join(root, 'src/data/config.js')).href);
  const { MEDIA } = await import(pathToFileURL(join(root, 'src/data/media.js')).href);
  const exit = artifact ? 'single' : CONFIG.exit;
  if (!['single', 'assets'].includes(exit)) fail(`config.js：exit は 'single' か 'assets'（${exit}）`);
  const media = readMedia(root, MEDIA);
  const files = new Map(), urls = {};
  for (const m of media) {
    if (exit === 'assets') { const p = `assets/${m.name}.${m.hash}${m.ext}`; files.set(p, m.buf); urls[m.name] = p; }
    else urls[m.name] = `data:${m.mime};base64,${m.buf.toString('base64')}`;
  }
  let css = CONFIG.css.map((f) => readFileSync(join(root, f), 'utf8')).join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => l.trim()).join('\n');
  if (/backdrop-filter/.test(css)) fail('CSS に backdrop-filter がある（スマホで重いので使わない・code-rules C）');
  css = css.replace(/url\(media:([a-z0-9_-]+)\)/g, (s, name) => {
    if (!urls[name]) fail(`CSS：url(media:${name}) が media.js にない`);
    return `url(${urls[name]})`;
  });
  const { js, modules } = bundle(root);
  const mediaTags = exit === 'assets'
    ? `<script>window.__MEDIA_URL=${JSON.stringify(urls)};</script>`
    : media.map((m) => `<script type="text/x-b64" id="m:${m.name}" data-type="${m.mime}">${m.buf.toString('base64')}</script>`).join('\n');
  let html = readFileSync(join(root, 'src/index.html'), 'utf8');
  for (const mark of ['<!-- @style -->', '<!-- @media -->', '<!-- @script -->']) if (!html.includes(mark)) fail(`src/index.html に ${mark} がない`);
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  if (artifact) {   // 試しのページ（claude.ai の Artifact）だけの印：探すための説明と、端まで使う印
    const search = CONFIG.search || `${CONFIG.name || 'ゲーム'}の試しのページ。スマホで遊べる小さなゲームで、タップして遊ぶ。設定とお店の画面もある。`;
    html = html.replace(/<\/title>/, () => `</title>\n<meta name="claude:search" content="${search.replace(/"/g, '')}">\n<meta name="claude:viewport-fit-sides" content="cover">`);
  }
  html = html.replace(/^<!doctype html>\n?/i, `<!doctype html>\n${HEAD}\n`)
    .replace('<!-- @style -->', () => `<style>\n${css}\n</style>`)
    .replace('<!-- @media -->', () => mediaTags)
    .replace('<!-- @script -->', () => `${artifact ? '<script>window.__ARTIFACT=true;</script>\n' : ''}<script>\n${safeJs}\n</script>`);
  const big = media.slice().sort((a, b) => b.buf.length - a.buf.length).slice(0, 3).map((m) => `${m.name} ${kb(m.buf.length)}`);
  const mediaKb = kb(media.reduce((s, m) => s + m.buf.length, 0));
  const report = `index.html ${kb(Buffer.byteLength(html))}・モジュール ${modules.length}こ・絵と音 ${media.length}こ ${mediaKb}` +
    (big.length ? `（大きい：${big.join('・')}）` : '') + `・出口 ${exit}`;
  return { html, files, report, exit };
}

const kb = (n) => `${Math.round(n / 1024)}KB`;

// 今の assets/ の中身（名前 → 中身）
function readAssets(root) {
  const dir = join(root, 'assets'), map = new Map();
  if (!existsSync(dir)) return map;
  for (const f of readdirSync(dir)) if (statSync(join(dir, f)).isFile()) map.set(`assets/${f}`, readFileSync(join(dir, f)));
  return map;
}

export async function main(argv, root) {
  const check = argv.includes('--check');
  const ai = argv.indexOf('--artifact');
  if (ai >= 0) {
    const out = argv[ai + 1]; if (!out) fail('--artifact のあとに出力のファイル名を');
    const { html, report } = await buildPage(root, { artifact: true });
    writeFileSync(resolve(out), html); console.log(`試しのページ ${out}・${report}`);
    return 0;
  }
  const { html, files, report } = await buildPage(root);
  const idx = join(root, 'index.html');
  if (check) {
    const now = existsSync(idx) ? readFileSync(idx, 'utf8') : '';
    const have = readAssets(root), bad = [];
    if (now !== html) bad.push('index.html');
    for (const [p, buf] of files) if (!have.has(p) || !have.get(p).equals(buf)) bad.push(p);
    for (const p of have.keys()) if (!files.has(p)) bad.push(`${p}（いらない）`);
    if (bad.length) { console.error(`ビルドとずれている：${bad.join('・')}。node tools/build.mjs で作りなおしてコミット`); return 1; }
    console.log(`ビルドと同じ・${report}`);
    return 0;
  }
  writeFileSync(idx, html);
  const dir = join(root, 'assets');
  if (files.size) mkdirSync(dir, { recursive: true });
  for (const [p, buf] of files) writeFileSync(join(root, p), buf);
  for (const p of readAssets(root).keys()) if (!files.has(p)) rmSync(join(root, p));
  if (existsSync(dir) && !readdirSync(dir).length) rmSync(dir, { recursive: true });
  console.log(report);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  main(process.argv.slice(2), root).then((code) => process.exit(code), (e) => {
    console.error(e.build ? `ビルドを止めた：${e.message}` : e.stack); process.exit(1);
  });
}
