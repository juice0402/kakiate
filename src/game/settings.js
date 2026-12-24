// 見本：設定。音を消す・BGM と効果音の音量・権利表記・データを消して最初から（確かめの窓・設定は残す）
import { TEXT, CREDITS } from '../data/game.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { opt, resetAll } from '../core/save.js';
import { setMute, setVolume, se } from '../core/sound.js';
import { ask, toast } from '../core/ui.js';

export function settingsScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const mute = q('mute'), bgmIn = q('bgm'), seIn = q('se');
  const show = () => {
    mute.textContent = opt.mute ? 'オフ' : 'オン';
    mute.setAttribute('aria-pressed', String(!opt.mute));
    bgmIn.value = opt.bgm; seIn.value = opt.se;
  };
  act(mute, () => { setMute(!opt.mute); show(); }, { gap: 200 });
  bgmIn.addEventListener('input', () => setVolume('bgm', bgmIn.value));
  seIn.addEventListener('input', () => setVolume('se', seIn.value));
  seIn.addEventListener('change', () => se('coin'));
  act(q('credits'), () => { ask(CREDITS.join('\n'), { ok: 'とじる', cancel: null }); });
  act(q('reset'), () => {
    ask(TEXT.reset, { ok: '消す', cancel: 'やめる', danger: true }).then((yes) => {
      if (!yes) return;
      resetAll();
      toast(TEXT.resetDone);
      go('title');
    });
  });
  act(q('back'), () => go('title'));
  return { el, enter: show };
}
