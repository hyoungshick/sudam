// The relay for 둘이서: two devices join a room by its code, the server names one of them the 판주 (the one that runs the
// game) at random and hands every message from one to the other. It never looks inside a game.
// A device that drops keeps its seat for a while and may come back with its seat key; a 판주 that stays connected but
// sends no board for too long (its app left in the background) loses the game.
//   node server/relay.mjs            (PORT, default 8787; DELAY_MS delays every message, for testing lag)
import { WebSocketServer } from 'ws';
import { randomInt, randomBytes } from 'node:crypto';

const PORT = +process.env.PORT || 8787, MAX_MSG = 256 * 1024, ROOM_IDLE_MS = 10 * 60 * 1000;
const OVER_KEEP_MS = 120000, AWAY_MS = +process.env.AWAY_MS || 30000, STALL_MS = +process.env.STALL_MS || 20000, DELAY_MS = +process.env.DELAY_MS || 0;
const rooms = new Map();
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do { c = ''; for (let i = 0; i < 6; i++) c += CODE_ABC[randomInt(CODE_ABC.length)]; } while (rooms.has(c)); return c; }; // code -> { seats: [{ key, ws, role, goneAt }], at, started, over, hostAt }
const tell = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const later = (f) => { if (DELAY_MS) setTimeout(f, DELAY_MS); else f(); };

function finish(code, room, loserSeat, why) {
  if (room.over) return; room.over = true; room.overAt = Date.now(); room.loser = loserSeat; room.why = why;
  for (const s of room.seats) tell(s.ws, s === loserSeat ? { s: 'lost', why } : { s: 'left', why });
}

