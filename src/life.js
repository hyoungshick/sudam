// Lifetimes. A scope is one match, one screen, one lobby visit or one signed-in
// account. Work started inside a scope (a delay, a repeating poll, a request)
// belongs to it: when the scope ends, the delays are cleared, requests are
// aborted, and callbacks that still arrive are dropped. Code that schedules
// through a scope never has to ask afterwards whether the game, the screen or
// the account it was meant for is still the current one.
export class Scope {
  constructor(name) {
    this.name = name;
    this.alive = true;
    this.timers = new Set();
    this.ctls = new Set();
    this.ends = [];
  }
  // run fn after ms, unless the scope has ended by then
  later(fn, ms) {
    if (!this.alive) return 0;
    const id = setTimeout(() => { this.timers.delete(id); if (this.alive) fn(); }, ms);
    this.timers.add(id);
    return id;
  }
  // run fn every ms while the scope lives
  every(fn, ms) {
    if (!this.alive) return 0;
    const id = setInterval(() => { if (this.alive) fn(); }, ms);
    this.timers.add(id);
    return id;
  }
  cancel(id) { clearTimeout(id); clearInterval(id); this.timers.delete(id); }
  // a function that does nothing once the scope has ended (promise callbacks, listeners)
  bind(fn) { return (...a) => (this.alive ? fn(...a) : undefined); }
  // the result of p, or a rejection with STALE if the scope ended while waiting, whether p itself came through or failed:
  // a failure that comes too late belongs to nobody either
  async wait(p) {
    let v; try { v = await p; } catch (e) { throw this.alive ? e : STALE; }
    if (!this.alive) throw STALE;
    return v;
  }
  // an AbortSignal that fires when the scope ends
  signal() {
    const c = new AbortController();
    if (!this.alive) c.abort(); else this.ctls.add(c);
    return c.signal;
  }
  onEnd(fn) { if (this.alive) this.ends.push(fn); else fn(); }
  end() {
    if (!this.alive) return;
    this.alive = false;
    for (const id of this.timers) { clearTimeout(id); clearInterval(id); }
    this.timers.clear();
    for (const c of this.ctls) c.abort();
    this.ctls.clear();
    for (const f of this.ends.splice(0)) { try { f(); } catch (_) { /* an ending must not stop the others */ } }
  }
}
// thrown by Scope.wait when its scope ended first: the result belongs to nobody
export const STALE = Object.freeze({ stale: true });
export const isStale = (e) => e === STALE;
// a scope that has already ended: a safe placeholder before the first real one
export const ENDED = (() => { const s = new Scope('ended'); s.end(); return s; })();
