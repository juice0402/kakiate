// 対戦のきまり（src/rules/match.js）。GPT の試作の rules.mjs の境界の確かめを移して、足した
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULE, inkOf, newMatch, startRound, finishRound, finalArt, tick, nextWake, setOnline, draw, answer, vote, again, forfeit, walkout, view } from '../src/rules/match.js';
import { WORDS, SAMPLES } from '../src/data/words.js';

const seq = (s = 1) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
const LINE = [[0, 0, 0, 120, 120]];   // インク 約180（描いたと数える）
function init(t = 0) { const rand = seq(7), M = newMatch(rand); startRound(M, t, rand); return { M, rand, b: M.begin }; }
const wrongOf = (M, i) => M.players[i].options.find((w) => w !== M.players[1 - i].word);

test('お題の数が合っている・見本の絵は正しい形', () => {
  assert.equal(WORDS.length, RULE.words);
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const [k, s] of Object.entries(SAMPLES)) {
    assert.ok(WORDS.includes(k), k);
    const lines = s.split('|').map((a) => [0, ...a.split(' ').map(Number)]);
    assert.ok(inkOf(lines) > 0 && inkOf(lines) <= RULE.inkMax, k);
  }
});

test('セットの始まり：択は6つ・相手のお題が入る・自分のお題は入らない', () => {
  const { M, b } = init(1000);
  assert.equal(b, 1000 + RULE.leadMs);
  for (const i of [0, 1]) {
    const p = M.players[i], q = M.players[1 - i];
    assert.equal(p.options.length, RULE.options);
    assert.equal(new Set(p.options).size, RULE.options);
    assert.ok(p.options.includes(q.word) && !p.options.includes(p.word));
  }
  assert.equal(view(M, 0, 1000).lead, RULE.leadMs);
});

test('インク：形がちがう絵・上限をこえる絵は受けとらない', () => {
  assert.equal(inkOf([[0, 0, 0]]), RULE.inkLine);
  for (const bad of [null, [[0, 1]], [[6, 0, 0]], [[0, -1, 0]], [[0, 481, 0]], [[0, 0, 301]], [[0, 0.5, 0]], [[0, 0, 0, 1]], ['x']]) assert.equal(inkOf(bad), -1);
  const { M, b } = init();
  assert.equal(draw(M, 0, Array(10).fill([0, 0, 0, 480, 300]), b + 10), null);   // 試作と同じ：太い対角線10本は多すぎる
  assert.equal(view(M, 0, b + 10).sent, false);
  assert.equal(draw(M, 0, Array(RULE.maxLines + 1).fill([0, 0, 0]), b + 10), null);
});

test('絵は約5秒ごと・「よーい」の間は受けとらない・相手へは足した線だけ', () => {
  const { M, b } = init();
  assert.equal(draw(M, 0, LINE, b - 1), null);
  const r = draw(M, 0, LINE, b + 100);
  assert.deepEqual(r, { keep: 0, add: LINE, first: true });
  assert.equal(M.players[0].first, 100);
  const two = [...LINE, [1, 10, 10, 20, 20]];
  assert.equal(draw(M, 0, two, b + 100 + RULE.syncMs - 1), null);
  assert.deepEqual(draw(M, 0, two, b + 100 + RULE.syncMs), { keep: 1, add: [[1, 10, 10, 20, 20]], first: false });
  assert.deepEqual(draw(M, 0, [], b + 20000), { keep: 0, add: [], first: false });   // ぜんぶ消した
});

test('放置：2人とも描かないと両者失格（試作の30秒）', () => {
  const { M, rand, b } = init();
  assert.equal(tick(M, b + RULE.noDrawMs - 1, rand), false);
  assert.equal(nextWake(M), b + RULE.noDrawMs);
  assert.equal(tick(M, b + RULE.noDrawMs, rand), true);
  assert.equal(M.phase, 'done'); assert.equal(M.loser, 2);
});

test('放置：片方だけ描かないと、その人の負け', () => {
  const { M, rand, b } = init();
  draw(M, 0, LINE, b + 5000);
  tick(M, b + RULE.noDrawMs, rand);
  assert.equal(M.loser, 1);
});

