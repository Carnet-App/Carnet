// "Where you're staying": getting back from wherever you are, the details you need at the desk,
// what's round the corner, tonight's plans measured from the door, and each stay on the trip.
import { useEffect, useState } from 'react';
import { Sheet, Icon } from '../ui';
import { patch } from '../lib/store';
import { dayLabel, daysBetween, tripNow, useLocation, distM, walkMin, toMin, hm, cat, api, stayFor } from '../lib/util';
import { useHop, linesText, hasTransit, atOf } from '../lib/travel';
import { openDirections } from '../lib/directions';

const SECRET = (id) => 'carnet.stay.secret.' + id;
const nights = (a, b) => (a && b ? Math.max(0, daysBetween(a, b).length - 1) : null);
const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;

// Walk and transport from where you are to the stay, for the Today card and this page.
export function useWayBack(stay, pos, city) {
  const far = pos && stay && distM(pos, stay) > 150;
  const hop = useHop(far ? pos : null, far ? stay : null, { enabled: !!far && hasTransit(city) });
  return far ? { walk: walkMin(pos, stay), hop } : null;
}
export function wayLine(w) {
  if (!w) return null;
  if (w.hop?.mode === 'transit') return { big: w.hop.minutes, how: `${linesText(w.hop.lines)}`, alt: `${w.walk} min on foot` };
  return { big: w.walk, how: 'on foot', alt: null };
}

