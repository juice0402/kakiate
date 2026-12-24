// 新しいゲームを始める：node tools/new-game.mjs <記号> "<名前>"（ひな形を写したフォルダで1回だけ・Node の標準だけ）
// 入れかえる物：config.js の id と name・src/index.html の名前・CLAUDE.md（tools/new-game/CLAUDE.md から）・RELEASES.md・
// docs/kobo の見本の id・tests/fixtures の実績の id・package.json・docs/MAP.md と AGENTS.md の頭。HINAGATA.md と tools/new-game/ は消す
import { readFileSync, writeFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [id, name] = process.argv.slice(2);
const fail = (m) => { console.error(m); process.exit(1); };
if (!/^[a-z][a-z0-9]{1,15}$/.test(id || '') || !name) fail('使い方：node tools/new-game.mjs <記号（英小文字と数字・2〜16字）> "<名前>"');

const read = (f) => readFileSync(join(root, f), 'utf8');
const write = (f, s) => writeFileSync(join(root, f), s);
const edit = (f, fn) => { if (existsSync(join(root, f))) write(f, fn(read(f))); };

if (!read('src/data/config.js').includes("id: 'hinagata'")) fail('もう入れかえてある（config.js の id が hinagata ではない）');
const ver = (read('HINAGATA.md').match(/^- v(\d+(?:\.\d+)*)・/m) || [])[1] || '1.0';
const jsName = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

edit('src/data/config.js', (s) => s.replace("id: 'hinagata'", `id: '${id}'`).replace("name: 'ひな形の見本'", `name: '${jsName}'`));
edit('src/index.html', (s) => s.replaceAll('ひな形の見本', name));
edit('RELEASES.md', (s) => s.replace('# ひな形の見本 の版', `# ${name} の版`).replace(/^- ひな形そのものには.*\n/m, ''));
write('CLAUDE.md', read('tools/new-game/CLAUDE.md').replaceAll('{{名前}}', name).replaceAll('{{記号}}', id).replaceAll('{{版}}', ver));
for (const f of readdirSync(join(root, 'docs/kobo'))) {
  edit(`docs/kobo/${f}`, (s) => s.replaceAll('hinagata_', `${id}_`).replaceAll('com.asobi-talk.hinagata', `com.asobi-talk.${id}`)
    .replaceAll('juice0402/game-hinagata', 'juice0402/<リポジトリ名>').replaceAll('ひな形の見本', name).replaceAll('Hinagata Sample', '<英語の名前>'));
}
edit('tests/fixtures/save-v1.json', (s) => s.replaceAll('hinagata_', `${id}_`));
edit('package.json', (s) => s.replace('"name": "game-hinagata"', `"name": "${id}"`).replace(/"description": "[^"]*"/, `"description": "${name.replace(/"/g, '')}"`));
edit('docs/MAP.md', (s) => s.replace('# 地図（game-hinagata）', `# 地図（${name}）`));
edit('AGENTS.md', (s) => s.replace(/^このリポジトリは、.*$/m, `このリポジトリは、あそび工房のゲーム「${name}」（ひな形 v${ver} から）。デバッグの頼みは art-irai の DEBUG.md の決まりで動く（見つける係。ここのコードは直さない）。`));
rmSync(join(root, 'HINAGATA.md'), { force: true });
rmSync(join(root, 'tools/new-game'), { recursive: true, force: true });
console.log(`${name}（${id}）にした・ひな形 v${ver}。次：node tools/build.mjs && npm test`);
