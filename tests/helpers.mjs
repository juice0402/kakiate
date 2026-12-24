// テストの道具（ブラウザなしで src/core を動かす）
// にせの localStorage（setItem は字にして入れる・full=true で書けない端末のまね）
export function fakeStorage(init = {}, { full = false } = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    dump: () => Object.fromEntries(m),
  };
}

// にせのボタン（guard.act 用）。click(ev) で付けた処理を呼ぶ
export function fakeButton({ disabled = false, ariaDisabled = null } = {}) {
  const fns = [], cls = new Set();
  return {
    disabled,
    getAttribute: (name) => (name === 'aria-disabled' ? ariaDisabled : null),
    addEventListener: (type, fn) => { if (type === 'click') fns.push(fn); },
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), has: (c) => cls.has(c) },
    click: (ev = {}) => Promise.all(fns.map((f) => f(ev))),
  };
}

export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
