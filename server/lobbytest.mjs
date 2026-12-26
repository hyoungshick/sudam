// Run the real menu handlers with a delayed ticket and a local stand-in for the relay.
import assert from 'node:assert/strict';
import { installHost, loadGame } from './host.mjs';
installHost();
const get = document.getElementById, buttons = new Map();
let screen, escape, accountPanel; const redEdges = new Set();
const pauseLabels = new Map(['k156','k157','k161'].map(key =>
  ['[data-t="' + key + '"]', { dataset: { t: key }, innerHTML: key }]
));
document.getElementById = (id) => {
  if (!buttons.has(id)) {
    const el = get(id);
    const ui = { style: { setProperty() {}, removeProperty() {} }, classList: { contains: () => false, add: (...a) => el.classList.add(...a), remove: (k) => { if (k === 'hidden' && ['online','pause','over','title'].includes(id)) screen = id; }, toggle(k, on) { if (id === 'nAcct' && k === 'on') accountPanel = on; } } };
    if (id === 'pause') ui.querySelector = selector => pauseLabels.get(selector);
    if (id === 'vign') ui.classList = { add: (k) => redEdges.add(k), remove: (k) => redEdges.delete(k) };
    buttons.set(id, new Proxy(ui, { get: (o, k) => k in o ? o[k] : el[k] }));
  }
  return buttons.get(id);
};
const click = (id) => document.getElementById(id).onclick();
async function waitForResult() {
  const start = performance.now();
  while (screen !== 'over') {
    assert.ok(performance.now() - start < 10000, 'result screen did not open');
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
window.addEventListener = (k, f) => { if (k === 'keydown') escape = () => f({ key: 'Escape' }); };
const sockets = [];
globalThis.WebSocket = class {
  constructor() { this.readyState = 1; this.sent = []; sockets.push(this); }
  close() { this.readyState = 3; this.onclose(); }
  send(text) { this.sent.push(JSON.parse(text)); }
  receive(m) { this.onmessage({ data: JSON.stringify(m) }); }
};
const R = await loadGame('?notitle&nosw&norender&noscene&api=https://local.invalid');
const turn = () => new Promise(resolve => setImmediate(resolve));
globalThis.fetch = async () => ({ status: 503, json: async () => ({}) });
click('m2P');
const account = R.ACC, realLoad = account.load;
account.load = async () => ({ v: 1, legal: {} });
account.player = { id: 1, state: 'ok', nick: 'Player' };
account.rooms = account.games = async () => ({});
account.ticket = async () => 'test';
await turn();
// Retrying a failed load must not turn the lobby into its own Back destination.
await click('nRetry');
R.onBack();
assert.equal(screen, 'title');
const lobby = async () => { click('m2P'); await turn(); assert.equal(screen, 'online'); };
const wait = async () => {
  await click('nQuick');
  const ws = sockets.at(-1);
  ws.receive({ s: 'joined', seat: 'a' });
  assert.equal(R.NET.state, 'waiting');
  return ws;
};
for (const back of [R.onBack, escape]) {
  await lobby();
  const ws = await wait();
  back();
  assert.equal(screen, 'title');
  assert.equal(R.NET.state, null);
  assert.equal(ws.readyState, 3);
  ws.receive({ s: 'ready', role: 'guest', seed: 11 });
  assert.equal(R.NET.role, null);
}
// A delayed configuration from an abandoned visit must neither mark the
// re-opened lobby offline nor replace its protocol version.
{
  const previousFetch = globalThis.fetch, previousLoad = account.load;
  account.load = realLoad;
  try {
    for (const fail of [true, false]) {
      let finishOld;
      const liveConfig = { v: 1, legal: {}, net: { min: 2 } };
      const response = config => ({ status: 200, json: async () => config });
      globalThis.fetch = () => new Promise((resolve, reject) => {
        finishOld = () => fail ? reject(new Error('old network failure')) :
          resolve(response({ ...liveConfig, net: { min: 99 } }));
      });
      await lobby();
      R.onBack();
      globalThis.fetch = async () => response(liveConfig);
      await lobby();
      assert.deepEqual(account.config, liveConfig);
      finishOld();
      await turn();
      assert.deepEqual(account.config, liveConfig,
        fail ? 'abandoned load marked a live lobby offline' : 'abandoned load replaced the live protocol config');
      R.onBack();
    }
  } finally {
    globalThis.fetch = previousFetch;
    account.load = previousLoad;
  }
}

// Deletion is a destructive action: a confirmation cannot survive a lost
// warning, a different screen/visit, or a sign-in as another player.
{
  const previous = { remove: account.remove, signOut: account.signOut, dev: account.dev, games: account.games };
  const player = account.player;
  let deletes = 0, finishHistory;
  const openAccount = () => { if (!accountPanel) click('nAcctBtn'); };
  account.remove = async () => { deletes++; return { status: 200 }; };
  account.signOut = async () => { account.player = null; };
  account.dev = async () => { account.player = { id: 42, state: 'ok', nick: 'Other' }; return { access: 'test' }; };
  const cases = [
    ['Android Back and re-entry', async () => { R.onBack(); await lobby(); openAccount(); }],
    ['Escape and re-entry', async () => { escape(); await lobby(); openAccount(); }],
    ['close and reopen account panel', async () => { click('nAcctBtn'); click('nAcctBtn'); }],
    ['view profile and return', async () => { click('nMe'); click('nProfBack'); }],
    ['switch accounts', async () => { await click('nOut'); await click('nDev'); openAccount(); }],
    ['history finishes loading', async () => { finishHistory({ record: { rated: null }, games: [] }); await turn(); }]
  ];
  const failures = [];
  for (const [label, interrupt] of cases) {
    account.player = player;
    account.games = label === 'history finishes loading'
      ? () => new Promise(resolve => { finishHistory = resolve; })
      : async () => ({});
    await lobby(); openAccount();
    const before = deletes;
    await click('nDelete');
    assert.equal(deletes, before, 'first press must only show a warning');
    const warning = document.getElementById('nMsg').textContent;
    await interrupt();
    await click('nDelete');
    if (deletes !== before || document.getElementById('nMsg').textContent !== warning) {
      failures.push(label);
    } else {
      await click('nDelete');
      assert.equal(deletes, before + 1, 'two uninterrupted presses must still request deletion');
    }
    R.onBack();
  }
  Object.assign(account, previous);
  account.player = player;
  assert.deepEqual(failures, [], 'deletion confirmation survived an interruption');
}

// Leave during ticket acquisition and return before the previous response arrives.
await lobby();
const count = sockets.length;
let finish;
const tickets = [];
account.ticket = () => new Promise(resolve => { tickets.push(resolve); });
const request = click('nQuick');
escape();
await lobby();
const freshRequest = click('nFriend');
assert.equal(tickets.length, 2, 'abandoned ticket request blocked the new lobby button');
tickets[0]('late');
await request;
assert.equal(sockets.length, count, 'abandoned ticket opened a socket');
// The old request's completion must not unlock the still-pending new one.
const repeated = click('nQuick');
assert.equal(tickets.length, 2, 'old completion unlocked a pending match request');
tickets[1]('current');
await freshRequest;
await repeated;
assert.equal(sockets.length, count + 1);
assert.equal(R.NET.how, 'friend', 'a queued click replaced the new match');
account.ticket = async () => 'test';
R.onBack();

// The previous lobby's slow responses must not overwrite the new visit.
{
  let oldGames, oldRooms;
  const games = w => ({ record: { rated: { w, l: 0, d: 0 } }, games: [] });
  account.games = () => new Promise(resolve => { oldGames = resolve; });
  account.rooms = () => new Promise(resolve => { oldRooms = resolve; });
  await lobby();
  R.onBack();
  account.games = async () => games(12);
  account.rooms = async () => ({ rooms: [], waiting: 12 });
  await lobby();
  const rec = document.getElementById('nRec'), rooms = document.getElementById('nCount');
  const latest = [rec.textContent, rooms.textContent];
  assert.ok(latest.every(s => s.includes('12')));
  oldGames(games(3)); oldRooms({ rooms: [], waiting: 3 });
  await turn();
  assert.deepEqual([rec.textContent, rooms.textContent], latest, 'old lobby replaced live results');
  // A sign-out and sign-in can happen without leaving the lobby.
  account.signOut = async () => { account.player = null; };
  account.dev = async () => {
    account.player = { id: 2, state: 'ok', nick: 'Other' };
    return { access: 'test' };
  };
  await click('nOut');
  account.games = async () => games(7);
  await click('nDev');
  await turn();
  assert.ok(rec.textContent.includes('7'), 'record belongs to the new player');
  R.onBack();
  account.games = account.rooms = async () => ({});
}

// Cancel while connecting, and after receiving a seat, must still work.
for (const joined of [false, true]) {
  await lobby();
  await click('nQuick');
  const link = sockets.at(-1);
  if (joined) link.receive({ s: 'joined', seat: 'b' });
  click('nCancel');
  assert.equal(link.readyState, 3);
  link.receive({ s: 'ready', role: 'host', seed: 12, kind: 'quick' });
  assert.equal(R.NET.role, null);
  assert.equal(screen, 'online');
  R.onBack();
}

// Cancelling search during practice keeps the practice game running.
{
  await lobby();
  const link = await wait();
  click('nPractice');
  const practice = R.G;
  click('nPractice');
  assert.equal(R.G === practice, true, 'late practice click restarted the game');
  click('nSeekX');
  assert.equal(link.readyState, 3);
  link.receive({ s: 'ready', role: 'host', seed: 12, kind: 'quick' });
  assert.equal(R.NET.role, null);
  assert.equal(R.G === practice, true);
  R.onBack(); click('pQuit');
}

// Pausing practice, restarting it and being matched must never resurrect the previous lesson.
R.startScenario(2, true);
R.onBack(); click('pQuit');
await lobby();
const ws = await wait();
click('nPractice');
assert.ok(R.NET.practice);
R.onBack(); click('pRestart');
assert.ok(!R.G.scen && R.G.aiOn && R.NET.practice);
assert.equal(R.NET.state, 'waiting');
ws.receive({ s: 'ready', role: 'host', kind: 'quick', seed: 11 });
const game = R.G;
// The match can begin between pointerdown and the queued cancel click.
for (const id of ['nSeekX', 'nCancel']) {
  click(id);
  assert.equal(R.NET.role, 'host', id + ' disconnected a matched player');
  assert.equal(ws.readyState, 1);
}
R.onBack();
assert.equal(screen, 'pause');
assert.equal(document.getElementById('pRestart').style.display, 'none');
assert.equal(pauseLabels.get('[data-t="k161"]').textContent, '기권하기');
click('pRestart');
assert.equal(R.G, game);
assert.equal(R.NET.role, 'host');
assert.equal(ws.readyState, 1);
click('pResume');
const sounds = [];
R.AU.sting = win => sounds.push(win);
R.endGame(-1, 'score');
R.endGame(1, 'resign'); // an obsolete action cannot change the settled result
assert.deepEqual(R.G.over, { winner: -1, how: 'score' });
assert.deepEqual(sounds, [], 'no defeat on a draw');
await waitForResult();
click('rQuit'); await turn();
assert.equal(screen, 'online');
R.onBack();
assert.equal(screen, 'title', 'the finished board is gone');
// A new queue request must not fire if the user leaves while the lobby is loading.
await lobby();
const second = await wait();
second.receive({ s: 'ready', role: 'guest', kind: 'quick', seed: 77 });
// A previous result must not close this new quick match or start another queue.
const guest = R.G;
click('rAgain'); click('rQuit');
assert.equal(R.G === guest && !guest.over, true);
assert.equal(second.readyState, 1);
// the red edges of the last ten seconds end with the game, on the device that is only told of the end as well
guest.timeLeft = 4; R.step(0.016);
assert.ok(redEdges.has('beat'), 'the last ten seconds were not shown');
R.endGame(1, 'score');
assert.ok(!redEdges.has('beat'), 'the red edges stayed on the result and into the next game');
assert.deepEqual(sounds, [true]);
await waitForResult();
account.load = () => new Promise(resolve => { finish = () => resolve({ v: 1 }); });
const before = sockets.length;
click('rAgain'); R.onBack(); finish(); await turn();
assert.equal(screen, 'title');
assert.equal(sockets.length, before);

// Resigning while the guest's socket is closed must survive reconnect;
// the host, not the guest, still determines the official outcome.
account.load = async () => ({ v: 1, legal: {} });
await lobby();
const disconnected = await wait();
disconnected.receive({ s: 'ready', role: 'guest', kind: 'quick', seed: 33 });
const beforeReconnect = sockets.length;
disconnected.close();
assert.equal(R.NET.state, 're');
R.onBack(); click('pQuit');
assert.equal(R.NET.resignPending, false, 'one stray press gave the game up');
click('pQuit');
assert.equal(R.NET.resignPending, true, 'the second press did not resign');
assert.ok(!R.G.over, 'a guest must wait for the host result');
const started = performance.now();
while (sockets.length === beforeReconnect) {
  assert.ok(performance.now() - started < 5000, 'guest did not reconnect');
  await new Promise(resolve => setTimeout(resolve, 25));
}
const resumed = sockets.at(-1);
const resigns = ws => ws.sent.filter(m => m.t === 'rs').length;
resumed.receive({ s: 'rejoined' });
assert.equal(resigns(resumed), 1, 'resignation lost when the guest reconnects');
// If the host was away as well, resend on the peer's return.
resumed.receive({ s: 'away' });
resumed.receive({ s: 'back' });
assert.equal(resigns(resumed), 2, 'resignation lost when the host reconnects');
assert.ok(!R.G.over, 'retries must not settle the guest result locally');
R.endGame(0, 'resign');
await waitForResult();
resumed.receive({ s: 'back' });
assert.equal(resigns(resumed), 2, 'a settled result must not send another resignation');
// Reuse the same table and socket for a fresh game, without leaving the lobby.
resumed.receive({ s: 'ready', role: 'guest', kind: 'friend', seed: 34 });
assert.ok(!R.G.over);
resumed.receive({ s: 'back' });
assert.equal(resigns(resumed), 2, 'resignation carried over into the next match');
resumed.receive({ s: 'away' });
R.onBack(); click('pQuit');
assert.equal(resigns(resumed), 2, 'one stray press gave the game up');
// asked, then back to the board and into the menu again: the question starts over
click('pResume'); R.onBack(); click('pQuit');
assert.equal(resigns(resumed), 2, 'a press from an earlier visit to the menu counted');
click('pQuit');
assert.equal(resigns(resumed), 3, 'connected guest must still send resignation immediately');
resumed.receive({ s: 'back' });
assert.equal(resigns(resumed), 4, 'retry an intent sent while the peer was absent');
R.endGame(0, 'resign');
await waitForResult();
click('rQuit'); await turn(); R.onBack();

console.log('lobby ok');
