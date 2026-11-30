// Test mode: pretend it's another time, or you're somewhere else, to try the trip's moments
// (moving day, the last night, the day after) without waiting for them. This phone only.
import { useState } from 'react';
import { Sheet } from '../ui';
import { setTest, clearTest, testMode, now } from '../lib/clock';
import { dayLabel, moveOn, stayFor, distM, toMin } from '../lib/util';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const at = (day, time) => new Date(`${day}T${time}:00`);

export default function TestMode({ t, onClose }) {
  const on = testMode();
  const n = now();
  const [day, setDay] = useState(n.toLocaleDateString('en-CA'));
  const [time, setTime] = useState(n.toTimeString().slice(0, 5));
  const [where, setWhere] = useState(on?.place?.label || 'real');
  const start = t.trip.start_date, end = t.trip.end_date;
  const moveDay = (t.stays || []).map((s) => s.to_date).find((d) => d && moveOn(t.stays, d));
  // Places to pretend to be, from this trip.
  const plansOn = (d) => t.items.filter((i) => i.day === d && i.lat != null && i.start_time).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const spots = () => {
    const stay = stayFor(t.stays, day, toMin(time));
    const before = plansOn(day).filter((i) => i.start_time <= time).pop();
    const far = stay ? plansOn(day).sort((a, b) => distM(stay, b) - distM(stay, a))[0] : null;
    return [
      ['real', 'Real location', null],
      stay && ['stay', 'Where you’re staying', { lat: stay.lat, lng: stay.lng, label: 'stay', name: stay.name }],
      before && ['last', `Last plan (${before.title})`, { lat: before.lat, lng: before.lng, label: 'last', name: before.title }],
      far && ['far', `Farthest plan (${far.title})`, { lat: far.lat, lng: far.lng, label: 'far', name: far.title }],
    ].filter(Boolean);
  };
  const apply = (d = day, tm = time, w = where) => {
    const place = spots().find((s) => s[0] === w)?.[2] || null;
    setTest({ at: at(d, tm), place, label: `${dayLabel(d, { weekday: 'short', day: 'numeric', month: 'short' })} ${tm}${place ? ' · ' + place.name : ''}` });
  };
  const stories = [
    moveDay && ['Hotel change mid-trip', `Moving day, ${dayLabel(moveDay, { weekday: 'short' })} 10:30, at the old place`, () => { const s = moveOn(t.stays, moveDay).from; setTest({ at: at(moveDay, '10:30'), place: { lat: s.lat, lng: s.lng, label: 'stay', name: s.name }, label: `Moving day 10:30 · ${s.name}` }); }],
    ['Still here the day after', `${dayLabel(addDays(end, 1), { weekday: 'long' })} 10:00, at the last stay`, () => { const s = stayFor(t.stays, end); setTest({ at: at(addDays(end, 1), '10:00'), place: s ? { lat: s.lat, lng: s.lng, label: 'stay', name: s.name } : { lat: t.trip.center_lat, lng: t.trip.center_lng, label: 'town', name: t.trip.city } , label: `Day after the trip · 10:00` }); }],
    ['Late night, far from the hotel', `Last day 23:30, at the farthest plan`, () => { const s = stayFor(t.stays, end); const far = s ? plansOn(end).sort((a, b) => distM(s, b) - distM(s, a))[0] : plansOn(end)[0]; setTest({ at: at(end, '23:30'), place: far ? { lat: far.lat, lng: far.lng, label: 'far', name: far.title } : null, label: `Last night 23:30${far ? ' · ' + far.title : ''}` }); }],
    ['First morning', `${dayLabel(start, { weekday: 'long' })} 09:00`, () => setTest({ at: at(start, '09:00'), label: 'First morning 09:00' })],
  ].filter(Boolean);
  const quick = [['First morning', start, '09:00'], ['Last day', end, '18:00'], ['Last night', end, '23:30'], ['Day after', addDays(end, 1), '10:00']];
  return (
    <Sheet title="Test mode" onClose={onClose}>
      <div className="s">Pretend it’s another time, or you’re somewhere else. Only on this phone, nothing is sent to the crew, and it switches off after an hour.</div>
      {on && <div className="row" style={{ gap: 10, background: '#E7B65A', color: '#3D2A08', borderRadius: 12, padding: '10px 12px', font: '600 13px var(--sans)' }}><span className="grow">On: {on.label}</span><button className="btn sm" onClick={clearTest}>Turn off</button></div>}
      <div className="card col" style={{ gap: 10 }}>
        <div className="k" style={{ color: 'var(--ink)' }}>Pretend it’s</div>
        <div className="row" style={{ gap: 8 }}>
          <input className="in" type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
          <input className="in" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" style={{ maxWidth: 120 }} />
        </div>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {quick.map(([l, d, tm]) => <button key={l} className="pill" style={{ border: 0, cursor: 'pointer', height: 32 }} onClick={() => { setDay(d); setTime(tm); }}>{l}</button>)}
        </div>
        <div className="k" style={{ color: 'var(--ink)', marginTop: 4 }}>Pretend you’re at</div>
        <div className="col" style={{ gap: 4 }}>
          {spots().map(([k, l]) => <label key={k} className="row" style={{ gap: 8, minHeight: 36, font: '500 14px var(--sans)' }}><input type="radio" name="where" checked={where === k} onChange={() => setWhere(k)} />{l}</label>)}
        </div>
        <button className="btn" onClick={() => apply()}>Pretend</button>
      </div>
      <div className="card col" style={{ gap: 0, padding: '4px 14px' }}>
        <div className="k" style={{ color: 'var(--ink)', padding: '10px 0 4px' }}>Run a story</div>
        {stories.map(([title, sub, run]) => (
          <div key={title} className="row" style={{ gap: 10, padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
            <span className="grow"><span style={{ font: '600 14px var(--sans)' }}>{title}</span><br /><span className="s">{sub}</span></span>
            <button className="btn sm ghost" onClick={run}>Run</button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
