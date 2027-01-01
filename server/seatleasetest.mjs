// The saved seat is shared by all tabs. Checking a Web Lock and immediately
// giving it back does not reserve the seat for the page that restores it.
import assert from 'node:assert/strict';
import { loadGame } from './host.mjs';
const A = await loadGame(), B = await loadGame();
const realTimer = globalThis.setTimeout;
const locks = new Map();
navigator.locks = {
  async request(name, options, fn) {
    if (typeof options === 'function') { fn = options; options = {}; }
    if (locks.has(name)) {
      if (options.ifAvailable) return fn(null);
      await locks.get(name);
      return this.request(name, options, fn);
    }
    let release; const done = new Promise(r => release = r);
    locks.set(name, done);
    try { return await fn({ name }); }
    finally { locks.delete(name); release(); }
  },
};
// The retry interval is virtual; the lock callback itself is asynchronous.
globalThis.setTimeout = (fn, ms, ...args) => realTimer(fn, ms === 200 ? 0 : ms, ...args);
const seat = { at: Date.now(), key: 'old-seat', code: 'SEAT01', role: 'guest', seed: 7 };
localStorage.setItem('sudam.seat', JSON.stringify(seat));
try {
  const [a,b] = await Promise.all([A.seatLeft(), B.seatLeft()]);
  const owners = [a,b].filter(Boolean).length;
  console.log('simultaneous restore:', JSON.stringify({ a: !!a, b: !!b, owners }));
  assert.equal(owners, 1, 'two tabs both restored one seat');
  const owner = a ? A : B, other = a ? B : A;
  // A separate game can finish without erasing the current owner's record.
  other.netStart('guest', 8);
  other.NET.seat='other-seat'; other.NET.code='SEAT02';
  other.keepSeat(); await Promise.resolve(); await Promise.resolve();
  assert.equal(JSON.parse(localStorage.getItem('sudam.seat')).key, seat.key, 'unowned tab overwrote saved seat');
  other.newGame('ai', true);
  assert.equal(JSON.parse(localStorage.getItem('sudam.seat')).key, seat.key, 'unowned tab erased saved seat');
  owner.NET.role='guest'; owner.newGame('ai', true);
  assert.equal(localStorage.getItem('sudam.seat'), null, 'owner failed to release its record');
  localStorage.setItem('sudam.seat', JSON.stringify({...seat, key:'next'}));
  assert.equal((await other.seatLeft())?.key,'next','seat cannot be reclaimed after normal release');
  other.NET.role='guest'; other.newGame('ai', true);
  assert.equal(localStorage.getItem('sudam.seat'), null);
  // Invalid record is checked while holding the lock and does not strand it.
  localStorage.setItem('sudam.seat', JSON.stringify({...seat, role:'host'}));
  assert.equal(await owner.seatLeft(), null);
  localStorage.setItem('sudam.seat', JSON.stringify(seat));
  assert.equal((await other.seatLeft())?.key,seat.key);
  other.NET.role='guest'; other.newGame('ai', true);
  // A previous tab may finish or replace the seat during the retry.
  const originalRequest = navigator.locks.request.bind(navigator.locks);
  let refused = false;
  navigator.locks.request = async (name, options, fn) => {
    if (!refused) {
      refused = true;
      localStorage.setItem('sudam.seat', JSON.stringify({...seat,key:'updated'}));
      return fn(null);
    }
    return originalRequest(name, options, fn);
  };
  localStorage.setItem('sudam.seat', JSON.stringify(seat));
  assert.equal((await owner.seatLeft())?.key,'updated','restore used a pre-lock snapshot');
  owner.NET.role='guest'; owner.newGame('ai',true);
  // Grant an outstanding request only after the match is gone. It must not
  // write a seat or keep a lock from a later valid restoration.
  let grant, requested;
  const waiting = new Promise(r=>requested=r);
  navigator.locks.request = async (name, options, fn) => {
    await new Promise(r=>{grant=r;requested();});
    return originalRequest(name, options, fn);
  };
  other.netStart('guest',9); other.NET.seat='late'; other.NET.code='SEAT04';
  other.keepSeat(); await waiting; other.newGame('ai',true);
  navigator.locks.request = originalRequest; grant();
  await Promise.resolve(); await Promise.resolve();
  localStorage.setItem('sudam.seat', JSON.stringify(seat));
  assert.equal((await owner.seatLeft())?.key,seat.key,'late acquisition stranded the lock');
  owner.NET.role='guest'; owner.newGame('ai',true);
  // An expired seat is removed only by the holder of the lease.
  localStorage.setItem('sudam.seat', JSON.stringify({...seat,at:Date.now()-120001}));
  assert.equal(await other.seatLeft(),null);
  assert.equal(localStorage.getItem('sudam.seat'),null);
  console.log('seat lease: simultaneous restore, external write/delete, release, invalid/expired board, updated snapshot and late acquisition ok');
} finally { globalThis.setTimeout=realTimer; }
process.exit(0);
