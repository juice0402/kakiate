#!/usr/bin/env node
// サーバーの使用を数える：にせの時計・にせの保存・にせのつなぎで、部屋（server/src/room.js）をそのまま動かす
// 使い方:  node tools/servercost.mjs
// 出力:    場面ごとに1行。リクエスト＝つなぐ＋便り÷20＋目ざまし（Cloudflare の数え方）・書きこみ＝保存の行＋目ざましをかける回数
//          （料金表：リクエストは月100万まで込み・書きこみは月5,000万行まで込み。前とあとのくらべ用）
// しくみ:  10秒なにも起きなければ部屋はメモリから消える（本物と同じ）→ 作りなおして保存から読む。ping は自動の返事なので部屋を起こさない
import assert from 'node:assert/strict';
import { simulateIce, ICE } from '../src/rules/hockey.js';
import { artSender } from '../src/rules/art-sync.js';
import { Room } from '../server/src/room.js';
import { NET } from '../src/data/net.js';
import { answerText } from '../src/rules/answer.js';

let T = 1_800_000_000_000;
Date.now = () => T;
globalThis.WebSocketRequestResponsePair = class { constructor(a, b) { this.a = a; this.b = b; } };

function world() {
  const n = { bar: 0, stroke: 0, events: 0, up: 0, down: 0, bytes: 0, req: 0, msgs: 0, alarms: 0, rows: 0, put: {}, setAlarm: 0, evict: 0 };
  const store = new Map(), socks = [];
  let alarmAt = null, last = T, room = null;
  const state = {
    storage: {
      get: async (keys) => typeof keys === 'string' ? structuredClone(store.get(keys)) : new Map(keys.filter((k) => store.has(k)).map((k) => [k, structuredClone(store.get(k))])),
      put: async (o) => { for (const [k, v] of Object.entries(o)) { n.bytes += Buffer.byteLength(JSON.stringify(v)); store.set(k, structuredClone(v)); n.rows++; n.put[k] = (n.put[k] || 0) + 1; } },
      deleteAll: async () => { store.clear(); alarmAt = null; },
      setAlarm: async (t) => { alarmAt = t; n.rows++; n.setAlarm++; },
      getAlarm: async () => alarmAt,
      deleteAlarm: async () => { alarmAt = null; },
    },
    setWebSocketAutoResponse() {},
    getWebSocketAutoResponseTimestamp: (ws) => (ws.pingAt ? new Date(ws.pingAt) : null),
    acceptWebSocket(ws) { socks.push(ws); },
    getWebSockets: () => socks.filter((w) => w.readyState === 1),
    blockConcurrencyWhile(fn) { this.loaded = fn(); },
  };
  // 起こす：10秒なにもなければ、メモリの部屋は消えている
  const wake = async () => {
    if (!room || T - last >= 10000) { if (room) n.evict++; room = new Room(state, {}); await state.loaded; }
    last = T;
    return room;
  };
  const sock = () => ({ readyState: 1, att: null, pingAt: 0, mute: false, s: null, room: null, art: null, err: null, closeCode: 0,
    send(raw) { const m = JSON.parse(raw); if (m.t === 'bar') { n.bar += Buffer.byteLength(raw); n.events++; } if (m.t === 'art' || m.t === 'gal') n.down += Buffer.byteLength(raw); if (m.t === 's') this.s = m; else if (m.t === 'room') this.room = m; else if (m.t === 'art') this.art = m; else if (m.t === 'err') this.err = m.err; },
    close(code) { this.readyState = 3; this.closeCode = code; },
    serializeAttachment(a) { this.att = structuredClone(a); }, deserializeAttachment() { return this.att; } });
  const w = {
    n, store, state,
    alarmAt: () => alarmAt,
    async make(code) { n.req++; const r = await (await wake()).fetch(new Request(`https://room/make?code=${code}`)); assert.equal(r.status, 200); },
    async join(key) {   // つなぐ（/ws と同じ下ごしらえ）→ hello
      const ws = sock(); n.req++;
      await wake(); state.acceptWebSocket(ws); ws.serializeAttachment({ seat: -1, at: T });
      await w.tx(ws, { t: 'hello', key, ver: NET.ver });
      return ws;
    },
    async tx(ws, o) { if (ws.readyState !== 1) return; n.msgs++; if (o.t === 'stroke') n.stroke += Buffer.byteLength(JSON.stringify(o)); if (o.t === 'draw' || o.t === 'fin') n.up += Buffer.byteLength(JSON.stringify(o)); await (await wake()).webSocketMessage(ws, JSON.stringify(o)); },
    // 時計を進める（1秒きざみ）。ping は5秒ごと（部屋を起こさない）・目ざましが来たら起こす
    async run(ms) {
      for (const end = T + ms; T < end;) {
        T += 1000;
        if (T % 5000 === 0) for (const ws of socks) if (ws.readyState === 1 && !ws.mute) ws.pingAt = T;
        if (alarmAt !== null && T >= alarmAt) { alarmAt = null; n.alarms++; n.req++; await (await wake()).alarm(); }
      }
    },
    open: () => socks.filter((x) => x.readyState === 1).length,
  };
  return w;
}

