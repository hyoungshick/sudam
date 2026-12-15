// Sending e-mail (only ever to a guardian, about a child's sign-up). With RESEND_API_KEY and MAIL_FROM set, letters go
// through Resend's HTTP API; with DEV_LOGIN they are kept in memory and printed; otherwise there is no mail, and the
// server does not take sign-ups under 14 at all.
export function makeMailer(env = process.env, { dev = false } = {}) {
  const key = env.RESEND_API_KEY, from = env.MAIL_FROM;
  if (key && from) return { ready: true, async send({ to, subject, text }) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text }) });
    if (!r.ok) throw new Error('mail ' + r.status); return true;
  } };
  if (dev) { const outbox = []; return { ready: true, outbox, async send(m) { outbox.push(m); if (outbox.length > 50) outbox.shift(); console.log('[mail to ' + m.to + '] ' + m.subject + '\n' + m.text); return true; } }; }
  return { ready: false, async send() { throw new Error('no mail'); } };
}
