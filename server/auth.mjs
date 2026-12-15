// Who is playing: Google sign-in checked on the server, our own session keys, and the player's chosen name.
// Nothing of the Google account is kept but a keyed hash of its id; no e-mail, name or picture is asked for or stored.
import { createHmac, createHash, randomBytes, createPublicKey, createVerify } from 'node:crypto';

const DAY = 86400000, SESSION_MS = 30 * DAY, NICK_EVERY_MS = 30 * DAY;
const b64u = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const sha = (s) => createHash('sha256').update(s).digest('hex');

// ---- Google ID tokens (RS256, checked against Google's published keys)
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs', ISS = ['accounts.google.com', 'https://accounts.google.com'];
export function googleVerifier({ clientIds, fetchKeys, now = () => Date.now() }) {
  let keys = null, keysUntil = 0;
  fetchKeys = fetchKeys || (async () => { const r = await fetch(GOOGLE_KEYS); if (!r.ok) throw new Error('keys'); const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || ''); return { keys: (await r.json()).keys, ttl: m ? +m[1] * 1000 : 3600000 }; });
  return async function verify(idToken) {
    const parts = String(idToken || '').split('.'); if (parts.length !== 3) throw new Error('form');
    let head, body; try { head = JSON.parse(b64u(parts[0])); body = JSON.parse(b64u(parts[1])); } catch (_) { throw new Error('form'); }
    if (head.alg !== 'RS256' || !head.kid) throw new Error('alg');
    if (!keys || now() > keysUntil || !keys.some((k) => k.kid === head.kid)) { const got = await fetchKeys(); keys = got.keys; keysUntil = now() + Math.min(got.ttl || 3600000, DAY); }
    const jwk = keys.find((k) => k.kid === head.kid); if (!jwk) throw new Error('key');
    const ok = createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(createPublicKey({ key: jwk, format: 'jwk' }), b64u(parts[2]));
    if (!ok) throw new Error('signature');
    if (!ISS.includes(body.iss)) throw new Error('issuer');
    if (!clientIds.includes(body.aud)) throw new Error('audience');
    if (!(body.exp * 1000 > now() - 60000)) throw new Error('expired');
    if (!body.sub) throw new Error('subject');
    return body.sub;
  };
}

// ---- names
const BANNED = ['admin', 'sudam', 'hersoft', '운영자', '관리자', '수담', 'fuck', 'shit', '씨발', '시발', '병신', '좆'];
export function nickProblem(nick) {
  if (typeof nick !== 'string') return 'form';
  const n = nick.normalize('NFC').trim();
  const len = [...n].length; if (len < 2 || len > 12) return 'length';
  if (!/^[\p{L}\p{N}_]+$/u.test(n)) return 'chars';
  const low = n.toLowerCase(); if (BANNED.some((w) => low.includes(w))) return 'banned';
  return '';
}

export function accounts(db, { secret, now = () => Date.now() }) {
  const gkey = (sub) => createHmac('sha256', secret).update('google:' + sub).digest('hex');
  const view = (p) => p && { id: p.id, nick: p.nick, since: p.created_at, nickFree: !p.nick_at || now() - p.nick_at >= NICK_EVERY_MS };
  const q = {
    byG: db.prepare('SELECT * FROM players WHERE gsub = ? AND deleted_at IS NULL'), add: db.prepare('INSERT INTO players (gsub, created_at) VALUES (?, ?)'),
    byId: db.prepare('SELECT * FROM players WHERE id = ? AND deleted_at IS NULL'), byNick: db.prepare('SELECT id FROM players WHERE nick = ?'),
    setNick: db.prepare('UPDATE players SET nick = ?, nick_at = ? WHERE id = ?'),
    addS: db.prepare('INSERT INTO sessions (token, player, expires_at, device) VALUES (?, ?, ?, ?)'), getS: db.prepare('SELECT * FROM sessions WHERE token = ?'),
    delS: db.prepare('DELETE FROM sessions WHERE token = ?'), delAllS: db.prepare('DELETE FROM sessions WHERE player = ?'), oldS: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    forget: db.prepare('UPDATE players SET gsub = NULL, nick = NULL, deleted_at = ? WHERE id = ?'),
  };
  return {
    // sign in (or sign up) with a checked Google id; returns a new session key, shown to the device once
    signIn(sub, device) {
      const g = gkey(sub); let p = q.byG.get(g);
      if (!p) { q.add.run(g, now()); p = q.byG.get(g); }
      const key = randomBytes(32).toString('base64url'); q.addS.run(sha(key), p.id, now() + SESSION_MS, String(device || '').slice(0, 40)); q.oldS.run(now());
      return { token: key, player: view(p) };
    },
    who(key) { if (!key) return null; const s = q.getS.get(sha(String(key))); if (!s || s.expires_at < now()) return null; return view(q.byId.get(s.player)); },
    signOut(key) { q.delS.run(sha(String(key))); },
    setNick(id, nick) {
      const why = nickProblem(nick); if (why) return { error: why };
      const n = nick.normalize('NFC').trim(), p = q.byId.get(id); if (!p) return { error: 'gone' };
      if (p.nick === n) return { player: view(p) };
      if (p.nick && p.nick_at && now() - p.nick_at < NICK_EVERY_MS) return { error: 'soon' };
      const other = q.byNick.get(n); if (other && other.id !== id) return { error: 'taken' };
      q.setNick.run(n, p.nick ? now() : null, id); return { player: view(q.byId.get(id)) };
    },
    // the account is forgotten: the Google hash and the name go, the row stays so past games still add up
    remove(id) { q.delAllS.run(id); q.forget.run(now(), id); },
    view: (id) => view(q.byId.get(id)),
  };
}
