// Checks the wire format and the relay without a browser: a board packed and unpacked, two devices paired through the
// relay, a message carried each way, and a seat taken again after its link dropped. Run by CI.
import { encodeSnap, decodeSnap, packLand } from '../src/net.js';
import { startRelay } from './relay.mjs';
import assert from 'node:assert/strict';

// the format
const sol = [{ id: 7, x: 123.5, y: 456.25, yaw: 1.57, team: 1, engaged: 0.2, atari: 0, flash: 0, line: true, mode: 'cmd' }, { id: 65000, x: 1799.9, y: 839.9, yaw: -1.57, team: 0, engaged: 0, atari: 1, flash: 0.1, line: false, mode: 'guard' }];
const land = new Int8Array(3780).fill(-1); land.fill(0, 100, 700); land.fill(1, 2000, 2400); land[3779] = 2;
const S = decodeSnap(encodeSnap({ n: 3, tl: 99.5, holds: { 5: 12 } }, sol, [11, 12], packLand(land)), land.length);
assert.equal(S.head.tl, 99.5); assert.equal(S.sol.length, 2); assert.deepEqual(S.gone, [11, 12]);
assert.ok(Math.abs(S.sol[0].x - 123.5) < 0.05 && Math.abs(S.sol[0].y - 456.25) < 0.05 && S.sol[0].team === 1 && S.sol[0].eng && S.sol[0].line && S.sol[0].mode === 'cmd');
assert.ok(S.sol[1].id === 65000 && S.sol[1].atari && S.sol[1].flash && S.sol[1].mode === 'wall' && Math.abs(S.sol[1].yaw - (6.2832 - 1.57)) < 0.05);
assert.deepEqual(Array.from(S.land), Array.from(land));
assert.equal(decodeSnap(encodeSnap({ n: 1 }, [], [], null), 10).land, null);

// the relay
const PORT = 18787, wss = startRelay(PORT);
const open = (q) => new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/?room=${q}`); ws.binaryType = 'arraybuffer'; ws.got = []; ws.waiters = [];
  ws.onmessage = (e) => { const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; const w = ws.waiters.shift(); if (w) w(m); else ws.got.push(m); }; ws.onopen = () => res(ws); ws.onerror = rej; });
const next = (ws) => new Promise((res) => { if (ws.got.length) res(ws.got.shift()); else ws.waiters.push(res); });
const a = await open('ROOM1'), ja = await next(a); assert.equal(ja.s, 'joined'); assert.ok(ja.seat.length >= 16);
const b = await open('ROOM1'), jb = await next(b); assert.equal(jb.n, 2);
const ra = await next(a), rb = await next(b); assert.equal(ra.s, 'ready'); assert.equal(ra.seed, rb.seed); assert.notEqual(ra.role, rb.role);
a.send(JSON.stringify({ t: 'hb', id: 1, x: 5, y: 6 })); assert.deepEqual(await next(b), { t: 'hb', id: 1, x: 5, y: 6 });
b.send(new Uint8Array([1, 2, 3]).buffer); assert.deepEqual(Array.from(new Uint8Array(await next(a))), [1, 2, 3]);
const c = await open('ROOM1'); assert.equal((await next(c)).why, 'full');
b.close(); assert.equal((await next(a)).s, 'away');
const b2 = await open('ROOM1&seat=' + jb.seat); assert.equal((await next(b2)).role, rb.role); assert.equal((await next(a)).s, 'back');
const bad = await open('ROOM1&seat=nope'); assert.equal((await next(bad)).why, 'gone');
a.close(); b2.close(); wss.close();
await import('./stalltest.mjs');
await import('./bandtest.mjs');
await import('./lobbytest.mjs');
await import('./accounttest.mjs');
console.log('net ok'); process.exit(0);
