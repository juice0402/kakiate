// 部屋のサーバーを本当に動かして確かめる（2つのつなぎで1試合・切断と復帰・出る・連打・通信の量）
// 先に：cd server && npm i && npm run public && npx wrangler dev --port 8799   →   node tools/roomtest.mjs [http://127.0.0.1:8799]
// 途中結果で双方が次へ進む
import { NET } from '../src/data/net.js';
import { applyArt } from '../src/rules/art-sync.js';
import assert from 'node:assert/strict';
import { answerText } from '../src/rules/answer.js';

const BASE = process.argv.slice(2).find((x) => x.startsWith("http")) || "http://127.0.0.1:8799", WS = BASE.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (c) => c.repeat(32);
const LINE = [[0, 10, 10, 200, 150, 300, 40]], MORE = [...LINE, [1, 50, 200, 400, 220]];
let step = 0;
const ok = (name) => console.log(`${String(++step).padStart(2)} OK ${name}`);

class Client {
  constructor(code, k, ver = NET.ver, lang) { Object.assign(this, { code, k, ver, lang, msgs: [], s: null, room: null, art: null, mine: null, gal: [], err: null, up: 0, down: 0, closed: false }); }
  open() {
    return new Promise((resolve, reject) => {
      const ws = (this.ws = new WebSocket(`${WS}/v1/rooms/${this.code}/ws`));
      this.closed = false;
      ws.onopen = () => { this.tx({ t: 'hello', key: this.k, ver: this.ver, lang: this.lang }); resolve(this); };
      const beat = setInterval(() => { if (ws.readyState !== 1) clearInterval(beat); else if (!this.mute) ws.send('{"t":"ping"}'); }, 4000);   // ゲームと同じ ping（mute＝電波が切れたふり）
      ws.onerror = () => reject(new Error('つながらない'));
      ws.onclose = (e) => { this.closed = true; this.closeCode = e.code; };
      ws.onmessage = (e) => {
        this.down += e.data.length;
        const m = JSON.parse(e.data); this.msgs.push(m);
        if (m.t === 's') { this.s = m; this.sAt = Date.now(); }
        else if (m.t === 'room') this.room = m;
        else if (m.t === 'err') this.err = m.err;
        else if (m.t === 'art') { if (m.full) { this.art = m.full; this.mine = m.mine; } else this.art = applyArt(this.art || [], m); }
        else if (m.t === 'gal') { if (m.g) this.gal = m.g; else this.gal[m.k] = m.a; }
      };
    });
  }
  tx(o) { const s = JSON.stringify(o); this.up += s.length; this.ws.send(s); }
  async until(fn, ms = 4000, what = '') {
    const t = Date.now();
    while (!fn(this)) { if (Date.now() - t > ms) throw new Error(`待ちきれない：${what || fn}`); await sleep(20); }
    return this;
  }
  close() { this.ws.close(); }
}

async function newRoom() { const r = await fetch(`${BASE}/v1/rooms`, { method: 'POST' }); assert.equal(r.status, 200); return (await r.json()).code; }
async function readyPair(a, b) {
  for (const c of [a, b]) await c.until((x) => x.room && x.room.on.every(Boolean));
  const send = (c) => c.tx({ t: 'ready', lobby: c.room.lobby, ok: true });
  send(a);
  await b.until((c) => c.room.ready[0]);
  assert.equal(a.s, null); assert.equal(b.s, null);
  send(b);
}
async function pair() {
  const code = await newRoom();
  const a = await new Client(code, key('a')).open(); await a.until((c) => c.room && c.room.n === 1, 4000, '部屋');
  const b = await new Client(code, key('b')).open();
  await readyPair(a, b);
  await a.until((c) => c.s && c.s.phase === 'play', 4000, '試合の始まり'); await b.until((c) => c.s && c.s.phase === 'play');
  return { code, a, b };
}
const afterLead = async (c) => { await sleep(Math.max(0, c.s.lead) + 150); };
// 確かめでは2人ぶんの見せる形が手元にあるので、相手のお題（＝自分が当てる答え）を相手の側から読む
const rightFor = (me, peer) => answerText(peer.s.word);   // 自分が当てるのは相手のお題（かなで打つ）

