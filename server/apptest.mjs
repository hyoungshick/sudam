// Checks accounts end to end without a browser, Google or a mail service: sign-in tokens are signed here with a key
// made for the test (the server is told to take it for Google's), time is a number the test moves, and letters land in
// a list. Covers sign-in and its refusals, session keys, consent, the guardian's consent, leaving, sanctions, the
// change of secrets, and the signed-in relay. Run by CI.
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { startApp } from './app.mjs';
import { nickProblem, T } from './auth.mjs';
import { openDb } from './db.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (claims, key = privateKey, head = { alg: 'RS256', kid: 'k1' }) => { const d = b(head) + '.' + b(claims); return d + '.' + createSign('RSA-SHA256').update(d).sign(key).toString('base64url'); };
let clock = 1_800_000_000_000; const now = () => clock, MIN = 60000, DAY = 86400000;
const outbox = [], mail = { ready: true, async send(m) { outbox.push(m); return true; } };
const db = openDb(':memory:'), ENV = { PROGRESS_FROM: '2999-01-01', GOOGLE_CLIENT_IDS: 'web-client,android-client,ios-client', SUDAM_SECRET: 'test-secret', ORIGINS: 'https://site.example' };
const app = startApp({ ...ENV, UNDER14: '1' }, { test: true, now, db, mail, fetchKeys: async () => ({ keys: [jwk], ttl: 3600000 }) });
const port = await app.listen(0), base = 'http://localhost:' + port;
// every call moves the clock four seconds on, so the rate limits (per minute) do not trip by accident
const call = async (method, path, body, token, origin = 'https://site.example') => { clock += 4000; const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), origin }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json()) }; };
const page = async (method, path, form) => { clock += 4000; const r = await fetch(base + path, { method, headers: form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}, body: form ? new URLSearchParams(form).toString() : undefined }); return { status: r.status, csp: r.headers.get('content-security-policy'), text: await r.text() }; };
const claims = (sub, more = {}) => ({ iss: 'https://accounts.google.com', aud: 'web-client', sub, exp: Math.floor(clock / 1000) + 600, ...more });
const nonce = async () => (await call('POST', '/auth/nonce', {})).nonce;
const signIn = async (sub, more = {}, extra = {}) => { const n = await nonce(); return call('POST', '/auth/google', { idToken: idToken(claims(sub, { nonce: n, ...more })), nonce: n, platform: 'web', device: 'test', ...extra }); };
const agree = (tok, more = {}) => call('POST', '/me/consent', { terms: '2026-12-16', privacy: '2026-12-16', age: 'over14', ...more }, tok);
const join = async (sub, nick) => { const s = await signIn(sub); assert.equal(s.status, 200, sub); if (s.player.state === 'consent') await agree(s.access); if (nick) assert.equal((await call('POST', '/me/nick', { nick }, s.access)).player.nick, nick); return s; };
const me = async (tok) => (await call('GET', '/me', null, tok)).player;

// ---- names
assert.equal(nickProblem('가'), 'length'); assert.equal(nickProblem('수담admin'), 'banned'); assert.equal(nickProblem('a b'), 'chars'); assert.equal(nickProblem('바둑왕_7'), '');

// ---- tokens that must be refused
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
for (const [why, make] of [['signature', (n) => idToken(claims('u1', { nonce: n }), other.privateKey)], ['audience', (n) => idToken(claims('u1', { nonce: n, aud: 'someone-else' }))],
  ['issuer', (n) => idToken(claims('u1', { nonce: n, iss: 'https://evil.example' }))], ['expired', (n) => idToken(claims('u1', { nonce: n, exp: Math.floor(clock / 1000) - 3600 }))],
  ['alg', (n) => b({ alg: 'none', kid: 'k1' }) + '.' + b(claims('u1', { nonce: n })) + '.'], ['form', () => 'not-a-token'],
  ['nonce', () => idToken(claims('u1', { nonce: 'made-up' }))], ['nonce', () => idToken(claims('u1'))]]) {
  const n = await nonce(), r = await call('POST', '/auth/google', { idToken: make(n), nonce: n }); assert.equal(r.status, 401, why); assert.equal(r.why, why);
}
{ // a nonce works once, and not after half an hour
  const n = await nonce(), tok = idToken(claims('u1', { nonce: n }));
  assert.equal((await call('POST', '/auth/google', { idToken: tok, nonce: n })).status, 200); assert.equal((await call('POST', '/auth/google', { idToken: tok, nonce: n })).why, 'nonce');
  const n2 = await nonce(); clock += 31 * MIN; assert.equal((await call('POST', '/auth/google', { idToken: idToken(claims('u1', { nonce: n2 })), nonce: n2 })).why, 'nonce');
}
assert.equal((await call('POST', '/auth/dev', { id: 'abc' })).status, 404); // no made-up sign-in unless switched on
assert.equal((await call('POST', '/auth/apple', { idToken: 'x' })).status, 404); // nor Apple until its ids are set

