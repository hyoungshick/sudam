// The lobby polls while a different account can be signed in. A response
// issued under the old account must not clear or overwrite the new session.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { installHost } from './host.mjs';
import { startApp } from './app.mjs';
import { openDb } from './db.mjs';
import { T } from './auth.mjs';
installHost();
const { makeAccount } = await import('../src/account.js');
const previousFetch = globalThis.fetch, previousSession = localStorage.getItem('sudam.session');
const reply = (body, status = 200) => ({ status, json: async () => body });
const login = id => ({ access: 'access-' + id, refresh: 'refresh-' + id, player: { id } });
const stored = () => JSON.parse(localStorage.getItem('sudam.session'))?.refresh;
try {
  const account = makeAccount('https://account.invalid');
  let finish, refreshes = 0;
  globalThis.fetch = async (url, req) => {
    if (url.endsWith('/auth/dev')) return reply(login(JSON.parse(req.body).id));
    if (url.endsWith('/auth/logout')) return reply({ ok: true });
    if (url.endsWith('/auth/refresh')) { refreshes++; return reply({}, 401); }
    return new Promise(resolve => { finish = resolve; });
  };
  await account.dev('old');
  const pending = account.games().catch(() => null);
  await account.signOut();
  await account.dev('new');
  finish(reply({}, 401));
  await pending;
  assert.deepEqual([account.player?.id, account.access, stored(), refreshes],
    ['new', 'access-new', 'refresh-new', 0], 'old history failure changed the new login');

  const profile = account.me().catch(() => null);
  await account.signOut();
  await account.dev('third');
  finish(reply({ player: { id: 'new' } }));
  await profile;
  assert.equal(account.player?.id, 'third', 'old profile replaced the new player');

  // A renewal started before logout can finish after the next login.
  let renewFinish;
  globalThis.fetch = async (url, req) => {
    if (url.endsWith('/auth/dev')) return reply(login(JSON.parse(req.body).id));
    if (url.endsWith('/auth/logout')) return reply({ ok: true });
    if (url.endsWith('/auth/refresh')) return new Promise(resolve => { renewFinish = resolve; });
    return reply({}, 401);
  };
  const renewing = account.games().catch(() => null);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(renewFinish, 'renewal did not start');
  await account.signOut();
  await account.dev('fourth');
  renewFinish(reply(login('third')));
  await renewing;
  assert.deepEqual([account.player?.id, account.access, stored()],
    ['fourth', 'access-fourth', 'refresh-fourth'], 'old renewal replaced the new keys');
  // Ordinary concurrent requests still share the current refresh. A
  // temporary failure retains the stored key; an authoritative 401 clears it.
  account.access = null;
  let refreshCount = 0, finishCurrent;
  globalThis.fetch = async (url, req) => {
    if (url.endsWith('/auth/refresh')) {
      refreshCount++;
      return new Promise(resolve => { finishCurrent = resolve; });
    }
    assert.equal(req.headers.authorization, 'Bearer access-fourth-renewed');
    return reply({ player: { id: 'fourth' } });
  };
  const both = [account.me(), account.games()];
  assert.equal(refreshCount, 1);
  finishCurrent(reply({ ...login('fourth'), access: 'access-fourth-renewed' }));
  await Promise.all(both);
  assert.equal(refreshCount, 1);
  account.access = null;
  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(account.me(), /network/);
  assert.equal(stored(), 'refresh-fourth');
  globalThis.fetch = async () => reply({}, 401);
  assert.equal((await account.me()).status, 401);
  assert.equal(account.player, null);
  assert.equal(stored(), undefined);

  // A mutation which was authenticated before a renewal can finish while
  // the older renewal body is still in flight. Keep the renewed keys without
  // reviving its obsolete profile. The history retry has no player field.
  const beforeWrite = { id: 'renew-order', state: 'nick' }, afterWrite = { id: 'renew-order', state: 'ok' };
  globalThis.fetch = async () => reply({ ...login('renew-order'), player: beforeWrite });
  await account.dev('renew-order');
  let finishWrite, finishRenew, historyCalls = 0;
  globalThis.fetch = async (url, req) => {
    if (url.endsWith('/me/nick')) return new Promise(resolve => { finishWrite = resolve; });
    if (url.endsWith('/auth/refresh')) return new Promise(resolve => { finishRenew = resolve; });
    if (url.endsWith('/me/games')) {
      if (++historyCalls === 1) return reply({}, 401);
      assert.equal(req.headers.authorization, 'Bearer renewed'); return reply({ games: [] });
    }
    throw Error('unexpected route');
  };
  const writing = account.setNick('NewNick'), history = account.games();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(finishWrite && finishRenew);
  finishWrite(reply({ player: afterWrite })); await writing;
  finishRenew(reply({ access: 'renewed', refresh: 'renewed-refresh', player: beforeWrite })); await history;
  assert.deepEqual([account.player, account.access, stored()], [afterWrite, 'renewed', 'renewed-refresh'], 'late renewal must not replace a newer profile');

  // Headers can arrive while the response body is still stalled. The
  // request deadline must cover decoding the body, not just fetch().
  globalThis.fetch = async () => reply(login('body-timeout'));
  await account.dev('body-timeout');
  const realTimeout = globalThis.setTimeout;
  let finishBody, observedSignal;
  globalThis.fetch = async (_url, { signal }) => {
    observedSignal = signal;
    return { status: 200, json: () => new Promise((resolve, reject) => {
      finishBody = resolve;
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }) };
  };
  // Shorten only the account's 10-second deadline; keep an independent
  // watchdog so the regression fails promptly even if it never settles.
  globalThis.setTimeout = (fn, ms, ...args) => realTimeout(fn, ms === 10000 ? 25 : ms, ...args);
  let watchdog;
  try {
    const request = account.me().then(() => 'resolved', e => e.name);
    const result = await Promise.race([request, new Promise(resolve => { watchdog = realTimeout(() => resolve('hung'), 250); })]);
    assert.equal(result, 'AbortError', 'headers-only response left the online request hanging');
    assert.ok(observedSignal.aborted, 'the deadline must abort the body read');
    assert.deepEqual([account.player.id, account.access, stored()], ['body-timeout', 'access-body-timeout', 'refresh-body-timeout'], 'a network timeout must preserve the login');
  } finally {
    clearTimeout(watchdog);
    globalThis.setTimeout = realTimeout;
    finishBody?.({});
  }
} finally {
  if (previousSession === null) localStorage.removeItem('sudam.session');
  else localStorage.setItem('sudam.session', previousSession);
  globalThis.fetch = previousFetch;
}
console.log('account switching ignores stale requests and renewals');

