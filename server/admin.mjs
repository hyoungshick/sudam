// The operator's tool, run on the server itself (fly ssh console, then: node admin.mjs <command>). There is no admin
// page on the network. Everything done here is written to the account's log.
//   node admin.mjs show <name|id>             the account, its devices and its log
//   node admin.mjs suspend <name|id> <days> <why>
//   node admin.mjs unsuspend <name|id>
//   node admin.mjs rename <name|id> <why>     takes the name away; the player must choose another
//   node admin.mjs ban <name|id> <why>        removes the account; the same sign-in can never join again
//   node admin.mjs erase <name|id> <why>      removes the account at once with no wait (found to be under 14; or at the owner's request)
//   node admin.mjs stats
import { openDb } from './db.mjs';
import { accounts, keyring } from './auth.mjs';

const [cmd, who, ...rest] = process.argv.slice(2);
if (!process.env.SUDAM_DB || !process.env.SUDAM_SECRET) { console.error('SUDAM_DB and SUDAM_SECRET must be set'); process.exit(1); }
const db = openDb(process.env.SUDAM_DB), acc = accounts(db, { keys: keyring(process.env.SUDAM_SECRET) });
const when = (ms) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '-');
if (cmd === 'stats') {
  const one = (s) => Object.values(db.prepare(s).get())[0];
  console.log({ players: one("SELECT COUNT(*) FROM players WHERE status = 'active'"), waitingForGuardian: one("SELECT COUNT(*) FROM players WHERE status = 'pending'"), under14: one("SELECT COUNT(*) FROM players WHERE minor = 1 AND status = 'active'"), leaving: one('SELECT COUNT(*) FROM players WHERE delete_at IS NOT NULL AND deleted_at IS NULL'), gone: one("SELECT COUNT(*) FROM players WHERE status = 'gone'"), devices: one('SELECT COUNT(*) FROM sessions') });
  process.exit(0);
}
const p = who ? acc.find(who) : null;
if (!p || p.deleted_at) { console.error(who ? 'no such player: ' + who : 'usage: node admin.mjs show|suspend|unsuspend|rename|ban|erase|stats <name|id> ...'); process.exit(1); }
if (cmd === 'show') { console.log(acc.view(p.id)); console.table(acc.sessions(p.id, 0).map((s) => ({ device: s.device, platform: s.platform, since: when(s.since), seen: when(s.seen) }))); console.table(acc.log(p.id).map((l) => ({ at: when(l.at), what: l.what, detail: l.detail }))); }
else if (cmd === 'suspend') { const days = +rest[0]; if (!(days > 0)) { console.error('days?'); process.exit(1); } acc.suspend(p.id, days, rest.slice(1).join(' ')); console.log('suspended', p.nick || p.id, 'for', days, 'days'); }
else if (cmd === 'unsuspend') { acc.unsuspend(p.id); console.log('ok'); }
else if (cmd === 'rename') { acc.forceRename(p.id, rest.join(' ')); console.log('name taken away from', p.id); }
else if (cmd === 'erase') { acc.erase(p.id, rest.join(' ')); console.log('erased', p.nick || p.id); }
else if (cmd === 'ban') { acc.ban(p.id, rest.join(' ')); console.log('banned', p.nick || p.id); }
else { console.error('unknown command'); process.exit(1); }
