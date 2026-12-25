// 対戦の部屋（Durable Object・部屋1つに1つ）。ここは通信と保存だけ。きまりは logic.js と src/rules/match.js
// サーバーの時刻で操作を受け付ける前に、部屋の期限と試合の状態を確認する。
// つながっているかは ping で見る：'{"t":"ping"}' には部屋を起こさずに自動で返事（setWebSocketAutoResponse）。その時刻と入った時刻で「さいごに便りが来た時」を知る
// 保存は席ごとに分ける（毎回ぜんぶ書かない）：room＝部屋と試合の数字／art0・art1＝いまのセットの絵／gal＝終わったセットの絵。変わった行だけ書く
// サーバーを起こす回数と書きこみを数える道具：node tools/servercost.mjs（直したら前とあとをくらべる）
import { MATCH_V, tick, nextWake, draw, finalArt, answer, reveal, advance, vote, again, view } from '../../src/rules/match.js';
import { NET } from '../../src/data/net.js';
import { placeIce } from '../../src/rules/hockey.js';
import { chooseMode, swapGame, newRoom, setReady, join, drop, report, evidence, roomView, roomDeadline, roomEvent, stale, empty, midMatch, LIMIT } from './logic.js';
import { hash } from './hash.js';
import { QUOTA } from './guard.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const ERR = ['key', 'ver', 'full', 'none'];

