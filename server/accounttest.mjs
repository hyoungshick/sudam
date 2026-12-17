// The lobby polls while a different account can be signed in. A response
// issued under the old account must not clear or overwrite the new session.
import assert from 'node:assert/strict';
import { installHost } from './host.mjs';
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
