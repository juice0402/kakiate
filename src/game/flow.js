// 試合の流れ：ひとり練習（solo.js）か部屋（link.js）から届いた物を1か所（game）に持ち、場面を切りかえる
// 場面（wait・play・result）は、毎こま game.rev を見て、変わっていたら描きなおす
import { go, current } from '../core/scene.js';
import { onTick } from '../core/loop.js';
import { data, opt, markDirty, flush, saveOpt } from '../core/save.js';
import { NET } from '../data/net.js';
import { makeSolo } from './solo.js';
import { makeLink, createRoom, whyDown } from './link.js';
import { answerText } from '../rules/answer.js';
import { newIce } from '../rules/hockey.js';
import { lang } from './i18n.js';
import { WORDS } from '../data/words.js';
import { SHOT, shotLines } from '../data/shot.js';
import { gcTrack, gcReset } from './gc.js';

export const game = { retryRev: 0, s: null, kind: '', code: '', view: null, at: 0, peer: [], peerRev: 0, mine: null, mineRound: 0, mineRev: 0, gallery: [], galRev: 0, room: null, net: 'ok', rev: 0, counted: false, demo: false, hold: 0 };

// 無操作の判定はサーバーのみ。通常の通信がないボタンだけ、操作を補足する。
const idleCheck = document.getElementById('idle-check');
let actAt = -1e9;
document.addEventListener('click', (e) => {
  if (game.kind !== 'net' || !game.s || !e.isTrusted) return;
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.hasAttribute('data-here')) game.s.activity(true);
  else if (b.matches('.pen,[data-share],[data-undo],[data-clear],[data-quit],[data-report],[data-exit],#dialog [data-cancel]')) {
    // 「動いている」の知らせは NET.actMs に1回でたりる（放置の判定は3分・ペンをかえるたびに送らない）
    const t = performance.now();
    if (t - actAt < NET.actMs && !(game.room && game.room.warned)) return;
    actAt = t; game.s.activity(false);
  }
}, true);

const now = () => performance.now();
const since = () => (game.view ? now() - game.at : 0);
export const lockLeft = () => (game.view ? Math.max(0, game.view.lock - since()) : 0);
export const leadLeft = () => (game.view ? Math.max(0, game.view.lead - since()) : 0);

let holdTimer = 0;
// 対戦の場面を、この時刻（performance.now の形）までは結果へ切りかえない（長くても 1.6秒）
export function holdScene(until) { game.hold = Math.max(game.hold, Math.min(until, performance.now() + 1600)); }

function route() {
  if (!game.s || game.demo) return;
  const v = game.view;
  const to = !v || v.phase === 'wait' ? 'wait' : v.ice ? 'hockey' : v.phase === 'play' ? 'play' : 'result';
  // 答えの札の ○✕ を見せている間は、結果へ進むのを少し待つ（holdScene）
  const left = to === 'result' && current() === 'play' ? game.hold - performance.now() : 0;
  if (left > 0) { clearTimeout(holdTimer); holdTimer = setTimeout(route, left + 20); return; }
  if (current() !== to) go(to);
}

function count(v, before) {
  if (v.phase !== 'done' || !before || before === 'done' || game.demo) return;   // 終わりに変わったしゅんかんだけ（終わった部屋に入り直しても数えない）
  data.plays += 1;
  markDirty();
}

function reset(kind, code) {
  idleCheck.hidden = true;
  if (game.s) game.s.leave();
  gcReset();
  Object.assign(game, { s: null, kind, code, view: null, at: 0, peer: [], mine: null, mineRound: 0, gallery: [], room: null, net: 'ok', counted: false, demo: false, hold: 0 });
  game.peerRev++; game.mineRev++; game.rev++;
}

function forget() { if (data.room) { data.room = ''; data.roomAt = 0; markDirty(); flush(); } }

