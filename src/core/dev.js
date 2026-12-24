// 調べる道具（?dev=1 のときだけ。試しのページは右下の小さな「道具」ボタンから）。ふつうに遊ぶ人には出ない
// fps・いまの場面・場面へ飛ぶ・コイン＋1000・データを消す・エラーの記録
import { names, go, current } from './scene.js';
import { fps } from './loop.js';
import { errors } from './log.js';
import { add } from './wallet.js';
import { resetAll, status } from './save.js';
import { soundState } from './sound.js';

let box = null, timer = null;

function render() {
  const s = soundState(), errs = errors();
  box.querySelector('[data-info]').textContent =
    `${fps()}fps・場面 ${current()}・セーブ ${status()}・音 ${s.state}${s.bgm ? `（${s.bgm}）` : ''}・エラー ${errs.length}`;
  box.querySelector('[data-errs]').textContent = errs.slice(-6).join('\n');
}

function open() {
  if (!box) {
    box = document.createElement('div');
    box.id = 'dev';
    box.innerHTML = '<p data-info></p><div data-go></div><p><button data-coin>コイン＋1000</button> <button data-reset>データを消す</button> <button data-close>とじる</button></p><pre data-errs></pre>';
    for (const n of names()) {
      const b = document.createElement('button'); b.textContent = n;
      b.addEventListener('click', () => go(n, { dev: true }));
      box.querySelector('[data-go]').appendChild(b);
    }
    box.querySelector('[data-coin]').addEventListener('click', () => add(1000));
    box.querySelector('[data-reset]').addEventListener('click', () => { resetAll(); go('title'); });
    box.querySelector('[data-close]').addEventListener('click', () => { box.hidden = true; clearInterval(timer); });
    document.body.appendChild(box);
  }
  box.hidden = false;
  render();
  clearInterval(timer);
  timer = setInterval(render, 500);
}

export function initDev(on, button) {
  if (on) { open(); return; }
  if (!button) return;
  const b = document.createElement('button');
  b.id = 'devbtn'; b.textContent = '道具';
  b.addEventListener('click', open);
  document.body.appendChild(b);
}
