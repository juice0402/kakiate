// 対戦の場面：上に自分の絵（描く）・下に相手の絵（6つから当てる）。試合のようすは flow.js の game から読む
import { RULE } from '../rules/match.js';
import { PEN, HURRY_SEC } from '../data/game.js';
import { NET } from '../data/net.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { onResize } from '../core/screen.js';
import { se, bgm } from '../core/sound.js';
import { haptic, keepAwake } from '../core/app.js';
import { ask, closeAsk, toast } from '../core/ui.js';
import { t, wordName } from './i18n.js';
import { makePad, showArt, fitBox } from './pad.js';
import { game, timeLeft, lockLeft, leadLeft, sendDraw, sendFinal, sendAnswer, leaveGame, reportPeer, demo } from './flow.js';

export function playScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const ui = { set: q('set'), timer: q('timer'), score: q('score'), topic: q('topic'), ink: q('ink'), status: q('status'), hint: q('hint'),
    ready: q('ready'), report: q('report'), tools: q('tools'), choices: q('choices'), other: q('other'), boxMine: el.querySelector('[data-box="mine"]'), boxOther: el.querySelector('[data-box="other"]') };
  const s = { rev: -1, peerRev: -1, mineRev: -1, round: 0, dirty: false, sentAt: -1e9, sentOnce: false, ow: 80, oh: 50, picked: -1, txt: {}, full: false, asking: 0, began: 0, net: 'ok' };
  const pad = makePad(q('mine'), { onChange: () => { if (!s.began) s.began = performance.now(); s.dirty = true; s.full = false; gauge(); }, onFull: () => { s.full = true; } });

  // 字は、変わったときだけ書く（毎こま DOM をさわらない）
  const put = (name, node, text) => { if (s.txt[name] !== text) { s.txt[name] = text; node.textContent = text; } };
  const gauge = () => { ui.ink.style.width = `${Math.round(pad.left() * 100)}%`; ui.ink.classList.toggle('low', pad.left() < 0.15); };

  // ペン：色6つ（5は消しゴム）
  PEN.colors.forEach((col, c) => {
    const b = document.createElement('button');
    b.className = 'pen'; b.style.setProperty('--pen', col);
    b.setAttribute('aria-label', t('colorNames')[c]);
    if (c === RULE.colors - 1) { b.classList.add('eraser'); b.textContent = t('eraser'); }
    act(b, () => { pad.setColor(c); pens(); }, { gap: 0, anyTime: true });
    ui.tools.append(b);
  });
  const pens = () => { [...ui.tools.children].forEach((b, c) => b.setAttribute('aria-pressed', String(c === pad.color()))); };
  act(q('undo'), () => pad.undo(), { gap: 0, anyTime: true });
  act(q('clear'), () => pad.clear(), { gap: 0, anyTime: true });

  const size = () => {
    if (el.hidden) return;
    const a = ui.boxMine.getBoundingClientRect(), b = ui.boxOther.getBoundingClientRect();
    pad.size(...fitBox(a.width, a.height));
    [s.ow, s.oh] = fitBox(b.width, b.height);
    showArt(ui.other, game.peer, s.ow, s.oh);
  };
  onResize(size);
  // 択やひとことの行数で箱の高さが変わったら、絵の大きさを合わせなおす
  if (window.ResizeObserver) { const ro = new ResizeObserver(size); ro.observe(ui.boxMine); ro.observe(ui.boxOther); }

  // 答えの択を作りなおす（セットが変わったとき）
  const choices = (v) => {
    ui.choices.replaceChildren();
    for (const w of v.options) {
      const b = document.createElement('button');
      b.className = 'btn choice'; b.textContent = wordName(w); b.dataset.w = w;
      act(b, () => { if (game.net !== 'ok') return; s.picked = w; b.disabled = true; sendAnswer(w); haptic('light'); }, { gap: 200, anyTime: true });
      ui.choices.append(b);
    }
  };

  const newRound = (v) => {
    s.round = v.round; s.dirty = false; s.sentAt = -1e9; s.sentOnce = false; s.picked = -1; s.full = false; s.began = 0;
    pad.set([]); gauge(); choices(v);
    put('topic', ui.topic, t('topic', wordName(v.word)));
    se('go');
  };

  const apply = (v) => {
    if (v.round !== s.round) newRound(v);
    if (s.picked >= 0) { if (v.hit) se('ok'); else if (v.wrong.includes(s.picked)) se('ng'); if (v.hit || v.wrong.includes(s.picked)) s.picked = -1; }
    put('set', ui.set, t('setNo', v.round, RULE.rounds));
    put('score', ui.score, v.solo ? `${t('score')} ${v.score[0]}` : `${t('me')} ${v.score[v.i]}\n${t('peer')} ${v.score[1 - v.i]}`);
    ui.report.hidden = !!v.solo;
  };

  // 約2秒ごとに絵を送る。はじめの1回は「描いた」と数えるインクになって、描きはじめから1秒たってから
  const send = () => {
    const v = game.view, now = performance.now();
    if (!v || v.phase !== 'play' || !s.dirty || leadLeft() > 0 || now - s.sentAt < NET.sendMs) return;
    if (!s.sentOnce && (pad.ink() < RULE.firstInk || now - s.began < NET.firstMs)) return;
    if (!sendDraw(pad.lines())) return;
    s.dirty = false; s.sentAt = now; s.sentOnce = true;
  };

  act(q('quit'), () => {
    const my = ++s.asking;
    const solo = game.kind === 'solo';
    ask(t(solo ? 'quitSolo' : 'quitAsk'), { ok: t('quitOk'), cancel: t('quitNo'), danger: !solo }).then((yes) => {
      if (my !== s.asking || !yes) return;
      leaveGame(); go('title');
    });
  }, { anyTime: true });

  // 通報：確かめてから。届いたらホームへ（相手には「部屋を出た」とだけ伝わる）
  act(ui.report, () => {
    const my = ++s.asking;
    ask(t('reportAsk'), { ok: t('reportOk'), cancel: t('cancel'), danger: true }).then(async (yes) => {
      if (my !== s.asking || !yes) return;
      if (await reportPeer()) go('title', { msg: 'reportDone' }); else toast(t('reportFail'), 2600);
    });
  }, { anyTime: true });

  return {
    el,
    enter(p) {
      if (!game.s && p.fixed) demo('play');
      if (!game.s) { go('title'); return; }
      s.rev = -1; s.peerRev = -1; s.round = 0; s.txt = {};
      s.mineRev = -1;
      pens(); size(); keepAwake(true); bgm('play');
    },
    leave() {
      // セットが終わった：約2秒ごとの送りの間に描いた分を、作品用に1回だけ送る
      if (s.round && pad.lines().length) sendFinal(pad.lines());
      pad.enable(false); closeAsk(); s.asking++; keepAwake(false);
    },
    tick() {
      const v = game.view;
      if (!v || v.phase !== 'play') return;
      if (s.rev !== game.rev) { s.rev = game.rev; apply(v); }
      // 入り直したとき：サーバーが持っている自分の絵をもどす（同じセットの絵だけ・もう描いていたら上書きしない）
      if (s.mineRev !== game.mineRev) { s.mineRev = game.mineRev; if (game.mine && game.mine.length && game.mineRound === v.round && !pad.lines().length) { pad.set(game.mine); gauge(); s.sentOnce = true; } }
      if (s.peerRev !== game.peerRev) { s.peerRev = game.peerRev; showArt(ui.other, game.peer, s.ow, s.oh); }
      // つなぎ直したあと：切れている間に送った絵は届いていないかもしれない → もう一度送る
      if (s.net !== game.net) { if (game.net === 'ok' && pad.lines().length) s.dirty = true; s.net = game.net; }
      const lead = leadLeft(), left = Math.min(timeLeft(), RULE.playMs), lock = lockLeft();
      const sec = Math.ceil(left / 1000);
      put('timer', ui.timer, t('sec', sec));
      ui.timer.classList.toggle('hurry', sec <= HURRY_SEC && lead <= 0);
      ui.ready.hidden = lead <= 0;
      pad.enable(lead <= 0 && left > 0);
      const can = lead <= 0 && !v.hit && v.available && lock <= 0;
      for (const b of ui.choices.children) { const off = !can || v.wrong.includes(Number(b.dataset.w)); if (b.disabled !== off) b.disabled = off; b.classList.toggle('miss', v.wrong.includes(Number(b.dataset.w))); }
      put('status', ui.status, v.hit ? t(v.solved || v.solo ? 'stHitBoth' : 'stHit') : lock > 0 ? t('stLock', Math.ceil(lock / 1000)) : !v.available ? t('stWait') : v.solved ? t('stSolved') : t('stGuess'));
      const drawBy = left - (RULE.playMs - RULE.noDrawMs);
      const peerOff = game.kind === 'net' && game.room && game.room.on && game.room.on[1 - v.i] === false;
      put('hint', ui.hint, game.net === 'retry' ? t('netRetry') : peerOff ? t('peerOff') : s.full ? t('hintInk') : !v.sent && lead <= 0 && drawBy > 0 ? t('hintDraw', Math.ceil(drawBy / 1000)) : '');
      send();
    },
  };
}
