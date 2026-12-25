// 待合：招待コードを見せて、相手が入るのを待つ（2人の準備OKで開始）
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { share } from '../core/app.js';
import { bgm } from '../core/sound.js';
import { toast } from '../core/ui.js';
import { t } from './i18n.js';
import { game, leaveGame } from './flow.js';
import { inviteUrl } from './link.js';
import { qrSvg } from './qr.js';
import { fitText } from './fit.js';
import { onResize } from '../core/screen.js';

export function waitScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const codeEl = q('code'), stateEl = q('state'), qrEl = q('qr'), qrNote = q('qrnote');
  const ready = q('lobby-ready');
  // 遊びの札のひとこと：太字のときの行数ぶんを取っておくための形にする（room.css の .modecard span）
  for (const sp of el.querySelectorAll('.modecard span')) { const i = document.createElement('i'); i.textContent = sp.dataset.txt = sp.textContent; sp.replaceChildren(i); }
  let rev = -1, qrCode = '', lastMode = null, myPick = '';
  const show = () => {
    rev = game.rev;
    const code = game.code || 'ABCDE';
    codeEl.textContent = code;
    if (qrCode !== code) { qrCode = code; qrEl.innerHTML = qrSvg(inviteUrl(code)); qrEl.hidden = !qrEl.firstChild; qrNote.hidden = qrEl.hidden; }
    const r = game.room;
    const hockey = r?.mode === 'hockey';
    q('modes').hidden = !r;
    for (const b of el.querySelectorAll('[data-mode]')) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === (hockey ? 'hockey' : 'draw')));
      b.dataset.lobby = String(r?.lobby);
    }
    const paired = !!(r && r.on.every(Boolean) && game.net === 'ok');
    const mine = paired && r.ready[r.you];
    qrEl.hidden = paired || !qrEl.firstChild;
    qrNote.hidden = qrEl.hidden;
    q('share').hidden = paired;
    q('pair').hidden = ready.hidden = !paired;
    q('lobby-title').textContent = t(paired ? 'lobbyTitle' : 'waitTitle');
    stateEl.textContent = t(paired ? (mine ? 'lobbyWaiting' : 'lobbyGuide')
      : game.net === 'retry' ? 'netRetry' : r && r.n >= 2 ? 'waitPeer' : 'waitText');
    // 相手が来たら、招待（大きいコード・QR・送る）はしまって、コードは上の小さい札に
    q('invite').hidden = paired;
    q('roomchip').hidden = !paired; q('code-mini').textContent = code;
    el.classList.toggle('paired', paired);
    fitText(stateEl, 0.76);
    // 相手が遊びを変えたら、ひとこと知らせる（準備OK は取り消される）
    const mode = r ? (hockey ? 'hockey' : 'draw') : null;
    if (mode && lastMode && mode !== lastMode && paired && mode !== myPick) toast(t('modeChanged', t(hockey ? 'modeIce' : 'modeDraw')), 2200);
    if (mode === myPick) myPick = '';
    lastMode = mode;
    if (!paired) return;
    for (const [el, ok] of [[q('self-state'), mine], [q('peer-state'), r.ready[1 - r.you]]]) {
      el.textContent = t(ok ? 'lobbyReady' : 'lobbyBusy');
      el.classList.toggle('ok', ok);
    }
    ready.textContent = t(mine ? 'lobbyUndo' : 'lobbyReady');
    ready.classList.toggle('big', !mine);
    ready.dataset.lobby = String(r.lobby);
    ready.dataset.next = mine ? 'off' : 'on';
    // 言葉の長い言語：札とボタンは いつも1行（入るまで字を小さく）
    for (const k of ['self-state', 'peer-state']) fitText(q(k).parentElement, 0.72);
    fitText(ready, 0.72);
  };
  for (const b of el.querySelectorAll('[data-mode]')) act(b, () => {
    const r = game.room;
    if (r && game.net === 'ok' && String(r.lobby) === b.dataset.lobby) { myPick = b.dataset.mode; game.s.mode(b.dataset.mode, r.lobby); }
  });
  act(ready, () => {
    const r = game.room;
    if (game.kind === 'net' && game.net === 'ok' && r && r.on.every(Boolean) && String(r.lobby) === ready.dataset.lobby)
      game.s.ready(ready.dataset.next === 'on', r.lobby);
  });
  act(q('share'), async () => {
    const text = t('shareText', game.code);
    const web = `\n${inviteUrl(game.code)}`;
    try {
      if (share(text + web)) return;
      await navigator.clipboard.writeText(text + web);
      toast(t('copied'));
    } catch (e) {
      toast(game.code);
    }
  });
  act(q('cancel'), () => { leaveGame(); go('title'); });
  onResize(() => { if (!el.hidden) show(); });
  return { el, enter() { lastMode = null; myPick = ''; bgm('title'); show(); }, tick() { if (rev !== game.rev) show(); } };
}
