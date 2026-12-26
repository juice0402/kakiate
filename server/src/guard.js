// 見張り番（Durable Object・全体で1つ）：通報の記録・ブロック・部屋を作る回数の上限。SQLite に持つ
// - 通報：通報された人の絵だけを残す（ほかの絵はどこにも残らない）。合鍵と IP はハッシュだけ。90日で消す
// - ブロック：通報した人とされた人は、もう同じ部屋に入れない（2人の合鍵のハッシュの組）
// - 出入り止め：運営が管理ページで止めた端末（合鍵のハッシュ）は、だれとも同じ部屋に入れない（ブロックの照会でいっしょに見る＝リクエストはふえない）
// - 回数：1つの IP から部屋を作れるのは、1分に PER_MIN・1日に PER_DAY まで（IP のハッシュはその日だけ）
export const QUOTA = { perMin: 30, perDay: 300, reportsPerDay: 20, artBytes: 120000, keepMs: 90 * 864e5 };

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

export class Guard {
  constructor(state, env) {
    this.state = state; this.env = env; this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS quota(k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS blocks(a TEXT NOT NULL, b TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(a, b))');
    this.sql.exec('CREATE TABLE IF NOT EXISTS bans(h TEXT PRIMARY KEY, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, code TEXT, by TEXT, who TEXT, round INTEGER, art TEXT)');
  }
  // 数を1つ足して、上限の中なら true
  bump(k, limit, exp) {
    const n = this.sql.exec('INSERT INTO quota(k, n, exp) VALUES(?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n', k, exp).one().n;
    return n <= limit;
  }
  num(name, def) { const v = Number(this.env && this.env[name]); return Number.isFinite(v) && v > 0 ? v : def; }

  async fetch(req) {
    const url = new URL(req.url), now = Date.now(), day = Math.floor(now / 864e5);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    // 片づけの目ざましは、期限のある記録（回数・通報）を書くときだけかける。きくだけ（/blocked・/reports）ではかけない
    const arm = async () => { if (!(await this.state.storage.getAlarm())) await this.state.storage.setAlarm(now + 36e5); };

    if (url.pathname === '/quota') {   // 部屋を作ってよいか
      await arm();
      const ip = String(body.ip || '').slice(0, 64);
      const okMin = this.bump(`m:${ip}:${Math.floor(now / 6e4)}`, this.num('ROOMS_PER_MIN', QUOTA.perMin), now + 12e4);
      const okDay = this.bump(`d:${ip}:${day}`, this.num('ROOMS_PER_DAY', QUOTA.perDay), now + 2 * 864e5);
      return json({ ok: okMin && okDay });
    }
    if (url.pathname === '/blocked') {
      const [a, b] = pair(String(body.a || ''), String(body.b || ''));
      // ブロックの2人か、どちらかが出入り止め（bans）なら、同じ部屋にしない
      return json({ blocked: !!a && !!b && this.sql.exec('SELECT 1 FROM blocks WHERE a = ? AND b = ? UNION ALL SELECT 1 FROM bans WHERE h = ? OR h = ? LIMIT 1', a, b, a, b).toArray().length > 0 });
    }
    if (url.pathname === '/report') {
      const by = String(body.by || '').slice(0, 64), who = String(body.who || '').slice(0, 64);
      if (!by || !who || by === who) return json({ ok: false });
      await arm();
      const [a, b] = pair(by, who);
      this.sql.exec('INSERT OR IGNORE INTO blocks(a, b, at) VALUES(?, ?, ?)', a, b, now);   // ブロックはいつも入れる
      const art = JSON.stringify(body.art || null);
      const saved = art.length <= QUOTA.artBytes && this.bump(`r:${by}:${day}`, QUOTA.reportsPerDay, now + 2 * 864e5);
      if (saved) this.sql.exec('INSERT INTO reports(at, code, by, who, round, art) VALUES(?, ?, ?, ?, ?, ?)', now, String(body.code || '').slice(0, 8), by, who, Math.floor(Number(body.round)) || 0, art);
      return json({ ok: true, saved });
    }
    if (url.pathname === '/reports') {   // 管理用（入口で合言葉を見てから来る）
      const id = Number(url.searchParams.get('id'));
      // 見張り（.github/workflows/mihari.yml）は数だけきく：n＝残っている通報の数・max＝いちばん新しい番号（中身は返さない）
      if (url.searchParams.get('count')) return json(this.sql.exec('SELECT COUNT(*) AS n, COALESCE(MAX(id), 0) AS max FROM reports').one());
      if (id) { const r = this.sql.exec('SELECT * FROM reports WHERE id = ?', id).toArray()[0]; return r ? json({ ...r, art: JSON.parse(r.art) }) : json({ err: 'none' }, 404); }
      return json({ reports: this.sql.exec('SELECT id, at, code, by, who, round, length(art) AS bytes FROM reports ORDER BY id DESC LIMIT 100').toArray(),
        blocks: this.sql.exec('SELECT COUNT(*) AS n FROM blocks').one().n, bans: this.sql.exec('SELECT h, at FROM bans ORDER BY at DESC LIMIT 200').toArray() });
    }
    if (url.pathname === '/ban') {   // 管理用：端末（合鍵のハッシュ）を出入り止めにする・とく（on: false）
      const h = String(body.h || '').slice(0, 64);
      if (!h) return json({ ok: false });
      if (body.on === false) this.sql.exec('DELETE FROM bans WHERE h = ?', h);
      else this.sql.exec('INSERT OR IGNORE INTO bans(h, at) VALUES(?, ?)', h, now);
      return json({ ok: true });
    }
    if (url.pathname === '/forget') {   // 管理用：通報の記録を1つ消す（確かめおわった・消してほしいと頼まれた）
      this.sql.exec('DELETE FROM reports WHERE id = ?', Math.floor(Number(body.id)) || 0);
      return json({ ok: true });
    }
    return json({ err: 'path' }, 404);
  }

  // 1時間ごと：期限の切れた回数の記録と、90日より前の通報を消す。消す物が残っている間だけ、次の目ざましをかける
  // （何もないのに毎時おきない。次に記録を書くとき、fetch の arm がかけなおす。ブロックは消さない）
  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM quota WHERE exp < ?', now);
    this.sql.exec('DELETE FROM reports WHERE at < ?', now - QUOTA.keepMs);
    const left = this.sql.exec('SELECT (SELECT COUNT(*) FROM quota) + (SELECT COUNT(*) FROM reports) AS n').one().n;
    if (left) await this.state.storage.setAlarm(now + 36e5);
  }
}