export default function Stay({ t, stay: initial, onClose, onAddStay }) {
  const tnow = tripNow();
  const stays = [...(t.stays || [])].sort((a, b) => (a.from_date || '').localeCompare(b.from_date || ''));
  const stay = stays.find((s) => s.id === initial?.id) || initial;
  const pos = useLocation();
  const way = wayLine(useWayBack(stay, pos, t.trip.city));
  const here = pos && stay && distM(pos, stay) <= 150;
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ check_in: stay.check_in || '', check_out: stay.check_out || '', booking_ref: stay.booking_ref || '', phone: stay.phone || '' });
  const [secret, setSecret] = useState(() => { try { return localStorage.getItem(SECRET(stay.id)) || ''; } catch { return ''; } });
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [near, setNear] = useState(null);
  useEffect(() => {
    if (stay.lat == null || !navigator.onLine) return;
    api('/api/essentials', { lat: stay.lat.toFixed(5), lng: stay.lng.toFixed(5) }).then((r) => setNear(r.near || [])).catch(() => setNear([]));
  }, [stay.id]);

  const total = nights(stay.from_date, stay.to_date);
  const nightNo = stay.from_date && tnow.day >= stay.from_date ? daysBetween(stay.from_date, tnow.day).length : null;
  const outIn = stay.to_date ? daysBetween(tnow.day, stay.to_date).length - 1 : null;
  // Tonight's plans still to come, measured from the door.
  const tonight = t.items
    .filter((i) => i.day === tnow.day && i.start_time && toMin(i.start_time) > tnow.min && i.lat != null && i.visibility !== 'busy')
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .slice(0, 4)
    .map((i) => ({ i, walk: walkMin(stay, i) }));
  const save = () => { patch('stays', stay.id, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]))); try { localStorage.setItem(SECRET(stay.id), secret); } catch {} setEdit(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(stay.address || stay.name); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} };

  return (
    <Sheet full onClose={onClose}>
      <div className="between">
        <button className="link" style={{ color: 'var(--amber)', font: '600 14px var(--sans)' }} onClick={onClose}>‹ Back</button>
        <button className="btn sm ghost" onClick={() => (edit ? save() : setEdit(true))}>{edit ? 'Save' : 'Edit'}</button>
      </div>

      <div style={{ position: 'relative', minHeight: 170, borderRadius: 20, overflow: 'hidden', background: 'linear-gradient(160deg,#B9926A,#5E3F28)', flex: 'none', display: 'flex', alignItems: 'flex-end' }}>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,rgba(20,16,12,0) 30%,rgba(20,16,12,.65))' }} />
        <div style={{ position: 'relative', padding: '14px 16px', color: '#fff' }}>
          <div className="k" style={{ color: '#F1E3C8' }}>Where you’re staying{nightNo && total ? ` · night ${Math.min(nightNo, total)} of ${total}` : ''}</div>
          <div style={{ font: '400 32px/1.05 var(--serif)', marginTop: 4 }}>{stay.name}</div>
          {stay.address && <div style={{ font: '400 12.5px var(--sans)', color: '#EDE3D3', marginTop: 3 }}>{stay.address.split(',').slice(0, 2).join(',')}</div>}
        </div>
      </div>

      <div className="col" style={{ gap: 12, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 18, padding: 16, flex: 'none' }}>
        {here ? (
          <div style={{ font: '400 22px/1.2 var(--serif)' }}>You’re here.</div>
        ) : way ? (
          <>
            <div className="k" style={{ color: '#CFB98F' }}>Getting back from where you are</div>
            <div className="row" style={{ alignItems: 'flex-end', gap: 18 }}>
              <div><div style={{ font: '400 40px/1 var(--serif)' }}>{way.big}<span style={{ fontSize: 20 }}> min</span></div><div style={{ font: '500 12.5px var(--sans)', color: '#CFC6B8' }}>{way.how}</div></div>
              {way.alt && <div style={{ font: '500 12.5px var(--sans)', color: '#CFC6B8', paddingBottom: 4 }}>or {way.alt}</div>}
            </div>
          </>
        ) : (
          <div style={{ font: '400 14px/1.4 var(--sans)', color: '#CFC6B8' }}>Turn on location to see how long it takes to get back.</div>
        )}
        {!here && (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" style={{ flex: 1, background: '#F3EEE6', color: 'var(--ink)' }} onClick={() => openDirections(stay, 'transit')}><Icon n="nav" size={18} />&nbsp; Take me back</button>
            <button className="btn" style={{ border: '1px solid #5A5148' }} onClick={() => openDirections(stay, 'walk')}>Walk</button>
          </div>
        )}
      </div>

      <div className="card col" style={{ gap: 0, padding: '2px 14px', flex: 'none' }}>
        {edit ? (
          <div className="col" style={{ gap: 10, padding: '12px 0' }}>
            <div className="row" style={{ gap: 8 }}>
              <label className="f grow">Check in<input className="in" type="time" value={f.check_in} onChange={(e) => setF({ ...f, check_in: e.target.value })} /></label>
              <label className="f grow">Check out<input className="in" type="time" value={f.check_out} onChange={(e) => setF({ ...f, check_out: e.target.value })} /></label>
            </div>
            <label className="f">Booking ref<input className="in" value={f.booking_ref} onChange={(e) => setF({ ...f, booking_ref: e.target.value })} /></label>
            <label className="f">Phone<input className="in" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
            <label className="f">Door code, wifi (only on this phone)<input className="in" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Door 1234 · Wifi: name / password" /></label>
            <button className="btn" onClick={save}>Save</button>
          </div>
        ) : (
          <>
            <Row k="Address"><span className="grow" style={{ font: '500 13.5px/1.35 var(--sans)' }}>{stay.address || 'No address yet'}</span>{stay.address && <button className="icon" aria-label="Copy address" onClick={copy} style={{ width: 36, height: 36 }}>{copied ? <Icon n="check" size={16} /> : <Icon n="copy" size={16} />}</button>}</Row>
            {stay.to_date && <Row k="Check out"><span className="grow" style={{ font: '600 13.5px var(--sans)' }}>{dayLabel(stay.to_date, { weekday: 'short', day: 'numeric', month: 'short' })}, {stay.check_out || '11:00'}</span>{outIn != null && outIn >= 0 && <span className="pill">{outIn === 0 ? 'today' : outIn === 1 ? 'tomorrow' : `in ${outIn} days`}</span>}</Row>}
            {stay.from_date && stay.from_date >= tnow.day && <Row k="Check in"><span className="grow" style={{ font: '600 13.5px var(--sans)' }}>{dayLabel(stay.from_date, { weekday: 'short', day: 'numeric', month: 'short' })}, from {stay.check_in || '15:00'}</span></Row>}
            {stay.booking_ref && <Row k="Booking"><span className="grow" style={{ font: '500 13.5px var(--sans)' }}>{stay.booking_ref}</span></Row>}
            {secret && <Row k="Door & wifi"><button className="grow" onClick={() => setShow(!show)} style={{ border: 0, background: 'none', padding: 0, textAlign: 'left', font: '500 13.5px var(--sans)', color: 'var(--ink)', cursor: 'pointer' }}>{show ? secret : '•••• tap to show'}</button><span className="s" style={{ fontSize: 11 }}>this phone</span></Row>}
            {stay.phone && <Row k="Phone"><a className="grow" href={`tel:${stay.phone.replace(/[^\d+]/g, '')}`} style={{ font: '600 13.5px var(--sans)', color: 'var(--amber)' }}>Call {stay.phone}</a></Row>}
            {!stay.booking_ref && !stay.phone && !secret && <div className="s" style={{ padding: '10px 0' }}>Add check-out time, booking ref, phone and door code with Edit.</div>}
          </>
        )}
      </div>

      {near?.length > 0 && (
        <div className="col" style={{ gap: 8, flex: 'none' }}>
          <div className="k" style={{ color: 'var(--ink)' }}>Round the corner</div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {near.map((n) => <button key={n.kind} className="pill" onClick={() => openDirections(n, 'walk')} style={{ border: 0, cursor: 'pointer' }}>{n.kind === 'station' && n.name ? n.name : n.label} · {Math.max(1, Math.round((n.d * 1.3) / 80))} min</button>)}
          </div>
        </div>
      )}

      {tonight.length > 0 && stayFor(t.stays, tnow.day)?.id === stay.id && (
        <div className="col" style={{ gap: 0, flex: 'none' }}>
          <div className="k" style={{ color: 'var(--ink)', paddingBottom: 6 }}>Still to come today, from here</div>
          {tonight.map(({ i, walk }) => (
            <div key={i.id} className="row" style={{ gap: 12, padding: '10px 0', borderTop: '1px solid var(--soft)' }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: cat(i.category).color, flex: 'none' }} />
              <span className="grow"><span style={{ font: '400 18px/1.2 var(--serif)' }}>{i.title}</span><br /><span className="s">{hm(i.start_time)} · {walk <= 25 ? `leave by ${fmt(toMin(i.start_time) - walk - 3)} · walk ${walk} min` : `${walk} min walk, or take the Métro`}</span></span>
            </div>
          ))}
        </div>
      )}

      <div className="col" style={{ gap: 0, flex: 'none' }}>
        <div className="k" style={{ color: 'var(--ink)', paddingBottom: 6 }}>Your stays this trip</div>
        {stays.map((s) => {
          const nowS = s.id === stayFor(t.stays, tnow.day)?.id && tnow.day >= (t.trip.start_date || '') && tnow.day <= (t.trip.end_date || '9');
          const done = s.to_date && s.to_date < tnow.day;
          const n = nights(s.from_date, s.to_date);
          return (
            <div key={s.id} className="row" style={{ gap: 12, padding: '10px 0', borderTop: '1px solid var(--soft)', opacity: done ? 0.6 : 1 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', flex: 'none', boxSizing: 'border-box', background: nowS ? 'var(--ink)' : 'transparent', border: nowS ? 0 : '2px solid #B7AC9C' }} />
              <span className="grow" style={{ font: `${nowS ? 600 : 500} 14px var(--sans)` }}>{s.name}<br /><span className="s" style={{ fontWeight: 400 }}>{s.from_date ? dayLabel(s.from_date, { weekday: 'short', day: 'numeric' }) : '…'} – {s.to_date ? dayLabel(s.to_date, { weekday: 'short', day: 'numeric' }) : '…'}{n ? ` · ${n} night${n === 1 ? '' : 's'}` : ''}</span></span>
              {nowS ? <span className="pill" style={{ background: 'var(--ink)', color: '#F3EEE6' }}>now</span> : done ? <span className="s">done</span> : null}
            </div>
          );
        })}
        <button className="btn ghost" style={{ marginTop: 10, marginBottom: 'calc(10px + var(--safe-b))' }} onClick={onAddStay}>+ Add another stay</button>
      </div>
    </Sheet>
  );
}

const Row = ({ k, children }) => (
  <div className="row" style={{ gap: 10, minHeight: 46, borderTop: '1px solid var(--soft)', padding: '6px 0' }}>
    <span className="k" style={{ width: 86, flex: 'none' }}>{k}</span>{children}
  </div>
);
