import test from 'node:test';
import assert from 'node:assert/strict';
import { artSender, applyArt } from '../src/rules/art-sync.js';
import { newMatch, startRound, draw, view, RULE } from '../src/rules/match.js';

function setup() {
  const rand = () => 0.5, M = newMatch(rand);
  startRound(M, 0, rand);
  return M;
}

test('差分で加筆・線の伸び・取り消し・全消し。送信済みの絵は書き換わらない', () => {
  const sender = artSender(), M = setup(), lines = [[0, 5, 10, 180, 220]];
  let peer = [], t = M.begin;
  function send() {
    let m;
    assert.ok(sender.draw(1, lines, o => { m = structuredClone(o); return true; }));
    const d = draw(M, 0, undefined, t, m);
    assert.ok(d);
    peer = applyArt(peer, d);
    assert.deepEqual(peer, lines);
    assert.deepEqual(M.art[0], lines);
    t += RULE.syncMs;
    return m;
  }
  assert.equal(send().base, 0);
  const before = peer;
  lines[0].push(99, 110);
  lines.push([2, 8, 9]);
  const patch = send();
  assert.deepEqual(patch.tail, [99, 110]);
  assert.deepEqual(patch.add, [[2, 8, 9]]);
  assert.equal(before[0].length, 5);
  lines.pop(); assert.equal(send().keep, 1);
  lines[0][1] = 0; assert.equal(send().keep, 0);
  lines.pop(); assert.deepEqual(send().add, []);
  assert.equal(view(M, 0, t).artRev, 5);
  sender.draw(1, lines, () => assert.fail('変化なし'));
  sender.final(1, lines, 5, () => assert.fail('確認済み'));
  const msgs = [];
  sender.final(1, lines, 4, o => msgs.push(o));
  assert.deepEqual(msgs, [{ t: 'fin', r: 1, lines: [] }]);
  lines.push([0, 1, 2]);
  sender.final(1, lines, 5, o => msgs.push(o));
  assert.deepEqual(msgs[1].lines, lines);
});

test('送信失敗・時間差・切断復帰でも古い版を重ねず、消去も再送する', () => {
  const sender = artSender(), lines = [[0, 0, 0, 90, 120]], M = setup();
  let m;
  const tx = o => { m = structuredClone(o); return true; };
  assert.equal(sender.draw(1, lines, () => false), false);
  sender.draw(1, lines, tx);
  assert.equal(m.base, 0);
  assert.ok(draw(M, 0, null, M.begin, m));
  sender.draw(1, [], tx);
  assert.equal(draw(M, 0, null, M.begin + 100, m), null);
  assert.equal(sender.retry(2, 0), false);
  assert.ok(sender.retry(1, 1));
  sender.draw(1, [], tx);
  assert.ok(draw(M, 0, null, M.begin + RULE.syncMs, m));
  assert.deepEqual(M.art[0], []);
  sender.reset(1, lines, 8);
  sender.draw(1, [...lines, [1, 4, 9]], tx);
  assert.equal(m.base, 8); assert.equal(m.keep, 1);
  sender.draw(2, lines, tx);
  assert.equal(m.base, 0); assert.equal(m.keep, 0);
});

test('差分の合計にも線と数字の上限を適用。壊れた座標・古い版は保存しない', () => {
  const M = setup(), first = [[0, 0, 0, 200, 200]];
  draw(M, 0, first, M.begin);
  const t = M.begin + RULE.syncMs;
  const send = patch => draw(M, 0, null, t, { base: 1, keep: 1, add: [], ...patch });
  for (const bad of [{base:0}, {base:2}, {keep:-1}, {keep:1.5}, {keep:2}, {add:null}, {add:[null]},
    {add:[[9, 0, 0]]}, {tail:[0]}, {tail:[0, RULE.H+1]}, {tail:[-1, 0]}, {tail:[1.5, 4]},
    {keep:0, tail:[0, 0]}, {tail:Array(RULE.maxNums-4).fill(0)}, {add:Array(RULE.maxLines).fill([1, 0, 0])}]) {
    assert.equal(send(bad), null);
    assert.deepEqual(M.art[0], first);
    assert.equal(M.players[0].rev, 1);
  }
  assert.ok(send({add:[[1, ...Array(RULE.maxNums-6).fill(0)]]}));
  assert.equal(M.art[0].flat().length, RULE.maxNums);
});
