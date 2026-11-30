import test from 'node:test';
import assert from 'node:assert/strict';
import { bestNow } from '../../src/lib/bestNow.js';
import { pickFour, picksLine, partOfDay } from '../../src/lib/picks.js';

const sun = (h, m = 0) => new Date(2026, 10, 29, h, m);
const P = (id, category, walk, x = {}) => ({ id, name: id, category, walk, ...x });
const places = [
  P('D1', 'eat', 8), P('D2', 'eat', 7), P('D3', 'eat', 4), P('D4', 'eat', 12), P('Far', 'eat', 45),
  P('B1', 'drink', 6), P('B2', 'drink', 9), P('B3', 'drink', 15),
  P('Been', 'eat', 2), P('Sight', 'culture', 3),
];
const ratings = new Map([['Been', [{ email: 'seb', visited: true, vote: 1 }]]]);
const best = (date, extra = {}) => bestNow(places, { date, ratings, me: 'seb', ...extra });

test('at 19:57: two dinners and two drinks, near, never somewhere you’ve been', () => {
  const { picks } = pickFour(best(sun(19, 57)));
  assert.equal(picks.length, 4);
  assert.deepEqual(picks.map((p) => p.category), ['eat', 'eat', 'drink', 'drink']);
  assert.ok(!picks.some((p) => p.id === 'Been' || p.id === 'Far' || p.id === 'Sight'));
  assert.equal(picksLine(picks), '2 for dinner, 2 for drinks');
  assert.equal(partOfDay(sun(19, 57)), 'Tonight');
});

test('refresh moves both pairs on, and comes round again', () => {
  const b = best(sun(19, 57));
  const r0 = pickFour(b, 0).picks.map((p) => p.id);
  const r1 = pickFour(b, 1).picks.map((p) => p.id);
  assert.notDeepEqual(r0, r1);
  assert.equal(new Set(r1.slice(0, 2)).size, 2);
  assert.ok(r1.slice(0, 2).every((id) => !r0.slice(0, 2).includes(id)), 'new dinners');
  assert.deepEqual(pickFour(b, 2).picks.map((p) => p.id).slice(0, 2), r0.slice(0, 2), '4 dinners: round 2 is round 0 again');
});

test('dinner already planned: drinks lead, with a dinner alternative', () => {
  const { picks } = pickFour(best(sun(19, 57), { dayItems: [{ start_time: '20:00', category: 'eat' }] }));
  assert.equal(picks.length, 4);
  assert.ok(picks.slice(0, 2).every((p) => p.category === 'drink'));
  assert.ok(picks.some((p) => p.alt && p.category === 'eat'));
  assert.ok(!picks.some((p) => p.id === 'Been'));
});

test('no pin, no pick; too few nearby: look further until there are four', () => {
  const ps = [P('NoPin', 'drink', null), P('Near', 'drink', 10), P('Mid1', 'drink', 25), P('Mid2', 'drink', 30), P('Far', 'drink', 50)];
  const b = bestNow(ps, { date: sun(20, 30), me: 'seb', dayItems: [{ start_time: '19:00', category: 'eat' }] });
  const ids = pickFour(b, 0).picks.map((p) => p.id);
  assert.ok(!ids.includes('NoPin'));
  assert.deepEqual(ids.sort(), ['Far', 'Mid1', 'Mid2', 'Near'], 'still fewer than four within 35 min: the nearest, however far');
});

test('dinner on the plan: drinks, plus a dinner alternative or two', () => {
  const ps = [P('D1', 'eat', 5), P('D2', 'eat', 8), P('B1', 'drink', 6), P('B2', 'drink', 9), P('B3', 'drink', 12)];
  const b = bestNow(ps, { date: sun(20, 30), me: 'seb', dayItems: [{ start_time: '20:00', category: 'eat' }] });
  const { picks } = pickFour(b, 0);
  assert.equal(picks.length, 4);
  assert.ok(picks.filter((p) => p.alt).length >= 1, 'a dinner alternative');
  assert.ok(picks.filter((p) => p.category === 'drink').length >= 2);
  assert.match(picksLine(picks), /for drinks/);
  // Only one drink nearby: still four, with dinner alternatives filling in.
  const few = bestNow([P('D1', 'eat', 5), P('D2', 'eat', 8), P('D3', 'eat', 9), P('B1', 'drink', 6)], { date: sun(20, 30), me: 'seb', dayItems: [{ start_time: '20:00', category: 'eat' }] });
  assert.equal(pickFour(few, 0).picks.length, 4);
});

test('nearest first: a place 13 min away beats one 35 min away that has known hours', () => {
  const ps = [P('Charlot', 'eat', 35, { hours: { periods: [0, 1, 2, 3, 4, 5, 6].map((d) => [d, 450, 1500]) } }), P('Racines', 'eat', 13), P('Pristine', 'eat', 15)];
  const b = bestNow(ps, { date: new Date(2026, 10, 30, 12, 55), me: 'seb' });
  assert.deepEqual(b.groups.find((g) => g.key === 'now').rows.map((p) => p.id), ['Racines', 'Pristine', 'Charlot']);
  assert.equal(partOfDay(new Date(2026, 10, 30, 12, 55)), 'Lunchtime');
});
