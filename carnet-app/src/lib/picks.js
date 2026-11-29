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

export function pickFour(best, round = 0, { maxWalk = 20 } = {}) {
  if (!best) return { picks: [], now: null, next: null };
  const g = (k) => best.groups.find((x) => x.key === k)?.rows || [];
  // A short walk, if we know where you are; otherwise whatever ranks best.
  const near = (r) => r.walk == null || r.walk <= maxWalk;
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
  // Not enough of one kind: fill from the other, then from anything later today.
  const fill = [...now, ...later].filter((r) => !used.has(r.id));
  const picks = [...a, ...b];
  for (const r of fill) { if (picks.length >= 4) break; picks.push(r); used.add(r.id); }
  return { picks, now: a[0]?.win?.meal || null, next: b[0]?.win?.meal || null, pools: now.length + later.length };
}

// "2 for dinner, 2 for drinks"
export function picksLine(picks) {
  const n = {};
  for (const p of picks) { const m = p.win?.meal; if (m) n[m] = (n[m] || 0) + 1; }
  return Object.entries(n).map(([m, k]) => `${k} for ${WORD[m]}`).join(', ');
}

// "Tonight", "This afternoon", "This morning", "Late tonight"
export function partOfDay(date = new Date()) {
  const h = date.getHours();
  return h < 5 || h >= 23 ? 'Late tonight' : h < 12 ? 'This morning' : h < 17 ? 'This afternoon' : 'Tonight';
}
