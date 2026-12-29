// The one place the game reads and writes what it keeps on the device. Three things can go wrong, and all are met here:
//  - a write fails (private browsing, storage full or switched off): the game goes on, the player is told once, and what
//    could not be written is kept and tried again until it is
//  - the game is open in two windows: each has read the records into memory, so a plain write of the whole record would
//    undo what the other did since. A save therefore writes only what this window changed, on top of what is stored now
//  - a stored record cannot be read: the copy from before the last write is used instead of starting from nothing
// server/storagetest.mjs checks that nothing else calls localStorage.setItem, and server/stabilitytest.mjs these three.
const OLD = '.old', AGAIN_MS = 5000;
let failed = false, warn = null, timer = 0;
const waiting = new Map(); // key -> what still has to be written: () => true once it is
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (_) { return false; } };
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

function attempt(k, job) {
  if (job()) { waiting.delete(k); if (waiting.size || failed) flushStore(); return true; }
  waiting.set(k, job);
  if (!timer) { timer = setInterval(flushStore, AGAIN_MS); timer.unref?.(); }
  if (!failed) { failed = true; warn?.(); }
  return false;
}
// write whatever is still waiting; true when nothing is left
export function flushStore() {
  for (const [k, job] of [...waiting]) if (job()) waiting.delete(k); // (each on its own: one too large for the room left must not hold up the small ones)
  if (!waiting.size) { failed = false; if (timer) { clearInterval(timer); timer = 0; } }
  return !waiting.size;
}
export const put = (k, v) => attempt(k, () => write(k, v));
// something of use for a moment only (the board of the game being played): written if there is room, never waited for
export const stash = (k, v) => { if (write(k, v)) return true; try { localStorage.removeItem(k); } catch (_) { /* unavailable */ } return false; };
export const read = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
export const putJSON = (k, v) => put(k, JSON.stringify(v));
// forget a key: the stored value, the copy before it, and a write still waiting (which would bring it back)
export function drop(k) {
  waiting.delete(k);
  for (const x of [k, k + OLD]) try { localStorage.removeItem(x); } catch (_) { /* storage unavailable */ }
}
// fn runs on the first failed write, or right away if one already failed
export function onStoreFail(fn) { warn = fn; if (failed) fn(); }
export const storeFailed = () => failed;
// at start-up: find out now rather than after the first game is lost
export function probeStore() { if (write('__probe', '1')) try { localStorage.removeItem('__probe'); } catch (_) { /* ignore */ } else { failed = true; warn?.(); } }

