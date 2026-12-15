// The relay for 둘이서: two devices join a room by its code, the server names one of them the 판주 (the one that runs the
// game) at random and hands every message from one to the other. It never looks inside a game.
// A device that drops keeps its seat for a while and may come back with its seat key; a 판주 that stays connected but
// sends no board for too long (its app left in the background) loses the game.
//   node server/relay.mjs            (PORT, default 8787; DELAY_MS delays every message, for testing lag)
import { WebSocketServer } from 'ws';
import { randomInt, randomBytes } from 'node:crypto';

const PORT = +process.env.PORT || 8787, MAX_MSG = 256 * 1024, ROOM_IDLE_MS = 10 * 60 * 1000;
const AWAY_MS = +process.env.AWAY_MS || 30000, STALL_MS = +process.env.STALL_MS || 20000, DELAY_MS = +process.env.DELAY_MS || 0;
const rooms = new Map(); // code -> { seats: [{ key, ws, role, goneAt }], at, started, over, hostAt }
const tell = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const later = (f) => { if (DELAY_MS) setTimeout(f, DELAY_MS); else f(); };

function finish(code, room, loserSeat, why) {
  if (room.over) return; room.over = true;
  for (const s of room.seats) tell(s.ws, s === loserSeat ? { s: 'lost', why } : { s: 'left', why });
}

// opts: a port number, or { server, path } to share an HTTP server, { minV } the oldest link version let in, and { ticket } to let in only signed-in players:
// ticket(t) gives the player's id for a ticket from the lobby, or null
export function startRelay(opts = PORT) {
  const o = typeof opts === 'number' ? { port: opts } : opts;
  const wss = new WebSocketServer(o.server ? { server: o.server, path: o.path || '/play', maxPayload: MAX_MSG } : { port: o.port, maxPayload: MAX_MSG });
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://x').searchParams, code = (q.get('room') || '').slice(0, 16).toUpperCase(), key = q.get('seat') || '';
    if (!/^[A-Z0-9]{3,16}$/.test(code)) { tell(ws, { s: 'error', why: 'room' }); ws.close(); return; }
    // every kind of device (web, Android, iOS) speaks the same link; what must match is its version. An app too old for
    // this server, or two apps of different versions, are told so and asked to update
    const v = +q.get('v') || 0, weak = q.get('pw') === '0';
    if (o.minV && v < o.minV) { tell(ws, { s: 'error', why: 'version', need: o.minV }); ws.close(); return; }
    let player = 0;
    if (o.ticket && !key) { player = o.ticket(q.get('ticket') || ''); if (!player) { tell(ws, { s: 'error', why: 'login' }); ws.close(); return; } }
    let room = rooms.get(code), seat = null;
    if (key) {
      // coming back to a seat
      seat = room && !room.over ? room.seats.find((s) => s.key === key) : null;
      if (!seat) { tell(ws, { s: 'error', why: 'gone' }); ws.close(); return; }
      if (seat.ws && seat.ws !== ws) try { seat.ws.close(); } catch (_) { /* the old link */ }
      seat.ws = ws; seat.goneAt = 0; if (seat.role === 'host') room.hostAt = Date.now();
      tell(ws, { s: 'rejoined', role: seat.role }); for (const s of room.seats) if (s !== seat) tell(s.ws, { s: 'back' });
    } else {
      if (!room) { room = { seats: [], at: Date.now(), started: false, over: false, hostAt: 0 }; rooms.set(code, room); }
      if (room.seats.length >= 2 || room.started) { tell(ws, { s: 'error', why: 'full' }); ws.close(); return; }
      if (room.seats.length && room.seats[0].v !== v) { tell(ws, { s: 'error', why: 'version', need: Math.max(v, room.seats[0].v) }); if (room.seats[0].v < v) tell(room.seats[0].ws, { s: 'old', need: v }); ws.close(); return; }
      if (player && room.seats.some((s) => s.player === player)) { tell(ws, { s: 'error', why: 'self' }); ws.close(); return; } // not against oneself
      seat = { key: randomBytes(12).toString('hex'), ws, role: null, goneAt: 0, player, v, weak }; room.seats.push(seat);
      tell(ws, { s: 'joined', n: room.seats.length, seat: seat.key });
      if (room.seats.length === 2) {
        // the 판주 is drawn by lot, unless just one of the two says it is a weak device: then the other runs the game
        const [a, b] = room.seats, host = a.weak !== b.weak ? (a.weak ? 1 : 0) : randomInt(2), seed = randomInt(1, 60000); room.started = true; room.hostAt = Date.now();
        room.seats.forEach((s, i) => { s.role = i === host ? 'host' : 'guest'; const other = room.seats[1 - i]; tell(s.ws, { s: 'ready', role: s.role, seed, peer: o.nameOf && other.player ? o.nameOf(other.player) : null }); });
      }
    }
    ws.on('message', (data, isBinary) => {
      if (seat.ws !== ws) return; room.at = Date.now();
      if (isBinary) { if (seat.role === 'host') room.hostAt = Date.now(); }
      else if (data.length < 64) { let m = null; try { m = JSON.parse(data.toString()); } catch (_) { return; } if (m && m.s === 'over') { room.over = true; return; } }
      const peer = room.seats.find((s) => s !== seat);
      if (peer && peer.ws && peer.ws.readyState === 1) later(() => { if (peer.ws && peer.ws.readyState === 1) peer.ws.send(data, { binary: isBinary }); });
    });
    ws.on('close', () => {
      if (seat.ws !== ws) return; seat.ws = null; seat.goneAt = Date.now();
      if (!room.started || room.over) { room.seats = room.seats.filter((s) => s !== seat); if (room.over) for (const s of room.seats) tell(s.ws, { s: 'gone' }); if (!room.seats.some((s) => s.ws)) rooms.delete(code); return; }
      for (const s of room.seats) if (s !== seat) tell(s.ws, { s: 'away', ms: AWAY_MS });
    });
    ws.on('error', () => {});
    ws.on('pong', () => { ws.alive = true; });
  });
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, r] of rooms) {
      if (r.started && !r.over) {
        const gone = r.seats.find((s) => !s.ws && now - s.goneAt > AWAY_MS);
        if (gone) finish(code, r, gone, 'away'); // did not come back in time
        else { const h = r.seats.find((s) => s.role === 'host'); if (h && h.ws && r.seats.every((s) => s.ws) && now - r.hostAt > STALL_MS) finish(code, r, h, 'stall'); }
      }
      if (now - r.at > ROOM_IDLE_MS || !r.seats.some((s) => s.ws) && (r.over || !r.started || now - r.at > AWAY_MS * 2)) { for (const s of r.seats) if (s.ws) s.ws.close(); rooms.delete(code); }
    }
  }, 1000);
  // a ping every 25 s keeps phone networks and proxies from dropping a quiet link, and finds links that died without a word
  const beat = setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (_) { /* closing */ } } }, 25000);
  sweep.unref(); beat.unref(); wss.on('close', () => { clearInterval(sweep); clearInterval(beat); });
  return wss;
}
if (import.meta.url === `file://${process.argv[1]}`) { startRelay(); console.log('relay on ' + PORT); }