// Actual local API, not a guessed player shape. Delaying only delivery of an
// already received response models the server having completed before the UI.
const db = openDb(':memory:');
let clock = Date.now();
const app = startApp({ DEV_LOGIN: '1', UNDER14: '1' }, { test: true, now: () => clock, db, mail: { ready: true, async send() { return true; } } });
const port = await app.listen(0), base = 'http://127.0.0.1:' + port;
const fail = [];
// nettest also imports this after installHost replaced global fetch. Use
// explicit loopback HTTP, so the real API test works standalone and nested.
const localFetch = (url, req) => new Promise((resolve, reject) => {
  const r = request(url, { method: req.method, headers: req.headers, signal: req.signal }, res => {
    let body = ''; res.setEncoding('utf8'); res.on('data', chunk => { body += chunk; });
    res.on('error', reject); res.on('end', () => { try { resolve(reply(JSON.parse(body), res.statusCode)); } catch (e) { reject(e); } });
  });
  r.on('error', reject); r.end(req.body);
});
let delay = null;
const hold = (path, method = 'GET') => {
  let captured, release;
  const ready = new Promise(r => { captured = r; });
  const gate = new Promise(r => { release = r; });
  delay = { path, method, captured, gate };
  return { ready, release };
};
try {
  localStorage.removeItem('sudam.session');
  globalThis.fetch = async (url, req) => {
    const pending = delay && new URL(url).pathname === delay.path && req.method === delay.method ? delay : null;
    if (pending) delay = null;
    const res = await localFetch(url, req);
    if (!pending) return res;
    const body = await res.json(); pending.captured(body); await pending.gate;
    return reply(body, res.status);
  };
  const account = makeAccount(base), legal = (await account.load()).legal;
  const check = (label, actual, expected) => { try { assert.deepEqual(actual, expected); } catch (_) { fail.push({ label, actual, expected }); } };
  const transition = async (label, action, expected) => {
    const old = hold('/me'), read = account.me();
    const sampled = await old.ready;
    assert.equal(sampled.player.state, account.player.state);
    try { const result = await action(); assert.equal(result.status, 200, label); assert.equal(account.player.state, expected); }
    finally { old.release(); await read; }
    check(label, account.player.state, expected);
    // The next ordinary refresh is still allowed to publish a live profile.
    await account.me(); assert.equal(account.player.state, expected);
  };
  await account.dev('profile-test');
  await transition('late GET after consent', () => account.consent({ ...legal, age: 'over14' }), 'nick');
  await transition('late GET after nick', () => account.setNick('Profile_1'), 'ok');
  const live = account.player, archive = await account.export();
  assert.ok(archive.player.joined && !('state' in archive.player));
  check('download must not replace live player', account.player, live);
  await account.me();
  await transition('late GET after deletion', () => account.remove(), 'leaving');
  await transition('late GET after restoration', () => account.restore(), 'ok');
  const old = hold('/me'), read = account.me(); await old.ready;
  try {
    app.acc.forceRename(account.player.id, 'test rename');
    await account.me(); assert.equal(account.player.state, 'nick');
  } finally { old.release(); await read; }
  check('out-of-order GET cannot replace later profile', account.player.state, 'nick');
  await account.me(); await account.setNick('Profile_2');
  // A renewal is another live profile read. Its credentials must be retained
  // even when an already-issued mutation finishes before its old body arrives.
  const first = hold('/me/restore', 'POST');
  await account.remove();
  const restored = account.restore(); await first.ready; // server already restored
  account.access = null;
  const renewal = hold('/auth/refresh', 'POST');
  const getting = account.me(); await renewal.ready;
  first.release(); await restored;
  renewal.release(); await getting;
  assert.equal(account.player.state, 'ok'); assert.ok(account.access);
  // Guardian resend is the other profile-changing route: its next allowed
  // resend time, not just the account's state string, must stay current.
  await account.dev('guardian-profile');
  await account.consent({ ...legal, age: 'under14', guardianEmail: 'parent@example.invalid' });
  const nextMail = account.player.guardian.again;
  clock += T.guardianMail;
  const guardian = hold('/me'), guardianRead = account.me(); await guardian.ready;
  try { const result = await account.resend(); assert.equal(result.status, 200); assert.ok(account.player.guardian.again > nextMail); }
  finally { guardian.release(); await guardianRead; }
  check('late GET after guardian resend', account.player.guardian.again, nextMail + T.guardianMail);
  assert.deepEqual(fail, [], 'live profile snapshots must not regress or become an archive');
} finally {
  globalThis.fetch = previousFetch;
  if (previousSession === null) localStorage.removeItem('sudam.session'); else localStorage.setItem('sudam.session', previousSession);
  await app.close(); db.close();
}
console.log('actual API: account snapshot ordering, export, and renewal ok');

