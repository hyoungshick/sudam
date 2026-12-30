// 박 훈장's recordings are most of the app's weight, so none may stay behind when the lesson that played it is gone.
// The lines he can speak are read from the game itself: the steps of the drills, the missions, the reasons a gesture
// fails, and what the code calls by name. A line whose recording has not arrived yet is allowed (its words are shown).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadGame } from './host.mjs';
const R = await loadGame('?notitle&nosw&norender&noscene');
const at = (p) => new URL('../' + p, import.meta.url), text = (p) => readFileSync(at(p), 'utf8');
const code = text('src/main.js') + text('src/scenarios.js'), said = new Set(), shown = new Set();
for (const sc of R.SCENARIOS) {
  for (const k of sc.says || []) said.add(k);
  if (sc.intro) said.add(sc.intro); else if (sc.mission) said.add(`pz.${sc.pz}.intro`);
  if (sc.mission) said.add(`pz.${sc.pz}.hint`);
  if (sc.drill && sc.count) shown.add(`dr.${sc.id.slice(2)}.end`); // words on the result screen, never spoken
}
for (const [, args] of code.matchAll(/(?:lessonWhy|showDeny)\(([^;]*?)\);/g)) for (const [, k] of args.matchAll(/'(cap|ki|line|lineki|place|short)'/g)) said.add('why.' + k);
// (t('...') is a word on the screen, not one of his lines)
for (const [, k] of code.replace(/\bt\([^()]*\)/g, '').matchAll(/'((?:tut|ms|grad|pro)\.[\w.]+)'/g)) said.add(k);
for (const [, k] of code.matchAll(/voice: \['tutor', `([\w-]+)-\$\{getLang\(\)\}\.mp3`\]/g)) said.add(k);

const lines = JSON.parse(text('assets/voice/tutor/lines.json')), langs = ['ko', 'en', 'ja', 'zh'];
const both = (set) => [...set].map((k) => k.replace(/\./g, '-')).flatMap((k) => lines[k + '-pc'] ? [k, k + '-pc'] : [k]);
const spoken = new Set(both(said)), words = new Set([...spoken, ...both(shown)]);
const files = readdirSync(at('assets/voice/tutor')).filter((f) => f.endsWith('.mp3')).sort(), index = JSON.parse(text('assets/voice/tutor/index.json'));
const idle = files.filter((f) => !spoken.has(f.replace(/-(ko|en|ja|zh)\.mp3$/, '')));
if (process.argv.includes('--list')) { console.log(JSON.stringify({ idle, lines: Object.keys(lines).filter((k) => !words.has(k)) })); process.exit(0); }
assert.deepEqual([...words].filter((k) => !lines[k] || langs.some((l) => !lines[k][l])), [], 'he is asked for a line that has no words');
assert.deepEqual(idle, [], 'recordings nothing in the game plays');
assert.deepEqual(Object.keys(lines).filter((k) => !words.has(k)), [], 'lines nothing in the game says');
assert.deepEqual([...index].sort(), files, 'index.json and the recordings differ');
const waiting = [...spoken].flatMap((k) => langs.map((l) => `${k}-${l}.mp3`)).filter((f) => !files.includes(f));
console.log(`voice test passed: ${spoken.size} lines, ${files.length} recordings` + (waiting.length ? `, not recorded yet: ${waiting.join(' ')}` : '')); process.exit(0);
