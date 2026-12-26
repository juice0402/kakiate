// 対戦のきまり（通信も保存もしない・時計 t と乱数 rand は外から渡す）
// サーバー（server/src/room.js）とひとり練習（src/game/solo.js）が、同じこのファイルを使う
// もとは GPT の試作の public/game.js。数字は RULE に集めた
// 答えは字で打つ（かな・判定は answer.js）。星は気持ちだけ（点は変わらない）
// お題は番号（src/data/words.js の WORDS の順）。線は [色 0〜5, x0, y0, x1, y1, …]（整数・480×300 の中）
import { newIce, scoreIce, ICE } from './hockey.js';
import { applyArt } from './art-sync.js';
import { readAnswer, answerKey, isHit, hintOf } from './answer.js';
import { WORDS, WORD_LV } from '../data/words.js';

export const MATCH_V = 4;   // 試合の形の版（サーバーに残っている古い形の部屋は閉じる）
export const RULE = {
  hockey: ICE,
  idleAskMs: 3 * 60e3,   // 部屋全体で操作がないときの確認（練習には適用しない）
  idleGraceMs: 30e3,     // 確認後の猶予
  rounds: 5,          // セットの数
  leadMs: 3000,       // 1セット目だけ、始まる前の「よーい」
  roundLv: [1, 1, 2, 2, 3],   // セットごとのお題の段（1＝見てすぐ描ける・2＝動きや場所・3＝気持ちや概念。2人は同じ段）
  words: WORDS.length,   // お題の数
  W: 480, H: 300, colors: 6,   // 絵の大きさ・色の数（5 は消しゴム）
  firstInk: 55, inkLine: 10,       // 「描いた」と数える目安（ここから相手が答えられる）
  maxLines: 360, maxNums: 8000,   // 1枚の絵の線の数と、数字の数の上限
  syncMs: 1800,       // 絵を受けとる間（遊ぶ人は約2秒ごとに送る）
  finMs: 2000,        // セットが終わったあと、さいごの絵（作品用）を受けとる間
  freeMiss: 2,        // この回数までは、まちがえても待ちなし
  lockMs: 2000,       // そのあとは、まちがえるたびに答えられない間（連打よけ）
  hintLen: 45000,     // 始まってからこの時間で、字の数のヒント
  hintHead: 60000,    // 始まってからこの時間で、最初の字のヒント
  peerSaidMax: 3, saidMax: 40, logMax: 60,   // 相手に見せるまちがいの数・おぼえておく答えの数・通報の証拠に残す まちがいの数（試合ごと）
  offMs: 20000,       // この間つながらないと放置
};

const range = (n) => Array.from({ length: n }, (_, i) => i);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1)) % (i + 1);
    const x = a[i]; a[i] = a[j]; a[j] = x;
  }
  return a;
}

// 初回の送信判定用＝線1本につき10＋線の長さ。形がちがう絵は -1。消しゴムの線は数えない（白紙に消しゴムだけで「描いた」にならない）
export function inkOf(lines, measure = true) {
  if (!Array.isArray(lines) || lines.length > RULE.maxLines) return -1;
  let n = 0, nums = 0;
  for (const l of lines) {
    if (!Array.isArray(l) || l.length < 3 || l.length % 2 === 0) return -1;
    nums += l.length;
    if (nums > RULE.maxNums) return -1;
    if (!Number.isInteger(l[0]) || l[0] < 0 || l[0] >= RULE.colors) return -1;
    for (let i = 1; i < l.length; i++) {
      const v = l[i];
      if (!Number.isInteger(v) || v < 0 || v > (i % 2 ? RULE.W : RULE.H)) return -1;
    }
    if (!measure || l[0] === RULE.colors - 1) continue;
    n += RULE.inkLine;
    for (let i = 3; i < l.length; i += 2) n += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
  }
  return n;
}

// 試合。phase：wait（始まる前）→ play ⇄ result → judge（最終審査）→ done
// used＝この部屋でもう出たお題（「もう一度」でも かぶらせない）。お題は、お絵描きの1セット目でくばる（ホッケーではくばらない）
// g＝部屋の中で何回目の試合か（「もう一度」でふえる。前の試合の便りを見分ける）
export function newMatch(rand, used = [], g = 1) {
  return { v: MATCH_V, g, phase: 'wait', round: 0, hint: 0, deck: [], used: used.slice(), begin: 0, end: 0,
    players: [], art: [[], []], history: [], gallery: [], loser: null,
    ready: [false, false], voted: [false, false], again: [false, false], gone: [false, false], off: [0, 0], fin: [false, false], finAt: 0 };
}

