// Cards for Today about where you sleep: the stay pill, "back to the hotel" late at night,
// moving day, and "still here?" the day after the trip ends.
import { useState } from 'react';
import { Icon, Sheet } from '../ui';
import { patch, uid } from '../lib/store';
import { dayLabel, distM, toMin, moveOn, walkMin } from '../lib/util';
import { useHop, linesText, hasTransit } from '../lib/travel';
import { openDirections } from '../lib/directions';
import { useWayBack, wayLine } from './Stay';
import { saveItem } from './TripView';

const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };

// The stay, as a row you can tap: where you're based, and how far it is.
export function StayPill({ home, pos, city, onOpen }) {
  const w = wayLine(useWayBack(home, pos, city));
  const here = pos && distM(pos, home) <= 150;
  return (
    <button className="soft between" onClick={onOpen} style={{ border: 0, cursor: 'pointer', textAlign: 'left', width: '100%', color: 'inherit' }}>
      <div className="row" style={{ gap: 10, minWidth: 0 }}>
        <Icon n="bed" size={20} />
        <div style={{ minWidth: 0 }}><div className="s">{here ? 'You’re at' : 'Where you’re staying'}</div><div className="n" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{home.name}</div></div>
      </div>
      <div className="row" style={{ gap: 6, flex: 'none' }}>
        {w && <div style={{ textAlign: 'right' }}><div style={{ font: '600 14px/1.2 var(--sans)' }}>{w.big} min</div><div className="s" style={{ fontSize: 11.5 }}>{w.how}</div></div>}
        <Icon n="arrow" size={16} />
      </div>
    </button>
  );
}

// Nothing else on tonight and you're out: the way back, with directions.
export function BackCard({ home, pos, city, onOpen }) {
  const w = wayLine(useWayBack(home, pos, city));
  if (!w) return null;
  return (
    <div className="col" style={{ gap: 10, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 18, padding: 16 }}>
      <div className="row" style={{ gap: 8, color: '#E7B65A' }}><Icon n="bed" size={18} color="#E7B65A" /><span className="k" style={{ color: '#E7B65A' }}>Nothing else tonight</span></div>
      <div style={{ font: '400 26px/1.15 var(--serif)' }}>Back to {home.name}</div>
      <div style={{ font: '500 13.5px/1.4 var(--sans)', color: '#CFC6B8' }}>{w.big} min {w.how === 'on foot' ? 'on foot' : `by ${w.how}`}{w.alt ? `, or ${w.alt}` : ''}.</div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" style={{ flex: 1, background: '#F3EEE6', color: 'var(--ink)' }} onClick={() => openDirections(home, w.how === 'on foot' ? 'walk' : 'transit')}><Icon n="nav" size={18} />&nbsp; Take me back</button>
        <button className="btn" style={{ border: '1px solid #5A5148' }} onClick={onOpen}>Details</button>
      </div>
    </div>
  );
}

// Moving day: from one stay to the next, with check-out and a bag drop you can add to the day.
export function MoveCard({ t, day, nowMin }) {
  const mv = moveOn(t.stays, day);
  const hop = useHop(mv?.from, mv?.to, { enabled: !!mv && hasTransit(t.trip.city) });
  if (!mv) return null;
  const out = toMin(mv.from.check_out) ?? 11 * 60;
  const inn = toMin(mv.to.check_in) ?? 15 * 60;
  const mins = hop?.minutes ?? walkMin(mv.from, mv.to);
  const how = hop?.mode === 'transit' ? `${linesText(hop.lines)}, ${hop.minutes} min with bags` : `${mins} min walk with bags`;
  const has = (word, s) => t.items.some((i) => i.day === day && (i.title || '').toLowerCase().startsWith(word) && (i.title || '').includes(s.name));
  const added = has('check out', mv.from) || has('drop bags', mv.to);
  const add = () => {
    const at1 = out - 15, at2 = at1 + 15 + (mins || 20);
    saveItem(t, null, { id: uid(), trip_id: t.trip.id, title: `Check out, ${mv.from.name}`, category: 'other', day, start_time: fmt(at1), end_time: fmt(at1 + 15), lat: mv.from.lat, lng: mv.from.lng, address: mv.from.address || null, visibility: 'shared', status: 'planned' });
    saveItem(t, null, { id: uid(), trip_id: t.trip.id, title: at2 >= inn ? `Check in, ${mv.to.name}` : `Drop bags, ${mv.to.name}`, category: 'other', day, start_time: fmt(at2), end_time: fmt(at2 + 15), lat: mv.to.lat, lng: mv.to.lng, address: mv.to.address || null, visibility: 'shared', status: 'planned' });
  };
  const gone = nowMin != null && nowMin > out;
  return (
    <div className="col" style={{ gap: 10, background: '#FBF5EA', border: '1px solid #D9C39A', borderRadius: 16, padding: 14 }}>
      <div className="row" style={{ gap: 8, color: '#8A5A14' }}><Icon n="bed" size={18} color="#8A5A14" /><span className="k" style={{ color: '#8A5A14' }}>Moving hotels today</span></div>
      <div className="row" style={{ gap: 10, alignItems: 'stretch' }}>
        <div style={{ flex: 1, opacity: gone ? 0.55 : 1 }}><div className="s">From</div><div style={{ font: '600 14px var(--sans)' }}>{mv.from.name}</div><div className="s">check out by {fmt(out)}</div></div>
        <div style={{ font: '600 18px var(--sans)', color: '#8A5A14', alignSelf: 'center' }}>→</div>
        <div style={{ flex: 1 }}><div className="s">To</div><div style={{ font: '600 14px var(--sans)' }}>{mv.to.name}</div><div className="s">check in from {fmt(inn)}</div></div>
      </div>
      <div className="s" style={{ color: '#6B4510' }}>{how}. Most places keep bags before check-in, so you can drop them on the way.</div>
      <div className="row" style={{ gap: 8 }}>
        {!added && !gone && <button className="btn sm" onClick={add}>Add check-out and bag drop</button>}
        <button className="btn sm ghost" onClick={() => openDirections(gone ? mv.to : mv.from, 'transit')}><Icon n="nav" size={16} />&nbsp;{gone ? 'To the new place' : 'Directions'}</button>
      </div>
    </div>
  );
}

