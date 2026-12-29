// What the player has must survive a write that fails, a link that breaks and two windows or devices at once.
// Each part below was first seen to fail (2026-12-29). Run by CI with the other server tests; no browser needed.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import WebSocket from 'ws';
import { installHost, loadGame } from './host.mjs';
import { startApp } from './app.mjs';
import { openDb } from './db.mjs';
const realFetch = globalThis.fetch, query = '?notitle&nosw&norender&noscene', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = async (f) => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
installHost(query);
const L = globalThis.localStorage, read = (k) => JSON.parse(L.getItem(k) || 'null'), wipe = () => { for (const k of [...L.m.keys()]) L.removeItem(k); };

// ---- the device: records
{
  const store = await import('../src/store.js');
  const win = (R, i) => { R.newGame('ai', true, { opp: R.OPPONENTS[i] }); for (let k = 0; k < 10; k++) R.step(1 / 30); R.endGame(0, 'king'); };
  // two windows, opened before either has played: neither undoes the other, and wins over the same rival add up
  wipe(); const A = await loadGame(query), B = await loadGame(query), [r0, r1] = A.OPPONENTS.map((o) => o.id);
  win(A, 0); win(B, 1); win(A, 0); win(B, 0);
  assert.deepEqual([read('sudam.opp')[r0].w, read('sudam.opp')[r1].w], [3, 1], 'a window undid what the other one had won');

  // one record held twice, as two windows hold it
  wipe(); const one = store.loadRecord('sudam.scen'), two = store.loadRecord('sudam.scen');
  one.a = 3; store.saveRecord('sudam.scen', one); two.a = 1; two.b = 2; store.saveRecord('sudam.scen', two);
  assert.deepEqual(read('sudam.scen'), { a: 3, b: 2 }, 'a lower star replaced a higher one'); assert.deepEqual({ ...two }, { a: 3, b: 2 });
  store.storeChanged('sudam.scen'); assert.deepEqual({ ...one }, { a: 3, b: 2 }, 'a window does not learn what another one did');
  // an erased record is not brought back by a window that still remembers it
  L.removeItem('sudam.scen'); L.removeItem('sudam.scen.old'); one.c = 1; store.saveRecord('sudam.scen', one); assert.deepEqual(read('sudam.scen'), { c: 1 });
  store.eraseRecord('sudam.scen'); assert.deepEqual([read('sudam.scen'), Object.keys(one).length, L.getItem('sudam.scen.old')], [null, 0, null]);

  // writes that fail: told once, kept, and written as soon as it is possible; a big one does not hold up a small one
  const set = L.setItem.bind(L); let told = 0; store.onStoreFail(() => told++);
  const opp = store.loadRecord('sudam.opp'); L.setItem = () => { throw new Error('QuotaExceededError'); };
  opp.x = { w: 2, l: 0, s: 1 }; store.saveRecord('sudam.opp', opp); opp.x.w = 3; store.saveRecord('sudam.opp', opp); store.put('sudam.mapdraft', 'big'); assert.equal(told, 1); assert.ok(store.storeFailed());
  L.setItem = (k, v) => { if (v === 'big') throw new Error('QuotaExceededError'); set(k, v); }; assert.equal(store.flushStore(), false); assert.equal(read('sudam.opp').x.w, 3, 'a save that failed was forgotten');
  store.drop('sudam.mapdraft'); assert.equal(store.flushStore(), true); L.setItem = set; assert.ok(!store.storeFailed());
  // storage that does not answer at all is not taken for an empty one
  const get = L.getItem.bind(L); L.getItem = () => { throw new Error('SecurityError'); }; opp.x.l = 1; store.saveRecord('sudam.opp', opp); assert.equal(opp.x.w, 3); L.getItem = get; store.flushStore(); assert.deepEqual(read('sudam.opp').x, { w: 3, l: 1, s: 1 });

  // a record cut short: the copy from before the last write is used
  L.setItem('sudam.opp', L.getItem('sudam.opp').slice(0, 9)); assert.equal(store.loadRecord('sudam.opp').x.w, 3, 'an unreadable record starts from nothing');
  wipe();

  // an error in one frame is not the last frame of the game
  const { frames } = globalThis.__HEADLESS, C = await loadGame(query), f = frames.at(-1), n = frames.length;
  C.newGame('ai', true); const G = C.G; Object.defineProperty(G, 'soldiers', { get() { throw new Error('one bad frame'); }, configurable: true });
  assert.throws(() => f(performance.now() + 40), /one bad frame/); assert.equal(frames.length, n + 1, 'the game stops for good at the first error');
}
globalThis.fetch = realFetch;