async function playRound(a, b, n) {
  a.tx({ t: 'next', r: n-1, ok: true });
  await b.until(c => c.s.peerReady && c.s.phase === 'result',3000,'次へは片方だけでは進まない');
  b.tx({ t: 'next', r: n-1, ok: true });
  await a.until((c) => c.s.phase === 'play' && c.s.round === n, 9000, `セット${n}`); await b.until((c) => c.s.round === n && c.s.phase === 'play');
  await afterLead(a);
  if (n === 3) {
    a.tx({t:'reveal',r:n,ok:true});
    await b.until(c=>c.s.peerReveal && c.s.phase === 'play');
    b.tx({t:'reveal',r:n,ok:true});
    await a.until(c=>c.s.phase === 'result' && c.s.history.length === n);
    await b.until(c=>c.s.phase === 'result' && c.s.history.length === n);
    return;
  }
  a.tx({ t: 'draw', r: n, lines: LINE }); b.tx({ t: 'draw', r: n, lines: LINE });
  await a.until((c) => c.s.sent && c.s.available, 3000, '描いた印'); await b.until((c) => c.s.sent && c.s.available);
  a.tx({ t: 'ans', r: n, x: rightFor(a, b) });
  await a.until((c) => c.s.hit, 3000, '正解');
  b.tx({ t: 'ans', r: n, x: rightFor(b, a) });
  await a.until((c) => c.s.phase !== 'play' && c.s.history.length === n, 3000, 'セットの終わり'); await b.until((c) => c.s.history.length === n);
}

// ---- 1 入口
assert.deepEqual(await (await fetch(`${BASE}/v1/health`)).json(), { ok: true, v: 1 });
assert.equal((await fetch(`${BASE}/v1/nothing`)).status, 404);
const codes = new Set(); for (let i = 0; i < 8; i++) codes.add(await newRoom());
assert.equal(codes.size, 8); for (const c of codes) assert.match(c, /^[A-HJKMNP-Z2-9]{5}$/);
ok('入口・コード8こがかぶらない');

// ---- 2 ない部屋・形のちがうコード
const ghost = await new Client('ZZZZ9', key('x')).open(); await ghost.until((c) => c.err === 'none', 3000, 'ない部屋');
assert.equal((await fetch(`${BASE}/v1/rooms/AB0DE/ws`)).status, 404);
ok('ない部屋は「見つからない」');

// ---- 3 1試合の通し
let { code, a, b } = await pair();
assert.equal(a.s.i, 0); assert.equal(b.s.i, 1); assert.ok(a.s.lead > 2000 && a.s.lead <= 3000); assert.deepEqual(a.s.said, []); assert.equal(a.s.hint, null);
const c3 = await new Client(code, key('c')).open(); await c3.until((c) => c.err === 'full', 3000, '3人目');
const old = await new Client(code, key('d'), 'k0').open(); await old.until((c) => c.err, 3000); assert.equal(old.err, 'full');
ok('2人で始まる・3人目は入れない');

a.tx({ t: 'draw', r: 1, lines: LINE }); await sleep(300);
assert.equal(a.s.sent, false); assert.deepEqual(b.art ?? [], []);   // 準備OKから始めると空の絵の初回送信は不要
ok('「よーい」の間は絵を受けとらない');
await afterLead(a);
a.tx({ t: 'draw', r: 1, lines: LINE });
await b.until((c) => c.art && c.art.length === 1 && c.s.available, 3000, '相手の絵');
a.tx({ t: 'draw', r: 1, lines: MORE }); await sleep(400);
assert.equal(b.art.length, 1);   // 約2秒たつまで次の絵は受けとらない
await sleep(1600);
a.tx({ t: 'draw', r: 1, base: 1, keep: 1, add: MORE.slice(1) });
await b.until((c) => c.art.length === 2, 3000, '約2秒あとの絵');
assert.deepEqual(b.art, MORE);
ok('絵は足した線だけ届く・約2秒ごと');