// ---- a new player: consent first, then a name
const a = await signIn('user-a'); assert.equal(a.status, 200); assert.equal(a.cors, 'https://site.example'); assert.equal(a.player.state, 'consent'); assert.ok(a.access && a.refresh && a.accessFor === 1800);
assert.equal((await call('POST', '/ticket', {}, a.access)).error, 'consent'); assert.equal((await call('POST', '/me/nick', { nick: '초단기사' }, a.access)).error, 'consent');
assert.equal((await agree(a.access, { terms: 'old' })).error, 'version'); assert.equal((await agree(a.access, { age: '' })).error, 'age');
assert.equal((await agree(a.access)).player.state, 'nick');
assert.deepEqual(db.prepare('SELECT kind, version FROM consents WHERE player = ? ORDER BY id').all(a.player.id).map((c) => c.kind + '=' + c.version), ['terms=2026-12-16', 'privacy=2026-12-16', 'age=over14']);
assert.equal((await call('GET', '/me')).status, 401); assert.equal((await call('GET', '/me', null, 'wrong')).status, 401);
assert.equal((await call('POST', '/ticket', {}, a.access)).error, 'nick');
assert.equal((await call('POST', '/me/nick', { nick: '초단기사' }, a.access)).player.state, 'ok');
const bb = await join('user-b');
assert.equal((await call('POST', '/me/nick', { nick: '초단기사' }, bb.access)).error, 'taken'); assert.equal((await call('POST', '/me/nick', { nick: 'x' }, bb.access)).error, 'length');
assert.equal((await call('POST', '/me/nick', { nick: 'Stone9' }, bb.access)).player.nick, 'Stone9'); assert.equal((await call('POST', '/me/nick', { nick: 'stone9' }, a.access)).error, 'taken');
assert.equal((await call('POST', '/me/nick', { nick: '이단기사' }, a.access)).player.nick, '이단기사'); // one change at once
// a name whose letters are cut in two by the network arrives whole, and the limit on a body counts bytes
{
  const { request } = await import('node:http');
  const pieces = (token, buf, cut) => new Promise((ok, no) => { clock += 4000; const r = request(base + '/me/nick', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, origin: 'https://site.example', 'content-length': buf.length } }, (res) => { let t = ''; res.setEncoding('utf8'); res.on('data', (c) => { t += c; }); res.on('end', () => ok({ status: res.statusCode, ...JSON.parse(t) })); }); r.on('error', no); r.setNoDelay(true); r.write(buf.subarray(0, cut)); setTimeout(() => r.end(buf.subarray(cut)), 60); });
  const c = await join('split-letters'), buf = Buffer.from(JSON.stringify({ nick: '한글이름' })), cut = buf.indexOf(Buffer.from('글')) + 1;
  assert.equal((await pieces(c.access, buf, cut)).player?.nick, '한글이름');
  assert.equal((await call('POST', '/me/nick', { nick: '가'.repeat(3000) }, c.access)).error, 'form'); // 9,000 bytes in 3,000 letters
}
assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, a.access)).error, 'soon');

