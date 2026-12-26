// 対戦のきまり（src/rules/match.js）。GPT の試作の rules.mjs の境界の確かめを移して、足した
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULE, inkOf, dealWords, newMatch, startRound, finishRound, finalArt, tick, reveal, advance, nextWake, setOnline, draw, answer, vote, again, forfeit, walkout, view } from '../src/rules/match.js';
import { readAnswer, soundKey, wordOf, answerText, hintOf } from '../src/rules/answer.js';
import { WORDS, WORD_LV, SAMPLES } from '../src/data/words.js';
import { LANGS } from '../src/data/lang/index.js';

const seq = (s = 1) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };
const LINE = [[0, 0, 0, 120, 120]];   // インク 約180（描いたと数える）
function init(t = 0) { const rand = seq(7), M = newMatch(rand); startRound(M, t, rand); return { M, rand, b: M.begin }; }
const right = (M, i) => answerText(M.players[1 - i].word);   // 席 i の人が打つ正解（相手のお題の字）
const wrongOf = (M, i) => answerText([0, 1, 2].find((w) => w !== M.players[1 - i].word));   // お題の表にある、はずれの言葉

test('お題の数が合っている・見本の絵は正しい形', () => {
  assert.equal(WORDS.length, RULE.words);
  assert.equal(new Set(WORDS).size, WORDS.length);
  for (const [k, s] of Object.entries(SAMPLES)) {
    assert.ok(WORDS.includes(k), k);
    const lines = s.split('|').map((a) => [0, ...a.split(' ').map(Number)]);
    assert.ok(inkOf(lines) > 0, k);
  }
});

test('セットの始まり：2人のお題はちがう・1セット目は「よーい」', () => {
  const { M, b } = init(1000);
  assert.equal(b, 1000 + RULE.leadMs);
  assert.notEqual(M.players[0].word, M.players[1].word);
  assert.equal(view(M, 0, 1000).lead, RULE.leadMs);
});

test('答えの字：カタカナ・半角・空白はそろえる／漢字・英字・絵文字・長すぎは受けとらない', () => {
  for (const x of ['りんご', 'リンゴ', 'ﾘﾝｺﾞ', ' り　ん・ご ']) assert.equal(readAnswer(x), 'りんご', x);
  for (const x of ['林檎', 'ringo', 'りんご1', 'ねこ🐱', '', '   ', 'あ'.repeat(17), null, 12, 'あ'.repeat(65)]) assert.equal(readAnswer(x), null, String(x));
  assert.equal(readAnswer('ギタ〜'), 'ぎたー');
});

test('答えの字：のばす音のゆれと別の言い方も正解・表にない言葉は -1', () => {
  const at = (id) => WORDS.indexOf(id);
  for (const [x, id] of [['けえき', 'cake'], ['ケーキ', 'cake'], ['たいよー', 'sun'], ['おひさま', 'sun'], ['とけー', 'clock'], ['ひこーき', 'airplane'], ['どうなつ', 'donut'], ['チャリ', 'bicycle'], ['ふーせん', 'balloon'], ['き', 'tree']]) assert.equal(wordOf(readAnswer(x)), at(id), x);
  for (const x of ['ばいおりん', 'ひみつのことば', 'ぽぽちのえ']) assert.equal(wordOf(readAnswer(x)), -1, x);   // 確かめの道具が「表にない言葉」として使う字（お題に足さない）
  assert.equal(soundKey('こーひー'), soundKey('こうひい'));
});

test('言葉の表：どのお題も かなで答えられる・別の言い方が ほかのお題とかぶらない', () => {
  const seen = new Map();
  WORDS.forEach((id, w) => {
    const list = [LANGS.ja.words[id], ...((LANGS.ja.alt || {})[id] || [])];
    for (const a of list) {
      const k = readAnswer(a);
      assert.ok(k, a);
      assert.equal(wordOf(k), w, a);
      const key = soundKey(k);
      assert.ok(!seen.has(key) || seen.get(key) === w, a);
      seen.set(key, w);
    }
    assert.equal(wordOf(readAnswer(answerText(w))), w);
  });
  for (const id of Object.keys(LANGS.ja.alt)) assert.ok(WORDS.includes(id), id);
});

