import test from 'node:test';
import assert from 'node:assert/strict';
import { kindOfDrop, looksLikeReceipt } from '../../src/lib/sorting.js';

test('what a dropped screenshot is', () => {
  const receipt = 'CAFE DES DELICES\nTable 4  Couverts 2\n2 Café crème 7,00\n1 Croque 12,50\n1 Salade 14,00\nTOTAL TTC 33,50\nTVA 10% 3,05\nCB 33,50';
  assert.equal(looksLikeReceipt(receipt), true);
  assert.equal(kindOfDrop({ text: receipt }), 'receipt');
  const post = 'lefooding\nLe Grand Bain, Belleville\nSmall plates and natural wine 🍷\n1,204 likes';
  assert.equal(kindOfDrop({ text: post }), 'places');
  assert.equal(kindOfDrop({ text: 'anything', video: true }), 'places');
  const ticket = 'E-TICKET\nMusée Picasso\nAdmission ticket\n28/11/2026 16:30\nBooking reference ABC123';
  assert.equal(kindOfDrop({ text: ticket, qr: 'XYZ' }), 'ticket');
});
