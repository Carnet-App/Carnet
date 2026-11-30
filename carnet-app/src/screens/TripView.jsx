// Plan › Trip: the whole trip as a grid, days down the side and parts of the day across.
// Grid (names you can read) or Glance (a dot per plan, the day you tap written out below).
// Ideas that aren't on a day sit in a tray: pick one and the slots where it fits light up.
// An empty slot opens suggestions for it. Once the trip's over, the recap.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Sheet } from '../ui';
import { upsert, uid, remove } from '../lib/store';
import { cat, dayLabel, hm, tripNow, walkMin } from '../lib/util';
import { closedDays, priceSigns, openAt } from '../lib/facts';
import { planSpot } from '../lib/near';
import { bestHop, ensureHop, useTravelVersion, linesText, atOf, hasTransit } from '../lib/travel';
import { needsApproval, propose, announce } from '../lib/proposals';
import { kindForDay, kindWords, fetchNearby, fresh, catOf } from '../lib/nearby';
import { TCOLS, colsFor, colOf, nightMin, shortName, warning, dupes, dupeLine, fitsFor, freeSpan, suggestTime, dateAt, hhmm } from '../lib/tripGrid';
import { ItemSheet } from './DayView';
import { PlacePhoto } from './Places';
const Recap = lazy(() => import('./Recap'));

const PAPER = 'var(--card)';
const AMBER = '#8A5A14';
const GREEN = '#2F7A55';
const RED = '#9A3B1E';

// Save a plan: straight on, or as a suggestion for the trip's admins.
export function saveItem(t, before, after) {
  if (needsApproval(t, before, after)) { propose(t, !after ? 'remove' : before ? 'change' : 'add', before, after); return 'sent'; }
  if (after) upsert('items', after); else remove('items', before.id);
  announce(t, before, after);
  return 'done';
}

const OK_KEY = 'carnet.dupes.ok';
const okDupes = () => { try { return new Set(JSON.parse(localStorage.getItem(OK_KEY) || '[]')); } catch { return new Set(); } };
const GLANCE_KEY = 'carnet.trip.glance';

const Dot = ({ c, size = 7, style }) => <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: cat(c).color, flex: 'none', ...style }} />;
const hint = (min, dayItems) => { const k = kindForDay(min, dayItems); return k ? kindWords(k, min).replace(/^For (a |an )?/, '').replace(/^Somewhere to /, '').toLowerCase() + '?' : null; };