export function beginGame(M, t, rand, mode) {
  if (mode !== 'hockey') return startRound(M, t, rand);
  M.phase = 'hockey'; M.begin = t; M.ice = newIce(t, rand);
  M.deck = [];
}

// お題をくばる：セットごとの段（RULE.roundLv）から2つずつ。used にある物は出さない。段の中を出しきったら、その段だけ忘れて はじめから
export function dealWords(rand, used = []) {
  const set = new Set(used), deck = [];
  for (let r = 0; r < RULE.rounds; r++) {
    const lv = RULE.roundLv[r] || 1;
    const all = range(RULE.words).filter((w) => WORD_LV[w] === lv && !deck.includes(w));
    let pool = all.filter((w) => !set.has(w));
    if (pool.length < 2) { for (const w of all) set.delete(w); pool = all; }
    for (const w of shuffle(pool, rand).slice(0, 2)) { set.add(w); deck.push(w); }
  }
  return { deck, used: [...set] };
}

// セットを始める。お題を2つ引く。miss＝まちがいの数・tries＝まちがい（お題の表にある言葉は番号・ない言葉は -1）・said＝打った答え（そろえた字）
export function startRound(M, t, rand) {
  M.round++;
  if (M.round === 1 && !M.deck.length) Object.assign(M, dealWords(rand, M.used));
  M.phase = 'play';
  M.begin = t + (M.round === 1 ? RULE.leadMs : 0);
  M.end = 0;
  M.reveal = [false, false];
  M.ready = [false, false];
  M.hint = 0;
  M.players = M.deck.splice(0, 2).map((word) => ({ word, miss: 0, said: [], lock: 0, hit: 0, first: 0, sync: 0 }));
  M.art = [[], []];
}

// セットを終える。loser：null＝ふつう・0 か 1＝その席の切断や退出・2＝2人とも切断
export function finishRound(M, t, loser = null) {
  const P = M.players;
  M.history.push({ words: P.map((p) => p.word), miss: P.map((p) => p.miss) });
  M.gallery.push(M.art);
  M.fin = [false, false]; M.finAt = t;
  M.loser = loser;
  if (loser !== null) { M.phase = 'done'; M.end = t; }
  else if (M.round >= RULE.rounds) { M.phase = 'judge'; M.end = t; }
  else { M.phase = 'result'; M.end = t; }
}

// 接続中は描いていなくても失格にしない。
function idleAt(M, i) { return M.off[i] ? M.off[i] + RULE.offMs : Infinity; }

// 白紙でも両者の了解で区切れる。
export function reveal(M, i, round, ok, t) {
  if (M.phase !== 'play' || t < M.begin || round !== M.round || typeof ok !== 'boolean' ||
      M.off.some(Boolean) || M.reveal[i] === ok) return false;
  M.reveal[i] = ok;
  if (M.reveal.every(Boolean)) finishRound(M, t);
  return true;
}

// 途中結果は双方の了解で進む。片方だけなら取り消せる。
export function advance(M, i, round, ok, t, rand) {
  if (M.phase !== 'result' || round !== M.round || typeof ok !== 'boolean' ||
      M.off.some(Boolean) || M.ready[i] === ok) return false;
  M.ready[i] = ok;
  if (M.ready.every(Boolean)) startRound(M, t, rand);
  return true;
}

// ヒントの段：0＝なし・1＝字の数・2＝最初の字も
function hintLv(M, t) { return t >= M.begin + RULE.hintHead ? 2 : t >= M.begin + RULE.hintLen ? 1 : 0; }

// 時計を進める（何かの便りを見る前と、目ざましで呼ぶ）。変わったら true
export function tick(M, t, rand) {
  if (M.phase === 'hockey') {
    const a = idleAt(M, 0), b = idleAt(M, 1);
    if (Math.min(a, b) <= t) {
      M.phase = 'done'; M.end = t; M.loser = a === b ? 2 : a < b ? 0 : 1;
      return true;
    }
    return !M.ice.paused && scoreIce(M, t, rand);
  }
  if (['play', 'result', 'judge'].includes(M.phase)) {
    const a = idleAt(M, 0), b = idleAt(M, 1);
    if (Math.min(a, b) <= t) {
      const loser = a === b ? 2 : a < b ? 0 : 1;
      if (M.phase === 'play') finishRound(M, t, loser);
      else { if (M.phase === 'result') M.loser = loser; M.phase = 'done'; }
      return true;
    }
  }
  if (M.phase === 'play') {
    const lv = hintLv(M, t);
    if (lv !== M.hint) { M.hint = lv; return true; }
    return false;
  }
  return false;
}