// ---- session keys: the short one runs out, the long one buys a new pair and is itself replaced
clock += 25 * MIN; assert.equal((await call('GET', '/me', null, a.access)).status, 200); clock += 6 * MIN; assert.equal((await call('GET', '/me', null, a.access)).status, 401); // good for half an hour
const r1 = await call('POST', '/auth/refresh', { refresh: a.refresh }); assert.equal(r1.status, 200); assert.notEqual(r1.refresh, a.refresh); assert.equal((await me(r1.access)).nick, '이단기사');
clock += 3 * MIN; const r1b = await call('POST', '/auth/refresh', { refresh: a.refresh }); assert.equal(r1b.status, 200); // the reply was lost (a tunnel) and the device asks again minutes later: the very same pair
assert.equal(r1b.refresh, r1.refresh); assert.equal(r1b.access, r1.access); assert.equal((await me(r1.access)).id, a.player.id);
clock += 3 * MIN; // the old long key turns up again later than that: it was copied, and that device is signed out
assert.equal((await call('POST', '/auth/refresh', { refresh: a.refresh })).status, 401); assert.equal((await call('POST', '/auth/refresh', { refresh: r1b.refresh })).status, 401);
assert.equal((await call('GET', '/me', null, r1b.access)).status, 401); assert.ok(app.acc.log(a.player.id).some((l) => l.what === 'session.reuse'));
assert.equal((await call('POST', '/auth/refresh', { refresh: 'nonsense' })).status, 401);
// devices: the same account on a phone and on the web, the others signed out from one of them
const a2 = await signIn('user-a', { aud: 'android-client' }, { platform: 'android', device: 'Pixel' }), a3 = await signIn('user-a', { aud: 'ios-client' }, { platform: 'ios', device: 'iPhone' });
assert.equal(a2.player.id, a.player.id); assert.equal(a2.player.state, 'ok');
const ss = (await call('GET', '/me/sessions', null, a3.access)).sessions; assert.deepEqual(ss.map((s) => s.platform).sort(), ['android', 'ios']); assert.equal(ss.find((s) => s.here).platform, 'ios');
assert.equal((await call('POST', '/auth/logout-others', {}, a3.access)).sessions.length, 1); assert.equal((await call('GET', '/me', null, a2.access)).status, 401);
clock += 29 * DAY; const r3 = await call('POST', '/auth/refresh', { refresh: a3.refresh }); assert.equal(r3.status, 200); // used within 30 days: lives on
clock += 31 * DAY; assert.equal((await call('POST', '/auth/refresh', { refresh: r3.refresh })).status, 401); // left alone for 31: gone
const a4 = await signIn('user-a'); assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, a4.access)).player.nick, '삼단기사'); // and 30 days since the last name change

