// 部屋とのつなぎ（WebSocket）。切れたらつなぎ直す（同じ合鍵で同じ席にもどる）。便りの形は server/src/room.js と同じ
// 受ける：room（部屋のようす）・s（試合の見せる形）・art（相手の絵：足した線だけ。入り直したときは full と自分の mine）・gal（作品）・err
// 送る：hello・ping・draw（前回から変わった線・約2秒ごと）・fin（セットの終わりの絵）・ans・vote・again・leave・report（通報。返事は reported）
import { simulateIce, placeIce } from '../rules/hockey.js';
import { applyArt, artSender } from '../rules/art-sync.js';
import { NET } from '../data/net.js';
import { note } from '../core/log.js';

const FATAL = { idle: 'errIdle', lifetime: 'errLifetime', none: 'errNone', full: 'errFull', ver: 'errVer', key: 'errNet', moved: 'errMoved', closed: 'errNone', busy: 'errBusy' };

// 部屋のサーバーの場所。このページがサーバー（workers.dev）や手元（localhost）から出ているときは同じ所
export function apiBase() {
  const q = new URLSearchParams(location.search).get('api');
  if (q && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(q)) return q;
  const h = location.hostname, local = h === 'localhost' || h === '127.0.0.1';
  if (local && navigator.webdriver) return '';   // 点検の道具（tools/shot.py・mash.py）のページにはサーバーがない → つなぎに行かない（ためすときは ?api=）
  const own = location.protocol.startsWith('http') && (local || h.endsWith('.workers.dev'));
  return own && !window.__ARTIFACT ? location.origin : NET.api;
}

// 招待の住所（QR とコードを送る文に使う）：開くと、そのまま部屋に入る。アプリや試しのページからは、ウェブの遊ぶページの住所
export function inviteUrl(code) {
  const web = location.protocol.startsWith('http') && !window.__ARTIFACT;
  return `${web ? location.origin + location.pathname : `${NET.api}/`}?room=${code}`;
}

// 部屋を作る。{ code } か { err：言葉の表の名前 }
export async function createRoom() {
  if (!apiBase()) return { err: 'errNet' };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 7000);
  try {
    const r = await fetch(`${apiBase()}/v1/rooms`, { method: 'POST', signal: ac.signal });
    if (r.status === 429) return { err: 'errMany' };   // 1つの IP から作りすぎ
    if (r.status >= 500) return { err: 'errBusy' };    // サーバーには届いたが、部屋が止まっている
    if (!r.ok) return { err: 'errNet' };
    const j = await r.json();
    return typeof j.code === 'string' ? { code: j.code } : { err: 'errNet' };
  } catch (e) {
    return { err: await whyDown() };
  } finally {
    clearTimeout(timer);
  }
}

// つながらなかったわけ：サーバーの入口（/v1/health・部屋を起こさない）は答えるのに部屋に入れない＝部屋が止まっている（errBusy）。
// 入口も答えない＝電波（errNet）。つながらなかったときに1回だけきく
export async function whyDown() {
  if (!apiBase() || navigator.onLine === false) return 'errNet';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 3000);
  try {
    const r = await fetch(`${apiBase()}/v1/health`, { cache: 'no-store', signal: ac.signal });
    return r.ok ? 'errBusy' : 'errNet';
  } catch (e) {
    return 'errNet';
  } finally {
    clearTimeout(timer);
  }
}

