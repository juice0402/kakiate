// 結果の場面：途中結果（次のセットまで）・最終審査（相手の作品に星）・終わり（もう一度）と、作品のならび
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { onResize } from '../core/screen.js';
import { se, bgm } from '../core/sound.js';
import { t, wordName } from './i18n.js';
import { showArt, fitBox } from './pad.js';
import { game, sendNext, sendVote, sendAgain, leaveGame, reportPeer, demo } from './flow.js';
import { ask, closeAsk, toast } from '../core/ui.js';

const GAP = 8, PAD = 8, HEAD = 20;   // 作品のならびのすきま・1枚のふち・見出しの高さ（game.css の .gallery と同じ）

export function resultScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const ui = { title: q('title'), word: q('word'), note: q('note'), judge: q('judge'), next: q('advance'), cont: q('continue'), end: q('end'), again: q('again'), report: q('report'), gallery: q('gallery') };
  const s = { rev: -1, galKey: '', note: '', phase: '', asking: 0 };

  const titleOf = (v) => {
    if (v.phase === 'result') return t('resSet', v.round);
    if (v.phase === 'judge') return t('resJudge');
    if (v.loser !== null) return t('interrupted');
    if (v.solo) return t('resSolo');
    return t('teamDone');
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
    // 縦に並べた方が大きく見られる場合だけ、途中結果の作品を上下に配置。
    const stack = v.phase === 'result' && gh > gw * .625 + 2 * HEAD + 3 * GAP + 2 * PAD;
    ui.gallery.classList.toggle('stack', stack);
    for (const key2 of ['galMine', 'galPeer']) { const p = document.createElement('p'); p.className = 'galhead'; p.textContent = t(key2); ui.gallery.append(p); }
    const [w, h] = stack ? fitBox(gw - PAD, (gh - 2 * HEAD - GAP * 3) / 2 - PAD) : fitBox((gw - GAP) / 2 - PAD, (gh - HEAD - GAP * rows) / rows - PAD);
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
    // 相手のお題は、途中結果のときだけ（最終審査と終わりは、下の作品にぜんぶ出る）
    const one = v.phase === 'result' && !!h;
    ui.word.hidden = !one;
    ui.word.textContent = one ? t('resPeerWord', wordName(h.words[1 - i])) : '';
    ui.judge.hidden = !(v.phase === 'judge' && !v.ready);
    ui.cont.hidden = !one;
    ui.next.textContent = t(v.ready ? 'cancelNext' : 'resNext');
    const offline = !v.solo && (game.net !== 'ok' || game.room?.on?.[1 - i] === false);
    ui.next.disabled = offline;
    ui.end.hidden = v.phase !== 'done';
    ui.again.disabled = offline || !!v.again || !!v.peerGone;
    q('swap').hidden = v.phase !== 'done' || !!v.solo || !!v.peerGone;
    q('swap').disabled = offline || !!v.swap;
    q('swap').textContent = t(v.swap ? 'againWait' : v.peerSwap ? 'iceInvited' : 'iceNext');
    ui.report.hidden = !!v.solo;
    if (v.phase !== s.phase) { s.phase = v.phase; if (v.phase === 'done') se('end'); }
    gallery(v);
    note();
  };

  const note = () => {
    const v = game.view;
    if (!v) return;
    let text = '';
    if (game.net === 'retry') text = t('netRetry');
    else if (v.phase === 'result') text = v.solo ? '' : game.room?.on?.[1 - v.i] === false ? t('peerOff') : t(v.ready ? 'againWait' : v.peerReady ? 'nextPeer' : 'nextBoth');
    else if (v.phase === 'judge') text = t(v.ready ? 'judgeWait' : 'judgeAsk');
    else if (v.phase === 'done' && !v.solo) text = v.peerGone ? t('peerGone') : v.again ? t('againWait') : v.peerAgain ? t('againPeer') : v.gotStar ? t('resStar') : '';
    if (text !== s.note) { s.note = text; ui.note.textContent = text; }
  };

  act(ui.next, () => sendNext(!game.view.ready));
  act(q('exit'), async () => {
    const my = ++s.asking;
    if (game.view.ready) sendNext(false);
    const yes = await ask(t(game.view.solo ? 'quitSolo' : 'quitAsk'), { ok: t('quitOk'), cancel: t('quitNo') });
    if (my === s.asking && yes) { leaveGame(); go('title'); }
  });
  act(q('star'), () => { sendVote(true); se('star'); });
  act(q('skip'), () => sendVote(false));
  act(q('swap'), () => game.s.swap(game.room.lobby));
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
