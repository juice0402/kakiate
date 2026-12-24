// 操作の判定：タップ・スワイプ・どちらでもない・スティックの向き
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, stickVec, TAP_MOVE, TAP_MS, SWIPE_MOVE, SWIPE_MS, STICK_R } from '../src/core/input.js';

test('少し動いた短いタッチはタップ', () => {
  assert.deepEqual(classify(3, 4, 120), { type: 'tap' });
});

test('長く押したらタップにしない', () => {
  assert.equal(classify(0, 0, 900), null);
});

test('速く大きく動かしたらスワイプ（向きつき）', () => {
  assert.deepEqual(classify(80, 10, 200), { type: 'swipe', dir: 'right' });
  assert.deepEqual(classify(-5, -60, 200), { type: 'swipe', dir: 'up' });
});

test('スワイプを使わないゲームでは、スワイプにしない', () => {
  assert.equal(classify(80, 10, 200, false), null);
});

test('スティックは半径でいっぱい・小さな動きは0', () => {
  assert.deepEqual(stickVec(1, 1), { x: 0, y: 0 });
  const v = stickVec(STICK_R * 3, 0);
  assert.equal(v.x, 1);
  assert.equal(v.y, 0);
});

test('TAP_MOVE ちょうど動いたらタップになる', () => {
  assert.deepEqual(classify(TAP_MOVE, 0, 10), { type: 'tap' });
});

test('TAP_MS ちょうど押したらタップになる', () => {
  assert.deepEqual(classify(0, 0, TAP_MS), { type: 'tap' });
});

test('SWIPE_MOVE ちょうど動いたらスワイプになる', () => {
  assert.deepEqual(classify(SWIPE_MOVE, 0, TAP_MS + 1), { type: 'swipe', dir: 'right' });
});

test('SWIPE_MS ちょうどで大きく動いたらスワイプになる', () => {
  assert.deepEqual(classify(SWIPE_MOVE + 1, 0, SWIPE_MS), { type: 'swipe', dir: 'right' });
});

test('ななめに動いたら大きい方の向きになる', () => {
  assert.deepEqual(classify(31, 30, 350), { type: 'swipe', dir: 'right' });
  assert.deepEqual(classify(30, -31, 350), { type: 'swipe', dir: 'up' });
});

test('stickVec は半径の中なら動いた分の強さになる', () => {
  assert.deepEqual(stickVec(STICK_R / 2, 0), { x: 0.5, y: 0 });
});

test('stickVec は半径の外なら長さ1になる', () => {
  const v = stickVec(STICK_R * 2, STICK_R * 2);
  assert.ok(Math.abs(Math.hypot(v.x, v.y) - 1) < 1e-12);
});

test('stickVec は4px より小さい動きなら0になる', () => {
  assert.deepEqual(stickVec(3, 0), { x: 0, y: 0 });
});