// opts: a port number, or { server, path } to share an HTTP server, { minV } the oldest link version let in, and { ticket } to let in only signed-in players:
// ticket(t) gives the player's id for a ticket from the lobby, or null
export function startRelay(opts = PORT) {
  const o = typeof opts === 'number' ? { port: opts } : opts;
  const wss = new WebSocketServer(o.server ? { server: o.server, path: o.path || '/play', maxPayload: MAX_MSG } : { port: o.port, maxPayload: MAX_MSG });
  // per address: how many links at once; per link: how many messages a second (a game sends about twenty)
  const perIp = new Map(), MAX_LINKS = +process.env.MAX_LINKS || 20, MAX_RATE = 300;
  let draining = false;
  wss.on('connection', (ws, req) => {
    const ip = o.ipOf ? o.ipOf(req) : req.socket.remoteAddress || '', n = (perIp.get(ip) || 0) + 1; perIp.set(ip, n);
    ws.on('close', () => { const k = perIp.get(ip) - 1; if (k > 0) perIp.set(ip, k); else perIp.delete(ip); });
    if (n > MAX_LINKS) { tell(ws, { s: 'error', why: 'busy' }); ws.close(); return; }
    let rateAt = 0, rateN = 0;
    const q = new URL(req.url, 'http://x').searchParams, key = q.get('seat') || '', quick = q.get('quick') === '1', pub = quick || q.get('pub') === '1';
    let code = (q.get('room') || '').slice(0, 16).toUpperCase();
    if (!/^[A-Z0-9]{3,16}$/.test(code)) { tell(ws, { s: 'error', why: 'room' }); ws.close(); return; }
    // every kind of device (web, Android, iOS) speaks the same link; what must match is its version. An app too old for
    // this server, or two apps of different versions, are told so and asked to update
    const v = +q.get('v') || 0, weak = q.get('pw') === '0';
    if (o.minV && v < o.minV) { tell(ws, { s: 'error', why: 'version', need: o.minV }); ws.close(); return; }
    let player = 0;
    if (o.ticket && !key) { player = o.ticket(q.get('ticket') || ''); if (!player) { tell(ws, { s: 'error', why: 'login' }); ws.close(); return; } }
    // quick play: sit at the open table that has waited longest (not one's own), or open a new one for the next comer
    if (quick && !key) {
      let best = null;
      for (const [c, r] of rooms) if (r.pub && !r.started && !r.over && r.seats.length === 1 && r.seats[0].ws && r.seats[0].v === v && r.seats[0].player !== player && (!best || r.at < best[1].at)) best = [c, r];
      code = best ? best[0] : newCode();
    }
    let room = rooms.get(code), seat = null;
    if (key) {
      // coming back to a seat
      seat = room ? room.seats.find((s) => s.key === key) : null;
      if (!seat) { tell(ws, { s: 'error', why: 'gone' }); ws.close(); return; } // the room is not known (any more): the server was restarted, or too long has passed
      if (room.over) { tell(ws, room.loser ? { s: room.loser === seat ? 'lost' : 'left', why: room.why } : { s: 'over' }); ws.close(); return; } // came back too late: the game was decided meanwhile
      if (seat.ws && seat.ws !== ws) try { seat.ws.close(); } catch (_) { /* the old link */ }
      seat.ws = ws; seat.goneAt = 0; if (seat.role === 'host') room.hostAt = Date.now();
      tell(ws, { s: 'rejoined', role: seat.role }); for (const s of room.seats) if (s !== seat) tell(s.ws, { s: 'back' });
    } else {
      if (draining) { tell(ws, { s: 'error', why: 'restart' }); ws.close(); return; } // being restarted: no new games for a moment
      if (!room) { room = { seats: [], at: Date.now(), started: false, over: false, hostAt: 0, pub, nick: o.nameOf && player ? o.nameOf(player) : null }; rooms.set(code, room); }
      if (room.seats.length >= 2 || room.started) { tell(ws, { s: 'error', why: 'full' }); ws.close(); return; }
      if (room.seats.length && room.seats[0].v !== v) { tell(ws, { s: 'error', why: 'version', need: Math.max(v, room.seats[0].v) }); if (room.seats[0].v < v) tell(room.seats[0].ws, { s: 'old', need: v }); ws.close(); return; }
      if (player && room.seats.some((s) => s.player === player)) { tell(ws, { s: 'error', why: 'self' }); ws.close(); return; } // not against oneself
      seat = { key: randomBytes(12).toString('hex'), ws, role: null, goneAt: 0, player, v, weak }; room.seats.push(seat);
      tell(ws, { s: 'joined', n: room.seats.length, seat: seat.key, code });
      if (room.seats.length === 2) {
        // the 판주 is drawn by lot, unless just one of the two says it is a weak device: then the other runs the game
        const [a, b] = room.seats, host = a.weak !== b.weak ? (a.weak ? 1 : 0) : randomInt(2), seed = randomInt(1, 60000); room.started = true; room.hostAt = Date.now();
        room.seats.forEach((s, i) => { s.role = i === host ? 'host' : 'guest'; const other = room.seats[1 - i]; tell(s.ws, { s: 'ready', role: s.role, seed, peer: o.nameOf && other.player ? o.nameOf(other.player) : null }); });
      }
    }
    ws.on('message', (data, isBinary) => {
      if (seat.ws !== ws) return; room.at = Date.now();
      const sec = (room.at / 1000) | 0; if (sec !== rateAt) { rateAt = sec; rateN = 0; } if (++rateN > MAX_RATE) { ws.close(); return; }
      if (isBinary) { if (seat.role === 'host') room.hostAt = Date.now(); }
      else if (data.length < 64) { let m = null; try { m = JSON.parse(data.toString()); } catch (_) { return; } if (m && m.s === 'over') { room.over = true; room.overAt = Date.now(); return; } }
      const peer = room.seats.find((s) => s !== seat);
      if (peer && peer.ws && peer.ws.readyState === 1) later(() => { if (peer.ws && peer.ws.readyState === 1) peer.ws.send(data, { binary: isBinary }); });
    });
    ws.on('close', () => {
      if (seat.ws !== ws) return; seat.ws = null; seat.goneAt = Date.now();
      if (room.over) { for (const s of room.seats) tell(s.ws, { s: 'gone' }); return; } // (the room itself is kept a little longer, for a device that comes back late to learn how it ended)
      if (!room.started) { room.seats = room.seats.filter((s) => s !== seat); if (!room.seats.length) rooms.delete(code); return; }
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
      if (now - r.at > ROOM_IDLE_MS || (r.over ? now - (r.overAt || r.at) > OVER_KEEP_MS && !r.seats.some((s) => s.ws) : !r.seats.some((s) => s.ws) && (!r.started || now - r.at > AWAY_MS * 2))) { for (const s of r.seats) if (s.ws) s.ws.close(); rooms.delete(code); }
    }
  }, 1000);
  // a ping every 25 s keeps phone networks and proxies from dropping a quiet link, and finds links that died without a word
  const beat = setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (_) { /* closing */ } } }, 25000);
  sweep.unref(); beat.unref(); wss.on('close', () => { clearInterval(sweep); clearInterval(beat); });
  // games being played now; and, before a restart: take no new games and wait (up to ms) for those to end
  // the open tables anyone may sit at: one player waiting, newest last
  wss.openRooms = (player, v) => { const out = []; for (const [code, r] of rooms) if (r.pub && !r.started && !r.over && r.seats.length === 1 && r.seats[0].ws && r.seats[0].player !== player && (!v || r.seats[0].v === v)) out.push({ code, nick: r.nick, since: r.at }); return out.sort((a, b) => a.since - b.since).slice(0, 30); };
  wss.playing = () => { let n = 0; for (const r of rooms.values()) if (r.started && !r.over) n++; return n; };
  wss.drain = (ms) => new Promise((res) => { draining = true; const until = Date.now() + ms, t = setInterval(() => { if (!wss.playing() || Date.now() > until) { clearInterval(t); for (const r of rooms.values()) for (const s of r.seats) tell(s.ws, { s: 'error', why: 'restart' }); res(); } }, 250); });
  return wss;
}
if (import.meta.url === `file://${process.argv[1]}`) { startRelay(); console.log('relay on ' + PORT); }
