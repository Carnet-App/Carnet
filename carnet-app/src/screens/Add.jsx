// The + button and what it opens. One dark box takes anything (screenshots, photos, PDFs, reels,
// links) with a switch for how it comes in: "Save for later" (places become ideas, or saved to the
// city guide on Places) or "Onto the plan" (read for its date and put on that day). Below it, what
// only makes sense on this page. Split leads with its costs instead.
// Dropped files are read here first, shown as thumbnails with what each turned out to be, then
// handed to the flow that fits: places to the place review, tickets to the ticket form, receipts
// to the receipt split.
import { useEffect, useRef, useState } from 'react';
import { Sheet, Icon } from '../ui';
import { readImage } from '../lib/capture';
import { kindOfDrop } from '../lib/sorting';
import { tripNow, dayLabel, cat, useLocation } from '../lib/util';
import { colsFor, suggestTime, TCOLS } from '../lib/tripGrid';
import Capture from './Capture';
import ItemEditor from './ItemEditor';
import { AddPlace } from './Places';
import { CostSheet, ReceiptSplit, PaySheet } from './Money';
import { upsert, uid } from '../lib/store';
import { api, distM, norm } from '../lib/util';
import { saveItem } from './TripView';
import { toast } from '../lib/toast';

const WORD = { today: 'Add', plan: 'Plan', places: 'Place', wallet: 'Ticket', money: 'Cost' };
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// The round +: shows its word for a few seconds on each tab, then folds back. Hold it to go
// straight to choosing files.
export function AddFab({ tab, onOpen, onFiles }) {
  const [wide, setWide] = useState(true);
  const fileRef = useRef(null);
  const held = useRef(null);
  const longPress = useRef(false);
  useEffect(() => { setWide(true); const k = setTimeout(() => setWide(false), 3000); return () => clearTimeout(k); }, [tab]);
  const word = WORD[tab] || 'Add';
  return (
    <>
      <button className="fab" aria-label={`Add: ${word.toLowerCase()}`}
        onPointerDown={() => { longPress.current = false; held.current = setTimeout(() => { longPress.current = true; }, 450); }}
        onPointerUp={() => { clearTimeout(held.current); if (longPress.current) fileRef.current?.click(); }}
        onPointerLeave={() => clearTimeout(held.current)}
        onClick={() => { if (!longPress.current) onOpen(); }}
        style={{ width: wide ? 'auto' : 58, padding: wide ? '0 20px 0 16px' : 0, borderRadius: 29, gap: 8, transition: still() ? 'none' : 'width .3s cubic-bezier(.2,.8,.2,1), padding .3s cubic-bezier(.2,.8,.2,1), transform .12s', overflow: 'hidden', whiteSpace: 'nowrap' }}>
        <Icon n="plus" color="#F3EEE6" size={24} w={2} />
        <span style={{ font: '600 15px var(--sans)', color: '#F3EEE6', maxWidth: wide ? 80 : 0, opacity: wide ? 1 : 0, transition: still() ? 'none' : 'max-width .3s, opacity .2s' }}>{word}</span>
      </button>
      <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf,.pdf" multiple hidden onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

// The toast after something's added: what happened and the one next step.
export function Toaster({ go }) {
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    let k;
    const on = (e) => { setMsg(e.detail); clearTimeout(k); k = setTimeout(() => setMsg(null), 5000); };
    window.addEventListener('carnet:toast', on);
    return () => { window.removeEventListener('carnet:toast', on); clearTimeout(k); };
  }, []);
  if (!msg) return null;
  return (
    <div role="status" key={msg.at} className="row toast-in" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(92px + var(--safe-b))', zIndex: 40, maxWidth: 540, margin: '0 auto', gap: 10, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 14, padding: '12px 12px 12px 16px', boxShadow: '0 12px 30px -14px rgba(0,0,0,.55)' }}>
      <span className="grow" style={{ font: '500 14px/1.35 var(--sans)' }}>{msg.text}</span>
      {msg.action && <button className="btn sm" style={{ background: '#F3EEE6', color: 'var(--ink)', flex: 'none' }} onClick={() => { go(msg.action.go); setMsg(null); }}>{msg.action.label}</button>}
    </div>
  );
}

