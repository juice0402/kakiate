// 盤面は常に自分が下。軌道は端末で再生し、線を離した時だけ4座標を送る。
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { keepAwake } from '../core/app.js';
import { bgm } from '../core/sound.js';
import { ask, closeAsk, toast } from '../core/ui.js';
import { ICE, simulateIce, iceLine } from '../rules/hockey.js';
import { game, leaveGame, reportPeer, sendAgain, demo } from './flow.js';
import { onLetGo } from './pad.js';
import { calm } from './kb.js';
import { t } from './i18n.js';

const ink = '#203356', teal = '#00897f', coral = '#e65a40';
const put = (el, s) => { if (el.textContent !== s) el.textContent = s; };

export function hockeyScene(el) {
  const q = k => el.querySelector('[data-' + k + ']');
  const paper = q('rink'), c = paper.getContext('2d'), banner = q('ice-banner'), note = q('ice-note');
  const end = q('ice-end'), again = q('ice-again'), swap = q('ice-swap');
  let drag, pending, seen, h, goal, requestAt, last, rev, trail = [];
  const home = () => { leaveGame(); go('title'); };
  act(q('ice-back'), home);
  act(q('ice-home'), async () => {
    if (!game.view || game.view.phase === 'done' || await ask(t('quitAsk'), { ok: t('quitOk'), cancel: t('quitNo') })) home();
  });
  act(q('ice-report'), async () => {
    if (!await ask(t('iceReport'), { ok: t('reportOk'), cancel: t('cancel'), danger: true })) return;
    const told = await reportPeer();
    if (told) go('title', { msg: told }); else toast(t('reportFail'));
  });
  act(again, sendAgain);
  act(swap, () => game.s.swap(game.room.lobby));

  const point = e => {
    const r = paper.getBoundingClientRect();
    return [Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * ICE.w),
      Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * ICE.h)];
  };
  const can = () => game.net === 'ok' && game.view?.phase === 'hockey' && h && !h.paused && goal < 0;
  paper.addEventListener('pointerdown', e => {
    if (!can() || drag || !e.isPrimary) return;
    const p = point(e);
    if (p[1] < ICE.h / 2 + ICE.margin) return;
    paper.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, start: p, line: null };
  });
  const move = e => {
    const [x, y] = point(e);
    drag.line = [...drag.start, x, Math.max(ICE.h / 2 + ICE.margin, y)];
  };
  paper.addEventListener('pointermove', e => { if (drag?.id === e.pointerId) move(e); });
  paper.addEventListener('pointerup', e => {
    if (drag?.id !== e.pointerId) return;
    move(e);
    const line = drag.line; drag = null;
    if (!can() || !iceLine(line) || performance.now() - last < ICE.gap) return;
    if (game.s.stroke(h.id, h.turn, line)) {
      last = performance.now(); pending = iceLine(line);
    }
  });
  paper.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) drag = null; });
  onLetGo(() => { drag = null; });
  calm(paper);   // リンクの上では iOS のルーペを出さない   // 隠れた・向きが変わった：引きかけの線をやめる

  function stroke(x, y, a, b, color, width) {
    c.beginPath(); c.moveTo(x, y); c.lineTo(a, b); c.lineWidth = width; c.strokeStyle = color; c.stroke();
  }
  function disc(x, y, r, color) {
    c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill();
  }
  function paint(i, now) {
    c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, ICE.w, ICE.h); c.lineCap = 'round';
    c.setLineDash([6, 8]); stroke(0, 280, 360, 280, '#617993', 2); c.setLineDash([]);
    c.strokeStyle = '#8497ad'; c.beginPath(); c.arc(180, 280, 44, 0, Math.PI * 2); c.stroke();
    for (const y of [0, 560]) {
      const color = y ? teal : coral;
      c.lineWidth = 2; c.strokeStyle = color; c.beginPath(); c.arc(180, y, 52, 0, Math.PI * 2); c.stroke();
      stroke(14, y, 346, y, color, 12);
      for (const x of [52, 308]) disc(x, y ? 462 : 98, 5, color);
    }
    c.save();
    if (i) { c.translate(360, 560); c.rotate(Math.PI); }
    h.lines.forEach((l, seat) => {
      if (!l || now > l[4]) return;
      c.globalAlpha = Math.min(1, (l[4] - now) / 280);
      stroke(l[0], l[1], l[2], l[3], ink, 10);
      stroke(l[0], l[1], l[2], l[3], seat === i ? '#39d9bc' : '#ff936c', 6);
      c.globalAlpha = 1;
    });
    if (goal < 0 && now >= h.start) {
      trail.push([h.x, h.y]); if (trail.length > 7) trail.shift();
      trail.forEach(([x, y], k) => disc(x, y, k + 2, '#18355e26'));
    }
    disc(h.x, h.y + 2, ICE.radius + 1, ink);
    disc(h.x, h.y - 1, ICE.radius - 1, '#ffce3e');
    disc(h.x - 2, h.y - 4, 3, '#fff7c9');
    c.restore();
    if (pending && performance.now() - last < ICE.gap) stroke(...pending, teal, 6);
    const guide = drag?.line && iceLine(drag.line);
    if (guide) { c.setLineDash([8, 5]); stroke(...guide, teal, 6); c.setLineDash([]); }
  }

  function tick() {
    const v = game.view;
    if (!v?.ice) return;
    const i = v.i, done = v.phase === 'done', now = game.demo ? v.now : v.now + performance.now() - game.at;   // 見本（?scene=hockey）は時計を進めない
    if (v !== seen) {
      if (h?.id !== v.ice.id || h.turn !== v.ice.turn) {
        pending = drag = null; trail = []; last = -Infinity;
      }
      if (v.ice.paused || h?.last[i] !== v.ice.last[i]) pending = null;
      if (v.ice.paused) drag = null;
      h = { ...v.ice, lines: v.ice.lines.slice() };
      goal = -1; seen = v;
    }
    if (rev !== game.rev) {
      rev = game.rev;
      put(q('own'), String(h.score[i])); put(q('away'), String(h.score[1 - i]));
      end.hidden = !done;
      if (done) {
        put(q('ice-title'), t(v.loser === i ? 'iceLose' : v.loser === 1 - i ? 'iceWin' : 'iceEnd'));
        put(q('ice-result'), h.score[i] + ' − ' + h.score[1 - i]);
        const offline = game.net !== 'ok' || !game.room?.on[1 - i] || v.peerGone;
        again.disabled = offline || !!v.again; swap.disabled = offline || !!v.swap;
        put(again, t(v.again ? 'againWait' : 'again'));
        put(swap, t(v.swap ? 'againWait' : v.peerSwap ? 'drawInvited' : 'drawNext'));
        banner.hidden = true; paint(i, now);
      }
    }
    if (!done) {
      if (!h.paused && goal < 0) {
        goal = simulateIce(h, now);
        if (goal >= 0) requestAt = now + (i === goal ? 0 : 350);
      }
      // 一方だけが時計の確認を頼み、返事がなければもう一方が補う。
      if (goal >= 0 && now >= requestAt && game.net === 'ok') { game.s.goal(); requestAt = now + 1200; }
      const left = h.start - now;
      const msg = h.paused ? t('peerOff') : goal >= 0 ? t('iceCheck') : left <= 0 ? '' :
        h.turn && left > 1000 ? t(h.vy * (i ? -1 : 1) < 0 ? 'iceGoal' : 'iceLost') : t('iceLead', Math.ceil(left / 1000));
      if (banner.hidden === !!msg) banner.hidden = !msg;
      put(banner, msg);
      paint(i, h.paused || now);
    }
    put(note, game.net !== 'ok' ? t('netRetry') : v.peerGone ? t('peerGone') : !game.room?.on[1 - i] ? t('peerOff') :
      done ? (v.peerAgain ? t('againPeer') : '') : h.hits ? t('iceRally', h.hits) : t('iceHint'));
  }
  return { el,
    enter(p) {
      if (!game.s && p && (p.fixed || p.shot)) demo('hockey');   // 見本：止まった盤面を出す（試合がなくても「ホーム」でもどれる）
      seen = h = null; rev = -1; keepAwake(true); bgm('hockey'); tick();
    },
    leave() { keepAwake(false); closeAsk(); drag = null; }, tick };
}