function callbacks(onFail) {
  return {
    view(v) {
      const prev = game.view, before = prev ? prev.phase : ''; game.view = v; game.at = now(); game.rev++; count(v, before);
      if (!game.demo) gcTrack(game.kind, prev, v);   // Game Center の実績（変わったしゅんかんだけ）
      // セットが終わった知らせ：対戦の場面が さいごの札（相手の正解の ○）を出せるように、1こま待ってから結果へ（札が出れば、そこで holdScene がのびる）
      if (before === 'play' && v.phase !== 'play' && current() === 'play') holdScene(now() + 120);
      route();
    },
    peer(lines) { game.peer = lines; game.peerRev++; },
    retryArt() { game.retryRev++; },
    mine(lines, r) { game.mine = lines; game.mineRound = r || 0; game.mineRev++; },
    gallery(g) { game.gallery = g; game.galRev++; game.rev++; },
    room(r) { idleCheck.hidden = !r.warned; game.room = r; game.rev++; },
    net(n) { if (game.net !== n) { game.net = n; game.rev++; } },
    fail(err) { onFail(err); },
  };
}

// ホームからの入り方（つくる・参加）は1つだけ。ほかの操作（練習・設定・別の参加）で、前の頼みをやめる
// （おそい返事があとから来て、練習や設定のとちゅうで待合へ飛ばないように＝codex-irai#46 の 2）
let attempt = 0, pending = null;
export function cancelEnter() {
  attempt++;
  const p = pending; pending = null;
  if (!p) return;
  if (game.kind === 'net' && !game.room) reset('', '');   // まだ入れていない つなぎを閉じる
  p('');
}

export function startSolo(opts) {
  cancelEnter();
  reset('solo', '');
  game.demo = !!(opts && opts.demo);
  game.s = makeSolo(callbacks(() => {}), opts);
  route();
}

// 席の合鍵（この端末のしるし）。設定のほうに持つ（「最初から」で消えない＝ブロックがはずれない）。前の版はセーブに入れていた
function seatKey() {
  const ok = (k) => typeof k === 'string' && /^[\w-]{16,54}$/.test(k);   // サーバーが受けとる形（logic.js の join。?p= の付けたしの分だけ短く）
  if (!ok(opt.seat)) {   // ない・こわれている：前の版の合鍵か、新しい合鍵に
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    opt.seat = ok(data.seatKey) ? data.seatKey : Array.from(a, (x) => x.toString(16).padStart(2, '0')).join('');
    saveOpt();
  }
  const p = new URLSearchParams(location.search).get('p');   // 同じブラウザの2つのタブでためすとき：?p=2
  return p ? `${opt.seat}-${p.replace(/[^\w]/g, '').slice(0, 8)}` : opt.seat;
}

// 部屋に入る。入れたら ''、だめなら言葉の表の名前（errNone など）を返す
export function enterRoom(code) {
  cancelEnter();
  reset('net', code);
  return new Promise((resolve) => {
    let first = true;
    const done = (err) => { if (pending === done) pending = null; resolve(err); };
    pending = done;
    const cb = callbacks((err) => {
      const was = game.s; game.s = null;
      reset('', '');
      // 部屋のコードを消すのは、その部屋がもう使えないときだけ。消さない：席をゆずっただけ（同じブラウザのもう1つの画面が使っている）・
      // 電波でつながらなかっただけ（入る前でも、試合のとちゅうで つなぎ直しをあきらめたときでも。部屋はまだあるかもしれない → 15分は「対戦にもどる」）・
      // 1回も入れなかった部屋が、もどれる部屋とは別
      if (err !== 'errMoved' && err !== 'errNet' && !(first && data.room !== code)) forget();
      if (first) { first = false; if (err === 'errNet') whyDown().then(done); else done(err); } else if (was) go('title', { msg: err });   // 1回も入れなかった：電波か、部屋が止まっているかを見分ける
    });
    const room = cb.room;
    cb.room = (r) => {
      room(r);
      if (r.waiting && game.view) {
        game.view = null; game.gallery = []; game.galRev++; route();
      }
      if (data.room !== code || first) { data.room = code; data.roomAt = Date.now(); markDirty(); flush(); }   // 入れるたびに、もどれる間（15分）を数えなおす
      if (first) { first = false; done(''); route(); }
    };
    game.s = makeLink(code, seatKey(), cb, lang());
  });
}

export async function hostRoom() {
  cancelEnter();
  const n = attempt;
  const r = await createRoom();
  if (n !== attempt) return '';   // 待っている間に、ほかの操作をした
  if (!r.code) return r.err;
  return enterRoom(r.code);
}

// もどれる部屋（リロードやアプリを閉じたあと）
export function savedRoom() {
  return data.room && Date.now() - data.roomAt < NET.roomKeepMs ? data.room : '';
}

