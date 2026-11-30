import test from 'node:test';
import assert from 'node:assert/strict';
import { shortName, colOf, warning, dupes, dupeLine, suggestTime, fitsFor, tally, tallySentence, whereLine, kindOf, freeSpan } from '../../src/lib/tripGrid.js';

const DAY = '2026-11-28'; // a Saturday
const I = (id, title, category, time, extra = {}) => ({ id, title, category, day: DAY, start_time: time, ...extra });

test('short names for the grid', () => {
  assert.equal(shortName('Musée d’Orsay'), 'Orsay');
  assert.equal(shortName("Musee D'Orsay"), 'Orsay');
  assert.equal(shortName('Jardin du Luxembourg'), 'Luxembourg');
  assert.equal(shortName('Le Petit Grain (Belleville)'), 'Le Petit Grain');
  assert.equal(shortName('Little Red Door, Paris'), 'Little Red Door');
  assert.equal(shortName('Opéra Garnier'), 'Opéra Garnier');
});

test('columns: late night belongs to the evening', () => {
  assert.equal(colOf('09:00'), 'morning');
  assert.equal(colOf('14:00'), 'afternoon');
  assert.equal(colOf('21:55'), 'evening');
  assert.equal(colOf('01:30'), 'evening');
});

test('warnings from opening hours', () => {
  const shutSun = { hours: { periods: [0, 1, 2, 3, 4, 5].map((d) => [d, 12 * 60, 23 * 60]) } };
  assert.equal(warning(I('a', 'Racines', 'eat', '19:00', { day: '2026-11-29' }), shutSun), 'shut Sundays');
  const evenings = { hours: { periods: [0, 1, 2, 3, 4, 5, 6].map((d) => [d, 18 * 60, 26 * 60]) } };
  assert.equal(warning(I('b', 'Liquiderie', 'drink', '15:30'), evenings), 'opens 18:00');
  assert.equal(warning(I('c', 'Liquiderie', 'drink', '19:00'), evenings), null);
  assert.equal(warning(I('d', 'Nowhere', 'drink', '19:00'), null), null);
});

test('duplicates: same place or same name, not check-ins', () => {
  const items = [
    I('1', 'Opera Garnier', 'culture', '16:00', { day: '2026-11-27' }), I('2', 'Opéra Garnier', 'culture', '19:30', { day: '2026-11-27' }),
    I('3', 'Orsay', 'culture', '17:30', { day: '2026-11-25', place_id: 'p1' }), I('4', 'Musée d’Orsay', 'culture', '17:30', { day: '2026-11-26', place_id: 'p1' }),
    I('5', 'Check in', 'other', '15:00'), I('6', 'Check in', 'other', '15:00', { day: '2026-11-27' }),
    { id: '7', title: 'Opéra Garnier', category: 'culture', day: null },
  ];
  const g = dupes(items);
  assert.equal(g.length, 2);
  assert.match(dupeLine(g.find((x) => x.key.startsWith('n:'))), /on Friday twice/);
  assert.match(dupeLine(g.find((x) => x.key === 'p:p1')), /on Wed and Thu/);
  assert.equal(dupes(items, new Set(['p:p1'])).length, 1);
});

test('a time that fits around what is planned', () => {
  const day = [I('a', 'Market', 'explore', '13:00'), I('b', 'Liquiderie', 'drink', '15:30')];
  assert.equal(suggestTime([], 'evening', 'eat'), '19:30');
  assert.equal(suggestTime([I('x', 'Le Grand Bain', 'eat', '19:30')], 'evening', 'eat') !== '19:30', true);
  assert.equal(suggestTime(day, 'afternoon', 'eat'), null); // no room for a long lunch
  const t = suggestTime(day.slice(0, 1), 'afternoon', 'eat');
  assert.ok(t && t >= '12:00' && t < '18:00');
  assert.equal(freeSpan(day, 'evening').from >= 17 * 60, true);
});

test('where an idea fits: open, the right time of day, nearest marked best', () => {
  const now = { day: '2026-11-27', min: 13 * 60 };
  const days = ['2026-11-27', '2026-11-28', '2026-11-29'];
  const items = [
    I('g', 'Opéra Garnier', 'culture', '19:30', { day: '2026-11-27', lat: 48.872, lng: 2.332 }),
    I('m', 'Marché aux Enfants Rouges', 'explore', '13:00', { lat: 48.863, lng: 2.362 }),
    I('r', 'Racines', 'eat', '19:00', { day: '2026-11-29', lat: 48.871, lng: 2.341 }),
  ];
  const idea = { id: 'b', title: 'Bouillon Chartier', category: 'eat', lat: 48.872, lng: 2.343, day: null };
  const spotOf = (i) => (i.lat != null ? { lat: i.lat, lng: i.lng } : null);
  const fits = fitsFor(idea, { hours: { periods: [0, 1, 2, 3, 4, 5, 6].map((d) => [d, 11.5 * 60, 24 * 60]) } }, { days, items, now, spotOf });
  assert.ok(fits.length >= 3);
  assert.ok(fits.every((f) => f.day >= now.day));
  assert.ok(!fits.some((f) => f.day === now.day && f.col === 'morning'));
  assert.equal(fits.filter((f) => f.best).length, 1);
  const best = fits.find((f) => f.best);
  assert.match(best.why, /min from/);
  // A bar only fits evenings.
  const bar = fitsFor({ id: 'x', title: 'Le Syndicat', category: 'drink', day: null }, null, { days, items, now, spotOf });
  assert.ok(bar.length && bar.every((f) => f.col === 'evening'));
});

test('the recap in the words people use', () => {
  const done = [
    I('1', 'Le Servan', 'eat', '20:00'), I('2', 'Le Grand Bain', 'eat', '20:00'), I('3', 'Racines', 'eat', '19:00'),
    I('4', 'Bar nouveau', 'drink', '21:00'), I('5', 'Little Red Door', 'drink', '22:00'),
    I('6', 'Musée d’Orsay', 'culture', '17:30', { place_id: 'o' }), I('6b', 'Orsay again', 'culture', '17:30', { place_id: 'o' }),
    I('7', 'Crazy Horse', 'culture', '21:00'), I('8', 'Eiffel Tower', 'culture', '14:00'),
    I('9', 'Marché aux Enfants Rouges', 'explore', '13:00'),
  ];
  assert.equal(kindOf(done[5]), 'museum');
  assert.equal(kindOf(done[7]), 'show');
  const rows = tally(done);
  assert.deepEqual(rows.map((r) => [r.word, r.n]), [['restaurants', 3], ['bars', 2], ['museum', 1], ['sight', 1], ['show', 1], ['market', 1]]);
  assert.equal(tallySentence(rows), 'Three restaurants, two bars, a museum, a sight, a show and a market.');
  assert.equal(tallySentence(tally([I('x', 'Orsay', 'culture', '10:00', { notes: 'museum' })])), 'A museum.');
});

test('where you went, in neighbourhood names', () => {
  const at = (z) => ({ address: `1 rue X, ${z} Paris, France` });
  assert.equal(whereLine([at('75004'), at('75004'), at('75019'), at('75020'), at('75007')], 'Paris'), 'Mostly the Marais and Belleville.');
  assert.equal(whereLine([at('75004')], 'Paris'), null);
});