// The day after the trip and your phone's still in town: add the day?
const SEEN = (id) => 'carnet.stillhere.' + id;
export function StillHere({ t, today, pos, home, onAddStay }) {
  const end = t.trip.end_date;
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(() => { try { const v = localStorage.getItem(SEEN(t.trip.id)); return v === 'home' || v === today; } catch { return false; } });
  const centre = home || (t.trip.center_lat ? { lat: t.trip.center_lat, lng: t.trip.center_lng } : null);
  const inTown = pos && centre && distM(pos, centre) < 30000;
  const after = end && today > end && today <= addDays(end, 3);
  const [until, setUntil] = useState(today);
  const [sleep, setSleep] = useState(home ? 'same' : 'unsure');
  if (!after || !inTown || gone) return null;
  const hide = (v) => { try { localStorage.setItem(SEEN(t.trip.id), v); } catch {} setGone(true); };
  const go = () => {
    patch('trips', t.trip.id, { end_date: until });
    if (sleep === 'same' && home && (!home.to_date || home.to_date < until)) patch('stays', home.id, { to_date: until });
    setOpen(false);
    if (sleep === 'new') onAddStay?.();
  };
  const choices = [1, 2, 3].map((n) => addDays(end, n)).filter((d) => d >= today);
  const wd = dayLabel(today, { weekday: 'long' });
  return (
    <>
      <div className="col" style={{ gap: 10, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 18, padding: 16 }}>
        <div className="k" style={{ color: '#CFB98F' }}>{wd} · you’re still in town</div>
        <div style={{ font: '400 30px/1.1 var(--serif)' }}>Still in {t.trip.city || t.trip.name}?</div>
        <div style={{ font: '400 13.5px/1.4 var(--sans)', color: '#CFC6B8' }}>The trip ended {dayLabel(end, { weekday: 'long' })}, but you’re still here. Want {wd} on the plan?</div>
        {t.canEdit ? (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" style={{ flex: 1, background: '#F3EEE6', color: 'var(--ink)' }} onClick={() => setOpen(true)}>Yes, add {wd}</button>
            <button className="btn" style={{ border: '1px solid #5A5148' }} onClick={() => hide('home')}>Heading home</button>
          </div>
        ) : <div className="s" style={{ color: '#CFC6B8' }}>Ask the trip’s owner to change the dates. <button className="link" style={{ color: '#E7B65A' }} onClick={() => hide(today)}>OK</button></div>}
      </div>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <div style={{ font: '400 28px/1.1 var(--serif)' }}>{t.trip.city || t.trip.name}, a little longer</div>
          <div className="col" style={{ gap: 6 }}>
            <div className="k">Until</div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {choices.map((d) => <button key={d} aria-pressed={until === d} onClick={() => setUntil(d)} className="chipbtn" style={chip(until === d)}>{dayLabel(d, { weekday: 'short', day: 'numeric' })}</button>)}
            </div>
          </div>
          <div className="col" style={{ gap: 6 }}>
            <div className="k">Sleeping where?</div>
            {home && <Choice on={sleep === 'same'} onClick={() => setSleep('same')} title={`Same place, ${home.name}`} sub={`Extends that stay to ${dayLabel(until, { weekday: 'long' })}`} />}
            <Choice on={sleep === 'new'} onClick={() => setSleep('new')} title="Somewhere new" sub="Add it next, by name or from a booking screenshot" />
            <Choice on={sleep === 'unsure'} onClick={() => setSleep('unsure')} title="Not sure yet" sub="Add it when you know" />
          </div>
          <button className="btn" style={{ height: 48 }} onClick={go}>Add {until === today ? wd : `up to ${dayLabel(until, { weekday: 'long' })}`} to the trip</button>
          <div className="s" style={{ textAlign: 'center', fontSize: 11.5 }}>Everyone on the trip sees the new dates.</div>
        </Sheet>
      )}
    </>
  );
}
const chip = (on) => ({ height: 36, borderRadius: 18, padding: '0 13px', font: '600 13px var(--sans)', cursor: 'pointer', border: '1px solid ' + (on ? 'var(--ink)' : '#E2DACC'), background: on ? 'var(--ink)' : 'transparent', color: on ? '#F3EEE6' : '#4F473E' });
const Choice = ({ on, onClick, title, sub }) => (
  <button aria-pressed={on} onClick={onClick} className="card" style={{ textAlign: 'left', cursor: 'pointer', padding: 12, border: on ? '2px solid var(--ink)' : '1px solid var(--line)' }}>
    <div style={{ font: '600 14px var(--sans)' }}>{title}</div><div className="s">{sub}</div>
  </button>
);