export function leaveGame() {
  cancelEnter();
  const wasNet = game.kind === 'net';
  reset('', '');
  if (wasNet) forget();
}

// 確かめ用（?scene=<場面>）：通信なしで、その場面の絵を作る
export function demo(scene, shot = false) {
  let t = 1000;
  if (scene === 'hockey') {   // ホッケーの見本：サーブの前の止まった盤面（線を1本ずつ）。通信なし・時計は進めない
    cancelEnter();
    reset('solo', '');
    game.demo = true;
    game.s = { kind: 'solo', pump() {}, leave() {}, stroke: () => false, goal() {}, again() {}, swap() {} };
    game.room = { on: [true, true], lobby: 0 };
    const ice = newIce(t, Math.random), at = ice.start - 900;
    ice.lines = [[108, 446, 236, 418, at + 5000], [124, 58, 252, 84, at + 5000]];
    game.view = { phase: 'hockey', g: 1, i: 0, round: 0, ice, now: at, loser: null, again: false, peerAgain: false, peerGone: false };
    game.at = now(); game.rev++;
    return;
  }
  // shot（App Store のスクショ・#shot=）：お題と絵を決め打ちにして、自分の紙にも お題どおりの絵を出す（data/shot.js）
  startSolo({ rand: Math.random, now: () => t, demo: true, deck: shot ? SHOT.deck.map((k) => WORDS.indexOf(k)) : null });
  const s = game.s, M = s.match;
  const mine = () => (shot ? shotLines(WORDS[M.players[0].word]) : [[0, 60, 60, 200, 180, 300, 90], [1, 320, 60, 380, 200]]);
  const guess = () => { s.draw(mine()); s.answer(answerText(M.players[1].word, lang())); t += 200; s.pump(); };
  t = M.begin + (shot ? 30000 : 6000); s.pump();
  if (shot && scene === 'play') { s.draw(mine()); game.mine = mine(); game.mineRound = M.round; game.mineRev++; }
  if (scene === 'result') { for (let n = 0; n < 5; n++) { guess(); s.next(true); t = M.begin + 6000; s.pump(); } }
  game.at = now(); game.rev++;
}

// 相手を通報する：届いたら試合を出てホームへ（ホームに出す字の名前 reportDone か reportWeak を返す）。届かなければ何もしない（''）
// reportWeak＝部屋は出られたが、サーバーがブロックを記録できなかった（「もう同じ部屋にならない」と約束しない）
// reportBlock＝ブロックはできたが、通報の記録（絵）は残らなかった（「通報したよ」と言わない）
export async function reportPeer() {
  const s = game.s;
  if (!s || game.kind !== 'net' || game.net !== 'ok') return '';
  const how = await s.report();
  if (!how) return '';
  if (game.s === s) { game.s = null; reset('', ''); forget(); }   // つなぎは、返事が来た時にもう閉じている
  return how === 'weak' ? 'reportWeak' : how === 'block' ? 'reportBlock' : 'reportDone';
}

export const sendDraw = (lines) => (game.s ? game.s.draw(lines) : false);
export const sendFinal = (lines) => { if (game.s && !game.demo) game.s.final(lines); };
export const sendAnswer = (text) => { if (game.s) game.s.answer(text); };
export const sendReveal = (ok) => game.s?.reveal(ok);
export const sendNext = (ok) => game.s?.next(ok);
export const sendVote = (star) => { if (game.s) game.s.vote(star); };
export const sendAgain = () => { if (game.s && game.kind === 'solo') startSolo(); else if (game.s) game.s.again(); };

onTick(() => { if (game.s && !game.demo) game.s.pump(); });

// 確かめの道具（tools/*.py）用：window.__hina.kaki()。ひとり練習のときだけ、見本のお題の答え（字）も返す。myText＝自分のお題の字
export function debugState() {
  const v = game.view, m = game.s && game.s.match;
  return { kind: game.kind, code: game.code, net: game.net, phase: v ? v.phase : '', round: v ? v.round : 0, view: v, lead: leadLeft(),
    peer: game.peer.length, gallery: game.gallery.length, room: game.room, answer: m && m.players[1] ? answerText(m.players[1].word, lang()) : null, myText: v && v.word !== undefined ? answerText(v.word, lang()) : '' };
}