// ---- under 14: a guardian is asked by e-mail, and nothing works until the answer
const c = await signIn('child-c');
assert.equal((await agree(c.access, { age: 'under14' })).error, 'email'); assert.equal((await agree(c.access, { age: 'under14', guardianEmail: 'not an address' })).error, 'email');
const c1 = await agree(c.access, { age: 'under14', guardianEmail: 'parent@example.com' }); assert.equal(c1.player.state, 'guardian'); assert.equal(c1.player.guardian.email, 'p***@e***.com'); assert.ok(c1.player.minor);
assert.equal(outbox.length, 1); assert.equal(outbox[0].to, 'parent@example.com'); const link = /\/guardian\?t=([\w-]+)/.exec(outbox[0].text)[1];
assert.equal((await call('POST', '/ticket', {}, c.access)).error, 'guardian'); assert.equal((await call('POST', '/me/nick', { nick: '꼬마기사' }, c.access)).error, 'guardian');
assert.equal((await call('POST', '/me/guardian/resend', {}, c.access)).error, 'soon'); clock += 11 * MIN;
assert.equal((await call('POST', '/me/guardian/resend', {}, c.access)).status, 200); assert.equal(outbox.length, 2); const link2 = /\/guardian\?t=([\w-]+)/.exec(outbox[1].text)[1];
assert.equal((await page('GET', '/guardian?t=' + link)).status, 404); // the first link died with the second letter
const gp = await page('GET', '/guardian?t=' + link2); assert.equal(gp.status, 200); assert.ok(gp.text.includes('법정대리인 동의')); assert.ok(gp.csp.includes("default-src 'none'"));
assert.equal((await page('POST', '/guardian', { t: link2, do: 'agree', name: '김보호', me: '1' })).status, 400); // both boxes
assert.equal((await page('POST', '/guardian', { t: link2, do: 'agree', name: '', me: '1', ok: '1' })).status, 400); // and a name
assert.equal((await me(c.access)).state, 'guardian');
assert.equal((await page('POST', '/guardian', { t: link2, do: 'agree', name: '김보호', me: '1', ok: '1' })).status, 200);
assert.equal((await me(c.access)).state, 'nick'); assert.equal((await page('GET', '/guardian?t=' + link2)).status, 404);
assert.equal((await call('POST', '/me/nick', { nick: '꼬마기사' }, c.access)).player.state, 'ok');
const grow = db.prepare('SELECT * FROM guardians WHERE player = ?').get(c.player.id); assert.ok(!grow.email.includes('parent') && !grow.name.includes('김보호') && grow.consented_at && !grow.token);
assert.ok(db.prepare("SELECT 1 FROM consents WHERE player = ? AND kind = 'guardian'").get(c.player.id));
const ex = await call('GET', '/me/export', null, c.access); assert.equal(ex.guardian.email, 'parent@example.com'); assert.equal(ex.guardian.name, '김보호'); assert.equal(ex.consents.length, 4); assert.ok(!JSON.stringify(ex).includes('child-c'));
// the guardian takes the consent back: everything goes at once
assert.equal(outbox.length, 3); const wlink = /\/guardian\/withdraw\?t=([\w-]+)/.exec(outbox[2].text)[1];
assert.equal((await page('GET', '/guardian/withdraw?t=' + wlink)).status, 200); assert.equal((await page('POST', '/guardian/withdraw', { t: wlink })).status, 200);
assert.equal((await call('GET', '/me', null, c.access)).status, 401); assert.equal(db.prepare('SELECT COUNT(*) n FROM guardians').get().n, 0); assert.equal(db.prepare('SELECT COUNT(*) n FROM consents WHERE player = ?').get(c.player.id).n, 0);
assert.equal((await page('POST', '/guardian/withdraw', { t: wlink })).status, 404);
// the guardian refuses: the request and the address go, and the child may ask again
const d = await signIn('child-d'); await agree(d.access, { age: 'under14', guardianEmail: 'mum@example.org' }); const dl = /\/guardian\?t=([\w-]+)/.exec(outbox.at(-1).text)[1];
assert.equal((await page('POST', '/guardian', { t: dl, do: 'refuse' })).status, 200); assert.equal((await call('GET', '/me', null, d.access)).status, 401);
assert.equal((await signIn('child-d')).player.state, 'consent');
// no answer in five days: the same
const e = await signIn('child-e'); await agree(e.access, { age: 'under14', guardianEmail: 'dad@example.org' }); clock += T.guardian + MIN; app.tick();
assert.equal((await call('POST', '/auth/refresh', { refresh: e.refresh })).status, 401); assert.equal(db.prepare('SELECT COUNT(*) n FROM guardians').get().n, 0);
{ // with no mail service the server takes no one under 14
  const f = (await signIn('child-f')).player.id, ask = { terms: '2026-12-16', privacy: '2026-12-16', age: 'under14', guardianEmail: 'x@example.org' };
  for (const env of [{ ...ENV, UNDER14: '1' }, ENV]) { // switched on but no mail; and not switched on (the default: 14 and over only)
    const app2 = startApp(env, { test: true, now, db, mail: env.UNDER14 ? { ready: false } : mail, fetchKeys: async () => ({ keys: [jwk], ttl: 3600000 }) });
    assert.equal((await app2.acc.consent(f, ask)).error, 'guardian_off'); await app2.close();
  }
  app.acc.erase(f, 'under 14'); assert.equal(app.acc.view(f), null); assert.equal((await signIn('child-f')).status, 200); // found to be under 14: gone at once, no wait
}

// ---- leaving: a week to think again, then gone, then a month before the same sign-in may join anew
const a5 = await signIn('user-a'); const left = await call('DELETE', '/me', null, a5.access); assert.equal(left.player.state, 'leaving'); assert.ok(left.player.deleteAt > clock + 6 * DAY);
assert.equal((await call('POST', '/ticket', {}, a5.access)).error, 'leaving'); assert.equal((await call('POST', '/me/restore', {}, a5.access)).player.state, 'ok');
await call('DELETE', '/me', null, a5.access); clock += 6 * DAY; app.tick(); assert.equal((await signIn('user-a')).player.state, 'leaving');
clock += DAY + MIN; app.tick();
const gone = db.prepare('SELECT * FROM players WHERE id = ?').get(a.player.id); assert.equal(gone.nick, null); assert.equal(gone.status, 'gone'); assert.ok(gone.deleted_at);
assert.equal(db.prepare('SELECT COUNT(*) n FROM identities WHERE player = ?').get(a.player.id).n, 0); assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE player = ?').get(a.player.id).n, 0);
const wait = await signIn('user-a'); assert.equal(wait.status, 403); assert.equal(wait.error, 'wait'); assert.ok(wait.until > clock + 29 * DAY);
clock += 30 * DAY + MIN; app.tick(); const anew = await join('user-a', '삼단기사'); assert.notEqual(anew.player.id, a.player.id); // a new account, and the name was free again
// one that never finished signing up goes at once, with no wait
const g = await signIn('user-g'); assert.equal((await call('DELETE', '/me', null, g.access)).gone, true); assert.equal((await signIn('user-g')).status, 200);

