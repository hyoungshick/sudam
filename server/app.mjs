// The server of 둘이서: sign-in, consent, names, and the relay, in one process.
//   SUDAM_SECRET       "k1:<long random string>"; to change it, put the new one first: "k2:<new>,k1:<old>" (required outside tests)
//   GOOGLE_CLIENT_IDS  the OAuth client ids of the web page, the Android app and the iOS app, comma separated (the first is the web's)
//   APPLE_CLIENT_IDS   the same for Sign in with Apple (optional)
//   SUDAM_DB           the SQLite file (default: in memory);  BACKUP_DIR  a folder for a daily copy of it (three are kept; Fly's own snapshots of the disk, four days, hold them elsewhere: together the week the policy promises)
//   ORIGINS            pages allowed to call the API, comma separated (default: the public site and the apps' own pages)
//   PUBLIC_URL         where this server is reached from outside, for the links in e-mails
//   UNDER14=1          lets children under 14 sign up with a guardian's consent by e-mail (off: everyone confirms being 14 or older)
//   RESEND_API_KEY, MAIL_FROM   e-mail to guardians, needed for UNDER14
//   CONTACT            the operator's e-mail address, shown on the page about deleting an account
//   TERMS_VERSION, PRIVACY_VERSION, TERMS_URL, PRIVACY_URL   what a new player agrees to
//   PROGRESS_FROM      from which day (2027-02-10) players may keep their progress on the server; the policy is announced 30 days ahead
//   NET_MIN            the oldest game-link version still let in (older apps are told to update)
//   DEV_LOGIN=1        lets a device sign in with a made-up id; refused when the server runs in production
//   PORT               default 8787
import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readdirSync, unlinkSync, existsSync, renameSync } from 'node:fs';
import { openDb, backupTo, DB_VERSION } from './db.mjs';
import { accounts, googleVerifier, appleVerifier, keyring } from './auth.mjs';
import { makeMailer } from './mail.mjs';
import { startRelay } from './relay.mjs';
import { PAGE_HEADERS, guardianPage, withdrawPage, notePage, deletePage } from './pages.mjs';

const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const SITE = 'https://hyoungshick.github.io/sudam/';

