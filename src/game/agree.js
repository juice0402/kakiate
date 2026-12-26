// 同意の窓：はじめてオンライン対戦（部屋をつくる・参加・もどる・招待）を使う前に1回。「同意して始める」を押すまで、サーバーには何も送らない
// 設定の「利用規約・プライバシー」からは、読むだけの形（ボタンは「とじる」だけ）で開く。ひとり練習は、サーバーにつながないので出さない
import { act } from '../core/guard.js';
import { opt, saveOpt } from '../core/save.js';
import { LEGAL } from '../data/game.js';
import { t, lang } from './i18n.js';

let pending = null, wired = false;
const box = () => document.getElementById('agree');
function close(answer) {
  const el = box();
  if (el) el.hidden = true;
  const p = pending; pending = null;
  if (p) p(answer);
}
function open(view) {
  const el = box();
  if (!el) return Promise.resolve(false);
  if (!wired) {
    wired = true;
    act(el.querySelector('[data-ok]'), () => close(true), { anyTime: true });
    act(el.querySelector('[data-cancel]'), () => close(false), { anyTime: true });
  }
  close(false);
  const tag = lang() === 'ja' ? '#ja' : '#en';   // 規約のページは日本語と英語
  el.querySelector('[data-terms]').href = LEGAL.terms + tag;
  el.querySelector('[data-privacy]').href = LEGAL.privacy + tag;
  el.querySelector('[data-ok]').hidden = view;
  el.querySelector('[data-note]').hidden = view;
  el.querySelector('[data-cancel]').textContent = t(view ? 'close' : 'cancel');
  el.hidden = false;
  return new Promise((resolve) => { pending = resolve; });
}

// 確かめの道具（自動で動かすブラウザ）は同意ずみとして進める。窓そのものを確かめるときは ?agree=ask
const auto = () => navigator.webdriver === true && !/[?&]agree=ask/.test(location.search);
export function agreed() { return opt.agree >= LEGAL.ver || auto(); }
export async function needAgree() {
  if (agreed()) return true;
  const ok = await open(false);
  if (ok) { opt.agree = LEGAL.ver; saveOpt(); }
  return ok;
}
export function showLegal() { return open(true); }
export function closeAgree() { close(false); }
