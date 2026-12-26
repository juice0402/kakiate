// ゲームの出口（リポジトリの index.html と、あれば assets/）を server/public/ に写す。サーバーを出す前と、手元でためす前に回す
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..'), out = join(here, '..', 'public');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'index.html'), join(out, 'index.html'));
if (existsSync(join(root, 'assets'))) cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });
cpSync(join(here, '..', 'admin'), join(out, 'admin'), { recursive: true });   // 管理ページ（/admin/・合言葉を入れるまで何も見えない）
// 管理ページ用：お題の番号 → 名前（日本語）と、ペンの色（ゲームと同じ表から作る）
const { WORDS } = await import(pathToFileURL(join(root, 'src/data/words.js')).href);
const { JA_WORDS } = await import(pathToFileURL(join(root, 'src/data/lang/ja-words.js')).href);
const { PEN } = await import(pathToFileURL(join(root, 'src/data/game.js')).href);
writeFileSync(join(out, 'admin', 'data.json'), JSON.stringify({ words: WORDS.map((k) => JA_WORDS[k] || k), pen: PEN }));
console.log('server/public に写した');
