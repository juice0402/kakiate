// 結果の場面：途中結果（次のセットまで）・最終審査（相手の作品に星）・終わり（もう一度）と、作品のならび
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { onResize } from '../core/screen.js';
import { se, bgm } from '../core/sound.js';
import { t, wordName } from './i18n.js';
import { showArt, fitBox } from './pad.js';
import { fitText } from './fit.js';
import { game, sendNext, sendVote, sendAgain, leaveGame, reportPeer, demo } from './flow.js';
import { ask, closeAsk, toast } from '../core/ui.js';
import { RULE } from '../rules/match.js';

const GAP = 8, PAD = 8, HEAD = 20, HEAD_ONE = 30;   // 作品のならびのすきま・1枚のふち・見出しの高さ（game.css の .gallery と同じ。HEAD_ONE＝途中結果のお題つきの見出し＝room.css）

// 絵の中の名前を、絵の幅の中に入れる（game.css の .gallery figcaption）
function fitCap(c) {
  const over = () => c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1;
  fitText(c, 0.7);
  for (const cls of ['two', 'brk']) { if (!over()) return; c.classList.add(cls); fitText(c, 0.66); }
  if (over()) { c.classList.remove('two', 'brk'); c.style.fontSize = ''; c.style.fontSize = `${(parseFloat(getComputedStyle(c).fontSize) * 0.66).toFixed(2)}px`; }   // 入りきらない名前：1行で「…」（とちゅうの語が まるごと消えないように）
}

