// 둘이서: the player's account on the server. Signing in is by Google; the server gives back a session key that is kept
// on this device, and the player's chosen name. No e-mail, name or picture is asked for.
const KEY = 'sudam.session';
export function makeAccount(api) {
  const A = { api, token: null, player: null, config: null };
  try { A.token = localStorage.getItem(KEY) || null; } catch (_) { /* no storage */ }
  const keep = () => { try { if (A.token) localStorage.setItem(KEY, A.token); else localStorage.removeItem(KEY); } catch (_) { /* no storage */ } };
  const call = async (method, path, body) => {
    const r = await fetch(api + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(A.token ? { authorization: 'Bearer ' + A.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch (_) { /* not JSON */ }
    if (r.status === 401 && path !== '/auth/google' && path !== '/auth/dev') { A.token = null; A.player = null; keep(); }
    return { status: r.status, ...j };
  };
  const took = (r) => { if (r.token) { A.token = r.token; A.player = r.player; keep(); } return r; };
  A.load = async () => { A.config = await call('GET', '/config'); if (A.token) { const r = await call('GET', '/me'); A.player = r.player || null; } return A; };
  A.google = async (idToken) => took(await call('POST', '/auth/google', { idToken, device: navigator.userAgent.slice(0, 40) }));
  A.dev = async (id) => took(await call('POST', '/auth/dev', { id }));
  A.setNick = async (nick) => { const r = await call('POST', '/me/nick', { nick }); if (r.player) A.player = r.player; return r; };
  A.ticket = async () => (await call('POST', '/ticket', {})).ticket || null;
  A.signOut = async () => { await call('POST', '/auth/logout', {}); A.token = null; A.player = null; keep(); };
  A.remove = async () => { const r = await call('DELETE', '/me'); if (r.ok) { A.token = null; A.player = null; keep(); } return r; };
  A.ws = () => api.replace(/^http/, 'ws') + '/play';
  return A;
}
// Google's own button on the web (the Android app will use the system's account picker through a plugin, once its keys exist)
export function googleButton(el, clientId, onToken) {
  const draw = () => { window.google.accounts.id.initialize({ client_id: clientId, callback: (r) => onToken(r.credential), ux_mode: 'popup' }); window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill' }); };
  if (window.google && window.google.accounts) { draw(); return; }
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = draw; s.onerror = () => { el.textContent = '—'; }; document.head.appendChild(s);
}
