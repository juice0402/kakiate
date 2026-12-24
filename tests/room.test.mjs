// 部屋のきまり（server/src/logic.js）と招待コード（src/rules/code.js）
import test from 'node:test';
import assert from 'node:assert/strict';
import { setReady, newRoom, join, drop, report, roomView, stale, LIMIT } from '../server/src/logic.js';
import { CODE_LEN, CODE_CHARS, makeCode, cleanCode, validCode } from '../src/rules/code.js';
import { RULE, tick } from '../src/rules/match.js';

const KA = 'a'.repeat(32), KB = 'b'.repeat(32), KC = 'c'.repeat(32), V = 'k1';
const seq = (s = 1) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };

test('招待コード：5字・まぎらわしい字なし・打ちまちがいを寄せる', () => {
  const rand = seq(3);
  for (let i = 0; i < 200; i++) { const c = makeCode(rand); assert.equal(c.length, CODE_LEN); assert.ok(validCode(c)); }
  for (const ch of '01OIL') assert.ok(!CODE_CHARS.includes(ch));
  assert.equal(cleanCode(' ab-c2 3xyz'), 'ABC23');
  assert.equal(validCode('ABCD'), false); assert.equal(validCode('ABCD0'), false); assert.equal(validCode(null), false);
  assert.equal(makeCode(() => 0.999999999).length, CODE_LEN);
});

function both(R, rand) {
  assert.ok(setReady(R, 0, true, R.lobby, 21, rand));
  assert.ok(setReady(R, 1, true, R.lobby, 22, rand));
}

test('2人の準備OKで初めて試合が始まる・3人目は入れない・合鍵は外に出ない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  assert.deepEqual(join(R, { key: KA, ver: V }, 10, rand), { seat: 0, started: false });
  assert.equal(R.M, null);
  assert.deepEqual(join(R, { key: KB, ver: V }, 20, rand), { seat: 1, started: false });
  assert.equal(R.M, null);
  both(R, rand);
  assert.equal(R.M.phase, 'play'); assert.equal(R.M.round, 1);
  assert.deepEqual(join(R, { key: KC, ver: V }, 30, rand), { err: 'full' });
  assert.deepEqual(roomView(R, 1), { lobby: 2, ready: [true, true], t: 'room', code: 'ABCDE', you: 1, n: 2, on: [true, true] });
  assert.ok(!JSON.stringify(roomView(R, 0)).includes(KA));
});

test('形のちがう合鍵・版のちがう人は入れない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  for (const key of [null, 'short', 'x'.repeat(65), 'has space'.repeat(3)]) assert.deepEqual(join(R, { key, ver: V }, 1, rand), { err: 'key' });
  join(R, { key: KA, ver: V }, 10, rand);
  assert.deepEqual(join(R, { key: KB, ver: 'k2' }, 20, rand), { err: 'ver' });
  assert.deepEqual(join(R, { key: KA, ver: 'k2' }, 20, rand), { err: 'ver' });
});

test('待っている間に作った人が切れていたら、もどるまで始めない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  drop(R, 0, 20);   // コードを送りに別のアプリへ
  assert.deepEqual(join(R, { key: KB, ver: V }, 30, rand), { seat: 1, started: false });
  assert.deepEqual(roomView(R, 1).on, [false, true]);
  assert.deepEqual(join(R, { key: KA, ver: V }, 40, rand), { seat: 0, started: false });
  assert.equal(R.M, null);
  const id = R.lobby;
  assert.ok(setReady(R, 1, true, id, 41, rand));
  assert.equal(setReady(R, 1, true, id, 42, rand), false);
  assert.ok(setReady(R, 1, false, id, 43, rand));
  assert.ok(setReady(R, 0, true, id, 44, rand));
  assert.equal(R.M, null);
  drop(R, 1, 45);
  assert.equal(setReady(R, 1, true, R.lobby, 46, rand), false);
  join(R, { key: KB, ver: V }, 47, rand);
  assert.deepEqual(roomView(R, 0).ready, [false, false]);
  assert.equal(setReady(R, 1, true, id, 48, rand), false);
  assert.ok(setReady(R, 1, true, R.lobby, 49, rand));
  assert.equal(R.M, null);
  assert.ok(setReady(R, 0, true, R.lobby, 50, rand));
  assert.equal(R.M.begin, 50 + RULE.leadMs);
  assert.equal(setReady(R, 0, false, R.lobby, 51, rand), false);
});

test('待っている間に作った人が出たら部屋は閉じる・ゲストが出たら席があく', () => {
  const rand = seq(5);
  let R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  drop(R, 0, 20, true);
  assert.equal(R.closed, true);
  assert.deepEqual(join(R, { key: KB, ver: V }, 30, rand), { err: 'none' });
  R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); drop(R, 0, 15);
  join(R, { key: KB, ver: V }, 20, rand);
  drop(R, 1, 30, true);
  assert.equal(R.closed, false); assert.equal(R.seats[1], null);
  assert.deepEqual(join(R, { key: KC, ver: V }, 40, rand), { seat: 1, started: false });
});

test('試合中に切れてもどる：同じ席・20秒をこえると負け', () => {
  const rand = seq(5);
  let R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); join(R, { key: KB, ver: V }, 20, rand);
  both(R, rand);
  drop(R, 1, 5000);
  assert.equal(R.M.off[1], 5000);
  assert.deepEqual(join(R, { key: KB, ver: V }, 9000, rand), { seat: 1, started: false });
  assert.equal(R.M.off[1], 0);
  drop(R, 1, 10000);
  assert.equal(tick(R.M, 10000 + RULE.offMs, rand), true);
  assert.equal(R.M.loser, 1);
});

test('試合中に自分で出ると負け・その席にはもどれない・2人とも出たら閉じる', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); join(R, { key: KB, ver: V }, 20, rand);
  both(R, rand);
  drop(R, 0, 8000, true);
  assert.equal(R.M.phase, 'done'); assert.equal(R.M.loser, 0);
  assert.deepEqual(join(R, { key: KA, ver: V }, 9000, rand), { err: 'none' });
  assert.equal(R.closed, false);
  drop(R, 1, 9500, true);
  assert.equal(R.closed, true);
});

test('だれもいないまま15分で片づける', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  assert.equal(stale(R, 10 + LIMIT.idleMs + 1), false);   // つながっている間は消さない
  drop(R, 0, 1000);
  assert.equal(stale(R, 1000 + LIMIT.idleMs), false);
  assert.equal(stale(R, 1000 + LIMIT.idleMs + 1), true);
});

test('通報：試合が終わる・通報した席にはもどれない・1つの席から1回・合鍵のハッシュを席に持つ', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V, h: 'ha' }, 10, rand);
  assert.equal(report(R, 0, 15), false);   // 試合の前は通報できない
  join(R, { key: KB, ver: V, h: 'hb' }, 20, rand);
  both(R, rand);
  assert.deepEqual(R.seats.map((s) => s.h), ['ha', 'hb']);
  assert.equal(report(R, 1, 5000), true);
  assert.equal(R.M.phase, 'done'); assert.equal(R.M.loser, null); assert.deepEqual(R.M.gone, [false, true]);
  assert.equal(report(R, 1, 5100), false);
  assert.deepEqual(join(R, { key: KB, ver: V, h: 'hb' }, 6000, rand), { err: 'none' });
  assert.equal(R.closed, false);
  assert.ok(!JSON.stringify(roomView(R, 0)).includes('hb'));
  drop(R, 0, 7000, true);
  assert.equal(R.closed, true);
});
