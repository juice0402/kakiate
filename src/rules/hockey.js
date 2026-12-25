// 座標は席0から見た盤面。サーバーと両端末で、同じ8ms刻みの計算を必要な時だけ進める。
// 長さは len（＋・×・Math.sqrt だけ）で出す。Math.hypot はブラウザごとに さいごの1けたが ちがうことがあり、サーバーと端末で軌道がずれるもとになる
const len = (x, y) => Math.sqrt(x * x + y * y);
export const ICE = { w: 360, h: 560, radius: 10, step: 8, length: 132, life: 1450, gap: 300,
  speed: 225, top: 455, boost: 22, lead: 1800, first: 2800, points: 3, margin: 12 };   // first＝試合の最初の1球だけ、はじまるまでを長く（線の引き方をさがす間）

function serve(h, now, direction, rand) {
  h.at = now + ICE.lead;
  h.start = h.at;
  h.x = ICE.w / 2; h.y = ICE.h / 2;
  h.vx = (rand() < 0.5 ? -1 : 1) * ICE.speed * (0.24 + 0.30 * rand());
  h.vy = direction * Math.sqrt(ICE.speed ** 2 - h.vx ** 2);
  h.lines = [null, null]; h.last = [-1000, -1000]; h.hits = 0;
}

export function newIce(now, rand) {
  const h = { id: now, turn: 0, score: [0, 0], seq: 0 };
  serve(h, now, rand() < 0.5 ? -1 : 1, rand);
  h.at = h.start = now + ICE.first;
  return h;
}

// 直線への最短距離（端を含む）。反射角の縦成分を確保し、横往復で止まらないようにする。
function hit(h, i, l) {
  const [x, y, a, b] = l, dx = a - x, dy = b - y;
  const u = Math.min(1, Math.max(0, ((h.x - x) * dx + (h.y - y) * dy) / (dx * dx + dy * dy)));
  if ((h.x - x - u * dx) ** 2 + (h.y - y - u * dy) ** 2 > (ICE.radius + 3) ** 2) return;
  const k = 2 * (h.vx * dx + h.vy * dy) / (dx * dx + dy * dy);
  const vx = Math.max(-0.86, Math.min(0.86, (k * dx - h.vx) / len(h.vx, h.vy)));
  const speed = Math.min(ICE.top, ICE.speed + ++h.hits * ICE.boost);
  h.vx = vx * speed; h.vy = (i ? 1 : -1) * speed * Math.sqrt(1 - vx * vx);
  h.lines[i] = null;
}

// 得点側の席を返す。確定はサーバーだけ。端末はゴールで止まって次のサーブを待つ。
export function simulateIce(h, now) {
  const { w, h: height, radius: r, step } = ICE;
  while (h.at + step <= now) {
    h.at += step;
    h.x += h.vx * step / 1000; h.y += h.vy * step / 1000;
    if (h.x < r || h.x > w - r) {
      h.x = h.x < r ? 2 * r - h.x : 2 * (w - r) - h.x;
      h.vx *= -1;
    }
    const i = h.vy > 0 ? 0 : 1, line = h.lines[i];
    if (line && h.at <= line[4]) hit(h, i, line);
    if (h.y <= 0 || h.y >= height) return h.y <= 0 ? 0 : 1;
  }
  return -1;
}

export function scoreIce(M, now, rand) {
  const h = M.ice, i = simulateIce(h, now);
  if (i < 0) return false;
  h.turn++; h.seq++;
  if (++h.score[i] >= ICE.points) {
    M.phase = 'done'; M.end = now; M.loser = 1 - i; h.lines = [null, null];
  } else serve(h, now, i ? 1 : -1, rand);
  return true;
}

// 指を離した時の1本だけ。自分側の座標を正規化して長さを制限する。
export function iceLine(p) {
  if (!Array.isArray(p) || p.length !== 4 || !p.every(Number.isInteger)) return null;
  const [x, y, a, b] = p;
  if (Math.min(x, a) < 0 || Math.max(x, a) > ICE.w || Math.min(y, b) < ICE.h / 2 + ICE.margin || Math.max(y, b) > ICE.h) return null;
  const d = len(a - x, b - y);
  if (d < 6) return null;
  const k = Math.min(1, ICE.length / d);
  return [x, y, x + (a - x) * k, y + (b - y) * k];
}

export function placeIce(M, i, m, now) {
  const h = M.ice;
  if (M.phase !== 'hockey' || h.paused || m.id !== h.id || m.turn !== h.turn || now - h.last[i] < ICE.gap) return false;
  const l = iceLine(m.line);
  if (!l) return false;
  if (i) for (let j = 0; j < 4; j++) l[j] = (j % 2 ? ICE.h : ICE.w) - l[j];
  h.lines[i] = [...l, Math.max(now, h.start) + ICE.life];
  h.last[i] = now; h.seq++;
  return true;
}