// Google's button: nothing that comes after its scope ended reaches the screen, and a script stuck on the way does not hold up the next visit
{
  const { googleButton } = await import('../src/account.js'), { Scope, isStale } = await import('../src/life.js');
  const prevWin = globalThis.window, prevDoc = globalThis.document, tick = () => new Promise((r) => setTimeout(r, 0));
  // a wait that fails after its scope ended is stale too; before that the failure is the caller's
  { const s = new Scope('w'); let no; const p = s.wait(new Promise((_, r) => { no = r; })); s.end(); no(new Error('late')); assert.ok(isStale(await p.catch((e) => e)));
    assert.equal((await new Scope('w2').wait(Promise.reject(new Error('now'))).catch((e) => e)).message, 'now'); }
  try {
    const scripts = []; let asked = 0, gsiCb = null, drawn = 0;
    globalThis.window = {};
    globalThis.document = { head: { appendChild(s) { asked++; scripts.push(s); } }, createElement: () => ({ remove() { const i = scripts.indexOf(this); if (i >= 0) scripts.splice(i, 1); } }) };
    const google = { accounts: { id: { initialize(o) { gsiCb = o.callback; }, renderButton() { drawn++; } } } };
    const open = (name) => { const v = { scope: new Scope(name), tok: 0, fail: 0 }; googleButton({ textContent: '' }, 'cid', name, () => v.tok++, () => v.fail++, 'G', v.scope); return v; };
    // a failure is told to the visit that waits for it, never to one that has closed
    const a = open('a'), b = open('b'); assert.equal(asked, 2); a.scope.end(); const [sa, sb] = scripts.slice(); sa.onerror(); sb.onerror(); await tick(); assert.deepEqual([a.fail, b.fail, scripts.length], [0, 1, 0]);
    // arrives without what it should bring: said so, and taken away
    const c = open('c'); scripts[0].onload(); await tick(); assert.deepEqual([c.fail, scripts.length], [1, 0]);
    // the first is stuck; the next visit is drawn by its own, and the late one changes nothing
    const d = open('d'); d.scope.end(); const e = open('e'), [sd, se] = scripts.slice(); window.google = google; se.onload(); await tick(); assert.equal(drawn, 1); sd.onload(); await tick(); assert.equal(drawn, 1);
    gsiCb({ credential: 'x' }); assert.deepEqual([d.tok, e.tok], [0, 1]); e.scope.end(); gsiCb({ credential: 'late' }); assert.equal(e.tok, 1);
  } finally { globalThis.window = prevWin; globalThis.document = prevDoc; }
}

await import('./renewaltest.mjs');
