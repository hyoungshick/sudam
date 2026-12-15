// Glicko-2 (Glickman, "Example of the Glicko-2 system", 2013), one game per rating period: both players are updated
// from their values before the game. Ratings are kept on the Glicko scale (1500, RD 350, volatility 0.06).
export const START = { r: 1500, rd: 350, vol: 0.06 };
const TAU = 0.5, Q = 173.7178, EPS = 1e-6, DAY = 86400000;
const C2 = 142; // RD grows by this much squared per idle day: 60 becomes about 110 after two months

// the uncertainty grows while a player is away
export function aged(p, now) {
  if (!p.at) return { ...p };
  const days = Math.max(0, (now - p.at) / DAY);
  return { ...p, rd: Math.min(START.rd, Math.sqrt(p.rd * p.rd + C2 * days)) };
}

// one player's new rating after a list of games [{ opp, score }] (score 1 win, 0.5 draw, 0 loss); 수담 rates one game at a time
export function rate(me, games) {
  const mu = (me.r - 1500) / Q, phi = me.rd / Q, sigma = me.vol;
  let vInv = 0, dSum = 0;
  for (const { opp, score } of games) {
    const muJ = (opp.r - 1500) / Q, phiJ = opp.rd / Q, g = 1 / Math.sqrt(1 + 3 * phiJ * phiJ / (Math.PI * Math.PI)), E = 1 / (1 + Math.exp(-g * (mu - muJ)));
    vInv += g * g * E * (1 - E); dSum += g * (score - E);
  }
  const v = 1 / vInv, delta = v * dSum;
  // the new volatility (step 5, the Illinois algorithm)
  const a = Math.log(sigma * sigma), d2 = delta * delta, p2 = phi * phi;
  const f = (x) => { const ex = Math.exp(x); return ex * (d2 - p2 - v - ex) / (2 * (p2 + v + ex) ** 2) - (x - a) / (TAU * TAU); };
  let A = a, B;
  if (d2 > p2 + v) B = Math.log(d2 - p2 - v);
  else { let k = 1; while (f(a - k * TAU) < 0) k++; B = a - k * TAU; }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > EPS; i++) {
    const C = A + (A - B) * fA / (fB - fA), fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const sigma2 = Math.exp(A / 2);
  const phiStar = Math.sqrt(p2 + sigma2 * sigma2);
  const phi2 = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const mu2 = mu + phi2 * phi2 * dSum;
  return { r: 1500 + Q * mu2, rd: Math.min(START.rd, Q * phi2), vol: sigma2 };
}
