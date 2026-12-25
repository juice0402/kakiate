// 部屋のきまり（server/src/logic.js）と招待コード（src/rules/code.js）
import test from 'node:test';
import assert from 'node:assert/strict';
import { setReady, newRoom, join, drop, report, roomView, stale, LIMIT } from '../server/src/logic.js';
import { CODE_LEN, CODE_CHARS, makeCode, cleanCode, validCode } from '../src/rules/code.js';
import { RULE, tick } from '../src/rules/match.js';

const KA = 'a'.repeat(32), KB = 'b'.repeat(32), KC = 'c'.repeat(32), V = 'k1';
const seq = (s = 1) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; };

test('招待コード：5字・まぎらわしい字なし・打ちまちがいを寄せる', () => {
  const rand = seq(3);
  for (let i = 0; i < 200; i++) { const c = makeCode(rand); assert.equal(c.length, CODE_LEN); assert.ok(validCode(c)); }
  for (const ch of '01OIL') assert.ok(!CODE_CHARS.includes(ch));
  assert.equal(cleanCode(' ab-c2 3xyz'), 'ABC23');
  assert.equal(validCode('ABCD'), false); assert.equal(validCode('ABCD0'), false); assert.equal(validCode(null), false);
  assert.equal(makeCode(() => 0.999999999).length, CODE_LEN);
});

function both(R, rand) {
  assert.ok(setReady(R, 0, true, R.lobby, 21, rand));
  assert.ok(setReady(R, 1, true, R.lobby, 22, rand));
}

test('2人の準備OKで初めて試合が始まる・3人目は入れない・合鍵は外に出ない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  assert.deepEqual(join(R, { key: KA, ver: V }, 10, rand), { seat: 0, started: false });
  assert.equal(R.M, null);
  assert.deepEqual(join(R, { key: KB, ver: V }, 20, rand), { seat: 1, started: false });
  assert.equal(R.M, null);
  both(R, rand);
  assert.equal(R.M.phase, 'play'); assert.equal(R.M.round, 1);
  assert.deepEqual(join(R, { key: KC, ver: V }, 30, rand), { err: 'full' });
  assert.deepEqual(roomView(R, 1), { lobby: 2, ready: [true, true], t: 'room', code: 'ABCDE', you: 1, n: 2, on: [true, true] });
  assert.ok(!JSON.stringify(roomView(R, 0)).includes(KA));
});

test('形のちがう合鍵・版のちがう人は入れない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  for (const key of [null, 'short', 'x'.repeat(65), 'has space'.repeat(3)]) assert.deepEqual(join(R, { key, ver: V }, 1, rand), { err: 'key' });
  join(R, { key: KA, ver: V }, 10, rand);
  assert.deepEqual(join(R, { key: KB, ver: 'k2' }, 20, rand), { err: 'ver' });
  assert.deepEqual(join(R, { key: KA, ver: 'k2' }, 20, rand), { err: 'ver' });
});

test('待っている間に作った人が切れていたら、もどるまで始めない', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  drop(R, 0, 20);   // コードを送りに別のアプリへ
  assert.deepEqual(join(R, { key: KB, ver: V }, 30, rand), { seat: 1, started: false });
  assert.deepEqual(roomView(R, 1).on, [false, true]);
  assert.deepEqual(join(R, { key: KA, ver: V }, 40, rand), { seat: 0, started: false });
  assert.equal(R.M, null);
  const id = R.lobby;
  assert.ok(setReady(R, 1, true, id, 41, rand));
  assert.equal(setReady(R, 1, true, id, 42, rand), false);
  assert.ok(setReady(R, 1, false, id, 43, rand));
  assert.ok(setReady(R, 0, true, id, 44, rand));
  assert.equal(R.M, null);
  drop(R, 1, 45);
  assert.equal(setReady(R, 1, true, R.lobby, 46, rand), false);
  join(R, { key: KB, ver: V }, 47, rand);
  assert.deepEqual(roomView(R, 0).ready, [false, false]);
  assert.equal(setReady(R, 1, true, id, 48, rand), false);
  assert.ok(setReady(R, 1, true, R.lobby, 49, rand));
  assert.equal(R.M, null);
  assert.ok(setReady(R, 0, true, R.lobby, 50, rand));
  assert.equal(R.M.begin, 50 + RULE.leadMs);
  assert.equal(setReady(R, 0, false, R.lobby, 51, rand), false);
});