const KEY = (c) => c.repeat(24);
const report = (name, n, note = '') => {
  const req = n.req + n.msgs / 20, put = Object.entries(n.put).map(([k, v]) => `${k} ${v}`).join('・');
  console.log(`${name}：リクエスト ${req.toFixed(0)}（目ざまし ${n.alarms}・便り ${n.msgs}）・書きこみ ${n.rows}行（${put}・目ざましをかける ${n.setAlarm}）${note}`);
  return { req, rows: n.rows };
};

// 2人が入って、準備OKで試合が始まるまで
async function pair(w, shareSec = 20, mode = 'play') {
  await w.make('ABCDE');
  const a = await w.join(KEY('a'));
  await w.run(shareSec * 1000);   // コードを送っている間
  const b = await w.join(KEY('b'));
  await w.run(3000);
  if (mode === 'hockey') await w.tx(a, { t: 'mode', mode, lobby: a.room.lobby });
  await w.tx(a, { t: 'ready', ok: true, lobby: a.room.lobby });
  await w.tx(b, { t: 'ready', ok: true, lobby: b.room.lobby });
  assert.equal(a.s && a.s.phase, mode, '試合が始まらない');
  return [a, b];
}

// ふつうの1試合：5セット・1セット 描く60秒（2秒ごとに絵・ペンを3回かえる・まちがい1回）→ 当てる → 途中結果8秒
async function match() {
  const w = world(), [a, b] = await pair(w);
  for (let r = 1; r <= 5; r++) {
    if (r === 1) await w.run(4000);   // よーい
    const art = [[], []], senders = [artSender(), artSender()];
    for (let sec = 0; sec < 60; sec += 2) {
      for (const [i, ws] of [[0, a], [1, b]]) {
        const l = [i]; for (let k = 0; k < 12; k++) l.push((sec * 7 + k * 9 + i * 40) % 480, (sec * 5 + k * 13) % 300);
        art[i].push(l);
        let msg; senders[i].draw(r, art[i], o => { msg = o; return true; });
        await w.tx(ws, msg);
        if (sec % 20 === 10) await w.tx(ws, { t: 'button' });
      }
      if (sec === 30) { await w.tx(a, { t: 'ans', r, x: 'ばいおりん' }); await w.tx(b, { t: 'ans', r, x: 'ばいおりん' }); }
      await w.run(2000);
    }
    await w.tx(a, { t: 'ans', r, x: answerText(b.s.word) });
    await w.run(3000);
    await w.tx(b, { t: 'ans', r, x: answerText(a.s.word) });
    assert.notEqual(a.s.phase, 'play', `セット${r}が終わらない`);
    for (const [i, ws] of [[0, a], [1, b]]) {
      let msg; senders[i].final(r, art[i], ws.s.artRev, o => { msg = o; return true; });
      if (msg) await w.tx(ws, msg);
    }
    assert.deepEqual(w.store.get('gal')[r - 1], art);
    await w.run(8000);
    if (r < 5) { await w.tx(a, { t: 'next', r, ok: true }); await w.tx(b, { t: 'next', r, ok: true }); assert.equal(a.s.round, r + 1, '次のセットへ進まない'); }
  }
  await w.tx(a, { t: 'vote', r: 5, star: true }); await w.tx(b, { t: 'vote', r: 5, star: false });
  assert.equal(a.s.phase, 'done', '試合が終わらない');
  await w.run(10000);
  await w.tx(a, { t: 'leave' }); await w.tx(b, { t: 'leave' });
  console.log(`絵の上り ${w.n.up} B・絵と作品の下り ${w.n.down} B・保存JSON換算 ${w.n.bytes} B（課金量とは異なる）`);
  return report('ふつうの1試合（約7分）', w.n);
}