export function startApp(env = process.env, deps = {}) {
  const prod = !!env.FLY_APP_NAME || env.NODE_ENV === 'production', dev = env.DEV_LOGIN === '1';
  if (prod && dev) throw new Error('DEV_LOGIN must not be set in production');
  const secret = env.SUDAM_SECRET || (dev || deps.test ? 'dev-only-secret' : null);
  if (!secret) throw new Error('SUDAM_SECRET is not set');
  const keys = keyring(secret);
  if (prod && keys.cur.key.length < 32) throw new Error('SUDAM_SECRET is too short (32 characters or more)');
  const googleIds = list(env.GOOGLE_CLIENT_IDS), appleIds = list(env.APPLE_CLIENT_IDS);
  if (prod && !googleIds.length) throw new Error('GOOGLE_CLIENT_IDS is not set');
  const origins = list(env.ORIGINS || 'https://hyoungshick.github.io,https://localhost,capacitor://localhost' + (prod ? '' : ',http://localhost'));
  const now = deps.now || (() => Date.now());
  // the policy that lets progress be kept (privacy.html, 1. 다) takes effect on its day, and with it the feature
  const PROGRESS_FROM = env.PROGRESS_FROM || '2027-02-10', progressOpen = () => now() >= Date.parse(PROGRESS_FROM + 'T00:00:00+09:00');
  const legal = { terms: env.TERMS_VERSION || '2026-12-16', get privacy() { return env.PRIVACY_VERSION || (progressOpen() ? PROGRESS_FROM : '2026-12-16'); }, termsUrl: env.TERMS_URL || SITE + 'terms.html', privacyUrl: env.PRIVACY_URL || SITE + 'privacy.html' };
  const mail = deps.mail || makeMailer(env, { dev: dev || !!deps.test });
  const db = deps.db || openDb(env.SUDAM_DB);
  const under14 = env.UNDER14 === '1' && mail.ready;
  const acc = accounts(db, { keys, now, mail, legal, under14, publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, '') });
  const verifiers = { google: deps.verify || googleVerifier({ clientIds: googleIds, fetchKeys: deps.fetchKeys, now }), ...(appleIds.length ? { apple: appleVerifier({ clientIds: appleIds, fetchKeys: deps.fetchAppleKeys, now }) } : {}) };
  const netMin = +env.NET_MIN || 2;

  // short-lived things kept in memory: tickets for the game link, nonces for sign-in, and counters for the rate limits
  const tickets = new Map(), nonces = new Map(), hits = new Map();
  const trim = (m, max) => { if (m.size > max) { const t = now(); for (const [k, v] of m) if ((v.until || v.at + v.ms) < t) m.delete(k); if (m.size > max) m.clear(); } };
  // a ticket lets a signed-in device open its game link once, within a minute (so no session key ever rides in an address)
  const ticketFor = (id) => { const t = randomBytes(18).toString('base64url'); tickets.set(t, { id, until: now() + 60000 }); trim(tickets, 5000); return t; };
  const useTicket = (t) => { const v = tickets.get(t); if (!v) return 0; tickets.delete(t); return v.until >= now() && !acc.canPlay(v.id) ? v.id : 0; };
  // a nonce ties a sign-in token to one request made here, so a token caught elsewhere cannot be replayed
  const newNonce = () => { const n = randomBytes(18).toString('base64url'); nonces.set(n, { until: now() + 30 * 60000 }); trim(nonces, 50000); return n; };
  const useNonce = (n) => { const v = n && nonces.get(n); if (!v) return false; nonces.delete(n); return v.until >= now(); };
  // at most max calls of one kind from one source within ms
  const over = (kind, who, max, ms = 60000) => { const k = kind + '|' + who, t = now(), h = hits.get(k) || { n: 0, at: t, ms }; if (t - h.at > ms) { h.n = 0; h.at = t; } h.n++; hits.set(k, h); trim(hits, 50000); return h.n > max; };

  const okOrigin = (o) => !!o && (origins.includes(o) || dev && /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(o));
  const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', ...(prod ? { 'strict-transport-security': 'max-age=31536000' } : {}) };
  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin || '', url = URL.parse(req.url, 'http://x') || new URL('http://x/none'), path = url.pathname; // (an address such as '//' is no address)
    // behind Fly's proxy the caller's address comes in a header only the proxy can set
    const ip = ipOf(req);
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...SAFE, ...(okOrigin(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}) }); res.end(JSON.stringify(body)); };
    const html = (code, body) => { res.writeHead(code, { ...PAGE_HEADERS, ...(prod ? { 'strict-transport-security': 'max-age=31536000' } : {}) }); res.end(body); };
    const readBody = async (max = 8192) => { const chunks = []; let len = 0; for await (const c of req) { const b = Buffer.isBuffer(c) ? c : Buffer.from(c); len += b.length; if (len > max) throw new Error('big'); chunks.push(b); } return Buffer.concat(chunks).toString('utf8'); };
    try {
      if (over('all', ip, 300)) return send(429, { error: 'slow' });
      // ---- pages a guardian (or anyone) opens in a browser
      if (path === '/guardian' || path === '/guardian/withdraw' || path === '/delete') {
        if (path === '/delete') return html(200, deletePage({ contact: env.CONTACT || '' }));
        const withdraw = path === '/guardian/withdraw', gone = () => html(404, notePage('쓸 수 없는 주소입니다', '이미 처리되었거나 기한이 지난 주소입니다.', 'This link was already used or has run out.'));
        if (req.method === 'GET') {
          const t = url.searchParams.get('t') || '';
          if (withdraw) return acc.guardianWithdrawAsk(t) ? html(200, withdrawPage({ token: t })) : gone();
          const ask = acc.guardianAsk(t); return ask ? html(200, guardianPage({ token: t, until: ask.until, legal })) : gone();
        }
        if (req.method !== 'POST' || over('guardian', ip, 20, 3600000)) return html(429, notePage('잠시 뒤에 다시 해 주세요', '요청이 너무 많습니다.', 'Too many requests.'));
        let f; try { f = new URLSearchParams(await readBody()); } catch (_) { return gone(); }
        if (withdraw) { const r = acc.guardianWithdraw(f.get('t')); return r.ok ? html(200, notePage('동의를 철회했습니다', '아동의 계정과 법정대리인의 정보를 모두 지웠습니다.', 'Consent withdrawn. The account and your details are erased.')) : gone(); }
        const t = f.get('t') || '', ask = acc.guardianAsk(t); if (!ask) return gone();
        if (f.get('do') === 'refuse') { await acc.guardianAnswer(t, { agree: false }, ip); return html(200, notePage('동의하지 않으셨습니다', '가입 신청과 이 전자우편 주소를 지웠습니다.', 'You refused. The sign-up request and this address are erased.')); }
        if (f.get('me') !== '1' || f.get('ok') !== '1') return html(400, guardianPage({ token: t, until: ask.until, legal, error: '두 항목에 모두 표시해 주세요. / Please tick both boxes.' }));
        const r = await acc.guardianAnswer(t, { agree: true, name: f.get('name') }, ip);
        if (r.error === 'name') return html(400, guardianPage({ token: t, until: ask.until, legal, error: '성명을 적어 주세요. / Please enter your name.' }));
        return r.ok ? html(200, notePage('동의가 확인되었습니다', '아동이 게임에서 별명을 정하면 온라인 대국을 시작할 수 있습니다. 철회 방법은 방금 보낸 확인 편지에 있습니다.', 'Consent recorded. The confirmation e-mail tells how to take it back.')) : gone();
      }
      // ---- the API the game calls
      if (req.method === 'OPTIONS') { res.writeHead(okOrigin(origin) ? 204 : 403, okOrigin(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,DELETE', 'access-control-allow-headers': 'authorization,content-type', 'access-control-max-age': '600', vary: 'Origin' } : {}); res.end(); return; }
      if (origin && !okOrigin(origin)) return send(403, { error: 'origin' });
      let body = {};
      if (req.method === 'POST') { try { const raw = await readBody(path === '/me/progress' ? 65536 : 8192); body = raw ? JSON.parse(raw) : {}; if (!body || typeof body !== 'object') throw new Error('form'); } catch (_) { return send(400, { error: 'form' }); } }
      const route = req.method + ' ' + path;
      if (route === 'GET /config') return send(200, { v: 2, net: { min: netMin }, googleClientId: googleIds[0] || null, apple: !!verifiers.apple, dev, guardian: under14, progress: progressOpen(), legal });
      if (route === 'GET /health') return send(200, { ok: true, db: DB_VERSION });
      if (route === 'POST /auth/nonce') { if (over('nonce', ip, 30)) return send(429, { error: 'slow' }); return send(200, { nonce: newNonce() }); }
      if (route === 'POST /auth/google' || route === 'POST /auth/apple') {
        const provider = path.slice(6), verify = verifiers[provider]; if (!verify) return send(404, { error: 'none' });
        if (over('auth', ip, 20)) return send(429, { error: 'slow' });
        let who; try { who = await verify(body.idToken); } catch (e) { return send(401, { error: 'token', why: e.message }); }
        // the token must carry a nonce handed out here (Apple's kit on iOS puts the nonce's SHA-256 in the token instead, which is taken too)
        if (!useNonce(body.nonce) || who.nonce !== body.nonce && who.nonce !== createHash('sha256').update(String(body.nonce)).digest('hex')) return send(401, { error: 'token', why: 'nonce' });
        const r = acc.signIn(provider, who.sub, { device: body.device, platform: body.platform, ip }); return send(r.error ? 403 : 200, r);
      }
      if (route === 'POST /auth/dev') { if (!dev) return send(404, { error: 'none' }); if (!/^[a-z0-9-]{3,40}$/.test(body.id || '')) return send(400, { error: 'form' }); const r = acc.signIn('dev', body.id, { device: 'dev', platform: body.platform, ip }); return send(r.error ? 403 : 200, r); }
      if (route === 'POST /auth/refresh') { if (over('refresh', ip, 60)) return send(429, { error: 'slow' }); const r = acc.refresh(body.refresh, ip); return send(r.error ? 401 : 200, r); }
      const key = (/^Bearer (.+)$/.exec(req.headers.authorization || '') || [])[1], me = key ? acc.who(key) : null;
      if (!me) return send(401, { error: 'login' });
      const { sid, ...player } = me;
      if (over('me', me.id, 120)) return send(429, { error: 'slow' });
      if (route === 'GET /me') return send(200, { player });
      if (route === 'POST /auth/logout') { acc.signOut(sid, me.id); return send(200, { ok: true }); }
      if (route === 'POST /auth/logout-others') { acc.signOutOthers(me.id, sid); return send(200, { ok: true, sessions: acc.sessions(me.id, sid) }); }
      if (route === 'GET /me/sessions') return send(200, { sessions: acc.sessions(me.id, sid) });
      if (req.method === 'DELETE' && /^\/me\/sessions\/\d+$/.test(path)) { acc.endSession(me.id, +path.slice(13)); return send(200, { sessions: acc.sessions(me.id, sid) }); }
      if (route === 'POST /me/consent') { if (over('consent', me.id, 10, 3600000)) return send(429, { error: 'slow' }); const r = await acc.consent(me.id, body, ip); return send(r.error ? 409 : 200, r); }
      if (route === 'POST /me/guardian/resend') { const r = await acc.guardianResend(me.id); return send(r.error ? 409 : 200, r); }
      if (route === 'POST /me/nick') { if (over('nick', me.id, 20, 3600000)) return send(429, { error: 'slow' }); const r = acc.setNick(me.id, body.nick); return send(r.error ? 409 : 200, r); }
      if (route === 'DELETE /me') return send(200, acc.remove(me.id, ip));
      if (path === '/me/progress' || path === '/me/progress/on') {
        if (over('progress', me.id, 60)) return send(429, { error: 'slow' });
        if (route === 'DELETE /me/progress') return send(200, acc.progressOff(me.id));
        if (!progressOpen()) return send(409, { error: 'soon' });
        if (acc.canPlay(me.id)) return send(409, { error: acc.canPlay(me.id) });
        const r = route === 'POST /me/progress/on' ? acc.progressOn(me.id) : route === 'GET /me/progress' ? acc.progress(me.id, +url.searchParams.get('v') || 0, +url.searchParams.get('g') || 0) : route === 'POST /me/progress' ? acc.saveProgress(me.id, body) : null;
        return r ? send(r.error ? 409 : 200, r) : send(404, { error: 'none' });
      }
      if (route === 'POST /me/restore') { const r = acc.restore(me.id); return send(r.error ? 409 : 200, r); }
      if (route === 'GET /me/export') { if (over('export', me.id, 5, 3600000)) return send(429, { error: 'slow' }); return send(200, acc.export(me.id)); }
      if (route === 'GET /rooms') { if (over('rooms', me.id, 60)) return send(429, { error: 'slow' }); return send(200, { rooms: relay.openRooms(me.id, +url.searchParams.get('v') || 0), ...relay.counts() }); }
      if (route === 'GET /me/games') { if (over('games', me.id, 30)) return send(429, { error: 'slow' }); return send(200, { games: acc.games(me.id, 30), record: acc.record(me.id) }); }
      if (route === 'POST /ticket') { const why = acc.canPlay(me.id); if (why) return send(409, { error: why }); if (over('ticket', me.id, 30)) return send(429, { error: 'slow' }); return send(200, { ticket: ticketFor(me.id) }); }
      return send(404, { error: 'none' });
    } catch (e) { console.error(e); return send(500, { error: 'server' }); }
  });
  const ipOf = (req) => (env.FLY_APP_NAME || env.TRUST_PROXY === 'fly') && req.headers['fly-client-ip'] || req.socket.remoteAddress || '';
  const relay = startRelay({ server, path: '/play', ticket: useTicket, minV: netMin, ipOf, ratingOf: (id) => acc.rating(id), now, onStart: (kind, a, b, at) => acc.gameStart(kind, a, b, at), onEnd: (id, result, how, extra) => acc.gameEnd(id, result, how, extra), suspect: (id) => acc.suspect(id), nameOf: (id) => { const p = acc.view(id); return p ? p.nick : null; } });
  // housekeeping once a minute; a copy of the database once a day
  let lastBackup = '', backupAt = 0;
  const backup = () => {
    const dir = env.BACKUP_DIR, day = new Date(now()).toISOString().slice(0, 10); if (!dir || !env.SUDAM_DB || day === lastBackup || now() < backupAt) return;
    // written beside its place and moved there whole: a copy cut short (the disk full, the server stopped) is never taken
    // for a good one, does not push a good one out, and is made again a little later the same day
    const f = dir + '/sudam-' + day + '.db', part = f + '.part';
    try {
      mkdirSync(dir, { recursive: true });
      for (const n of readdirSync(dir)) if (n.endsWith('.part')) unlinkSync(dir + '/' + n);
      if (!existsSync(f)) { backupTo(db, part); renameSync(part, f); }
      const old = readdirSync(dir).filter((n) => /^sudam-\d{4}-\d\d-\d\d\.db$/.test(n)).sort().slice(0, -3); for (const n of old) unlinkSync(dir + '/' + n);
      lastBackup = day;
    } catch (e) { console.error('backup', e.message); backupAt = now() + 10 * 60000; try { unlinkSync(part); } catch (_) { /* none */ } }
  };
  const tick = () => { try { acc.sweep(); } catch (e) { console.error('sweep', e); } backup(); }; // (the one failing must not keep the other from its turn)
  const timer = setInterval(tick, 60000); timer.unref();
  return { server, relay, db, acc, mail, tick, listen: (port) => new Promise((r) => server.listen(port, () => r(server.address().port))), close: () => new Promise((r) => { clearInterval(timer); for (const c of relay.clients) c.terminate(); relay.close(); server.close(() => r()); server.closeAllConnections(); }) };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const app = startApp(); const port = await app.listen(+process.env.PORT || 8787); app.tick();
  console.log('sudam server on ' + port + (process.env.DEV_LOGIN === '1' ? ' (dev sign-in on)' : '') + (process.env.UNDER14 === '1' ? (app.mail.ready ? ' (under 14 with a guardian)' : ' (UNDER14 is set but there is no mail: 14 and over only)') : ' (14 and over only)'));
  // told to stop (a new version is being put up): take no new games, let the ones being played finish (a game is three
  // minutes; Fly waits five), then go
  let stopping = false;
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { if (stopping) return; stopping = true; console.log('stopping: waiting for ' + app.relay.playing() + ' games'); await app.relay.drain(240000); await app.close(); process.exit(0); });
  // one bad request must not take every game down with it
  process.on('uncaughtException', (e) => console.error('uncaught', e)); process.on('unhandledRejection', (e) => console.error('unhandled', e));
}
