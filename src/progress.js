// The progress of 익히기 and 혼자서, the same on every device the player signs in on (only if the player turned it on).
// Every device goes on by itself, also without a network, and meets the others at the server's copy. What was agreed there last
// is kept here as the base, so what this device did since and what the others did since are put together by the same rule
// as two windows are (store.js): wins add up, a best stays the best, an erased record is erased everywhere.
//   state (sudam.sync): { id: whose, g: which copy (a new one begins whenever it is turned on), v: its version, base, sent }
//   sent: what was sent and not answered yet. It is sent again as it was, and the server knows it by its mark, so a reply lost on
//   the way never counts a win twice. held: the same for other players who use this device, with their records
import { checkpointRead, checkpointPut, checkpointRecord, checkpointApplied, flushStore, mergeRecord, storedRecord, onStoreSaved } from './store.js';
export const SYNCED = ['sudam.scen', 'sudam.opp', 'sudam.best', 'sudam.scenes', 'sudam.skip', 'sudam.learn'];
const KEY = 'sudam.sync', same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const blank = (d) => !SYNCED.some((k) => d[k] && Object.keys(d[k]).length);
const load = () => {
  const raw = checkpointRead(KEY); if (raw === null) return null;
  const s = JSON.parse(raw);
  if (!s || !s.id || typeof s.base !== 'object' || !s.base || !Number.isFinite(s.g) || !Number.isFinite(s.v)) throw new Error('unreadable sync checkpoint');
  return s;
};
export const syncKnown = () => { try { return !!load(); } catch (_) { return false; } };
const here = () => Object.fromEntries(SYNCED.map((k) => {
  const v = storedRecord(k); if (v === null) throw new Error('unreadable progress'); return [k, v];
}));
const mark = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36);

export function makeSync(acc, { wait = 4000, settle = 1000 } = {}) {
  let timer = 0, busy = null, again = false, leading = null, ended = false;
  // one window speaks for the device, for as long as it is open: two would each read what the other had not finished writing
  const lead = () => leading || (leading = !globalThis.navigator?.locks ? Promise.resolve() : new Promise((ok) => {
    navigator.locks.request('sudam.sync', () => new Promise((end) => { S.quit = end; setTimeout(ok, settle); })).catch(ok);
  }));
  const on = () => !ended && !!acc.player?.progress;
  const keep = (st) => checkpointPut(KEY, JSON.stringify(st));
  // Journal the replacement before touching any record. A failed record or
  // metadata write leaves the journal intact; no mixed account data goes out.
  const finish = (st) => {
    const p = st.pending; if (!p) return true;
    for (const k of p.keys) {
      if (p.done.includes(k)) continue;
      if (!checkpointApplied(k, p.mark)) {
        if (p.from !== undefined) {
          const latest = storedRecord(k); if (latest === null) return false;
          st.held[p.from].all[k] = latest; // changes before this record switched belong to the prior account
          if (!keep(st)) return false;
        }
        if (!checkpointRecord(k, p.mark, p.from === undefined ? p.before[k] : null, p.all[k] || {})) return false;
      }
      p.done.push(k); if (!keep(st)) return false;
    }
    delete st.pending; return keep(st);
  };
  const stage = (st, before, all, keys, from) => {
    if (!keys.length) return keep(st);
    const select = (data) => Object.fromEntries(keys.map(k => [k, data[k] || {}]));
    st.pending = { mark: '@sync:' + mark(), before: from === undefined ? select(before) : {}, all: select(all), keys, done: [], ...(from === undefined ? {} : { from }) };
    return keep(st) && finish(st);
  };
  const start = (st, id) => {
    if (st && !finish(st)) return null;
    if (st && st.id === id) return st;
    const current = here(), held = st ? { ...st.held, [st.id]: { g: st.g, v: st.v, base: st.base, sent: st.sent, all: current } } : {}, mine = held[id]; delete held[id];
    const next = { ...(mine || { g: 0, v: 0, base: {} }), id, held, all: undefined };
    if (st && !stage(next, current, mine?.all || {}, SYNCED, st.id)) return null;
    return next;
  };
  // The server's copy and the records it applies are committed together as a
  // recoverable journal. Do not advance the durable version ahead of the data.
  const take = (st, r) => {
    const fresh = r.g !== st.g; if (fresh && blank(r.data)) st.base = {};
    const now = here(), all = {}; for (const k of SYNCED) all[k] = mergeRecord(k, st.base[k] || {}, now[k], r.data[k] || {});
    st.g = r.g; st.v = r.v; st.base = r.data;
    return stage(st, now, all, SYNCED.filter(k => !same(all[k], now[k])));
  };
  // false: the device could not keep something, so try again by itself. A server that is out of reach or says no is not
  // asked again on a timer: the next save, or the game being looked at or back online, does that.
  const run = async () => {
    await lead(); const id = acc.player?.id; if (!on()) return;
    if (!flushStore()) return false; // never upload stale, partially saved local records
    let st = start(load(), id); if (!st) return false;
    const mine = () => on() && acc.player.id === id;
    const ask = async (send) => { try { return await send(); } catch (_) { return { status: 0 }; } }; // (no network is an answer too)
    for (let i = 0; i < 6; i++) {
      if (!st.sent) {
        const now = here();
        if (st.g && same(now, st.base)) {
          const r = await ask(() => acc.progress(st.v, st.g));
          if (!mine()) return;
          if (r.status !== 200) return;
          if (!flushStore()) return false;
          return !r.data || take(st, r);
        }
        st.sent = { save: mark(), g: st.g, v: st.v, data: now }; if (!keep(st)) return false;
      }
      const sent = st.sent, r = await ask(() => acc.saveProgress(sent)); if (!mine()) return;
      if (r.error === 'form' || r.error === 'big') { delete st.sent; return keep(st); }
      if (r.status !== 200) return; // (sent again later, just as it is)
      if (!flushStore()) return false;
      delete st.sent;
      if (r.took) { st.base = sent.data; st.g = r.g; st.v = r.v; }
      // A duplicate acknowledgement can also carry a newer server copy. The
      // marker is not retired until this copy too has a durable journal.
      if (r.data) { if (!take(st, r)) return false; }
      else if (r.took) { if (!keep(st)) return false; }
      else return;
      if (r.took && same(here(), st.base)) return;
    }
  };
  const S = {
    now: () => { clearTimeout(timer); timer = 0; if (busy) { again = true; return busy; } busy = run().catch(() => false).then(ok => { if (ok === false) again = true; }).finally(() => { busy = null; if (again) { again = false; S.soon(); } }); return busy; },
    soon: () => { if (on() && !timer) { timer = setTimeout(S.now, wait); timer.unref?.(); } },
    end: () => { ended = true; clearTimeout(timer); S.quit?.(); },
  };
  onStoreSaved((k) => { if (!k || SYNCED.includes(k)) S.soon(); });
  return S;
}
