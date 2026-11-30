import { now } from './clock.js';
// The four picks across the top of Places: two for what suits now and two for what comes next
// (at 20:00, two dinners and two drinks), from your list, not been, a short walk away. The refresh
// arrow moves both pairs on to the next-best, round and round.
// Built on bestNow's groups, which already leave out places you've been or passed on, meals
// already sorted today, and order each group by open now, the crew's votes and distance.

const WORD = { coffee: 'coffee', brunch: 'brunch', lunch: 'lunch', dinner: 'dinner', drinks: 'drinks', dancing: 'dancing' };

// n places from a pool, starting further along each round; fewer only if the pool is smaller.
function take(pool, n, round, skip = new Set()) {
  const free = pool.filter((r) => !skip.has(r.id));
  if (!free.length) return [];
  const out = [];
  const start = (round * n) % free.length;
  for (let i = 0; i < Math.min(n, free.length); i++) out.push(free[(start + i) % free.length]);
  return out;
}

export function pickFour(best, round = 0, { maxWalk = 20, wider = 35, known = true } = {}) {
  if (!best) return { picks: [], now: null, next: null };
  const g = (k) => best.groups.find((x) => x.key === k)?.rows || [];
  // A short walk; places with no pin can't be placed, so they're never picks (unless we don't know
  // where you are at all). Fewer than four within a short walk: look a little further.
  const within = (m) => (r) => (r.walk == null ? !known : r.walk <= m);
  let near = within(maxWalk);
  if ([...g('now'), ...g('later')].filter(near).length < 4) near = within(wider);
  // Still fewer than four: the nearest that suit, wherever they are (they're ordered nearest first).
  if ([...g('now'), ...g('later')].filter(near).length < 4) near = within(Infinity);
  const now = g('now').filter(near);
  const later = g('later').filter(near);
  // Pair by kind: what suits now and ends soonest first (dinner before drinks at 20:00, lunch
  // before coffee at 13:00), then the next kind, now or later today.
  const meals = [...new Map([...now, ...later].filter((r) => r.win).map((r) => [r.win.meal, r.win])).values()]
    .sort((x, y) => (y.now ? 1 : 0) - (x.now ? 1 : 0) || x.to - y.to);
  const pool = (m) => [...now, ...later].filter((r) => r.win?.meal === m);
  const a = take(meals[0] ? pool(meals[0].meal) : now, 2, round);
  const used = new Set(a.map((r) => r.id));
  let b = take(meals[1] ? pool(meals[1].meal) : later, 2, round, used);
  b.forEach((r) => used.add(r.id));
  // A meal already on today's plan (dinner booked): still offer one or two others for it, in
  // case you'd rather swap. They take the second pair's place when there's no other kind to show.
  const MEAL = new Set(['brunch', 'lunch', 'dinner']);
  const alts = g('done').filter((r) => r.win && MEAL.has(r.win.meal) && near(r) && !r.win.sorted).map((r) => ({ ...r, alt: true }));
  const altsNow = alts.filter((r) => r.win.now);
  if (altsNow.length) {
    const want = b.length ? 1 : 2;
    const x = take(altsNow, want, round, used);
    x.forEach((r) => used.add(r.id));
    if (b.length > 3 - x.length) b = b.slice(0, Math.max(0, 4 - a.length - x.length));
    b = [...b, ...x];
  }
  // Not enough of one kind: fill from the other, then from anything later today.
  const fill = [...now, ...later, ...altsNow].filter((r) => !used.has(r.id));
  const picks = [...a, ...b];
  for (const r of fill) { if (picks.length >= 4) break; picks.push(r); used.add(r.id); }
  return { picks, now: a[0]?.win?.meal || null, next: b[0]?.win?.meal || null, pools: now.length + later.length };
}

// "2 for dinner, 2 for drinks"
export function picksLine(picks) {
  const n = {};
  for (const p of picks) { const m = p.win?.meal && (p.alt ? `another ${WORD[p.win.meal]}` : WORD[p.win.meal]); if (m) n[m] = (n[m] || 0) + 1; }
  // "2 for drinks, another dinner idea" / "2 for drinks, 2 other dinner ideas"
  return Object.entries(n).map(([m, k]) => (m.startsWith('another') ? (k === 1 ? `${m} idea` : `${k} other ${m.slice(8)} ideas`) : `${k} for ${m}`)).join(', ');
}

// "Tonight", "This afternoon", "This morning", "Late tonight"
export function partOfDay(date = now()) {
  const h = date.getHours() + date.getMinutes() / 60;
  return h < 5 || h >= 23 ? 'Late tonight' : h < 11 ? 'This morning' : h < 14.5 ? 'Lunchtime' : h < 17 ? 'This afternoon' : 'Tonight';
}
