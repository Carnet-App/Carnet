import test from 'node:test';
import assert from 'node:assert/strict';
import { catOfCost, byCategory, byDay, spendLine } from '../../src/lib/spend.js';

const items = [{ id: 'p1', title: 'Le Grand Bain', category: 'eat' }, { id: 'p2', title: 'Bar nouveau', category: 'drink' }, { id: 'p3', title: 'Crazy Horse', category: 'culture' }];

test('what a cost was for', () => {
  assert.deepEqual(catOfCost({ title: 'Anything', category: 'stay' }, items), { key: 'stay', how: 'chosen' });
  assert.equal(catOfCost({ title: 'x', receipt: { item_id: 'p2' } }, items).key, 'drinks');
  assert.deepEqual(catOfCost({ title: 'Le grand bain' }, items), { key: 'eat', how: 'plan' });
  assert.equal(catOfCost({ title: 'Crazy Horse' }, items).key, 'tickets');
  assert.equal(catOfCost({ title: 'Taxi home' }).key, 'transport');
  assert.equal(catOfCost({ title: 'Eurostar' }).key, 'transport');
  assert.equal(catOfCost({ title: 'Breakfast' }).key, 'coffee');
  assert.equal(catOfCost({ title: 'Le cafe des delices' }).key, 'coffee');
  assert.equal(catOfCost({ title: 'Wine' }).key, 'drinks');
  assert.equal(catOfCost({ title: 'moon bar' }).key, 'drinks');
  assert.equal(catOfCost({ title: 'Crepes' }).key, 'eat');
  assert.equal(catOfCost({ title: 'Airbnb Marais' }).key, 'stay');
  assert.equal(catOfCost({ title: 'Monoprix' }).key, 'shopping');
  assert.deepEqual(catOfCost({ title: 'Something' }), { key: 'eat', how: 'guess' });
});

test('totals by category and by day, whole group or one share', () => {
  const ex = [
    { title: 'Le grand bain', amount: 243.12, shares: { me: 71.28 }, spent_on: '2026-11-28' },
    { title: 'Wine', amount: 11.9, shares: { me: 2.98 }, spent_on: '2026-11-28' },
    { title: 'Moon bar', amount: 60, shares: { me: 15 }, spent_on: '2026-11-27' },
    { title: 'Taxi', amount: 20, shares: { other: 20 }, spent_on: '2026-11-27' },
  ];
  const all = byCategory(ex, items);
  assert.deepEqual(all.map((c) => [c.key, c.amount]), [['eat', 243.12], ['drinks', 71.9], ['transport', 20]]);
  assert.deepEqual(byCategory(ex, items, 'me').map((c) => [c.key, c.amount]), [['eat', 71.28], ['drinks', 17.98]]);
  assert.deepEqual(byDay(ex), [{ day: '2026-11-27', amount: 80 }, { day: '2026-11-28', amount: 255.02 }]);
  assert.equal(spendLine(all), 'Mostly eating out. Drinks next, ahead of transport.');
});
