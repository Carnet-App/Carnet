// The Trip view: the whole trip as a grid (days down the side, parts of the day across), and the
// recap once it's over. Pure helpers here; the screen is TripView.jsx.
import { openAt } from './facts.js';
import { walkMin, areaOf, slotOf, norm } from './util.js';
import { lengthFor } from './slots.js';

// Three columns, so names have room. Evening runs on past midnight (to 05:00).
export const TCOLS = [
  { key: 'morning', label: 'Morning', from: 5 * 60, to: 12 * 60, at: 10 * 60 },
  { key: 'afternoon', label: 'Afternoon', from: 12 * 60, to: 18 * 60, at: 13 * 60 },
  { key: 'evening', label: 'Evening · late', from: 18 * 60, to: 29 * 60, at: 19.5 * 60 },
];
const toM = (s) => (s ? +s.slice(0, 2) * 60 + +s.slice(3, 5) : null);
// Minutes into the trip day: 01:30 is 25:30 of the evening before.
export const nightMin = (s) => { const m = toM(s); return m == null ? null : m < 5 * 60 ? m + 1440 : m; };
export const colOf = (time) => { const m = nightMin(time); return m == null ? null : TCOLS.find((c) => m >= c.from && m < c.to)?.key || null; };
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;

// A name short enough for a grid cell: "Musée d'Orsay" → "Orsay", without "(Paris)" or ", Paris".
export function shortName(title = '') {
  let s = String(title).trim();
  s = s.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').replace(/\s*[,–—|-]\s*paris\b.*$/i, '').trim();
  s = s.replace(/^(mus[ée]e|museum)\s+(?:national\s+)?(?:de la |de l['’]|du |des |de |d['’])/i, '');
  s = s.replace(/^(jardin|parc|basilique|cath[ée]drale|[ée]glise)\s+(?:de la |de l['’]|du |des |de |d['’])/i, '');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length < 3) return String(title).trim();
  return s[0].toUpperCase() + s.slice(1);
}

// A Date for a plan's day and time (past midnight: the next calendar day).
export function dateAt(day, min) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + (min >= 1440 ? 1 : 0), Math.floor((min % 1440) / 60), min % 60);
}

// A plan at a time its place isn't open: "shut Sundays", "opens 18:00". null when fine or unknown.
export function warning(item, place, day = item?.day) {
  const m = nightMin(item?.start_time);
  if (!place?.hours?.periods?.length || m == null || !day) return null;
  const at = dateAt(day, m);
  const r = openAt(place.hours, at);
  if (!r || r.open) return null;
  if (r.closedToday) return `shut ${at.toLocaleDateString('en-GB', { weekday: 'long' })}s`;
  return r.opens ? `opens ${r.opens}` : 'closed by then';
}

