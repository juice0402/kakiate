// 設定：音を消す・BGM と効果音の音量・権利表記・データを消して最初から（確かめの窓・設定は残す）
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { opt, resetAll, saveOpt } from '../core/save.js';
import { setMute, setVolume, se } from '../core/sound.js';
import { ask, toast } from '../core/ui.js';
import { t, langList } from './i18n.js';
import { showLegal } from './agree.js';
import { openAchievements } from '../core/app.js';

export function settingsScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  const mute = q('mute'), bgmIn = q('bgm'), seIn = q('se'), langIn = q('lang');
  // ことば：おまかせ（端末の言語）か、言語を1つ。変えたら読みこみ直す（画面の字をぜんぶ入れなおす・部屋には入り直しで伝わる）
  for (const [k, name] of [['', t('langAuto')], ...langList()]) { const o = document.createElement('option'); o.value = k; o.textContent = name; langIn.append(o); }
  langIn.addEventListener('change', () => { opt.lang = langIn.value; saveOpt(); location.reload(); });
  const show = () => {
    mute.textContent = t(opt.mute ? 'off' : 'on');
    mute.setAttribute('aria-pressed', String(!opt.mute));
    bgmIn.value = opt.bgm; seIn.value = opt.se; langIn.value = opt.lang || '';
  };
  act(mute, () => { setMute(!opt.mute); show(); }, { gap: 200 });
  bgmIn.addEventListener('input', () => setVolume('bgm', bgmIn.value));
  seIn.addEventListener('input', () => setVolume('se', seIn.value));
  seIn.addEventListener('change', () => se('ok'));
  act(q('credits'), () => { ask(t('creditsText'), { ok: t('close'), cancel: null }); });
  act(q('legal'), () => { showLegal(); });
  act(q('gcopen'), () => { openAchievements(); });   // Game Center の実績（行は data-gc＝ログインしている人にだけ出る・core/app.js）
  act(q('reset'), () => {
    ask(t('resetAsk'), { ok: t('resetOk'), cancel: t('cancel'), danger: true }).then((yes) => {
      if (!yes) return;
      resetAll();
      toast(t('resetDone'));
      go('title');
    });
  });
  act(q('back'), () => go('title'));
  // 「ゲーム工房にもどる」：工房のページが index.html に window.KOBO_HOME='/kobo/<記号>' を足したときだけ出る（/ で始まる道だけ・アプリでは出ない）
  const kobo = typeof window.KOBO_HOME === 'string' && /^\/[\w\-/]*$/.test(window.KOBO_HOME) && !window.APP_PLATFORM ? window.KOBO_HOME : '';
  q('kobo').hidden = !kobo;
  act(q('kobo'), () => { if (kobo) location.href = kobo; });
  return { el, enter: show };
}
