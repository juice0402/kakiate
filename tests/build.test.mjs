// ビルド：いまの index.html がビルドと同じ・書き方の決まりを守らないと止まる・絵と音の埋めこみ（single と assets）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main, transform, bundle } from '../tools/build.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('いまの index.html はビルドと同じ（src を直したら node tools/build.mjs）', async () => {
  const log = console.log; console.log = () => {};
  try { assert.equal(await main(['--check'], ROOT), 0); } finally { console.log = log; }
});

test('export は function・const・class・{ } だけ', () => {
  assert.throws(() => transform('export let a = 1;', 'src/x.js'), /let/);
  assert.throws(() => transform('export default 1;', 'src/x.js'), /default/);
  assert.match(transform('export const a = 1;\nexport function b() {}\nconst c = 2;\nexport { c as d };', 'src/x.js').code, /return \{ a, b, d: c \};/);
});

test('import は1行で・./ か ../ で .js', () => {
  assert.throws(() => transform("import {\n a } from './y.js';", 'src/x.js'), /1行/);
  assert.throws(() => transform("import { a } from 'y';", 'src/x.js'), /\.js/);
});

test('テンプレート文字列の中の行は消さない', () => {
  const { code } = transform('const s = `a\n\n// b\nimport x`;', 'src/x.js');
  assert.match(code, /\/\/ b/);
  assert.match(code, /import x/);
});

// 小さなゲームを tmp に作ってビルドする
function mini(exit) {
  const root = mkdtempSync(join(tmpdir(), 'hina-'));
  for (const d of ['src/data', 'src/core', 'media']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'src/data/config.js'), `export const CONFIG = { exit: '${exit}', css: ['src/core/a.css'] };\n`);
  writeFileSync(join(root, 'src/data/media.js'), "export const MEDIA = [{ name: 'dot', file: 'media/dot.webp', kind: 'C' }];\n");
  writeFileSync(join(root, 'media/dot.webp'), Buffer.from('RIFF0000WEBPVP8 '));
  writeFileSync(join(root, 'src/core/a.css'), '/* x */\nbody { color: red; }\n');
  writeFileSync(join(root, 'src/core/b.js'), 'export function hi() { return 1; }\n');
  writeFileSync(join(root, 'src/main.js'), "import { hi } from './core/b.js';\nhi();\n");
  writeFileSync(join(root, 'src/index.html'), '<!doctype html>\n<html><head><!-- @style --></head><body><!-- @media --><!-- @script --></body></html>\n');
  return root;
}
const quiet = async (fn) => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };

test('single：絵は index.html に埋めこむ・assets/ は作らない', async () => {
  const root = mini('single');
  assert.equal(await quiet(() => main([], root)), 0);
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /<script type="text\/x-b64" id="m:dot" data-type="image\/webp">/);
  assert.equal(existsSync(join(root, 'assets')), false);
  assert.equal(await quiet(() => main(['--check'], root)), 0);
});

test('assets：中身の印つきの名前で assets/ に・古いファイルは消す', async () => {
  const root = mini('assets');
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'assets/old.12345678.webp'), 'x');
  assert.equal(await quiet(() => main([], root)), 0);
  const files = readdirSync(join(root, 'assets'));
  assert.equal(files.length, 1);
  assert.match(files[0], /^dot\.[0-9a-f]{8}\.webp$/);
  assert.match(readFileSync(join(root, 'index.html'), 'utf8'), /window\.__MEDIA_URL=\{"dot":"assets\/dot\.[0-9a-f]{8}\.webp"\}/);
});

test('import がまわっていたら止める', () => {
  const root = mini('single');
  writeFileSync(join(root, 'src/core/b.js'), "import { c } from './c.js';\nexport function hi() { return c; }\n");
  writeFileSync(join(root, 'src/core/c.js'), "import { hi } from './b.js';\nexport const c = 1;\n");
  assert.throws(() => bundle(root), /まわっている/);
});
