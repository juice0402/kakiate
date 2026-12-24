import test from 'node:test';
import assert from 'node:assert/strict';
import { start, pause, resume, freeze, step, onTick, setIntervalMs } from '../src/core/loop.js';

test('静止画面・一時停止・復帰・場面変更でタイマーを重複させない', (t) => {
  const pending = new Map();
  let id = 0, count = 0;
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    pending.set(++id, { fn, ms });
    return id;
  });
  t.mock.method(globalThis, 'clearTimeout', (key) => pending.delete(key));
  function fire(ms) {
    assert.equal(pending.size, 1);
    const [key, task] = pending.entries().next().value;
    assert.equal(task.ms, ms);
    pending.delete(key);
    task.fn();
  }
  onTick(() => { if (++count === 1) setIntervalMs(100); });
  start();
  assert.equal(pending.size, 0);
  setIntervalMs(33);
  fire(33);
  fire(100);
  pause();
  assert.equal(pending.size, 0);
  resume(); resume();
  fire(100);
  freeze(true);
  step(2);
  assert.equal(count, 5);
  assert.equal(pending.size, 0);
  freeze(false);
  fire(100);
  setIntervalMs(0);
  assert.equal(pending.size, 0);
});