export function makeLink(code, key, cb, lang) {
  const sender = artSender();
  let transit = 0, iceView = null;
  const st = { confirmed: 0, told: null, ws: null, closed: false, ever: false, tries: 0, last: 0, pinged: 0, downAt: 0, timer: null, beat: null, peer: [], artRound: 0, round: 0, gal: [] };
  const url = `${apiBase().replace(/^http/, 'ws')}/v1/rooms/${code}/ws`;
  const now = () => performance.now();
  const isOpen = () => st.ws && st.ws.readyState === 1;
  const tx = (o) => { if (!isOpen()) return false; try { st.ws.send(JSON.stringify(o)); return true; } catch (e) { return false; } };
  const txg = (o) => tx(st.g ? { ...o, g: st.g } : o);   // 試合の便りには試合の番号をつける（「もう一度」の前の試合の便りを、サーバーが見分ける）

  function fail(err) {
    if (st.closed) return;
    close();
    cb.fail(FATAL[err] || 'errNet');
  }
  function close() {
    st.closed = true;
    clearTimeout(st.timer); clearInterval(st.beat);
    document.removeEventListener('visibilitychange', wake);
    const ws = st.ws; st.ws = null;
    if (ws) { try { ws.close(1000, 'bye'); } catch (e) { /* もう閉じている */ } }
  }
  function lost() {
    if (st.closed) return;
    const ws = st.ws; st.ws = null;
    if (ws) { ws.onclose = null; ws.onmessage = null; try { ws.close(); } catch (e) { /* もう閉じている */ } }
    if (!st.downAt) { st.downAt = now(); cb.net('retry'); }
    if (now() - st.downAt > (st.ever ? NET.giveUpMs : 8000)) { fail('net'); return; }
    clearTimeout(st.timer);
    st.timer = setTimeout(open, Math.min(3000, 400 * 2 ** st.tries++));
  }
  function open() {
    if (st.closed || st.ws) return;
    if (!apiBase()) { setTimeout(() => fail('net'), 0); return; }
    let ws;
    try { ws = new WebSocket(url); } catch (e) { lost(); return; }
    st.ws = ws; st.last = now(); st.openAt = now(); st.gotRoom = false;
    ws.onopen = () => { st.last = now(); tx({ t: 'hello', key, ver: NET.ver, lang }); };
    ws.onmessage = (e) => {
      if (ws !== st.ws || typeof e.data !== 'string') return;
      st.last = now();
      let m = null;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      try { on(m); } catch (err) { note('error', `便り：${err && err.message}`); }
    };
    // 4009＝同じ席にほかの画面が入った：つなぎ直さない（2つの画面で席の取り合いになる）
    ws.onclose = (e) => { if (ws !== st.ws) return; if (e.code === 4010) fail('idle'); else if (e.code === 4011) fail('lifetime'); else if (e.code === 4009) fail('moved'); else lost(); };
    ws.onerror = () => {};
  }
  function setPeer(lines, round) { st.peer = lines; st.artRound = round; cb.peer(lines); }
  function on(m) {
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'pong') { transit = Math.max(0, Math.min(150, (now() - st.pinged) / 2)); return; }
    if (m.t === 'err') { fail(m.err); return; }
    // ok:false＝部屋は出られたが、ブロックできなかった（weak）。saved:false＝ブロックはできたが、通報の記録は残らなかった（block：1日の上限など）
    if (m.t === 'reported') { if (st.told) st.told(m.ok === false ? 'weak' : m.saved === false ? 'block' : 'done'); return; }
    if (m.t === 'room') {
      st.ever = true; st.tries = 0; st.gotRoom = true;
      if (st.downAt) { st.downAt = 0; }
      cb.net('ok'); cb.room(m);
      return;
    }
    if (m.t === 'bar' && iceView?.phase === 'hockey') {
      // 描画フレームの予測と別に、採用時刻までの確定状態を手元に持つ。
      const ice = { ...iceView.ice, lines: iceView.ice.lines.slice(), last: iceView.ice.last.slice() };
      simulateIce(ice, m.now);
      iceView = { ...iceView, ice, now: m.now + transit };
      placeIce(iceView, m.i, { id: ice.id, turn: ice.turn, line: m.line }, m.now);
      cb.view(iceView);
      return;
    }
    if (m.t === 's') {
      // 新しいセット・新しい試合（1セット目で終わった試合の「もう一度」は、セットの数が同じまま）。入り直したとき（st.g がまだない）は、先に届いた自分の絵を消さない
      if (m.round !== st.round || (st.g !== undefined && m.g !== st.g)) {
        sender.reset(m.round, [], 0);
        cb.mine([], m.round);
      }
      st.round = m.round; st.g = m.g; st.confirmed = m.artRev;
      if (m.phase === 'play' && st.artRound !== m.round) setPeer([], m.round);
      if (m.phase === 'play' && m.round === 1 && st.gal.length) { st.gal = []; cb.gallery([]); }   // もう一度：前の試合の作品をかたづける
      iceView = m.ice ? m : null;
      if (m.ice) m.now += transit;
      cb.view(m);
      return;
    }
    if (m.t === 'artRetry' && sender.retry(m.r, m.rev)) cb.retryArt();
    if (m.t === 'art') {
      if (Array.isArray(m.full)) setPeer(m.full, m.r);
      else if (m.r === st.artRound && Array.isArray(m.add)) setPeer(applyArt(st.peer, m), m.r);
      if (Array.isArray(m.mine)) { st.round = m.r; sender.reset(m.r, m.mine, m.rev); cb.mine(m.mine, m.r); }
      return;
    }
    if (m.t === 'gal') {
      if (Array.isArray(m.g)) st.gal = m.g; else if (Array.isArray(m.a)) st.gal[m.k] = m.a;
      cb.gallery(st.gal.slice());
    }
  }
  function wake() {
    if (document.hidden || st.closed || isOpen() || (st.ws && st.ws.readyState === 0)) return;   // つなぎかけは待つ
    clearTimeout(st.timer);
    if (st.ws) lost(); else open();
  }

  const born = performance.now();
  st.beat = setInterval(() => {
    if (st.closed) return;
    // 入るとき：部屋の知らせ（room）が 10秒 来なければ あきらめる（返事〔pong〕だけ来て、部屋に入れないままのことがある）
    if (!st.ever && now() - born > 10000) { fail('net'); return; }
    if (!st.ws) return;
    const t = now();
    // つなぎ直したあとも同じ：このつなぎで room が10秒来なければ、切れたものとして つなぎ直す（あきらめるまでの時間は lost が数える）
    if (!st.gotRoom && t - st.openAt > 10000) { lost(); return; }
    if (t - st.last > NET.deadMs) { lost(); return; }
    if (isOpen() && t - st.pinged >= NET.pingMs) { st.pinged = t; tx({ t: 'ping' }); }
  }, 1000);
  document.addEventListener('visibilitychange', wake);
  open();

  return {
    kind: 'net',
    code,
    pump() {},
    activity: (here) => tx({ t: here ? 'here' : 'button' }),
    draw: (lines) => !st.downAt && sender.draw(st.round, lines, txg),
    final: (lines) => sender.final(st.round, lines, st.confirmed, txg),
    answer: (x) => txg({ t: 'ans', r: st.round, x }),
    mode: (mode, lobby) => tx({ t: 'mode', mode, lobby }),
    swap: lobby => tx({ t: 'swap', lobby }),
    stroke: (id, turn, line) => tx({ t: 'stroke', id, turn, line }),
    goal: () => tx({ t: 'goal' }),
    ready: (ok, lobby) => tx({ t: 'ready', ok, lobby }),
    reveal: (ok) => txg({ t: 'reveal', r: st.round, ok }),
    next: (ok) => txg({ t: 'next', r: st.round, ok }),
    vote: (star) => txg({ t: 'vote', r: st.round, star: !!star }),
    again: () => tx({ t: 'again' }),
    leave() { tx({ t: 'leave' }); close(); },
    // 通報：サーバーの返事（reported）を4秒まで待つ。届いたら 'done'・'block'・'weak'（サーバーがこのつなぎを閉じる）・届かなければ ''
    report() {
      return new Promise((resolve) => {
        if (st.told || !tx({ t: 'report' })) { resolve(''); return; }
        const timer = setTimeout(() => { st.told = null; resolve(''); }, 4000);
        st.told = (how) => { clearTimeout(timer); st.told = null; st.closed = true; close(); resolve(how); };
      });
    },
  };
}