export function resultScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const ui = { title: q('title'), dots: q('dots'), pair: q('res-pair'), note: q('note'), judge: q('judge'), next: q('advance'), cont: q('continue'), end: q('end'), again: q('again'), report: q('report'), gallery: q('gallery') };
  const s = { rev: -1, galKey: '', note: '', phase: '', asking: 0, vote: '', voteAt: 0 };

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
    const head = v.phase === 'result' ? HEAD_ONE : HEAD;
    const stack = v.phase === 'result' && gh > gw * .625 + 2 * head + 3 * GAP + 2 * PAD;
    ui.gallery.classList.toggle('stack', stack);
    // 途中結果は、見出しにお題を出す（自分「ごはん」・相手「くじら」）。最終審査と終わりは、絵の中の小さい札に
    const one = v.phase === 'result' ? v.history[v.history.length - 1] : null;
    ui.gallery.classList.toggle('one', !!one);
    for (const [key2, seat] of [['galMine', v.i], ['galPeer', 1 - v.i]]) {
      const p = document.createElement('p'); p.className = 'galhead';
      p.textContent = one ? t(key2 + 'Word', wordName(one.words[seat])) : t(key2);
      ui.gallery.append(p);
    }
    const [w, h] = stack ? fitBox(gw - PAD, (gh - 2 * head - GAP * 3) / 2 - PAD) : fitBox((gw - GAP) / 2 - PAD, (gh - head - GAP * rows) / rows - PAD);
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
    // 長いお題：見出しは1行のまま字を小さく・絵の中の名前は絵の幅の中で（fitCap）
    for (const p of ui.gallery.querySelectorAll('.galhead')) fitText(p, 0.6);
    if (!one) for (const c of ui.gallery.querySelectorAll('figcaption')) fitCap(c);
  };

  const show = () => {
    const v = game.view;
    if (!v) return;
    const i = v.i, h = v.history[v.history.length - 1];
    ui.title.textContent = titleOf(v);
    const one = v.phase === 'result' && !!h;
    // 進みぐあいの点（終わったセットの数）
    const done = v.history.length;
    if (ui.dots.dataset.n !== String(done)) { ui.dots.dataset.n = String(done); ui.dots.innerHTML = Array.from({ length: RULE.rounds }, (x, k) => `<i${k < done ? ' class="on"' : ''}></i>`).join(''); }
    ui.dots.hidden = !!v.solo && v.phase === 'done';
    // 下の箱は、どの場面でも同じ高さ：ひとこと・2人の札・ボタン1段（左が大きいボタン・右に小さいボタン）
    // 2人の札：途中結果と最終審査は「OK／まだ」・終わりは えらんだ物（もう一度／ホッケー／まだ）
    const end = v.phase === 'done';
    ui.pair.hidden = !!v.solo;
    const chip = (node, ok, swap, gone) => {
      node.textContent = t(gone ? 'chipGone' : swap ? 'chipIce' : ok ? (end ? 'chipAgain' : 'chipOk') : 'chipWait');
      node.classList.toggle('ok', !gone && !!(ok || swap));
    };
    chip(q('res-me'), end ? v.again : v.ready, end && v.swap, false);
    chip(q('res-peer'), end ? v.peerAgain : v.peerReady, end && v.peerSwap, end && v.peerGone);
    // 「ホーム」はいつも左上（途中は確かめてから・終わりはそのまま出る）
    q('exit').hidden = end; q('home').hidden = !end;
    // 最終審査：えらんだあとも、ボタンは同じ場所に残す（押せない形・えらんだほうに印）
    ui.judge.hidden = v.phase !== 'judge';
    // えらんだら、サーバーの返事を待つ間も2つとも押せない（先に届いたほうが決まるので、あとから押したほうの印にならないように）
    const voting = v.phase === 'judge' && !v.ready && !!s.vote && performance.now() - s.voteAt < 3000;
    if (v.phase !== 'judge' || (!v.ready && !voting)) s.vote = '';
    // 決まったあとの印は、サーバーが受けとったほう（myStar）。返事がおそくて えらび直していても、相手に届いた物と同じになる。切れている間は押せない
    const picked = v.ready ? (v.myStar ? 'star' : 'skip') : voting ? s.vote : '';
    for (const k of ['star', 'skip']) { const b = q(k); b.disabled = !!v.ready || voting || game.net !== 'ok'; b.classList.toggle('picked', picked === k); }
    ui.cont.hidden = !one;
    ui.next.textContent = t(v.ready ? 'cancelNext' : 'resNext');
    ui.next.classList.toggle('big', !v.ready);
    const offline = !v.solo && (game.net !== 'ok' || game.room?.on?.[1 - i] === false);
    ui.next.disabled = offline;
    ui.end.hidden = v.phase !== 'done';
    ui.again.disabled = offline || !!v.again || !!v.peerGone;
    q('swap').hidden = !!v.solo || !!v.peerGone;
    q('swap').disabled = offline || !!v.swap;
    q('swap').textContent = t(!v.swap && v.peerSwap ? 'resIceInvited' : 'resIce');   // えらんだかどうかは、上の2人の札で見せる
    ui.report.hidden = !!v.solo;
    if (v.phase !== s.phase) { s.phase = v.phase; if (v.phase === 'done') se('end'); }
    gallery(v);
    note();
    // 言葉の長い言語：札とボタンの字を、箱に入るまで小さく（箱の高さは決め打ち＝room.css）
    for (const k of ['res-me', 'res-peer']) fitText(q(k).parentElement, 0.72);
    for (const k of ['star', 'skip', 'advance', 'again', 'swap']) fitText(q(k), 0.72);
    fitText(ui.title, 0.5);   // 題は いつも1行（上の帯の高さが場面で変わらない）。左右のボタンを出し入れしたあとに はかる
  };

  const note = () => {
    const v = game.view;
    if (!v) return;
    let text = '';
    if (game.net === 'retry') text = t('netRetry');
    else if (v.phase === 'result') text = v.solo ? '' : game.room?.on?.[1 - v.i] === false ? t('peerOff') : t(v.ready ? 'againWait' : v.peerReady ? 'nextPeer' : 'nextBoth');
    else if (v.phase === 'judge') text = t(v.ready ? 'judgeWait' : 'judgeAsk');
    else if (v.phase === 'done' && !v.solo) text = v.peerGone ? t('peerGone') : v.again ? t('againWait') : v.peerAgain ? t('againPeer') : v.gotStar ? t('resStar') : '';
    if (text !== s.note) { s.note = text; ui.note.textContent = text; fitText(ui.note, 0.76); }
  };

  act(ui.next, () => sendNext(!game.view.ready));
  act(q('exit'), async () => {
    const my = ++s.asking;
    if (game.view.ready) sendNext(false);
    const yes = await ask(t(game.view.solo ? 'quitSolo' : 'quitAsk'), { ok: t('quitOk'), cancel: t('quitNo') });
    if (my === s.asking && yes) { leaveGame(); go('title'); }
  });
  const pick = (k) => { if (s.vote || !game.view || game.view.ready || game.net !== 'ok') return false; s.vote = k; s.voteAt = performance.now(); s.rev = -1; sendVote(k === 'star'); return true; };
  act(q('star'), () => { if (pick('star')) se('star'); });
  act(q('skip'), () => { pick('skip'); });
  act(q('swap'), () => game.s.swap(game.room.lobby));
  act(q('again'), () => sendAgain());
  act(q('home'), () => { leaveGame(); go('title'); });
  act(ui.report, () => {
    const my = ++s.asking;
    ask(t('reportAsk'), { ok: t('reportOk'), cancel: t('cancel'), danger: true }).then(async (yes) => {
      if (my !== s.asking || !yes) return;
      const told = await reportPeer();
      if (told) go('title', { msg: told }); else toast(t('reportFail'), 2600);
    });
  }, { anyTime: true });
  onResize(() => { if (!el.hidden) { show(); fitText(ui.note, 0.76); } });

  return {
    el,
    enter(p) {
      if (!game.s && (p.fixed || p.shot)) demo('result', !!p.shot);
      if (!game.s) { go('title'); return; }
      s.rev = -1; s.galKey = ''; s.note = ''; ui.note.textContent = ''; s.phase = game.view ? game.view.phase : '';
      bgm('title');
      show();
    },
    leave() { closeAsk(); s.asking++; },
    tick() {
      if (s.vote && game.view && !game.view.ready && performance.now() - s.voteAt >= 3000) { s.voteAt = 0; s.rev = -1; }   // 返事が来なかった：もう一度えらべる
      if (s.rev !== game.rev) { s.rev = game.rev; show(); } else note();
    },
  };
}
