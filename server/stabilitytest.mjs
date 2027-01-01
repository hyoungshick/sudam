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
const L = globalThis.localStorage, read = (k) => { const v = JSON.parse(L.getItem(k) || 'null'); if (v) delete v._w; return v; }, wipe = () => { for (const k of [...L.m.keys()]) L.removeItem(k); };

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
  // a rival first beaten in another window, then beaten here
  const h1 = store.loadRecord('sudam.opp'), h2 = store.loadRecord('sudam.opp'); h1.z = { w: 1, l: 0, s: 1 }; store.saveRecord('sudam.opp', h1); store.storeChanged('sudam.opp'); h2.z.w++; store.saveRecord('sudam.opp', h2); assert.equal(read('sudam.opp').z.w, 2, 'a win over a rival first beaten in another window is lost'); store.eraseRecord('sudam.opp');
  // an erased record is not brought back by a window that still remembers it
  L.removeItem('sudam.scen'); L.removeItem('sudam.scen.old'); one.c = 1; store.saveRecord('sudam.scen', one); assert.deepEqual(read('sudam.scen'), { c: 1 });
  store.eraseRecord('sudam.scen'); assert.deepEqual([read('sudam.scen'), Object.keys(one).length, L.getItem('sudam.scen.old')], [null, 0, null]);

  // two windows that saved in the same moment: the later write, made from the older record, wiped the earlier one out
  wipe(); const a1 = store.loadRecord('sudam.opp'); a1.x = { w: 1, l: 0, s: 1 }; store.saveRecord('sudam.opp', a1); a1.x.w = 2; store.saveRecord('sudam.opp', a1);
  const other = JSON.stringify({ y: { w: 1, l: 0, s: 1 }, _w: ['other1'] }); L.setItem('sudam.opp', other); store.storeChanged('sudam.opp');
  assert.deepEqual([read('sudam.opp').x?.w, read('sudam.opp').y.w], [2, 1], 'a save made in the same moment as another is wiped out');
  store.storeChanged('sudam.opp'); store.storeChanged('sudam.opp'); assert.equal(read('sudam.opp').x.w, 2, 'a win is counted twice');
  L.removeItem('sudam.opp'); store.storeChanged('sudam.opp'); assert.deepEqual([read('sudam.opp'), Object.keys(a1).length], [null, 0], 'erased in the other window, back again from this one');
  wipe();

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

