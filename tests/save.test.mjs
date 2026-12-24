// セーブ：読み書き・こわれた値・こわれた JSON・前の版からの移しかえ・?scene= のときは書かない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeStorage } from './helpers.mjs';
import { CONFIG } from '../src/data/config.js';
import { MIGRATE } from '../src/data/save-migrate.js';
import { load, data, opt, saveNow, saveKey, resetAll, awayMs, saveOpt, markDirty } from '../src/core/save.js';

const K = () => saveKey();
const put = (obj) => JSON.stringify({ v: CONFIG.saveVersion, at: 1, data: obj });

test('はじめて：既定の値で始まる', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(load(), 'new');
  assert.equal(data.wallet.coin, 0);
  assert.equal(data.color, 'red');
});

test('書いて読みなおすと同じ', () => {
  globalThis.localStorage = fakeStorage();
  load();
  data.wallet.coin = 123; data.items.blue = 1;
  saveNow();
  data.wallet.coin = 0;
  assert.equal(load(), 'loaded');
  assert.equal(data.wallet.coin, 123);
  assert.equal(data.items.blue, 1);
});

test('こわれた値はそろえる（NaN・マイナス・大きすぎ・型ちがい・知らない項目）', () => {
  globalThis.localStorage = fakeStorage({ [K()]: put({ wallet: { coin: -5 }, best: 1e20, plays: 'x', color: 'purple', hack: 1, items: { ok: 3, 'bad key!': 1 } }) });
  load();
  assert.equal(data.wallet.coin, 0);
  assert.equal(data.best, 999999999);
  assert.equal(data.plays, 0);
  assert.equal(data.color, 'red');
  assert.equal('hack' in data, false);
  assert.deepEqual(data.items, { ok: 3 });
});

test('こわれた JSON は .broken に写して新しく始める（止まらない）', () => {
  const s = fakeStorage({ [K()]: '{"v":1,"data":{' });
  globalThis.localStorage = s;
  assert.equal(load(), 'broken');
  assert.equal(s.getItem(`${K()}.broken`), '{"v":1,"data":{');
  assert.equal(data.wallet.coin, 0);
});

test('前の版のセーブ（tests/fixtures/save-v1.json）が読める', () => {
  const text = readFileSync(new URL('./fixtures/save-v1.json', import.meta.url), 'utf8');
  globalThis.localStorage = fakeStorage({ [saveKey(1)]: text });
  const st = load();
  assert.ok(['loaded', 'migrated'].includes(st));
  assert.equal(data.wallet.coin, 345);
  assert.equal(data.best, 58);
});

test('版を上げたら、前の版のキーから移しかえる（前のキーは残す）', () => {
  const v = CONFIG.saveVersion;
  CONFIG.saveVersion = v + 1;
  MIGRATE[v] = (d) => ({ ...d, wallet: { coin: (d.wallet?.coin || 0) * 2 } });
  try {
    const s = fakeStorage({ [saveKey(v)]: JSON.stringify({ v, at: 1, data: { wallet: { coin: 10 } } }) });
    globalThis.localStorage = s;
    assert.equal(load(), 'migrated');
    assert.equal(data.wallet.coin, 20);
    assert.ok(s.getItem(saveKey(v + 1)));
    assert.ok(s.getItem(saveKey(v)));
  } finally {
    CONFIG.saveVersion = v;
    delete MIGRATE[v];
  }
});

test('?scene= のとき（off）は読まない・書かない', () => {
  const s = fakeStorage({ [K()]: put({ wallet: { coin: 99 } }) });
  globalThis.localStorage = s;
  assert.equal(load({ off: true }), 'off');
  assert.equal(data.wallet.coin, 0);
  data.wallet.coin = 5;
  assert.equal(saveNow(), false);
  assert.equal(JSON.parse(s.getItem(K())).data.wallet.coin, 99);
});

test('書けない端末（容量いっぱい）でも止まらない', () => {
  globalThis.localStorage = fakeStorage({}, { full: true });
  load();
  assert.equal(saveNow(), false);
});

test('最初から：セーブは消えて、設定は残る', () => {
  globalThis.localStorage = fakeStorage();
  load();
  opt.bgm = 10; saveOpt();
  data.wallet.coin = 50; saveNow();
  resetAll();
  load();
  assert.equal(data.wallet.coin, 0);
  assert.equal(opt.bgm, 10);
});