const plain = (s) => norm(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')).replace(/[^a-z0-9]/g, '');
// The same thing on the plan more than once: the same place, or the same name.
// `dismissed` holds keys someone has said are fine.
export function dupes(items = [], dismissed = new Set()) {
  // Group by place and by name, so "Opera Garnier" typed in matches the Opéra Garnier pin.
  const byKey = new Map();
  const add = (k, i) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); };
  for (const i of items) {
    if (!i.day || i.category === 'other' || i.visibility === 'busy') continue;
    if (i.place_id) add('p:' + i.place_id, i);
    const n = plain(i.title);
    if (n) add('n:' + n, i);
  }
  const out = [];
  const seen = new Set();
  for (const [key, g] of byKey) {
    if (g.length < 2 || dismissed.has(key)) continue;
    const ids = g.map((i) => i.id).sort().join();
    if (seen.has(ids)) continue;
    seen.add(ids);
    out.push({ key, title: g.find((i) => i.place_id)?.title || g[0].title, items: [...g].sort((x, y) => (x.day + (x.start_time || '')).localeCompare(y.day + (y.start_time || ''))) });
  }
  return out;
}
const wd = (day, long) => new Date(day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short' });
export function dupeLine(g) {
  const days = [...new Set(g.items.map((i) => i.day))];
  return days.length === 1 ? `${g.title} is on ${wd(days[0], true)} ${g.items.length === 2 ? 'twice' : g.items.length + ' times'}.` : `${g.title} is on ${days.map((d) => wd(d)).join(' and ')}.`;
}

// Timed plans on a day, as spans in trip-day minutes.
function spansOn(dayItems, skipId) {
  return dayItems.filter((i) => i.start_time && i.id !== skipId)
    .map((i) => { const s = nightMin(i.start_time); const e = i.end_time ? nightMin(i.end_time) : null; return { s, e: e != null && e > s ? e : s + lengthFor(i.category) }; })
    .sort((a, b) => a.s - b.s);
}
// A good time for something in a column: its usual time there, moved off what's already planned.
const USUAL = {
  coffee: { morning: 10 * 60, afternoon: 15 * 60 },
  eat: { morning: 10.5 * 60, afternoon: 13 * 60, evening: 19.5 * 60 },
  drink: { afternoon: 17 * 60, evening: 21 * 60 },
  dance: { evening: 23.5 * 60 },
};
// The latest sensible start: no dinner at 23:15, no coffee at 17:30.
const LATEST = { eat: { morning: 11 * 60, afternoon: 15 * 60, evening: 22 * 60 }, coffee: { afternoon: 17 * 60 }, drink: { evening: 25 * 60 }, culture: { evening: 22 * 60 }, explore: { evening: 22 * 60 } };
export function suggestTime(dayItems, col, category, skipId) {
  const c0 = TCOLS.find((x) => x.key === col) || TCOLS[0];
  const c = { ...c0, to: Math.min(c0.to, (LATEST[category]?.[c0.key] ?? c0.to) + Math.min(lengthFor(category), 60)) };
  const len = lengthFor(category);
  const want = USUAL[category]?.[c.key] ?? (c.key === 'morning' ? 10 * 60 : c.key === 'afternoon' ? 14.5 * 60 : 19 * 60);
  const busy = spansOn(dayItems, skipId);
  const clash = (t) => busy.some((b) => t < b.e + 15 && t + len > b.s);
  const round = (m) => Math.round(m / 15) * 15;
  // From the usual time, the nearest free start inside the column, later or earlier.
  for (let step = 0; step <= 8 * 60; step += 15) {
    for (const t of [want + step, want - step]) {
      if (t >= c.from && t + Math.min(len, 60) <= c.to && !clash(round(t))) return hhmm(round(t));
    }
  }
  return null;
}

// The columns something suits: a restaurant lunch or dinner (unless it says which), a bar the
// evening, a café the morning; sights and walks anywhere (null).
export function colsFor(it) {
  const slot = slotOf(it);
  const text = `${it.title || ''} ${it.notes || ''}`.toLowerCase();
  if (it.category === 'eat') {
    if (slot === 'morning') return ['morning'];
    if (/\b(lunch|d[ée]jeuner)\b/.test(text)) return ['afternoon'];
    if (slot === 'evening') return ['evening'];
    return ['afternoon', 'evening'];
  }
  const one = { morning: 'morning', day: null, evening: 'evening', late: 'evening' }[slot];
  if (it.category === 'coffee') return ['morning', 'afternoon'];
  return one ? [one] : null;
}

// Where an idea fits: each free-enough cell from now on whose time suits it and when it's open.
// Each fit: { day, col, time, walk, near, why }; the one nearest what's either side is marked best.
export function fitsFor(idea, place, { days, items, now, spotOf }) {
  const cols = colsFor({ ...idea, category: idea.category || place?.category });
  const from = spotOf(idea);
  const out = [];
  for (const day of days) {
    if (day < now.day) continue;
    const dayItems = items.filter((i) => i.day === day && i.id !== idea.id && i.visibility !== 'busy');
    for (const c of TCOLS) {
      if (day === now.day && c.to <= now.min) continue;
      if (cols && !cols.includes(c.key)) continue;
      if (idea.category === 'eat' && dayItems.some((i) => i.category === 'eat' && colOf(i.start_time) === c.key)) continue; // a meal's already there
      if (!cols && dayItems.filter((i) => colOf(i.start_time) === c.key).length >= 2) continue;
      let time = suggestTime(dayItems, c.key, idea.category, idea.id);
      if (!time) continue;
      if (day === now.day && nightMin(time) < now.min + 30) continue;
      if (place?.hours?.periods?.length) {
        const r = openAt(place.hours, dateAt(day, nightMin(time)));
        if (r && !r.open) {
          const o = r.opens ? nightMin(r.opens) : null;
          if (o == null || o < c.from || o + 45 > c.to) continue;
          time = r.opens;
        }
      }
      // The nearest plan that day, for "6 min from Garnier".
      let near = null, walk = null;
      if (from) for (const i of dayItems) { const s = spotOf(i); const w = s ? walkMin(from, s) : null; if (w != null && (walk == null || w < walk)) { walk = w; near = i; } }
      const why = near && walk <= 40 ? `${walk} min from ${shortName(near.title)}` : `Free ${c.key === 'evening' ? 'evening' : c.key}`;
      out.push({ day, col: c.key, time, walk, near, why });
    }
  }
  const best = out.filter((f) => f.walk != null).sort((a, b) => a.walk - b.walk)[0] || out[0];
  if (best) best.best = true;
  return out;
}

// The free stretch around a column on a day: from the end of the plan before to the start of the next.
export function freeSpan(dayItems, col) {
  const c = TCOLS.find((x) => x.key === col);
  const sp = spansOn(dayItems);
  const before = sp.filter((s) => s.s < c.from).reduce((m, s) => Math.max(m, s.e), c.from);
  const after = sp.filter((s) => s.s >= c.from).reduce((m, s) => Math.min(m, s.s), c.to);
  return { from: Math.max(c.from, before), to: Math.min(c.to, after) };
}

// ── Recap ──────────────────────────────────────────────────────────────
// What a plan counts as, in the words people use.
const KINDS = [
  ['restaurant', 'restaurants'], ['bar', 'bars'], ['coffee stop', 'coffee stops'], ['club', 'clubs'], ['museum', 'museums'],
  ['sight', 'sights'], ['show', 'shows'], ['market', 'markets'], ['park', 'parks'], ['walk', 'walks'],
];
export function kindOf(i) {
  const t = `${i.title || ''} ${i.notes || ''}`.toLowerCase();
  if (i.category === 'eat') return 'restaurant';
  if (i.category === 'drink') return 'bar';
  if (i.category === 'coffee') return 'coffee stop';
  if (i.category === 'dance') return 'club';
  if (/cabaret|crazy horse|moulin rouge|\blido\b|\bshow\b|concert|th[ée][âa]tre|theatre|\bgig\b|comedy|ballet/.test(t)) return 'show';
  if (/mus[ée]e|museum|gallery|galerie|exhibition|\bexpo\b|fondation/.test(t)) return 'museum';
  if (/march[ée]|market|puces|flea/.test(t)) return 'market';
  if (/\bpark\b|\bparc\b|jardin|garden/.test(t)) return 'park';
  if (i.category === 'culture') return 'sight';
  if (i.category === 'explore') return /walk|stroll|wander|balade/.test(t) ? 'walk' : 'sight';
  return null;
}
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const an = (w) => (/^[aeiou]/.test(w) ? 'an' : 'a');

// What you did, by kind: [{ kind, word, n, names }], most first. Each place counts once.
export function tally(done) {
  const by = new Map();
  const seen = new Set();
  for (const i of done) {
    const k = kindOf(i);
    if (!k) continue;
    const id = i.place_id || plain(i.title);
    if (seen.has(id) || seen.has('n:' + plain(i.title))) continue;
    seen.add(id); seen.add('n:' + plain(i.title));
    if (!by.has(k)) by.set(k, new Map());
    if (!by.get(k).has(id)) by.get(k).set(id, i.title);
  }
  const order = KINDS.map((k) => k[0]);
  return [...by.entries()]
    .map(([kind, m]) => ({ kind, n: m.size, word: m.size === 1 ? kind : KINDS.find((k) => k[0] === kind)[1], names: [...m.values()] }))
    .sort((a, b) => b.n - a.n || order.indexOf(a.kind) - order.indexOf(b.kind));
}
// "Three restaurants, two bars, a museum and a show."
export function tallySentence(rows) {
  const parts = rows.map((r) => (r.n === 1 ? `${an(r.word)} ${r.word}` : `${NUM[r.n] || r.n} ${r.word}`));
  if (!parts.length) return '';
  const s = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
  return s[0].toUpperCase() + s.slice(1) + '.';
}

// Paris arrondissements as people know them.
const PARIS = { '1er': 'Louvre', '2e': 'Sentier', '3e': 'Marais', '4e': 'Marais', '5e': 'Latin Quarter', '6e': 'Saint-Germain', '7e': '7th', '8e': 'Champs-Élysées', '9e': 'Opéra and Pigalle', '10e': 'Canal Saint-Martin', '11e': 'Oberkampf', '12e': 'Bastille', '13e': '13th', '14e': 'Montparnasse', '15e': '15th', '16e': '16th', '17e': 'Batignolles', '18e': 'Montmartre', '19e': 'Belleville', '20e': 'Belleville' };
// "Mostly the Marais and Belleville." from where the places were.
export function whereLine(done, city = '') {
  const count = new Map();
  for (const i of done) {
    const a = areaOf(i.address, city);
    if (!a) continue;
    const name = PARIS[a] && /paris/i.test(city || i.address || '') ? PARIS[a] : a;
    count.set(name, (count.get(name) || 0) + 1);
  }
  const top = [...count.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
  const the = (n) => (/^(Marais|Latin Quarter|Louvre|Sentier|\d+th)$/.test(n) ? 'the ' + n : n);
  if (!top.length) return null;
  return `Mostly ${top.map(the).join(' and ')}.`;
}