// ---- sanctions
const b2 = await signIn('user-b'); app.acc.suspend(bb.player.id, 3, 'testing'); let pb = await me(b2.access); assert.equal(pb.state, 'suspended'); assert.equal(pb.why, 'testing');
assert.equal((await call('POST', '/ticket', {}, b2.access)).error, 'suspended'); clock += 3 * DAY + MIN; const b3 = await signIn('user-b'); assert.equal(b3.player.state, 'ok');
app.acc.forceRename(bb.player.id, 'rude'); pb = await me(b3.access); assert.equal(pb.state, 'nick'); assert.ok(pb.renamed); assert.equal((await call('POST', '/me/nick', { nick: 'Stone10' }, b3.access)).player.state, 'ok');
const h = await join('user-h', '나쁜손'); app.acc.ban(h.player.id, 'cheating'); assert.equal((await call('GET', '/me', null, h.access)).status, 401); clock += 400 * DAY; assert.equal((await signIn('user-h')).error, 'banned');

// ---- what is stored: no outside id in the clear, no session key in the clear
assert.ok(db.prepare('SELECT * FROM identities').all().every((r) => !/user-|child-/.test(r.hash) && /^k1\$[0-9a-f]{64}$/.test(r.hash)));
assert.ok(db.prepare('SELECT * FROM sessions').all().every((s) => s.refresh.length === 64 && s.access.length === 64));
assert.ok(db.prepare('SELECT * FROM audit').all().every((l) => !l.ip || /^[0-9a-f]{24}$/.test(l.ip)));
// ---- the secret is changed: old records still open, and move to the new secret when next used
{
  const j = await signIn('child-j'); await agree(j.access, { age: 'under14', guardianEmail: 'kin@example.org' });
  const app3 = startApp({ ...ENV, SUDAM_SECRET: 'k2:another-long-secret,k1:test-secret' }, { test: true, now, db, mail, fetchKeys: async () => ({ keys: [jwk], ttl: 3600000 }) });
  const k = await join('user-k', '열쇠지기'), r = app3.acc.signIn('google', 'user-k', {}); assert.equal(r.player.id, k.player.id); assert.ok(db.prepare('SELECT hash FROM identities WHERE player = ?').get(k.player.id).hash.startsWith('k2$'));
  assert.equal(app3.acc.view(j.player.id).guardian.email, 'k***@e***.org'); await app3.close();
}
// ---- in production: no made-up sign-in, no short secret, no missing client ids
assert.throws(() => startApp({ FLY_APP_NAME: 'x', DEV_LOGIN: '1' }), /DEV_LOGIN/); assert.throws(() => startApp({ FLY_APP_NAME: 'x', SUDAM_SECRET: 'short', GOOGLE_CLIENT_IDS: 'a' }), /short/); assert.throws(() => startApp({ FLY_APP_NAME: 'x', SUDAM_SECRET: 'x'.repeat(40) }), /GOOGLE/);
// ---- too many calls are slowed, and another site may not call
{ let last; for (let i = 0; i < 31; i++) { clock -= 4000; last = await call('POST', '/auth/nonce', {}); } assert.equal(last.status, 429); clock += 2 * MIN; }
assert.equal((await call('GET', '/config', null, null, 'https://evil.example')).status, 403);
const cfg = await call('GET', '/config'); assert.equal(cfg.guardian, true); assert.equal(cfg.net.min, 2); assert.equal(cfg.legal.terms, '2026-12-16');
assert.ok((await page('GET', '/delete')).text.includes('계정 삭제'));

