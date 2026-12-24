// 待合：招待コードを見せて、相手が入るのを待つ（入ったらサーバーが試合を始める）
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { share } from '../core/app.js';
import { toast } from '../core/ui.js';
import { t } from './i18n.js';
import { game, leaveGame } from './flow.js';
import { inviteUrl } from './link.js';
import { qrSvg } from './qr.js';

export function waitScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const codeEl = q('code'), stateEl = q('state'), qrEl = q('qr'), qrNote = q('qrnote');
  let rev = -1, qrCode = '';
  const show = () => {
    rev = game.rev;
    const code = game.code || 'ABCDE';
    codeEl.textContent = code;
    if (qrCode !== code) { qrCode = code; qrEl.innerHTML = qrSvg(inviteUrl(code)); qrEl.hidden = !qrEl.firstChild; qrNote.hidden = qrEl.hidden; }
    const r = game.room;
    stateEl.textContent = game.net === 'retry' ? t('netRetry') : r && r.n >= 2 ? t('waitPeer') : t('waitText');
  };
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
  return { el, enter: show, tick() { if (rev !== game.rev) show(); } };
}
