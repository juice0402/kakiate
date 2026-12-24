// 場面（画面）の切りかえ。1つずつ。切りかえ中に go されたら、最後の1つだけ残してあとで切りかえる
// 場面は addScene(名前, { el, enter(params), leave(), tick(dt), draw() })。el は <section class="scene">（見えないときは hidden＝display:none）
import { safe, note } from './log.js';
import { onTick, onDraw } from './loop.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const scenes = {};
const st = { cur: null, name: '', changing: false, pending: null, at: -1e9, hooks: [] };

export function addScene(name, def) {
  scenes[name] = def;
  if (def.el) def.el.hidden = true;
}

export function go(name, params) {
  if (!scenes[name]) { note('error', `場面がない：${name}`); return false; }
  if (st.changing) { st.pending = [name, params]; return true; }
  st.changing = true;
  try {
    const prev = st.cur;
    if (prev) {
      safe(() => prev.leave && prev.leave(), `leave ${st.name}`);
      if (prev.el) prev.el.hidden = true;
    }
    st.cur = scenes[name]; st.name = name; st.at = now();
    const el = st.cur.el;
    if (el) { el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
    safe(() => st.cur.enter && st.cur.enter(params || {}), `enter ${name}`);
    for (const f of st.hooks) safe(() => f(name), 'onChange');
  } finally {
    st.changing = false;
  }
  if (st.pending) { const [n, p] = st.pending; st.pending = null; go(n, p); }
  return true;
}

export function onChange(fn) { st.hooks.push(fn); }
export function current() { return st.name; }
export function names() { return Object.keys(scenes); }
export function isChanging() { return st.changing; }
export function sinceChange() { return now() - st.at; }

onTick((dt) => { if (st.cur && st.cur.tick) st.cur.tick(dt); });
onDraw(() => { if (st.cur && st.cur.draw) st.cur.draw(); });
