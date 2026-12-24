// 結果の場面：途中結果（次のセットまで）・最終審査（相手の作品に星）・終わり（勝ち負け・もう一度）と、作品のならび
import { HURRY_SEC } from '../data/game.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { onResize } from '../core/screen.js';
import { se, bgm } from '../core/sound.js';
import { t, wordName } from './i18n.js';
import { showArt, fitBox } from './pad.js';
import { game, timeLeft, sendVote, sendAgain, leaveGame, reportPeer, demo } from './flow.js';
import { ask, closeAsk, toast } from '../core/ui.js';

const GAP = 8, PAD = 8, HEAD = 20;   // 作品のならびのすきま・1枚のふち・見出しの高さ（game.css の .gallery と同じ）

export function resultScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const ui = { title: q('title'), score: q('score'), word: q('word'), gain: q('gain'), note: q('note'), judge: q('judge'), end: q('end'), again: q('again'), report: q('report'), gallery: q('gallery') };
  const s = { rev: -1, galKey: '', note: '', phase: '', asking: 0 };

  const titleOf = (v) => {
    const i = v.i, me = v.score[i], you = v.score[1 - i];
    if (v.phase === 'result') return t('resSet', v.round);
    if (v.phase === 'judge') return t('resJudge');
    if (v.loser !== null) return t(v.loser === 2 ? 'resBoth' : v.loser === i ? 'resIdleLose' : 'resIdleWin');
    if (v.solo) return t('resSolo');
    return t(me === you ? 'resDraw' : me > you ? 'resWin' : 'resLose');
  };

  // 作品：途中結果では いまのセットだけ・最終審査と終わりでは ぜんぶ（左が自分・右が相手）
  const gallery = (v) => {
    const g = game.gallery, from = v.phase === 'result' ? Math.max(0, v.history.length - 1) : 0;
    const rows = Math.max(1, v.history.length - from), gw = ui.gallery.clientWidth, gh = ui.gallery.clientHeight;
    const key = `${v.phase}:${from}:${game.galRev}:${v.history.length}:${gw}x${gh}`;
    if (key === s.galKey) return;
    s.galKey = key;
    ui.gallery.replaceChildren();
    // スクロールなしで ぜんぶ見えるように、行の数で絵の大きさを決める
    for (const key2 of ['galMine', 'galPeer']) { const p = document.createElement('p'); p.className = 'galhead'; p.textContent = t(key2); ui.gallery.append(p); }
    const [w, h] = fitBox((gw - GAP) / 2 - PAD, (gh - HEAD - GAP * rows) / rows - PAD);
    for (let k = from; k < v.history.length; k++) {
      if (!g[k]) continue;
      for (const seat of [v.i, 1 - v.i]) {
        const f = document.createElement('figure'), cv = document.createElement('canvas'), cap = document.createElement('figcaption');
        cap.textContent = wordName(v.history[k].words[seat]);
        f.append(cv, cap);
        ui.gallery.append(f);
        showArt(cv, g[k][seat] || [], w, h);
      }
    }
  };

  const show = () => {
    const v = game.view;
    if (!v) return;
    const i = v.i, h = v.history[v.history.length - 1];
    ui.title.textContent = titleOf(v);
    ui.score.textContent = v.solo ? `${t('score')} ${v.score[0]}` : `${t('me')} ${v.score[i]}｜${t('peer')} ${v.score[1 - i]}`;
    // 相手のお題と今回の点は、途中結果のときだけ（最終審査と終わりは、下の作品にぜんぶ出る）
    const one = v.phase === 'result' && !!h;
    ui.word.hidden = !one; ui.gain.hidden = !one;
    ui.word.textContent = one ? t('resPeerWord', wordName(h.words[1 - i])) : '';
    ui.gain.textContent = !one ? '' : v.solo ? t('resGainSolo', h.gain[i][0]) : t('resGain', h.gain[i][0], h.gain[i][1]);
    ui.judge.hidden = !(v.phase === 'judge' && !v.ready);
    ui.end.hidden = v.phase !== 'done';
    ui.again.disabled = !!v.again || !!v.peerGone;
    ui.report.hidden = !!v.solo;
    if (v.phase !== s.phase) { s.phase = v.phase; if (v.phase === 'done') se('end'); }
    gallery(v);
    note();
  };

  const note = () => {
    const v = game.view;
    if (!v) return;
    const sec = Math.ceil(timeLeft() / 1000);
    let text = '';
    if (game.net === 'retry') text = t('netRetry');
    else if (v.phase === 'result') text = t('resNext', sec);
    else if (v.phase === 'judge') text = t(v.ready ? 'judgeWait' : 'judgeAsk', sec);
    else if (v.phase === 'done' && !v.solo) text = v.peerGone ? t('peerGone') : v.again ? t('againWait') : v.peerAgain ? t('againPeer') : v.gotStar ? t('resStar') : '';
    if (text !== s.note) { s.note = text; ui.note.textContent = text; }
    ui.note.classList.toggle('hurry', v.phase === 'judge' && sec <= HURRY_SEC);
  };

  act(q('star'), () => { sendVote(true); se('star'); });
  act(q('skip'), () => sendVote(false));
  act(q('again'), () => sendAgain());
  act(q('home'), () => { leaveGame(); go('title'); });
  act(ui.report, () => {
    const my = ++s.asking;
    ask(t('reportAsk'), { ok: t('reportOk'), cancel: t('cancel'), danger: true }).then(async (yes) => {
      if (my !== s.asking || !yes) return;
      if (await reportPeer()) go('title', { msg: 'reportDone' }); else toast(t('reportFail'), 2600);
    });
  }, { anyTime: true });
  onResize(() => { if (!el.hidden) show(); });

  return {
    el,
    enter(p) {
      if (!game.s && p.fixed) demo('result');
      if (!game.s) { go('title'); return; }
      s.rev = -1; s.galKey = ''; s.note = ''; ui.note.textContent = ''; s.phase = game.view ? game.view.phase : '';
      bgm('title');
      show();
    },
    leave() { closeAsk(); s.asking++; },
    tick() {
      if (s.rev !== game.rev) { s.rev = game.rev; show(); } else note();
    },
  };
}