// 放置：閉じられるまでの使用と、閉じるまでの秒
async function idle(name, start) {
  const w = world(); await start(w);
  const t0 = T, n0 = { ...w.n, put: { ...w.n.put } };
  let sec = 0;
  while (w.open() && sec < 4000) { await w.run(10000); sec += 10; }
  const d = { ...w.n, put: {} };
  for (const k of ['req', 'msgs', 'alarms', 'rows', 'setAlarm']) d[k] = w.n[k] - n0[k];
  for (const k of Object.keys(w.n.put)) d.put[k] = w.n.put[k] - (n0.put[k] || 0);
  return report(name, d, `・${w.open() ? '閉じない！' : `${Math.round((T - t0) / 1000)}秒で閉じた`}`);
}

// 電波が切れたふり：ping が止まってから「切れた」になるまで
async function cut() {
  const w = world(), [a, b] = await pair(w);
  await w.run(9000);
  const t0 = T; b.mute = true;
  let seen = 0, lost = 0;
  for (let i = 0; i < 90 && !lost; i++) { await w.run(1000); if (!seen && a.room.on[1] === false) seen = T - t0; if (a.s.phase === 'done') lost = T - t0; }
  console.log(`電波が切れたふり：${seen / 1000}秒で「切れた」・${lost / 1000}秒で終了`);
  return { seen, lost };
}

// 眠ったあとに入り直す：部屋はメモリから消えている → 保存から読んだ絵・セット・動きの時刻が正しいか
async function sleepy() {
  const w = world(), [a, b] = await pair(w);
  await w.run(4000);
  const L1 = [[0, 10, 10, 200, 200]], L2 = [...L1, [1, 30, 30, 60, 90]];
  await w.tx(a, { t: 'draw', r: 1, lines: L1 }); await w.tx(b, { t: 'draw', r: 1, lines: L1 });
  await w.run(2000);
  await w.tx(a, { t: 'draw', r: 1, lines: L2 });   // 絵の行だけ書く回
  await w.run(25000);                              // 眠る（10秒こえ）
  let a2 = await w.join(KEY('a'));
  assert.deepEqual(a2.art.mine, L2, '眠ったあと、自分の絵が さいごの形でもどらない');
  assert.equal(a2.art.rev, 2);
  await w.tx(a2, { t: 'draw', r: 1, base: 2, keep: 2, tail: [90, 110], add: [] });
  assert.deepEqual(b.art.tail, [90, 110]);
  assert.deepEqual(w.store.get('art0').lines[1], [...L2[1], 90, 110]);
  assert.equal(w.store.get('art0').activeAt, T);
  await w.tx(a2, { t: 'ans', r: 1, x: answerText(b.s.word) }); await w.tx(b, { t: 'ans', r: 1, x: answerText(a2.s.word) });
  await w.tx(a2, { t: 'next', r: 1, ok: true }); await w.tx(b, { t: 'next', r: 1, ok: true });
  assert.equal(b.s.round, 2);
  await w.run(25000);                              // 次のセットに進んですぐ眠る
  a2 = await w.join(KEY('a'));
  assert.equal(a2.s.round, 2); assert.deepEqual(a2.art.mine, [], '次のセットに、前のセットの絵が出てくる'); assert.deepEqual(a2.art.full, []);
  // ボタンだけの動き（すぐには書かない）のあとに眠っても、「まだいる？」が早く出すぎない（ずれは LIMIT.actSaveMs まで）
  const t0 = T; let warnAt = 0;
  for (let i = 0; i < 12; i++) { await w.tx(b, { t: 'button' }); await w.run(5000); }   // 60秒、5秒ごとに押す
  const lastAct = T - 5000;
  for (let i = 0; i < 400 && !warnAt; i++) { await w.run(1000); if (b.room.warned) warnAt = T; }
  const early = lastAct + 180000 - warnAt;
  assert.ok(warnAt && early <= 31000 && early >= -1000, `「まだいる？」の時刻がずれすぎ（${early}ms 早い）`);
  console.log(`眠ったあとの入り直し：OK（絵・セットは保存どおり・「まだいる？」は ${Math.round(early / 1000)}秒 早いだけ）`);
}

