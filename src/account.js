// 둘이서: the player's account on the server, the same on the web, in the Android app and in the iOS app.
// Signing in gives two keys: a short one sent with every call (kept in memory only) and a long one that buys the next
// pair and is replaced each time (kept on this device). No e-mail, name or picture of the player is asked for.
const KEY = 'sudam.session', OPEN = /^\/(auth\/(google|apple|dev|refresh|nonce)|config)$/;
export const PLATFORM = (() => { try { const c = window.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() ? c.getPlatform() : 'web'; } catch (_) { return 'web'; } })();
export function makeAccount(api) {
  const A = { api, access: null, refresh: null, player: null, config: null };
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.refresh) A.refresh = j.refresh; } catch (_) { /* no storage, or the older form */ }
  const keep = () => { try { if (A.refresh) localStorage.setItem(KEY, JSON.stringify({ refresh: A.refresh })); else localStorage.removeItem(KEY); } catch (_) { /* no storage */ } };
  const clear = () => { A.access = null; A.refresh = null; A.player = null; keep(); };
  const raw = async (method, path, body) => {
    const r = await fetch(api + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(A.access && !OPEN.test(path) ? { authorization: 'Bearer ' + A.access } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch (_) { /* not JSON */ }
    return { status: r.status, ...j };
  };
  const took = (r) => { if (r.access) { A.access = r.access; A.refresh = r.refresh; A.player = r.player; keep(); } return r; };
  // one renewal at a time: two calls that find the short key run out share the same new pair
  let turning = null;
  const renew = () => turning || (turning = (async () => { try { const r = took(await raw('POST', '/auth/refresh', { refresh: A.refresh })); if (r.status === 401) clear(); return !!r.access; } catch (_) { return false; } finally { turning = null; } })());
  const call = async (method, path, body) => {
    if (OPEN.test(path)) return raw(method, path, body);
    if (!A.access && A.refresh) await renew();
    let r = await raw(method, path, body);
    if (r.status === 401 && A.refresh && await renew()) r = await raw(method, path, body);
    if (r.status === 401) clear(); else if (r.player) A.player = r.player;
    return r;
  };
  A.load = async () => { A.config = await call('GET', '/config'); if (A.refresh) await call('GET', '/me'); return A; };
  A.nonce = async () => (await call('POST', '/auth/nonce', {})).nonce || '';
  A.google = async (idToken, nonce) => took(await call('POST', '/auth/google', { idToken, nonce, platform: PLATFORM, device: navigator.userAgent.replace(/^Mozilla\/5\.0 \(([^)]*)\).*$/, '$1').slice(0, 60) }));
  A.dev = async (id) => took(await call('POST', '/auth/dev', { id, platform: PLATFORM }));
  A.me = () => call('GET', '/me');
  A.consent = (b) => call('POST', '/me/consent', b);
  A.resend = () => call('POST', '/me/guardian/resend', {});
  A.setNick = (nick) => call('POST', '/me/nick', { nick });
  A.ticket = async () => (await call('POST', '/ticket', {})).ticket || null;
  A.signOut = async () => { try { await call('POST', '/auth/logout', {}); } catch (_) { /* offline: the keys go from this device all the same */ } clear(); };
  A.signOutOthers = () => call('POST', '/auth/logout-others', {});
  A.remove = async () => { const r = await call('DELETE', '/me'); if (r.gone) clear(); return r; };
  A.restore = () => call('POST', '/me/restore', {});
  A.export = () => call('GET', '/me/export');
  A.ws = () => api.replace(/^http/, 'ws') + '/play';
  return A;
}
// Google's own button on the web (the apps will use the system's account picker through a plugin, once their keys exist).
// The nonce comes from our server and comes back inside the token, so a token made for another request is refused.
export function googleButton(el, clientId, nonce, onToken) {
  const draw = () => { el.textContent = ''; window.google.accounts.id.initialize({ client_id: clientId, nonce, callback: (r) => onToken(r.credential), ux_mode: 'popup' }); window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill' }); };
  if (window.google && window.google.accounts) { draw(); return; }
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = draw; s.onerror = () => { el.textContent = '—'; }; document.head.appendChild(s);
}
