import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, beginGame, again, tick, RULE, setOnline, nextWake, view } from '../src/rules/match.js';
import { ICE, newIce, iceLine, placeIce, simulateIce } from '../src/rules/hockey.js';
import { newRoom, join, setReady, chooseMode, swapGame, drop, midMatch } from '../server/src/logic.js';
import { NET } from '../src/data/net.js';

const rand = () => 0.7;
function start() {
  const M = newMatch(rand);
  beginGame(M, 1000, rand, 'hockey');
  return M;
}
const shot = (M, line = [150, 425, 280, 425]) => ({ id: M.ice.id, turn: M.ice.turn, line });
function pair() {
  const R = newRoom('ABCDE', 1);
  for (const k of ['a', 'b']) join(R, { key: k.repeat(24), ver: NET.ver }, 100, rand);
  return R;
}

test('モード変更で準備を解除。双方の同意で同じ部屋へ。再戦は同じ種目', () => {
  const R = pair(), before = R.lobby;
  assert.ok(setReady(R, 0, true, before, 200, rand));
  assert.equal(chooseMode(R, 0, {lobby:before, mode:'x'}), false);
  assert.ok(chooseMode(R, 1, {lobby:before, mode:'hockey'}));
  assert.equal(setReady(R, 1, true, before, 201, rand), false);
  assert.ok(!R.seats[0].ready && !R.M);
  const ready = t => { for (const i of [0, 1]) assert.ok(setReady(R, i, true, R.lobby, t, rand)); };
  ready(1000);
  assert.ok(midMatch(R));
  assert.equal(swapGame(R, 0, R.lobby), false);
  const M = R.M;
  for (let t=5000; M.phase !== 'done' && t<30000; t+=4000) tick(M, t, rand);
  assert.equal(Math.max(...M.ice.score), 3);
  assert.equal(again(M, 0, 30100, rand), 'wait');
  assert.ok(swapGame(R, 0, R.lobby));
  assert.equal(again(M, 1, 30300, rand), 'wait');
  assert.equal(again(M, 0, 30500, rand), 'start');
  assert.equal(M.phase, 'hockey');
  assert.deepEqual(M.ice.score, [0, 0]);
  assert.equal(placeIce(M, 0, { ...shot(M), id:1000 }, 31000), false);
  for (let t=35000; M.phase !== 'done' && t<60000; t+=4000) tick(M, t, rand);
  for (const i of [0, 1]) assert.ok(swapGame(R, i, R.lobby));
  assert.equal(R.M, null);
  ready(60000);
  assert.equal(R.M.phase, 'play');
  R.M.phase = 'done';
  for (const i of [0, 1]) assert.ok(swapGame(R, i, R.lobby));
  ready(61000);
  assert.equal(R.M.phase, 'hockey');
  drop(R, 1, 61400, true);
  assert.equal(R.M.phase, 'done'); assert.equal(R.M.loser, 1);
});

test('自陣・長さ・頻度・壊れた線・古いサーブのチェックと上下の対称性', () => {
  const M = start();
  for (const l of [null, [], 'abc', [0,400,1,400], [0,280,60,400], [20,400,400,400], [1.2,300,10,300], [50,490,60,561]]) assert.equal(iceLine(l), null);
  assert.equal(placeIce(M, 0, {...shot(M), turn:2}, 1000), false);
  for (const i of [0,1]) {
    assert.ok(placeIce(M,i,shot(M,[0,415,360,415]),1000));
    assert.equal(placeIce(M,i,shot(M),1000+ICE.gap-1),false);
  }
  assert.deepEqual(M.ice.lines[0].slice(0,4), [0,415,ICE.length,415]);
  assert.deepEqual(M.ice.lines[1].slice(0,4), [360,145,360-ICE.length,145]);
  assert.ok(placeIce(M,0,shot(M),1000+ICE.gap));
  assert.equal(view(M,1,2000).word, undefined);
});

test('角度をつけた反射、使い切り、寿命、加速と上限', () => {
  for (const slope of [-1,1]) {
    const M = start(), h = M.ice;
    Object.assign(h, {x:180,y:390,vx:0,vy:ICE.speed,hits:99});
    placeIce(M,0,shot(M,[140,430-slope*22,220,430+slope*22]),h.start);
    simulateIce(h,h.start+300);
    assert.equal(h.hits,100); assert.equal(h.lines[0],null);
    assert.ok(h.vy<0 && h.vx*slope>0);
    assert.ok(Math.hypot(h.vx,h.vy) <= ICE.top+1e-6);
  }
  const M = start(), h = M.ice;
  Object.assign(h,{x:180,y:390,vx:0,vy:ICE.speed});
  placeIce(M,0,shot(M),h.start); h.lines[0][4] = h.start + 8;
  assert.equal(simulateIce(h,h.start+1000),1); assert.equal(h.hits,0);
});

test('異なる描画間隔でも軌道と得点が一致。ゴールの重複通知で二重加点しない', () => {
  for (let n=0;n<100;n++) {
    const M=start(), h=M.ice;
    h.vx = n * 4 - 200;
    placeIce(M,0,shot(M),1000);
    const other=structuredClone(h);
    let i=-1;
    for(let t=1000;t<10000 && i<0;t+=17) i=simulateIce(other,t);
    assert.equal(simulateIce(h,10000),i);
    assert.deepEqual(h,other);
  }
  const M=start();
  assert.ok(tick(M,6000,rand)); assert.equal(tick(M,6000,rand),false);
  assert.equal(M.ice.turn,1);
});

test('切断中は停止し、復帰時に線の残り時間とパックを保つ。長い切断は終了', () => {
  const M=start(), h=M.ice;   // 最初の1球は ICE.first（2.8秒）待つ → 動きだしたあとの時刻で見る
  tick(M,4200,rand); placeIce(M,0,shot(M),4200);
  const y=h.y;
  setOnline(M,1,false,4200);
  assert.equal(nextWake(M),4200+RULE.offMs);
  assert.equal(tick(M,13000,rand),false); assert.equal(h.y,y);
  assert.equal(placeIce(M,0,shot(M),13000),false);
  setOnline(M,1,true,14200);
  assert.equal(h.lines[0][4],14200+ICE.life);
  tick(M,14200,rand); assert.equal(h.y,y);
  setOnline(M,0,false,15000);
  assert.ok(tick(M,15000+RULE.offMs,rand)); assert.equal(M.loser,0);
});

test('試合の最初の1球だけ、はじまるまでが長い（ICE.first）。2球目からは ICE.lead', () => {
  const h = newIce(1000, () => 0.3);
  assert.equal(h.start, 1000 + ICE.first); assert.equal(h.at, h.start);
  assert.ok(ICE.first > ICE.lead);
});