test('切断：20秒つながらないと負け・もどれば続く', () => {
  let { M, rand, b } = init();
  draw(M, 0, LINE, b + 10); draw(M, 1, LINE, b + 10);
  setOnline(M, 1, false, b + 12000);
  assert.equal(tick(M, b + 12000 + RULE.offMs - 1, rand), false);
  assert.equal(tick(M, b + 12000 + RULE.offMs, rand), true);
  assert.equal(M.loser, 1);
  ({ M, rand, b } = init());
  draw(M, 0, LINE, b + 10); draw(M, 1, LINE, b + 10);
  setOnline(M, 1, false, b + 12000); setOnline(M, 1, true, b + 30000);
  assert.equal(tick(M, b + 40000, rand), false);
});

test('まちがえると5秒答えられない（試作の 5199 と 5200）', () => {
  const { M, b } = init();
  assert.equal(answer(M, 0, M.players[1].word, b + 50), null);   // 相手がまだ描いていない
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  const right = M.players[1].word, wrong = wrongOf(M, 0);
  assert.equal(answer(M, 0, wrong, b + 200), 'miss');
  assert.equal(answer(M, 0, right, b + 200 + RULE.lockMs - 1), null);
  assert.equal(answer(M, 0, wrong, b + 200 + RULE.lockMs), null);   // 同じまちがいは選べない
  assert.equal(answer(M, 0, right, b + 200 + RULE.lockMs), 'hit');
  assert.equal(answer(M, 0, right, b + 9000), null);   // 2回は当てられない
  assert.equal(answer(M, 0, 999, b + 9000), null);
});

test('残り1秒の入力は数える・時間ぴったりは数えない', () => {
  let { M, rand, b } = init();
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  assert.equal(answer(M, 0, M.players[1].word, M.end - 1), 'hit');
  assert.equal(tick(M, M.end, rand), true);
  assert.equal(M.phase, 'result');
  assert.equal(M.history[0].gain[0][0], RULE.hit);   // 残り0秒＝100点ちょうど
  ({ M, rand, b } = init());
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  assert.equal(answer(M, 0, M.players[1].word, M.end), null);
  assert.equal(draw(M, 0, [...LINE, [0, 1, 1]], M.end), null);
});

test('点：当てた人＝100＋残りの秒−15×まちがい／描いた人＝60＋描きはじめの残りの秒の半分', () => {
  const { M, b } = init();
  draw(M, 0, LINE, b + 1000); draw(M, 1, LINE, b + 3000);
  answer(M, 0, wrongOf(M, 0), b + 4000);
  answer(M, 0, M.players[1].word, b + 15000);   // 残り60秒・まちがい1
  answer(M, 1, M.players[0].word, b + 25000);   // 残り50秒 → 2人とも当てたので終わり
  assert.equal(M.phase, 'result');
  assert.deepEqual(M.history[0].gain, [[100 + 60 - 15, 60 + 37], [100 + 50, 60 + 36]]);
  assert.deepEqual(M.score, [242, 246]);
  assert.equal(M.gallery[0][0], LINE);
});

test('当てられなければ0点（まちがいの減点もなし＝試作のコードのとおり）', () => {
  const { M, rand, b } = init();
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, wrongOf(M, 0), b + 500);
  tick(M, M.end, rand);
  assert.deepEqual(M.score, [0, 0]);
});

function playAll(M, rand) {
  for (let n = 1; n <= RULE.rounds; n++) {
    assert.equal(M.round, n); assert.equal(M.phase, 'play');
    const b = M.begin;
    draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
    answer(M, 0, M.players[1].word, b + 2000); answer(M, 1, M.players[0].word, b + 3000);
    if (n < RULE.rounds) { assert.equal(M.phase, 'result'); assert.equal(tick(M, M.end - 1, rand), false); tick(M, M.end, rand); }
  }
}

