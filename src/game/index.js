// 見本のゲーム：タイトル・遊ぶ・結果・お店・設定（ひな形の部品をぜんぶ使う形）
// 新しいゲームは src/game/ を消して書く。setupGame（場面を足す）と shotSave（スクショの見本のセーブ）は残す
import { addScene, go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { data } from '../core/save.js';
import { coin } from '../core/wallet.js';
import { bgm } from '../core/sound.js';
import { ask } from '../core/ui.js';
import { openRanking } from '../core/app.js';
import { TEXT } from '../data/game.js';
import { playScene } from './play.js';
import { resultScene } from './result.js';
import { shopScene } from './shop.js';
import { settingsScene } from './settings.js';

const $ = (id) => document.getElementById(id);

export function setupGame() {
  addScene('title', {
    el: $('sc-title'),
    enter() { $('t-coin').textContent = coin(); bgm('title'); },
  });
  act($('b-start'), () => go('play'));
  act($('b-shop'), () => go('shop'));
  act($('b-settings'), () => go('settings'));
  act($('b-howto'), () => { ask(TEXT.howto, { ok: 'とじる', cancel: null }); });
  act($('b-rank'), () => openRanking());
  addScene('play', playScene($('sc-play')));
  addScene('result', resultScene($('sc-result')));
  addScene('shop', shopScene($('sc-shop')));
  addScene('settings', settingsScene($('sc-settings')));
}

// スクショ用の見本のセーブ（#shot のときだけ main.js が呼ぶ。セーブには書かない）
export function shotSave() {
  Object.assign(data, { best: 58, plays: 12, color: 'blue', tutorial: true });
  data.wallet.coin = 345;
  data.items.blue = 1;
}
