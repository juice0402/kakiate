// ゲームの入口：ホーム（部屋をつくる・参加する・ひとりで練習・遊び方・設定）と、場面を足す所
import { addScene, go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { data } from '../core/save.js';
import { bgm } from '../core/sound.js';
import { ask } from '../core/ui.js';
import { mediaUrl } from '../core/art.js';
import { CODE_LEN, cleanCode, validCode } from '../rules/code.js';
import { initLang, t, lang } from './i18n.js';
import { fitText, fitPh } from './fit.js';
import { onResize } from '../core/screen.js';
import { game, startSolo, hostRoom, enterRoom, savedRoom, leaveGame, cancelEnter } from './flow.js';
import { hockeyScene } from './hockey.js';
import { waitScene } from './wait.js';
import { playScene } from './play.js';
import { resultScene } from './result.js';
import { settingsScene } from './settings.js';
import { pinField } from './kb.js';
import { needAgree, closeAgree } from './agree.js';
import { STORE } from '../data/game.js';

const $ = (id) => document.getElementById(id);

// ロゴ：日本語は線の絵（src/index.html の .logo-art）。ほかの言語は題の字で作る（1語目が赤でぷんぷん・のこりは紺に黄色の影）
function setLogo() {
  const h = document.querySelector('.logo'), box = h.querySelector('[data-logo]'), title = t('title');
  h.setAttribute('aria-label', title);
  if (lang() === 'ja') return;
  const cut = title.indexOf(' '), a = document.createElement('b'), b = document.createElement('i');
  a.textContent = cut > 0 ? title.slice(0, cut) : title;
  b.textContent = cut > 0 ? title.slice(cut + 1) : '';
  box.replaceChildren(a, b);
  box.hidden = false;
  h.classList.add('worded');
}

// ホームの字を箱に合わせる（言葉の長い言語）：ロゴの2段目は1行のまま小さく（短い語だけが1行にならないように）・下の2つのボタンは1行・招待コードの入力例
function fitTitle() {
  for (const el of document.querySelectorAll('.logo-text > *')) fitText(el, 0.6);
  fitText($('b-howto'), 0.74); fitText($('b-settings'), 0.74);
  const chip = document.querySelector('[data-store]'); if (!chip.hidden) fitText(chip, 0.75);
  fitPh($('in-code'), 0.9375);
}

// アプリ版のお知らせ（ホームの右上の小さい札）：ウェブ版を iPhone・iPad で開いた人にだけ出す。アプリの中と、STORE.open が true になるまでは出さない
// （部屋に入るとちゅうでは出さない＝待っている相手を置いていかないように、ホームだけ）。見た目の確かめは `?store=ask`（どの端末でも出る）
function storeChip() {
  const a = document.querySelector('[data-store]');
  const asked = /[?&]store=ask(&|$)/.test(location.search);
  const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const show = !window.APP_PLATFORM && /^https:\/\/apps\.apple\.com\//.test(STORE.url) && (asked || (STORE.open && apple));
  if (show) a.href = STORE.url;
  a.hidden = !show;
}

export function setupGame() {
  initLang();
  storeChip();
  setLogo();
  for (const el of document.querySelectorAll('img[data-art]')) { const u = mediaUrl(el.dataset.art); if (u) el.src = u; }   // キャラの絵（src/data/media.js の表から）
  const msg = $('t-msg'), input = $('in-code'), resume = $('b-resume');
  const say = (key) => { msg.textContent = key ? t(key) : ''; };
  const first = cleanCode(new URLSearchParams(location.search).get('room'));
  const st = { invite: validCode(first) ? first : '', job: 0 };
  const enter = async (job, busyKey) => {
    const n = ++st.job;   // つなぐのに長くかかった前の頼みの返事で、あとの頼みの字を書きかえない
    say(busyKey);
    const err = await job();
    if (n === st.job) say(err);
    showResume();
  };
  // オンラインの入口（つくる・参加・もどる・招待）：はじめての人には、先に同意の窓。「やめる」なら何も送らない
  const online = async (job, busyKey) => { st.job++; return (await needAgree()) ? enter(job, busyKey) : null; };
  // 「対戦にもどる」は、もどれる部屋があるときだけ（入れなかった・期限が切れたら消す）
  const showResume = () => { const code = savedRoom(); resume.hidden = !code; if (code) resume.textContent = t('resume', code); };

  addScene('title', {
    el: $('sc-title'),
    enter(p) {
      if (game.s) leaveGame();   // ホームに来たら試合は終わり（ボタンからは、先に leaveGame している）
      say(p.msg || '');
      fitTitle();
      showResume();
      // 招待の住所（QR・リンク）で開いた：1回だけ、そのまま部屋に入る。住所から ?room= を外す（開きなおしで また入らないように）
      const invite = st.invite; st.invite = '';
      if (invite) {
        input.value = invite;
        try { const u = new URL(location.href); u.searchParams.delete('room'); history.replaceState(null, '', u); } catch (e) { /* 住所を書きかえられない所 */ }
        if (!p.fixed) online(() => enterRoom(invite), 'joining');
      }
      bgm('title');
    },
    leave() { input.blur(); closeAgree(); },
  });
  input.addEventListener('input', () => { const v = cleanCode(input.value); if (v !== input.value) input.value = v; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('b-join').click(); } });   // キーボードの「開く」でも参加
  act($('b-make'), () => online(hostRoom, 'making'));
  act($('b-join'), () => {
    const code = cleanCode(input.value);
    if (!validCode(code)) { say('codeBad'); return null; }
    input.blur();
    return online(() => enterRoom(code), 'joining');
  });
  act(resume, () => { const code = savedRoom(); if (!code) { showResume(); return null; } return online(() => enterRoom(code), 'joining'); });
  act($('b-solo'), () => { st.job++; say(''); startSolo(); });   // startSolo が、待っている つくる・参加をやめる
  onResize(() => { if (!$('sc-title').hidden) fitTitle(); });
  act($('b-settings'), () => { st.job++; cancelEnter(); say(''); go('settings'); });
  act($('b-howto'), () => { ask(t('howtoText'), { ok: t('close'), cancel: null }); });
  input.maxLength = CODE_LEN;
  pinField(input, $('sc-title'), input.parentElement);   // 招待コードを打つ間：欄がキーボードにかくれる分だけ、ホームを上へ送る

  addScene('hockey', hockeyScene($('sc-hockey')));
  addScene('wait', waitScene($('sc-wait')));
  addScene('play', playScene($('sc-play')));
  addScene('result', resultScene($('sc-result')));
  addScene('settings', settingsScene($('sc-settings')));
}

// スクショ用の見本のセーブ（#shot のときだけ main.js が呼ぶ。セーブには書かない）
export function shotSave() {
  Object.assign(data, { best: 580, plays: 12, wins: 7, tutorial: true });
}