test('待っている間に作った人が出たら部屋は閉じる・ゲストが出たら席があく', () => {
  const rand = seq(5);
  let R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  drop(R, 0, 20, true);
  assert.equal(R.closed, true);
  assert.deepEqual(join(R, { key: KB, ver: V }, 30, rand), { err: 'none' });
  R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); drop(R, 0, 15);
  join(R, { key: KB, ver: V }, 20, rand);
  drop(R, 1, 30, true);
  assert.equal(R.closed, false); assert.equal(R.seats[1], null);
  assert.deepEqual(join(R, { key: KC, ver: V }, 40, rand), { seat: 1, started: false });
});

test('試合中に切れてもどる：同じ席・20秒をこえると負け', () => {
  const rand = seq(5);
  let R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); join(R, { key: KB, ver: V }, 20, rand);
  both(R, rand);
  drop(R, 1, 5000);
  assert.equal(R.M.off[1], 5000);
  assert.deepEqual(join(R, { key: KB, ver: V }, 9000, rand), { seat: 1, started: false });
  assert.equal(R.M.off[1], 0);
  drop(R, 1, 10000);
  assert.equal(tick(R.M, 10000 + RULE.offMs, rand), true);
  assert.equal(R.M.loser, 1);
});

test('試合中に自分で出ると負け・その席にはもどれない・2人とも出たら閉じる', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand); join(R, { key: KB, ver: V }, 20, rand);
  both(R, rand);
  drop(R, 0, 8000, true);
  assert.equal(R.M.phase, 'done'); assert.equal(R.M.loser, 0);
  assert.deepEqual(join(R, { key: KA, ver: V }, 9000, rand), { err: 'none' });
  assert.equal(R.closed, false);
  drop(R, 1, 9500, true);
  assert.equal(R.closed, true);
});

test('だれもいないまま15分で片づける', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V }, 10, rand);
  assert.equal(stale(R, 10 + LIMIT.idleMs + 1), false);   // つながっている間は消さない
  drop(R, 0, 1000);
  assert.equal(stale(R, 1000 + LIMIT.idleMs), false);
  assert.equal(stale(R, 1000 + LIMIT.idleMs + 1), true);
});

test('通報：試合が終わる・通報した席にはもどれない・1つの席から1回・合鍵のハッシュを席に持つ', () => {
  const rand = seq(5), R = newRoom('ABCDE', 0);
  join(R, { key: KA, ver: V, h: 'ha' }, 10, rand);
  assert.equal(report(R, 0, 15), false);   // 試合の前は通報できない
  join(R, { key: KB, ver: V, h: 'hb' }, 20, rand);
  both(R, rand);
  assert.deepEqual(R.seats.map((s) => s.h), ['ha', 'hb']);
  assert.equal(report(R, 1, 5000), true);
  assert.equal(R.M.phase, 'done'); assert.equal(R.M.loser, null); assert.deepEqual(R.M.gone, [false, true]);
  assert.equal(report(R, 1, 5100), false);
  assert.deepEqual(join(R, { key: KB, ver: V, h: 'hb' }, 6000, rand), { err: 'none' });
  assert.equal(R.closed, false);
  assert.ok(!JSON.stringify(roomView(R, 0)).includes('hb'));
  drop(R, 0, 7000, true);
  assert.equal(R.closed, true);
});

import { roomDeadline, roomEvent } from '../server/src/logic.js';
import { Room } from '../server/src/room.js';

test('無操作3分・猶予30秒の境界。待合の入り直しで延ばさない', () => {
  const r = newRoom('ABCDE', 1);
  join(r, { key: KA, ver: V }, 2, seq());
  drop(r, 0, 10000);
  join(r, { key: KA, ver: V }, 179999, seq());
  assert.equal(roomDeadline(r), 180001);
  assert.equal(roomEvent(r,180000), null);
  assert.equal(roomEvent(r,180001), 'warn');
  r.warned = true;
  const restored = JSON.parse(JSON.stringify(r));
  assert.equal(roomDeadline(restored),210001);
  assert.equal(roomEvent(restored,210000), null);
  assert.equal(roomEvent(restored,210001), 'idle');
});

