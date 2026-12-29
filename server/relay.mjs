// The relay for 둘이서: two devices meet at a table, the server names one of them the 판주 (the one that runs the game)
// at random and hands every message from one to the other. It never looks inside a game.
// Tables are of three kinds: quick (rated; a queue that pairs players of like strength, not listed), open (listed for
// anyone to take, not rated) and friend (by code or link only, not rated). Without accounts (tests) a table is free.
// A device that drops keeps its seat for a while and may come back with its seat key; a 판주 that stays connected but
// sends no board for too long (its app left in the background) loses the game. When a game ends both devices report
// the result; the server compares the two reports and records the game (and, for a quick game, the new ratings).
//   node server/relay.mjs            (PORT, default 8787; DELAY_MS delays every message, for testing lag)
import { WebSocketServer } from 'ws';
import { randomInt, randomBytes } from 'node:crypto';

const PORT = +process.env.PORT || 8787, MAX_MSG = 256 * 1024, ROOM_IDLE_MS = 10 * 60 * 1000;
const OVER_KEEP_MS = 120000, AWAY_MS = +process.env.AWAY_MS || 30000, STALL_MS = +process.env.STALL_MS || 20000, DELAY_MS = +process.env.DELAY_MS || 0;
const REPORT_MS = 10000, REMATCH_MS = 20000;
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const tell = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const later = (f) => { if (DELAY_MS) setTimeout(f, DELAY_MS); else f(); };
// how far apart two ratings may be, for a player who has waited ms: 75 points, 15 more each second, no limit after 40 s;
// half as wide again while the rating is still provisional
export const reach = (ms, rd) => (ms >= 40000 ? Infinity : (75 + 15 * ms / 1000) * (rd > 110 ? 1.5 : 1));

