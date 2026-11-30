import test from 'node:test';
import assert from 'node:assert/strict';
import { stayFor, moveOn } from '../../src/lib/util.js';

const A = { id: 'a', name: 'Le Petit Belleville', lat: 48.87, lng: 2.38, from_date: '2026-11-25', to_date: '2026-11-28' };
const B = { id: 'b', name: 'Hôtel Mélisande', lat: 48.872, lng: 2.354, from_date: '2026-11-28', to_date: '2026-12-02', check_out: '12:00' };

test('moving day: the old place until check-out, then the new one', () => {
  assert.equal(stayFor([A, B], '2026-11-26').id, 'a');
  assert.equal(stayFor([A, B], '2026-11-28', 9 * 60).id, 'a');
  assert.equal(stayFor([A, B], '2026-11-28', 11 * 60 + 30).id, 'b');
  assert.equal(stayFor([A, B], '2026-11-28', 23 * 60).id, 'b');
  assert.equal(stayFor([A, B], '2026-11-30').id, 'b');
  // Check-out time from the stay itself.
  const A2 = { ...A, check_out: '10:00' };
  assert.equal(stayFor([A2, B], '2026-11-28', 10 * 60 + 15).id, 'b');
});

test('which days are moving days', () => {
  assert.deepEqual(Object.keys(moveOn([A, B], '2026-11-28') || {}), ['from', 'to']);
  assert.equal(moveOn([A, B], '2026-11-28').from.id, 'a');
  assert.equal(moveOn([A, B], '2026-11-27'), null);
  assert.equal(moveOn([B], '2026-11-28'), null);
});