// 本物のRoomの受信・目ざまし・保存・終了を、時刻と接続だけ差し替えて検証。
function fakeRoom(phase, count=2) {
  const room = Object.create(Room.prototype);
  const R = room.room = newRoom('ABCDE', 0);
  const clients = [KA,KB].slice(0,count).map((key, seat) => {
    join(R,{key,ver:V},1,seq());
    return { a:{seat}, msgs:[], serializeAttachment(a){ this.a=a; }, deserializeAttachment(){return this.a;},
      send(raw){this.msgs.push(JSON.parse(raw));}, close(code){this.code=code;} };
  });
  if (phase !== 'wait') { both(R,seq()); R.M.phase = phase; }
  room.rate = new WeakMap();
  room.state = { getWebSockets:()=>clients, getWebSocketAutoResponseTimestamp:()=>new Date(Date.now()),
    storage:{ rows:0, put(p){this.rows+=Object.keys(p).length; if(p.art0)this.art0=structuredClone(p.art0); if(p.room)this.saved=structuredClone(p.room);}, setAlarm(t){this.at=t; this.rows++;}, getAlarm(){return this.at ?? null;}, deleteAll(){this.deleted=true;} } };
  return {room,R,clients};
}

for (const phase of ['wait','play','result','judge','done']) {
  test(phase+'：pingだけなら双方に確認し、期限ちょうどの操作は受けず部屋を消す', async t => {
    const {room,clients} = fakeRoom(phase, phase === 'wait' ? 1 : 2);
    let now = RULE.idleAskMs;
    t.mock.method(Date,'now',()=>now);
    await room.alarm();
    for (const ws of clients) assert.ok(ws.msgs.some(m=>m.t==='room' && m.warned));
    now += RULE.idleGraceMs-1;
    await room.webSocketMessage(clients[0], '{"t":"ping"}');
    assert.ok(room.room.warned);
    now++;
    await room.webSocketMessage(clients[0], '{"t":"here"}');
    assert.equal(room.room,null); assert.ok(room.state.storage.deleted);
    for (const ws of clients) { assert.equal(ws.code,4010); assert.equal(ws.msgs.at(-1).err,'idle'); }
  });
}

test('片方の描画・いるよで双方の警告解除。無効な通信は更新しない', async t => {
  const {room,R,clients} = fakeRoom('play');
  let now = RULE.idleAskMs;
  t.mock.method(Date,'now',()=>now);
  await room.alarm();
  await room.webSocketMessage(clients[0], '{"t":"draw","r":9,"lines":[]}');
  assert.ok(R.warned);
  for (const [i,msg] of [[1,{t:'draw',r:1,lines:[[0,0,0,100,100]]}],[0,{t:'here'}],[1,{t:'button'}]]) {
    await room.webSocketMessage(clients[i],JSON.stringify(msg));
    assert.equal(R.warned,false);
    assert.equal(room.state.storage.saved.activeAt,now);
    for (const ws of clients) assert.ok(!ws.msgs.filter(m=>m.t==='room').at(-1).warned);
    now += RULE.idleAskMs;
    await room.alarm(); assert.ok(R.warned);
  }
});

test('1試合の上限は試合の始まりから60分。もう一度で数えなおし、直前の操作では変わらない', async t => {
  const {room,R,clients} = fakeRoom('done');
  assert.equal(LIMIT.lifetimeMs,3600000);
  const began = R.from;
  let now = began+LIMIT.lifetimeMs-2;
  t.mock.method(Date,'now',()=>now);
  R.activeAt = now-1;
  for (const ws of clients) await room.webSocketMessage(ws, '{"t":"again"}');
  assert.equal(R.M.phase,'play');
  assert.equal(R.from,now);   // 新しい試合：ここから60分
  now += 10;
  await room.webSocketMessage(clients[0], '{"t":"button"}');
  await room.alarm();
  assert.ok(!room.state.storage.deleted);
  // 直前に操作していても、試合の始まりから60分で閉じる
  now = R.from+LIMIT.lifetimeMs-1; R.activeAt = now-1;
  await room.webSocketMessage(clients[0], '{"t":"button"}');
  assert.equal(roomDeadline(R),R.from+LIMIT.lifetimeMs);
  now++;
  await room.alarm();
  assert.ok(room.state.storage.deleted);
  for (const ws of clients) assert.equal(ws.msgs.at(-1).err,'lifetime');
});