// 次に時計を見る時刻（サーバーの目ざまし）
export function nextWake(M, roomDeadline = Infinity) {
  return Math.min(roomDeadline, M ? matchWake(M) : Infinity);
}

function matchWake(M) {
  if (M.phase === 'play') return Math.min(idleAt(M, 0), idleAt(M, 1), M.hint < 1 ? M.begin + RULE.hintLen : M.hint < 2 ? M.begin + RULE.hintHead : Infinity);
  if (M.phase === 'hockey' || M.phase === 'result' || M.phase === 'judge') return Math.min(idleAt(M, 0), idleAt(M, 1));
  return Infinity;
}

// つながった・切れた
export function setOnline(M, i, on, t) {
  M.off[i] = on ? 0 : (M.off[i] || t);
  if (M.phase === 'hockey') {
    const h = M.ice;
    if (!on && !h.paused) h.paused = t;
    if (on && h.paused && !M.off.some(Boolean)) {
      const delay = t - h.paused;
      h.at += delay; h.start += delay;
      for (const line of h.lines) if (line) line[4] += delay;
      delete h.paused;
    }
  }
  if (!on) {
    if (M.phase === 'play') M.reveal = [false, false];
    if (M.phase === 'result') M.ready = [false, false];
    M.again = [false, false];
    delete M.swap;
  }
}

// 絵を受けとる（通信は差分、練習はまるごと）。相手へ送る分（前と同じ線の数 keep・足す線 add）を返す。受けとらなければ null
export function draw(M, i, lines, t, patch = null) {
  const p = M.players[i];
  if (M.phase !== 'play' || !p || t < M.begin || t < p.sync) return null;
  const old = M.art[i];
  let keep = 0, n;
  if (patch) {
    keep = patch.keep;
    if (patch.base !== (p.rev || 0) || !Number.isInteger(keep) || keep < 0 || keep > old.length ||
        !Array.isArray(patch.add) || keep + patch.add.length > RULE.maxLines) return null;
    const tail = patch.tail;
    if (tail !== undefined && (!keep || !Array.isArray(tail) || !tail.length || tail.length % 2 ||
        tail.length >= RULE.maxNums || inkOf([[0, ...tail]], false) < 0)) return null;
    lines = applyArt(old, patch);
    // 確認済みの線は長さだけ数える。初回の描画判定が済んだら距離計算も不要。
    if (lines.reduce((sum, l) => sum + (Array.isArray(l) ? l.length : Infinity), 0) > RULE.maxNums) return null;
    n = p.first ? inkOf(patch.add, false) : inkOf(lines);
  } else {
    n = inkOf(lines, !p.first);
    if (n < 0) return null;
    while (keep < old.length && keep < lines.length && same(old[keep], lines[keep])) keep++;
  }
  if (n < 0) return null;
  p.rev = (p.rev || 0) + 1;
  M.art[i] = lines;
  p.sync = t + RULE.syncMs;
  let first = false;
  if (!p.first && n >= RULE.firstInk) { p.first = Math.max(1, t - M.begin); first = true; }
  if (patch && patch.tail) return { keep, add: patch.add, tail: patch.tail, first };
  return { keep, add: lines.slice(keep), first };
}

// セットが終わった直後だけ、さいごの絵を受けとる（約2秒ごとの送りの間に描いた分。作品のならび用・点は変わらない）
export function finalArt(M, i, round, lines, t) {
  if (M.phase === 'wait' || M.phase === 'play' || round !== M.round || !M.gallery.length || M.fin[i] || t > M.finAt + RULE.finMs) return false;
  const n = inkOf(lines);
  if (n < 0) return false;
  M.fin[i] = true;
  M.gallery[M.gallery.length - 1][i] = lines;
  return true;
}