test('留守の時間：時計が戻ってもマイナスにならない・上限つき', () => {
  globalThis.localStorage = fakeStorage({ [K()]: put({ lastAt: 5000 }) });
  load({ now: 1000 });
  assert.equal(awayMs(), 0);
  globalThis.localStorage = fakeStorage({ [K()]: put({ lastAt: 1 }) });
  load({ now: 1e12 });
  assert.equal(awayMs(), CONFIG.offlineMaxHours * 3600e3);
});

test('opt にこわれた値があったら既定の値にそろえる', () => {
  globalThis.localStorage = fakeStorage({ [`${CONFIG.id}.opt`]: JSON.stringify({ bgm: '大', se: -1, mute: 'はい' }) });
  load();
  assert.equal(typeof opt.bgm, 'number');
  assert.equal(typeof opt.se, 'number');
  assert.equal(typeof opt.mute, 'boolean');
});

test('wallet が字・null・配列だったら既定の値にそろえる', () => {
  for (const wallet of ['x', null, []]) {
    globalThis.localStorage = fakeStorage({ [K()]: put({ wallet }) });
    load();
    assert.deepEqual(data.wallet, { coin: 0 });
  }
});

test('data が null や配列の JSON でも新しく始める', () => {
  for (const value of [null, []]) {
    globalThis.localStorage = fakeStorage({ [K()]: JSON.stringify({ v: CONFIG.saveVersion, at: 1, data: value }) });
    load();
    assert.equal(data.wallet.coin, 0);
  }
});

test('前の版のキーがこわれていたら .broken に写して新しく始める', () => {
  const v = CONFIG.saveVersion;
  CONFIG.saveVersion = v + 1;
  try {
    const key = saveKey(v), s = fakeStorage({ [key]: '{broken' });
    globalThis.localStorage = s;
    assert.equal(load(), 'broken');
    assert.equal(s.getItem(`${key}.broken`), '{broken');
    assert.equal(data.wallet.coin, 0);
  } finally { CONFIG.saveVersion = v; }
});

test('MIGRATE がない版からは移しかえず新しく始める', () => {
  const v = CONFIG.saveVersion;
  CONFIG.saveVersion = v + 1;
  try {
    globalThis.localStorage = fakeStorage({ [saveKey(v)]: put({ wallet: { coin: 8 } }) });
    assert.equal(load(), 'broken');
    assert.equal(data.wallet.coin, 0);
  } finally { CONFIG.saveVersion = v; }
});

test('2版とぶときは順に2回移しかえる', () => {
  const v = CONFIG.saveVersion;
  CONFIG.saveVersion = v + 2;
  MIGRATE[v] = (d) => ({ ...d, wallet: { coin: d.wallet.coin + 2 } });
  MIGRATE[v + 1] = (d) => ({ ...d, wallet: { coin: d.wallet.coin * 3 } });
  try {
    globalThis.localStorage = fakeStorage({ [saveKey(v)]: put({ wallet: { coin: 4 } }) });
    assert.equal(load(), 'migrated');
    assert.equal(data.wallet.coin, 18);
  } finally {
    CONFIG.saveVersion = v;
    delete MIGRATE[v]; delete MIGRATE[v + 1];
  }
});

test('移しかえたら2つ前の版のキーは消える', () => {
  const v = CONFIG.saveVersion;
  CONFIG.saveVersion = v + 2;
  MIGRATE[v] = (d) => d; MIGRATE[v + 1] = (d) => d;
  try {
    const old = saveKey(v), s = fakeStorage({ [old]: put({ wallet: { coin: 4 } }) });
    globalThis.localStorage = s;
    load();
    assert.equal(s.getItem(old), null);
  } finally {
    CONFIG.saveVersion = v;
    delete MIGRATE[v]; delete MIGRATE[v + 1];
  }
});

test('resetAll で .broken と前の版も消して opt は残す', () => {
  const s = fakeStorage({ [`${K()}.broken`]: 'x', [saveKey(CONFIG.saveVersion - 1)]: 'old', [`${CONFIG.id}.opt`]: JSON.stringify({ bgm: 20 }) });
  globalThis.localStorage = s;
  load(); resetAll();
  assert.equal(s.getItem(`${K()}.broken`), null);
  assert.equal(s.getItem(saveKey(CONFIG.saveVersion - 1)), null);
  assert.ok(s.getItem(`${CONFIG.id}.opt`));
});

test('markDirty を何回呼んでも1秒の中に書くのは1回', async () => {
  const s = fakeStorage();
  let writes = 0, set = s.setItem;
  s.setItem = (...args) => { writes++; set(...args); };
  globalThis.localStorage = s;
  load(); saveNow(); writes = 0;
  markDirty(); markDirty(); markDirty();
  await new Promise((ok) => setTimeout(ok, 1050));
  assert.equal(writes, 1);
});
