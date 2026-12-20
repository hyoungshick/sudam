// Exercise server key rotation with real loopback HTTP and a deterministic
// clock/order. A stale 401 must not turn the newer key out from under a
// retry (or sign the account out). No production accounts are involved.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { installHost } from './host.mjs';
import { startApp } from './app.mjs';
import { openDb } from './db.mjs';
import { T } from './auth.mjs';
installHost();
const { makeAccount } = await import('../src/account.js');
const savedFetch = globalThis.fetch, saved = localStorage.getItem('sudam.session');
const latch = () => { let release; const promise = new Promise(r => { release = r; }); return { promise, release }; };
async function waitGate(gate, label) {
  let timeout;
  try { await Promise.race([gate.promise, new Promise((_, reject) => { timeout = setTimeout(() => reject(Error(label)), 5000); })]); }
  finally { clearTimeout(timeout); }
}
const localFetch = (url, req) => new Promise((resolve, reject) => {
  const r = request(url, { method: req.method, headers: req.headers, signal: req.signal }, res => {
    let body = ''; res.setEncoding('utf8'); res.on('data', chunk => { body += chunk; });
    res.on('error', reject); res.on('end', () => { try {
      const json = JSON.parse(body); resolve({ status: res.statusCode, json: async () => json });
    } catch (e) { reject(e); } });
  });
  r.on('error', reject); r.end(req.body);
});
let clock = Date.now();
const db = openDb(':memory:'), app = startApp({ DEV_LOGIN: '1' }, { test: true, now: () => clock, db });
const base = 'http://127.0.0.1:' + await app.listen(0);
const failures = [];
const check = (label, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) failures.push({ label, actual, expected });
  console.log('renewal', label, JSON.stringify(actual));
};
async function login(i) {
  localStorage.removeItem('sudam.session'); globalThis.fetch = localFetch;
  const A = makeAccount(base), legal = (await A.load()).legal;
  assert.equal((await A.dev('renewal-race-' + i)).status, 200);
  assert.equal((await A.consent({ ...legal, age: 'over14' })).status, 200);
  assert.equal((await A.setNick('Renewal_' + i)).status, 200);
  return A;
}
const call = (A, path, i) => path === '/me' ? A.me() : path === '/me/games' ? A.games() : path === '/me/export' ? A.export() : path === '/me/nick' ? A.setNick('Fresh_' + i) : A.rooms(1);
const state = (A, id) => ({
  live: A.player?.id === id,
  stored: !!JSON.parse(localStorage.getItem('sudam.session') || 'null')?.refresh,
  keyValid: app.acc.who(A.access)?.id === id,
});
const live = { live: true, stored: true, keyValid: true };
try {
  for (const [i, firstPath, secondPath] of [
    [1, '/me', '/me/games'], [2, '/me/games', '/rooms'], [3, '/rooms', '/me'],
    [4, '/me/nick', '/me/export'], [5, '/me/export', '/me/nick'],
  ]) {
    const A = await login(i), id = A.player.id, expired = A.access;
    clock += T.access + 1;
    const captured401 = latch(), deliver401 = latch(), capturedRetry = latch(), dispatchRetry = latch();
    let renewals = 0, oldStatus = null, firstRetry = null, a, b;
    globalThis.fetch = async (url, req) => {
      const path = new URL(url).pathname, key = req.headers.authorization;
      if (path === '/auth/refresh') renewals++;
      if (path === secondPath && key === 'Bearer ' + expired) {
        const res = await localFetch(url, req); oldStatus = res.status; captured401.release(); await deliver401.promise; return res;
      }
      if (path === firstPath && key && key !== 'Bearer ' + expired && firstRetry === null) {
        firstRetry = key; capturedRetry.release(); await dispatchRetry.promise;
      }
      return localFetch(url, req);
    };
    try {
      b = call(A, secondPath, i); await waitGate(captured401, 'did not capture old 401'); assert.equal(oldStatus, 401);
      a = call(A, firstPath, i); await waitGate(capturedRetry, 'did not capture first retry');
      deliver401.release(); const bResult = await b;
      dispatchRetry.release(); const aResult = await a;
      check('staggered ' + firstPath + ' / ' + secondPath,
        { renewals, statuses: [aResult.status, bResult.status], ...state(A, id) },
        { renewals: 1, statuses: [200, 200], ...live });
      if (firstPath === '/me/nick' || secondPath === '/me/nick') check('nick after retry ' + i, app.acc.view(id).nick, 'Fresh_' + i);
    } finally { deliver401.release(); dispatchRetry.release(); await Promise.allSettled([a, b].filter(Boolean)); }
  }

  // A genuinely later turn is legitimate: if B itself expires while the
  // first retry is delayed, a retry carrying B must use the valid new C.
  {
    const A = await login(6), id = A.player.id, expired = A.access;
    clock += T.access + 1;
    const retry = latch(), dispatch = latch(); let held = false, renewals = 0, a;
    globalThis.fetch = async (url, req) => {
      const path = new URL(url).pathname, key = req.headers.authorization;
      if (path === '/auth/refresh') renewals++;
      if (path === '/me/games' && key && key !== 'Bearer ' + expired && !held) { held = true; retry.release(); await dispatch.promise; }
      return localFetch(url, req);
    };
    try {
      a = A.games(); await waitGate(retry, 'did not capture legitimate first retry');
      clock += T.access + 1;
      const b = await A.rooms(1); dispatch.release();
      const ar = await a;
      check('retry raced a second genuine expiry', { renewals, statuses: [ar.status, b.status], ...state(A, id) }, { renewals: 2, statuses: [200, 200], ...live });
    } finally { dispatch.release(); await Promise.allSettled([a].filter(Boolean)); }
  }
  // The server accepts the exact expiry boundary, and a real expired
  // refresh is still rejected. A failed network turn preserves the keys.
  {
    const A = await login(7), id = A.player.id;
    clock += T.access;
    const a = await A.me(), b = await A.games();
    check('exact access boundary', { statuses: [a.status, b.status], ...state(A, id) }, { statuses: [200, 200], ...live });
    clock++;
    const stored = localStorage.getItem('sudam.session');
    globalThis.fetch = (url, req) => new URL(url).pathname === '/auth/refresh' ? Promise.resolve({ status: 503, json: async () => ({}) }) : localFetch(url, req);
    const rejected = await A.me().then(() => false, () => true);
    check('temporary renewal failure', { rejected, sameStored: localStorage.getItem('sudam.session') === stored, live: A.player?.id === id }, { rejected: true, sameStored: true, live: true });
    globalThis.fetch = localFetch;
    const r = await A.me();
    check('recovery', { status: r.status, ...state(A, id) }, { status: 200, ...live });
    clock += T.refresh + 1;
    const x = await A.me();
    check('real refresh expiry', { status: x.status, ...state(A, id) }, { status: 401, live: false, stored: false, keyValid: false });
  }
  assert.deepEqual(failures, [], 'credential order and expiry invariants');
} finally {
  globalThis.fetch = savedFetch;
  if (saved === null) localStorage.removeItem('sudam.session'); else localStorage.setItem('sudam.session', saved);
  await app.close(); db.close();
}