const wrongW = [0, 1, 2].find((w) => w !== a.s.word), wrong = answerText(wrongW);
for (let i = 0; i < 15; i++) b.tx({ t: 'ans', r: 1, x: wrong });   // 連打
for (const bad of ['漢字', 'abc', '', 5, null]) b.tx({ t: 'ans', r: 1, x: bad });   // かなでない字は数えない
await b.until((c) => c.s.miss === 1, 3000, 'まちがい');
await a.until((c) => c.s.peerTries.length === 1, 3000, '相手のまちがいが見える');
assert.deepEqual(a.s.peerTries, [wrongW]); assert.deepEqual(b.s.said, [wrong]);
await sleep(1100);   // 1秒に20通までの守りをまたぐ
b.tx({ t: 'ans', r: 1, x: 'ひみつのことば' }); b.tx({ t: 'ans', r: 1, x: 'ヒミツノコトバ' }); b.tx({ t: 'ans', r: 1, x: 'ぽぽちのえ' });
await b.until((c) => c.s.miss === 3 && c.s.lock > 1000, 3000, '3回目のまちがいで待ち');
await a.until((c) => c.s.peerTries.length === 3, 3000);
assert.deepEqual(a.s.peerTries, [wrongW, -1, -1]); assert.equal(JSON.stringify(a.s).includes('ひみつ'), false);
b.tx({ t: 'ans', r: 1, x: answerText(a.s.word) }); await sleep(300);
assert.equal(b.s.hit, false);
ok('字の答え：同じ言葉の連打は1回・かなでない字は数えない・3回目から2秒待ち・打った字は相手へ行かない');

b.close(); await a.until((c) => c.room.on[1] === false, 3000, '相手が切れた');
const b2 = await new Client(code, key('b')).open();
await b2.until((c) => c.s && c.art && c.room, 3000, '入り直し');
assert.equal(b2.s.round, 1); assert.equal(b2.s.miss, 3); assert.deepEqual(b2.s.said, [wrong, 'ひみつのことば', 'ぽぽちのえ']); assert.deepEqual(b2.art, MORE); assert.deepEqual(b2.mine, []);
await a.until((c) => c.room.on[1] === true);
b = b2;
ok('切れても同じ席にもどれる（絵とまちがいも もどる）');

await sleep(1800);   // まちがいの待ちがあける
b.tx({ t: 'draw', r: 1, lines: LINE });
await a.until((c) => c.art && c.art.length === 1 && c.s.available, 3000, '相手の絵');
b.tx({ t: 'ans', r: 1, x: answerText(a.s.word).replace(/[ぁ-ゖ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60)) }); await b.until((c) => c.s.hit, 3000, '正解（カタカナで）');
a.tx({ t: 'ans', r: 1, x: answerText(b.s.word) });
await a.until((c) => c.s.phase === 'result' && c.gal[0], 3000, '途中結果');
assert.deepEqual(a.gal[0], [MORE, LINE]);
const FIN = [...LINE, [3, 5, 5, 60, 60]];
b.tx({ t: 'fin', r: 1, lines: FIN });
await a.until((c) => c.gal[0][1].length === 2, 3000, 'さいごの絵');
assert.ok(!('score' in a.s) && !('gain' in a.s.history[0]));
ok('2人とも当てると途中結果・さいごの絵が作品に入る');

for (let n = 2; n <= 5; n++) await playRound(a, b, n);
assert.equal(a.s.phase, 'judge'); assert.equal(a.gal.length, 5);
const before = a.s.history.slice();
await sleep(1100);   // 自動進行待ちの廃止で4セットが1秒に集中しうる。星10連打は別の通信枠で検証。
for (let i = 0; i < 10; i++) a.tx({ t: 'vote', r: 5, star: true });   // 連打
await a.until((c) => c.s.ready, 3000, '星');
b.tx({ t: 'vote', r: 5, star: false });
await a.until((c) => c.s.phase === 'done', 3000, '終わり');
await b.until((c) => c.s.phase === 'done', 3000, '相手も終わり');
assert.deepEqual(a.s.history, before); assert.equal(b.s.gotStar, true); assert.equal(a.s.gotStar, false);   // 星で点は変わらない
ok('5セット → 最終審査（星の連打は1つ）→ 終わり');

a.tx({ t: 'again' }); await b.until((c) => c.s.peerAgain, 3000, 'もう一度の知らせ');
b.tx({ t: 'again' });
await a.until((c) => c.s.phase === 'play' && c.s.round === 1 && c.s.history.length === 0, 3000, '再戦');
ok('もう一度（再戦）');
const match1 = { up: a.up, down: a.down };

