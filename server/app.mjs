// The server of 둘이서: sign-in, names, and the relay, in one process.
//   SUDAM_SECRET       a long random string (required outside tests): keys the hashes of Google ids
//   GOOGLE_CLIENT_IDS  the OAuth client ids of the web page and the Android app, comma separated
//   SUDAM_DB           the SQLite file (default: in memory)
//   ORIGINS            pages allowed to call the API, comma separated (default: the public site and local pages)
//   DEV_LOGIN=1        lets a device sign in with a made-up id, for development only
//   PORT               default 8787
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { openDb } from './db.mjs';
import { accounts, googleVerifier } from './auth.mjs';
import { startRelay } from './relay.mjs';

export function startApp(env = process.env, deps = {}) {
  const dev = env.DEV_LOGIN === '1', secret = env.SUDAM_SECRET || (dev || deps.test ? 'dev-only-secret' : null);
  if (!secret) throw new Error('SUDAM_SECRET is not set');
  const clientIds = (env.GOOGLE_CLIENT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origins = (env.ORIGINS || 'https://hyoungshick.github.io,https://localhost,http://localhost,capacitor://localhost').split(',').map((s) => s.trim());
  const db = deps.db || openDb(env.SUDAM_DB), acc = accounts(db, { secret, now: deps.now }), verify = deps.verify || googleVerifier({ clientIds, fetchKeys: deps.fetchKeys, now: deps.now });
  const now = deps.now || (() => Date.now());
  // a ticket lets a signed-in device open its game link once, within a minute (so the session key never rides in an address)
  const tickets = new Map();
  const ticketFor = (id) => { const t = randomBytes(18).toString('base64url'); tickets.set(t, { id, until: now() + 60000 }); if (tickets.size > 5000) for (const [k, v] of tickets) if (v.until < now()) tickets.delete(k); return t; };
  const useTicket = (t) => { const v = tickets.get(t); if (!v) return 0; tickets.delete(t); return v.until >= now() ? v.id : 0; };
  // a little rate limit on sign-in, per address
  const hits = new Map();
  const tooMany = (ip) => { const t = now(), h = hits.get(ip) || { n: 0, at: t }; if (t - h.at > 60000) { h.n = 0; h.at = t; } h.n++; hits.set(ip, h); if (hits.size > 20000) hits.clear(); return h.n > 30; };

  const okOrigin = (o) => !!o && (origins.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(o) && dev);
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin || '', url = new URL(req.url, 'http://x');
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(okOrigin(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}) }); res.end(JSON.stringify(body)); };
    if (req.method === 'OPTIONS') { res.writeHead(okOrigin(origin) ? 204 : 403, okOrigin(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,DELETE', 'access-control-allow-headers': 'authorization,content-type', 'access-control-max-age': '600', vary: 'Origin' } : {}); res.end(); return; }
    if (origin && !okOrigin(origin)) return send(403, { error: 'origin' });
    let body = {};
    if (req.method === 'POST') {
      try { let raw = ''; for await (const c of req) { raw += c; if (raw.length > 8192) throw new Error('big'); } body = raw ? JSON.parse(raw) : {}; } catch (_) { return send(400, { error: 'form' }); }
    }
    const key = (/^Bearer (.+)$/.exec(req.headers.authorization || '') || [])[1], me = key ? acc.who(key) : null, ip = req.socket.remoteAddress || '';
    const route = req.method + ' ' + url.pathname;
    try {
      if (route === 'GET /config') return send(200, { googleClientId: clientIds[0] || null, dev, v: 1 });
      if (route === 'GET /health') return send(200, { ok: true });
      if (route === 'POST /auth/google') {
        if (tooMany(ip)) return send(429, { error: 'slow' });
        let sub; try { sub = await verify(body.idToken); } catch (e) { return send(401, { error: 'token', why: e.message }); }
        return send(200, acc.signIn(sub, body.device));
      }
      if (route === 'POST /auth/dev') { if (!dev) return send(404, { error: 'none' }); if (!/^[a-z0-9-]{3,40}$/.test(body.id || '')) return send(400, { error: 'form' }); return send(200, acc.signIn('dev:' + body.id, 'dev')); }
      if (!me) return send(401, { error: 'login' });
      if (route === 'GET /me') return send(200, { player: me });
      if (route === 'POST /me/nick') { const r = acc.setNick(me.id, body.nick); return send(r.error ? 409 : 200, r); }
      if (route === 'DELETE /me') { acc.remove(me.id); return send(200, { ok: true }); }
      if (route === 'POST /auth/logout') { acc.signOut(key); return send(200, { ok: true }); }
      if (route === 'POST /ticket') { if (!me.nick) return send(409, { error: 'nick' }); return send(200, { ticket: ticketFor(me.id) }); }
      return send(404, { error: 'none' });
    } catch (e) { console.error(e); return send(500, { error: 'server' }); }
  });
  const relay = startRelay({ server, path: '/play', ticket: useTicket, nameOf: (id) => { const p = acc.view(id); return p ? p.nick : null; } });
  return { server, relay, db, acc, listen: (port) => new Promise((r) => server.listen(port, () => r(server.address().port))), close: () => new Promise((r) => { relay.close(); server.close(() => r()); server.closeAllConnections(); }) };
}
if (import.meta.url === `file://${process.argv[1]}`) { const app = startApp(); const port = await app.listen(+process.env.PORT || 8787); console.log('sudam server on ' + port + (process.env.DEV_LOGIN === '1' ? ' (dev sign-in on)' : '')); }
