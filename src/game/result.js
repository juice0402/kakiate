// 見本：結果の場面。ごほうびは grantRun(runId) で1回だけ（連打・二重に入っても・開きなおしても2回入らない）
import { ACH, REVIEW_AT, TEXT, shareText } from '../data/game.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { data } from '../core/save.js';
import { add, grantRun } from '../core/wallet.js';
import { bgm } from '../core/sound.js';
import { achieve, score, review, share, inApp, openRanking } from '../core/app.js';

export function resultScene(el) {
  const q = (k) => el.querySelector(`[data-${k}]`);
  let last = 0;
  act(q('again'), () => go('play'));
  act(q('home'), () => go('title'));
  act(q('rank'), () => openRanking());
  act(q('share'), () => { share(shareText(last)); });
  return {
    el,
    enter(p) {
      const got = Number.isFinite(p.got) ? Math.max(0, Math.trunc(p.got)) : 25;
      const best = got > data.best;
      const first = grantRun(p.runId || 'run-sample', () => { data.plays += 1; add(got); });
      score(got);
      achieve(ACH.first);
      if (got >= 50) achieve(ACH.coin50);
      if (first && data.plays === REVIEW_AT) review();
      last = got;
      q('got').textContent = got;
      q('best').textContent = best ? `${TEXT.best}を こうしん` : `${TEXT.best} ${data.best}`;
      q('share').hidden = !(inApp() || (navigator.share && true));
      bgm('title');
    },
  };
}
