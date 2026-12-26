// 工房に出す前の総点検（codex-irai#46）で直した所の確かめ
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULE, inkOf, newMatch, startRound, draw, answer, again, vote, view } from '../src/rules/match.js';
import { evidence } from '../server/src/logic.js';

test('消しゴムの線は、描いた量に数えない（白紙に消しゴムだけで相手が答えられるようにならない）', () => {
  const eraser = RULE.colors - 1;
  assert.equal(inkOf([[eraser, 10, 10, 200, 10, 300, 200]]), 0);
  const pen = inkOf([[0, 10, 10, 200, 10]]);
  assert.ok(pen > RULE.inkLine);
  assert.equal(inkOf([[0, 10, 10, 200, 10], [eraser, 0, 0, 400, 300]]), pen);
  assert.equal(inkOf([[eraser, 10, 10, 9999, 10]]), -1);   // 形の確かめは消しゴムにもする
});

test('同じ人の「もう一度」は、2回目から何も変えない（保存や知らせをくり返さない）', () => {
  const M = newMatch(Math.random);
  M.phase = 'done';
  assert.equal(again(M, 0, 1000, Math.random), 'wait');
  assert.equal(again(M, 0, 1100, Math.random), null);
  assert.equal(again(M, 0, 1200, Math.random), null);
  assert.deepEqual(M.again, [true, false]);
  M.swap = [true, false];   // 「べつの遊び」から「もう一度」に変えた：変わったので知らせる
  assert.equal(again(M, 0, 1300, Math.random), 'wait');
  assert.equal(again(M, 1, 1400, Math.random), 'start');
});

test('通報の証拠：同じ絵を2回入れない・大きすぎるときは古いセットから外す', () => {
  const line = (n) => [0, ...Array.from({ length: n * 2 }, (_, k) => (k * 7) % 300)];
  const M = { art: [[], [line(3)]], players: [{ word: 1 }, { word: 2 }], history: [{ words: [5, 6] }], gallery: [[[], [line(3)]]] };
  const a = evidence(M, 1, 120000);
  assert.equal(a.now, null); assert.equal(a.nowIsLast, true);
  assert.equal(a.sets.length, 1); assert.equal(a.sets[0].word, 6); assert.equal(a.word, 2);
  // 大きい絵が5セットぶん：入る分だけ（新しいほう）を残す
  const big = [line(3999)];
  const B = { art: [[], [line(5)]], players: [{ word: 1 }, { word: 2 }], history: [1, 2, 3, 4, 5].map((k) => ({ words: [k, k + 10] })), gallery: [1, 2, 3, 4, 5].map(() => [[], big]) };
  const b = evidence(B, 1, 60000);
  assert.ok(JSON.stringify(b).length <= 60000);
  assert.ok(b.sets.length >= 1 && b.sets.length < 5);
  assert.equal(b.cut, 5 - b.sets.length);
  assert.equal(b.sets[b.sets.length - 1].word, 15);   // いちばん新しいセットは残る
  assert.deepEqual(b.now, [line(5)]);
  // ホッケー（絵のない試合）でも落ちない
  assert.deepEqual(evidence({ players: [], history: [], gallery: [] }, 0, 1000), { now: null, word: null, sets: [] });
});

test('通報の証拠：外した数（cut）を入れた形で上限に入る（ぎりぎりの長さでも、こえない）', () => {
  const line = (n, a) => [0, ...Array.from({ length: n * 2 }, (_, k) => 100 + ((k * a) % 60))];
  const M = { art: [[], [line(3760, 7)]], players: [{ word: 101 }, { word: 105 }], history: [101, 102, 103, 104, 105].map((w) => ({ words: [w, w] })),
    gallery: [3999, 3740, 3740, 3740, 3760].map((n) => [[], [line(n, 7)]]) };
  // セットを1つ外すごとの長さの前後（±12）を、上限にしてためす
  let max = 1e9;
  for (let k = 0; k < 5; k++) {
    const len = JSON.stringify(evidence(M, 1, max)).length;
    for (let m = len - 12; m <= len + 12; m++) {
      const a = evidence(M, 1, m);
      if (a.sets.length) assert.ok(JSON.stringify(a).length <= m, `上限 ${m}：${JSON.stringify(a).length}`);
      assert.equal(a.cut || 0, 5 - a.sets.length);
    }
    max = len - 1;
  }
});

test('星をおくったかは、自分の見え方（myStar）にも出る：先に届いたほうで決まる', () => {
  const M = newMatch(Math.random);
  M.phase = 'judge'; M.players = [{ said: [], tries: [] }, { said: [], tries: [] }];
  assert.equal(vote(M, 0, true), true);
  assert.equal(vote(M, 0, false), false);   // 2回目は受けとらない
  assert.equal(view(M, 0, 0).myStar, true);
  assert.equal(view(M, 1, 0).gotStar, false);   // 終わるまでは相手に見せない
  assert.equal(vote(M, 1, false), true);
  assert.equal(view(M, 1, 0).myStar, false);
  assert.equal(view(M, 1, 0).gotStar, true);
});

test('人の字を届けない：k14 のころに始まったセット（tries がない）でも答えられ、相手に行くのは番号だけ', () => {
  const rand = () => 0.5, M = newMatch(rand); startRound(M, 0, rand);
  for (const p of M.players) delete p.tries;
  const b = M.begin, line = [[0, 0, 0, 120, 120]];
  draw(M, 0, line, b + 100); draw(M, 1, line, b + 100);
  assert.equal(answer(M, 0, 'ひみつのことば', b + 300), 'miss');
  const peer = view(M, 1, b + 400);
  assert.deepEqual(peer.peerTries, [-1]);
  assert.equal(JSON.stringify(peer).includes('ひみつ'), false);
  assert.equal('peerSaid' in peer, false);
});
