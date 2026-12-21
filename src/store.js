// The one place the game writes to the device. A write can fail (private
// browsing, storage full, storage switched off); the game keeps running, and
// the player is told once that their progress will not be kept.
// server/storagetest.mjs checks that nothing else calls localStorage.setItem.
let failed = false, warn = null;
export function put(k, v) {
  try { localStorage.setItem(k, v); return true; } catch (_) {
    if (!failed) { failed = true; warn?.(); }
    return false;
  }
}
export const putJSON = (k, v) => put(k, JSON.stringify(v));
// fn runs on the first failed write, or right away if one already failed
export function onStoreFail(fn) { warn = fn; if (failed) fn(); }
export const storeFailed = () => failed;
// at start-up: find out now rather than after the first game is lost
export function probeStore() { if (put('__probe', '1')) try { localStorage.removeItem('__probe'); } catch (_) { /* ignore */ } }
