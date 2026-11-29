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

test('dinner already planned: drinks fill the picks', () => {
  const { picks } = pickFour(best(sun(19, 57), { dayItems: [{ start_time: '20:00', category: 'eat' }] }));
  assert.ok(picks.every((p) => p.category === 'drink'));
  assert.equal(picks.length, 3, 'only three drinks within a short walk');
});
