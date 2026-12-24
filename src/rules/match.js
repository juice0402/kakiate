// 対戦のきまり（通信も保存もしない・時計 t と乱数 rand は外から渡す）
// サーバー（server/src/room.js）とひとり練習（src/game/solo.js）が、同じこのファイルを使う
// もとは GPT の試作の public/game.js。数字は RULE に集めた（6択・75秒・放置・星30点は仮）
// お題は番号（src/data/words.js の WORDS の順）。線は [色 0〜5, x0, y0, x1, y1, …]（整数・480×300 の中）
export const RULE = {
  rounds: 5,          // セットの数
  playMs: 75000,      // 1セットの長さ
  leadMs: 3000,       // 1セット目だけ、始まる前の「よーい」
  resultMs: 7000,     // 途中結果を見せる長さ
  judgeMs: 30000,     // 最終審査の長さ
  options: 6,         // 答えの択の数
  words: 60,          // お題の数（WORDS と同じ）
  W: 480, H: 300, colors: 6,   // 絵の大きさ・色の数（5 は消しゴム）
  inkMax: 3600, inkLine: 10,   // インクの上限・線1本ごとのインク
  firstInk: 55,       // 「描いた」と数えるインク（ここから相手が答えられる）
  maxLines: 360, maxNums: 8000,   // 1枚の絵の線の数と、数字の数の上限
  syncMs: 1800,       // 絵を受けとる間（遊ぶ人は約2秒ごとに送る）
  finMs: 2000,        // セットが終わったあと、さいごの絵（作品用）を受けとる間
  lockMs: 5000,       // まちがえたあと答えられない間
  noDrawMs: 30000,    // この間に描かないと放置
  offMs: 20000,       // この間つながらないと放置
  hit: 100, wrong: 15, art: 60, star: 30,   // 点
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

// インク＝線1本につき10＋線の長さ。形がちがう絵は -1
export function inkOf(lines) {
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
    n += RULE.inkLine;
    for (let i = 3; i < l.length; i += 2) n += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]);
  }
  return n;
}

// 試合。phase：wait（始まる前）→ play ⇄ result → judge（最終審査）→ done
export function newMatch(rand) {
  return { v: 1, phase: 'wait', round: 0, score: [0, 0], deck: shuffle(range(RULE.words), rand), begin: 0, end: 0,
    players: [], art: [[], []], history: [], gallery: [], loser: null,
    ready: [false, false], voted: [false, false], again: [false, false], gone: [false, false], off: [0, 0], fin: [false, false], finAt: 0 };
}

// セットを始める。お題を2つ引き、それぞれに「相手のお題＋はずれ5つ」の択を作る
export function startRound(M, t, rand) {
  M.round++;
  M.phase = 'play';
  M.begin = t + (M.round === 1 ? RULE.leadMs : 0);
  M.end = M.begin + RULE.playMs;
  M.ready = [false, false];
  const pair = M.deck.splice(0, 2);
  const rest = range(RULE.words).filter((w) => !pair.includes(w));
  M.players = pair.map((word, i) => ({ word,
    options: shuffle([pair[1 - i], ...shuffle(rest, rand).slice(0, RULE.options - 1)], rand),
    wrong: [], lock: 0, hit: 0, first: 0, sync: 0 }));
  M.art = [[], []];
}

// セットを終える。loser：null＝ふつう・0 か 1＝その席の放置や退出・2＝2人とも放置
// 点：当てた人＝100＋残りの秒−15×まちがい（当てられなければ0）／描いた人＝相手が当てたら60＋描きはじめの残りの秒の半分
export function finishRound(M, t, loser = null) {
  const P = M.players, T = RULE.playMs;
  const gain = P.map((p, i) => {
    const q = P[1 - i];
    return [p.hit ? RULE.hit + Math.floor((T - p.hit) / 1000) - RULE.wrong * p.wrong.length : 0,
      q.hit ? RULE.art + Math.floor((T - p.first) / 2000) : 0];
  });
  gain.forEach((g, i) => { M.score[i] += g[0] + g[1]; });
  M.history.push({ gain, words: P.map((p) => p.word) });
  M.gallery.push(M.art);
  M.fin = [false, false]; M.finAt = t;
  M.loser = loser;
  if (loser !== null) { M.phase = 'done'; M.end = t; }
  else if (M.round >= RULE.rounds) { M.phase = 'judge'; M.end = t + RULE.judgeMs; }
  else { M.phase = 'result'; M.end = t + RULE.resultMs; }
}

// 放置になる時刻（描かない・つながらない）
function idleAt(M, i) {
  const p = M.players[i];
  return Math.min(M.off[i] ? M.off[i] + RULE.offMs : Infinity, p.first ? Infinity : M.begin + RULE.noDrawMs);
}

// 時計を進める（何かの便りを見る前と、目ざましで呼ぶ）。変わったら true
export function tick(M, t, rand) {
  if (M.phase === 'play') {
    const a = idleAt(M, 0), b = idleAt(M, 1);
    if (Math.min(a, b) <= Math.min(t, M.end)) { finishRound(M, t, a === b ? 2 : a < b ? 0 : 1); return true; }
    if (t >= M.end) { finishRound(M, t); return true; }
    return false;
  }
  if (M.phase === 'result' && t >= M.end) { startRound(M, t, rand); return true; }
  if (M.phase === 'judge' && t >= M.end) { M.phase = 'done'; return true; }
  return false;
}