const TINT = {
  later: { bg: '#2A2117', inner: '#3A2E1F', acc: '#E7B65A', icon: '#8A5A14', line: 'Kept as ideas, to plan with later.' },
  plan: { bg: '#16261F', inner: '#22382E', acc: '#7FC2A0', icon: '#24563F', line: 'Read for its date, and put on that day.' },
};
const TAG = { places: ['Places', '#F6E6EC', '#6B2944'], ticket: ['Ticket', '#E4ECF5', '#2E4A6E'], receipt: ['Receipt', '#F7E9E3', '#7A2E1C'] };

export default function AddSheet({ t, me, tab, onClose, go, files: given, link: givenLink }) {
  const now = tripNow();
  const planDay = (() => { try { return sessionStorage.getItem('carnet.plan.day'); } catch { return null; } })();
  const onTrip = (d) => d && d >= t.trip.start_date && d <= t.trip.end_date;
  const dayHere = tab === 'plan' && onTrip(planDay) ? planDay : onTrip(now.day) ? now.day : null;
  const [mode, setMode] = useState(tab === 'plan' || tab === 'wallet' ? 'plan' : 'later');
  const [drops, setDrops] = useState([]); // { file, url, kind, r, done }
  const [link, setLink] = useState(givenLink || '');
  const [sub, setSub] = useState(null); // a flow opened from here
  const [queue, setQueue] = useState(null); // flows to run, one after another
  const [splitDrop, setSplitDrop] = useState(false);
  const fileRef = useRef(null);
  const cache = useRef(new Map());
  const pos = useLocation();
  const tint = TINT[mode];

  // Read each file as it comes in, so its thumbnail can say what it is.
  async function take(list) {
    const fresh = list.map((file) => ({ file, url: file.type.startsWith('image') ? URL.createObjectURL(file) : null, kind: null, done: false, pdf: /pdf/i.test(file.type) || /\.pdf$/i.test(file.name), video: file.type.startsWith('video') }));
    setDrops((d) => [...d, ...fresh]);
    for (const d of fresh) {
      let kind = 'places';
      try {
        if (!d.video) {
          const r = await readImage(d.file);
          cache.current.set(d.file, r);
          kind = kindOfDrop({ text: r.text, qr: r.qr });
        }
      } catch {}
      setDrops((all) => all.map((x) => (x.file === d.file ? { ...x, kind, done: true } : x)));
    }
  }
  useEffect(() => { if (given?.length) take(given); }, []);
  useEffect(() => () => drops.forEach((d) => d.url && URL.revokeObjectURL(d.url)), []);

  const landAs = mode === 'plan' ? dayHere || 'idea' : tab === 'places' ? 'saved' : 'idea';
  const counts = drops.reduce((a, d) => ({ ...a, [d.kind || 'reading']: (a[d.kind || 'reading'] || 0) + 1 }), {});
  const reading = drops.some((d) => !d.done);
  const go1 = () => {
    const places = drops.filter((d) => d.kind === 'places').map((d) => d.file);
    const flows = [
      ...(places.length ? [{ kind: 'places', files: places }] : []),
      ...drops.filter((d) => d.kind === 'ticket').map((d) => ({ kind: 'ticket', files: [d.file] })),
      ...drops.filter((d) => d.kind === 'receipt').map((d) => ({ kind: 'receipt', file: d.file })),
    ];
    setQueue(flows);
  };
  const next = () => setQueue((q) => { const rest = q.slice(1); if (!rest.length) setTimeout(onClose, 0); return rest; });
  const cycle = (i) => setDrops((all) => all.map((x, k) => (k === i ? { ...x, kind: { places: 'ticket', ticket: 'receipt', receipt: 'places' }[x.kind] || 'places' } : x)));

  // Running the flows the drop was sorted into.
  if (queue?.length) {
    const f = queue[0];
    if (f.kind === 'receipt') return <ReceiptSplit t={t} me={me} file={f.file} onClose={next} />;
    return <Capture t={t} me={me} files={f.files} cache={cache.current} landAs={f.kind === 'places' ? landAs : undefined} onClose={next} />;
  }
  if (sub?.kind === 'link') return <Capture t={t} me={me} link={sub.link} landAs={landAs} onClose={onClose} />;
  if (sub?.kind === 'plan') return <ItemEditor t={t} me={me} overrides={sub.overrides} onClose={onClose} />;
  if (sub?.kind === 'place') return <AddPlace city={t.trip.city} near={sub.near} onClose={onClose} onAdded={() => toast(`Saved to your ${t.trip.city} guide`, { label: 'See it', go: { tab: 'places' } })} />;
  if (sub?.kind === 'cost') return <CostSheet t={t} me={me} e={null} own={null} startMode={sub.mode} onClose={onClose} />;
  if (sub?.kind === 'receipt') return <ReceiptSplit t={t} me={me} onClose={onClose} />;
  if (sub?.kind === 'ideas') return <IdeaPick t={t} day={sub.day} onClose={onClose} />;
  if (sub?.kind === 'pay') return <PaySheet t={t} me={me} onClose={onClose} />;
  if (sub?.kind === 'here') return <WhereAmI t={t} pos={pos} asIdea={tab !== 'places'} onSearch={() => setSub({ kind: 'place', near: here })} onClose={onClose} />;

  const row = (title, subline, onClick, icon = 'plus') => (
    <button key={title} className="card row" onClick={onClick} style={{ textAlign: 'left', gap: 12, padding: '11px 14px', cursor: 'pointer', width: '100%' }}>
      <span style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--soft)', display: 'grid', placeItems: 'center', flex: 'none' }}><Icon n={icon} size={18} /></span>
      <span className="grow"><span style={{ font: '600 15px var(--sans)' }}>{title}</span><br /><span className="s">{subline}</span></span>
      <span style={{ color: '#B7AC9C' }}>›</span>
    </button>
  );
  const wd = (d) => dayLabel(d, { weekday: 'long' });
  const freeLater = (() => {
    const t0 = suggestTime(t.items.filter((i) => i.day === now.day), now.min < 12 * 60 ? 'afternoon' : 'evening', 'explore');
    return t0;
  })();
  const here = pos ? { lat: pos.lat, lng: pos.lng } : null;
  const only = {
    today: [
      onTrip(now.day) && row('A plan for later today', freeLater ? `Free from about ${freeLater}` : 'Time, place, who’s going', () => setSub({ kind: 'plan', overrides: { day: now.day, ...(freeLater ? { start_time: freeLater } : {}) } }), 'plan'),
      row('Save where I am', 'Names the place you’re standing in', () => setSub({ kind: 'here' }), 'pin'),
      row('Log a cost now', 'Lunch, a taxi, anything you just paid for', () => setSub({ kind: 'cost' }), 'receipt'),
    ],
    plan: [
      row(dayHere ? `A plan on ${wd(dayHere)}` : 'A plan', 'Time, place, who’s going', () => setSub({ kind: 'plan', overrides: dayHere ? { day: dayHere } : {} }), 'plan'),
      dayHere && t.items.some((i) => !i.day) && row(`Put an idea on ${wd(dayHere)}`, `${t.items.filter((i) => !i.day).length} ideas waiting`, () => setSub({ kind: 'ideas', day: dayHere }), 'plan'),
    ],
    places: [
      row('Search for a place', 'By name, or paste a Google Maps link', () => setSub({ kind: 'place', near: t.trip.center_lat ? { lat: t.trip.center_lat, lng: t.trip.center_lng } : null }), 'search'),
      row('Save where I am', 'Names the place you’re standing in', () => setSub({ kind: 'here' }), 'pin'),
    ],
    wallet: [row('Type in a booking', 'A table, a show, a train, with its reference', () => setSub({ kind: 'plan', overrides: { status: 'booked', ...(dayHere ? { day: dayHere } : {}) } }), 'ticket')],
  }[tab]?.filter(Boolean) || [];

  const box = (
    <div className="col" style={{ gap: 12, padding: 14, borderRadius: 18, background: tint.bg, color: '#F3EEE6', transition: still() ? 'none' : 'background .35s ease' }}>
      <div role="radiogroup" aria-label="How it comes in" style={{ position: 'relative', display: 'flex', background: tint.inner, borderRadius: 13, padding: 3, transition: 'background .35s' }}>
        <span aria-hidden="true" style={{ position: 'absolute', top: 3, bottom: 3, left: 3, width: 'calc(50% - 3px)', borderRadius: 10, background: '#F3EEE6', transform: mode === 'plan' ? 'translateX(100%)' : 'none', transition: still() ? 'none' : 'transform .3s cubic-bezier(.2,.8,.2,1)' }} />
        {[['later', 'Save for later'], ['plan', 'Onto the plan']].map(([k, l]) => (
          <button key={k} role="radio" aria-checked={mode === k} onClick={() => setMode(k)} style={{ position: 'relative', flex: 1, height: 38, border: 0, background: 'transparent', font: '600 13.5px var(--sans)', color: mode === k ? 'var(--ink)' : '#B7AC9C', cursor: 'pointer', transition: 'color .25s' }}>{l}</button>
        ))}
      </div>
      <div key={mode} className="fade-in" style={{ font: '400 13px/1.3 var(--sans)', color: '#CFC6B8', textAlign: 'center' }}>
        {mode === 'plan' && dayHere ? `Read for its date; anything without one goes on ${wd(dayHere)}.` : tab === 'places' && mode === 'later' ? 'Saved to your guide, to plan with later.' : tint.line}
      </div>
      {drops.length > 0 && (
        <>
          <div className="row" style={{ gap: 10, overflowX: 'auto', scrollbarWidth: 'none', paddingTop: 6 }}>
            {drops.map((d, i) => (
              <button key={i} onClick={() => d.done && cycle(i)} aria-label={d.done ? `${TAG[d.kind][0]}. Tap to change` : 'Reading'} className="col drop-in" style={{ gap: 6, alignItems: 'center', width: 70, flex: 'none', border: 0, background: 'none', padding: 0, cursor: d.done ? 'pointer' : 'default', animationDelay: `${i * 60}ms` }}>
                <span style={{ position: 'relative', width: 64, height: 92, borderRadius: 10, background: d.url ? `center / cover url(${d.url})` : tint.inner, display: 'grid', placeItems: 'center', color: '#B7AC9C', font: '600 11px var(--sans)' }}>
                  {!d.url && (d.pdf ? 'PDF' : d.video ? 'Video' : '')}
                  {!d.done && <span className="shine" aria-hidden="true" />}
                  {d.done && <span className="pop" style={{ position: 'absolute', right: -5, top: -5, width: 20, height: 20, borderRadius: '50%', background: tint.acc, display: 'grid', placeItems: 'center' }}><Icon n="check" size={12} color="#1E1A16" w={2.6} /></span>}
                </span>
                {d.done ? <span className="pill fade-in" style={{ height: 20, fontSize: 10, background: TAG[d.kind][1], color: TAG[d.kind][2] }}>{TAG[d.kind][0]}</span> : <span style={{ font: '500 10.5px var(--sans)', color: '#B7AC9C' }}>reading…</span>}
              </button>
            ))}
          </div>
          <div style={{ height: 4, borderRadius: 2, background: tint.inner, overflow: 'hidden' }}><div style={{ width: `${(drops.filter((d) => d.done).length / drops.length) * 100}%`, height: '100%', background: tint.acc, transition: 'width .3s' }} /></div>
          <div className="between">
            <span style={{ font: '500 13px var(--sans)', color: '#CFC6B8' }}>{reading ? `${drops.filter((d) => d.done).length} of ${drops.length} read` : summary(counts)}</span>
            <button onClick={() => fileRef.current.click()} style={{ border: 0, background: 'none', font: '600 12.5px var(--sans)', color: tint.acc, cursor: 'pointer' }}>+ More</button>
          </div>
          <button disabled={reading} onClick={go1} style={{ height: 48, border: 0, borderRadius: 14, background: '#F3EEE6', color: 'var(--ink)', font: '600 14.5px var(--sans)', cursor: reading ? 'default' : 'pointer', opacity: reading ? 0.6 : 1 }}>
            {reading ? 'Reading…' : action(counts, landAs, dayHere, t.trip.city)}
          </button>
          {!reading && <div style={{ font: '400 11.5px var(--sans)', color: '#8C8274', textAlign: 'center' }}>{counts.ticket ? 'Tickets always go to Wallet and their day. ' : ''}{counts.receipt ? 'Receipts go to Split. ' : ''}Tap a picture to change what it is.</div>}
        </>
      )}
      {!drops.length && (link ? (
        <button onClick={() => setSub({ kind: 'link', link })} className="row" style={{ gap: 10, width: '100%', border: 0, borderRadius: 14, background: tint.inner, color: '#F3EEE6', padding: '10px 12px', textAlign: 'left', cursor: 'pointer' }}>
          <Icon n="link" size={16} color={tint.acc} />
          <span className="grow" style={{ minWidth: 0 }}><span style={{ font: '600 14px var(--sans)' }}>Link pasted</span><br /><span style={{ font: '400 12px var(--sans)', color: '#B7AC9C', display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{link}</span></span>
          <span className="pill" style={{ background: tint.acc, color: 'var(--ink)' }}>Add</span>
        </button>
      ) : (
        <>
          <button onClick={() => fileRef.current.click()} className="row" style={{ gap: 10, justifyContent: 'center', width: '100%', height: 48, border: 0, borderRadius: 14, background: '#F3EEE6', color: 'var(--ink)', font: '600 14.5px var(--sans)', cursor: 'pointer' }}>
            <Icon n="camera" size={20} color={tint.icon} /> Screenshots, photos or files
          </button>
          <div style={{ font: '400 11.5px var(--sans)', color: '#8C8274', textAlign: 'center' }}>or paste a link anywhere in Carnet</div>
        </>
      ))}
      <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf,.pdf" multiple hidden onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) take(f); }} />
    </div>
  );

  const ctx = { today: `Today · ${t.trip.name}`, plan: dayHere ? `Plan · ${dayLabel(dayHere, { weekday: 'long', day: 'numeric' })}` : `Plan · ${t.trip.name}`, places: `Places · ${t.trip.city || t.trip.name}`, wallet: `Wallet · ${t.trip.name}`, money: `Split · ${t.trip.name}` }[tab];
  const head = { today: 'Add', plan: dayHere ? `Add to ${wd(dayHere)}` : 'Add to the plan', places: 'Add a place', wallet: 'Add a ticket', money: 'Add a cost' }[tab] || 'Add';

  return (
    <Sheet onClose={onClose}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div><div className="k amber">{ctx}</div><div style={{ font: '400 30px/1.05 var(--serif)', marginTop: 2 }}>{head}</div></div>
        <button className="icon" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      {tab === 'money' && !splitDrop ? (
        <>
          <div className="col" style={{ gap: 8 }}>
            {row('Scan a receipt', 'Tap who had what; tip and VAT handled', () => setSub({ kind: 'receipt' }), 'receipt')}
            {row('Type a cost', 'Amount, who paid, split evenly or not', () => setSub({ kind: 'cost' }), 'plus')}
            {row('Each paid their own', 'Counts in the totals; nobody owes anybody', () => setSub({ kind: 'cost', mode: 'own' }), 'people')}
            {row('Record a payment', 'Someone paid someone back outside the app', () => setSub({ kind: 'pay' }), 'check')}
          </div>
          <div className="row" style={{ gap: 10, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <Icon n="camera" size={18} color="#6F665B" />
            <span className="grow" style={{ font: '500 13px/1.4 var(--sans)', color: '#4F473E' }}>Not a cost? Drop in a screenshot, reel or link for later or the plan.</span>
            <button className="btn sm ghost" onClick={() => setSplitDrop(true)}>Drop in</button>
          </div>
        </>
      ) : (
        <>
          {box}
          {only.length > 0 && !drops.length && <div className="col" style={{ gap: 8 }}>{only}</div>}
        </>
      )}
    </Sheet>
  );
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function summary(c) {
  return [c.places && `places from ${plural(c.places, 'screenshot', 'screenshots')}`, c.ticket && plural(c.ticket, 'ticket', 'tickets'), c.receipt && plural(c.receipt, 'receipt', 'receipts')].filter(Boolean).join(' · ');
}
function action(c, landAs, dayHere, city) {
  const parts = [];
  if (c.places) parts.push(landAs === 'saved' ? `Save to ${city || 'your'} guide` : /^\d{4}/.test(landAs) ? `Put places on ${dayLabel(landAs, { weekday: 'short' })}` : 'Keep places as ideas');
  if (c.ticket) parts.push(c.ticket === 1 ? 'add the ticket' : `add ${c.ticket} tickets`);
  if (c.receipt) parts.push(c.receipt === 1 ? 'split the receipt' : `split ${c.receipt} receipts`);
  const s = parts.join(' · ');
  return s ? s[0].toUpperCase() + s.slice(1) : 'Continue';
}

// Put one of the trip's ideas on a day, at a time that fits around what's there.
function IdeaPick({ t, day, onClose }) {
  const ideas = t.items.filter((i) => !i.day && i.visibility !== 'busy');
  const dayItems = t.items.filter((i) => i.day === day);
  const pickTime = (i) => { for (const c of colsFor(i) || TCOLS.map((x) => x.key)) { const tm = suggestTime(dayItems, c, i.category); if (tm) return tm; } return null; };
  return (
    <Sheet title={`Ideas for ${dayLabel(day, { weekday: 'long' })}`} onClose={onClose}>
      <div className="col" style={{ gap: 0 }}>
        {ideas.map((i) => {
          const tm = pickTime(i);
          return (
            <button key={i.id} className="li" style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }} onClick={() => { saveItem(t, i, { ...i, day, start_time: tm, status: i.status === 'idea' ? 'planned' : i.status }); toast(`${i.title} put on ${dayLabel(day, { weekday: 'long' })}${tm ? ' at ' + tm : ''}`, { label: 'See the day', go: { tab: 'plan' } }); onClose(); }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: cat(i.category).color, flex: 'none' }} />
              <span className="grow"><span className="n" style={{ fontSize: 16 }}>{i.title}</span><br /><span className="s">{tm ? `Fits at ${tm}` : 'No free slot that suits it; goes on the day without a time'}</span></span>
              <Icon n="plus" size={18} />
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// "Save where I am": the named places within about 80 m of you, closest first. One tap saves it
// (and, inside a trip, adds it as an idea). Not there? Search instead.
function WhereAmI({ t, pos, asIdea, onSearch, onClose }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!pos) return;
    api('/api/here', { lat: pos.lat.toFixed(5), lng: pos.lng.toFixed(5) }).then((r) => setList(r.places || [])).catch(() => setErr('Couldn’t look that up. You might be offline.'));
  }, [pos?.lat, pos?.lng]);
  const city = t.trip.city || '';
  function save(p) {
    const existing = t.places.find((x) => norm(x.name) === norm(p.name) && (x.lat == null || distM(x, p) < 150));
    const id = existing?.id || uid();
    if (!existing) upsert('places', { id, city, name: p.name, category: p.category, address: p.address, lat: p.lat, lng: p.lng, source: 'here', needs_check: false });
    if (asIdea && !t.items.some((i) => i.place_id === id)) upsert('items', { id: uid(), trip_id: t.trip.id, place_id: id, title: p.name, category: p.category, status: 'idea', visibility: 'shared', lat: p.lat, lng: p.lng, address: p.address });
    toast(asIdea ? `${p.name} added as an idea for ${t.trip.name}` : `${p.name} saved to your ${city} guide`, asIdea ? { label: 'Put on a day', go: { tab: 'plan' } } : { label: 'See it', go: { tab: 'places' } });
    onClose();
  }
  return (
    <Sheet title="Where are you?" onClose={onClose}>
      {!pos && <div className="s">Finding you… Allow location if your phone asks.</div>}
      {pos && !list && !err && <div className="s">Looking at what’s right here…</div>}
      {err && <div className="s">{err}</div>}
      {list && !list.length && <div className="s">Nothing with a name on the map right here.</div>}
      <div className="col" style={{ gap: 0 }}>
        {(list || []).map((p, i) => (
          <button key={p.name} className="li drop-in" onClick={() => save(p)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', animationDelay: `${i * 40}ms` }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: cat(p.category).color, flex: 'none' }} />
            <span className="grow"><span className="n" style={{ fontSize: 17 }}>{p.name}</span><br /><span className="s">{[cat(p.category).label, p.kind && p.kind !== p.category ? p.kind.replace(/_/g, ' ') : null, `${p.d} m`].filter(Boolean).join(' · ')}</span></span>
            {i === 0 && p.d <= 30 && <span className="pill">Probably this</span>}
          </button>
        ))}
      </div>
      <button className="btn ghost block" onClick={onSearch}>Not listed? Search by name</button>
    </Sheet>
  );
}
