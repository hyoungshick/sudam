// Who is playing. Sign-in is checked on the server (Google now, Apple when the iOS app comes); of the outside account
// only a keyed hash of its id is kept. Our own session is two keys: a short one sent with every call and a long one
// that is replaced each time it is used, so a copied key shows itself. Also here: consent and the guardian's consent for
// a child under 14, leaving with a week to think again, sanctions, and a log of what was done to an account.
import { createHmac, createHash, randomBytes, createPublicKey, createVerify, createCipheriv, createDecipheriv } from 'node:crypto';
import { tx } from './db.mjs';
import { rate, aged, START } from './glicko.mjs';

const MIN = 60000, DAY = 86400000;
export const T = {
  access: 30 * MIN, refresh: 30 * DAY, sessionMax: 180 * DAY, grace: 5 * MIN, // session keys
  nick: 30 * DAY, leave: 7 * DAY, rejoin: 30 * DAY,                      // a name change; leaving; signing up again
  guardian: 5 * DAY, guardianMail: 10 * MIN, guardianSends: 3,            // the guardian's answer; sending the e-mail again
  audit: 365 * DAY, sessions: 10,
};
const b64u = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const sha = (s) => createHash('sha256').update(s).digest('hex');
const rnd = (n = 32) => randomBytes(n).toString('base64url');

// ---- ID tokens of an OpenID provider (RS256, checked against the provider's published keys)
export function oidcVerifier({ issuers, keysUrl, clientIds, fetchKeys, now = () => Date.now() }) {
  let keys = null, keysUntil = 0;
  fetchKeys = fetchKeys || (async () => { const r = await fetch(keysUrl); if (!r.ok) throw new Error('keys'); const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || ''); return { keys: (await r.json()).keys, ttl: m ? +m[1] * 1000 : 3600000 }; });
  return async function verify(idToken) {
    const parts = String(idToken || '').split('.'); if (parts.length !== 3) throw new Error('form');
    let head, body; try { head = JSON.parse(b64u(parts[0])); body = JSON.parse(b64u(parts[1])); } catch (_) { throw new Error('form'); }
    if (head.alg !== 'RS256' || !head.kid) throw new Error('alg');
    if (!keys || now() > keysUntil || !keys.some((k) => k.kid === head.kid)) { const got = await fetchKeys(); keys = got.keys; keysUntil = now() + Math.min(got.ttl || 3600000, DAY); }
    const jwk = keys.find((k) => k.kid === head.kid); if (!jwk) throw new Error('key');
    const ok = createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(createPublicKey({ key: jwk, format: 'jwk' }), b64u(parts[2]));
    if (!ok) throw new Error('signature');
    if (!issuers.includes(body.iss)) throw new Error('issuer');
    if (!clientIds.includes(body.aud)) throw new Error('audience');
    if (!(body.exp * 1000 > now() - 60000)) throw new Error('expired');
    if (!body.sub) throw new Error('subject');
    return { sub: String(body.sub), nonce: body.nonce ? String(body.nonce) : '' };
  };
}
export const googleVerifier = (o) => oidcVerifier({ issuers: ['accounts.google.com', 'https://accounts.google.com'], keysUrl: 'https://www.googleapis.com/oauth2/v3/certs', ...o });
export const appleVerifier = (o) => oidcVerifier({ issuers: ['https://appleid.apple.com'], keysUrl: 'https://appleid.apple.com/auth/keys', ...o });