test('サーバーの使用：動きの時刻だけなら30秒に1回だけ書き、同じ目ざましは かけなおさない。絵は絵の行だけ', async t => {
  const {room,R,clients} = fakeRoom('play');
  const st = room.state.storage;
  let now = 100000;
  t.mock.method(Date,'now',()=>now);
  await room.webSocketMessage(clients[0], '{"t":"button"}');   // はじめの1回は書く
  const at = st.at, rows = st.rows;
  assert.ok(at <= now+LIMIT.pollMs);   // 試合中は見回りの目ざまし
  for (let i = 0; i < 5; i++) { now += 1000; await room.webSocketMessage(clients[i%2], '{"t":"button"}'); }
  assert.equal(st.rows,rows); assert.equal(st.at,at);
  assert.equal(R.activeAt,now);   // メモリでは進んでいる
  now += 2000;
  await room.webSocketMessage(clients[0], JSON.stringify({t:'draw',r:1,lines:[[0,0,0,100,100]]}));   // はじめの絵：試合が進むので部屋の行も書く
  const rows2 = st.rows;
  now += 2000;
  await room.webSocketMessage(clients[0], JSON.stringify({t:'draw',r:1,lines:[[0,0,0,100,100],[1,5,5,9,9]]}));
  assert.equal(st.rows,rows2+1);   // 絵の行だけ
  now += LIMIT.actSaveMs;
  await room.webSocketMessage(clients[0], JSON.stringify({t:'draw',r:1,lines:[[0,0,0,100,100],[1,5,5,9,9],[2,1,1,2,2]]}));
  assert.equal(st.art0.activeAt,now);   // 動きの時刻は絵と一緒に保存
  assert.equal(st.rows,rows2+2);
});

test('待合は見回りの目ざましをかけない（期限だけ）。次のセットでは空の絵を書かない', async t => {
  const w = fakeRoom('wait',1);
  let now = 5000;
  t.mock.method(Date,'now',()=>now);
  await w.room.arm(now);
  assert.equal(w.room.state.storage.at,roomDeadline(w.R));
  const {room,R,clients} = fakeRoom('play');
  const puts = []; const put = room.state.storage.put; room.state.storage.put = function(p){ puts.push(Object.keys(p)); return put.call(this,p); };
  R.M.phase = 'result'; R.M.history.push({words:[0,1],miss:[0,0]}); R.M.gallery.push([[],[]]);
  for (const ws of clients) await room.webSocketMessage(ws, JSON.stringify({t:'next',r:R.M.round,ok:true}));
  assert.equal(R.M.phase,'play'); assert.equal(R.M.round,2);
  assert.deepEqual(puts.at(-1), ['room']);
});

// ---- 総点検（codex-irai #46）の直し ----
import { NET } from '../src/data/net.js';
// 見張り番のにせ物：reply(path, body) の返事を返す（null＝答えない）。呼ばれた回数を数える
function fakeGuard(room, reply) {
  const calls = [];
  room.env = { GUARD: { idFromName: () => 'guard', get: () => ({ fetch: async (url, init) => {
    const path = new URL(url).pathname, body = JSON.parse(init.body);
    calls.push({ path, body });
    const r = await reply(path, body);
    if (r === null) throw new Error('down');
    return { ok: true, json: async () => r };
  } }) } };
  return calls;
}
const last = (ws, t) => ws.msgs.filter((m) => m.t === t).at(-1);

test('通報：見張り番が答えなくても通報した人は部屋を出る。ブロックが入ったかどうかを返事に書く（1回だけ聞きなおす）', async t => {
  t.mock.method(Date, 'now', () => 5000);
  for (const [reply, ok, asks] of [[() => null, false, 2], [() => ({ ok: true, saved: false }), true, 1]]) {
    const { room, R, clients } = fakeRoom('play');
    const calls = fakeGuard(room, reply);
    await room.webSocketMessage(clients[0], '{"t":"report"}');
    assert.equal(calls.length, asks);
    assert.equal(last(clients[0], 'reported').ok, ok);
    assert.equal(R.seats[0].told, true); assert.equal(R.M.phase, 'done');
    assert.equal(last(clients[1], 's').peerGone, true);
  }
});

