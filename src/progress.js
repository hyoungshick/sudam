// The progress of 익히기 and 혼자서, the same on every device the player signs in on (only if the player turned it on).
// Every device goes on by itself, also without a network, and meets the others at the server's copy. What was agreed there last
// is kept here as the base, so what this device did since and what the others did since are put together by the same rule
// as two windows are (store.js): wins add up, a best stays the best, an erased record is erased everywhere.
//   state (sudam.sync): { id: whose, g: which copy (a new one begins whenever it is turned on), v: its version, base, sent }
//   sent: what was sent and not answered yet. It is sent again as it was, and the server knows it by its mark, so a reply lost on
//   the way never counts a win twice. held: the same for other players who use this device, with their records
import { read, stash, mergeRecord, storedRecord, replaceRecord, onStoreSaved } from './store.js';
export const SYNCED = ['sudam.scen', 'sudam.opp', 'sudam.best', 'sudam.scenes', 'sudam.skip', 'sudam.learn'];
const KEY = 'sudam.sync', same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const blank = (d) => !SYNCED.some((k) => d[k] && Object.keys(d[k]).length);
const load = () => { try { const s = JSON.parse(read(KEY) || 'null'); return s && s.id ? s : null; } catch (_) { return null; } };
export const syncKnown = () => !!load();
const here = () => Object.fromEntries(SYNCED.map((k) => [k, storedRecord(k) || {}]));

export function makeSync(acc, { wait = 4000, settle = 1000 } = {}) {
  let timer = 0, busy = null, again = false, leading = null, ended = false;
  // one window speaks for the device, for as long as it is open: two would each read what the other had not finished writing
  const lead = () => leading || (leading = !globalThis.navigator?.locks ? Promise.resolve() : new Promise((ok) => {
    navigator.locks.request('sudam.sync', () => new Promise((end) => { S.quit = end; setTimeout(ok, settle); })).catch(ok);
  }));
  const on = () => !ended && !!acc.player?.progress;
  const start = (st, id) => { // whose records are on this device now
    if (st && st.id === id) return st;
    const held = st ? { ...st.held, [st.id]: { g: st.g, v: st.v, base: st.base, sent: st.sent, all: here() } } : {}, mine = held[id]; delete held[id];
    if (st && !stash(KEY, JSON.stringify({ ...(mine || { g: 0, v: 0, base: {} }), id, held, all: undefined }))) return null;
    if (st) for (const k of SYNCED) replaceRecord(k, (mine && mine.all[k]) || {}); // (the records of whoever played here before are put away, not mixed in)
    return st ? load() : { id, g: 0, v: 0, base: {}, held };
  };
  const keep = (st) => stash(KEY, JSON.stringify(st));
  // the server's copy is newer: put it together with what was done here since the base
  const take = (st, r) => {
    const fresh = r.g !== st.g; if (fresh && blank(r.data)) st.base = {}; // (a new and empty copy: what is here goes there whole)
    const now = here(), all = {}; for (const k of SYNCED) all[k] = mergeRecord(k, st.base[k] || {}, now[k], r.data[k] || {});
    st.g = r.g; st.v = r.v; st.base = r.data; if (!keep(st)) throw new Error('no room');
    for (const k of SYNCED) if (!same(all[k], now[k])) replaceRecord(k, all[k]);
  };
  const run = async () => {
    await lead(); const id = acc.player?.id; if (!on()) return;
    let st = start(load(), id); if (!st) return;
    const mine = () => on() && acc.player.id === id;
    for (let i = 0; i < 6; i++) {
      if (!st.sent) {
        const now = here();
        if (st.g && same(now, st.base)) { const r = await acc.progress(st.v, st.g); if (!mine() || r.status !== 200) return; if (r.data) take(st, r); return; }
        st.sent = { save: Math.random().toString(36).slice(2, 12) + Date.now().toString(36), g: st.g, v: st.v, data: now }; if (!keep(st)) return;
      }
      const sent = st.sent, r = await acc.saveProgress(sent); if (!mine()) return;
      if (r.error === 'form' || r.error === 'big') { delete st.sent; keep(st); return; }
      if (r.status !== 200) return; // (sent again later, just as it is)
      delete st.sent;
      if (r.took) { st.base = sent.data; st.g = r.g; st.v = r.v; if (!keep(st)) return; }
      if (r.data) take(st, r);
      if (r.took && same(here(), st.base)) return;
    }
  };
  const S = {
    now: () => { clearTimeout(timer); timer = 0; if (busy) { again = true; return busy; } busy = run().catch(() => {}).finally(() => { busy = null; if (again) { again = false; S.soon(); } }); return busy; },
    soon: () => { if (on() && !timer) { timer = setTimeout(S.now, wait); timer.unref?.(); } },
    end: () => { ended = true; clearTimeout(timer); S.quit?.(); },
  };
  onStoreSaved((k) => { if (!k || SYNCED.includes(k)) S.soon(); });
  return S;
}
