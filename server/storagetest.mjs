// Every key this game keeps on the device (sudam.*) must be declared once, either as the player's data (erased by
// 기록 지우기) or as the device's own (kept). A new record that is in neither list would quietly survive a reset.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('../src/', import.meta.url).pathname;
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) walk(join(dir, e.name)); else if (e.name.endsWith('.js')) files.push(join(dir, e.name));
  }
})(SRC);
const main = readFileSync(join(SRC, 'main.js'), 'utf8');
const list = (name) => {
  const m = main.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`));
  assert.ok(m, name + ' is not declared in src/main.js');
  return [...m[1].matchAll(/'(sudam\.[A-Za-z0-9.]+)'/g)].map((x) => x[1]);
};
const player = list('PLAYER_DATA'), device = list('DEVICE_DATA');
const both = player.filter((k) => device.includes(k));
assert.deepEqual(both, [], 'keys declared as both player data and device data');

const NOT_KEYS = new Set(['sudam.apk']); // the app's file name in a release, not something kept on the device
const used = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/['"`](sudam\.[A-Za-z0-9.]+)['"`]/g)) if (!NOT_KEYS.has(m[1])) used.add(m[1]);
const missing = [...used].filter((k) => !player.includes(k) && !device.includes(k)).sort();
assert.deepEqual(missing, [], 'keys used in src/ but in neither PLAYER_DATA nor DEVICE_DATA (src/main.js)');
// every write goes through src/store.js, which tells the player once when this device cannot keep their progress
const direct = files.filter((f) => !f.endsWith('/store.js') && /localStorage\.setItem/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(SRC.length));
assert.deepEqual(direct, [], 'localStorage.setItem outside src/store.js (use put/putJSON)');
console.log(`storagetest: ${used.size} keys, ${player.length} player data, ${device.length} device data`);
