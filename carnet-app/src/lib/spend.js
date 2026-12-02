// What a cost was for, and how the money splits by kind and by day. A cost's category is the one
// someone chose; otherwise it's worked out from the plan it came from, then from its name, so
// most costs never need touching.
export const SPEND = [
  { key: 'eat', label: 'Eating out', color: '#B5543A' },
  { key: 'drinks', label: 'Drinks', color: '#9A3D63' },
  { key: 'stay', label: 'Stay', color: '#5A4FB0' },
  { key: 'tickets', label: 'Tickets', color: '#2F5E8C' },
  { key: 'coffee', label: 'Coffee & breakfast', color: '#9A6A1E' },
  { key: 'transport', label: 'Transport', color: '#2F7A55' },
  { key: 'shopping', label: 'Shopping', color: '#6F665B' },
  { key: 'other', label: 'Other', color: '#B7AC9C' },
];
export const spendOf = (k) => SPEND.find((s) => s.key === k) || SPEND[SPEND.length - 1];

const FROM_PLAN = { eat: 'eat', drink: 'drinks', dance: 'drinks', coffee: 'coffee', culture: 'tickets', explore: 'other', other: 'other' };
const WORDS = [
  ['transport', /\b(taxi|uber|bolt|g7|m[ée]tro|navigo|train|sncf|eurostar|tgv|bus|tram|rer|flight|easyjet|ryanair|petrol|parking|lime|velib|v[ée]lib)\b/i],
  ['stay', /\b(h[oô]tel|airbnb|hostel|stay|apartment|appart|room|booking\.com|nights?)\b/i],
  ['tickets', /\b(tickets?|billets?|entry|entrance|mus[ée]e|museum|gallery|tour|show|cabaret|concert|expo|exhibition|cinema|cin[ée]ma|club entry)\b/i],
  ['coffee', /\b(coffee|caf[ée]|cafe|breakfast|brunch|petit[- ]d[ée]j|boulangerie|bakery|croissants?|pastr(y|ies)|p[âa]tisserie)\b/i],
  ['drinks', /\b(bar|bars|wine|vin|beers?|bi[èe]re|cocktails?|drinks?|pub|apéro|apero|aperitif|champagne|club|moon bar)\b/i],
  ['shopping', /\b(supermarket|monoprix|carrefour|franprix|shop|shopping|pharmac(y|ie)|souvenirs?|groceries|market haul)\b/i],
  ['eat', /\b(restaurant|resto|dinner|d[îi]ner|lunch|d[ée]jeuner|cr[êe]pes?|pizza|bistro|brasserie|sushi|ramen|burgers?|food|meal|tapas|bouillon)\b/i],
];
const plain = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// The category a cost counts as: { key, how } where how is 'chosen' | 'plan' | 'name' | 'guess'.
export function catOfCost(e, items = [], places = []) {
  if (e?.category && SPEND.some((s) => s.key === e.category)) return { key: e.category, how: 'chosen' };
  const linked = e?.receipt?.item_id ? items.find((i) => i.id === e.receipt.item_id) : null;
  const named = linked || items.find((i) => i.title && plain(i.title) === plain(e?.title) && FROM_PLAN[i.category]);
  if (named && FROM_PLAN[named.category]) return { key: FROM_PLAN[named.category], how: 'plan' };
  const saved = places.find((p) => p.name && plain(p.name) === plain(e?.title) && FROM_PLAN[p.category]);
  if (saved) return { key: FROM_PLAN[saved.category], how: 'plan' };
  for (const [k, re] of WORDS) if (re.test(e?.title || '')) return { key: k, how: 'name' };
  return { key: 'eat', how: 'guess' };
}

// Totals by category, biggest first. whose: null for the whole group, or an email for one share.
export function byCategory(expenses, items = [], whose = null, places = []) {
  const m = new Map();
  for (const e of expenses) {
    const v = whose ? +e.shares?.[whose] || 0 : +e.amount || 0;
    if (!v) continue;
    const k = catOfCost(e, items, places).key;
    m.set(k, Math.round(((m.get(k) || 0) + v) * 100) / 100);
  }
  return [...m.entries()].map(([key, amount]) => ({ ...spendOf(key), amount })).sort((a, b) => b.amount - a.amount);
}

// The day a cost belongs to.
export const dayOfCost = (e) => e.spent_on || (e.created_at ? String(e.created_at).slice(0, 10) : null) || 'undated';

// Totals by day, in date order.
export function byDay(expenses, whose = null) {
  const m = new Map();
  for (const e of expenses) {
    const v = whose ? +e.shares?.[whose] || 0 : +e.amount || 0;
    const d = dayOfCost(e);
    m.set(d, Math.round(((m.get(d) || 0) + v) * 100) / 100);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, amount]) => ({ day, amount }));
}

// "Mostly eating out. Drinks were next, ahead of the hotel."
export function spendLine(cats) {
  if (!cats.length) return '';
  const word = (c) => (c.key === 'stay' ? 'the place you stayed' : c.label.toLowerCase());
  const [a, b, c] = cats;
  const total = cats.reduce((s, x) => s + x.amount, 0);
  const head = a.amount / total >= 0.4 ? `Mostly ${word(a)}.` : `${a.label} came first.`;
  if (!b) return head;
  return `${head} ${b.label} next${c ? `, ahead of ${word(c)}` : ''}.`;
}
