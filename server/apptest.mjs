// Checks sign-in, names, account removal and the signed-in relay without a browser or Google: tokens are signed here
// with a key made for the test, and the server is told to take that key for Google's. Run by CI.
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { startApp } from './app.mjs';
import { nickProblem } from './auth.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (claims, key = privateKey, head = { alg: 'RS256', kid: 'k1' }) => { const d = b(head) + '.' + b(claims); return d + '.' + createSign('RSA-SHA256').update(d).sign(key).toString('base64url'); };
let clock = 1_800_000_000_000; const now = () => clock;
const app = startApp({ GOOGLE_CLIENT_IDS: 'web-client,android-client', SUDAM_SECRET: 'test-secret', ORIGINS: 'https://site.example' }, { test: true, now, fetchKeys: async () => ({ keys: [jwk], ttl: 3600000 }) });
const port = await app.listen(0), base = 'http://localhost:' + port;
const call = async (method, path, body, token, origin = 'https://site.example') => { const r = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}), origin }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, cors: r.headers.get('access-control-allow-origin'), ...(await r.json()) }; };
const good = (sub, more = {}) => idToken({ iss: 'https://accounts.google.com', aud: 'web-client', sub, exp: Math.floor(clock / 1000) + 600, ...more });

// names
assert.equal(nickProblem('가'), 'length'); assert.equal(nickProblem('수담admin'), 'banned'); assert.equal(nickProblem('a b'), 'chars'); assert.equal(nickProblem('바둑왕_7'), '');
// tokens that must be refused
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
for (const [why, tok] of [['signature', idToken({ iss: 'accounts.google.com', aud: 'web-client', sub: 'u1', exp: clock / 1000 + 600 }, other.privateKey)],
  ['audience', good('u1', { aud: 'someone-else' })], ['issuer', good('u1', { iss: 'https://evil.example' })], ['expired', good('u1', { exp: Math.floor(clock / 1000) - 3600 })],
  ['alg', b({ alg: 'none', kid: 'k1' }) + '.' + b({ iss: 'accounts.google.com', aud: 'web-client', sub: 'u1', exp: clock / 1000 + 600 }) + '.'], ['form', 'not-a-token']]) {
  const r = await call('POST', '/auth/google', { idToken: tok }); assert.equal(r.status, 401, why); assert.equal(r.why, why);
}
assert.equal((await call('POST', '/auth/dev', { id: 'abc' })).status, 404); // no made-up sign-in unless switched on
// sign in, the same account twice, names
const a = await call('POST', '/auth/google', { idToken: good('user-a'), device: 'web' }); assert.equal(a.status, 200); assert.equal(a.cors, 'https://site.example'); assert.equal(a.player.nick, null);
const a2 = await call('POST', '/auth/google', { idToken: good('user-a', { aud: 'android-client' }) }); assert.equal(a2.player.id, a.player.id); assert.notEqual(a2.token, a.token);
assert.equal((await call('GET', '/me')).status, 401); assert.equal((await call('GET', '/me', null, 'wrong')).status, 401);
assert.equal((await call('POST', '/ticket', {}, a.token)).error, 'nick'); // a name first
assert.equal((await call('POST', '/me/nick', { nick: '초단기사' }, a.token)).player.nick, '초단기사');
const bb = await call('POST', '/auth/google', { idToken: good('user-b') });
assert.equal((await call('POST', '/me/nick', { nick: '초단기사' }, bb.token)).error, 'taken'); assert.equal((await call('POST', '/me/nick', { nick: 'x' }, bb.token)).error, 'length');
assert.equal((await call('POST', '/me/nick', { nick: 'Stone9' }, bb.token)).player.nick, 'Stone9'); assert.equal((await call('POST', '/me/nick', { nick: 'stone9' }, a.token)).error, 'taken');
assert.equal((await call('POST', '/me/nick', { nick: '이단기사' }, a.token)).player.nick, '이단기사'); // one change at once
assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, a.token)).error, 'soon'); clock += 31 * 86400000 - 86400000 * 2; // 29 days on: sessions still good
assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, a.token)).error, 'soon'); clock += 2 * 86400000;
assert.equal((await call('GET', '/me', null, a.token)).status, 401); // 31 days: the session has run out
const a3 = await call('POST', '/auth/google', { idToken: good('user-a') }); assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, a3.token)).player.nick, '삼단기사');
const b3 = await call('POST', '/auth/google', { idToken: good('user-b') });
// what is stored: no Google id in the clear
const rows = app.db.prepare('SELECT * FROM players').all(); assert.ok(rows.every((r) => !String(r.gsub).includes('user-')) && rows[0].gsub.length === 64);
assert.ok(app.db.prepare('SELECT * FROM sessions').all().every((s) => s.token.length === 64 && s.token !== a3.token));
// another site may not call
assert.equal((await call('GET', '/config', null, null, 'https://evil.example')).status, 403);
// the relay lets in only ticket holders, once each, and not a player against himself
const ws = (q) => new Promise((res) => { const w = new WebSocket(`ws://localhost:${port}/play?room=${q}`); w.got = []; w.wait = []; w.onmessage = (e) => { const m = JSON.parse(e.data); const f = w.wait.shift(); if (f) f(m); else w.got.push(m); }; w.onopen = () => res(w); });
const next = (w) => new Promise((res) => { if (w.got.length) res(w.got.shift()); else w.wait.push(res); });
assert.equal((await next(await ws('ROOM9'))).why, 'login');
const ta = (await call('POST', '/ticket', {}, a3.token)).ticket, tb = (await call('POST', '/ticket', {}, b3.token)).ticket;
const wa = await ws('ROOM9&ticket=' + ta); assert.equal((await next(wa)).s, 'joined');
assert.equal((await next(await ws('ROOM9&ticket=' + ta))).why, 'login'); // a ticket works once
assert.equal((await next(await ws('ROOM9&ticket=' + (await call('POST', '/ticket', {}, a3.token)).ticket))).why, 'self');
const wb = await ws('ROOM9&ticket=' + tb); assert.equal((await next(wb)).s, 'joined');
const ra = await next(wa), rb = await next(wb); assert.equal(ra.peer, 'Stone9'); assert.equal(rb.peer, '삼단기사');
wa.close(); wb.close();
// sign out, and the account removed
assert.equal((await call('POST', '/auth/logout', {}, b3.token)).ok, true); assert.equal((await call('GET', '/me', null, b3.token)).status, 401);
assert.equal((await call('DELETE', '/me', null, a3.token)).ok, true); assert.equal((await call('GET', '/me', null, a3.token)).status, 401);
const gone = app.db.prepare('SELECT * FROM players WHERE id = ?').get(a.player.id); assert.equal(gone.gsub, null); assert.equal(gone.nick, null); assert.ok(gone.deleted_at);
const again = await call('POST', '/auth/google', { idToken: good('user-a') }); assert.notEqual(again.player.id, a.player.id); // a new account afterwards
assert.equal((await call('POST', '/me/nick', { nick: '삼단기사' }, again.token)).player.nick, '삼단기사'); // the name is free again
await app.close(); console.log('accounts ok'); process.exit(0);
