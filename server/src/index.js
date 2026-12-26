// kakiate-api：対戦の部屋の入口（Cloudflare Workers）。部屋の中身は room.js・きまりは logic.js と src/rules/
import { makeCode, cleanCode, validCode } from '../../src/rules/code.js';
export { Room } from './room.js';
export { Guard } from './guard.js';
import { hash } from './hash.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const stub = (env, code) => env.ROOM.get(env.ROOM.idFromName(code));
const guard = (env, path, body) => env.GUARD.get(env.GUARD.idFromName('guard')).fetch(`https://guard${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (!p.startsWith('/v1/')) return env.ASSETS ? env.ASSETS.fetch(req) : json({ err: 'path' }, 404);   // ほかは2台でためすページ（ゲームの index.html）
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (p === '/v1/health') return json({ ok: true, v: 1 });
    if (p === '/v1/rooms' && req.method === 'POST') {
      // 1つの IP から作れる数に上限（見張り番にきく。IP はその日だけのハッシュにして渡す）。見張り番が答えないときは通す
      const ip = await hash(`${req.headers.get('CF-Connecting-IP') || 'local'}|${Math.floor(Date.now() / 864e5)}`);
      const q = await guard(env, '/quota', { ip }).then((r) => r.json()).catch(() => ({ ok: true }));
      if (!q.ok) return json({ err: 'many' }, 429);
      // 部屋（Durable Objects）が止まっているとき（使用料の上限など）は、落ちずに 503 を返す → ゲームは「いまは部屋が使えない・ひとり練習はできる」と出す
      try {
        for (let i = 0; i < 6; i++) {   // あいているコードをさがす（かぶったら引きなおす）
          const code = makeCode(rand);
          const r = await stub(env, code).fetch(`https://room/make?code=${code}`);
          if (r.ok) return json({ code });
        }
      } catch (e) { /* 下の 503 へ */ }
      return json({ err: 'busy' }, 503);
    }
    if (p.startsWith('/v1/admin/')) {   // 管理用（管理ページ /admin/ と見張りが使う）。合言葉は秘密 ADMIN_KEY（ないときは閉じている）
      const key = env.ADMIN_KEY || '';
      if (!key || req.headers.get('Authorization') !== `Bearer ${key}`) return json({ err: 'path' }, 404);
      const pass = (path, body) => guard(env, path, body).then(async (r) => new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }));
      if (p === '/v1/admin/reports' && req.method === 'GET') return pass(`/reports${url.search}`);   // 通報の一覧（?id= で1件と絵・?count=1 で数だけ）
      if (req.method === 'POST' && (p === '/v1/admin/ban' || p === '/v1/admin/forget')) return pass(p.slice(9), await req.json().catch(() => ({})));   // 出入り止め・記録を消す
      return json({ err: 'path' }, 404);
    }
    const m = p.match(/^\/v1\/rooms\/([A-Za-z0-9]{1,8})\/ws$/);
    if (m) {
      const code = cleanCode(m[1]);
      if (!validCode(code)) return json({ err: 'none' }, 404);
      try { return await stub(env, code).fetch(new Request('https://room/ws', req)); } catch (e) { return json({ err: 'busy' }, 503); }
    }
    return json({ err: 'path' }, 404);
  },
};
