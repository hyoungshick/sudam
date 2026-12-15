// The relay for 둘이서: two devices join a room by its code, the server names one of them the 판주 (the one that runs the
// game) at random and hands every message from one to the other. It never looks inside a game.
//   node server/relay.mjs            (PORT, default 8787)
import { WebSocketServer } from 'ws';
import { randomInt } from 'node:crypto';

const PORT = +process.env.PORT || 8787, MAX_MSG = 256 * 1024, ROOM_IDLE_MS = 10 * 60 * 1000;
const rooms = new Map(); // code -> { peers: [ws, ws], at }
const tell = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };

export function startRelay(port = PORT) {
  const wss = new WebSocketServer({ port, maxPayload: MAX_MSG });
  wss.on('connection', (ws, req) => {
    const code = (new URL(req.url, 'http://x').searchParams.get('room') || '').slice(0, 16).toUpperCase();
    if (!/^[A-Z0-9]{3,16}$/.test(code)) { tell(ws, { s: 'error', why: 'room' }); ws.close(); return; }
    let room = rooms.get(code); if (!room) { room = { peers: [], at: Date.now() }; rooms.set(code, room); }
    if (room.peers.length >= 2) { tell(ws, { s: 'error', why: 'full' }); ws.close(); return; }
    room.peers.push(ws); ws.room = room; ws.code = code;
    tell(ws, { s: 'joined', n: room.peers.length });
    if (room.peers.length === 2) {
      const host = randomInt(2), seed = randomInt(1, 60000);
      room.peers.forEach((p, i) => tell(p, { s: 'ready', role: i === host ? 'host' : 'guest', seed }));
    }
    ws.on('message', (data, isBinary) => { room.at = Date.now(); const peer = room.peers.find((p) => p !== ws); if (peer && peer.readyState === 1) peer.send(data, { binary: isBinary }); });
    ws.on('close', () => {
      room.peers = room.peers.filter((p) => p !== ws);
      for (const p of room.peers) tell(p, { s: 'left' });
      if (!room.peers.length) rooms.delete(code);
    });
    ws.on('error', () => {});
  });
  const sweep = setInterval(() => { const now = Date.now(); for (const [code, r] of rooms) if (now - r.at > ROOM_IDLE_MS) { for (const p of r.peers) p.close(); rooms.delete(code); } }, 60000);
  sweep.unref();
  return wss;
}
if (import.meta.url === `file://${process.argv[1]}`) { startRelay(); console.log('relay on ' + PORT); }