// ---- the server's secrets: "k2:newsecret,k1:oldsecret" (the first is used for new records, the rest still open old ones)
export function keyring(spec) {
  const all = String(spec || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => { const m = /^([a-z0-9]{1,8}):(.+)$/.exec(s); return m ? { id: m[1], key: m[2] } : { id: 'k1', key: s }; });
  if (!all.length) throw new Error('no secret');
  const sealKey = (k) => createHash('sha256').update(k.key + ':seal').digest();
  return {
    cur: all[0], all,
    hash: (k, what) => k.id + '$' + createHmac('sha256', k.key).update(what).digest('hex'),
    seal(text) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', sealKey(all[0]), iv); const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]); return all[0].id + '$' + [iv, ct, c.getAuthTag()].map((b) => b.toString('base64url')).join('.'); },
    open(sealed) { try { const [id, rest] = String(sealed).split('$'), k = all.find((x) => x.id === id), [iv, ct, tag] = rest.split('.').map((s) => Buffer.from(s, 'base64url')); const d = createDecipheriv('aes-256-gcm', sealKey(k), iv); d.setAuthTag(tag); return Buffer.concat([d.update(ct), d.final()]).toString('utf8'); } catch (_) { return null; } },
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
const cleanEmail = (e) => { e = String(e || '').trim(); return e.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/.test(e) ? e : ''; };
const maskEmail = (e) => String(e || '').replace(/^(.).*?(@.).*?(\.[^.]+)$/, '$1***$2***$3');
const PLATFORMS = ['web', 'android', 'ios'];

// mail: { ready, send({ to, subject, text }) }; legal: { terms, privacy } (the versions a new player must agree to);
// publicUrl: where this server is reached from outside (for the links in e-mails)
// under14: whether children under 14 may sign up (with a guardian's consent by e-mail); off, everyone confirms being 14 or older
export function accounts(db, { keys, now = () => Date.now(), mail = { ready: false }, legal = { terms: '0', privacy: '0' }, publicUrl = '', under14 = false }) {
  const P = (s) => db.prepare(s);
  const q = {
    byId: P('SELECT * FROM players WHERE id = ? AND deleted_at IS NULL'), byNick: P('SELECT * FROM players WHERE nick = ?'), add: P("INSERT INTO players (created_at, status) VALUES (?, 'new')"),
    idn: P('SELECT * FROM identities WHERE hash = ?'), addIdn: P('INSERT INTO identities (hash, provider, player) VALUES (?, ?, ?)'), rehash: P('UPDATE identities SET hash = ? WHERE hash = ?'),
    idns: P('SELECT * FROM identities WHERE player = ?'), delIdns: P('DELETE FROM identities WHERE player = ?'),
    tomb: P('SELECT * FROM tombstones WHERE hash = ?'), addTomb: P('INSERT OR REPLACE INTO tombstones (hash, until, why) VALUES (?, ?, ?)'), oldTomb: P('DELETE FROM tombstones WHERE until < ?'),
    setNick: P('UPDATE players SET nick = ?, nick_at = ?, rename = 0 WHERE id = ?'), set: (col) => P('UPDATE players SET ' + col + ' = ? WHERE id = ?'),
    addS: P('INSERT INTO sessions (player, refresh, access, access_until, expires_at, created_at, seen_at, device, platform) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
    byAccess: P('SELECT * FROM sessions WHERE access = ?'), byRefresh: P('SELECT * FROM sessions WHERE refresh = ?'), byPrev: P('SELECT * FROM sessions WHERE prev = ?'),
    turn: P('UPDATE sessions SET refresh = ?, prev = ?, prev_at = ?, access = ?, access_until = ?, expires_at = ?, seen_at = ?, used = 0 WHERE id = ?'), used: P('UPDATE sessions SET used = 1 WHERE id = ?'), again: P('UPDATE sessions SET access_until = ?, seen_at = ? WHERE id = ?'),
    delS: P('DELETE FROM sessions WHERE id = ?'), delSOf: P('DELETE FROM sessions WHERE id = ? AND player = ?'), delAllS: P('DELETE FROM sessions WHERE player = ?'), delOtherS: P('DELETE FROM sessions WHERE player = ? AND id <> ?'),
    listS: P('SELECT id, device, platform, created_at, seen_at FROM sessions WHERE player = ? ORDER BY seen_at DESC'), oldS: P('DELETE FROM sessions WHERE expires_at < ? OR created_at < ?'),
    addC: P('INSERT INTO consents (player, kind, version, at) VALUES (?, ?, ?, ?)'), listC: P('SELECT kind, version, at FROM consents WHERE player = ? ORDER BY id'), delC: P('DELETE FROM consents WHERE player = ?'),
    guard: P('SELECT * FROM guardians WHERE player = ?'), guardByToken: P('SELECT * FROM guardians WHERE token = ?'), guardByWithdraw: P('SELECT * FROM guardians WHERE withdraw = ?'),
    addG: P('INSERT INTO guardians (player, email, token, sent_at, expires_at) VALUES (?, ?, ?, ?, ?)'), resendG: P('UPDATE guardians SET token = ?, sent_at = ?, sends = sends + 1 WHERE player = ?'),
    okG: P('UPDATE guardians SET name = ?, consented_at = ?, token = NULL, withdraw = ? WHERE player = ?'), delG: P('DELETE FROM guardians WHERE player = ?'),
    lateG: P('SELECT player FROM guardians WHERE consented_at IS NULL AND expires_at < ?'), leaving: P('SELECT id FROM players WHERE delete_at IS NOT NULL AND delete_at < ? AND deleted_at IS NULL'),
    forget: P("UPDATE players SET nick = NULL, status = 'gone', delete_at = NULL, deleted_at = ? WHERE id = ?"), unsusp: P('UPDATE players SET suspended_until = NULL, suspend_why = NULL WHERE suspended_until IS NOT NULL AND suspended_until < ?'),
    newGame: P('INSERT INTO games (kind, a, b, started_at) VALUES (?, ?, ?, ?)'), game: P('SELECT * FROM games WHERE id = ?'),
    endGame: P('UPDATE games SET ended_at = ?, result = ?, how = ?, rated = ?, a_before = ?, a_after = ?, b_before = ?, b_after = ?, flags = ? WHERE id = ? AND ended_at IS NULL'),
    bump: (col) => P('UPDATE players SET ' + col + ' = ' + col + ' + 1 WHERE id = ?'),
    setRating: P('UPDATE players SET rating = ?, rd = ?, vol = ?, rated_games = rated_games + 1, rated_at = ? WHERE id = ?'),
    pairToday: P('SELECT COUNT(*) n FROM games WHERE rated = 1 AND ended_at > ? AND ((a = ? AND b = ?) OR (a = ? AND b = ?))'),
    record: P(`SELECT SUM((a = ? AND result = 'a') OR (b = ? AND result = 'b')) w, SUM((a = ? AND result = 'b') OR (b = ? AND result = 'a')) l, SUM(result = 'draw') d
                FROM games WHERE (a = ? OR b = ?) AND ended_at IS NOT NULL AND rated >= ?`),
    myGames: P(`SELECT g.*, pa.nick an, pb.nick bn FROM games g LEFT JOIN players pa ON pa.id = g.a LEFT JOIN players pb ON pb.id = g.b
                WHERE (g.a = ? OR g.b = ?) AND g.ended_at IS NOT NULL ORDER BY g.ended_at DESC LIMIT ?`),
    prog: P('SELECT * FROM progress WHERE player = ?'), addProg: P("INSERT OR IGNORE INTO progress (player, g, v, data, saves, at) VALUES (?, ?, ?, '{}', '[]', ?)"), setProg: P('UPDATE progress SET v = ?, data = ?, saves = ?, at = ? WHERE player = ?'), delProg: P('DELETE FROM progress WHERE player = ?'),
    strayProg: P('DELETE FROM progress WHERE player IN (SELECT id FROM players WHERE deleted_at IS NOT NULL)'),
    log: P('INSERT INTO audit (at, player, what, detail, ip) VALUES (?, ?, ?, ?, ?)'), logOf: P('SELECT at, what, detail FROM audit WHERE player = ? ORDER BY id'), oldLog: P('DELETE FROM audit WHERE at < ?'),
  };
  const ipHash = (ip) => (ip ? createHmac('sha256', keys.cur.key).update('ip:' + ip).digest('hex').slice(0, 24) : null);
  const log = (player, what, detail, ip) => q.log.run(now(), player || null, what, detail == null ? null : String(detail).slice(0, 200), ipHash(ip));
  const state = (p) => (p.status === 'new' ? 'consent' : p.status === 'pending' ? 'guardian' : p.delete_at ? 'leaving' : p.suspended_until > now() ? 'suspended' : !p.nick ? 'nick' : 'ok');
  const view = (p) => {
    if (!p) return null;
    const s = state(p), a = aged({ r: p.rating, rd: p.rd, at: p.rated_at }, now()), v = { id: p.id, nick: p.nick, since: p.created_at, state: s, minor: !!p.minor, nickFree: !p.nick || !p.nick_at || now() - p.nick_at >= T.nick, rating: { r: Math.round(a.r), rd: Math.round(a.rd), games: p.rated_games }, progress: !!q.prog.get(p.id) };
    if (s === 'leaving') v.deleteAt = p.delete_at;
    if (s === 'suspended') { v.until = p.suspended_until; v.why = p.suspend_why || ''; }
    if (s === 'nick' && p.rename) v.renamed = true;
    if (s === 'guardian') { const g = q.guard.get(p.id); if (g) v.guardian = { email: maskEmail(keys.open(g.email)), until: g.expires_at, again: g.sends < T.guardianSends ? g.sent_at + T.guardianMail : 0 }; }
    return v;
  };
  const issue = (player, { device, platform } = {}) => {
    const access = rnd(), refresh = rnd(), t = now();
    q.addS.run(player, sha(refresh), sha(access), t + T.access, t + T.refresh, t, t, String(device || '').slice(0, 60), PLATFORMS.includes(platform) ? platform : 'web');
    const all = q.listS.all(player); for (const s of all.slice(T.sessions)) q.delS.run(s.id); // the oldest devices fall off
    return { access, refresh, accessFor: T.access / 1000 };
  };
  // the account is forgotten: every way to sign in, the name, the consents and the guardian's details go; the row stays so
  // past games still add up. wait: how long the same outside account may not sign up again (0: no wait)
  const purge = (id, why, wait = 0) => tx(db, () => {
    const p = q.byId.get(id); if (!p) return;
    const until = wait === Infinity ? 8e15 : wait ? Math.max(now() + wait, p.suspended_until || 0) : 0;
    if (until) for (const i of q.idns.all(id)) q.addTomb.run(i.hash, until, wait === Infinity ? 'ban' : 'left');
    q.delIdns.run(id); q.delAllS.run(id); q.delC.run(id); q.delG.run(id); q.delProg.run(id); q.forget.run(now(), id); log(id, 'purge', why);
  });
  const guardianLink = (kind, token) => publicUrl + '/guardian' + (kind === 'withdraw' ? '/withdraw' : '') + '?t=' + token;
  const sendGuardian = async (id, first) => {
    const g = q.guard.get(id), token = rnd(24), to = keys.open(g.email);
    q.resendG.run(sha(token), now(), id); if (first) P('UPDATE guardians SET sends = 1 WHERE player = ?').run(id);
    log(id, 'guardian.sent');
    try {
      return await mail.send({ to, subject: '[수담] 자녀의 회원 가입에 대한 법정대리인 동의 요청 / Parental consent request', text:
`안녕하세요. 실시간 바둑 게임 수담(SUDAM)입니다.

만 14세 미만 아동이 수담의 온라인 대국(둘이서)에 가입하려고 하며, 법정대리인의 전자우편 주소로 이 주소를 적었습니다.
개인정보 보호법에 따라 만 14세 미만 아동의 개인정보를 처리하려면 법정대리인의 동의가 필요합니다.

아래 주소에서 수집하는 항목과 목적을 확인하시고 동의 또는 거부를 표시해 주세요.
${guardianLink('consent', token)}

이 주소는 ${new Date(g.expires_at).toISOString().slice(0, 10)} (UTC)까지 쓸 수 있습니다. 그때까지 응답이 없으면 가입 신청과 이 전자우편 주소는 지워집니다.
요청한 적이 없다면 이 편지는 무시하셔도 됩니다. 아무 일도 일어나지 않습니다.

A child under 14 asked to join online play in SUDAM and gave this address as a parent's or guardian's. Please open the link above to read what is collected and to give or refuse consent. If you did not expect this, ignore this message.` });
    } catch (e) { console.error('mail', e.message); return false; }
  };

  const A = {
    T, view: (id) => view(q.byId.get(id)), canPlay: (id) => { const p = q.byId.get(id); return p ? (state(p) === 'ok' ? '' : state(p)) : 'gone'; },
    // sign in (or sign up) with a checked outside id; returns new session keys, shown to the device once
    signIn(provider, sub, meta = {}) {
      const hashes = keys.all.map((k) => keys.hash(k, provider + ':' + sub));
      for (const h of hashes) { const tb = q.tomb.get(h); if (tb && tb.until > now()) return tb.why === 'ban' ? { error: 'banned' } : { error: 'wait', until: tb.until }; }
      let idn = null; for (const h of hashes) { idn = q.idn.get(h); if (idn) break; }
      let p = idn ? q.byId.get(idn.player) : null;
      if (p && idn.hash !== hashes[0]) q.rehash.run(hashes[0], idn.hash); // the secret was changed: move the record to the new one
      if (!p) p = tx(db, () => { const id = Number(q.add.run(now()).lastInsertRowid); q.addIdn.run(hashes[0], provider, id); log(id, 'signup', provider, meta.ip); return q.byId.get(id); });
      log(p.id, 'signin', (meta.platform || 'web') + ' ' + provider, meta.ip);
      return { ...issue(p.id, meta), player: view(p) };
    },
    who(access) { if (!access) return null; const s = q.byAccess.get(sha(String(access))); if (!s || s.access_until < now()) return null; if (!s.used) try { q.used.run(s.id); } catch (_) { /* noted at the next call */ } const p = view(q.byId.get(s.player)); return p && { ...p, sid: s.id }; },
    // the long key buys a new pair. The new pair is worked out from the old key, so a device whose reply was lost on the
    // way (a phone going through a tunnel, an app closed at that moment) asks again and gets the very same pair, however
    // late, as long as nobody has used that pair yet. A long key seen again after its successor was used, and later than a
    // moment would explain, was copied: that device is signed out
    refresh(refreshKey, ip) {
      const h = sha(String(refreshKey || '')), t = now(); let s = q.byRefresh.get(h), again = false;
      if (!s) { s = q.byPrev.get(h); if (!s) return { error: 'login' }; again = true; }
      const next = (kind) => createHmac('sha256', keys.cur.key).update('turn:' + kind + ':' + h).digest('base64url'), access = next('a'), refresh = next('r');
      if (again && (s.used && t - s.prev_at > T.grace || s.refresh !== sha(refresh))) { q.delS.run(s.id); log(s.player, 'session.reuse', s.device, ip); return { error: 'login' }; }
      if (s.expires_at < t || t - s.created_at > T.sessionMax) { q.delS.run(s.id); return { error: 'login' }; }
      const p = q.byId.get(s.player); if (!p) { q.delS.run(s.id); return { error: 'login' }; }
      if (again && !s.used) { q.again.run(t + T.access, t, s.id); s.access_until = t + T.access; }
      if (!again) q.turn.run(sha(refresh), h, t, sha(access), t + T.access, t + T.refresh, t, s.id);
      return { access, refresh, accessFor: Math.round((again ? Math.max(0, s.access_until - t) : T.access) / 1000), player: view(p) };
    },
    signOut(sid, id) { q.delS.run(sid); log(id, 'signout'); },
    signOutOthers(id, sid) { q.delOtherS.run(id, sid); log(id, 'signout.others'); },
    sessions: (id, sid) => q.listS.all(id).map((s) => ({ id: s.id, device: s.device, platform: s.platform, since: s.created_at, seen: s.seen_at, here: s.id === sid })),
    endSession(id, sessionId) { q.delSOf.run(sessionId, id); },
    // a new player agrees to the terms and the policy and says on which side of 14 they are; under 14 a guardian is asked by e-mail
    async consent(id, b, ip) {
      const p = q.byId.get(id); if (!p) return { error: 'gone' };
      if (p.status !== 'new') return { player: view(p) };
      if (!b || b.terms !== legal.terms || b.privacy !== legal.privacy) return { error: 'version' };
      if (b.age !== 'over14' && b.age !== 'under14') return { error: 'age' };
      const email = b.age === 'under14' ? cleanEmail(b.guardianEmail) : '';
      if (b.age === 'under14') { if (!under14 || !mail.ready) return { error: 'guardian_off' }; if (!email) return { error: 'email' }; }
      tx(db, () => {
        const t = now(); q.addC.run(id, 'terms', legal.terms, t); q.addC.run(id, 'privacy', legal.privacy, t); q.addC.run(id, 'age', b.age, t);
        if (email) { q.set('status').run('pending', id); q.set('minor').run(1, id); q.addG.run(id, keys.seal(email), null, t, t + T.guardian); } else q.set('status').run('active', id);
        log(id, 'consent', b.age + ' ' + legal.terms + ' ' + legal.privacy, ip);
      });
      const sent = email ? await sendGuardian(id, true) : true;
      return { player: view(q.byId.get(id)), ...(sent ? {} : { mail: false }) };
    },
    async guardianResend(id) {
      const p = q.byId.get(id), g = p && p.status === 'pending' ? q.guard.get(id) : null; if (!g) return { error: 'none' };
      if (g.sends >= T.guardianSends || now() < g.sent_at + T.guardianMail) return { error: 'soon' };
      const sent = await sendGuardian(id, false); return { player: view(q.byId.get(id)), ...(sent ? {} : { mail: false }) };
    },
    // the guardian's page: what the link shows, and the answer
    guardianAsk(token) { const g = token ? q.guardByToken.get(sha(String(token))) : null; return g && !g.consented_at && g.expires_at > now() ? { until: g.expires_at, asked: g.sent_at } : null; },
    async guardianAnswer(token, { agree, name }, ip) {
      const g = token ? q.guardByToken.get(sha(String(token))) : null; if (!g || g.consented_at || g.expires_at < now()) return { error: 'gone' };
      if (!agree) { purge(g.player, 'guardian.refused'); return { refused: true }; }
      name = String(name || '').normalize('NFC').trim(); if ([...name].length < 2 || [...name].length > 40) return { error: 'name' };
      const w = rnd(24);
      tx(db, () => { q.okG.run(keys.seal(name), now(), sha(w), g.player); q.set('status').run('active', g.player); q.addC.run(g.player, 'guardian', legal.privacy, now()); log(g.player, 'guardian.ok', null, ip); });
      try { await mail.send({ to: keys.open(g.email), subject: '[수담] 법정대리인 동의가 확인되었습니다 / Consent recorded', text:
`수담(SUDAM) 온라인 대국 가입에 대한 법정대리인 동의가 ${new Date(now()).toISOString().slice(0, 16).replace('T', ' ')} (UTC)에 확인되었습니다.

동의는 언제든지 철회하실 수 있습니다. 아래 주소에서 철회하시면 아동의 계정과 이 전자우편 주소를 포함한 모든 정보가 바로 지워집니다.
${guardianLink('withdraw', w)}

Your consent was recorded. You can take it back at any time at the link above; the child's account and this address are then erased at once.` }); } catch (e) { console.error('mail', e.message); }
      return { ok: true };
    },
    guardianWithdrawAsk(token) { const g = token ? q.guardByWithdraw.get(sha(String(token))) : null; return g ? { since: g.consented_at } : null; },
    guardianWithdraw(token) { const g = token ? q.guardByWithdraw.get(sha(String(token))) : null; if (!g) return { error: 'gone' }; purge(g.player, 'guardian.withdrew'); return { ok: true }; },
    setNick(id, nick) {
      const why = nickProblem(nick); if (why) return { error: why };
      const n = nick.normalize('NFC').trim(), p = q.byId.get(id); if (!p) return { error: 'gone' };
      const st = state(p); if (st !== 'nick' && st !== 'ok') return { error: st };
      if (p.nick === n) return { player: view(p) };
      if (p.nick && p.nick_at && now() - p.nick_at < T.nick) return { error: 'soon' };
      const other = q.byNick.get(n); if (other && other.id !== id) return { error: 'taken' };
      q.setNick.run(n, p.nick ? now() : null, id); log(id, 'nick'); return { player: view(q.byId.get(id)) };
    },
    // leaving: a full account is kept for a week in case the player thinks again; one that never finished signing up goes at once
    remove(id, ip) {
      const p = q.byId.get(id); if (!p) return { error: 'gone' };
      if (p.status !== 'active') { purge(id, 'left.unfinished'); return { ok: true, gone: true }; }
      q.set('delete_at').run(now() + T.leave, id); log(id, 'leave', null, ip); return { ok: true, player: view(q.byId.get(id)) };
    },
    restore(id) { const p = q.byId.get(id); if (!p || !p.delete_at) return { error: 'none' }; q.set('delete_at').run(null, id); log(id, 'restore'); return { player: view(q.byId.get(id)) }; },
    // everything kept about a player, for the player
    export(id) {
      const p = q.byId.get(id); if (!p) return null; const g = q.guard.get(id); log(id, 'export');
      return { player: { id: p.id, nick: p.nick, joined: p.created_at, nickChanged: p.nick_at, under14AtSignUp: !!p.minor, leavingAt: p.delete_at, suspendedUntil: p.suspended_until, suspendedWhy: p.suspend_why },
        signIn: q.idns.all(id).map((i) => i.provider), consents: q.listC.all(id), progress: q.prog.get(id) ? JSON.parse(q.prog.get(id).data) : null, rating: view(p).rating, games: A.games(id, 1000), devices: A.sessions(id, 0).map(({ here, ...s }) => s),
        guardian: g ? { email: keys.open(g.email), name: g.name ? keys.open(g.name) : null, consentedAt: g.consented_at } : null, log: q.logOf.all(id) };
    },
    // ---- the progress of 익히기 and 혼자서, kept only for a player who turned it on (src/progress.js)
    progressOn(id) { tx(db, () => { const t = now(); if (q.addProg.run(id, randomBytes(6).readUIntBE(0, 6), t, t).changes) q.addC.run(id, 'progress', legal.privacy, t); }); return { player: view(q.byId.get(id)) }; },
    progressOff(id) { tx(db, () => { if (q.delProg.run(id).changes) q.addC.run(id, 'progress.off', legal.privacy, now()); }); return { player: view(q.byId.get(id)) }; },
    progress(id, v, g) { const r = q.prog.get(id); return !r ? { error: 'off' } : r.v === v && r.g === g ? { v: r.v, g: r.g } : { v: r.v, g: r.g, data: JSON.parse(r.data) }; },
    // b: { save (the mark of this write), g and v (the copy and version it was made from), data }. A write made from an older version is not
    // taken: the device gets the newer copy, puts the two together and writes again. One already taken is not taken twice
    saveProgress(id, b) {
      const d = b.data; if (!d || typeof d !== 'object' || Array.isArray(d) || !/^[a-z0-9]{8,40}$/.test(b.save || '') || !Object.entries(d).every(([k, v]) => /^sudam\.[a-z]{2,12}$/.test(k) && v && typeof v === 'object' && !Array.isArray(v))) return { error: 'form' };
      const text = JSON.stringify(d); if (text.length > 24000) return { error: 'big' };
      return tx(db, () => {
        const r = q.prog.get(id); if (!r) return { error: 'off' };
        const saves = JSON.parse(r.saves); if (saves.includes(b.save)) return { v: r.v, g: r.g, data: JSON.parse(r.data), took: true };
        if (r.v !== b.v || r.g !== b.g) return { v: r.v, g: r.g, data: JSON.parse(r.data), took: false };
        const v = Math.max(now(), r.v + 1); q.setProg.run(v, text, JSON.stringify([...saves, b.save].slice(-30)), now(), id); return { v, g: r.g, took: true };
      });
    },
    // ---- games and ratings
    rating(id) { const p = q.byId.get(id); return p ? aged({ r: p.rating, rd: p.rd, vol: p.vol, at: p.rated_at }, now()) : null; },
    gameStart(kind, a, b, at = now()) { return Number(q.newGame.run(kind, a || null, b || null, at).lastInsertRowid); },
    // a player whose games often end in impossible boards or disagreeing reports is not trusted: such a player is never
    // made the 판주 against a trusted one, and wins the argument in no dispute
    suspect(id) { const p = q.byId.get(id); return !!p && (p.host_flags >= 2 || p.disputes >= 3 || p.flags_raised >= 3); },
    // result: 'a' | 'b' | 'draw' | 'void' | 'disputed'; extra: { reports: { a, b } (what each device said), flags: [...] (what
    // the drawing device b found impossible) }. A quick game counts for the rating unless it was void or disputed, was
    // flagged, ended within ten seconds, or the same two have already played five rated games today
    // (in one piece: a game that cannot be written down leaves no trace, so it can be tried again)
    gameEnd(id, result, how, extra = {}) { return tx(db, () => {
      const g = q.game.get(id); if (!g || g.ended_at) return null;
      const t = extra.at || now(), pa = g.a && q.byId.get(g.a), pb = g.b && q.byId.get(g.b), flags = (extra.flags || []).slice(0, 8), rp = extra.reports || {};
      const susA = !!pa && (pa.host_flags >= 2 || pa.disputes >= 3 || pa.flags_raised >= 3), susB = !!pb && (pb.host_flags >= 2 || pb.disputes >= 3 || pb.flags_raised >= 3);
      // two reports that disagree: if just one of the two is untrusted, the other one's report stands
      if (result === 'disputed' && susA !== susB && (susA ? rp.b : rp.a)) { result = susA ? rp.b : rp.a; how = 'trusted'; }
      if (result === 'disputed') { if (pa) q.bump('disputes').run(g.a); if (pb) q.bump('disputes').run(g.b); }
      // a flag counts against the 판주 unless the one who raised it raises them all the time
      const flagged = flags.length > 0 && !(pb && pb.flags_raised >= 3);
      if (flags.length && pb) q.bump('flags_raised').run(g.b);
      if (flagged && pa) { q.bump('host_flags').run(g.a); log(g.a, 'flagged', flags.join(',')); }
      let rated = g.kind === 'quick' && pa && pb && ['a', 'b', 'draw'].includes(result) && !flagged && t - g.started_at >= 10000;
      if (rated && q.pairToday.get(t - DAY, g.a, g.b, g.b, g.a).n >= 5) rated = false;
      if (!rated) { q.endGame.run(t, result, how || null, 0, null, null, null, null, flags.join(',') || null, id); return { rated: false, result, flagged }; }
      {
        const ra = aged({ r: pa.rating, rd: pa.rd, vol: pa.vol, at: pa.rated_at }, t), rb = aged({ r: pb.rating, rd: pb.rd, vol: pb.vol, at: pb.rated_at }, t);
        const sa = result === 'a' ? 1 : result === 'b' ? 0 : 0.5;
        const na = rate(ra, [{ opp: rb, score: sa }]), nb = rate(rb, [{ opp: ra, score: 1 - sa }]);
        q.setRating.run(na.r, na.rd, na.vol, t, g.a); q.setRating.run(nb.r, nb.rd, nb.vol, t, g.b);
        q.endGame.run(t, result, how || null, 1, ra.r, na.r, rb.r, nb.r, flags.join(',') || null, id);
        return { rated: true, result, a: { before: Math.round(ra.r), after: Math.round(na.r), rd: Math.round(na.rd) }, b: { before: Math.round(rb.r), after: Math.round(nb.r), rd: Math.round(nb.rd) } };
      }
    }); },
    games(id, n = 20) {
      return q.myGames.all(id, id, n).map((g) => { const me = g.a === id ? 'a' : 'b', other = me === 'a' ? 'b' : 'a';
        return { at: g.ended_at, kind: g.kind, opp: g[other + 'n'] || null, result: g.result === me ? 'win' : g.result === other ? 'loss' : g.result, how: g.how, rated: !!g.rated,
          before: g.rated ? Math.round(g[me + '_before']) : null, after: g.rated ? Math.round(g[me + '_after']) : null }; });
    },
    // wins, losses and draws, in rated games and in all games
    record(id) { const f = (min) => { const r = q.record.get(id, id, id, id, id, id, min); return { w: r.w || 0, l: r.l || 0, d: r.d || 0 }; }; return { rated: f(1), all: f(0) }; },
    // ---- for the operator (server/admin.mjs)
    find(who) { return /^\d+$/.test(String(who)) ? q.byId.get(+who) : q.byNick.get(String(who)); },
    suspend(id, days, why) { q.set('suspended_until').run(now() + days * DAY, id); q.set('suspend_why').run(String(why || '').slice(0, 100), id); log(id, 'suspend', days + 'd ' + (why || '')); },
    unsuspend(id) { q.set('suspended_until').run(null, id); q.set('suspend_why').run(null, id); log(id, 'unsuspend'); },
    forceRename(id, why) { tx(db, () => { q.setNick.run(null, null, id); q.set('rename').run(1, id); log(id, 'rename.forced', why); }); },
    ban(id, why) { log(id, 'ban', why); purge(id, 'ban', Infinity); },
    erase(id, why) { purge(id, 'erased: ' + (why || '')); }, // gone at once with no wait (an account found to be under 14, or removed at the owner's written request)
    log: (id) => q.logOf.all(id),
    // ---- housekeeping, once a minute
    sweep() {
      const t = now();
      q.oldS.run(t, t - T.sessionMax); q.oldTomb.run(t); q.oldLog.run(t - T.audit); q.unsusp.run(t); q.strayProg.run();
      for (const r of q.leaving.all(t)) purge(r.id, 'left', T.rejoin);
      for (const r of q.lateG.all(t)) purge(r.player, 'guardian.timeout');
    },
  };
  return A;
}
