// The menu: the trip you're in and the next one, all trips and city guides, settling up, where
// you're staying, the recap. Tap the version five times for test mode.
import { useRef } from 'react';
import { useStore } from '../lib/store';
import { dayLabel, daysBetween, todayISO, money, stayFor, tripNow } from '../lib/util';
import { balances } from '../lib/money';
import { testMode } from '../lib/clock';

export default function Menu({ t, me, go, open, onClose }) {
  const s = useStore();
  const today = todayISO();
  const trips = Object.values(s.trips).filter((x) => x.kind !== 'tab');
  const next = trips.filter((x) => x.id !== t.trip.id && x.start_date > today).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  const net = balances(t.expenses || [], t.settlements || [])[me] || 0;
  const home = stayFor(t.stays || [], tripNow().day);
  const days = daysBetween(t.trip.start_date, t.trip.end_date);
  const recap = today > t.trip.end_date || (tripNow().day === t.trip.end_date && tripNow().min >= 18 * 60);
  const taps = useRef([]);
  const tap = () => {
    const n = Date.now();
    taps.current = [...taps.current.filter((x) => n - x < 2500), n];
    if (taps.current.length >= 5) { taps.current = []; open({ name: 'test' }); }
  };
  const Item = ({ children, onClick, right }) => (
    <button onClick={onClick} className="row" style={{ width: '100%', minHeight: 46, border: 0, background: 'none', padding: '0 2px', cursor: 'pointer', font: '600 15px var(--sans)', color: 'var(--ink)', textAlign: 'left' }}>
      <span className="grow">{children}</span>{right && <span className="s" style={{ fontWeight: 500 }}>{right}</span>}
    </button>
  );
  const when = (x) => `${dayLabel(x.start_date, { day: 'numeric', month: 'short' })} – ${dayLabel(x.end_date, { day: 'numeric', month: 'short' })}`;
  const inDays = (d) => daysBetween(today, d).length - 1;
  return (
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()} style={{ alignItems: 'stretch', justifyContent: 'flex-start' }}>
      <nav aria-label="Carnet" className="col" style={{ width: 'min(320px, 86vw)', height: '100%', background: 'var(--bg)', padding: 'calc(var(--safe-t) + 22px) 18px calc(var(--safe-b) + 18px)', boxSizing: 'border-box', gap: 4, overflowY: 'auto', boxShadow: '12px 0 30px -18px rgba(0,0,0,.5)', animation: 'slidein .22s ease' }}>
        <div className="between" style={{ paddingBottom: 10 }}><span style={{ font: '400 30px/1 var(--serif)' }}>Carnet</span><button className="icon" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="k" style={{ padding: '4px 0' }}>You’re in</div>
        <button onClick={onClose} className="card row" style={{ textAlign: 'left', cursor: 'pointer', border: '2px solid var(--ink)', padding: 12 }}>
          <span className="grow"><span style={{ font: '600 15px var(--sans)' }}>{t.trip.name}</span><br /><span className="s">{when(t.trip)} · {days.length} days</span></span>
        </button>
        {next && (
          <Item onClick={() => go({ view: 'trip', tripId: next.id, tab: 'today' })} right={`in ${inDays(next.start_date)} day${inDays(next.start_date) === 1 ? '' : 's'}`}>{next.name}<br /><span className="s" style={{ fontWeight: 400 }}>{when(next)}</span></Item>
        )}
        <div style={{ height: 1, background: 'var(--line)', margin: '8px 0' }} />
        {home && <Item onClick={() => open({ name: 'stay', id: home.id })} right="">Where you’re staying</Item>}
        {recap && <Item onClick={() => open({ name: 'recap' })}>Your {t.trip.city || t.trip.name} recap</Item>}
        <Item onClick={() => go({ tab: 'money' })} right={Math.abs(net) > 0.004 ? (net > 0 ? `owed ${money(net, t.trip.currency)}` : `you owe ${money(-net, t.trip.currency)}`) : 'square'}>Settle up</Item>
        {t.trip.city && <Item onClick={() => go({ view: 'guide', city: t.trip.city })}>{t.trip.city} guide</Item>}
        <div style={{ height: 1, background: 'var(--line)', margin: '8px 0' }} />
        <Item onClick={() => go({ view: 'home' })} right={String(trips.length)}>All trips & city guides</Item>
        <Item onClick={() => open({ name: 'crew' })}>People & trip settings</Item>
        <button onClick={tap} style={{ marginTop: 'auto', border: 0, background: 'none', textAlign: 'left', padding: '14px 2px 0', font: '400 11px var(--sans)', color: 'var(--mute)', cursor: 'default' }}>
          Version {__BUILD__}{testMode() ? ' · test mode on' : ''}
        </button>
      </nav>
    </div>
  );
}