// ---- the page goes away in the middle of an online game and comes back: both the one who runs the game and the one who draws it
{
  const { startRelay } = await import('./relay.mjs'), { pack, unpack } = await import('../src/pack.js');
  const one = { x: 1.25 }, back = unpack(pack({ list: [one, one], m: new Map([['k', one]]), s: new Set([one]), t: Float32Array.of(0.5, -3), n: [null, -Infinity, undefined, 'a'] }));
  assert.ok(back.list[0] === back.list[1] && back.m.get('k') === back.list[0] && back.s.has(back.list[0])); assert.deepEqual([...back.t], [0.5, -3]); assert.deepEqual(back.n, [null, -Infinity, undefined, 'a']);
  const ended = [], relay = startRelay({ port: 0, ticket: (t) => +t || 0, onStart: () => 1, onEnd: (...a) => { ended.push(a); return null; } }), q = query + '&relay=' + encodeURIComponent('ws://127.0.0.1:' + relay.address().port);
  const until = async (f, what) => { for (let i = 0; i < 200; i++) { if (f()) return; await sleep(20); } assert.fail(what); };
  wipe(); let H = await loadGame(q), D = await loadGame(q);
  H.netJoin('SEAT01', null, '1', 'friend'); await until(() => H.NET.seat, 'no seat'); D.netJoin('SEAT01', null, '2', 'friend'); await until(() => H.NET.role && D.NET.role, 'no game');
  if (H.NET.role !== 'host') [H, D] = [D, H];
  const run = async (n) => { for (let i = 0; i < n; i++) { H.step(1 / 30); H.netHostTick(1 / 30); D.step(1 / 30); if (i % 30 === 29) await sleep(10); } await sleep(60); };
  const face = (R) => ({ left: +R.G.timeLeft.toFixed(2), score: [...R.G.score], ki: R.G.sides.map((x) => +x.ki.toFixed(1)), who: R.G.soldiers.map((x) => [x.id, Math.round(x.x), Math.round(x.y)]).sort((x, y) => x[0] - y[0]) });
  const gone = (R) => { const l = R.NET.link; R.keepSeat(); R.NET.link = null; R.NET.state = null; l.close(); }; // (as a page that goes away: nothing said, the link just ends)
  const spot = (tm) => { const k = H.G.sides[tm].king; for (let i = 0; i < 400; i++) { const a = i * 2.4, d = 90 + i / 4, x = k.x + Math.cos(a) * d, y = k.y + Math.sin(a) * d; if (H.canPlace(tm, x, y)) return [x, y]; } assert.fail('nowhere to seal'); }; // (the board is drawn by lot)
  H.placePoint(0, ...spot(0), 12, true); H.placePoint(1, ...spot(1), 12, true); await run(150); H.placePoint(1, ...spot(1), 10, true); await run(10);
  const was = face(H), camps = H.G.barracks.length; assert.ok(was.who.length > 8 && camps > 0);
  gone(H); H = await loadGame(q); assert.equal(H.NET.role, 'host', 'the 판주 does not come back to the game after a reload'); assert.deepEqual([face(H), H.G.barracks.length], [was, camps], 'the board is not the one that was left');
  await until(() => H.NET.link?.open && H.NET.state === 'playing', 'the 판주 has no link'); await run(90); assert.equal(D.NET.state, 'playing'); assert.deepEqual(face(D).who.map((x) => x[0]), face(H).who.map((x) => x[0]), 'the other device does not go on with the board');
  assert.deepEqual(D.NET.fair.raised, [], 'coming back is taken for cheating');
  gone(D); D = await loadGame(q); assert.equal(D.NET.role, 'guest', 'the other device does not come back after a reload'); await until(() => D.NET.link?.open && D.NET.state === 'playing' && D.NET.n > 0 || (H.netHostTick(1), false), 'no board'); await run(30); assert.deepEqual(face(D).who.map((x) => x[0]), face(H).who.map((x) => x[0]));
  const seals = H.G.barracks.length; D.beginHold(1, 1, ...spot(1)); await run(60); D.endHold(1, false, false, 1900); await run(9); assert.ok(H.G.barracks.length > seals, 'the hand that came back is not listened to');
  H.endGame(0, 'king'); H.netHostTick(1); await until(() => ended.length, 'no result'); assert.equal(ended[0][1], 'a'); assert.deepEqual([L.getItem('sudam.seat'), L.getItem('sudam.board')], [null, null], 'a finished game is still waiting to be gone back to');
  // an old seat, or one cut short, is let go
  for (const s of ['{"at":1,"key":"a","code":"SEAT01","role":"guest"}', '{"at":', JSON.stringify({ at: Date.now(), key: 'a', code: 'SEAT01', role: 'host', seed: 5 })]) { L.setItem('sudam.seat', s); assert.equal(await H.seatLeft(), null); }
  for (const c of relay.clients) c.terminate(); relay.close(); wipe();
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
  const kept = copies().filter((n) => n.endsWith('.db')); assert.equal(kept.length, 3); assert.ok(!copies().some((n) => n.endsWith('.part'))); for (const n of kept) openDb(path.join(to, n)).close();
  S.db.close(); rmSync(dir, { recursive: true, force: true });
});
// ---- one player on two devices: each goes on by itself, and what both did is there on both
{
  const day = Date.parse('2027-02-10T00:00:00+09:00');
  let n = 0, at = day - 1000; const S = startApp({ DEV_LOGIN: '1' }, { test: true, now: () => at }), url = 'http://127.0.0.1:' + await S.listen(0);
  const api = async (m, p, b, key) => { const r = await fetch(url + p, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...await r.json() }; };
  const ready = async (id, nick) => { const lg = (await api('GET', '/config')).legal, s = await api('POST', '/auth/dev', { id }); await api('POST', '/me/consent', { terms: lg.terms, privacy: lg.privacy, age: 'over14' }, s.access); await api('POST', '/me/nick', { nick }, s.access); return s; };
  const s1 = await ready('sync1', '맞춤이'); assert.equal((await api('POST', '/me/progress/on', {}, s1.access)).error, 'soon', 'progress is kept before the policy that says so is in force');
  at = day + 1000;
  // two devices in one process: the records of each are its own, so the module that keeps them is loaded once for each
  const { register } = await import('node:module');
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { const r = await n(s, c), m = c.parentURL && /[?]device=[0-9]+/.exec(c.parentURL); return m && s.startsWith('.') && !r.url.includes('?') ? { ...r, url: r.url + m[0] } : r; }`));
  const make = async (id) => { const d = { disk: new Map() }; L.m = d.disk; const q = '?device=' + (++n); d.store = await import('../src/store.js' + q); d.sync = await import('../src/progress.js' + q); d.acc = (await import('../src/account.js' + q)).makeAccount(url); await d.acc.dev(id); d.S = d.sync.makeSync(d.acc, { settle: 0 }); d.rec = (k) => (L.m = d.disk, d.store.storedRecord(k)); d.win = (who, k = 1) => { L.m = d.disk; const r = d.store.loadRecord('sudam.opp'); r[who] = { w: (r[who]?.w || 0) + k, l: 0, s: 1 }; d.store.saveRecord('sudam.opp', r); }; d.go = async () => { L.m = d.disk; await d.acc.me(); await d.S.now(); }; return d; };
  const P = await make('sync1'), Q = await make('sync1'), w = (d, who = 'dongi') => d.rec('sudam.opp')?.[who]?.w || 0;
  P.win('dongi', 2); Q.win('dongi', 3); await P.go(); assert.equal(Object.keys((await api('GET', '/me/export', null, P.acc.access)).progress || {}).length, 0, 'progress is sent although nobody turned it on');
  L.m = P.disk; await P.acc.progressOn(); await P.go(); await Q.go(); await P.go(); assert.deepEqual([w(P), w(Q)], [5, 5], 'what was won on two devices is not put together');
  P.win('dongi'); Q.win('dongi'); Q.win('dolsoe'); await P.go(); await Q.go(); await P.go(); assert.deepEqual([w(P), w(Q), w(P, 'dolsoe')], [7, 7, 1], 'both played away from the network and one of them lost what it did');
  // the reply is lost, and the other device goes on meanwhile: sent again, and counted once
  const send = P.acc.saveProgress; P.win('dongi'); P.acc.saveProgress = async (b) => { await send(b); throw new Error('cut'); }; await P.go(); P.acc.saveProgress = send; Q.win('dongi'); await Q.go(); P.win('dongi'); await P.go(); await Q.go(); await P.go();
  assert.deepEqual([w(P), w(Q)], [10, 10], 'a reply lost on the way counts a win twice, or not at all');
  // erased on one: erased on the other
  L.m = P.disk; P.store.eraseRecord('sudam.opp'); await P.go(); await Q.go(); assert.deepEqual([w(P), w(Q)], [0, 0], 'an erased record comes back from the other device');
  // off and on again, by turns: nothing doubles
  P.win('dongi', 4); await P.go(); await Q.go(); L.m = P.disk; await P.acc.progressOff(); assert.equal((await api('GET', '/me/export', null, P.acc.access)).progress, null); Q.win('dongi'); await Q.go(); L.m = Q.disk; await Q.acc.progressOn(); await Q.go(); await P.go(); await Q.go(); assert.deepEqual([w(P), w(Q)], [5, 5]);
  // another player on the same device: neither gets the other's records, and each finds their own again
  await ready('sync2', '다른이'); L.m = P.disk; await P.acc.signOut(); await P.acc.dev('sync2'); await P.acc.progressOn(); await P.go(); assert.equal(w(P), 0, 'one player is given what another one won'); P.win('dolsoe'); await P.go();
  L.m = P.disk; await P.acc.signOut(); await P.acc.dev('sync1'); await P.go(); assert.deepEqual([w(P), w(P, 'dolsoe')], [5, 0]);
  await P.acc.remove(); at += 8 * 86400000; S.tick(); assert.equal(S.db.prepare('SELECT COUNT(*) n FROM progress').get().n, 1, 'progress outlives the account'); await S.close();
}

// ---- a new server can be taken back: the one before it opens the file it leaves
{ const old = openDb(); assert.equal(old.prepare('PRAGMA user_version').get().user_version, 3); assert.ok(old.prepare("SELECT 1 FROM pragma_table_info('sessions') WHERE name = 'used'").get()); }
const { execFileSync } = await import('node:child_process');
execFileSync(process.execPath, ['--no-warnings', new URL('./synccheckpointtest.mjs', import.meta.url).pathname], { stdio: 'inherit', timeout: 30000 });
execFileSync(process.execPath, ['--no-warnings', new URL('./seatleasetest.mjs', import.meta.url).pathname], { stdio: 'inherit', timeout: 30000 });
console.log('stability: records, sign-in, results and copies survive failed writes, lost replies and two windows');
process.exit(0);
