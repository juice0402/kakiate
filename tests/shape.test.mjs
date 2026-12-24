// セーブの形：数・字・並び・名前つきの値・入れ子を安全な形にそろえる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { int, num, bool, str, list, map, clean, fresh } from '../src/core/shape.js';

test('int に NaN・Infinity・字を入れたら既定の値になる', () => {
  const shape = { n: int(1, 9, 4) };
  assert.equal(clean(shape, { n: NaN }).n, 4);
  assert.equal(clean(shape, { n: Infinity }).n, 4);
  assert.equal(clean(shape, { n: '5' }).n, 4);
});

test('int に範囲の外と小数を入れたら範囲内の整数になる', () => {
  const shape = { n: int(1, 9) };
  assert.equal(clean(shape, { n: -3 }).n, 1);
  assert.equal(clean(shape, { n: 20 }).n, 9);
  assert.equal(clean(shape, { n: 3.8 }).n, 3);
});

test('num に NaN・Infinity・字を入れたら既定の値になる', () => {
  const shape = { n: num(1, 9, 4) };
  assert.equal(clean(shape, { n: NaN }).n, 4);
  assert.equal(clean(shape, { n: Infinity }).n, 4);
  assert.equal(clean(shape, { n: '5' }).n, 4);
});

test('num に範囲の外と小数を入れたら範囲内の数になる', () => {
  const shape = { n: num(1, 9) };
  assert.equal(clean(shape, { n: -3 }).n, 1);
  assert.equal(clean(shape, { n: 20 }).n, 9);
  assert.equal(clean(shape, { n: 3.8 }).n, 3.8);
});

test('bool に真偽値でない物を入れたら既定の値になる', () => {
  assert.equal(clean({ b: bool(true) }, { b: 1 }).b, true);
});

test('str に長い字を入れたら決めた長さで切る', () => {
  assert.equal(clean({ s: str(3) }, { s: 'abcdef' }).s, 'abc');
});

test('str に choices にない字を入れたら既定の値になる', () => {
  assert.equal(clean({ s: str(10, 'red', ['red', 'blue']) }, { s: 'green' }).s, 'red');
});

test('list に長い並びを入れたら頭から決めた数だけ残す', () => {
  assert.deepEqual(clean({ a: list(int(0, 9), 2) }, { a: [1, 2, 3] }).a, [1, 2]);
});

test('list の中にこわれた値を入れたら中の形でそろえる', () => {
  assert.deepEqual(clean({ a: list(int(0, 9, 5), 3) }, { a: [2, 'x'] }).a, [2, 5]);
});

test('map に多く入れたら新しい方を残す', () => {
  assert.deepEqual(clean({ m: map(int(0, 9), 2) }, { m: { old: 1, new1: 2, new2: 3 } }).m, { new1: 2, new2: 3 });
});

test('map に使えない名前を入れたら残さない', () => {
  const long = 'a'.repeat(65);
  assert.deepEqual(clean({ m: map(int(0, 9), 5) }, { m: { ok_1: 1, 'bad key': 2, [long]: 3 } }).m, { ok_1: 1 });
});

test('入れ子にこわれた値を入れたら奥の形までそろえる', () => {
  const shape = { player: { score: int(0, 10), name: str(4, 'なし') } };
  assert.deepEqual(clean(shape, { player: { score: 99, name: 5 } }), { player: { score: 10, name: 'なし' } });
});

test('fresh を呼んだら既定の値だけの新しい物を返す', () => {
  const shape = { n: int(0, 9, 2), a: list(int(0, 9), 3) };
  const a = fresh(shape), b = fresh(shape);
  a.a.push(1);
  assert.deepEqual(b, { n: 2, a: [] });
  assert.notEqual(a, b);
});