export class Room {
  constructor(state, env) {
    this.state = state; this.env = env; this.room = null; this.rate = new WeakMap();
    this.coreAt = 0; this.pollAt = 0; this.alarmAt = undefined;   // メモリだけ（眠ると消える）：部屋の行を書いた時・次の見回り・かかっている目ざまし
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    state.blockConcurrencyWhile(async () => {
      const m = await state.storage.get(['room', 'art0', 'art1', 'gal']);
      this.room = m.get('room') || null;
      // k6で進行中の試合だけ旧形式の絵を一度読み、部屋と両席をまとめて移す。
      if (this.room?.M?.v === 3 && MATCH_V === 4) {
        const M = this.room.M;
        M.art = (await state.storage.get('art')) || [[], []];
        M.gallery = m.get('gal') || [];
        M.v = MATCH_V;
        await this.save('migrate');
        return;
      }
      if (this.room && this.room.M && this.room.M.v !== MATCH_V) this.room = null;   // きまりが変わる前の部屋は、ないものにする
      if (this.room && this.room.M) {
        const R = this.room, M = R.M;
        if (M.ice) {
          M.art = [[], []]; M.gallery = [];
          // 休眠後は接続に付けた最新の1本まで復元。別試合や得点確定前の控えは無視する。
          if (M.phase === 'hockey') for (const w of this.socks()) {
            const h = w.deserializeAttachment()?.ice;
            if (h && h.id === M.ice.id && h.seq > M.ice.seq) {
              M.ice = h; R.activeAt = Math.max(R.activeAt, ...h.last);
            }
          }
          return;
        }
        M.gallery = m.get('gal') || [];
        M.art = [0, 1].map(i => {
          const row = m.get('art' + i);
          if (!row || row.begin !== M.begin || row.round !== M.round || !M.players[i]) return [];
          R.activeAt = Math.max(R.activeAt, row.activeAt);
          Object.assign(M.players[i], { rev: row.rev, sync: row.sync });
          return row.lines;
        });
      }
    });
  }
  // what：'core'＝部屋の行だけ／0・1＝その席の絵も／'gal'＝終わったセットの絵も
  save(what = 'core') {
    const R = this.room, M = R.M, puts = { room: M ? { ...R, M: { ...M, art: null, gallery: null } } : R };
    if (M && (what === 0 || what === 1)) Object.assign(puts, this.artRow(what));
    if (M && what === 'migrate' && M.players.length === 2) Object.assign(puts, this.artRow(0), this.artRow(1));
    if (M && what === 'gal') puts.gal = M.gallery;
    this.coreAt = Date.now();
    return this.state.storage.put(puts);
  }
  artRow(i) {
    const { M, activeAt } = this.room;
    const { rev = 0, sync } = M.players[i];
    return { ['art' + i]: { round: M.round, begin: M.begin, lines: M.art[i], rev, sync, activeAt } };
  }
  // ぜんぶ消す。目ざましもいっしょに消えることがあるので、おぼえている時刻をすてる（次の arm で本物を読む）
  wipe() { this.alarmAt = undefined; return this.state.storage.deleteAll(); }
  // 見張り番（通報・ブロック）にきく。答えないときは1回だけ聞きなおして、それでもだめなら null
  // 見張り番をつないでいない所（手元のテスト）は { off: true }
  async ask(path, body) {
    const g = this.env && this.env.GUARD;
    if (!g) return { off: true };
    const once = () => g.get(g.idFromName('guard')).fetch(`https://guard${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return (await once()) || (await once());
  }
  seatOf(ws) { const a = ws.deserializeAttachment(); return a ? a.seat : -1; }
  socks(seat) { return this.state.getWebSockets().filter((w) => (seat == null ? this.seatOf(w) >= 0 : this.seatOf(w) === seat)); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch { /* もう閉じている */ } }
  cast(fn) { for (const w of this.socks()) this.send(w, fn(this.seatOf(w))); }
  castRoom() { this.cast((seat) => roomView(this.room, seat)); }
  langOf(seat) { const s = this.room.seats[seat]; return s ? s.lang : undefined; }   // 席の言語（答えの判定とヒントに使う。古い席は undefined＝日本語）
  castView(now) { const M = this.room.M; if (M) this.cast((seat) => ({ t: 's', ...view(M, seat, now, this.langOf(seat)) })); }
  castGal(k) { const M = this.room.M; this.cast(() => ({ t: 'gal', k, a: M.gallery[k] })); }
  retire(ws) { try { ws.serializeAttachment({ seat: -2 }); } catch { /* もう閉じている */ } }
  // さいごに便りが来た時（自動の返事をした ping か、入った時）
  lastSeen(ws) {
    const t = this.state.getWebSocketAutoResponseTimestamp(ws), a = ws.deserializeAttachment() || {};
    return Math.max(t ? t.getTime() : 0, a.at || 0);
  }
  seatSeen(seat) { return Math.max(0, ...this.socks(seat).map((w) => this.lastSeen(w))); }
  // 便りが来なくなった席を「切れた」にする（さいごの便りの時から数える）。つなぎは閉じる（生きていたら、つなぎ直してくる）
  silent(now) {
    const R = this.room;
    let changed = false;
    R.seats.forEach((s, seat) => {
      if (!s || !s.on) return;
      const seen = this.seatSeen(seat);
      if (now - seen <= LIMIT.silentMs) return;
      for (const w of this.socks(seat)) { this.retire(w); try { w.close(4008, 'silent'); } catch { /* もう閉じている */ } }
      drop(R, seat, now);
      if (R.M && R.M.off[seat]) R.M.off[seat] = Math.min(R.M.off[seat], seen || now);
      changed = true;
    });
    return changed;
  }
  // 目ざまし：試合の次の区切り・部屋の期限・試合中だけの見回り（便りが来ない席）・だれもいない部屋の片づけ
  // かかっている目ざましが同じか少し早いなら、かけなおさない（1回かけるごとに書きこみ1行。鳴ったときに かけなおす）
  async arm(now) {
    const R = this.room;
    let wake = nextWake(R.M, roomDeadline(R));
    if (midMatch(R)) { if (!(this.pollAt > now)) this.pollAt = now + LIMIT.pollMs; wake = Math.min(wake, this.pollAt); }
    if (empty(R)) wake = Math.min(wake, R.seen + LIMIT.idleMs + 500);
    const at = Math.max(now + 20, wake);
    if (this.alarmAt === undefined) this.alarmAt = await this.state.storage.getAlarm();
    if (this.alarmAt !== null && this.alarmAt > now && this.alarmAt <= at && at - this.alarmAt <= LIMIT.alarmSlackMs) return;
    this.alarmAt = at;
    await this.state.storage.setAlarm(at);
  }
  // 試合が進んだあと：新しく終わったセットの絵を配り、見せる形を配り、保存して、目ざましをかけなおす
  // セットが終わった・新しい試合になった（history の数が変わった）ときは作品も書く。ほかは what だけ
  async after(now, hist, what = 'core') {
    const M = this.room.M;
    if (M && M.history.length > hist) this.castGal(M.gallery.length - 1);
    this.castView(now);
    await this.save(M && M.history.length !== hist ? 'gal' : what);
    await this.arm(now);
  }

  // 時計を進める（便りを見る前と目ざましで）。便りが来ない席を切れたことにして、進んだら配って保存する
  // 「まだいる？」を消したら true（そのときは部屋の行をすぐ書く）
  active(now) {
    const R = this.room;
    R.activeAt = now;
    if (!R.warned) return false;
    R.warned = false; this.castRoom();
    return true;
  }

  // 未認証の接続も閉じる。閉じた接続の遅延イベントは再利用された部屋に渡さない。
  async expire(reason) {
    this.room.closed = true;
    this.room = null;
    for (const w of this.state.getWebSockets()) {
      this.send(w, { t: 'err', err: reason });
      this.retire(w);
      try { w.close(reason === 'idle' ? 4010 : 4011, reason); } catch { /* closed */ }
    }
    await this.wipe();
  }

  async step(now) {
    const event = roomEvent(this.room, now);
    if (event && event !== 'warn') { await this.expire(event); return; }
    if (event === 'warn') { this.room.warned = true; this.castRoom(); }

    const quiet = this.silent(now), M = this.room.M;
    if (quiet) this.castRoom();
    const hist = M ? M.history.length : 0;
    if ((M && tick(M, now, Math.random)) || quiet) await this.after(now, hist);
    else if (event) { await this.save(); await this.arm(now); }
  }

  async fetch(req) {
    const url = new URL(req.url), now = Date.now();
    if (url.pathname === '/make') {
      if (this.room && !this.room.closed && !stale(this.room, now)) return json({ err: 'taken' }, 409);
      await this.wipe();
      this.room = newRoom(url.searchParams.get('code'), now);
      await this.save();
      await this.arm(now);
      return json({ ok: true });
    }
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ err: 'upgrade' }, 426);
      const pair = new WebSocketPair();
      if (!this.room || this.room.closed) {   // 部屋がない：つないでから「ない」と伝える（遊ぶ人に「見つからなかった」と出せる）
        pair[1].accept();
        pair[1].send(JSON.stringify({ t: 'err', err: 'none' }));
        pair[1].close(4003, 'none');
        return new Response(null, { status: 101, webSocket: pair[0] });
      }
      this.state.acceptWebSocket(pair[1]);
      pair[1].serializeAttachment({ seat: -1, at: Date.now() });
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return json({ err: 'path' }, 404);
  }

  async webSocketMessage(ws, raw) {
    const R = this.room;
    if (!R || typeof raw !== 'string' || raw.length > LIMIT.msgBytes) return;
    const now = Date.now(), sec = Math.floor(now / 1000);
    const c = this.rate.get(ws) || { sec: 0, n: 0 };
    if (c.sec !== sec) { c.sec = sec; c.n = 0; }
    this.rate.set(ws, c);
    if (++c.n > LIMIT.perSec) return;   // 送りすぎはすてる
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    await this.step(now);
    if (this.room !== R) return;
    const seat = this.seatOf(ws);   // step のあとで見る（便りが来なくて切られたつなぎは -2 になっている）

    if (m.t === 'hello') {
      if (seat !== -1) return;
      // 旧版には準備ボタンがない。すでに試合中なら元の版での復帰を許す。
      if (!R.M && m.ver !== NET.ver) {
        this.send(ws, { t: 'err', err: 'ver' });
        ws.close(4001, 'ver');
        return;
      }
      // はじめて入る人：先にいる人とブロックの間がらなら入れない（「いっぱい」と同じ知らせ）
      const h = typeof m.key === 'string' ? await hash(m.key) : '';
      const other = R.seats.find((s) => s && s.h && s.h !== h);
      if (other && !R.seats.some((s) => s && s.key === m.key)) {
        const q = await this.ask('/blocked', { a: h, b: other.h });
        if (this.room !== R) return;
        // 見張り番が答えない：ブロックの間がらか確かめられないまま、2人を合わせない（「いまは部屋が使えない」と伝える・待っている人はそのまま）
        if (!q) { this.send(ws, { t: 'err', err: 'busy' }); try { ws.close(4012, 'busy'); } catch { /* もう閉じている */ } return; }
        if (q.blocked) { this.send(ws, { t: 'err', err: 'full' }); try { ws.close(4002, 'full'); } catch { /* もう閉じている */ } return; }
      }
      if (this.room !== R) return;
      const hist = R.M ? R.M.history.length : 0;
      const r = join(R, { key: m.key, ver: m.ver, h, lang: m.lang }, now, Math.random);
      if (r.err) { this.send(ws, { t: 'err', err: r.err }); try { ws.close(4000 + ERR.indexOf(r.err), r.err); } catch { /* もう閉じている */ } return; }
      for (const old of this.socks(r.seat)) { this.retire(old); try { old.close(4009, 'moved'); } catch { /* もう閉じている */ } }   // 同じ席の古いつなぎは切る
      ws.serializeAttachment({ seat: r.seat, at: now });
      this.castRoom();
      const M = R.M;
      if (M && !M.ice) {   // 入り直した人へ：いまの絵（相手のと自分の）と、終わったセットの絵
        this.send(ws, { t: 'art', r: M.round, full: M.art[1 - r.seat], mine: M.art[r.seat], rev: M.players[r.seat]?.rev || 0 });
        if (M.gallery.length) this.send(ws, { t: 'gal', g: M.gallery });
      }
      await this.after(now, hist);
      return;
    }
    if (seat < 0) return;
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }   // ふつうは自動の返事が先に答える（ここには来ない）
    if (m.t === 'here' || m.t === 'button') {
      if (m.t === 'here' && !R.warned) return;
      // 動きの時刻だけなら、すぐには書かない（メモリに持つ・LIMIT.actSaveMs に1回）。期限の目ざましは、鳴ったときに かけなおす
      if (this.active(now) || now - (this.coreAt || 0) >= LIMIT.actSaveMs) { await this.save(); await this.arm(now); }
      return;
    }
    if (m.t === 'leave') {
      const hist = R.M ? R.M.history.length : 0;
      drop(R, seat, now, true);
      this.retire(ws);
      try { ws.close(1000, 'leave'); } catch { /* もう閉じている */ }
      if (R.closed) for (const w of this.socks()) { this.send(w, { t: 'err', err: 'none' }); this.retire(w); try { w.close(4003, 'none'); } catch { /* もう閉じている */ } }
      this.castRoom();
      await this.after(now, hist);
      return;
    }
    if (m.t === 'mode') {
      if (chooseMode(R, seat, m)) {
        this.active(now); this.castRoom(); await this.save(); await this.arm(now);
      }
      return;
    }
    if (m.t === 'swap') {
      if (swapGame(R, seat, m.lobby)) {
        this.active(now);
        if (!R.M) {
          await this.state.storage.delete(['art0', 'art1', 'gal', 'art']);
          this.castRoom();
        }
        await this.after(now, 0);
      }
      return;
    }
    if (m.t === 'ready') {
      if (setReady(R, seat, m.ok, m.lobby, now, Math.random)) {
        this.active(now);
        this.castRoom();
        await this.after(now, 0);
      }
      return;
    }
    const M = R.M;
    if (!M) return;
    if (m.t === 'report') {   // 通報：相手の絵だけを見張り番に残し、2人をブロックにして、試合を終える。通報した人はここで部屋を出る
      const me = R.seats[seat], peer = R.seats[1 - seat];
      if (!me || !peer || me.told) { this.send(ws, { t: 'reported', ok: true }); return; }
      // 見張り番の返事を待つ間に 同じ通報が重なっても、1回だけ（メモリの印。返事は はじめの1通が出す）
      const telling = this.telling || (this.telling = new Set());
      if (telling.has(seat)) return;
      telling.add(seat);
      const art = evidence(M, 1 - seat, QUOTA.artBytes);
      const q = await this.ask('/report', { code: R.code, by: me.h, who: peer.h, round: M.round, art });
      telling.delete(seat);
      if (this.room !== R) return;
      const hist0 = M.history.length;
      report(R, seat, Date.now());
      // ok＝ブロックできた（見張り番が答えた）。できなくても、通報した人は部屋を出られる（ゲームは別の字を出す）
      this.send(ws, { t: 'reported', ok: !!(q && q.ok), saved: !!(q && q.saved) });
      this.retire(ws);
      try { ws.close(1000, 'report'); } catch { /* もう閉じている */ }
      this.castRoom();
      await this.after(Date.now(), hist0);
      return;
    }
    // step が先に得点を判定。goal は時計を進める合図だけで、得点側を受け取らない。
    if (M.ice && m.t !== 'again') {
      if (m.t === 'stroke' && placeIce(M, seat, m, now)) {
        const warned = this.active(now);
        // 毎フレームの配信・線ごとの部屋保存を避ける。得点・退出・復帰は従来の保存経路。
        ws.serializeAttachment({ seat, at: now, ice: M.ice });
        // 両席へ同じ線と採用時刻だけ送る。WebSocket上の順序は両者で共通。
        const rawLine = JSON.stringify({ t: 'bar', i: seat, now, line: m.line });
        for (const w of this.socks()) {
          try { w.send(rawLine); } catch { /* 切断時は復帰の全体同期に任せる */ }
        }
        if (warned) { await this.save(); await this.arm(now); }
      }
      return;
    }
    // g＝部屋の中の試合の番号：「もう一度」の前の試合の便り（セットと絵の版が同じ数にもどる）を受けとらない。古い版の端末は g を送らない
    if (m.g !== undefined && m.g !== (M.g || 1)) return;
    const hist = M.history.length;
    let changed = false, what = 'core';
    if (m.t === 'draw' && m.r === M.round) {
      const patch = m.base === undefined ? null : m;
      const d = draw(M, seat, m.lines, now, patch);
      if (d) {
        what = seat;
        for (const w of this.socks(1 - seat)) this.send(w, { t: 'art', r: M.round, keep: d.keep, add: d.add, tail: d.tail });
        if (d.first) changed = true;
        else if (this.active(now)) await this.save(seat);
        else await this.state.storage.put(this.artRow(seat));
      } else if (patch && M.phase === 'play') {
        this.send(ws, { t: 'artRetry', r: M.round, rev: M.players[seat].rev || 0 });
      }
    } else if (m.t === 'fin') {
      if (finalArt(M, seat, m.r, m.lines, now)) { this.active(now); this.castGal(M.gallery.length - 1); await this.save('gal'); }
    } else if (m.t === 'ans' && m.r === M.round) {
      if (answer(M, seat, m.x, now, this.langOf(seat))) changed = true;
    } else if (m.t === 'reveal') {
      if (reveal(M, seat, m.r, m.ok, now)) changed = true;
    } else if (m.t === 'next') {
      if (advance(M, seat, m.r, m.ok, now, Math.random)) changed = true;
    } else if (m.t === 'vote' && m.r === M.round) {
      if (typeof m.star === 'boolean' && vote(M, seat, m.star)) changed = true;
    } else if (m.t === 'again') {
      const g = again(M, seat, now, Math.random);
      if (g) changed = true;
      if (g === 'start') R.from = now;   // 新しい試合：1試合の上限を数えなおす
    }
    if (changed) this.active(now);
    // 前の絵はセット番号・開始時刻が違うので復帰時に読まない
    if (changed) await this.after(now, hist, what);
  }

  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code, 'bye'); } catch { /* もう閉じている */ } await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    const seat = this.seatOf(ws), R = this.room;
    if (!R || seat < 0) return;
    this.retire(ws);
    if (this.socks(seat).some((w) => w !== ws && w.readyState === 1)) return;   // 新しいつなぎがもうある
    const now = Date.now();
    await this.step(now);
    if (this.room !== R) return;
    const hist = R.M ? R.M.history.length : 0;
    drop(R, seat, now);
    this.castRoom();
    await this.after(now, hist);
  }

  async alarm() {
    const R = this.room, now = Date.now();
    this.alarmAt = null; this.pollAt = 0;   // 鳴った目ざましは もうない。見回りは、ここから数えなおす
    if (!R) return;
    if (this.socks().length === 0 && stale(R, now)) { this.room = null; await this.wipe(); return; }
    await this.step(now);
    if (this.room !== R) return;
    await this.arm(now);
  }
}
