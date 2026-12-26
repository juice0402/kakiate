// Game Center の実績：変わったしゅんかんだけ数える・ともだちとの対戦だけ・入り直しや切断では数えない・id は gamecenter.json と同じ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeStorage } from './helpers.mjs';
import { load, data } from '../src/core/save.js';
import { gcTrack, gcReset, GC } from '../src/game/gc.js';
import { RULE } from '../src/rules/match.js';
import { ICE } from '../src/rules/hockey.js';

const fresh = () => { globalThis.localStorage = fakeStorage(); load(); gcReset(); };
const got = () => Object.keys(data.ach).sort();
const V = (o) => ({ g: 1, i: 0, round: 1, phase: 'play', hit: false, solved: false, miss: 0, loser: null, ...o });
const ice = (phase, me, you, o = {}) => ({ g: 1, i: 0, round: 0, phase, loser: null, ice: { score: [me, you] }, ...o });
// 1試合を通す：each(セット) → [自分が当てたか, 相手が当てたか, まちがいの数]
function playMatch(each, g = 1) {
  let prev = null;
  for (let r = 1; r <= RULE.rounds; r++) {
    const [hit, solved, miss] = each(r);
    const a = V({ g, round: r }); gcTrack('net', prev, a);
    const b = V({ g, round: r, hit, miss }); gcTrack('net', a, b);
    const c = V({ g, round: r, hit, miss, solved }); gcTrack('net', b, c);
    prev = V({ g, round: r, hit, miss, solved, phase: r < RULE.rounds ? 'result' : 'judge' }); gcTrack('net', c, prev);
  }
  const end = { ...prev, phase: 'done' }; gcTrack('net', prev, end);
}

test('id は docs/kobo/gamecenter.json と同じ12こ・合計1000点まで', () => {
  const gc = JSON.parse(readFileSync(new URL('../docs/kobo/gamecenter.json', import.meta.url), 'utf8'));
  const src = readFileSync(new URL('../src/game/gc.js', import.meta.url), 'utf8');
  const used = [...src.matchAll(/take\('([a-z0-9_]+)'\)/g)].map((m) => `kakiate_${m[1]}`);
  assert.deepEqual([...new Set(used)].sort(), gc.achievements.map((a) => a.id).sort());
  assert.equal(gc.achievements.length, 12);
  assert.ok(gc.achievements.reduce((n, a) => n + a.points, 0) <= 1000);
  for (const a of gc.achievements) for (const loc of ['ja', 'en-US']) for (const k of ['name', 'before', 'after']) assert.ok(a[loc][k], `${a.id} ${loc} ${k}`);
});

test('ともだちと：当てた・当ててもらった・1回目で当てた・2人ともぜんぶ・さいごまで', () => {
  fresh();
  playMatch(() => [true, true, 0]);
  assert.deepEqual(got(), ['kakiate_all_both', 'kakiate_got_first', 'kakiate_hit_clean', 'kakiate_hit_first', 'kakiate_pair_first']);
  assert.equal(data.gcHit, RULE.rounds);
  assert.equal(data.gcGot, RULE.rounds);
  assert.equal(data.gcPair, 1);
});

test('まちがえてから当てたら「一発回答」はなし・1セットでも外したら「以心伝心」はなし', () => {
  fresh();
  playMatch((r) => [true, r !== 3, 2]);
  assert.deepEqual(got(), ['kakiate_got_first', 'kakiate_hit_first', 'kakiate_pair_first']);
});

test('ひとり練習は「はじめの一筆」だけ（当てた数は数えない）', () => {
  fresh();
  const a = V({ round: RULE.rounds }), b = V({ round: RULE.rounds, hit: true }), c = { ...b, phase: 'done' };
  gcTrack('solo', null, a); gcTrack('solo', a, b); gcTrack('solo', b, c);
  assert.deepEqual(got(), ['kakiate_solo_first']);
  assert.equal(data.gcHit, 0);
});

test('入り直し（前の知らせがない）・次の試合のはじめ・切断で終わった試合は数えない', () => {
  fresh();
  gcTrack('net', null, V({ hit: true, solved: true }));                       // 入り直したら、もう当たっていた
  gcTrack('net', V({ g: 1, hit: false }), V({ g: 2, hit: true }));              // 試合の番号がちがう
  const a = V({ round: 2 }); gcTrack('net', null, a);
  gcTrack('net', a, V({ round: 2, phase: 'done', loser: 1 }));                  // 相手が出て終わり
  assert.deepEqual(got(), []);
  assert.equal(data.gcHit + data.gcGot + data.gcPair, 0);
});

test('合計の実績：名探偵・画伯・常連さん', () => {
  fresh();
  data.gcHit = GC.hitMany - 1; data.gcGot = GC.gotMany - 1; data.gcPair = GC.pairMany - 1;
  const a = V({}), b = V({ hit: true, miss: 1 }), c = V({ hit: true, miss: 1, solved: true });
  gcTrack('net', null, a); gcTrack('net', a, b); gcTrack('net', b, c);
  assert.ok(data.ach.kakiate_hit_100 && data.ach.kakiate_got_50);
  assert.ok(!data.ach.kakiate_pair_30);
  const h0 = ice('hockey', ICE.points - 1, 1), h1 = ice('done', ICE.points, 1, { loser: 1 });
  gcTrack('net', null, h0); gcTrack('net', h0, h1);
  assert.ok(data.ach.kakiate_pair_30);
});

test('ホッケー：点で決まった試合だけ・勝ち・完封（自分の席の点で見る）', () => {
  fresh();
  let a = ice('hockey', 1, 0), b = ice('done', 1, 0, { loser: 1 });             // 相手が出て終わり
  gcTrack('net', null, a); gcTrack('net', a, b);
  assert.deepEqual(got(), []);
  a = ice('hockey', 1, ICE.points - 1, { g: 2 }); b = ice('done', 1, ICE.points, { g: 2, loser: 0 });   // 負け
  gcTrack('net', null, a); gcTrack('net', a, b);
  assert.deepEqual(got(), ['kakiate_hockey_first']);
  a = ice('hockey', 0, ICE.points - 1, { g: 3, i: 1 }); b = ice('done', 0, ICE.points, { g: 3, i: 1, loser: 0 });   // 席1で完封勝ち
  gcTrack('net', null, a); gcTrack('net', a, b);
  assert.deepEqual(got(), ['kakiate_hockey_first', 'kakiate_hockey_shutout', 'kakiate_hockey_win']);
  assert.equal(data.gcPair, 2);
});