// opts: a port number, or { server, path } to share an HTTP server, and these, all optional:
//   minV          the oldest link version let in
//   ticket(t)     the player's id for a ticket from the lobby, or 0 (with it, only signed-in players get in)
//   nameOf(id), ratingOf(id) -> { r, rd }
//   onStart(kind, a, b, at) -> game id;  onEnd(id, result, how, { reports, flags, at }) -> { rated, a: {before, after, rd}, b: {...} }
//   suspect(id)   true for a player not to be made the 판주 against a trusted one
//   ipOf(req)     the caller's address
export function startRelay(opts = PORT) {
  const o = typeof opts === 'number' ? { port: opts } : opts;
  const rooms = new Map(), lastOpp = new Map(); // code -> room; player -> { id, at }
  const newCode = () => { let c; do { c = ''; for (let i = 0; i < 6; i++) c += CODE_ABC[randomInt(CODE_ABC.length)]; } while (rooms.has(c)); return c; };
  const wss = new WebSocketServer(o.server ? { server: o.server, path: o.path || '/play', maxPayload: MAX_MSG } : { port: o.port, maxPayload: MAX_MSG });
  // per address: how many links at once; per link: how many messages a second (a game sends about twenty)
  const perIp = new Map(), MAX_LINKS = +process.env.MAX_LINKS || 20, MAX_RATE = 300;
  let draining = false;
  // What the accounts say about a player is asked, never relied on: an answer that fails (the disk full, the file locked)
  // must not stop two people from playing
  const ask = (f, instead) => { try { return f(); } catch (e) { console.error('relay', e.message); return instead; } };
  const suspect = (id) => !!(id && o.suspect && ask(() => o.suspect(id), false)), ratingOf = (id) => (id && o.ratingOf ? ask(() => o.ratingOf(id), null) : null), nameOf = (id) => (id && o.nameOf ? ask(() => o.nameOf(id), null) : null);
  // The ledger: a game is written down when it starts and when it ends, and what could not be written stays here and is
  // tried again until it is, whether or not the table still stands. Each entry is written in order: start, then end
  const ledger = new Set(), LEDGER_MAX = 2000;
  const settle = (e) => {
    try {
      if (!e.id) e.id = o.onStart ? o.onStart(e.kind, e.a, e.b, e.at) : null;
      if (e.end) { const r = o.onEnd ? o.onEnd(e.id, e.end.result, e.end.how, { ...e.end.extra, at: e.end.at }) : null; ledger.delete(e); e.done = true; e.end.then(r); }
      return true;
    } catch (err) { if (!e.failed) console.error('a game could not be written down; it will be tried again:', err.message); e.failed = true; if (e.end) { ledger.delete(e); ledger.add(e); if (ledger.size > LEDGER_MAX) ledger.delete(ledger.values().next().value); } return false; }
  };

  const begin = (room) => {
    // the 판주 is drawn by lot, unless just one of the two is not trusted (see accounts.suspect), or failing that just
    // one says it is a weak device: then the other runs the game
    const [a, b] = room.seats, sa = suspect(a.player), sb = suspect(b.player);
    const host = sa !== sb ? (sa ? 1 : 0) : a.weak !== b.weak ? (a.weak ? 1 : 0) : randomInt(2), seed = randomInt(1, 60000);
    room.started = true; room.hostAt = Date.now(); room.startAt = Date.now();
    room.seats.forEach((s, i) => { s.role = i === host ? 'host' : 'guest'; });
    const H = room.seats[host], G = room.seats[1 - host];
    if (room.kind === 'quick' && H.player && G.player) { lastOpp.set(H.player, { id: G.player, at: Date.now() }); lastOpp.set(G.player, { id: H.player, at: Date.now() }); }
    room.entry = o.onStart && room.kind !== 'free' ? { kind: room.kind, a: H.player, b: G.player, at: o.now ? o.now() : Date.now(), id: null, end: null } : null;
    if (room.entry) settle(room.entry);
    for (const s of room.seats) {
      const other = s === H ? G : H, rk = ratingOf(other.player);
      tell(s.ws, { s: 'ready', role: s.role, seed, kind: room.kind, peer: nameOf(other.player), peerRating: rk ? { r: Math.round(rk.r), rd: Math.round(rk.rd) } : null });
    }
  };
  // the game is over: work out the result from what the relay saw and what the devices reported, and record it once
  const record = (room) => {
    if (room.recorded) return; room.recorded = true;
    let result, how;
    if (room.loser) { result = room.loser.role === 'host' ? 'b' : 'a'; how = room.why; }
    else {
      const side = (w) => (w === 0 ? 'a' : w === 1 ? 'b' : w === -1 ? 'draw' : null);
      const h = room.reports.host, g = room.reports.guest, rh = h && side(h.w), rg = g && side(g.w);
      if (rh && rg) { result = rh === rg ? rh : 'disputed'; how = rh === rg ? h.how : 'disputed'; }
      else if (rh || rg) { result = rh || rg; how = (h || g).how; }
      else { result = 'void'; how = 'none'; }
    }
    room.result = result;
    const entry = room.entry; if (!entry || !o.onEnd || entry.end) return;
    const side = (w) => (w === 0 ? 'a' : w === 1 ? 'b' : w === -1 ? 'draw' : undefined), rh = room.reports.host, rg = room.reports.guest;
    const seats = room.seats.map((s) => [s, s.role]); // (as they were in this game: a rematch draws the roles anew)
    entry.end = { result, how, at: o.now ? o.now() : Date.now(), extra: { reports: { a: rh && side(rh.w), b: rg && side(rg.w) }, flags: [...room.flags] },
      then: (r) => { if (r && r.rated) for (const [s, role] of seats) { const me = role === 'host' ? r.a : r.b; tell(s.ws, { s: 'rating', ...me }); s.rating = me; } } };
    settle(entry);
  };
  const recordIfDue = (room, now) => { if (room.over && !room.recorded && now - room.overAt > REPORT_MS) record(room); };
  // A terminal host report is not the end of the guest's recovery window.
  // Until the report deadline, a guest that has not seen that board can
  // resume its retained seat and request the full terminal board as usual.
  const terminalRecovery = (room, seat) => room.over && !room.loser && !room.recorded && !draining &&
    seat.role === 'guest' && !room.reports.guest && [-1, 0, 1].includes(room.reports.host?.w) &&
    Date.now() - room.overAt <= REPORT_MS &&
    room.seats.some(s => s.role === 'host' && s.ws?.readyState === 1);
  const finish = (room, loserSeat, why) => {
    if (room.over) return; room.over = true; room.overAt = Date.now(); room.loser = loserSeat; room.why = why;
    for (const s of room.seats) tell(s.ws, s === loserSeat ? { s: 'lost', why } : { s: 'left', why });
    record(room);
  };
  // two quick players may meet: same app version, not the same person, not the opponent of the last game a moment ago,
  // and close enough in rating for both of them; the closer the better (Infinity: no)
  const fit = (x, y, now) => {
    const a = x.seats[0], b = y.seats[0];
    if (!a || !b || !a.ws || !b.ws || a.v !== b.v || a.player && a.player === b.player) return Infinity;
    const la = lastOpp.get(a.player); if (la && la.id === b.player && now - la.at < REMATCH_MS) return Infinity;
    const d = Math.abs((a.r || 1500) - (b.r || 1500));
    return d <= reach(now - x.at, a.rd || 350) && d <= reach(now - y.at, b.rd || 350) ? d : Infinity;
  };
  const waitingQuick = () => [...rooms.values()].filter((r) => r.kind === 'quick' && !r.started && !r.over && r.seats.length === 1 && r.seats[0].ws);

  wss.on('connection', (ws, req) => {
    const ip = o.ipOf ? o.ipOf(req) : req.socket.remoteAddress || '', n = (perIp.get(ip) || 0) + 1; perIp.set(ip, n);
    ws.on('close', () => { const k = perIp.get(ip) - 1; if (k > 0) perIp.set(ip, k); else perIp.delete(ip); });
    if (n > MAX_LINKS) { tell(ws, { s: 'error', why: 'busy' }); ws.close(); return; }
    let rateAt = 0, rateN = 0;
    const q = (URL.parse(req.url, 'http://x') || new URL('http://x/')).searchParams, key = q.get('seat') || '';
    let code = (q.get('room') || '').slice(0, 16).toUpperCase();
    if (!/^[A-Z0-9]{3,16}$/.test(code)) { tell(ws, { s: 'error', why: 'room' }); ws.close(); return; }
    // every kind of device (web, Android, iOS) speaks the same link; what must match is its version. An app too old for
    // this server, or two apps of different versions, are told so and asked to update
    const v = +q.get('v') || 0, weak = q.get('pw') === '0';
    if (o.minV && v < o.minV) { tell(ws, { s: 'error', why: 'version', need: o.minV }); ws.close(); return; }
    let player = 0;
    if (o.ticket && !key) { player = ask(() => o.ticket(q.get('ticket') || ''), 0); if (!player) { tell(ws, { s: 'error', why: 'login' }); ws.close(); return; } }
    const kind = !o.ticket ? 'free' : q.get('quick') === '1' ? 'quick' : q.get('pub') === '1' ? 'open' : 'friend';
    let seat = null;

    if (key) {
      // coming back to a seat
      const room = rooms.get(code); seat = room ? room.seats.find((s) => s.key === key) : null;
      if (!seat) { tell(ws, { s: 'error', why: 'gone' }); ws.close(); return; } // the room is not known (any more): the server was restarted, or too long has passed
      recordIfDue(room, Date.now()); // a rejoin just past the deadline need not wait for the next sweep
      const recoveringTerminal = terminalRecovery(room, seat);
      if (room.over && !recoveringTerminal) { tell(ws, room.loser ? { s: room.loser === seat ? 'lost' : 'left', why: room.why } : { s: 'over', result: room.result }); if (seat.rating) tell(ws, { s: 'rating', ...seat.rating }); ws.close(); return; } // came back too late
      if (recoveringTerminal) room.again = null; // a new seat visit retires an unanswered rematch request
      if (seat.ws && seat.ws !== ws) try { seat.ws.close(); } catch (_) { /* the old link */ }
      seat.ws = ws; seat.goneAt = 0; if (seat.role === 'host') room.hostAt = Date.now();
      // This transition retires the old rematch request even if the old
      // guest socket still looked alive. Let both result panels retire it.
      const visit = recoveringTerminal ? { terminal: true } : {};
      tell(ws, { s: 'rejoined', role: seat.role, ...visit });
      for (const s of room.seats) if (s !== seat) tell(s.ws, { s: 'back', ...visit });
    } else {
      if (draining) { tell(ws, { s: 'error', why: 'restart' }); ws.close(); return; } // being restarted: no new games for a moment
      const rk = ratingOf(player);
      seat = { key: randomBytes(12).toString('hex'), ws, role: null, goneAt: 0, player, v, weak, r: rk ? rk.r : 1500, rd: rk ? rk.rd : 350, room: null };
      let room;
      if (kind === 'quick') {
        // the closest waiting player within reach, or a new place in the queue
        const now = Date.now(), me = { seats: [seat], at: now }; let best = null, bd = Infinity;
        for (const r of waitingQuick()) { const d = fit(r, me, now); if (d < bd) { bd = d; best = r; } }
        room = best || { code: newCode(), kind, seats: [], at: now, started: false, over: false, hostAt: 0, reports: {}, flags: new Set() };
      } else {
        room = rooms.get(code) || { code, kind, seats: [], at: Date.now(), started: false, over: false, hostAt: 0, reports: {}, flags: new Set(), nick: nameOf(player), r: seat.r, rd: seat.rd };
        if (room.kind === 'quick') { tell(ws, { s: 'error', why: 'full' }); ws.close(); return; } // a quick table is not joined by its code
        if (room.seats.length >= 2 || room.started) { tell(ws, { s: 'error', why: 'full' }); ws.close(); return; }
        if (room.seats.length && room.seats[0].v !== v) { tell(ws, { s: 'error', why: 'version', need: Math.max(v, room.seats[0].v) }); if (room.seats[0].v < v) tell(room.seats[0].ws, { s: 'old', need: v }); ws.close(); return; }
        if (player && room.seats.some((s) => s.player === player)) { tell(ws, { s: 'error', why: 'self' }); ws.close(); return; } // not against oneself
      }
      rooms.set(room.code, room); seat.room = room; room.seats.push(seat);
      tell(ws, { s: 'joined', n: room.seats.length, seat: seat.key, code: room.code, kind: room.kind });
      if (room.seats.length === 2) begin(room);
    }

    ws.on('message', (data, isBinary) => {
      const room = seat.room; if (seat.ws !== ws) return; room.at = Date.now();
      const sec = (room.at / 1000) | 0; if (sec !== rateAt) { rateAt = sec; rateN = 0; } if (++rateN > MAX_RATE) { ws.close(); return; }
      if (isBinary) { if (seat.role === 'host') room.hostAt = Date.now(); }
      else if (data.length < 96) {
        let m = null; try { m = JSON.parse(data.toString()); } catch (_) { return; }
        // a device reports how its game ended: { s: 'over', w: 0 | 1 | -1, how }
        // the drawing device found something the rules do not allow in the boards it was sent: { s: 'flag', why }
        if (m && m.s === 'flag') { if (room.started && seat.role === 'guest' && room.flags.size < 8) room.flags.add(String(m.why || '').slice(0, 12)); return; }
        // one more game at the same table (a friend's or an open one, never a rated one): { s: 'again' }. The other device
        // is told; once both have asked, the table starts over with a new board and a new draw for the 판주
        if (m && m.s === 'again') {
          if (!room.over || room.kind === 'quick' || draining) return;
          const other = room.seats.find((s) => s !== seat); if (!other || !other.ws) { tell(ws, { s: 'gone' }); return; }
          room.again = room.again || new Set(); room.again.add(seat.key);
          if (room.again.size < 2) { tell(other.ws, { s: 'again' }); return; }
          if (!room.recorded) record(room);
          Object.assign(room, { over: false, recorded: false, loser: null, why: null, result: undefined, reports: {}, flags: new Set(), again: null, entry: null, overAt: 0 });
          begin(room); return;
        }
        if (m && m.s === 'over') {
          if (!room.started || !seat.role) return;
          recordIfDue(room, Date.now());
          if (room.recorded) return;
          if (!room.reports[seat.role]) room.reports[seat.role] = { w: m.w, how: String(m.how || '').slice(0, 12) };
          if (!room.over) { room.over = true; room.overAt = Date.now(); }
          if (room.reports.host && room.reports.guest) record(room);
          return;
        }
      }
      const peer = room.seats.find((s) => s !== seat);
      if (peer && peer.ws && peer.ws.readyState === 1) later(() => { if (peer.ws && peer.ws.readyState === 1) peer.ws.send(data, { binary: isBinary }); });
    });
    ws.on('close', () => {
      const room = seat.room; if (!room || seat.ws !== ws) return; seat.ws = null; seat.goneAt = Date.now();
      if (room.over) { for (const s of room.seats) tell(s.ws, { s: 'gone' }); return; } // (the room is kept a little longer, for a device that comes back late to learn how it ended)
      if (!room.started) { room.seats = room.seats.filter((s) => s !== seat); if (!room.seats.length) rooms.delete(room.code); return; }
      for (const s of room.seats) if (s !== seat) tell(s.ws, { s: 'away', ms: AWAY_MS });
    });
    ws.on('error', () => {});
    ws.on('pong', () => { ws.alive = true; });
  });

  let settleAt = 0, settleGap = 2000;
  const sweep = setInterval(() => {
    const now = Date.now();
    if (ledger.size && now - settleAt > settleGap) { settleGap = wss.settle() ? Math.min(60000, settleGap * 2) : 2000; settleAt = Date.now(); } // (a locked file holds the server up at each try, so the tries grow rarer)
    // the queue: as the waits grow, pairs come within reach. The later of the two moves to the earlier one's table
    const wq = waitingQuick().sort((a, b) => a.at - b.at);
    const pairs = [];
    for (let i = 0; i < wq.length; i++) for (let j = i + 1; j < wq.length; j++) { const d = fit(wq[i], wq[j], now); if (d < Infinity) pairs.push([d, wq[i], wq[j]]); }
    pairs.sort((x, y) => x[0] - y[0]);
    const used = new Set();
    for (const [, x, y] of pairs) {
      if (used.has(x) || used.has(y)) continue; used.add(x); used.add(y);
      const s = y.seats[0]; rooms.delete(y.code); y.seats = []; s.room = x; x.seats.push(s);
      tell(s.ws, { s: 'moved', code: x.code }); begin(x);
    }
    for (const [code, r] of rooms) {
      if (r.started && !r.over) {
        const gone = r.seats.find((s) => !s.ws && now - s.goneAt > AWAY_MS);
        if (gone) finish(r, gone, 'away'); // did not come back in time
        else { const h = r.seats.find((s) => s.role === 'host'); if (h && h.ws && r.seats.every((s) => s.ws) && now - r.hostAt > STALL_MS) finish(r, h, 'stall'); }
      }
      recordIfDue(r, now); // one report never came
      if (now - r.at > ROOM_IDLE_MS || (r.over ? now - (r.overAt || r.at) > OVER_KEEP_MS && !r.seats.some((s) => s.ws) : !r.seats.some((s) => s.ws) && (!r.started || now - r.at > AWAY_MS * 2))) {
        if (r.started && !r.over) { r.over = true; record(r); }
        for (const s of r.seats) if (s.ws) s.ws.close(); rooms.delete(code);
      }
    }
    for (const [p, l] of lastOpp) if (now - l.at > REMATCH_MS) lastOpp.delete(p);
  }, 1000);
  // a ping every 25 s keeps phone networks and proxies from dropping a quiet link, and finds links that died without a word
  const beat = setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (_) { /* closing */ } } }, 25000);
  sweep.unref(); beat.unref(); wss.on('close', () => { clearInterval(sweep); clearInterval(beat); });
  // the open tables anyone may sit at: one player waiting, the longest wait first
  wss.openRooms = (player, v) => { const out = []; for (const [code, r] of rooms) if (r.kind === 'open' && !r.started && !r.over && r.seats.length === 1 && r.seats[0].ws && r.seats[0].player !== player && (!v || r.seats[0].v === v)) out.push({ code, nick: r.nick, since: r.at, r: Math.round(r.r), rd: Math.round(r.rd) }); return out.sort((a, b) => a.since - b.since).slice(0, 30); };
  // how many are waiting for a quick game, and how many games are being played (shown in the lobby)
  wss.counts = () => ({ waiting: waitingQuick().length, playing: wss.playing() });
  // write down what is still in the ledger, up to the first that fails (it goes to the end, so one that never can be written
  // does not stand in the way of the others); how many games are left in it
  wss.settle = () => { for (const e of [...ledger]) if (!settle(e)) break; return ledger.size; };
  wss.playing = () => { let k = 0; for (const r of rooms.values()) if (r.started && !r.over) k++; return k; };
  // before a restart: take no new games and wait (up to ms) for those being played to end
  wss.drain = (ms) => new Promise((res) => { draining = true; const until = Date.now() + ms, t = setInterval(() => { if (!wss.playing() && !wss.settle() || Date.now() > until) { clearInterval(t); for (const r of rooms.values()) for (const s of r.seats) tell(s.ws, { s: 'error', why: 'restart' }); res(); } }, 250); });
  return wss;
}
if (import.meta.url === `file://${process.argv[1]}`) { startRelay(); console.log('relay on ' + PORT); }