test('5セット → 最終審査 → 終わり → もう一度', () => {
  const { M, rand } = init();
  playAll(M, rand);
  assert.equal(M.phase, 'judge');
  assert.equal(M.history.length, 5); assert.equal(M.gallery.length, 5);
  const before = M.score.slice();
  assert.equal(vote(M, 0, true), true);
  assert.equal(vote(M, 0, true), false);   // 連打しても星は1つ
  assert.deepEqual(M.score, [before[0], before[1] + RULE.star]);
  assert.equal(view(M, 0, M.end - 5).ready, true);
  vote(M, 1, false);
  assert.equal(M.phase, 'done');
  assert.deepEqual(M.score, [before[0], before[1] + RULE.star]);
  assert.equal(again(M, 0, M.end + 100, rand), 'wait');
  assert.equal(view(M, 1, M.end + 100).peerAgain, true);
  assert.equal(again(M, 1, M.end + 200, rand), 'start');
  assert.equal(M.round, 1); assert.equal(M.phase, 'play'); assert.deepEqual(M.score, [0, 0]); assert.equal(M.history.length, 0);
});

test('最終審査は30秒で終わる・相手が出たら もう一度はできない', () => {
  const { M, rand } = init();
  playAll(M, rand);
  assert.equal(nextWake(M), M.end);
  assert.equal(tick(M, M.end, rand), true);
  assert.equal(M.phase, 'done');
  forfeit(M, 1, M.end + 1);
  assert.equal(again(M, 0, M.end + 2, rand), null);
  assert.equal(view(M, 0, M.end + 2).peerGone, true);
});

test('遊んでいる間に出ると その人の負け', () => {
  let { M, b } = init();
  forfeit(M, 0, b + 5000);
  assert.equal(M.phase, 'done'); assert.equal(M.loser, 0);
  ({ M, b } = init());
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, M.players[1].word, b + 2000); answer(M, 1, M.players[0].word, b + 3000);
  forfeit(M, 1, M.end - 1);   // 途中結果の間
  assert.equal(M.phase, 'done'); assert.equal(M.loser, 1);
});

test('見せる形に 相手のお題は入らない・JSON にして もどしても同じに進む', () => {
  const { M, rand, b } = init();
  const v = view(M, 0, b);
  assert.equal(v.word, M.players[0].word);
  assert.equal(Object.values(v).includes(M.players[1].word), false);
  const copy = JSON.parse(JSON.stringify(M));   // サーバーの保存（off の Infinity などが まざらない）
  draw(copy, 0, LINE, b + 100);
  assert.equal(tick(copy, b + RULE.noDrawMs, rand), true);
  assert.equal(copy.loser, 1);
});

test('さいごの絵：セットが終わって2秒までに1回だけ・点は変わらない', () => {
  const { M, b } = init();
  const more = [...LINE, [2, 5, 5, 90, 90]];
  assert.equal(finalArt(M, 0, 1, more, b + 50), false);   // 遊んでいる間は だめ
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, M.players[1].word, b + 2000); answer(M, 1, M.players[0].word, b + 3000);
  const score = M.score.slice();
  assert.equal(finalArt(M, 0, 2, more, b + 3100), false);   // セットの番号がちがう
  assert.equal(finalArt(M, 0, 1, Array(10).fill([0, 0, 0, 480, 300]), b + 3100), false);
  assert.equal(finalArt(M, 0, 1, more, b + 3100), true);
  assert.equal(finalArt(M, 0, 1, LINE, b + 3200), false);   // 2回目は受けとらない
  assert.equal(finalArt(M, 1, 1, more, b + 3000 + RULE.finMs + 1), false);   // おそすぎ
  assert.deepEqual(M.gallery[0], [more, LINE]);
  assert.deepEqual(M.score, score);
});

test('通報して出る：その場で終わり・勝ち負けなし・とちゅうのセットの点は入らない・もう一度はできない', () => {
  const { M, rand, b } = init();
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, M.players[1].word, b + 2000);
  walkout(M, 0, b + 3000);
  assert.equal(M.phase, 'done'); assert.equal(M.loser, null); assert.deepEqual(M.score, [0, 0]); assert.equal(M.history.length, 0);
  assert.equal(view(M, 1, b + 3000).peerGone, true);
  assert.equal(again(M, 1, b + 4000, rand), null);
  assert.equal(tick(M, b + 99999, rand), false);
});