// 次に時計を見る時刻（サーバーの目ざまし）
export function nextWake(M) {
  if (M.phase === 'play') return Math.min(M.end, idleAt(M, 0), idleAt(M, 1));
  if (M.phase === 'result' || M.phase === 'judge') return M.end;
  return Infinity;
}

// つながった・切れた
export function setOnline(M, i, on, t) { M.off[i] = on ? 0 : (M.off[i] || t); }

// 絵を受けとる（まるごと）。相手へ送る分（前と同じ線の数 keep・足す線 add）を返す。受けとらなければ null
export function draw(M, i, lines, t) {
  const p = M.players[i];
  if (M.phase !== 'play' || !p || t < M.begin || t >= M.end || t < p.sync) return null;
  const n = inkOf(lines);
  if (n < 0 || n > RULE.inkMax) return null;
  const old = M.art[i];
  let keep = 0;
  while (keep < old.length && keep < lines.length && same(old[keep], lines[keep])) keep++;
  M.art[i] = lines;
  p.sync = t + RULE.syncMs;
  let first = false;
  if (!p.first && n >= RULE.firstInk) { p.first = Math.max(1, t - M.begin); first = true; }
  return { keep, add: lines.slice(keep), first };
}

// セットが終わった直後だけ、さいごの絵を受けとる（約2秒ごとの送りの間に描いた分。作品のならび用・点は変わらない）
export function finalArt(M, i, round, lines, t) {
  if (M.phase === 'wait' || M.phase === 'play' || round !== M.round || !M.gallery.length || M.fin[i] || t > M.finAt + RULE.finMs) return false;
  const n = inkOf(lines);
  if (n < 0 || n > RULE.inkMax) return false;
  M.fin[i] = true;
  M.gallery[M.gallery.length - 1][i] = lines;
  return true;
}

// 答える。'hit'・'miss'・受けとらなければ null。2人とも当てたらセットが終わる
export function answer(M, i, w, t) {
  const p = M.players[i], q = M.players[1 - i];
  if (M.phase !== 'play' || !p || t < M.begin || t >= M.end) return null;
  if (p.hit || !q.first || t < p.lock || !p.options.includes(w) || p.wrong.includes(w)) return null;
  if (w === q.word) {
    p.hit = Math.max(1, t - M.begin);
    if (q.hit) finishRound(M, t);
    return 'hit';
  }
  p.wrong.push(w);
  p.lock = t + RULE.lockMs;
  return 'miss';
}

// 最終審査：相手の作品に星（相手に30点）か見送り。1人1回。2人とも決めたら終わり
export function vote(M, i, star) {
  if (M.phase !== 'judge' || M.ready[i]) return false;
  M.ready[i] = true;
  if (star && M.loser === null && !M.voted[i]) { M.score[1 - i] += RULE.star; M.voted[i] = true; }
  if (M.ready[0] && M.ready[1]) M.phase = 'done';
  return true;
}

// もう一度：2人ともえらんだら新しい試合。'start'・'wait'・できなければ null
export function again(M, i, t, rand) {
  if (M.phase !== 'done' || M.gone[0] || M.gone[1]) return null;
  M.again[i] = true;
  if (!(M.again[0] && M.again[1])) return 'wait';
  const off = M.off;
  Object.assign(M, newMatch(rand), { off });
  startRound(M, t, rand);
  return 'start';
}

// 部屋を出る：遊んでいる間なら その人の負け
export function forfeit(M, i, t) {
  if (M.gone[i]) return;
  M.gone[i] = true;
  if (M.phase === 'play') finishRound(M, t, i);
  else if (M.phase === 'result') { M.phase = 'done'; M.loser = i; M.end = t; }
  else if (M.phase === 'judge') { M.phase = 'done'; M.end = t; }
}

// 通報して出る：試合をその場で終わりにする（勝ち負けはつけない・とちゅうのセットの点は入らない）
export function walkout(M, i, t) {
  if (M.gone[i]) return;
  M.gone[i] = true;
  if (M.phase !== 'done') { M.phase = 'done'; M.end = t; }
}

// 席 i の人に見せる形（相手のお題は、セットが終わるまで出さない）
export function view(M, i, t) {
  const p = M.players[i] || {}, q = M.players[1 - i] || {};
  return { phase: M.phase, i, round: M.round, score: M.score, left: Math.max(0, M.end - t), lead: Math.max(0, M.begin - t),
    word: p.word, options: p.options || [], wrong: p.wrong || [], lock: Math.max(0, (p.lock || 0) - t),
    hit: !!p.hit, sent: !!p.first, available: !!q.first, solved: !!q.hit,
    history: M.history, loser: M.loser, ready: !!M.ready[i], again: !!M.again[i], peerAgain: !!M.again[1 - i], peerGone: !!M.gone[1 - i] };
}
