// 道具（tools/*.py・art-irai の動かし係）とページの約束：window.__hina
// ready（起動した）・bootMs・cfg（{ id, saveVersion, start }・main.js が入れる）・scenes()・scene()・go(名前)・
// freeze(true/false)（時間を止める）・step(こま数)・fps()・snap()（セーブの中身）・saveNow()・saveStatus()・errors()
// 道具は、ここにある物だけを使う（ゲームの中の変数を直接さわらない）。足すときは docs/MAP.md の「約束」にも1行
import { names, go, current } from './scene.js';
import { step, fps, freeze } from './loop.js';
import { snap, saveNow, status } from './save.js';
import { errors } from './log.js';

export function installHooks(extra = {}) {
  const h = { ready: false, scenes: names, scene: current, go, freeze, step, fps, snap, saveNow, saveStatus: status, errors, ...extra };
  window.__hina = h;
  return h;
}