// ---- the server
let clock = Date.now(); const db = openDb(), app = startApp({ DEV_LOGIN: '1' }, { db, test: true, now: () => clock }), port = await app.listen(0), base = 'http://127.0.0.1:' + port;
const call = async (method, p, body, key) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ...await r.json() }; };
const legal = (await call('GET', '/config')).legal;
const join = async (id, nick) => { const s = await call('POST', '/auth/dev', { id }); await call('POST', '/me/consent', { terms: legal.terms, privacy: legal.privacy, age: 'over14' }, s.access); await call('POST', '/me/nick', { nick }, s.access); return s; };
const sit = async (who, room, how) => { const { ticket } = await call('POST', '/ticket', {}, who.access), ws = new WebSocket(`ws://127.0.0.1:${port}/play?room=${room}&v=2&ticket=${ticket}${how}`), got = []; ws.on('message', (d, bin) => { if (!bin) got.push(JSON.parse(d)); }); await new Promise((r) => ws.on('open', r)); return { ws, got, saw: async (s) => { for (let i = 0; i < 160; i++) { const m = got.find((x) => x.s === s); if (m) return m; await sleep(50); } return null; } }; };
const broken = (name, when) => { db.exec(`CREATE TEMP TRIGGER ${name} BEFORE ${when} BEGIN SELECT RAISE(ABORT, 'disk full'); END`); return () => db.exec('DROP TRIGGER ' + name); };
const games = () => db.prepare('SELECT * FROM games ORDER BY id').all();
await quiet(async () => {
  // an address that is no address gets an answer
  const first = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => s.write('GET // HTTP/1.1\r\nHost: x\r\n\r\n')); s.on('data', (d) => { s.destroy(); r(String(d)); }); setTimeout(() => { s.destroy(); r(''); }, 3000).unref(); });
  assert.match(first, /^HTTP\/1\.1 4/, 'a malformed address is left without an answer');

  // the file cannot be written while a game starts and ends: the game is played, and written down once it can be, once
  const A = await join('aaa1', '가나다'), B = await join('bbb1', '라마바');
  let mend = [broken('no1', 'INSERT ON games'), broken('no2', 'UPDATE ON games')];
  const a = await sit(A, 'QUICKA', '&quick=1'), b = await sit(B, 'QUICKB', '&quick=1');
  assert.ok(await a.saw('ready') && await b.saw('ready'), 'two players wait for ever because the start could not be written down');
  clock += 60000; for (const x of [a, b]) x.ws.send(JSON.stringify({ s: 'over', w: 0, how: 'score' })); await sleep(200); assert.equal(games().length, 0);
  mend[0](); await sleep(2600); assert.equal(games().length, 1); assert.equal(games()[0].ended_at, null); assert.equal(db.prepare('SELECT SUM(rated_games) n FROM players').get().n, 0, 'half a result was written');
  mend[1](); const ra = await a.saw('rating'), rb = await b.saw('rating'); assert.ok(ra && rb, 'the result is lost for good');
  const [g] = games(); assert.deepEqual([g.result, g.rated, g.ended_at - g.started_at], ['a', 1, 60000], 'the game is not written down as it was played');
  assert.equal(app.relay.settle(), 0); assert.equal(games().length, 1); assert.equal(db.prepare('SELECT SUM(rated_games) n FROM players').get().n, 2);
  a.ws.close(); b.ws.close();

  // the reply with the new keys was lost: however late the device asks again, it gets them. A key seen again after its
  // successor was used is still a copied one
  const s = await call('POST', '/auth/dev', { id: 'ccc1' }), lost = await call('POST', '/auth/refresh', { refresh: s.refresh }); clock += 45 * 60000;
  const again = await call('POST', '/auth/refresh', { refresh: s.refresh }); assert.equal(again.refresh, lost.refresh, 'a lost reply signs the player out'); assert.equal((await call('GET', '/me', null, again.access)).status, 200);
  clock += 6 * 60000; assert.equal((await call('POST', '/auth/refresh', { refresh: s.refresh })).status, 401, 'a copied key is let in'); assert.equal((await call('GET', '/me', null, again.access)).status, 401);
});

// ---- one sign-in, two windows
{
  const { makeAccount } = await import('../src/account.js'); wipe();
  const one = makeAccount(base); await one.dev('two-windows'); const two = makeAccount(base); assert.equal((await two.me()).status, 200);
  for (let i = 0; i < 4; i++) { clock += 40 * 60000; for (const w of i % 2 ? [one, two] : [two, one]) { assert.equal((await w.me()).status, 200, 'one window signs the other out'); clock += 6 * 60000; } }
  // another player signs in in the second window: the first never acts as that player, and does not take the sign-in away
  await two.dev('somebody-else'); const id = one.player.id, theirs = read('sudam.session').refresh; clock += 40 * 60000; await one.me(); assert.equal(one.player?.id, id); assert.equal(read('sudam.session').refresh, theirs);
  await one.signOut(); assert.equal(read('sudam.session')?.refresh, theirs, 'signing out one player signed out the other');
}
await app.close();

// ---- the daily copy
await quiet(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sudam-')), to = path.join(dir, 'backup'), file = path.join(dir, 's.db');
  const S = startApp({ DEV_LOGIN: '1', SUDAM_DB: file, BACKUP_DIR: to }, { test: true, now: () => clock }), copies = () => (existsSync(to) ? readdirSync(to) : []);
  writeFileSync(to, 'in the way'); S.tick(); rmSync(to); clock += 11 * 60000; S.tick(); // failed once, on a day that is not over
  assert.equal(copies().length, 1, 'a copy that failed is not made again that day'); assert.ok(openDb(path.join(to, copies()[0])));
  for (let i = 0; i < 9; i++) { clock += 86400000; writeFileSync(path.join(to, `sudam-${new Date(clock).toISOString().slice(0, 10)}.db.part`), 'cut short'); S.tick(); }
  const kept = copies().filter((n) => n.endsWith('.db')); assert.equal(kept.length, 7); assert.ok(!copies().some((n) => n.endsWith('.part'))); for (const n of kept) openDb(path.join(to, n)).close();
  S.db.close(); rmSync(dir, { recursive: true, force: true });
});
console.log('stability: records, sign-in, results and copies survive failed writes, lost replies and two windows');
process.exit(0);
