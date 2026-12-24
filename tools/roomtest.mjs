// 部屋のサーバーを本当に動かして確かめる（2つのつなぎで1試合・切断と復帰・出る・連打・通信の量）
// 先に：cd server && npm i && npm run public && npx wrangler dev --port 8799   →   node tools/roomtest.mjs [http://127.0.0.1:8799]
// 約50秒（途中結果の7秒×4を待つ）
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://127.0.0.1:8799', WS = BASE.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (c) => c.repeat(32);
const LINE = [[0, 10, 10, 200, 150, 300, 40]], MORE = [...LINE, [1, 50, 200, 400, 220]];
let step = 0;
const ok = (name) => console.log(`${String(++step).padStart(2)} OK ${name}`);

class Client {
  constructor(code, k, ver = 'k1') { Object.assign(this, { code, k, ver, msgs: [], s: null, room: null, art: null, mine: null, gal: [], err: null, up: 0, down: 0, closed: false }); }
  open() {
    return new Promise((resolve, reject) => {
      const ws = (this.ws = new WebSocket(`${WS}/v1/rooms/${this.code}/ws`));
      this.closed = false;
      ws.onopen = () => { this.tx({ t: 'hello', key: this.k, ver: this.ver }); resolve(this); };
      ws.onerror = () => reject(new Error('つながらない'));
      ws.onclose = () => { this.closed = true; };
      ws.onmessage = (e) => {
        this.down += e.data.length;
        const m = JSON.parse(e.data); this.msgs.push(m);
        if (m.t === 's') this.s = m;
        else if (m.t === 'room') this.room = m;
        else if (m.t === 'err') this.err = m.err;
        else if (m.t === 'art') { if (m.full) { this.art = m.full; this.mine = m.mine; } else this.art = (this.art || []).slice(0, m.keep).concat(m.add); }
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
async function pair() {
  const code = await newRoom();
  const a = await new Client(code, key('a')).open(); await a.until((c) => c.room && c.room.n === 1, 4000, '部屋');
  const b = await new Client(code, key('b')).open();
  await a.until((c) => c.s && c.s.phase === 'play', 4000, '試合の始まり'); await b.until((c) => c.s && c.s.phase === 'play');
  return { code, a, b };
}
const afterLead = async (c) => { await sleep(Math.max(0, c.s.lead) + 150); };
// 確かめでは2人ぶんの見せる形が手元にあるので、相手のお題（＝自分が当てる答え）を相手の側から読む
const rightFor = (me, peer) => peer.s.word;   // 自分が当てるのは相手のお題

async function playRound(a, b, n) {
  await a.until((c) => c.s.phase === 'play' && c.s.round === n, 9000, `セット${n}`); await b.until((c) => c.s.round === n && c.s.phase === 'play');
  await afterLead(a);
  a.tx({ t: 'draw', r: n, lines: LINE }); b.tx({ t: 'draw', r: n, lines: LINE });
  await a.until((c) => c.s.sent && c.s.available, 3000, '描いた印'); await b.until((c) => c.s.sent && c.s.available);
  a.tx({ t: 'ans', r: n, w: rightFor(a, b) });
  await a.until((c) => c.s.hit, 3000, '正解');
  b.tx({ t: 'ans', r: n, w: rightFor(b, a) });
  await a.until((c) => c.s.phase !== 'play' && c.s.history.length === n, 3000, 'セットの終わり'); await b.until((c) => c.s.history.length === n);
}

// ---- 1 入口
assert.deepEqual(await (await fetch(`${BASE}/v1/health`)).json(), { ok: true, v: 1 });
assert.equal((await fetch(`${BASE}/v1/nothing`)).status, 404);
const codes = new Set(); for (let i = 0; i < 20; i++) codes.add(await newRoom());
assert.equal(codes.size, 20); for (const c of codes) assert.match(c, /^[A-HJKMNP-Z2-9]{5}$/);
ok('入口・コード20こがかぶらない');

// ---- 2 ない部屋・形のちがうコード
const ghost = await new Client('ZZZZ9', key('x')).open(); await ghost.until((c) => c.err === 'none', 3000, 'ない部屋');
assert.equal((await fetch(`${BASE}/v1/rooms/AB0DE/ws`)).status, 404);
ok('ない部屋は「見つからない」');

// ---- 3 1試合の通し
let { code, a, b } = await pair();
assert.equal(a.s.i, 0); assert.equal(b.s.i, 1); assert.ok(a.s.lead > 2000 && a.s.lead <= 3000); assert.equal(a.s.options.length, 6);
const c3 = await new Client(code, key('c')).open(); await c3.until((c) => c.err === 'full', 3000, '3人目');
const old = await new Client(code, key('d'), 'k0').open(); await old.until((c) => c.err, 3000); assert.equal(old.err, 'full');
ok('2人で始まる・3人目は入れない');

a.tx({ t: 'draw', r: 1, lines: LINE }); await sleep(300);
assert.equal(a.s.sent, false); assert.equal(b.art.length, 0);
ok('「よーい」の間は絵を受けとらない');
await afterLead(a);
a.tx({ t: 'draw', r: 1, lines: LINE });
await b.until((c) => c.art && c.art.length === 1 && c.s.available, 3000, '相手の絵');
a.tx({ t: 'draw', r: 1, lines: MORE }); await sleep(400);
assert.equal(b.art.length, 1);   // 約5秒たつまで次の絵は受けとらない
ok('絵は足した線だけ届く・約5秒ごと');

const wrong = b.s.options.find((w) => w !== a.s.word);
for (let i = 0; i < 15; i++) b.tx({ t: 'ans', r: 1, w: wrong });   // 連打
await b.until((c) => c.s.wrong.length === 1 && c.s.lock > 4000, 3000, 'まちがい');
b.tx({ t: 'ans', r: 1, w: a.s.word }); await sleep(300);
assert.equal(b.s.hit, false);
ok('まちがいの連打は1回だけ数える・5秒休み');

b.close(); await a.until((c) => c.room.on[1] === false, 3000, '相手が切れた');
const b2 = await new Client(code, key('b')).open();
await b2.until((c) => c.s && c.art && c.room, 3000, '入り直し');
assert.equal(b2.s.round, 1); assert.deepEqual(b2.s.wrong, [wrong]); assert.equal(b2.art.length, 1); assert.deepEqual(b2.mine, []);
await a.until((c) => c.room.on[1] === true);
b = b2;
ok('切れても同じ席にもどれる（絵とまちがいも もどる）');

await sleep(4700);   // 休みと、絵の間があける
a.tx({ t: 'draw', r: 1, lines: MORE }); b.tx({ t: 'draw', r: 1, lines: LINE });
await b.until((c) => c.art.length === 2, 3000, '2枚目の絵');
b.tx({ t: 'ans', r: 1, w: a.s.word }); await b.until((c) => c.s.hit, 3000, '正解');
a.tx({ t: 'ans', r: 1, w: b.s.word });
await a.until((c) => c.s.phase === 'result' && c.gal[0], 3000, '途中結果');
assert.deepEqual(a.gal[0], [MORE, LINE]);
const FIN = [...LINE, [3, 5, 5, 60, 60]];
b.tx({ t: 'fin', r: 1, lines: FIN });
await a.until((c) => c.gal[0][1].length === 2, 3000, 'さいごの絵');
assert.ok(a.s.score[0] > 100 && a.s.score[1] > 100 && a.s.left <= 7000);
ok('2人とも当てると途中結果・さいごの絵が作品に入る');

for (let n = 2; n <= 5; n++) await playRound(a, b, n);
assert.equal(a.s.phase, 'judge'); assert.equal(a.gal.length, 5);
const before = a.s.score.slice();
for (let i = 0; i < 10; i++) a.tx({ t: 'vote', r: 5, star: true });   // 連打
await b.until((c) => c.s.score[1] === before[1] + 30, 3000, '星');
b.tx({ t: 'vote', r: 5, star: false });
await a.until((c) => c.s.phase === 'done', 3000, '終わり');
assert.deepEqual(a.s.score, [before[0], before[1] + 30]);
ok('5セット → 最終審査（星の連打は1つ）→ 終わり');

a.tx({ t: 'again' }); await b.until((c) => c.s.peerAgain, 3000, 'もう一度の知らせ');
b.tx({ t: 'again' });
await a.until((c) => c.s.phase === 'play' && c.s.round === 1 && c.s.score[0] === 0, 3000, '再戦');
ok('もう一度（再戦）');
const match1 = { up: a.up, down: a.down };

// ---- 4 試合中に出る
a.tx({ t: 'leave' });
await b.until((c) => c.s.phase === 'done' && c.s.loser === 0 && c.s.peerGone, 3000, '相手が出た');
b.tx({ t: 'again' }); await sleep(300); assert.equal(b.s.again, false);
const back = await new Client(code, key('a')).open(); await back.until((c) => c.err === 'none', 3000);
b.tx({ t: 'leave' }); await sleep(300);
const after = await new Client(code, key('e')).open(); await after.until((c) => c.err === 'none', 3000);
ok('試合中に出ると負け・出た席にはもどれない・2人とも出たら部屋は閉じる');

// ---- 5 待っている間
code = await newRoom();
let h = await new Client(code, key('h')).open(); await h.until((c) => c.room);
h.close(); await sleep(300);
let g = await new Client(code, key('g')).open(); await g.until((c) => c.room && c.room.n === 2 && !c.room.on[0], 3000, 'ホストがいない待合');
assert.equal(g.s, null);
h = await new Client(code, key('h')).open();
await g.until((c) => c.s && c.s.phase === 'play', 3000, 'ホストがもどって始まる');
ok('待っている間にホストが切れても、もどれば始まる');
code = await newRoom();
h = await new Client(code, key('h')).open(); await h.until((c) => c.room);
h.tx({ t: 'leave' }); await sleep(300);
g = await new Client(code, key('g')).open(); await g.until((c) => c.err === 'none', 3000, '閉じた部屋');
ok('待っている間にホストが出たら、部屋は閉じる');

// ---- 6 乱暴な便り
({ code, a, b } = await pair());
await afterLead(a);
for (const bad of ['x', '{"t":1}', '[]', JSON.stringify({ t: 'draw', r: 1, lines: 'x' }), JSON.stringify({ t: 'draw', r: 1, lines: [[9, 0, 0]] }), JSON.stringify({ t: 'ans', r: 1, w: 'cat' }), JSON.stringify({ t: 'ans', r: 9, w: 1 }), JSON.stringify({ t: 'fin', r: 1, lines: LINE }), JSON.stringify({ t: 'vote', r: 1, star: true }), JSON.stringify({ t: 'again' }), JSON.stringify({ t: 'hello', key: key('z'), ver: 'k1' })]) a.ws.send(bad);
a.ws.send('y'.repeat(60000));
for (let i = 0; i < 200; i++) a.tx({ t: 'ping' });
await sleep(1200);
a.tx({ t: 'draw', r: 1, lines: LINE });
await b.until((c) => c.art && c.art.length === 1, 3000, '乱暴な便りのあとも動く');
assert.equal(a.s.i, 0); assert.equal(a.closed, false);
ok('こわれた便り・大きすぎる便り・連打でも止まらない');

// ---- 7 通信の量（1試合・1人ぶん）
console.log(`通信の量：1試合と再戦の始まりまでで 送り ${(match1.up / 1024).toFixed(1)}KB・受け ${(match1.down / 1024).toFixed(1)}KB（この確かめは絵が小さい）`);
a.tx({ t: 'leave' }); b.tx({ t: 'leave' }); await sleep(200);
console.log('部屋の確かめ：ぜんぶ OK');
process.exit(0);
