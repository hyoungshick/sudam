// 둘이서: the player's account on the server, the same on the web, in the Android app and in the iOS app.
// Signing in gives two keys: a short one sent with every call (kept in memory only) and a long one that buys the next
// pair and is replaced each time (kept on this device). No e-mail, name or picture of the player is asked for.
import { putJSON, drop } from './store.js';
import { Scope, ENDED, isStale } from './life.js';
const KEY = 'sudam.session', OPEN = /^\/(auth\/(google|apple|dev|refresh|nonce)|config)$/;
// Only these responses carry an authoritative live profile; /me/export is an archive.
const PROFILE_WRITES = new Set(['POST /me/consent', 'POST /me/guardian/resend', 'POST /me/nick', 'DELETE /me', 'POST /me/restore', 'POST /me/progress/on', 'DELETE /me/progress']);
export const PLATFORM = (() => { try { const c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() ? c.getPlatform() : 'web'; } catch (_) { return 'web'; } })();
export function makeAccount(api) {
  const A = { api, access: null, refresh: null, player: null, config: null };
  // The sign-in belongs to the device, not to one window: every window uses the pair of keys turned last. id says whose it is,
  // so a window never goes on as somebody else after another one changed the player.
  const kept = () => { try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); return j && j.refresh ? j : null; } catch (_) { return null; } /* no storage, or the older form */ };
  const mine = (j) => !!j && (!A.player || j.id === undefined || j.id === A.player.id);
  A.refresh = kept()?.refresh || null;
  const keep = () => putJSON(KEY, { refresh: A.refresh, id: A.player?.id });
  // the short key is told to the other windows as well (it is not stored): turning the pair ends the one they hold
  let wire = null; try { wire = new BroadcastChannel('sudam.session'); wire.unref?.(); } catch (_) { /* each window then turns the pair for itself */ }
  if (wire) wire.onmessage = ({ data: m }) => { if (m && m.api === api && A.player && m.id === A.player.id && A.refresh && m.access && m.refresh === kept()?.refresh) { A.access = m.access; A.refresh = m.refresh; } };
  // Requests started by the lobby can outlive logout and another login.
  let generation = 0;
  const current = (g) => { if (g !== generation) throw new Error('session changed'); };
  // One lifetime for the newest profile read. An authoritative write or a
  // newer read retires it; even if its response arrives later it cannot
  // overwrite the current profile. Keys and the downloadable archive have
  // independent purposes and are not ordered by this read lifetime.
  let profileRead = ENDED;
  const startRead = () => { profileRead.end(); return profileRead = new Scope('profile read'); };
  const publish = (player) => { profileRead.end(); A.player = player; };
  const publishRead = (read, r) => { if (r.status < 400 && r.player) read.bind(() => { A.player = r.player; })(); };
  const clear = () => {
    const j = kept(), ours = !j || j.refresh === A.refresh || !!A.player && j.id === A.player.id; // (what another window has since signed in with stays)
    generation++; A.access = null; A.refresh = null; publish(null); if (ours) drop(KEY);
  };
  const raw = async (method, path, body) => {
    // The deadline covers headers AND the body: either can stall and hang the screen.
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 10000);
    try {
      const r = await fetch(api + path, { signal: stop.signal, method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(A.access && !OPEN.test(path) ? { authorization: 'Bearer ' + A.access } : {}) }, body: body ? JSON.stringify(body) : undefined });
      let j = {};
      try { j = await r.json(); }
      catch (e) {
        if (stop.signal.aborted) throw e;
        // not JSON: a gateway's error page, or a Wi-Fi sign-in page answering in our place
      }
      return { ...(j && typeof j === 'object' && !Array.isArray(j) ? j : {}), status: r.status };
    } finally { clearTimeout(timer); }
  };
  const took = (r, read) => { if (r.access) { A.access = r.access; A.refresh = r.refresh; if (read) publishRead(read, r); else publish(r.player); if (!read || !kept() || mine(kept())) keep(); if (A.player) wire?.postMessage({ api, id: A.player.id, access: A.access, refresh: A.refresh }); } return r; };
  // Share a renewal only within the same login. An old renewal must not
  // write keys (or clear the new renewal) after the player changes.
  let turning = null;
  const renew = (g) => {
    current(g);
    if (turning?.generation === g) return turning.promise;
    const attempt = { generation: g, promise: null };
    turning = attempt;
    attempt.promise = (async () => {
      try {
        const read = startRead();
        let r, sent;
        do { // refused: another window may have turned the pair in the meantime, and its key is the good one
          const j = kept(); if (mine(j)) A.refresh = j.refresh;
          sent = A.refresh; r = await raw('POST', '/auth/refresh', { refresh: sent });
          current(g);
        } while (r.status === 401 && mine(kept()) && kept().refresh !== sent);
        if (r.status === 401) { clear(); return 'expired'; }
        return !!took(r, read).access;
      } catch (_) { return false; }
      finally { if (turning === attempt) turning = null; }
    })();
    return attempt.promise;
  };
  const call = async (method, path, body) => {
    if (OPEN.test(path)) return raw(method, path, body);
    const g = generation;
    // An expired login requires sign-in; a failed network keeps its keys.
    if (!A.access && A.refresh) {
      const renewed = await renew(g);
      if (renewed === 'expired') return { status: 401 };
      current(g);
      if (!renewed) throw new Error('network');
    }
    let read, sentAccess, renewedHere = false;
    const send = () => { sentAccess = A.access; if (method === 'GET' && path === '/me') read = startRead(); return raw(method, path, body); };
    let r = await send();
    current(g);
    while (r.status === 401 && A.refresh) {
      // The server invalidates the previous access key on every turn.
      // A delayed 401 answers the key actually sent, not a newer key
      // another request has already obtained. Reuse that key (or share
      // the turn in flight) instead of invalidating other retries.
      if (turning?.generation === g || sentAccess === A.access) {
        if (renewedHere && !turning) break; // a freshly renewed current key really was refused
        const renewed = await renew(g);
        if (renewed === 'expired') return r;
        current(g);
        if (!renewed) throw new Error('network');
        renewedHere = true;
      }
      r = await send();
      current(g);
    }
    if (r.status === 401) clear();
    else if (read) publishRead(read, r);
    else if (r.status < 400 && r.player && PROFILE_WRITES.has(method + ' ' + path)) publish(r.player);
    return r;
  };
  const signIn = async (path, body) => {
    const g = generation, r = await call('POST', path, body);
    current(g);
    if (r.access) { generation++; took(r); }
    return r;
  };
  // (a page that is not our server, such as a Wi-Fi sign-in page, answers without our fields: that counts as no server)
  // Return the configuration to the lobby; only the active visit may publish it.
  A.load = async () => { const c = await call('GET', '/config'); if (!c.v || !c.legal) throw new Error('not the server'); if (A.refresh) await call('GET', '/me'); return c; };
  A.nonce = async () => (await call('POST', '/auth/nonce', {})).nonce || '';
  A.google = (idToken, nonce) => signIn('/auth/google', { idToken, nonce, platform: PLATFORM, device: navigator.userAgent.replace(/^Mozilla\/5\.0 \(([^)]*)\).*$/, '$1').slice(0, 60) });
  A.dev = (id) => signIn('/auth/dev', { id, platform: PLATFORM });
  A.me = () => call('GET', '/me');
  A.consent = (b) => call('POST', '/me/consent', b);
  A.resend = () => call('POST', '/me/guardian/resend', {});
  A.setNick = (nick) => call('POST', '/me/nick', { nick });
  A.rooms = (v) => call('GET', '/rooms?v=' + v);
  A.games = () => call('GET', '/me/games');
  A.ticket = async () => (await call('POST', '/ticket', {})).ticket || null;
  A.signOut = async () => { const g = generation; try { await call('POST', '/auth/logout', {}); } catch (_) { /* offline: the keys go from this device all the same */ } if (g === generation) clear(); };
  A.signOutOthers = () => call('POST', '/auth/logout-others', {});
  A.remove = async () => { const g = generation, r = await call('DELETE', '/me'); if (r.gone && g === generation) clear(); return r; };
  A.restore = () => call('POST', '/me/restore', {});
  A.progress = (v, g) => call('GET', '/me/progress?v=' + v + '&g=' + g);
  A.saveProgress = (b) => call('POST', '/me/progress', b);
  A.progressOn = () => call('POST', '/me/progress/on', {});
  A.progressOff = () => call('DELETE', '/me/progress');
  A.export = () => call('GET', '/me/export');
  A.ws = () => api.replace(/^http/, 'ws') + '/play';
  return A;
}
// Google's own script. Every lobby visit asks for it anew until it is there: were a visit to share the request of the one before,
// a script stuck on the way would keep this one waiting too. Arriving without what it should bring is a failure like any other
const gsiReady = () => !!(window.google && window.google.accounts);
const loadGsi = () => new Promise((ok, no) => {
  const s = document.createElement('script'), bad = () => { s.remove(); no(new Error('gsi')); };
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onload = () => (gsiReady() ? ok() : bad()); s.onerror = bad; document.head.appendChild(s);
});
// Google's own button on the web (the apps will use the system's account picker through a plugin, once their keys exist).
// The nonce comes from our server and comes back inside the token, so a token made for another request is refused.
export function googleButton(el, clientId, nonce, onToken, onFail, label, scope) {
  // in the Android app, Google's own sign-in sheet on the phone (the SocialLogin plugin, Credential Manager): its ID token
  // is for the same web client ID and carries our nonce, so the server checks it exactly as the web one
  const SL = PLATFORM === 'android' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SocialLogin;
  if (SL) {
    el.textContent = ''; const b = document.createElement('button'); b.className = 'btn net-g'; b.textContent = label || 'Google';
    b.onclick = scope.bind(async () => {
      b.disabled = true;
      try {
        if (!googleButton.ready) { await scope.wait(SL.initialize({ google: { webClientId: clientId } })); googleButton.ready = true; }
        const r = await scope.wait(SL.login({ provider: 'google', options: { nonce } })), tok = r && r.result && r.result.idToken;
        if (tok) onToken(tok); else { b.disabled = false; if (onFail) onFail('no token'); }
      } catch (e) { if (isStale(e)) return; b.disabled = false; const why = String((e && (e.message || e.code)) || e); if (!/cancel/i.test(why) && onFail) onFail(why); }
    });
    el.appendChild(b); return;
  }
  const fail = scope.bind(() => { if (onFail) onFail(); });
  const draw = scope.bind(() => {
    try {
      el.textContent = '';
      window.google.accounts.id.initialize({ client_id: clientId, nonce, callback: scope.bind((r) => onToken(r.credential)), ux_mode: 'popup' });
      window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill' });
    } catch (_) { fail(); }
  });
  if (gsiReady()) { draw(); return; }
  scope.wait(loadGsi()).then(draw, fail);
}
// a rating as the 급 and 단 of 바둑: under 1100 is 18급, then a 급 every 50 points up to 1급 (1900-1949), then 초단 from
// 1950 and a 단 every 75 points up to 9단 (2550 and over). While the rating is still settling (RD over 110) a ? follows
export function rankOf(r, rd, t) {
  const n = r < 1100 ? 18 : r < 1950 ? 17 - Math.floor((r - 1100) / 50) : 0;
  const s = n ? t('rank.kyu', { n }) : (() => { const d = Math.min(9, 1 + Math.floor((r - 1950) / 75)); return d === 1 ? t('rank.dan1') : t('rank.dan', { n: d }); })();
  return rd > 110 ? s + '?' : s;
}
