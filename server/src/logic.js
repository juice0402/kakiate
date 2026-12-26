// 部屋のきまり（通信も保存もしない・ここだけでテストできる）。試合のきまりは src/rules/match.js
// 部屋：{ v, code, made, seen, closed, seats:[席, 席], M（試合。2人とも準備OKまで null） }
// 席：null か { key（合鍵）, h（合鍵のハッシュ。通報とブロック用）, ver, on（つながっている）, gone（試合のあとで出た）, told（通報した） }。席0は部屋を作った人
import { RULE, newMatch, beginGame, setOnline, forfeit, walkout } from '../../src/rules/match.js';
import { cleanLang } from '../../src/rules/answer.js';

export const LIMIT = {
  lifetimeMs: 60 * 60e3, // 1試合の上限：試合が始まってから（待合は部屋を作ってから）。「もう一度」で数えなおす・入り直しでは変わらない
  idleMs: 15 * 60e3,    // だれもいないまま この間たったら部屋を消す
  msgBytes: 48000,      // 便り1通の大きさ（絵まるごとが入る）
  perSec: 20,           // つなぎごとに1秒に受ける便りの数
  silentMs: 12000,      // この間 便り（5秒ごとの ping）が来ないつなぎは、切れたとみなす（電波が切れても、閉じる知らせは来ないことがある）
  pollMs: 30000,        // 試合中だけ、この間ごとに起きて「便りが来ない席」を見る（ほかの時は、便りが来たついでに見る＝サーバーを起こさない）
  actSaveMs: 30000,     // 「さいごの動き」の時刻だけが変わったときは、この間に1回だけ保存する（絵のたびに部屋の行を書かない）
  alarmSlackMs: 60000,  // かかっている目ざましが、これより早く鳴りすぎるときだけ かけなおす（同じ時刻なら かけなおさない）
};

export function newRoom(code, now) {
  return { v: 1, code, made: now, activeAt: now, warned: false, seen: now, closed: false, seats: [null, null], M: null };
}

// 部屋全体で共有する時計。接続確認・再入室・自動ヒントは操作に含めない。
const born = (R) => R.from ?? R.made;
export function roomDeadline(R) {
  const askAt = (R.activeAt ?? R.made) + RULE.idleAskMs;
  return Math.min(born(R) + LIMIT.lifetimeMs, askAt + (R.warned ? RULE.idleGraceMs : 0));
}

export function roomEvent(R, now) {
  if (now >= born(R) + LIMIT.lifetimeMs) return 'lifetime';
  const elapsed = now - (R.activeAt ?? R.made);
  if (elapsed >= RULE.idleAskMs + RULE.idleGraceMs) return 'idle';
  return !R.warned && elapsed >= RULE.idleAskMs ? 'warn' : null;
}

// 席の入れ替わりや再接続の前に送られた準備通知は受けない。
function resetLobby(room) {
  room.lobby = (room.lobby || 0) + 1;
  for (const s of room.seats) if (s) s.ready = false;
}

// 変更前の「準備OK」は持ち越さない。試合後はふたりが希望した時だけ待合に戻す。
export function chooseMode(R, seat, m) {
  if (R.closed || R.M || !R.seats[seat]?.on || m.lobby !== R.lobby ||
      !['draw', 'hockey'].includes(m.mode) || m.mode === (R.mode || 'draw')) return false;
  R.mode = m.mode; resetLobby(R);
  return true;
}

export function swapGame(R, seat, lobby) {
  const M = R.M;
  if (!M || M.phase !== 'done' || R.lobby !== lobby || !R.seats.every(s => s?.on && !s.gone) || M.swap?.[seat]) return false;
  M.swap ||= [false, false]; M.swap[seat] = true; M.again[seat] = false;
  if (M.swap.every(Boolean)) {
    R.mode = M.ice ? 'draw' : 'hockey';
    R.used = M.used || R.used;   // 出たお題は、遊びを変えても おぼえておく
    R.games = M.g || 1;          // 試合の番号も続きから（遊びを変えたあとの試合が、前の試合と同じ番号にならないように）
    R.M = null; resetLobby(R);
  }
  return true;
}

// true は待合か試合が変わった印。両方の同意がそろった瞬間だけ開始。
export function setReady(room, seat, ready, lobby, now, rand) {
  if (room.closed || room.M || typeof ready !== 'boolean' || lobby !== room.lobby ||
      !room.seats.every((s) => s && s.on) || !room.seats[seat] || room.seats[seat].ready === ready) return false;
  room.seats[seat].ready = ready;
  room.seen = now;
  if (!room.seats.every((s) => s.ready)) return true;
  room.M = newMatch(rand, room.used || [], (room.games || 0) + 1);
  beginGame(room.M, now, rand, room.mode);
  room.from = now;
  return true;
}

