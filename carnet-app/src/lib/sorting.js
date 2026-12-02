// What a dropped-in screenshot or PDF is, from the words read off it: a ticket or booking,
// a receipt, or (most often) places. Runs on what the text reader already found.
import { looksLikeTicket } from './capture.js';

const PRICE = /\b\d{1,4}[.,]\d{2}\b/g;
const TILL = /\b(total|ttc|tva|vat|subtotal|sous[- ]total|addition|montant|amount due|à payer|a payer|cb|carte bancaire|espèces|especes|cash|ticket n|table \d|couverts?|service)\b/i;

export function looksLikeReceipt(text = '') {
  const prices = (text.match(PRICE) || []).length;
  return prices >= 4 && TILL.test(text);
}

// 'ticket' | 'receipt' | 'places'
export function kindOfDrop({ text = '', qr = null, video = false } = {}) {
  if (video) return 'places';
  if (looksLikeTicket(text, qr)) return 'ticket';
  if (looksLikeReceipt(text)) return 'receipt';
  return 'places';
}