// 更新直前の旧形式の試合を再開し、次の休眠でも新しい絵が残ること。
async function upgrade() {
  const w = world(), [a] = await pair(w);
  await w.run(4000);
  const line = [[1, 20, 20, 80, 80]];
  await w.tx(a, { t: 'draw', r: 1, lines: line });
  const M = w.store.get('room').M;
  M.v = 3; delete M.players[0].rev;
  w.store.delete('art0'); w.store.set('art', [line, []]);
  await w.run(15000);
  const back = await w.join(KEY('a'));
  assert.deepEqual(back.art.mine, line);
  await w.tx(back, { t: 'draw', r: 1, lines: [] });
  await w.run(15000);
  assert.deepEqual((await w.join(KEY('a'))).art.mine, []);
}

// 毎サーブ5本（各席2本＋返す1本）。線の受信で部屋を保存せず、得点時にだけ書く。
async function hockey() {
  const w = world(), seats = await pair(w, 20, 'hockey');
  const before = w.n.put.room;
  for (let turn = 0; turn < 5; turn++) {
    const h = structuredClone(seats[0].s.ice);
    assert.equal(h.turn, turn);
    const send = (i, line) => w.tx(seats[i], { t: 'stroke', id: h.id, turn, line });
    for (let k = 0; k < 2; k++) {
      for (const i of [0, 1]) await send(i, [0, 550, 15+k, 550]);
      await w.run(1000);
    }
    const i = h.vy > 0 ? 0 : 1;
    simulateIce(h, h.start + 760);
    const x = Math.round(i ? 360 - h.x : h.x), y = Math.round(i ? 560 - h.y : h.y);
    await send(i, [x - 36, y, x + 36, y]);
    assert.equal(w.n.put.room, before + turn);
    await w.run(3000 + (turn ? 0 : ICE.first - ICE.lead));   // 最初の1球だけ、はじまるまでが長い
    await w.tx(seats[i], { t: 'goal' });
    assert.equal(seats[i].s.ice.score[i], Math.floor(turn/2)+1);
  }
  assert.equal(seats[0].s.phase, 'done');
  assert.equal(w.n.events, 50);
  assert.equal(w.n.put.room - before, 5);
  console.log(`ホッケー5点分：線25本の上り ${w.n.stroke} B・2人への線の下り合計 ${w.n.bar} B・開始後の部屋保存5回（得点時）`);
  report('ホッケー（入室・準備を含む）', w.n);

  // 残ったソケットから最後の線を復元。保存した部屋にはまだ線がない。
  const z = world(), [a, b] = await pair(z, 20, 'hockey');
  await z.tx(a, { t: 'stroke', id: a.s.ice.id, turn: 0, line: [10, 400, 110, 400] });
  const restored = new Room(z.state, {});
  await z.state.loaded;
  assert.equal(restored.room.M.ice.seq, 1);
  assert.deepEqual(restored.room.M.ice.lines[0].slice(0,4), [10,400,110,400]);
  assert.equal(b.s.ice.seq, 0);
}

await hockey();
await upgrade();
await match();
await idle('待合に1人で放置', async (w) => { await w.make('ABCDE'); await w.join(KEY('a')); });
await idle('対戦中に2人とも放置', async (w) => { await pair(w); });
await cut();
await sleepy();
