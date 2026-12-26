// ひとり練習：きまり（src/rules/match.js）をこの端末で動かす。相手の席は見本の絵（2秒ごとに少しずつ出る）
// 自分の絵は判定しない。当てて、絵も描いていたら次のセットへ。最終審査はとばす
import { RULE, shuffle, newMatch, startRound, finishRound, finalArt, tick, draw, answer, advance, view } from '../rules/match.js';
import { WORDS, WORD_LV, SAMPLES } from '../data/words.js';
import { SOLO } from '../data/game.js';
import { lang } from './i18n.js';

// 線の頭から、点の数で frac ぶんだけ取り出す
export function partial(lines, frac) {
  const total = lines.reduce((n, l) => n + (l.length - 1) / 2, 0);
  let want = Math.ceil(total * Math.max(0, Math.min(1, frac)));
  const out = [];
  for (const l of lines) {
    if (want <= 0) break;
    const n = Math.min(want, (l.length - 1) / 2);
    out.push(l.slice(0, 1 + n * 2));
    want -= n;
  }
  return out;
}

export function sampleLines(wordIndex) {
  const s = SAMPLES[WORDS[wordIndex]] || '';
  return s ? s.split('|').map((a) => [0, ...a.split(' ').map(Number)]) : [];
}

// 前の練習で出た見本（同じ起動の間だけおぼえる）：すぐ「もう一度」をえらんでも、同じ絵ばかりにならないように、前に出なかった見本から先にえらぶ
let lastKeys = [];

export function makeSolo(cb, { rand = Math.random, now = Date.now, demo = false, deck = null } = {}) {
  const M = newMatch(rand);
  const all = Object.keys(SAMPLES), fresh = all.filter((k) => !lastKeys.includes(k));
  const keys = lastKeys.length && !demo ? shuffle([...shuffle(fresh, rand), ...shuffle(lastKeys, rand)].slice(0, RULE.rounds), rand) : shuffle(all, rand).slice(0, RULE.rounds);
  if (!demo) lastKeys = keys;
  const rest = shuffle(WORDS.map((w, i) => i).filter((i) => !SAMPLES[WORDS[i]]), rand);
  const mine = RULE.roundLv.map((lv) => rest.splice(rest.findIndex((i) => WORD_LV[i] === lv), 1)[0]);   // 自分のお題も、セットごとの段から
  M.deck = deck ? deck.slice() : keys.flatMap((k, n) => [mine[n], WORDS.indexOf(k)]);   // 自分のお題・見本のお題 の順（deck＝スクショ用に決め打ち）
  let shown = -1;
  const emit = () => cb.view({ ...view(M, 0, now(), lang()), solo: true });
  startRound(M, now(), rand);
  emit();
  return {
    kind: 'solo',
    match: M,
    pump() {
      const t = now();
      let ch = tick(M, t, rand);
      if (ch && M.phase === 'play') shown = -1;
      if (M.phase === 'play' && t >= M.begin) {
        const p = M.players[0], q = M.players[1];
        if (!q.first) { q.first = 1; ch = true; }
        const step = Math.max(0, Math.min(SOLO.steps, Math.floor((t - M.begin - SOLO.delayMs) / SOLO.stepMs) + 1));
        if (step !== shown) { shown = step; M.art[1] = partial(sampleLines(q.word), step / SOLO.steps); cb.peer(M.art[1]); }
        if (p.hit && p.first) { M.art[1] = sampleLines(q.word); finishRound(M, t); ch = true; }
      }
      if (M.phase === 'judge') { M.phase = 'done'; ch = true; }
      if (!ch) return;
      if (M.phase !== 'play') cb.gallery(M.gallery);
      emit();
    },
    draw(lines) {
      const r = draw(M, 0, lines.map((l) => l.slice()), now());
      if (r && r.first) emit();
      return !!r;
    },
    final(lines) { if (finalArt(M, 0, M.round, lines.map((l) => l.slice()), now())) cb.gallery(M.gallery); },
    answer(text) { if (answer(M, 0, text, now(), lang())) emit(); },
    reveal(ok) {
      if (!ok || M.phase !== 'play' || now() < M.begin) return;
      M.art[1] = sampleLines(M.players[1].word);
      finishRound(M, now());
      if (M.phase === 'judge') M.phase = 'done';
      cb.gallery(M.gallery); emit();
    },
    next(ok) {
      if (!ok || M.phase !== 'result') return;
      advance(M, 0, M.round, true, now(), rand);
      advance(M, 1, M.round, true, now(), rand);
      shown = -1; cb.peer([]); emit();
    },
    vote() {},
    again() {},
    leave() {},
  };
}