test('通報：返事を待つ間に重ねて来ても、見張り番に送るのは1回。セットのあとの「いまの絵」は重ねて入れない', async t => {
  t.mock.method(Date, 'now', () => 5000);
  const { room, R, clients } = fakeRoom('play');
  let open;
  const calls = fakeGuard(room, () => new Promise((res) => { open = () => res({ ok: true, saved: true }); }));
  const a = room.webSocketMessage(clients[0], '{"t":"report"}');
  await new Promise((r) => setTimeout(r, 5));
  await room.webSocketMessage(clients[0], '{"t":"report"}');
  open(); await a;
  assert.equal(calls.length, 1);
  assert.equal(clients[0].msgs.filter((m) => m.t === 'reported').length, 1);
  assert.ok(Array.isArray(calls[0].body.art.now));   // 遊んでいる間は、いまの絵も証拠

  const b = fakeRoom('result');
  b.R.M.history.push({ words: [1, 2], miss: [0, 0] }); b.R.M.art[1] = [[0, 1, 1, 9, 9]]; b.R.M.gallery.push(b.R.M.art);   // セットが終わった直後：いまの絵＝さいごのセットの絵
  const calls2 = fakeGuard(b.room, () => ({ ok: true, saved: true }));
  await b.room.webSocketMessage(b.clients[0], '{"t":"report"}');
  assert.equal(calls2[0].body.art.now, null);
  assert.equal(calls2[0].body.art.sets.length, 1);
});

test('入るとき：見張り番が答えなければ、ブロックを確かめられないので2人を合わせない（busy）。答えれば入れる', async t => {
  t.mock.method(Date, 'now', () => 5000);
  for (const [reply, err] of [[() => null, 'busy'], [() => ({ blocked: true }), 'full'], [() => ({ blocked: false }), null]]) {
    const { room, R, clients } = fakeRoom('wait', 1);
    R.seats[0].h = 'hashA'; R.seats[0].ver = NET.ver;
    fakeGuard(room, reply);
    const ws = { a: { seat: -1 }, msgs: [], serializeAttachment(a) { this.a = a; }, deserializeAttachment() { return this.a; }, send(raw) { this.msgs.push(JSON.parse(raw)); }, close(code) { this.code = code; } };
    clients.push(ws);
    await room.webSocketMessage(ws, JSON.stringify({ t: 'hello', key: KB, ver: NET.ver }));
    if (err) { assert.equal(last(ws, 'err').err, err); assert.equal(R.seats[1], null); } else assert.equal(ws.a.seat, 1);
  }
});

test('もう一度：前の試合の便り（試合の番号 g がちがう）は受けとらない。同じ希望をくり返しても書かない・星は true か false だけ受ける', async t => {
  let now = 5000;
  t.mock.method(Date, 'now', () => now);
  const { room, R, clients } = fakeRoom('done');
  const g0 = R.M.g;
  await room.webSocketMessage(clients[0], '{"t":"again"}');
  const rows = room.state.storage.rows, sent = clients[1].msgs.length;
  for (let n = 0; n < 8; n++) await room.webSocketMessage(clients[0], '{"t":"again"}');
  assert.equal(room.state.storage.rows, rows); assert.equal(clients[1].msgs.length, sent);
  await room.webSocketMessage(clients[1], '{"t":"again"}');
  assert.equal(R.M.phase, 'play'); assert.equal(R.M.g, g0 + 1);
  assert.equal(last(clients[0], 's').g, g0 + 1);
  now += RULE.leadMs + 10;
  {
    const old = { t: 'draw', r: 1, g: g0, base: 0, keep: 0, add: [[0, 0, 0, 200, 200]] };
    await room.webSocketMessage(clients[0], JSON.stringify(old));
    assert.equal(R.M.art[0].length, 0);
    await room.webSocketMessage(clients[0], JSON.stringify({ ...old, g: g0 + 1 }));
    assert.equal(R.M.art[0].length, 1);
    R.M.phase = 'judge';
    await room.webSocketMessage(clients[0], JSON.stringify({ t: 'vote', r: R.M.round, g: g0 + 1, star: 'false' }));
    assert.equal(R.M.ready[0], false);
    await room.webSocketMessage(clients[0], JSON.stringify({ t: 'vote', r: R.M.round, g: g0 + 1, star: true }));
    assert.equal(R.M.ready[0], true); assert.equal(R.M.voted[0], true);
  }
});