// ---- 4 試合中に出る
a.tx({ t: 'leave' });
await b.until((c) => c.s.phase === 'done' && c.s.loser === 0 && c.s.peerGone, 3000, '相手が出た');
b.tx({ t: 'again' }); await sleep(300); assert.equal(b.s.again, false);
const back = await new Client(code, key('a')).open(); await back.until((c) => c.err === 'none', 3000);
b.tx({ t: 'leave' }); await sleep(300);
const after = await new Client(code, key('e')).open(); await after.until((c) => c.err === 'none', 3000);
ok('試合中に出ると終了・出た席にはもどれない・2人とも出たら部屋は閉じる');

// ---- 5 待っている間
code = await newRoom();
let h = await new Client(code, key('h')).open(); await h.until((c) => c.room);
h.close(); await sleep(300);
let g = await new Client(code, key('g')).open(); await g.until((c) => c.room && c.room.n === 2 && !c.room.on[0], 3000, 'ホストがいない待合');
assert.equal(g.s, null);
h = await new Client(code, key('h')).open();
await readyPair(h, g);
await g.until((c) => c.s && c.s.phase === 'play', 3000, 'ホストがもどって始まる');
ok('待っている間にホストが切れても、もどって両方が準備してから始まる');
code = await newRoom();
h = await new Client(code, key('h')).open(); await h.until((c) => c.room);
h.tx({ t: 'leave' }); await sleep(300);
g = await new Client(code, key('g')).open(); await g.until((c) => c.err === 'none', 3000, '閉じた部屋');
ok('待っている間にホストが出たら、部屋は閉じる');

// ---- 6 乱暴な便り
({ code, a, b } = await pair());
await afterLead(a);
for (const bad of ['x', '{"t":1}', '[]', JSON.stringify({ t: 'draw', r: 1, lines: 'x' }), JSON.stringify({ t: 'draw', r: 1, lines: [[9, 0, 0]] }), JSON.stringify({ t: 'ans', r: 1, w: 'cat' }), JSON.stringify({ t: 'ans', r: 1, x: { a: 1 } }), JSON.stringify({ t: 'ans', r: 1, x: 'あ'.repeat(500) }), JSON.stringify({ t: 'ans', r: 9, x: 'ねこ' }), JSON.stringify({ t: 'fin', r: 1, lines: LINE }), JSON.stringify({ t: 'vote', r: 1, star: true }), JSON.stringify({ t: 'again' }), JSON.stringify({ t: 'hello', key: key('z'), ver: 'k1' })]) a.ws.send(bad);
a.ws.send('y'.repeat(60000));
for (let i = 0; i < 200; i++) a.tx({ t: 'ping' });
await sleep(1200);
a.tx({ t: 'draw', r: 1, lines: LINE });
await b.until((c) => c.art && c.art.length === 1, 3000, '乱暴な便りのあとも動く');
assert.equal(a.s.i, 0); assert.equal(a.closed, false);
ok('こわれた便り・大きすぎる便り・連打でも止まらない');

// ---- 6b 同じ合鍵で、ほかの画面から入る：古いつなぎは 4009 で切られる（ゲームは つなぎ直さない）
let code9 = 0;
a.ws.addEventListener('close', (e) => { code9 = e.code; });
const a2 = await new Client(code, key('a')).open();
await a2.until((c) => c.s && c.room && c.art, 3000, '同じ席');
await a.until(() => code9 === 4009, 3000, '古いつなぎが切られる');
assert.equal(a2.s.i, 0); assert.equal(a2.mine.length, 1);
a = a2;
ok('同じ席にほかの画面が入ると、古いほうは 4009 で切られる');

// ---- 6c 切ったりつないだりを くり返しても、2人の見ている試合が同じ
for (let n = 0; n < 12; n++) {
  const who = n % 2 ? 'a' : 'b', cur = who === 'a' ? a : b;
  cur.close(); await sleep(60 + (n * 97) % 400);
  const next = await new Client(code, key(who)).open();
  await next.until((c) => c.s && c.room && c.art, 3000, 'つなぎ直し');
  if (who === 'a') a = next; else b = next;
  if (n === 5) { await sleep(1900); b.tx({ t: 'draw', r: 1, lines: MORE }); await a.until((c) => c.art.length === 2, 3000, 'つなぎ直しのあとの絵'); }
}
await a.until((c) => c.room.on[0] && c.room.on[1], 3000); await b.until((c) => c.room.on[0] && c.room.on[1], 3000);
assert.equal(a.s.phase, 'play'); assert.equal(b.s.phase, 'play'); assert.deepEqual(a.s.history, b.s.history);
assert.deepEqual(a.art, MORE); assert.deepEqual(b.mine, MORE); assert.deepEqual(b.art, LINE); assert.deepEqual(a.mine, LINE);
a.tx({ t: 'ans', r: 1, x: answerText(b.s.word) }); b.tx({ t: 'ans', r: 1, x: answerText(a.s.word) });
await a.until((c) => c.s.phase === 'result', 3000, 'つなぎ直しのあとの途中結果'); await b.until((c) => c.s.phase === 'result');
assert.deepEqual(a.s.history, b.s.history); assert.deepEqual(a.gal[0], b.gal[0]);
ok('12回 切ってつなぎ直しても、2人の試合と絵が同じ');

