// 見本：お店。spend が通ったときだけ物を足す（二重に買えない・お金はマイナスにならない）
import { ITEMS, ACH, TEXT, boughtText } from '../data/game.js';
import { go } from '../core/scene.js';
import { act } from '../core/guard.js';
import { data, markDirty } from '../core/save.js';
import { coin, spend } from '../core/wallet.js';
import { se } from '../core/sound.js';
import { achieve } from '../core/app.js';
import { toast } from '../core/ui.js';

export function shopScene(el) {
  const list = el.querySelector('[data-list]'), coinEl = el.querySelector('[data-coin]');
  act(el.querySelector('[data-back]'), () => go('title'));

  const owned = (it) => it.price === 0 || data.items[it.id] === 1;
  const press = (it) => {
    if (owned(it)) { data.color = it.id; markDirty(); se('tap'); render(); return; }
    const ok = spend(it.price, () => { data.items[it.id] = 1; data.color = it.id; achieve(ACH.shop); });
    if (ok) { se('buy'); toast(boughtText(it.name)); } else { se('ng'); toast(TEXT.short); }
    render();
  };
  const render = () => {
    coinEl.textContent = coin();
    list.textContent = '';
    for (const it of ITEMS) {
      const row = document.createElement('li');
      const name = document.createElement('span'); name.textContent = it.name;
      const b = document.createElement('button'); b.className = 'btn small';
      b.textContent = data.color === it.id ? '使っている' : owned(it) ? '使う' : `${it.price} コイン`;
      b.disabled = data.color === it.id;
      act(b, () => press(it));
      row.append(name, b);
      list.appendChild(row);
    }
  };
  return { el, enter: render };
}