// 入る：同じ合鍵なら同じ席にもどる。あいていれば座る。試合が始まったあとは新しい人は入れない。版がちがえば入れない
export function join(room, { key, ver, h = '', lang }, now, rand) {
  if (typeof key !== 'string' || !/^[\w-]{16,64}$/.test(key) || typeof ver !== 'string' || ver.length > 16) return { err: 'key' };
  if (room.closed) return { err: 'none' };
  let seat = room.seats.findIndex((s) => s && s.key === key);
  if (seat >= 0) {
    const s = room.seats[seat];
    if (s.gone) return { err: 'none' };
    if (s.ver !== ver) return { err: 'ver' };
    s.on = true;
    s.lang = cleanLang(lang);   // 入り直しで言語が変わっていてもよい
  } else {
    if (room.M) return { err: 'full' };
    const first = room.seats.find(Boolean);
    if (first && first.ver !== ver) return { err: 'ver' };
    seat = room.seats.findIndex((s) => !s);
    if (seat < 0) return { err: 'full' };
    room.seats[seat] = { key, h, ver, on: true, lang: cleanLang(lang) };
  }
  room.seen = now;
  if (room.M) setOnline(room.M, seat, true, now);
  else resetLobby(room);
  return { seat, started: false };
}

// 切れた（leave＝自分で出た）。切れただけなら席はのこす（もどって来られる・試合中は20秒で負け）
// 自分で出た：試合中ならその人の負け。待っている間に作った人が出たら、部屋を閉じる
export function drop(room, seat, now, leave = false) {
  const s = room.seats[seat];
  if (!s) return;
  room.seen = now;
  s.on = false;
  if (!room.M) resetLobby(room);
  if (room.M) {
    if (leave) { forfeit(room.M, seat, now); s.gone = true; } else setOnline(room.M, seat, false, now);
    if (room.seats.every((x) => !x || x.gone)) room.closed = true;
  } else if (leave) {
    room.seats[seat] = null;
    if (seat === 0 || !room.seats.some(Boolean)) room.closed = true;
  }
}

// 通報して出る：試合はその場で終わり（勝ち負けなし）。その席にはもどれない。1つの席から通報は1回
export function report(room, seat, now) {
  const s = room.seats[seat];
  if (!s || !room.M || s.told) return false;
  room.seen = now;
  s.told = true; s.gone = true; s.on = false;
  walkout(room.M, seat, now);
  if (room.seats.every((x) => !x || x.gone)) room.closed = true;
  return true;
}

// 通報の証拠：通報された人（seat）の絵と字だけ＝いまの絵と、終わったセットの絵・打った まちがいの字（said・多くて RULE.logMax こ）。
// セットが終わった直後は いまの絵＝さいごのセットの絵なので、同じ物を2回入れない。大きすぎるときは古いセットから外して max 文字に入れる
// （入らないと見張り番が記録を残せない＝ブロックだけになる）
export function evidence(M, seat, max) {
  const sets = (M.gallery || []).map((g, k) => ({ word: M.history[k] ? M.history[k].words[seat] : null, lines: g[seat] }));
  const now = M.art ? M.art[seat] : null, last = sets.length ? sets[sets.length - 1].lines : null;
  const dup = !!last && !!now && JSON.stringify(last) === JSON.stringify(now);
  const art = { now: dup ? null : now, word: M.players[seat] ? M.players[seat].word : null, sets };
  const said = M.log && M.log[seat];   // 打った まちがいの字（相手に見えていた物）。絵といっしょに残す
  if (said && said.length) art.said = said;
  if (dup) art.nowIsLast = true;
  // 外したセットの数 cut（古いほうから）も入れた形で長さをはかる（あとから足すと、ぎりぎりで上限をこえる）
  while (art.sets.length && JSON.stringify(art).length > max) { art.sets.shift(); art.cut = (art.cut || 0) + 1; }
  return art;
}

export const empty = (room) => room.seats.every((s) => !s || !s.on);
// 試合のとちゅう（見回りがいる間）
export const midMatch = (room) => !!room.M && ['play', 'result', 'judge', 'hockey'].includes(room.M.phase);
export const stale = (room, now) => empty(room) && now - room.seen > LIMIT.idleMs;

// 部屋のようす（合鍵は出さない）
export function roomView(room, you) {
  return { ...(room.mode ? { mode: room.mode, waiting: !room.M } : {}), ...(room.warned ? { warned: true } : {}), lobby: room.lobby, ready: room.seats.map((s) => !!s?.ready), t: 'room', code: room.code, you, n: room.seats.filter(Boolean).length, on: room.seats.map((s) => !!(s && s.on)) };
}
