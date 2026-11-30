import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui';
import { cat, dayLabel, hm, fromMin, dur, tripNow, stayFor, areaOf, ticketsOf } from '../lib/util';
import { buildDay } from '../lib/schedule';
import { kindForDay, kindWords, mealsOn } from '../lib/nearby';
import { ItemSheet } from './DayView';

// Free time as a few words: "late lunch?", "dinner?", "drinks?".
const hint = (min, dayItems, prev) => {
  const k = kindForDay(min, dayItems, prev);
  return k ? kindWords(k, min).replace(/^For (a |an )?/, '').toLowerCase() + '?' : null;
};
// What's still open on a day: "dinner open", "lunch & dinner open".
function openMeals(dayItems, isPast) {
  if (isPast) return null;
  const m = mealsOn(dayItems);
  const left = [!m.lunch && 'lunch', !m.dinner && 'dinner'].filter(Boolean);
  return left.length ? `${left.join(' & ')} open` : null;
}

// The whole trip, one line per plan: what's next, at a glance. Days that are done fold away.
export function PlanCompact({ t, me, days, onDay, jump, onSee }) {
  const now = tripNow();
  const [showPast, setShowPast] = useState(false);
  // Which day is at the top of the screen (just under the pinned days), as you scroll.
  const jumping = useRef(0);
  useEffect(() => {
    if (!onSee) return;
    let seen = null;
    const look = () => {
      if (Date.now() - jumping.current < 700) return; // a tap is scrolling us there; let it land
      const line = 150;
      let cur = null;
      for (const el of document.querySelectorAll('[data-compact-day]')) { if (el.getBoundingClientRect().top <= line) cur = el.dataset.compactDay; }
      cur = cur || document.querySelector('[data-compact-day]')?.dataset.compactDay;
      if (cur && cur !== seen) { seen = cur; onSee(cur); }
    };
    // The app scrolls an inner panel, not the window: hear scrolling anywhere on the page.
    document.addEventListener('scroll', look, { passive: true, capture: true });
    return () => document.removeEventListener('scroll', look, { capture: true });
  }, [onSee]);
  // A day picked above: open the past days if it's one of them, and scroll to it.
  useEffect(() => {
    if (!jump) return;
    if (jump.d < now.day) setShowPast(true);
    jumping.current = Date.now();
    requestAnimationFrame(() => document.getElementById('compact-' + jump.d)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [jump?.n]);
  const [open, setOpen] = useState(null);
  // Days done fold away while the trip is on; once it's over, every day shows.
  const over = !days.some((d) => d >= now.day);
  const past = over ? [] : days.filter((d) => d < now.day);
  const pastCount = t.items.filter((i) => past.includes(i.day)).length;
  const shown = showPast || over ? days : days.filter((d) => d >= now.day);
  return (
    <div className="col" style={{ gap: 14 }}>
      {past.length > 0 && !showPast && (
        <button className="card" style={{ textAlign: 'left', cursor: 'pointer', background: 'var(--soft)', border: 0, font: '500 13px var(--sans)', color: '#4F473E' }} onClick={() => setShowPast(true)}>
          {past.map((d) => dayLabel(d, { weekday: 'short' })).join(', ')} · {pastCount} plan{pastCount === 1 ? '' : 's'} done · show ›
        </button>
      )}
      {shown.map((d) => {
        const dayItems = t.items.filter((i) => i.day === d);
        const { rows } = buildDay({ items: t.items, day: d, home: stayFor(t.stays, d), now, places: t.places, minGap: 60 });
        const count = dayItems.filter((i) => i.start_time).length;
        const isToday = d === now.day;
        const meals = openMeals(dayItems, d < now.day);
        let nowShown = !isToday;
        return (
          <div key={d} id={'compact-' + d} data-compact-day={d} className="col" style={{ gap: 0, scrollMarginTop: 'calc(var(--safe-t) + 96px)', ...(d === shown[shown.length - 1] && shown.length > 1 ? { minHeight: 'calc(100svh - var(--safe-t) - 240px)' } : null) }}>
            {/* Where a day starts: a dark rule and its name, big. */}
            <div style={{ borderTop: '2px solid var(--ink)', marginTop: 10, paddingTop: 10 }}>
              <div className="between" style={{ alignItems: 'baseline', padding: '0 0 6px' }}>
                <button onClick={() => onDay(d)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--ink)', font: '400 24px/1.1 var(--serif)', textAlign: 'left' }}>
                  {dayLabel(d, { weekday: 'long', day: 'numeric' })}{isToday && <span className="pill" style={{ marginLeft: 8, verticalAlign: 'middle', background: 'var(--ink)', color: '#F3EEE6', fontSize: 11 }}>Today</span>} <span className="s" style={{ fontSize: 16 }}>›</span>
                </button>
                <span className="s">{count ? `${count} plan${count === 1 ? '' : 's'}` : 'nothing yet'}{meals ? ` · ${meals}` : ''}</span>
              </div>
            </div>
            {rows.map((r, i) => {
              const at = r.kind === 'item' ? r.start : r.from;
              const nowLine = !nowShown && r.kind !== 'travel' && at >= now.min ? (nowShown = true) : false;
              const line = nowLine && <div key={'now' + i} className="row" style={{ gap: 6, height: 16 }}><span style={{ font: '700 10px var(--sans)', color: '#B3402A' }}>{fromMin(now.min % 1440)}</span><span style={{ flex: 1, height: 2, background: '#B3402A' }} /></div>;
              // Last night's late plans are already shown on the day they started.
              if (r.kind === 'travel' || r.fromYesterday) return null;
              if (r.kind === 'gap') {
                const h = d >= now.day ? hint(r.from, dayItems, r.prev?.category) : null;
                return [line, (
                  <button key={i} onClick={() => onDay(d)} className="row" style={{ minHeight: 36, gap: 10, background: 'none', border: 0, borderBottom: '1px dashed #D9C39A', padding: 0, textAlign: 'left', cursor: 'pointer', font: '600 12.5px var(--sans)', color: '#8A5A14' }}>
                    <span style={{ width: 42, flex: 'none' }} />{r.open ? `Free from ${fromMin(r.from)}` : `Free ${dur(r.minutes)}`}{h ? ` · ${h}` : ''}
                  </button>
                )];
              }
              const it = r.item;
              const c = cat(it.category);
              const done = isToday && r.end <= now.min;
              const n = ticketsOf(it).length;
              const meta = [n ? `▣ ${n}` : null, areaOf(it.address) || (it.place_id && areaOf(t.places.find((p) => p.id === it.place_id)?.address))].filter(Boolean).join(' · ');
              return [line, (
                <button key={it.id + i} onClick={() => setOpen(it)} className="row" style={{ minHeight: 44, gap: 10, background: 'none', border: 0, borderBottom: '1px solid var(--soft)', padding: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', opacity: done ? 0.55 : 1 }}>
                  <span style={{ width: 42, flex: 'none', font: '500 13px var(--sans)', color: 'var(--mute)', fontVariantNumeric: 'tabular-nums' }}>{r.fromYesterday ? '00:00' : hm(it.start_time)}</span>
                  <span style={{ width: 9, height: 9, borderRadius: 5, background: c.color, flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0, font: '400 17px/1.2 var(--serif)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.title}</span>
                  {meta && <span className="s" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{meta}</span>}
                </button>
              )];
            })}
            {!rows.some((r) => r.kind === 'item') && <div className="s" style={{ padding: '6px 0' }}>Tap the day to plan it.</div>}
          </div>
        );
      })}
      {open && <ItemSheet t={t} me={me} item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