// ---- 6d 通報とブロック（管理の入口は、手元のサーバーを --var ADMIN_KEY:devkey で動かしたときだけ見る）
a.tx({ t: 'leave' }); b.tx({ t: 'leave' }); await sleep(200);
const run = `${Date.now().toString(36)}`.padStart(8, 'r');
const kp = (c) => `${c}`.repeat(24) + run;   // この回だけの合鍵（前の回のブロックがのこっていても通る）
code = await newRoom();
let p = await new Client(code, kp('p')).open(); await p.until((c) => c.room);
let q = await new Client(code, kp('q')).open();
await readyPair(p, q);
await p.until((c) => c.s && c.s.phase === 'play'); await q.until((c) => c.s && c.s.phase === 'play');
await afterLead(p);
const BAD = [[1, 30, 30, 300, 200], [2, 300, 30, 30, 200]];
q.tx({ t: 'draw', r: 1, lines: BAD }); p.tx({ t: 'draw', r: 1, lines: LINE });
await p.until((c) => c.art && c.art.length === 2, 3000, '相手の絵');
for (let i = 0; i < 5; i++) p.tx({ t: 'report' });   // 連打
await p.until((c) => c.msgs.some((m) => m.t === 'reported'), 4000, '通報の返事');
await p.until((c) => c.closed, 3000, '通報した人のつなぎは閉じる');
await q.until((c) => c.s.phase === 'done' && c.s.peerGone && c.s.loser === null, 3000, '通報された人には「相手が出た」だけ');
assert.ok(!q.msgs.some((m) => JSON.stringify(m).includes('report')));
const pBack = await new Client(code, kp('p')).open(); await pBack.until((c) => c.err === 'none', 3000);
q.tx({ t: 'leave' }); await sleep(200);
ok('通報：試合が終わる・通報された人には通報と伝えない・連打しても1回');

code = await newRoom();
p = await new Client(code, kp('p')).open(); await p.until((c) => c.room);
q = await new Client(code, kp('q')).open(); await q.until((c) => c.err === 'full', 3000, 'ブロックした相手');
const third = await new Client(code, kp('t')).open();
await readyPair(p, third);
await p.until((c) => c.s && c.s.phase === 'play', 3000, 'ほかの人とは遊べる');
p.tx({ t: 'leave' }); third.tx({ t: 'leave' }); await sleep(200);
code = await newRoom();
q = await new Client(code, kp('q')).open(); await q.until((c) => c.room);
p = await new Client(code, kp('p')).open(); await p.until((c) => c.err === 'full', 3000, 'ブロックされた側の部屋にも入れない');
q.tx({ t: 'leave' }); await sleep(200);
ok('ブロック：通報した人とされた人は、どちらの部屋でも いっしょにならない');

