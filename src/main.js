// はじまり：部品を用意して、はじめの場面へ。ゲームの中身は src/game/index.js（setupGame・shotSave）
// - ?scene=<場面>：その場面から開く（セーブを読まない・書かない＝確かめが本当のセーブをこわさない）
// - ?dev=1：調べる道具・?seed=<数>：乱数の種を決める
// - #shot=<場面>：App Store のスクショ（navigator.webdriver のときだけ。見本のセーブで開いて時間を止める）
import { CONFIG } from './data/config.js';
import { catchAll } from './core/log.js';
import { setSeed } from './core/rng.js';
import { load, flush } from './core/save.js';
import { initScreen } from './core/screen.js';
import { start, pause, resume, freeze, step, setIntervalMs } from './core/loop.js';
import { go, names, onChange } from './core/scene.js';
import { releaseAll } from './core/input.js';
import { initSound } from './core/sound.js';
import { initApp } from './core/app.js';
import { clearGuide } from './core/guide.js';
import { installHooks } from './core/hooks.js';
import { initDev } from './core/dev.js';
import { setupGame, shotSave } from './game/index.js';
import { debugState } from './game/flow.js';

catchAll();
const q = new URLSearchParams(location.search);
const fixed = q.get('scene') || '';
if (fixed || q.has('seed')) setSeed(Number(q.get('seed')) || 7);

load({ off: !!fixed });
initScreen(document.querySelector('[data-ans]'));
initSound();
setupGame();
initApp();

// 隠れたら：時間を止める・指をはなす・セーブ。もどったら続ける（1回に進むのは0.1秒まで＝loop.js）
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pause(); releaseAll(); flush(); } else resume();
});
addEventListener('pagehide', () => { releaseAll(); flush(); });
addEventListener('blur', releaseAll);
addEventListener('orientationchange', releaseAll);

// スクショの場面（ios-kobo の shots.py が location.hash を変える）
function shot() {
  const m = /(?:^|[#&])shot=([\w-]+)/.exec(location.hash);
  if (!navigator.webdriver || !m || !names().includes(m[1])) return false;
  setSeed(7);
  load({ off: true });
  shotSave();
  clearGuide();
  freeze(false);
  go(m[1], { shot: true });
  step(60);
  freeze(true);
  return true;
}
addEventListener('hashchange', shot);

const hooks = installHooks({ cfg: { id: CONFIG.id, saveVersion: CONFIG.saveVersion, start: CONFIG.start }, kaki: debugState });
// ホームと設定はイベント駆動。対戦中は時計と通信を確認し、待合と結果は低頻度で更新。
onChange((name) => setIntervalMs(name === 'hockey' ? 16 : name === 'play' ? 33 : name === 'wait' || name === 'result' ? 100 : 0));
start();
if (!shot()) {
  const first = fixed && names().includes(fixed) ? fixed : CONFIG.start;
  go(first, { fixed: !!fixed });
}
initDev(q.get('dev') === '1', !!window.__ARTIFACT);
document.documentElement.classList.add('is-ready');
hooks.bootMs = Math.round(performance.now());   // 起動にかかった時間（tools/perf.py が見る）
hooks.ready = true;