// ---- the relay lets in only ticket holders who may play, once each, not a player against himself, and not an old app
const ws = (q, v = 2) => new Promise((res) => { const w = new WebSocket(`ws://localhost:${port}/play?v=${v}&room=${q}`); w.got = []; w.wait = []; w.onmessage = (ev) => { const m = JSON.parse(ev.data); const f = w.wait.shift(); if (f) f(m); else w.got.push(m); }; w.onopen = () => res(w); });
const next = (w) => new Promise((res) => { if (w.got.length) res(w.got.shift()); else w.wait.push(res); });
const sa = await signIn('user-a'), sb = await signIn('user-b'), tk = async (s) => (await call('POST', '/ticket', {}, s.access)).ticket;
assert.equal((await next(await ws('ROOM9'))).why, 'login');
const ta = await tk(sa), tb = await tk(sb);
const wa = await ws('ROOM9&ticket=' + ta); assert.equal((await next(wa)).s, 'joined');
assert.equal((await next(await ws('ROOM9&ticket=' + ta))).why, 'login'); // a ticket works once
assert.equal((await next(await ws('ROOM9&ticket=' + await tk(sa)))).why, 'self');
assert.equal((await next(await ws('ROOM9&ticket=' + await tk(sb), 1))).why, 'version'); // an app too old for this server
{ const t3 = await tk(sb); app.acc.suspend(bb.player.id, 1, 'x'); assert.equal((await next(await ws('ROOM9&ticket=' + t3))).why, 'login'); app.acc.unsuspend(bb.player.id); } // suspended after the ticket was given
const wb = await ws('ROOM9&pw=0&ticket=' + tb), jb = await next(wb); assert.equal(jb.s, 'joined');
const ra = await next(wa), rb = await next(wb); assert.equal(ra.peer, 'Stone10'); assert.equal(rb.peer, '삼단기사'); assert.equal(ra.role, 'host'); assert.equal(rb.role, 'guest'); // the weak device does not run the game
// open tables, the quick queue, and rated games
{
  const wsq = (q) => new Promise((res) => { const w = new WebSocket(`ws://localhost:${port}/play?v=2&${q}`); w.got = []; w.wait = []; w.onmessage = (ev) => { const m = JSON.parse(ev.data); const f = w.wait.shift(); if (f) f(m); else w.got.push(m); }; w.onopen = () => res(w); });
  const until = async (w, s) => { for (;;) { const m = await next(w); if (m.s === s) return m; } };
  const sa2 = await signIn('user-a'), sb2 = await signIn('user-b'), sk = await join('user-q', '빠른손');
  // a private table never shows; an open one shows to others, with its owner's name and rating
  const priv = await wsq('room=SECRET1&ticket=' + await tk(sa2)); assert.equal((await next(priv)).kind, 'friend');
  assert.equal((await call('GET', '/rooms?v=2', null, sb2.access)).rooms.length, 0);
  const pubA = await wsq('room=TABLE1&pub=1&ticket=' + await tk(sa2)); assert.equal((await next(pubA)).code, 'TABLE1');
  pubA.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); await new Promise((r) => setTimeout(r, 50)); // no game has begun, so none can end: the table stays open
  const listB = (await call('GET', '/rooms?v=2', null, sb2.access)); assert.deepEqual(listB.rooms.map((r) => r.code + ':' + r.nick + ':' + r.r), ['TABLE1:삼단기사:1500']);
  assert.equal((await call('GET', '/rooms?v=2', null, sa2.access)).rooms.length, 0); // not one's own
  assert.equal((await call('GET', '/rooms?v=1', null, sb2.access)).rooms.length, 0); // nor for another version
  // an open game is played and reported, but does not count for the rating
  const tb = await wsq('room=TABLE1&pub=1&ticket=' + await tk(sb2)); const rdy = await until(tb, 'ready'); assert.equal(rdy.kind, 'open'); assert.equal(rdy.peerRating.r, 1500);
  const ra0 = await until(pubA, 'ready'), [hostW, guestW] = ra0.role === 'host' ? [pubA, tb] : [tb, pubA];
  clock += 30000; hostW.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); guestW.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); await new Promise((r) => setTimeout(r, 80));
  let g = db.prepare('SELECT * FROM games ORDER BY id DESC').get(); assert.equal(g.kind, 'open'); assert.equal(g.result, 'a'); assert.equal(g.rated, 0);
  for (const w of [priv, pubA, tb]) w.close();
  // the quick queue: alone, one waits (and is not listed); the next player of like strength is paired at once
  const qB = await wsq('room=QUICK&quick=1&ticket=' + await tk(sb2)); const jb2 = await next(qB); assert.equal(jb2.kind, 'quick');
  assert.equal((await call('GET', '/rooms?v=2', null, sk.access)).rooms.length, 0); assert.equal((await call('GET', '/rooms?v=2', null, sk.access)).waiting, 1);
  const qK = await wsq('room=QUICK&quick=1&ticket=' + await tk(sk)); assert.equal((await next(qK)).code, jb2.code);
  const rK = await until(qK, 'ready'), rB = await until(qB, 'ready'); assert.equal(rK.kind, 'quick'); assert.equal(rB.peer, '빠른손');
  const [h2, g2, hostIsB] = rB.role === 'host' ? [qB, qK, true] : [qK, qB, false];
  // both report the host's win, after half a minute: a rated game; each device is told its new rating
  clock += 30000; h2.send(JSON.stringify({ s: 'over', w: 0, how: 'king' })); g2.send(JSON.stringify({ s: 'over', w: 0, how: 'king' }));
  const rtH = await until(h2, 'rating'), rtG = await until(g2, 'rating'); assert.ok(rtH.after > rtH.before && rtG.after < rtG.before); assert.equal(rtH.before, 1500);
  g = db.prepare('SELECT * FROM games ORDER BY id DESC').get(); assert.equal(g.kind, 'quick'); assert.equal(g.rated, 1); assert.equal(g.how, 'king');
  const meB = await me(sb2.access); assert.equal(meB.rating.games, 1); assert.equal(meB.rating.r, hostIsB ? rtH.after : rtG.after);
  const histB = (await call('GET', '/me/games', null, sb2.access)).games; assert.equal(histB[0].result, hostIsB ? 'win' : 'loss'); assert.equal(histB[0].opp, '빠른손'); assert.equal(histB[0].rated, true);
  assert.equal(histB[1].kind, 'open'); assert.equal(histB[1].rated, false);
  const recB = (await call('GET', '/me/games', null, sb2.access)).record; assert.equal(recB.rated.w + recB.rated.l, 1); assert.equal(recB.all.w + recB.all.l, 2);
  h2.close(); g2.close();
  // the same two are not paired again straight away; after twenty seconds they are
  const q1 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sb2)); const j1 = await next(q1);
  const q2 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sk)); const j2 = await next(q2); assert.notEqual(j1.code, j2.code);
  q1.close(); q2.close(); await new Promise((r) => setTimeout(r, 50));
  // two reports that disagree: recorded as disputed, no rating
  const sc = await join('user-c2', '셋째기사');
  const q3 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sc)); await next(q3);
  const q4 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sa2)); await next(q4);
  const r3 = await until(q3, 'ready'); await until(q4, 'ready'); const [h3, g3] = r3.role === 'host' ? [q3, q4] : [q4, q3];
  clock += 30000; h3.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); g3.send(JSON.stringify({ s: 'over', w: 1, how: 'score' })); await new Promise((r) => setTimeout(r, 80));
  g = db.prepare('SELECT * FROM games ORDER BY id DESC').get(); assert.equal(g.result, 'disputed'); assert.equal(g.rated, 0);
  q3.close(); q4.close(); await new Promise((r) => setTimeout(r, 50));
  // two settled players 100 points apart are not paired at once (reach 75); the queue pairs them as the reach grows
  db.prepare('UPDATE players SET rating = 1600, rd = 50, rated_at = ? WHERE id = ?').run(clock, sc.player.id); db.prepare('UPDATE players SET rating = 1700, rd = 50, rated_at = ? WHERE id = ?').run(clock, sk.player.id);
  const q5 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sc)); const j5 = await next(q5);
  const q6 = await wsq('room=QUICK&quick=1&ticket=' + await tk(sk)); const j6 = await next(q6); assert.notEqual(j5.code, j6.code);
  const mv = await until(q6, 'moved'); assert.equal(mv.code, j5.code); const r6 = await until(q6, 'ready'); assert.equal(r6.peerRating.r, 1600); await until(q5, 'ready');
  q5.close(); q6.close(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(db.prepare('SELECT disputes FROM players WHERE id = ?').get(sc.player.id).disputes, 1);
  // the drawing device flags an impossible board: no rating, and it counts against the 판주
  const pair = async (x, y) => { const u = await wsq('room=QUICK&quick=1&ticket=' + await tk(x)); await next(u); const v = await wsq('room=QUICK&quick=1&ticket=' + await tk(y)); await next(v); const ru = await until(u, 'ready'); await until(v, 'ready'); return ru.role === 'host' ? [u, v, x, y] : [v, u, y, x]; };
  const sd = await join('user-d2', '넷째기사'), se = await join('user-e2', '다섯째기사');
  { const [h, gg, hp, gp] = await pair(sd, se);
    gg.send(JSON.stringify({ s: 'flag', why: 'count' })); h.send(JSON.stringify({ s: 'flag', why: 'host-may-not' }));
    clock += 30000; h.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); gg.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); await new Promise((r) => setTimeout(r, 80));
    g = db.prepare('SELECT * FROM games ORDER BY id DESC').get(); assert.equal(g.rated, 0); assert.equal(g.flags, 'count');
    const P = (id) => db.prepare('SELECT host_flags, flags_raised FROM players WHERE id = ?').get(id);
    assert.deepEqual({ ...P(hp.player.id) }, { host_flags: 1, flags_raised: 0 }); assert.deepEqual({ ...P(gp.player.id) }, { host_flags: 0, flags_raised: 1 });
    h.close(); gg.close(); await new Promise((r) => setTimeout(r, 50)); clock += 30000; }
  // whoever was flagged twice is no longer made the 판주 against a trusted player, five times in a row
  db.prepare('UPDATE players SET host_flags = 2 WHERE id = ?').run(sd.player.id); const badS = sd;
  // (a fresh partner each time: the same two are not paired again within twenty seconds)
  let sf;
  for (let i = 0; i < 5; i++) {
    sf = await join('user-f' + i, '기사' + i); db.prepare('UPDATE players SET rating = 1500, rd = 350, rated_at = ? WHERE id IN (?, ?)').run(clock, badS.player.id, sf.player.id);
    const [h, gg, hp] = await pair(badS, sf); assert.equal(hp.player.id, sf.player.id); if (i < 4) { h.close(); gg.close(); await new Promise((r) => setTimeout(r, 30)); clock += 30000; } else { h.close(); gg.close(); await new Promise((r) => setTimeout(r, 30)); }
  }
  sf = await join('user-f9', '기사9'); db.prepare('UPDATE players SET rating = 1500, rd = 350, rated_at = ? WHERE id IN (?, ?)').run(clock, badS.player.id, sf.player.id);
  // and when its report and a trusted player's disagree, the trusted one's stands
  const [h7, g7, hp7] = await pair(badS, sf); clock += 30000;
  h7.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); g7.send(JSON.stringify({ s: 'over', w: 1, how: 'score' })); await new Promise((r) => setTimeout(r, 80));
  g = db.prepare('SELECT * FROM games ORDER BY id DESC').get(); assert.equal(g.result, 'a'); assert.equal(g.how, 'trusted'); assert.equal(g.rated, 1); assert.equal(g.a, hp7.player.id);
  h7.close(); g7.close();
  // one more game at a friend's table: the other is told, and when both have asked the table starts again
  const sx = await join('user-x1', '일번기사'), sy = await join('user-y1', '이번기사');
  const fa = await wsq('room=FRND1&ticket=' + await tk(sx)); await next(fa); const fb = await wsq('room=FRND1&ticket=' + await tk(sy)); await next(fb);
  await until(fa, 'ready'); await until(fb, 'ready'); const nGames = db.prepare("SELECT COUNT(*) n FROM games WHERE kind = 'friend'").get().n;
  clock += 30000; fa.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); fb.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); await new Promise((r) => setTimeout(r, 60));
  fa.send(JSON.stringify({ s: 'again' })); assert.equal((await until(fb, 'again')).s, 'again');
  fb.send(JSON.stringify({ s: 'again' })); const ra2 = await until(fa, 'ready'), rb2 = await until(fb, 'ready'); assert.ok(ra2.seed > 0 && ra2.seed === rb2.seed && ra2.role !== rb2.role);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM games WHERE kind = 'friend'").get().n, nGames + 1);
  fa.close(); assert.equal((await until(fb, 'away')).s, 'away'); fb.close();
}
{ const { reach } = await import('./relay.mjs'); assert.equal(reach(0, 50), 75); assert.equal(reach(10000, 50), 225); assert.equal(reach(0, 200), 112.5); assert.equal(reach(40000, 50), Infinity); }
// a seat the server does not know is said to be gone (the server was restarted: the game is void, nobody lost)
assert.equal((await next(await ws('ROOM9&seat=nonsense'))).why, 'gone');
// about to restart: games being played are waited for, new ones are turned away
assert.ok(app.relay.playing() >= 1); const drained = app.relay.drain(500); await new Promise((r) => setTimeout(r, 30));
assert.equal((await next(await ws('ROOM7&ticket=' + await tk(sa)))).why, 'restart'); await drained;
// a device that comes back after the game ended without it learns that, instead of being left guessing
wb.close(); wa.send(JSON.stringify({ s: 'over' })); await new Promise((r) => setTimeout(r, 50)); assert.equal((await next(await ws('ROOM9&seat=' + jb.seat))).s, 'over'); wa.close();
// sign out
assert.equal((await call('POST', '/auth/logout', {}, sb.access)).ok, true); assert.equal((await call('GET', '/me', null, sb.access)).status, 401); assert.equal((await call('POST', '/auth/refresh', { refresh: sb.refresh })).status, 401);
await app.close(); console.log('accounts ok'); process.exit(0);