assert.equal((await fetch(`${BASE}/v1/admin/reports`)).status, 404);
assert.equal((await fetch(`${BASE}/v1/admin/reports`, { headers: { Authorization: 'Bearer wrong' } })).status, 404);
const adm = await fetch(`${BASE}/v1/admin/reports`, { headers: { Authorization: 'Bearer devkey' } });
if (adm.status === 200) {
  const list = await adm.json(), top = list.reports[0];
  assert.ok(top && top.round === 1 && top.by && top.who && top.by !== top.who && !JSON.stringify(list).includes(run));   // 合鍵そのものは残さない
  const one = await (await fetch(`${BASE}/v1/admin/reports?id=${top.id}`, { headers: { Authorization: 'Bearer devkey' } })).json();
  assert.deepEqual(one.art.now, BAD);   // 残るのは通報された人の絵だけ
  assert.ok(!JSON.stringify(one.art).includes(JSON.stringify(LINE[0])));
  ok('管理の入口：合言葉がないと見えない・通報された絵だけが残る');
  // 出入り止め：通報された端末（who）を止めると、ほかの人（third）とも同じ部屋にならない → とくと、また遊べる。記録を消す・数だけきく
  const H = { Authorization: 'Bearer devkey', 'content-type': 'application/json' };
  const post = (path, body) => fetch(`${BASE}/v1/admin/${path}`, { method: 'POST', headers: H, body: JSON.stringify(body) });
  assert.equal((await fetch(`${BASE}/v1/admin/ban`, { method: 'POST', body: '{}' })).status, 404);   // 合言葉なし
  const cnt = await (await fetch(`${BASE}/v1/admin/reports?count=1`, { headers: H })).json();
  assert.ok(cnt.max === top.id && cnt.n >= 1 && Object.keys(cnt).length === 2);   // 見張りには数だけ
  assert.deepEqual(await (await post('ban', { h: top.who })).json(), { ok: true });
  assert.ok((await (await fetch(`${BASE}/v1/admin/reports`, { headers: H })).json()).bans.some((x) => x.h === top.who));
  code = await newRoom();
  q = await new Client(code, kp('q')).open(); await q.until((c) => c.room);
  let u = await new Client(code, kp('u')).open(); await u.until((c) => c.err === 'full', 3000, '出入り止めの人の部屋には入れない');
  q.tx({ t: 'leave' }); await sleep(200);
  code = await newRoom();
  u = await new Client(code, kp('u')).open(); await u.until((c) => c.room);
  q = await new Client(code, kp('q')).open(); await q.until((c) => c.err === 'full', 3000, '出入り止めの人は、ほかの人の部屋に入れない');
  await post('ban', { h: top.who, on: false });
  q = await new Client(code, kp('q')).open();
  await readyPair(u, q);
  await u.until((c) => c.s && c.s.phase === 'play', 3000, 'といたら、また遊べる');
  u.tx({ t: 'leave' }); q.tx({ t: 'leave' }); await sleep(200);
  await post('forget', { id: top.id });
  assert.equal((await fetch(`${BASE}/v1/admin/reports?id=${top.id}`, { headers: H })).status, 404);
  ok('管理の入口：出入り止め（だれとも同じ部屋にならない）・とく・記録を消す・見張りには数だけ');
} else console.log('   （管理の入口は閉じている＝ADMIN_KEY なし。とばした）');
({ code, a, b } = await pair());

// ---- 7 通信の量（1試合・1人ぶん）
console.log(`通信の量：1試合と再戦の始まりまでで 送り ${(match1.up / 1024).toFixed(1)}KB・受け ${(match1.down / 1024).toFixed(1)}KB（この確かめは絵が小さい）`);
a.tx({ t: 'leave' }); b.tx({ t: 'leave' }); await sleep(200);

// ---- 言語がちがう2人（日本語と英語）：お題は番号で届く・答えは自分の言語で打つ・ヒントも自分の言語
{
  const code = await newRoom();
  const a = await new Client(code, key('j')).open(); await a.until((c) => c.room && c.room.n === 1, 4000, '部屋');
  const b = await new Client(code, key('e'), NET.ver, 'en').open();
  await readyPair(a, b);
  await a.until((c) => c.s && c.s.phase === 'play', 4000, '試合の始まり'); await b.until((c) => c.s && c.s.phase === 'play');
  await afterLead(a);
  a.tx({ t: 'draw', r: 1, lines: LINE }); b.tx({ t: 'draw', r: 1, lines: LINE });
  await a.until((c) => c.s.available); await b.until((c) => c.s.available);
  b.tx({ t: 'ans', r: 1, x: answerText(a.s.word) }); await sleep(300);          // 英語の席に かな：受けとらない（まちがいにも数えない）
  assert.equal(b.s.hit, false); assert.equal(b.s.miss, 0);
  b.tx({ t: 'ans', r: 1, x: 'Zzzqq' }); await b.until((c) => c.s.miss === 1, 3000, '英語のまちがい');
  await a.until((c) => c.s.peerTries.length === 1); assert.deepEqual(a.s.peerTries, [-1]);
  b.tx({ t: 'ans', r: 1, x: ` The ${answerText(a.s.word, 'en').toUpperCase()} ` }); await b.until((c) => c.s.hit, 3000, '英語で正解');
  a.tx({ t: 'ans', r: 1, x: answerText(b.s.word, 'en') }); await sleep(300);    // 日本語の席に英語：受けとらない
  assert.equal(a.s.hit, false);
  a.tx({ t: 'ans', r: 1, x: answerText(b.s.word) }); await a.until((c) => c.s.phase === 'result', 3000, '日本語で正解 → 結果');
  ok('言語がちがう2人：日本語の席は かな・英語の席は英語で当たる（ほかの言語の字は受けとらない）');
  a.tx({ t: 'leave' }); await sleep(200);
}

