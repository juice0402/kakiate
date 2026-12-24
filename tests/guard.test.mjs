// 連打の守り：同じボタンの連打・処理中・エラーのあと・処理中の印が自動でほどける
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeButton, wait } from './helpers.mjs';
import { CONFIG } from '../src/data/config.js';
import { act, busy, isBusy } from '../src/core/guard.js';
import { addScene, go } from '../src/core/scene.js';

test('同じボタンを速く2回押しても1回', async () => {
  const b = fakeButton();
  let n = 0;
  act(b, () => { n++; });
  await b.click(); await b.click();
  assert.equal(n, 1);
});

test('間をあければ、また押せる', async () => {
  const b = fakeButton();
  let n = 0;
  act(b, () => { n++; }, { gap: 20 });
  await b.click(); await wait(30); await b.click();
  assert.equal(n, 2);
});

test('中身がエラーでも、ボタンはもどる', async () => {
  const b = fakeButton();
  let n = 0;
  act(b, () => { n++; throw new Error('x'); }, { gap: 0 });
  await b.click();
  assert.equal(b.classList.has('is-acting'), false);
  await b.click();
  assert.equal(n, 2);
});

test('処理中（Promise）は受けない・終わったらもどる', async () => {
  const b = fakeButton();
  let n = 0, done;
  act(b, () => { n++; return new Promise((ok) => { done = ok; }); }, { gap: 0 });
  const first = b.click();
  await b.click();
  assert.equal(n, 1);
  done(); await first;
  await b.click();
  assert.equal(n, 2);
});

test('処理中の印は自動でほどける（止まったままにならない）', async () => {
  const t = CONFIG.busyTimeoutMs;
  CONFIG.busyTimeoutMs = 30;
  try {
    busy('load');
    assert.equal(isBusy('load'), true);
    await wait(60);
    assert.equal(isBusy('load'), false);
  } finally { CONFIG.busyTimeoutMs = t; }
});

test('disabled のボタンを押しても受けない', async () => {
  const b = fakeButton({ disabled: true });
  let n = 0; act(b, () => n++);
  await b.click();
  assert.equal(n, 0);
});

test('aria-disabled が true のボタンを押しても受けない', async () => {
  const b = fakeButton({ ariaDisabled: 'true' });
  let n = 0; act(b, () => n++);
  await b.click();
  assert.equal(n, 0);
});

test('場面の切りかえ中に押したら受けない', async () => {
  const b = fakeButton();
  let n = 0, click;
  act(b, () => n++);
  addScene('guard-test-changing', { enter() { click = b.click(); } });
  go('guard-test-changing'); await click;
  assert.equal(n, 0);
});

test('場面の切りかえの直後に押したら受けない', async () => {
  const b = fakeButton();
  let n = 0; act(b, () => n++);
  addScene('guard-test-after', {}); go('guard-test-after');
  await b.click();
  assert.equal(n, 0);
});

test('anyTime なら場面の切りかえの直後も受ける', async () => {
  const b = fakeButton();
  let n = 0; act(b, () => n++, { anyTime: true });
  addScene('guard-test-any', {}); go('guard-test-any');
  await b.click();
  assert.equal(n, 1);
});

test('終わらない Promise でも busyTimeoutMs でもどる', async () => {
  const t = CONFIG.busyTimeoutMs;
  CONFIG.busyTimeoutMs = 20;
  try {
    const b = fakeButton();
    act(b, () => new Promise(() => {}), { gap: 0, anyTime: true });
    await b.click();
    assert.equal(b.classList.has('is-acting'), false);
  } finally { CONFIG.busyTimeoutMs = t; }
});

test('reject する Promise でもボタンはもどる', async () => {
  const b = fakeButton();
  act(b, () => Promise.reject(new Error('x')), { gap: 0, anyTime: true });
  await b.click();
  assert.equal(b.classList.has('is-acting'), false);
});

test('busy を2回付けたら最初の時間ではほどけない', async () => {
  const t = CONFIG.busyTimeoutMs;
  CONFIG.busyTimeoutMs = 30;
  try {
    busy('twice'); await wait(20); busy('twice'); await wait(20);
    assert.equal(isBusy('twice'), true);
    await wait(20);
    assert.equal(isBusy('twice'), false);
  } finally { CONFIG.busyTimeoutMs = t; busy('twice', false); }
});