// ---- records: plain objects of progress and settings, held in memory and shared by every open window
// What two windows both did to one number: wins and losses add up, a best stays the best, anything else goes to the later
const BOTH = { 'sudam.opp': (f) => (f === 'w' || f === 'l' ? 'add' : f === 's' ? 'max' : ''), 'sudam.scen': () => 'max', 'sudam.best': () => 'max' };
const whole = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
// base: what was stored when this window last looked; mine: this window's record; theirs: what is stored now
export const mergeRecord = (k, base, mine, theirs) => merge(base, mine, theirs, BOTH[k] || (() => ''));
function merge(base, mine, theirs, both) {
  const out = {};
  for (const f of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const b = base[f], m = mine[f], t = theirs[f]; let v;
    if (same(m, b)) v = t;
    else if (same(t, b)) v = m;
    else if (isRecord(m) && isRecord(t)) v = merge(isRecord(b) ? b : {}, m, t, both);
    else { const how = typeof m === 'number' ? both(f) : ''; v = how === 'add' ? whole(t) + whole(m) - whole(b) : how === 'max' ? Math.max(whole(t), whole(m)) : m; }
    if (v !== undefined) out[f] = v;
  }
  return out;
}
const parse = (s) => { try { const v = JSON.parse(s); return isRecord(v) ? v : null; } catch (_) { return null; } };
// A window sees what another one stored only a moment later, so two that save within that moment both start from the older
// record and the later write wipes the earlier one out. Each write is therefore signed: the record carries the marks of the
// last writes that are in it (_w, seen only here), and a window remembers for a while what it wrote. When its mark is
// missing from what is stored, its change was wiped out, and is made again on top.
const MARKS = '_w', MARKS_MAX = 64, REMEMBER_MS = 15000, wrote = new Map(); // key -> [{ id, base, mine, at }]
const self = Math.random().toString(36).slice(2, 8); let serial = 0;
const lately = (k) => { const l = (wrote.get(k) || []).filter((o) => Date.now() - o.at < REMEMBER_MS); wrote.set(k, l); return l; };
// what is stored under k now, with what was wiped out made again: { v, marks, again }. v is {} for nothing and the copy
// before it if it cannot be read; null if storage does not answer
function stored(k) {
  try {
    const s = localStorage.getItem(k); if (s === null) { wrote.delete(k); return { v: {}, marks: [], again: 0 }; } // (erased: nothing is brought back)
    let v = parse(s) || parse(localStorage.getItem(k + OLD)) || {}, again = 0; const marks = Array.isArray(v[MARKS]) ? v[MARKS] : []; delete v[MARKS];
    for (const o of lately(k)) if (!marks.includes(o.id)) { v = mergeRecord(k, o.base, o.mine, v); marks.push(o.id); again++; }
    return { v, marks, again };
  } catch (_) { return null; }
}
const BASE = new WeakMap(), LIVE = new Map(); // record -> base; key -> weak references to the records in memory
const become = (rec, v) => {
  for (const f of Object.keys(rec)) if (!(f in v)) delete rec[f];
  for (const f of Object.keys(v)) if (isRecord(rec[f]) && isRecord(v[f])) become(rec[f], v[f]); else rec[f] = v[f];
};
const live = (k) => { const refs = LIVE.get(k) || new Set(), out = []; for (const r of refs) { const rec = r.deref(); if (rec) out.push(rec); else refs.delete(r); } return out; };
// rec takes part in the keeping of k; base: what it was made from (weakly held, so a record read for a moment is let go)
export function shareRecord(k, rec, base) {
  if (!LIVE.has(k)) LIVE.set(k, new Set()); live(k); LIVE.get(k).add(new WeakRef(rec)); BASE.set(rec, copy(base)); return rec;
}
export function loadRecord(k) { const v = stored(k)?.v || {}; return shareRecord(k, v, v); }
const pull = (k, rec) => { const now = stored(k); if (now) { become(rec, mergeRecord(k, BASE.get(rec) || {}, copy(rec), now.v)); BASE.set(rec, copy(now.v)); } return now; }; // (a copy: rec takes parts of now.v over, and what this window changes in them must show against the base)
export function saveRecord(k, rec) {
  return attempt(k, () => {
    const op = { id: self + (++serial).toString(36), base: copy(BASE.get(rec)) || {}, mine: copy(rec), at: Date.now() }, now = pull(k, rec);
    if (!now) return false;
    let before = null; try { before = localStorage.getItem(k); } catch (_) { /* unavailable */ }
    if (!write(k, JSON.stringify({ ...rec, [MARKS]: [...now.marks, op.id].slice(-MARKS_MAX) }))) return false;
    if (!same(op.base, op.mine)) wrote.set(k, [...lately(k), op]);
    BASE.set(rec, copy(rec)); if (before !== null && parse(before)) write(k + OLD, before); // (no room for the copy is no failure)
    saved?.(k);
    return true;
  });
}
// erase k here and in every record of it that is held in memory
export function eraseRecord(k) { drop(k); wrote.delete(k); for (const rec of live(k)) { become(rec, {}); BASE.set(rec, {}); } saved?.(k); }
// what is stored under k, for progress.js; and another record in its place, here and in every window
export const storedRecord = (k) => stored(k)?.v || null;
export function replaceRecord(k, v) {
  const recs = live(k), rec = recs[0] || loadRecord(k); pull(k, rec); become(rec, copy(v)); saveRecord(k, rec); // (pull first: what it is made from is what is stored now)
  for (const o of recs.slice(1)) { become(o, copy(v)); BASE.set(o, copy(v)); }
}
// fn runs after a record was written or erased, here or in another window
let saved = null; export function onStoreSaved(fn) { saved = fn; }
// another window wrote: take over what it did (and fn, to show it)
let told = null; export function onStoreChange(fn) { told = fn; }
export function storeChanged(k) {
  let n = 0;
  for (const key of k ? [k] : [...LIVE.keys()]) { let lost = null; for (const rec of live(key)) { const now = pull(key, rec); if (now) n++; if (now?.again) lost = rec; } if (lost) saveRecord(key, lost); }
  if (n) { told?.(k); saved?.(k); }
}
try {
  globalThis.addEventListener?.('storage', (e) => { if (!e.storageArea || e.storageArea === localStorage) storeChanged(e.key); });
  globalThis.addEventListener?.('pagehide', () => { if (waiting.size) flushStore(); });
} catch (_) { /* no page */ }
