// お金とごほうび：マイナス・NaN・上限・足りないとき・give のエラー・1回だけのごほうび
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeStorage } from './helpers.mjs';
import { CONFIG } from '../src/data/config.js';
import { load, data } from '../src/core/save.js';
import { add, spend, grant, grantRun, coin } from '../src/core/wallet.js';

const fresh = () => { globalThis.localStorage = fakeStorage(); load(); };

test('add：正の整数だけ足す（マイナス・NaN・Infinity・字は足さない・小数は切る）', () => {
  fresh();
  assert.equal(add(-5), false);
  assert.equal(add(NaN), false);
  assert.equal(add(Infinity), false);
  assert.equal(add('10'), false);
  assert.equal(add(2.9), true);
  assert.equal(coin(), 2);
});

test('add：上限をこえない', () => {
  fresh();
  data.wallet.coin = CONFIG.maxCoin - 1;
  add(100);
  assert.equal(coin(), CONFIG.maxCoin);
});

test('spend：足りないときは引かない・give も呼ばない', () => {
  fresh();
  add(10);
  let gave = 0;
  assert.equal(spend(11, () => gave++), false);
  assert.equal(coin(), 10);
  assert.equal(gave, 0);
});

test('spend：give がエラーなら、引いた分をもどす', () => {
  fresh();
  add(10);
  assert.equal(spend(5, () => { throw new Error('x'); }), false);
  assert.equal(coin(), 10);
});

test('grant：同じ id は1回だけ（連打・二重の enter）', () => {
  fresh();
  let n = 0;
  assert.equal(grant('run-1', () => { n++; add(5); }), true);
  assert.equal(grant('run-1', () => { n++; add(5); }), false);
  assert.equal(n, 1);
  assert.equal(coin(), 5);
});

test('grant：fn がエラーなら印を残さない（もう一度もらえる）', () => {
  fresh();
  assert.equal(grant('run-2', () => { throw new Error('x'); }), false);
  assert.equal(grant('run-2', () => {}), true);
});

test('add(0) を呼んだら足さない', () => {
  fresh();
  assert.equal(add(0), false);
  assert.equal(coin(), 0);
});

test('spend(0) を呼んだら引かない', () => {
  fresh(); add(5);
  assert.equal(spend(0), false);
  assert.equal(coin(), 5);
});

test('spend にマイナスや NaN を渡したら引かない', () => {
  fresh(); add(5);
  assert.equal(spend(-1), false);
  assert.equal(spend(NaN), false);
  assert.equal(coin(), 5);
});

test('spend に give がなくてもお金を引く', () => {
  fresh(); add(5);
  assert.equal(spend(2), true);
  assert.equal(coin(), 3);
});

test('grant の id が長すぎたら受けない', () => {
  fresh();
  assert.equal(grant('a'.repeat(65), () => add(1)), false);
  assert.equal(coin(), 0);
});

test('grant の id に使えない字があったら受けない', () => {
  fresh();
  assert.equal(grant('bad id!', () => add(1)), false);
  assert.equal(coin(), 0);
});

test('grant の印は消えない（たくさんもらっても、前の id はもう一度もらえない）', () => {
  fresh();
  for (let i = 0; i < 600; i++) assert.equal(grant(`reward-${i}`), true);
  assert.equal(grant('reward-0', () => add(1)), false);
  assert.equal(coin(), 0);
  assert.equal(Object.keys(data.got).length, 600);
});

test('grant の印が grantMax に届いたら、新しい id は受けない（前の id も2回入らない）', () => {
  const max = CONFIG.grantMax;
  CONFIG.grantMax = 3;
  try {
    fresh();
    for (const id of ['a', 'b', 'c']) assert.equal(grant(id), true);
    assert.equal(grant('d', () => add(1)), false);
    assert.equal(grant('a', () => add(1)), false);
    assert.equal(coin(), 0);
  } finally { CONFIG.grantMax = max; }
});

test('grantRun：同じ結果は1回だけ・印は新しい方から runKeep こだけ残す', () => {
  fresh();
  assert.equal(grantRun('run-1', () => add(5)), true);
  assert.equal(grantRun('run-1', () => add(5)), false);
  assert.equal(coin(), 5);
  for (let i = 2; i <= CONFIG.runKeep + 5; i++) grantRun(`run-${i}`);
  assert.equal(Object.keys(data.runs).length, CONFIG.runKeep);
  assert.equal(data.runs[`run-${CONFIG.runKeep + 5}`], 1);
  assert.equal(data.runs['run-1'], undefined);
});