// ---- 8 （--slow のときだけ・約80秒）75秒を過ぎた回答と、大きな絵の通信の量
if (process.argv.includes('--slow')) {
  ({ code, a, b } = await pair());
  await afterLead(a);
  // 旧上限を超える絵（3px きざみのジグザグ・約1,150点）
  const big = []; let ink = 0;
  for (let row = 0; ink < 6400; row++) { const l = [row % 5]; for (let x = 0; x <= 480 && ink < 6400; x += 3) { l.push(x, (row * 23) % 290 + (x / 3) % 2 * 2); if (l.length > 3) ink += 3.6; } ink += 10; big.push(l); }
  const t0 = { up: a.up, down: b.down };
  a.tx({ t: 'draw', r: 1, lines: big }); b.tx({ t: 'draw', r: 1, lines: LINE });
  await b.until((c) => c.art && c.art.length === big.length, 3000, '大きい絵');
  console.log(`大きな絵：送り ${((a.up - t0.up) / 1024).toFixed(1)}KB・相手の受け ${((b.down - t0.down) / 1024).toFixed(1)}KB（1回ぶん）`);
  await sleep(76000);
  assert.equal(a.s.phase, 'play');
  assert.equal(a.s.hint.head, [...answerText(b.s.word)][0]);
  a.tx({ t: 'ans', r: 1, x: answerText(b.s.word) });
  await a.until(c => c.s.hit, 4000, '75秒後も答えられる');
  ok('75秒を過ぎても答えられる');
  a.tx({ t: 'leave' }); b.tx({ t: 'leave' }); await sleep(200);

  // 電波が切れたふり（閉じる知らせなしで ping が止まる）→ 試合中の見回り（30秒ごと・LIMIT.pollMs）で「切れた」。さいごの便りから20秒をこえていたら、その場で終了
  ({ code, a, b } = await pair());
  await afterLead(a);
  a.tx({ t: 'draw', r: 1, lines: LINE }); b.tx({ t: 'draw', r: 1, lines: LINE });
  await a.until((c) => c.s.sent && c.s.available, 3000);
  await sleep(4200);   // ping が1回は届く
  const cut = Date.now(); b.mute = true;
  await a.until((c) => c.room.on[1] === false, 47000, '便りが来ない席を「切れた」に');
  const noticed = Date.now() - cut;
  await b.until((c) => c.closed, 3000, '静かなつなぎは閉じられる'); assert.equal(b.closeCode, 4008);
  await a.until((c) => c.s.phase === 'done' && c.s.loser === 1, 22000, '切れたままなら終了');
  const lost = Date.now() - cut;
  console.log(`電波が切れたふり：${(noticed / 1000).toFixed(1)}秒で「切れた」・${(lost / 1000).toFixed(1)}秒で終了`);
  assert.ok(noticed > 7000 && noticed < 47000 && lost > 15000 && lost < 50000);
  ok('閉じる知らせがなくても、便りが止まれば切れたとみなす');
  a.tx({ t: 'leave' }); await sleep(200);

  // 部屋を作る回数の上限（1分に30）：こえると 429。※このあと1分は、この IP から部屋を作れない
  let made = 0, st429 = 0;
  for (let i = 0; i < 40 && !st429; i++) { const r = await fetch(`${BASE}/v1/rooms`, { method: 'POST' }); if (r.status === 429) st429 = (await r.json()).err; else made++; }
  assert.equal(st429, 'many'); assert.ok(made <= 30);
  ok(`部屋を作りすぎると止まる（この1分で あと ${made}こ 作れた）`);
}
console.log('部屋の確かめ：ぜんぶ OK');
process.exit(0);