test('インク制限なし・形と通信量は検証', () => {
  assert.equal(inkOf([[0, 0, 0]]), RULE.inkLine);
  for (const bad of [null, [[0, 1]], [[6, 0, 0]], [[0, -1, 0]], [[0, 481, 0]], [[0, 0, 301]], [[0, 0.5, 0]], [[0, 0, 0, 1]], ['x']]) assert.equal(inkOf(bad), -1);
  const { M, b } = init();
  assert.equal(draw(M, 0, Array(RULE.maxLines + 1).fill([0, 0, 0]), b + 10), null);
  assert.equal(draw(M, 0, [Array(RULE.maxNums+1).fill(0)], b + 10), null);
  const big = Array(30).fill([0, 0, 0, 480, 300]);
  assert.ok(draw(M, 0, big, b + 10));
  finishRound(M, b + 20);
  assert.ok(finalArt(M, 0, 1, big, b + 30));
});

test('絵は約2秒ごと・「よーい」の間は受けとらない・相手へは足した線だけ', () => {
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

test('白紙のまま1時間でも続く。あとから描いて答えられる', () => {
  const { M, b, rand } = init();
  const t = b + 3600000;
  tick(M, t, rand);
  assert.equal(M.phase, 'play');
  assert.equal(nextWake(M), Infinity);
  assert.ok(draw(M, 1, LINE, t));
  assert.equal(answer(M, 0, right(M, 0), t + 100), 'hit');
  assert.equal(M.phase, 'play');
});

test('次へは双方の了解で一度だけ。取り消し・古い通知・切断も確認', () => {
  const { M, b, rand } = init();
  finishRound(M, b);
  const ok = (i, yes=true, r=1) => advance(M, i, r, yes, b + 3600001, rand);
  assert.ok(ok(0)); assert.ok(!ok(0)); assert.ok(!ok(1,true,2));
  assert.ok(!tick(M, b + 3600000, rand)); assert.equal(M.phase, 'result');
  assert.ok(ok(0,false)); assert.ok(ok(1));
  setOnline(M, 0, false, b+3600001);
  assert.ok(!ok(0)); assert.deepEqual(M.ready,[false,false]);
  setOnline(M, 0, true, b+3600001);
  assert.ok(ok(0)); assert.ok(ok(1)); assert.ok(!ok(1));
  assert.equal(M.round,2); assert.deepEqual(M.ready,[false,false]);
});

test('切断：20秒つながらないと終了・もどれば続く', () => {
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

test('字で答える：かなでない字・同じ言葉は数えない／まちがいは3回目から2秒待ち', () => {
  const { M, b } = init();
  assert.equal(answer(M, 0, right(M, 0), b + 50), null);   // 相手がまだ描いていない
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  for (const bad of ['漢字', 'abc', '', 999, null, undefined, ['ねこ']]) assert.equal(answer(M, 0, bad, b + 150), null);
  assert.equal(M.players[0].miss, 0);
  assert.equal(answer(M, 0, 'ばいおりん', b + 200), 'miss');
  assert.equal(answer(M, 0, 'バイオリン', b + 210), null);   // 同じ言葉（カタカナでも）は数えない
  assert.equal(answer(M, 0, wrongOf(M, 0), b + 220), 'miss');   // 2回目までは待ちなし
  assert.equal(view(M, 0, b + 230).lock, 0);
  assert.equal(answer(M, 0, 'ぴあの', b + 240), 'miss');   // 3回目から待ち
  assert.equal(view(M, 0, b + 240).lock, RULE.lockMs);
  assert.equal(answer(M, 0, right(M, 0), b + 240 + RULE.lockMs - 1), null);
  assert.equal(answer(M, 0, right(M, 0), b + 240 + RULE.lockMs), 'hit');
  assert.equal(answer(M, 0, right(M, 0), b + 9000), null);   // 2回は当てられない
  assert.equal(M.players[0].miss, 3);
});

test('相手に見えるまちがいは、打った字のまま（新しい3こ）・通報の証拠用に試合のあいだの字を残す', () => {
  const { M, b } = init();
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, 'ひみつのことば', b + 200);
  answer(M, 0, wrongOf(M, 0), b + 300);
  const mine = view(M, 0, b + 400), peer = view(M, 1, b + 400);
  assert.deepEqual(mine.said, ['ひみつのことば', wrongOf(M, 0)]);
  assert.equal(mine.miss, 2);
  assert.deepEqual(peer.peerSaid, ['ひみつのことば', wrongOf(M, 0)]);
  assert.deepEqual(M.log, [['ひみつのことば', wrongOf(M, 0)], []]);
  assert.equal('peerTries' in peer, false); assert.equal(mine.peerSaid.length, 0);
  assert.equal(peer.peerMiss, 2); assert.equal(view(M, 0, b + 100).peerMiss, 0);   // 相手のまちがいの数（描く人の紙に札を出すきっかけ）
  for (let k = 0; k < 5; k++) answer(M, 0, 'ぽぽちのえ' + 'あいうえお'[k], b + 10000 + k * 5000);
  assert.equal(view(M, 1, b + 40000).peerSaid.length, RULE.peerSaidMax);   // 見せるのは新しい3こだけ（便りを太らせない）
  assert.equal(JSON.stringify(view(M, 1, b + 40000)).includes('"log"'), false);   // 証拠用の字は、便りには のせない
  assert.deepEqual(peer.said, []);
});

test('ヒント：45秒で字の数・60秒で最初の字（当てた人と、絵がまだの相手には出ない）', () => {
  const { M, rand, b } = init();
  draw(M, 1, LINE, b + 100);
  assert.equal(nextWake(M), b + RULE.hintLen);
  draw(M, 0, LINE, b + 200);
  assert.equal(nextWake(M), b + RULE.hintLen);
  assert.equal(tick(M, b + RULE.hintLen - 1, rand), false);
  assert.equal(view(M, 0, b + RULE.hintLen - 1).hint, null);
  assert.equal(tick(M, b + RULE.hintLen, rand), true);
  assert.deepEqual(view(M, 0, b + RULE.hintLen).hint, hintOf(M.players[1].word, 1));
  assert.equal(view(M, 0, b + RULE.hintLen).hint.head, '');
  assert.equal(nextWake(M), b + RULE.hintHead);
  assert.equal(tick(M, b + RULE.hintHead, rand), true);
  const h = view(M, 0, b + RULE.hintHead).hint;
  assert.equal(h.head, [...answerText(M.players[1].word)][0]);
  assert.equal(h.n, [...answerText(M.players[1].word)].length);
  assert.equal(nextWake(M), Infinity);
  answer(M, 0, right(M, 0), b + RULE.hintHead + 10);
  assert.equal(view(M, 0, b + RULE.hintHead + 20).hint, null);
  assert.ok(view(M, 1, b + RULE.hintHead + 20).hint);
});

test('両者正解で作品と誤答数を記録', () => {
  const { M, b } = init();
  draw(M, 0, LINE, b + 1000); draw(M, 1, LINE, b + 3000);
  answer(M, 0, wrongOf(M, 0), b + 4000);
  answer(M, 0, right(M, 0), b + 15000);
  answer(M, 1, right(M, 1), b + 25000);
  assert.equal(M.phase, 'result');
  assert.deepEqual(M.history[0].miss, [1, 0]);
  assert.equal(M.gallery[0][0], LINE);
});

test('答え合わせは両者の同意が必要。片方が正解済みでも取消・切断・連打を扱える', () => {
  const { M,b } = init();
  const yes = (i,ok=true,r=1) => reveal(M,i,r,ok,b+1000);
  assert.ok(!reveal(M,0,1,true,b-1));
  draw(M,1,LINE,b+10); answer(M,0,right(M,0),b+500);
  assert.ok(yes(0)); assert.ok(!yes(0)); assert.ok(!yes(1,true,2));
  assert.ok(view(M,1,b+1000).peerReveal);
  assert.ok(yes(0,false)); assert.ok(yes(1));
  assert.equal(M.phase,'play'); assert.equal(M.history.length,0);
  setOnline(M,0,false,b+1000); assert.ok(!yes(0));
  setOnline(M,0,true,b+1000); assert.ok(yes(0)); assert.equal(M.phase,'play');
  assert.ok(yes(1)); assert.ok(!yes(1)); assert.equal(M.phase,'result');
  assert.deepEqual(M.ready,[false,false]); assert.equal(M.history.length,1);
  assert.ok(!('score' in view(M,0,b+1000))); assert.ok(!('gain' in M.history[0]));
});

test('ふたりとも白紙でも了解して答えを見られる', () => {
  const {M,b} = init();
  for (const i of [0,1]) assert.ok(reveal(M,i,1,true,b));
  assert.equal(M.phase,'result'); assert.deepEqual(M.gallery,[[[],[]]]);
});

function playAll(M, rand) {
  for (let n = 1; n <= RULE.rounds; n++) {
    assert.equal(M.round, n); assert.equal(M.phase, 'play');
    const b = M.begin;
    draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
    answer(M, 0, right(M, 0), b + 2000); answer(M, 1, right(M, 1), b + 3000);
    if (n < RULE.rounds) { assert.equal(M.phase, 'result'); assert.equal(tick(M, M.end - 1, rand), false); advance(M, 0, n, true, b+4000, rand); advance(M, 1, n, true, b+5000, rand); }
  }
}

test('5セット → 最終審査 → 終わり → もう一度', () => {
  const { M, rand } = init();
  playAll(M, rand);
  assert.equal(M.phase, 'judge');
  assert.equal(M.history.length, 5); assert.equal(M.gallery.length, 5);
  assert.equal(vote(M, 0, true), true);
  assert.equal(vote(M, 0, true), false);   // 連打しても1回
  assert.equal(view(M, 0, M.end - 5).ready, true);
  assert.equal(view(M, 1, M.end - 5).gotStar, false);   // 終わるまでは見せない
  vote(M, 1, false);
  assert.equal(M.phase, 'done');
  assert.equal(view(M, 1, M.end).gotStar, true);
  assert.equal(view(M, 0, M.end).gotStar, false);
  assert.equal(again(M, 0, M.end + 100, rand), 'wait');
  assert.equal(view(M, 1, M.end + 100).peerAgain, true);
  assert.equal(again(M, 1, M.end + 200, rand), 'start');
  assert.equal(M.round, 1); assert.equal(M.phase, 'play'); assert.equal(M.history.length, 0);
});

test('最終審査に時間制限なし・相手が出たら もう一度はできない', () => {
  const { M, rand } = init();
  playAll(M, rand);
  assert.equal(nextWake(M), Infinity);
  assert.equal(tick(M, M.end + 3600000, rand), false);
  assert.equal(M.phase, 'judge');
  vote(M, 0, false); vote(M, 1, false);
  assert.equal(M.phase, 'done');
  forfeit(M, 1, M.end + 1);
  assert.equal(again(M, 0, M.end + 2, rand), null);
  assert.equal(view(M, 0, M.end + 2).peerGone, true);
});

test('遊んでいる間に出ると その人の終了', () => {
  let { M, b } = init();
  forfeit(M, 0, b + 5000);
  assert.equal(M.phase, 'done'); assert.equal(M.loser, 0);
  ({ M, b } = init());
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, right(M, 0), b + 2000); answer(M, 1, right(M, 1), b + 3000);
  forfeit(M, 1, M.end - 1);   // 途中結果の間
  assert.equal(M.phase, 'done'); assert.equal(M.loser, 1);
});

test('見せる形に 相手のお題は入らない・JSON にして もどしても同じに進む', () => {
  const { M, rand, b } = init();
  const v = view(M, 0, b);
  assert.equal(v.word, M.players[0].word);
  assert.equal(Object.values(v).includes(M.players[1].word), false);
  assert.equal(JSON.stringify(v).includes(answerText(M.players[1].word)), false);
  const copy = JSON.parse(JSON.stringify(M));   // サーバーの保存（off の Infinity などが まざらない）
  draw(copy, 0, LINE, b + 100);
  assert.equal(tick(copy, b + RULE.hintLen, rand), true);
  assert.equal(copy.loser, null); assert.equal(copy.phase, 'play');
});

test('さいごの絵：セットが終わって2秒までに1回だけ', () => {
  const { M, b } = init();
  const more = [...LINE, [2, 5, 5, 90, 90]];
  assert.equal(finalArt(M, 0, 1, more, b + 50), false);   // 遊んでいる間は だめ
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, right(M, 0), b + 2000); answer(M, 1, right(M, 1), b + 3000);
  assert.equal(finalArt(M, 0, 2, more, b + 3100), false);   // セットの番号がちがう
  assert.equal(finalArt(M, 0, 1, Array(RULE.maxLines+1).fill([0, 0, 0, 480, 300]), b + 3100), false);
  assert.equal(finalArt(M, 0, 1, more, b + 3100), true);
  assert.equal(finalArt(M, 0, 1, LINE, b + 3200), false);   // 2回目は受けとらない
  assert.equal(finalArt(M, 1, 1, more, b + 3000 + RULE.finMs + 1), false);   // おそすぎ
  assert.deepEqual(M.gallery[0], [more, LINE]);
});

test('通報して出る：その場で終わり・勝ち終了なし・とちゅうのセットの点は入らない・もう一度はできない', () => {
  const { M, rand, b } = init();
  draw(M, 0, LINE, b + 100); draw(M, 1, LINE, b + 100);
  answer(M, 0, right(M, 0), b + 2000);
  walkout(M, 0, b + 3000);
  assert.equal(M.phase, 'done'); assert.equal(M.loser, null); assert.equal(M.history.length, 0);
  assert.equal(view(M, 1, b + 3000).peerGone, true);
  assert.equal(again(M, 1, b + 4000, rand), null);
  assert.equal(tick(M, b + 99999, rand), false);
});

test('次の目ざましは部屋の期限とヒントの早い方。練習は部屋の期限なし', () => {
  const {M,b,rand} = init();
  assert.equal(nextWake(null, 123), 123);
  assert.equal(nextWake(M, b+1000), b+1000);
  assert.equal(nextWake(M, b+RULE.idleAskMs), b+RULE.hintLen);
  tick(M, b+RULE.idleAskMs+RULE.idleGraceMs, rand);
  assert.equal(M.phase, 'play');
  assert.equal(nextWake(M), Infinity);
  assert.equal(RULE.maxLines, 360);
  assert.equal(RULE.maxNums, 8000);
});

test('お題の段：どのお題にも段がある・見本の絵は段1・どの段も1試合ぶんより多い', () => {
  assert.equal(WORD_LV.length, WORDS.length);
  assert.equal(RULE.roundLv.length, RULE.rounds);
  for (const lv of WORD_LV) assert.ok([1, 2, 3].includes(lv));
  for (const k of Object.keys(SAMPLES)) assert.equal(WORD_LV[WORDS.indexOf(k)], 1, k);
  for (const lv of new Set(RULE.roundLv)) {
    const need = RULE.roundLv.filter((x) => x === lv).length * 2;
    assert.ok(WORD_LV.filter((x) => x === lv).length >= need * 2, '段' + lv);
  }
  WORDS.slice(0, 60).forEach((id, w) => assert.equal(WORD_LV[w], 1, id));   // はじめの60は番号も段もそのまま
  assert.equal(WORDS[0], 'cat'); assert.equal(WORDS[59], 'key');
});

test('お題をくばる：セットごとの段から2つずつ・同じ部屋では出しきるまで かぶらない', () => {
  const rand = seq(11);
  let used = [];
  const seenLv = { 1: new Set(), 2: new Set(), 3: new Set() };
  const total = (lv) => WORD_LV.filter((x) => x === lv).length;
  for (let n = 0; n < 40; n++) {
    const d = dealWords(rand, used);
    assert.equal(d.deck.length, RULE.rounds * 2);
    assert.equal(new Set(d.deck).size, d.deck.length);
    d.deck.forEach((w, k) => {
      const lv = RULE.roundLv[Math.floor(k / 2)];
      assert.equal(WORD_LV[w], lv);
      if (seenLv[lv].has(w)) { assert.ok(seenLv[lv].size >= total(lv) - 1, `段${lv} は出しきる前にかぶった`); seenLv[lv].clear(); }
      seenLv[lv].add(w);
    });
    used = d.used;
    assert.ok(used.length <= WORDS.length);
  }
});

test('もう一度：前の試合のお題は出ない・ホッケーではお題をくばらない', () => {
  const { M, rand } = init(0);
  const first = M.used.slice();
  assert.equal(first.length, RULE.rounds * 2);
  M.phase = 'done'; M.deck = [];
  assert.equal(again(M, 0, 5000, rand), 'wait');
  assert.equal(again(M, 1, 5000, rand), 'start');
  assert.equal(M.round, 1);
  assert.equal(M.used.length, RULE.rounds * 4);
  for (const w of [...M.deck, ...M.players.map((p) => p.word)]) assert.ok(!first.includes(w));
  const H = newMatch(rand, first);
  assert.deepEqual(H.deck, []);
  assert.deepEqual(H.used, first);
});

// ---- 8言語：答えの読み方と、お題の表 ----
import { answerKey as aKey, isHit, cleanLang, ansMax } from '../src/rules/answer.js';
const OTHER = Object.keys(LANGS).filter((l) => l !== 'ja');

test('言語：9つそろっている・知らない言語は日本語', () => {
  assert.deepEqual(Object.keys(LANGS), ['ja', 'en', 'de', 'fr', 'es', 'pt-BR', 'ko', 'zh-Hans', 'zh-Hant']);
  for (const x of ['xx', '', null, 3, 'constructor', '__proto__']) assert.equal(cleanLang(x), 'ja', String(x));
  assert.equal(cleanLang('pt-BR'), 'pt-BR');
});

test('言語：ラテン文字の読み方（小文字・アクセント・冠詞・空白）', () => {
  for (const [x, lang, want] of [['Apple', 'en', 'apple'], [' The  Fire-Truck ', 'en', 'firetruck'], ['éléphant', 'fr', 'elephant'], ["l'arbre", 'fr', 'arbre'], ['Œuf au plat', 'fr', 'oeufauplat'],
    ['Fußball', 'de', 'fussball'], ['Die Katze', 'de', 'katze'], ['el murciélago', 'es', 'murcielago'], ['Pão', 'pt-BR', 'pao'], ['ice cream', 'en', 'icecream']]) assert.equal(readAnswer(x, lang), want, x);
  for (const [x, lang] of [['りんご', 'en'], ['apple🍎', 'en'], ['', 'de'], ['a'.repeat(29), 'en'], ['사과', 'fr']]) assert.equal(readAnswer(x, lang), null, x);
  assert.equal(readAnswer('the', 'en'), 'the');   // 1語だけなら冠詞でも とらない
});

test('言語：ハングルと漢字の読み方', () => {
  assert.equal(readAnswer(' 고양 이 ', 'ko'), '고양이');
  for (const x of ['ㄱ', 'cat', 'ねこ', '고양이!']) assert.equal(readAnswer(x, 'ko'), null, x);
  assert.equal(readAnswer('长颈 鹿', 'zh-Hans'), '长颈鹿');
  assert.equal(readAnswer('T恤', 'zh-Hant'), 't恤');
  for (const x of ['ねこ', '고양이', '猫！']) assert.equal(readAnswer(x, 'zh-Hans'), null, x);
});

test('言語：どの言語でも、お題の名前と別の言い方を打てば当たる', () => {
  for (const lang of OTHER) {
    const L = LANGS[lang];
    assert.equal(Object.keys(L.words).length, WORDS.length, `${lang}：お題の数`);
    WORDS.forEach((id, w) => {
      for (const a of [L.words[id], ...((L.alt || {})[id] || [])]) {
        const r = readAnswer(a, lang);
        assert.ok(r, `${lang} ${id}：打てない字「${a}」`);
        assert.ok(isHit(r, lang, w), `${lang} ${id}：「${a}」が当たらない`);
      }
      assert.ok(isHit(readAnswer(answerText(w, lang), lang), lang, w), `${lang} ${id}`);
      const h = hintOf(w, 2, lang);
      assert.ok(h.n >= 1 && h.n <= ansMax(lang) && h.head, `${lang} ${id}：ヒント`);
    });
  }
});

test('言語：ゆるい当たり（複数形・ドイツ語の ae）と、中国語の簡体と繁体', () => {
  const w = (id) => WORDS.indexOf(id);
  assert.ok(isHit(readAnswer('Apples', 'en'), 'en', w('apple')));
  assert.ok(isHit(readAnswer('manzanas', 'es'), 'es', w('apple')));
  assert.equal(wordOf(readAnswer('zzzz', 'en'), 'en'), -1);
  assert.ok(isHit(readAnswer('長頸鹿', 'zh-Hans'), 'zh-Hans', w('giraffe')));   // 繁体で打っても簡体の席で当たる
  assert.ok(isHit(readAnswer('长颈鹿', 'zh-Hant'), 'zh-Hant', w('giraffe')));
  assert.equal(aKey('apple', 'en'), 'apple');
  assert.equal(aKey('けーき', 'ja'), aKey('けえき', 'ja'));
});

test('言語：試合で、席ごとの言語で答える（日本語と英語の2人）', () => {
  const { M, b } = init(), t = b + 500;
  assert.ok(draw(M, 0, LINE, t)); assert.ok(draw(M, 1, LINE, t));
  const en = answerText(M.players[1].word, 'en'), ja = answerText(M.players[0].word);
  assert.equal(answer(M, 0, ja, t, 'en'), null);            // 英語の席は かなを受けとらない
  assert.equal(answer(M, 0, en.toUpperCase(), t, 'en'), 'hit');
  assert.equal(answer(M, 1, ja, t + 1, 'ja'), 'hit');
});
