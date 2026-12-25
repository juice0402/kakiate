// 言葉の表：i18n/ と src/data/lang/ の自動で作るファイルがずれていない（node tools/lang.mjs で作りなおす）
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('言葉の表は tools/lang.mjs の出力と同じ', () => {
  const r = spawnSync(process.execPath, ['tools/lang.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
