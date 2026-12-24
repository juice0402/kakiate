// お金とごほうび。足し引きはここだけでする（整数・マイナスにならない・上限・NaN を入れない）
// - add(n)：足す／spend(n, give)：足りるときだけ引いて give() を呼ぶ（give がエラーなら引いた分をもどす）
// - grant(id, fn)：ずっと1回だけのごほうび（初クリア・実績のごほうび・日ごとのごほうび〔daily-2026-12-13〕など、id の数に限りがある物）。
//   印はセーブに残して消さない（連打しても・開きなおしても・何年たっても2回入らない）。印が CONFIG.grantMax に届いたら、新しい id は受けない
//   （2回入るより、もらえない方が安全。記録に1行）
// - grantRun(id, fn)：1回の遊びの結果のごほうび（結果の場面に2回入っても1回だけ）。終わった遊びはもどってこないので、
//   印は新しい方から CONFIG.runKeep こだけ残す（セーブが遊んだ回数だけふくらまない）
import { CONFIG } from '../data/config.js';
import { data, markDirty } from './save.js';
import { note } from './log.js';

const whole = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : 0);
const okId = (id) => /^[\w-]{1,64}$/.test(String(id));

export function coin() { return data.wallet.coin; }

export function add(n) {
  n = whole(n);
  if (n <= 0) return false;
  data.wallet.coin = Math.min(CONFIG.maxCoin, data.wallet.coin + n);
  markDirty();
  return true;
}

export function spend(n, give) {
  n = whole(n);
  if (n <= 0 || data.wallet.coin < n) return false;
  data.wallet.coin -= n;
  try { if (give) give(); } catch (e) {
    data.wallet.coin += n;
    note('error', `買う：${e && e.message}（お金はもどした）`);
    return false;
  }
  markDirty();
  return true;
}

// 印の表（marks）に id がなければ印を付けて fn。fn がエラーなら印を外す
function once(marks, id, fn, what) {
  if (!okId(id)) { note('error', `${what} の id が使えない：${id}`); return false; }
  if (marks[id] === 1) return false;
  marks[id] = 1;
  try { if (fn) fn(); } catch (e) {
    delete marks[id];
    note('error', `${what} ${id}：${e && e.message}`);
    return false;
  }
  markDirty();
  return true;
}

export function granted(id) { return data.got[id] === 1; }

export function grant(id, fn) {
  if (data.got[id] !== 1 && Object.keys(data.got).length >= CONFIG.grantMax) {
    note('error', `ごほうびの印が ${CONFIG.grantMax} こになったので、新しい id は受けない：${id}`);
    return false;
  }
  return once(data.got, id, fn, 'ごほうび');
}

export function grantRun(id, fn) {
  const ok = once(data.runs, id, fn, '結果のごほうび');
  const keys = Object.keys(data.runs);
  if (keys.length > CONFIG.runKeep) for (const k of keys.slice(0, keys.length - CONFIG.runKeep)) delete data.runs[k];
  return ok;
}