// 答える（打った字で・lang＝その席の言語）。'hit'・'miss'・受けとらなければ null（その言語の字でない・もう答えた言葉・待ちの間）。2人とも当てたらセットが終わる
export function answer(M, i, text, t, lang) {
  const p = M.players[i], q = M.players[1 - i];
  if (M.phase !== 'play' || !p || t < M.begin) return null;
  if (p.hit || !q.first || t < p.lock) return null;
  const said = readAnswer(text, lang);
  if (!said) return null;
  const key = answerKey(said, lang);
  if (p.said.some((x) => answerKey(x, lang) === key)) return null;
  if (isHit(said, lang, q.word)) {
    p.hit = Math.max(1, t - M.begin);
    if (q.hit) finishRound(M, t);
    return 'hit';
  }
  p.miss++;
  p.said.push(said); if (p.said.length > RULE.saidMax) p.said.shift();
  // 通報の証拠用：試合のあいだに打った まちがいの字（席ごと・新しい logMax こ）。相手に見せるのは view の peerSaid だけ
  const log = (M.log || (M.log = [[], []]))[i]; log.push(said); if (log.length > RULE.logMax) log.shift();
  if (p.miss > RULE.freeMiss) p.lock = t + RULE.lockMs;
  return 'miss';
}

// 最終審査：相手の作品に星をおくるか見送り（点は変わらない・気持ちだけ）。1人1回。2人とも決めたら終わり
export function vote(M, i, star) {
  if (M.phase !== 'judge' || M.ready[i]) return false;
  M.ready[i] = true;
  if (star && M.loser === null) M.voted[i] = true;
  if (M.ready[0] && M.ready[1]) M.phase = 'done';
  return true;
}

// もう一度：2人ともえらんだら新しい試合。'start'・'wait'・できなければ null
export function again(M, i, t, rand) {
  if (M.phase !== 'done' || M.off.some(Boolean) || M.gone[0] || M.gone[1]) return null;
  const had = M.again[i] && !(M.swap && M.swap[i]);   // もうえらんである：何も変わらない（同じ便りのたびに保存・知らせをしない）
  if (M.swap) M.swap[i] = false;
  M.again[i] = true;
  if (!(M.again[0] && M.again[1])) return had ? null : 'wait';
  const off = M.off;
  Object.assign(M, newMatch(rand, M.used, (M.g || 1) + 1), { off });
  delete M.swap;
  beginGame(M, t, rand, M.ice ? 'hockey' : 'draw');
  return 'start';
}

// 部屋を出る：遊んでいる間なら 終了
export function forfeit(M, i, t) {
  if (M.gone[i]) return;
  M.gone[i] = true;
  if (M.phase === 'play') finishRound(M, t, i);
  else if (M.phase === 'result' || M.phase === 'hockey') { M.phase = 'done'; M.loser = i; M.end = t; }
  else if (M.phase === 'judge') { M.phase = 'done'; M.end = t; }
}

// 通報して出る：試合をその場で終わりにする（勝ち負けはつけない・とちゅうのセットの点は入らない）
export function walkout(M, i, t) {
  if (M.gone[i]) return;
  M.gone[i] = true;
  if (M.phase !== 'done') { M.phase = 'done'; M.end = t; }
}

// 席 i の人に見せる形（相手のお題は、セットが終わるまで出さない。相手のまちがいは、打った字〔そろえた形〕を新しい peerSaidMax こだけ＝12/26 しょーくん「惜しい！とか全然違うよ〜とかのコミュニケーションが取りたい」。通報の証拠には M.log）
export function view(M, i, t, lang) {
  const swap = M.swap ? { swap: M.swap[i], peerSwap: M.swap[1 - i] } : {};
  if (M.ice) return { phase: M.phase, g: M.g || 1, i, round: 0, ice: M.ice, now: t, loser: M.loser,
    again: M.again[i], peerAgain: M.again[1 - i], peerGone: M.gone[1 - i], ...swap };
  const p = M.players[i] || {}, q = M.players[1 - i] || {};
  return { ...swap, phase: M.phase, g: M.g || 1, i, round: M.round, lead: Math.max(0, M.begin - t),
    word: p.word, miss: p.miss || 0, said: p.said || [], peerSaid: (q.said || []).slice(-RULE.peerSaidMax), peerMiss: q.miss || 0, lock: Math.max(0, (p.lock || 0) - t),
    artRev: p.rev || 0, hit: !!p.hit, sent: !!p.first, available: !!q.first, solved: !!q.hit,
    hint: M.phase === 'play' && M.hint && !p.hit && q.first ? hintOf(q.word, M.hint, lang) : null, gotStar: M.phase === 'done' && !!M.voted[1 - i],
    reveal: !!M.reveal?.[i], peerReveal: !!M.reveal?.[1-i],
    history: M.history, loser: M.loser, ready: !!M.ready[i], myStar: !!M.voted[i], peerReady: !!M.ready[1 - i], again: !!M.again[i], peerAgain: !!M.again[1 - i], peerGone: !!M.gone[1 - i] };
}