export function PlanTrip({ t, me, days, onDay, onEdit }) {
  useTravelVersion();
  const now = tripNow();
  const last = days[days.length - 1];
  const over = now.day > last;
  const [glance, setGlanceS] = useState(() => { try { return localStorage.getItem(GLANCE_KEY) === '1'; } catch { return false; } });
  const setGlance = (v) => { setGlanceS(v); try { localStorage.setItem(GLANCE_KEY, v ? '1' : '0'); } catch {} };
  const [open, setOpen] = useState(null); // a plan's sheet
  const [placing, setPlacing] = useState(null); // an idea being put on a day
  const [picked, setPicked] = useState(null); // a slot picked for it
  const [fill, setFill] = useState(null); // { day, col } an empty slot's suggestions
  const [review, setReview] = useState(false); // duplicates
  const [recap, setRecap] = useState(false);
  const [ok, setOk] = useState(okDupes);
  const [sel, setSel] = useState(() => (days.includes(now.day) ? now.day : days.find((d) => d >= now.day) || days[0]));

  const items = t.items;
  const spotOf = (i) => planSpot(i, t.places);
  const placeOf = (i) => (i?.place_id ? t.places.find((p) => p.id === i.place_id) : null);
  const ideas = items.filter((i) => !i.day);
  const dup = dupes(items, ok);
  const dupIds = new Set(dup.flatMap((g) => g.items.map((i) => i.id)));

  // Each cell's plans, in time order.
  const cells = useMemo(() => {
    const m = new Map();
    for (const d of days) for (const c of TCOLS) m.set(d + '|' + c.key, []);
    for (const i of items) { if (!i.day || !i.start_time) continue; const k = i.day + '|' + colOf(i.start_time); if (m.has(k)) m.get(k).push(i); }
    for (const v of m.values()) v.sort((a, b) => nightMin(a.start_time) - nightMin(b.start_time));
    return m;
  }, [t.items, days.join()]);

  // Ask for transport times between back-to-back plans that are a long walk apart (days to come).
  useEffect(() => {
    if (!hasTransit(t.trip.city)) return;
    for (const d of days) {
      if (d < now.day) continue;
      const list = items.filter((i) => i.day === d && i.start_time).sort((a, b) => nightMin(a.start_time) - nightMin(b.start_time));
      for (let k = 1; k < list.length; k++) { const a = spotOf(list[k - 1]), b = spotOf(list[k]); if (a && b && walkMin(a, b) >= 16) ensureHop(a, b, { at: atOf(d, list[k].start_time), arrive: true }); }
    }
  }, [t.items]);
  const hopLine = (a, b, day) => {
    const x = spotOf(a), y = spotOf(b);
    if (!x || !y) return null;
    const h = bestHop(x, y, atOf(day, b.start_time));
    if (!h || h.minutes < 15) return null;
    return h.mode === 'transit' ? `${linesText(h.lines).split(' + ')[0]} ${h.minutes} min` : `Walk ${h.minutes} min`;
  };

  const fits = useMemo(() => {
    if (!placing) return new Map();
    const f = fitsFor(placing, placeOf(placing), { days, items: t.items, now, spotOf });
    return new Map(f.map((x) => [x.day + '|' + x.col, x]));
  }, [placing?.id, t.items]);

  const startPlacing = (i) => { setPicked(null); setPlacing(placing?.id === i.id ? null : i); };
  const put = (f) => {
    const before = placing;
    const after = { ...before, day: f.day, start_time: f.time, end_time: null, status: before.status === 'idea' ? 'planned' : before.status };
    saveItem(t, before, after);
    setPlacing(null); setPicked(null);
  };

  const shownDays = placing ? days.filter((d) => d >= now.day) : days;
  const dim = (d) => !over && !placing && d < now.day;
  const recapReady = over || (now.day === last && now.min >= 18 * 60);

  return (
    <div className="col" style={{ gap: 10 }}>
      {recapReady && !placing && (
        <button onClick={() => setRecap(true)} style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--ink)', color: '#F3EEE6', border: 0, borderRadius: 16, padding: '14px 16px', textAlign: 'left', cursor: 'pointer' }}>
          <span className="grow"><span className="k" style={{ color: '#CFB98F' }}>{over ? 'Trip done' : 'Last night'}</span><span style={{ display: 'block', font: '400 22px/1.15 var(--serif)', marginTop: 2 }}>Your {t.trip.city || t.trip.name}</span></span>
          <span style={{ font: '600 13px var(--sans)', color: '#E9E2D6' }}>See it ›</span>
        </button>
      )}

      {placing && <PlacingBar idea={placing} place={placeOf(placing)} n={fits.size} onCancel={() => { setPlacing(null); setPicked(null); }} />}

      {!placing && dup.length > 0 && (
        <div className="row" style={{ gap: 10, background: PAPER, border: '1px solid var(--line)', borderRadius: 12, padding: '8px 10px' }}>
          <span style={{ font: '700 11px var(--sans)', background: AMBER, color: '#fff', borderRadius: 5, padding: '3px 5px' }}>2×</span>
          <span className="grow" style={{ font: '500 12.5px/1.35 var(--sans)' }}>{dup.slice(0, 2).map(dupeLine).join(' ')}</span>
          <button className="btn sm" onClick={() => setReview(true)}>Review</button>
        </div>
      )}

      {!placing && (
        <div className="between">
          <span className="s" style={{ fontSize: 12 }}>{dayLabel(days[0], { day: 'numeric', month: 'short' })}–{dayLabel(last, { day: 'numeric', month: 'short' })} · {days.length} days</span>
          <div role="group" aria-label="Trip layout" style={{ display: 'flex', background: 'var(--soft)', borderRadius: 10, padding: 2, gap: 2 }}>
            {[[false, 'Grid'], [true, 'Glance']].map(([v, l]) => (
              <button key={l} aria-pressed={glance === v} onClick={() => setGlance(v)} style={{ height: 30, border: 0, borderRadius: 8, padding: '0 10px', font: '600 12px var(--sans)', cursor: 'pointer', color: glance === v ? 'var(--ink)' : '#4F473E', background: glance === v ? PAPER : 'transparent', boxShadow: glance === v ? '0 1px 2px rgba(30,26,22,.15)' : 'none', transition: 'background .2s' }}>{l}</button>
            ))}
          </div>
        </div>
      )}

      {glance && !placing ? (
        <Glance t={t} days={days} now={now} over={over} cells={cells} sel={sel} setSel={setSel} onDay={onDay} onOpen={setOpen} onFill={setFill} placeOf={placeOf} hopLine={hopLine} dupIds={dupIds} />
      ) : (
        <div className="col" style={{ gap: 5 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '40px repeat(3, minmax(0, 1fr))', gap: 4 }}>
            <span />{TCOLS.map((c) => <span key={c.key} className="k mute" style={{ fontSize: 9.5 }}>{c.label}</span>)}
          </div>
          {shownDays.map((d) => {
            const today = d === now.day && !over;
            const dayItems = items.filter((i) => i.day === d);
            return (
              <div key={d} data-flip={'trip-' + d} style={{ position: 'relative', display: 'grid', gridTemplateColumns: '40px repeat(3, minmax(0, 1fr))', gap: 4, opacity: dim(d) ? 0.5 : 1, ...(today ? { background: PAPER, borderRadius: 12, padding: 5, margin: '0 -5px', outline: '1.5px solid var(--ink)' } : {}) }}>
                <button onClick={() => onDay(d)} aria-label={`Open ${dayLabel(d, { weekday: 'long', day: 'numeric' })}`} style={{ background: 'none', border: 0, padding: '4px 0 0', textAlign: 'left', cursor: 'pointer', font: '500 11px/1.2 var(--sans)', color: 'var(--mute)' }}>
                  {today ? 'Today' : dayLabel(d, { weekday: 'short' })}<b style={{ display: 'block', font: '700 18px var(--sans)', color: 'var(--ink)' }}>{dayLabel(d, { day: 'numeric' })}</b>
                </button>
                {TCOLS.map((c) => {
                  const list = cells.get(d + '|' + c.key) || [];
                  const passed = d < now.day || (d === now.day && c.to <= now.min);
                  const f = fits.get(d + '|' + c.key);
                  const nowLine = today && now.min >= c.from && now.min < c.to;
                  if (placing) {
                    const isPicked = picked && picked.day === d && picked.col === c.key;
                    return (
                      <button key={c.key} disabled={!f} onClick={() => setPicked(f)} aria-label={f ? `${dayLabel(d, { weekday: 'long' })} ${c.label}: ${f.why}` : undefined}
                        style={{ border: 0, textAlign: 'left', cursor: f ? 'pointer' : 'default', borderRadius: 9, padding: 4, minHeight: 58, display: 'flex', flexDirection: 'column', gap: 3, transition: 'background .2s, opacity .2s',
                          opacity: f ? 1 : 0.38, background: f ? (f.best || isPicked ? GREEN : '#E2F0E8') : 'var(--soft)', outline: f ? `2px solid ${isPicked ? 'var(--ink)' : GREEN}` : 0, outlineOffset: -2 }}>
                        {f && <span style={{ font: '700 10.5px/1.25 var(--sans)', color: f.best || isPicked ? '#fff' : '#1F5A3D', padding: '2px 3px' }}>{f.why}</span>}
                        {list.map((i) => <Chip key={i.id} i={i} />)}
                      </button>
                    );
                  }
                  if (!list.length) {
                    const h = !passed && !over ? hint(c.at, dayItems) : null;
                    return passed || over
                      ? <span key={c.key} style={{ position: 'relative', minHeight: 58, borderRadius: 9, background: 'var(--soft)', opacity: 0.6 }}>{nowLine && <NowLine c={c} now={now} />}</span>
                      : <button key={c.key} onClick={() => setFill({ day: d, col: c.key })} aria-label={`${dayLabel(d, { weekday: 'long' })} ${c.label}: free. Suggestions`} style={{ position: 'relative', minHeight: 58, borderRadius: 9, border: '1.5px dashed #D9C39A', background: 'transparent', color: AMBER, font: '600 11px/1.2 var(--sans)', cursor: 'pointer', padding: 3 }}>{h || '+'}{nowLine && <NowLine c={c} now={now} />}</button>;
                  }
                  return (
                    <div key={c.key} style={{ position: 'relative', borderRadius: 9, padding: 4, minHeight: 58, background: today ? cat(list[0].category).bg : '#EDE8DF', display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {list.map((i, k) => [
                        k > 0 && d >= now.day && (() => { const h = hopLine(list[k - 1], i, d); return h ? <span key={i.id + 'h'} style={{ font: '600 9.5px/1 var(--sans)', color: '#2F5E8C', padding: '1px 4px' }}>{h}</span> : null; })(),
                        <Chip key={i.id} i={i} warn={d >= now.day || over ? warning(i, placeOf(i)) : null} dup={dupIds.has(i.id)} onClick={() => setOpen(i)} />,
                      ])}
                      {nowLine && <NowLine c={c} now={now} />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {!glance && !placing && (
        <div className="row s" style={{ gap: 12, flexWrap: 'wrap', fontSize: 11.5 }}>
          {['eat', 'drink', 'culture', 'coffee', 'explore'].map((c) => <span key={c} className="row" style={{ gap: 5 }}><Dot c={c} />{cat(c).label}</span>)}
        </div>
      )}

      {picked && placing && (
        <div className="col" style={{ position: 'sticky', bottom: 'calc(90px + var(--safe-b))', zIndex: 5, gap: 6, background: PAPER, border: '1px solid var(--line)', borderRadius: 16, padding: '12px 14px', boxShadow: '0 10px 24px -14px rgba(30,26,22,.45)' }}>
          <div style={{ font: '400 14px/1.4 var(--sans)' }}>{placing.title} · <b>{dayLabel(picked.day, { weekday: 'short' })} {picked.time}</b>{picked.near && picked.walk <= 40 ? `, ${nightMin(picked.near.start_time) > nightMin(picked.time) ? 'before' : 'after'} ${shortName(picked.near.title)}` : ''}.</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" onClick={() => put(picked)}>Add at {picked.time}</button>
            <button className="btn sm ghost" onClick={() => { const i = placing; setPlacing(null); setPicked(null); onEdit(i, { day: picked.day, start_time: picked.time, status: i.status === 'idea' ? 'planned' : i.status }); }}>Change time</button>
          </div>
        </div>
      )}

      {!over && ideas.length > 0 && (
        <div className="col" style={{ gap: 9, background: PAPER, border: '1px solid var(--line)', borderRadius: 16, padding: '12px 0 12px 14px' }}>
          <div className="k" style={{ color: 'var(--ink)', paddingRight: 14 }}>{ideas.length} idea{ideas.length === 1 ? '' : 's'}, not on a day</div>
          <div className="row" style={{ gap: 7, overflowX: 'auto', paddingRight: 14, scrollbarWidth: 'none' }}>
            {ideas.map((i) => {
              const on = placing?.id === i.id;
              return (
                <button key={i.id} aria-pressed={on} onClick={() => startPlacing(i)} className="row" style={{ flex: 'none', gap: 6, height: 36, padding: '0 12px', borderRadius: 18, cursor: 'pointer', font: '600 12.5px var(--sans)', whiteSpace: 'nowrap', border: '1px solid ' + (on ? 'var(--ink)' : '#E2DACC'), background: on ? 'var(--ink)' : 'var(--bg)', color: on ? '#F3EEE6' : 'var(--ink)', transition: 'background .2s, color .2s' }}>
                  <Dot c={i.category} />{i.title}
                </button>
              );
            })}
          </div>
          <div className="s" style={{ paddingRight: 14 }}>{placing ? (fits.size ? 'Tap a green slot.' : 'Nothing free suits it on the days left. Try Change time from its sheet.') : 'Tap an idea, then a slot, to put it on a day.'}</div>
        </div>
      )}

      {open && <ItemSheet t={t} me={me} item={open} onClose={() => setOpen(null)} />}
      {fill && <FillSheet t={t} me={me} {...fill} onClose={() => setFill(null)} spotOf={spotOf} />}
      {review && <DupesSheet t={t} groups={dup} onClose={() => setReview(false)} onOk={(k) => { const s = new Set(ok); s.add(k); setOk(s); try { localStorage.setItem(OK_KEY, JSON.stringify([...s])); } catch {} }} />}
      {recap && <Suspense fallback={null}><Recap t={t} me={me} days={days} onClose={() => setRecap(false)} /></Suspense>}
    </div>
  );
}

function NowLine({ c, now }) {
  const left = `${Math.min(96, Math.max(2, ((now.min - c.from) / (c.to - c.from)) * 100))}%`;
  return (
    <>
      <span aria-hidden="true" style={{ position: 'absolute', left, top: 2, bottom: 2, width: 2, background: '#B5543A', borderRadius: 2, pointerEvents: 'none', zIndex: 0 }} />
      <span style={{ position: 'absolute', left, top: -10, transform: 'translateX(-50%)', font: '700 9px var(--sans)', background: '#B5543A', color: '#fff', borderRadius: 4, padding: '2px 4px', pointerEvents: 'none', zIndex: 2 }}>{hhmm(now.min)}</span>
    </>
  );
}

// One plan in a cell: its dot, a short name (two lines at most), and the time or a warning.
function Chip({ i, warn, dup, onClick }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag onClick={onClick} style={{ position: 'relative', zIndex: 1, display: 'block', border: 0, textAlign: 'left', background: 'rgba(250,248,243,.92)', borderRadius: 6, padding: `4px ${dup ? 22 : 5}px 4px 15px`, cursor: onClick ? 'pointer' : 'inherit', color: 'var(--ink)', width: '100%', boxSizing: 'border-box' }}>
      <Dot c={i.category} size={6} style={{ position: 'absolute', left: 5, top: 8 }} />
      <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', font: '600 11.5px/1.2 var(--sans)', overflowWrap: 'anywhere' }}>{shortName(i.title)}</span>
      <span style={{ display: 'block', font: `${warn ? 600 : 500} 10px/1.2 var(--sans)`, color: warn ? RED : 'var(--mute)', marginTop: 1 }}>{warn || hm(i.start_time)}</span>
      {dup && <span style={{ position: 'absolute', right: 3, top: 3, background: AMBER, color: '#fff', borderRadius: 4, font: '700 9px/1 var(--sans)', padding: '2px 3px' }}>2×</span>}
    </Tag>
  );
}

// Glance: a dot per plan, dashed where it's free. The day you tap, written out below.
function Glance({ t, days, now, over, cells, sel, setSel, onDay, onOpen, onFill, placeOf, hopLine, dupIds }) {
  const selItems = TCOLS.flatMap((c) => cells.get(sel + '|' + c.key) || []);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '62px repeat(3, minmax(0, 1fr))', gap: 5, padding: '0 3px' }}>
        <span />{TCOLS.map((c) => <span key={c.key} className="k mute" style={{ fontSize: 9.5, textAlign: 'center' }}>{c.label.split(' ·')[0]}</span>)}
      </div>
      <div className="col" style={{ gap: 2 }}>
        {days.map((d) => {
          const on = d === sel;
          return (
            <button key={d} aria-pressed={on} onClick={() => setSel(d)} style={{ display: 'grid', gridTemplateColumns: '62px repeat(3, minmax(0, 1fr))', gap: 5, alignItems: 'center', border: 0, padding: 3, borderRadius: 11, cursor: 'pointer', textAlign: 'left', background: on ? PAPER : 'transparent', outline: on ? '1.5px solid var(--ink)' : 0, opacity: !over && d < now.day && !on ? 0.5 : 1, color: 'inherit', transition: 'background .2s' }}>
              <span style={{ font: '500 12px var(--sans)', color: 'var(--mute)' }}>{d === now.day && !over ? 'Today' : dayLabel(d, { weekday: 'short' })}<b style={{ font: '700 15px var(--sans)', color: 'var(--ink)', marginLeft: 3 }}>{dayLabel(d, { day: 'numeric' })}</b></span>
              {TCOLS.map((c) => {
                const list = cells.get(d + '|' + c.key) || [];
                return <span key={c.key} style={{ height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, background: list.length ? '#EDE8DF' : 'transparent', border: list.length ? 0 : '1.5px dashed #D9C39A', boxSizing: 'border-box' }}>{list.slice(0, 5).map((i) => <Dot key={i.id} c={i.category} size={9} />)}</span>;
              })}
            </button>
          );
        })}
      </div>
      <div className="s" style={{ fontSize: 11.5 }}>One dot per plan. Dashed means free. Tap a day to read it below.</div>

      <div className="col" style={{ background: PAPER, border: '1px solid var(--line)', borderRadius: 18, padding: '14px 16px 6px' }}>
        <div className="between" style={{ alignItems: 'baseline', paddingBottom: 8 }}>
          <span style={{ font: '400 26px/1.1 var(--serif)' }}>{dayLabel(sel, { weekday: 'long', day: 'numeric' })}</span>
          <button className="link" style={{ color: AMBER }} onClick={() => onDay(sel)}>Open day ›</button>
        </div>
        {TCOLS.map((c) => {
          const list = cells.get(sel + '|' + c.key) || [];
          const free = !over && (sel > now.day || (sel === now.day && c.to > now.min));
          if (!list.length && !free) return null;
          return (
            <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '76px 1fr', gap: 10, padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
              <span className="k mute" style={{ paddingTop: 5 }}>{c.label.split(' ·')[0]}</span>
              <div className="col" style={{ gap: 0 }}>
                {list.map((i) => {
                  const k = selItems.indexOf(i);
                  const h = k > 0 && sel >= now.day ? hopLine(selItems[k - 1], i, sel) : null;
                  const warn = warning(i, placeOf(i));
                  return [
                    h && <div key={i.id + 'h'} style={{ font: '600 11px var(--sans)', color: '#2F5E8C', padding: '4px 0 4px 17px' }}>{h}</div>,
                    <button key={i.id} onClick={() => onOpen(i)} className="row" style={{ alignItems: 'flex-start', gap: 9, border: 0, background: 'none', padding: '2px 0', textAlign: 'left', cursor: 'pointer', color: 'var(--ink)' }}>
                      <Dot c={i.category} size={8} style={{ marginTop: 7 }} />
                      <span style={{ font: '400 18px/1.2 var(--serif)' }}>{i.title}{dupIds.has(i.id) && <span style={{ font: '700 9px/1 var(--sans)', background: AMBER, color: '#fff', borderRadius: 4, padding: '2px 3px', marginLeft: 6, verticalAlign: 3 }}>2×</span>}
                        <span style={{ display: 'block', font: `${warn ? 600 : 500} 11.5px/1.3 var(--sans)`, color: warn ? RED : 'var(--mute)', marginTop: 2 }}>{hm(i.start_time)} · {warn || cat(i.category).label.toLowerCase()}</span>
                      </span>
                    </button>,
                  ];
                })}
                {free && (!list.length || c.key === 'evening') && (() => {
                  const dayItems = t.items.filter((i) => i.day === sel);
                  const h = hint(c.at, dayItems);
                  if (list.length && !h) return null;
                  return <button onClick={() => onFill({ day: sel, col: c.key })} style={{ alignSelf: 'flex-start', margin: list.length ? '8px 0 2px 17px' : '0', height: 34, borderRadius: 10, border: '1.5px dashed #D9C39A', background: 'transparent', color: AMBER, font: '600 12px var(--sans)', padding: '0 11px', cursor: 'pointer' }}>+ {h ? h[0].toUpperCase() + h.slice(1) : 'Ideas for this'}</button>;
                })()}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlacingBar({ idea, place, n, onCancel }) {
  const shut = closedDays(place?.hours);
  return (
    <div className="row" style={{ gap: 10, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 16, padding: '12px 12px 12px 14px' }}>
      <Dot c={idea.category} size={9} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div style={{ font: '600 14px var(--sans)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Placing {idea.title}</div>
        <div style={{ font: '400 12px/1.35 var(--sans)', color: '#CFC6B8' }}>{[cat(idea.category).label, shut && `shut ${shut}`, `${n} slot${n === 1 ? '' : 's'} fit`].filter(Boolean).join(' · ')}</div>
      </div>
      <button onClick={onCancel} style={{ height: 36, borderRadius: 10, border: '1px solid #5A5148', background: 'transparent', color: '#F3EEE6', font: '600 12.5px var(--sans)', padding: '0 11px', cursor: 'pointer' }}>Cancel</button>
    </div>
  );
}

// Duplicates: keep one, or say they're meant to be.
function DupesSheet({ t, groups, onClose, onOk }) {
  const [sure, setSure] = useState(null);
  return (
    <Sheet title="On the plan twice" onClose={onClose}>
      {!groups.length && <div className="s">All sorted.</div>}
      {groups.map((g) => (
        <div key={g.key} className="col" style={{ gap: 6, paddingTop: 12, borderTop: '1px solid var(--soft)' }}>
          <div style={{ font: '400 20px/1.15 var(--serif)' }}>{g.title}</div>
          {g.items.map((i) => (
            <div key={i.id} className="row" style={{ gap: 10, minHeight: 44 }}>
              <span className="grow" style={{ font: '500 14px var(--sans)' }}>{dayLabel(i.day, { weekday: 'long', day: 'numeric' })}{i.start_time ? ' · ' + hm(i.start_time) : ''}{i.status === 'booked' ? ' · booked' : ''}</span>
              {sure === i.id
                ? <button className="btn sm" style={{ background: RED }} onClick={() => { saveItem(t, i, null); setSure(null); }}>Yes, remove</button>
                : <button className="btn sm ghost" onClick={() => setSure(i.id)}>Remove</button>}
            </div>
          ))}
          <button className="link" style={{ alignSelf: 'flex-start', color: AMBER }} onClick={() => onOk(g.key)}>Both are meant to be there</button>
        </div>
      ))}
    </Sheet>
  );
}

// An empty slot: what could go there. From your list first (open then, near what's either side),
// then a few from the map that aren't on your list.
const TABS = [['all', 'Anything'], ['eat', 'Eat'], ['drink', 'Drink'], ['coffee', 'Coffee'], ['culture', 'Culture'], ['explore', 'Explore']];
function FillSheet({ t, me, day, col, onClose, spotOf }) {
  const c = TCOLS.find((x) => x.key === col);
  const dayItems = t.items.filter((i) => i.day === day);
  const span = freeSpan(dayItems, col);
  const timed = dayItems.filter((i) => i.start_time).sort((a, b) => nightMin(a.start_time) - nightMin(b.start_time));
  const prev = [...timed].reverse().find((i) => nightMin(i.start_time) < c.from);
  const next = timed.find((i) => nightMin(i.start_time) >= c.from);
  const anchorItem = prev && spotOf(prev) ? prev : next && spotOf(next) ? next : null;
  const anchor = anchorItem ? spotOf(anchorItem) : null;
  const [tab, setTab] = useState('all');
  const [more, setMore] = useState(false);
  const [done, setDone] = useState(null);
  const [osm, setOsm] = useState([]);
  const kind = ['eat', 'drink', 'coffee'].includes(tab) ? tab : col === 'morning' ? 'coffee' : col === 'afternoon' ? 'eat' : 'eat';
  useEffect(() => {
    if (!anchor || !['all', 'eat', 'drink', 'coffee'].includes(tab)) { setOsm([]); return; }
    let alive = true;
    fetchNearby(anchor, kind).then((r) => alive && setOsm(fresh(r, t.places).slice(0, 3)));
    return () => { alive = false; };
  }, [tab, anchor?.lat]);

  const onADay = new Set(t.items.filter((i) => i.day).map((i) => i.place_id).filter(Boolean));
  const ideaPlaceIds = new Set();
  const cands = [];
  for (const i of t.items.filter((x) => !x.day && x.visibility !== 'busy')) { if (i.place_id) ideaPlaceIds.add(i.place_id); cands.push({ idea: i, place: i.place_id ? t.places.find((p) => p.id === i.place_id) : null, name: i.title, category: i.category }); }
  for (const p of t.places) if (!onADay.has(p.id) && !ideaPlaceIds.has(p.id) && !p.visited) cands.push({ place: p, name: p.name, category: p.category });
  const rows = cands
    .filter((x) => tab === 'all' || x.category === tab)
    .map((x) => {
      let time = suggestTime(dayItems, col, x.category);
      if (!time) return null;
      const o = x.place?.hours?.periods?.length ? openAt(x.place.hours, dateAt(day, nightMin(time))) : null;
      if (o && !o.open) { if (!o.opens || nightMin(o.opens) >= span.to - 30 || nightMin(o.opens) < c.from) return null; time = o.opens; }
      const spot = x.place?.lat != null ? x.place : x.idea ? spotOf(x.idea) : null;
      const walk = anchor && spot ? walkMin(anchor, spot) : null;
      const cs = colsFor({ title: x.name, category: x.category });
      const suits = !!cs && cs.includes(col);
      return { ...x, time, walk, suits, open: o, score: (suits ? 40 : 0) + (x.idea ? 8 : 0) - (walk ?? 30) };
    })
    .filter(Boolean)
    .filter((x) => x.walk == null || x.walk <= 45)
    .sort((a, b) => b.score - a.score);
  const shown = more ? rows.slice(0, 15) : rows.slice(0, 5);

  const add = (x) => {
    if (x.idea) saveItem(t, x.idea, { ...x.idea, day, start_time: x.time, end_time: null, status: x.idea.status === 'idea' ? 'planned' : x.idea.status });
    else {
      const p = x.place || {};
      saveItem(t, null, { id: uid(), trip_id: t.trip.id, place_id: x.place?.id || null, title: x.name, category: x.category, lat: p.lat ?? x.lat ?? null, lng: p.lng ?? x.lng ?? null, address: p.address || null, day, start_time: x.time, visibility: 'shared', status: 'planned' });
    }
    setDone(`${x.name} · ${dayLabel(day, { weekday: 'short' })} ${x.time}`);
    setTimeout(onClose, 900);
  };
  const line = (x) => [cat(x.category).label, priceSigns(x.place), x.open?.opens && x.time === x.open.opens ? `opens ${x.open.opens}` : `at ${x.time}`, x.walk != null && `${x.walk} min from ${shortName(anchorItem.title)}`].filter(Boolean).join(' · ');

  return (
    <Sheet onClose={onClose}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div><div className="k amber">Free · {hhmm(span.from)} to {hhmm(span.to)}</div><div style={{ font: '400 28px/1.1 var(--serif)', marginTop: 4 }}>{dayLabel(day, { weekday: 'long' })} {c.label.split(' ·')[0].toLowerCase()}</div></div>
        <button className="icon" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      {anchorItem && <div className="s">Near {anchorItem.title}{prev === anchorItem ? ', which comes before' : ', which comes after'}. Open then, from your list first.</div>}
      <div className="row" style={{ gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {TABS.map(([k, l]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)} style={{ flex: 'none', height: 34, borderRadius: 17, padding: '0 12px', font: '600 12.5px var(--sans)', cursor: 'pointer', border: '1px solid ' + (tab === k ? 'var(--ink)' : '#E2DACC'), background: tab === k ? 'var(--ink)' : 'transparent', color: tab === k ? '#F3EEE6' : '#4F473E' }}>{l}</button>)}
      </div>
      {done && <div className="row" style={{ background: '#E1F0E8', color: '#24563F', borderRadius: 12, padding: '10px 12px', font: '500 14px var(--sans)' }}>On the plan · {done}</div>}
      <div className="k" style={{ marginTop: 4 }}>From your list</div>
      {!shown.length && <div className="s">Nothing on your list fits this one. {osm.length ? 'A few nearby below.' : ''}</div>}
      <div className="col" style={{ gap: 0 }}>
        {shown.map((x) => (
          <div key={(x.idea?.id || x.place?.id)} className="row" style={{ gap: 12, padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
            {x.place ? <PlacePhoto p={x.place} size={56} style={{ borderRadius: 12 }} /> : <span style={{ width: 56, height: 56, borderRadius: 12, background: cat(x.category).bg, flex: 'none' }} />}
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ font: '400 19px/1.15 var(--serif)' }}>{x.name}</div>
              <div className="s" style={{ fontSize: 12 }}>{line(x)}{x.idea ? ' · on the plan as an idea' : ''}</div>
            </div>
            <button aria-label={`Add ${x.name} at ${x.time}`} onClick={() => add(x)} style={{ width: 44, height: 44, borderRadius: 12, border: 0, background: 'var(--ink)', color: '#F3EEE6', font: '500 22px/1 var(--sans)', cursor: 'pointer', flex: 'none' }}>+</button>
          </div>
        ))}
      </div>
      {rows.length > shown.length && <button className="link" style={{ alignSelf: 'flex-start', color: AMBER }} onClick={() => setMore(true)}>{rows.length - shown.length} more</button>}
      {osm.length > 0 && (
        <>
          <div className="k" style={{ marginTop: 6 }}>Also near, not on your list</div>
          <div className="col" style={{ gap: 0 }}>
            {osm.map((s) => {
              const category = catOf(s);
              const time = suggestTime(dayItems, col, category) || hhmm(c.at);
              const walk = walkMin(anchor, s);
              return (
                <div key={s.osm || s.name} className="row" style={{ gap: 12, padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
                  <span style={{ width: 56, height: 56, borderRadius: 12, background: cat(category).bg, flex: 'none' }} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ font: '400 19px/1.15 var(--serif)' }}>{s.name}</div>
                    <div className="s" style={{ fontSize: 12 }}>{[cat(category).label, walk != null && `${walk} min walk`].filter(Boolean).join(' · ')}</div>
                  </div>
                  <button aria-label={`Add ${s.name} at ${time}`} onClick={() => add({ name: s.name, category, lat: s.lat, lng: s.lng, time })} style={{ width: 44, height: 44, borderRadius: 12, border: '1px solid var(--line)', background: 'var(--soft)', color: 'var(--ink)', font: '500 22px/1 var(--sans)', cursor: 'pointer', flex: 'none' }}>+</button>
                </div>
              );
            })}
          </div>
        </>
      )}
      <button className="btn ghost" style={{ marginTop: 8 }} onClick={onClose}>Keep it free</button>
    </Sheet>
  );
}
