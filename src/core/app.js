// App Store のアプリ（ios-kobo）の中だけにある関数を「あるときだけ」呼ぶ。ブラウザ（工房）では何もしない
// - Game Center：開いたときと 'app-gamecenter' のときに、取った実績と最高記録を送りなおす（あとからログインした人の分も入る）
// - data-gc を付けたボタン（ランキングなど）は、Game Center にログインしている人にだけ見せる（小さく・すみに）
// - review()：何かをやりとげたあとに1回（出すかは Apple が決める）
import { data, markDirty } from './save.js';
import { note, safe } from './log.js';

const W = () => (typeof window !== 'undefined' ? window : {});
function call(name, ...a) {
  const f = W()[name];
  if (typeof f !== 'function') return false;
  safe(() => f(...a), name);
  return true;
}

export function inApp() { return W().APP_PLATFORM === 'ios'; }
export function haptic(kind = 'light') { call('APP_HAPTIC', kind); }

export function share(text) {
  if (call('APP_SHARE', text)) return true;
  const n = W().navigator;
  if (n && n.share) { n.share({ text }).catch(() => {}); return true; }
  return false;
}

let asked = false;
export function review() { if (asked) return; asked = true; call('APP_REVIEW'); }

export function gcReady() { return W().APP_GAMECENTER === true; }

// 記録（大きいほどよい整数）。最高記録をセーブに残して送る
export function score(n) {
  n = Math.max(0, Math.trunc(Number(n) || 0));
  if (n > data.best) { data.best = n; markDirty(); }
  call('APP_SCORE', data.best);
}

// 実績（id は英小文字・数字・_ で、頭に記号。docs/kobo/gamecenter.json と同じ id）
export function achieve(id) {
  if (!/^[a-z0-9_]{1,100}$/.test(id)) { note('error', `実績の id が使えない：${id}`); return; }
  if (data.ach[id] !== 1) { data.ach[id] = 1; markDirty(); }
  call('APP_ACHIEVE', id);
}

export function openRanking() { call('APP_RANKING'); }
export function openAchievements() { call('APP_ACHIEVEMENTS'); }
export function notify(list) { return call('APP_NOTIFY_SET', list); }
export function keepAwake(on) { return call('APP_KEEP_AWAKE', !!on); }

function resend() {
  for (const id of Object.keys(data.ach)) call('APP_ACHIEVE', id);
  if (data.best > 0) call('APP_SCORE', data.best);
}
export function showGcButtons() {
  if (typeof document === 'undefined') return;
  for (const el of document.querySelectorAll('[data-gc]')) el.hidden = !gcReady();
}

// main.js がセーブを読んだあとに1回
export function initApp() {
  resend();
  showGcButtons();
  addEventListener('app-gamecenter', () => { resend(); showGcButtons(); });
}
