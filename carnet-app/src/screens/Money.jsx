import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet, Seg, Icon, Avatar } from '../ui';
import { upsert, remove, uid } from '../lib/store';
import { simplify, pairwise, itemShares, ledgers } from '../lib/money';
import { toMinor, fromMinor, evenMinor, allocate, sharesValid, expenseFields, ownGroupOf, ownRows } from '../lib/minor';
import { splitInputs, checkTotal } from '../lib/receipt';
import { parseReceipt, believability } from '../lib/receipt';
import { loadImage, toCanvas, readReceipt, thumbBlob, uprightCopy, readWithPaddle } from '../lib/capture';
import { storeFile } from '../lib/files';
import { money, nameOf } from '../lib/util';
import { notify } from '../lib/push';
import { saveInspection } from '../lib/inspect';
import InspectPanel from './InspectPanel';
import { SPEND, spendOf, catOfCost, byCategory, byDay, dayOfCost, spendLine } from '../lib/spend';
import { useFlip } from '../lib/motion';
import { toast } from '../lib/toast';

export default function Money({ t, me }) {
  const { members, expenses, settlements, trip } = t;
  const cur = trip.currency || 'EUR';
  const [simp, setSimp] = useState(() => localStorage.getItem('carnet-simplify') !== 'no');
  const [add, setAdd] = useState(null);
  const [scan, setScan] = useState(false);
  // One ledger per currency (F5): a €10 debt and a £10 debt never cancel out.
  const books = useMemo(() => ledgers(expenses, settlements, cur).map((l) => ({
    ...l,
    transfers: (simp ? simplify(l.net) : pairwise(l.expenses, l.settlements)).map((x) => ({ ...x, currency: l.currency })),
    mine: l.expenses.reduce((a, e) => a + (+e.shares?.[me] || 0), 0),
  })), [expenses, settlements, cur, simp, me]);
  const head = books[0] || { currency: cur, total: 0, mine: 0 };
  const transfers = books.flatMap((l) => l.transfers);
  const name = (e) => (e === me ? 'You' : nameOf(members, e));
  // "Each paid their own" rows show as one line per bill.
  const listed = useMemo(() => {
    const out = [], groups = new Map();
    for (const e of expenses) {
      const g = ownGroupOf(e);
      if (!g) { out.push(e); continue; }
      let row = groups.get(g);
      if (!row) { row = { own: true, key: g, title: e.title, currency: e.currency, rows: [], amount: 0, mine: 0 }; groups.set(g, row); out.push(row); }
      row.rows.push(e);
      row.amount = Math.round((row.amount + (+e.amount || 0)) * 100) / 100;
      if (e.payer_email === me) row.mine = +e.amount || 0;
    }
    return out;
  }, [expenses, me]);

  // One tap, one settlement: a repeat tap on the same transfer while it saves does nothing.
  const paying = useRef(new Set());
  function markPaid(x) {
    const c = x.currency || cur;
    const key = `${x.from}|${x.to}|${c}|${toMinor(x.amount, c)}`;
    if (paying.current.has(key)) return;
    if (!confirm(`Mark ${money(x.amount, c)} from ${name(x.from)} to ${name(x.to)} as paid?`)) return;
    paying.current.add(key);
    setTimeout(() => paying.current.delete(key), 4000);
    const id = uid();
    upsert('settlements', { id, client_key: id, trip_id: trip.id, from_email: x.from, to_email: x.to, amount: x.amount,
      currency: c, amount_minor: toMinor(x.amount, c), schema_version: 2 });
  }

  // Costs, Breakdown or Settle up.
  const [tab, setTabS] = useState(() => localStorage.getItem('carnet.split.tab') || 'costs');
  const setTab = (v) => { setTabS(v); try { localStorage.setItem('carnet.split.tab', v); } catch {} };
  const [cat, setCat] = useState(null); // a category to show only
  const [more, setMore] = useState({}); // days opened past their first four
  const [sel, setSel] = useState(null); // a Set of ids while selecting
  const [pickFor, setPickFor] = useState(null); // costs to set a category on
  const [whose, setWhose] = useState(null); // breakdown: null = whole group, me = my share
  const listRef = useRef(null);
  useFlip(listRef);
  const catKey = (e) => catOfCost(e.own ? e.rows[0] : e, t.items || [], t.places || []).key;
  const shown = cat ? listed.filter((e) => catKey(e) === cat) : listed;
  // By day, newest first; each day its biggest four, then "Show more".
  const days = useMemo(() => {
    const m = new Map();
    for (const e of shown) { const d = dayOfCost(e.own ? e.rows[0] : e); if (!m.has(d)) m.set(d, []); m.get(d).push(e); }
    return [...m.entries()].sort((x, y) => y[0].localeCompare(x[0])).map(([day, rows]) => ({ day, rows: rows.sort((x, y) => (+y.amount || 0) - (+x.amount || 0)), total: Math.round(rows.reduce((s2, r) => s2 + (+r.amount || 0), 0) * 100) / 100 }));
  }, [shown]);
  const present = useMemo(() => byCategory(expenses.filter((e) => (e.currency || cur) === head.currency), t.items || [], null, t.places || []), [expenses, t.items]);
  const myOwe = transfers.filter((x) => x.from === me);
  const myOwed = transfers.filter((x) => x.to === me);
  const total = useCountUp(head.total);
  const mine = useCountUp(head.mine);
  const selRows = sel ? listed.filter((e) => sel.has(e.key || e.id)) : [];
  const flat = (rows) => rows.flatMap((e) => (e.own ? e.rows : [e]));
  const selTotal = Math.round(selRows.reduce((a, e) => a + (+e.amount || 0), 0) * 100) / 100;
  const selMine = Math.round(flat(selRows).reduce((a, e) => a + (e.own ? 0 : +e.shares?.[me] || 0), 0) * 100) / 100;
  const toggle = (k) => { const n = new Set(sel); n.has(k) ? n.delete(k) : n.add(k); setSel(n); };
  const setCategory = (rows, key) => { flat(rows).forEach((e) => upsert('expenses', { ...e, category: key })); setPickFor(null); setSel(null); };
  const dayName = (d) => (d === 'undated' ? 'No date' : new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }));

  const row = (e) => {
    const k = e.key || e.id;
    const c = spendOf(catKey(e));
    const picked = sel?.has(k);
    const tap = () => (sel ? toggle(k) : e.own ? setAdd({ own: e.rows }) : setAdd(e));
    return (
      <button key={k} data-flip={'cost-' + k} className="li" style={{ width: '100%', background: picked ? '#F1EBDF' : 'none', border: 0, textAlign: 'left', cursor: 'pointer', transition: 'background .2s' }} onClick={tap} aria-pressed={sel ? picked : undefined}>
        {sel && <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, flex: 'none', boxSizing: 'border-box', display: 'grid', placeItems: 'center', background: picked ? 'var(--ink)' : 'transparent', border: picked ? 0 : '2px solid #C9BFB0', transition: 'background .15s' }}>{picked && <Icon n="check" size={14} color="#fff" />}</span>}
        {e.own
          ? <span style={{ width: 26, height: 26, borderRadius: 13, background: '#E1F0E8', color: '#24563F', display: 'grid', placeItems: 'center', font: '600 11px var(--sans)', flex: 'none' }}>{e.rows.length}</span>
          : <Avatar name={nameOf(members, e.payer_email)} i={Math.max(0, members.findIndex((m) => m.email === e.payer_email))} size={26} />}
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="n" style={{ fontSize: 16 }}>{e.title}</div>
          <div className="row s" style={{ gap: 6, whiteSpace: 'nowrap', overflow: 'hidden' }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: c.color, flex: 'none' }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.label} · {e.own ? 'each paid their own' : `${name(e.payer_email)} paid · ${e.method || 'evenly'}`}</span></div>
        </div>
        <div style={{ textAlign: 'right' }}><div style={{ font: '600 13px var(--sans)' }}>{money(e.amount, e.currency)}</div><div className="s">you {money(e.own ? e.mine : e.shares?.[me] || 0, e.currency)}</div></div>
      </button>
    );
  };

  return (
    <div className="page" style={sel ? { paddingBottom: 190 } : undefined}>
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div><div className="k amber">{trip.name} · {members.length} of you</div><h1 className="h1">Expenses</h1></div>
        <div style={{ textAlign: 'right' }}><div style={{ font: '500 24px/1 var(--serif)' }}>{money(total, head.currency)}</div><div className="s">your share {money(mine, head.currency)}</div>
          {books.slice(1).map((l) => <div key={l.currency} className="s">+ {money(l.total, l.currency)} · yours {money(l.mine, l.currency)}</div>)}</div>
      </div>
      <div className="row">
        <button className="btn grow" onClick={() => setScan(true)}><Icon n="receipt" size={18} color="#F3EEE6" />Scan a receipt</button>
        <button className="btn ghost grow" onClick={() => setAdd({})}>+ Add a cost</button>
      </div>

      {tab !== 'settle' && (
        <button className="card dark between" onClick={() => setTab('settle')} style={{ border: 0, textAlign: 'left', cursor: 'pointer', width: '100%' }}>
          <span>
            <span className="k" style={{ color: 'var(--gold)' }}>To settle up</span><br />
            <span style={{ font: '500 14px var(--sans)', color: '#F3EEE6' }}>
              {myOwe.length ? <>You owe {myOwe.map((x) => `${name(x.to)} `)}<b style={{ font: '400 20px var(--serif)' }}>{money(myOwe.reduce((a, x) => a + x.amount, 0), myOwe[0].currency)}</b></>
                : myOwed.length ? <>You’re owed <b style={{ font: '400 20px var(--serif)' }}>{money(myOwed.reduce((a, x) => a + x.amount, 0), myOwed[0].currency)}</b></>
                : transfers.length ? 'You’re square' : expenses.length ? 'Everyone’s square' : 'Nothing to settle yet'}
            </span>
            {transfers.length - myOwe.length - myOwed.length > 0 && <><br /><span style={{ font: '400 12px var(--sans)', color: '#B7AC9C' }}>+ {transfers.length - myOwe.length - myOwed.length} more between the others</span></>}
          </span>
          {transfers.length > 0 && <span style={{ font: '600 13px var(--sans)', color: '#E7B65A', flex: 'none' }}>{myOwe.length ? 'Pay ›' : 'See ›'}</span>}
        </button>
      )}

      <Seg value={tab} onChange={(v) => { setTab(v); setSel(null); }} options={[['costs', 'Costs'], ['breakdown', 'Breakdown'], ['settle', 'Settle up']]} label="Split view" />

      {tab === 'settle' && (
        <div className="card dark col" style={{ gap: 10 }}>
          <div className="between">
            <span className="k" style={{ color: 'var(--gold)' }}>To settle up</span>
            <label className="row" style={{ font: '500 12px var(--sans)', color: '#E9E2D6', gap: 8, cursor: 'pointer' }}>
              Simplify
              <input type="checkbox" checked={simp} onChange={(e) => { setSimp(e.target.checked); localStorage.setItem('carnet-simplify', e.target.checked ? 'yes' : 'no'); }} style={{ width: 20, height: 20, accentColor: '#E2B36A' }} />
            </label>
          </div>
          {books.filter((l) => l.transfers.length).map((l) => (
            <div key={l.currency} className="col" style={{ gap: 8 }}>
              {books.length > 1 && <div className="s" style={{ color: '#B7AC9C' }}>In {l.currency}</div>}
              {l.transfers.map((x) => (
                <div key={`${x.from}>${x.to}`} data-flip={`pay-${x.from}-${x.to}`} className="row" style={{ background: '#2B2621', borderRadius: 12, padding: '8px 10px' }}>
                  <div className="grow" style={{ font: '500 13px var(--sans)' }}>{name(x.from)} → {name(x.to)}</div>
                  <div style={{ font: '500 18px var(--serif)' }}>{money(x.amount, x.currency)}</div>
                  <button className="btn sm" style={{ background: 'transparent', border: '1px solid #5A5148' }} onClick={() => markPaid(x)}>Paid</button>
                </div>
              ))}
            </div>
          ))}
          {!transfers.length && <div className="row" style={{ gap: 8, color: '#7FC2A0', font: '500 14px var(--sans)' }}>{expenses.length ? <><Icon n="check" size={18} color="#7FC2A0" />All square.</> : <span style={{ color: '#B7AC9C' }}>Nothing to settle yet.</span>}</div>}
          {transfers.length > 0 && <div className="s" style={{ color: '#B7AC9C' }}>{simp ? 'Fewest transfers — everyone still ends up exactly square.' : 'Who owes whom, netted pair by pair.'}{books.length > 1 ? ' Each currency is settled on its own, with no conversion.' : ''}</div>}
          {settlements.length > 0 && <div className="s" style={{ color: '#B7AC9C' }}>{settlements.length} payment{settlements.length > 1 ? 's' : ''} marked as paid.</div>}
        </div>
      )}

      {tab === 'breakdown' && <Breakdown t={t} me={me} head={head} expenses={expenses.filter((e) => (e.currency || cur) === head.currency)} whose={whose} setWhose={setWhose} cat={cat} setCat={setCat} row={row} listed={listed} catKey={catKey} />}

      {tab === 'costs' && (
        <>
          {present.length > 1 && (
            <div className="row" style={{ gap: 6, overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -20px', padding: '0 20px' }}>
              {[{ key: null, label: 'All' }, ...present].map((c) => (
                <button key={c.key || 'all'} className={'chip' + (cat === c.key ? ' on' : '')} onClick={() => setCat(c.key)} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {c.color && <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.color }} />}{c.label}
                </button>
              ))}
            </div>
          )}
          <div className="between">
            <span className="s">{shown.length} cost{shown.length === 1 ? '' : 's'}{cat ? ` · ${spendOf(cat).label}` : ''}</span>
            {listed.length > 0 && <button className="link" style={{ color: 'var(--amber)' }} onClick={() => setSel(sel ? null : new Set())}>{sel ? 'Done' : 'Select'}</button>}
          </div>
          <div ref={listRef} className="card" style={{ padding: '2px 14px' }}>
            {days.map(({ day, rows, total: dt }, k) => {
              const open = more[day] || rows.length <= 5;
              return (
                <div key={day} data-flip={'day-' + day} className="col" style={{ gap: 0 }}>
                  <div className="between" style={{ padding: '14px 0 4px', borderTop: k ? '2px solid var(--ink)' : 0, marginTop: k ? 6 : 0 }}>
                    <span style={{ font: '400 19px var(--serif)' }}>{dayName(day)}</span>
                    {sel ? <button className="link" style={{ color: 'var(--amber)', fontSize: 12.5 }} onClick={() => { const n = new Set(sel); rows.forEach((r) => n.add(r.key || r.id)); setSel(n); }}>Select day</button>
                      : <span className="s" style={{ fontWeight: 600 }}>{money(dt, rows[0]?.currency || cur)}</span>}
                  </div>
                  <div className="list">{(open ? rows : rows.slice(0, 4)).map(row)}</div>
                  {!open && <button onClick={() => setMore({ ...more, [day]: true })} style={{ height: 40, border: 0, borderRadius: 10, background: 'var(--soft)', font: '600 12.5px var(--sans)', color: '#4F473E', margin: '6px 0 10px', cursor: 'pointer' }}>Show {rows.length - 4} more from {dayName(day).split(' ')[0]}</button>}
                </div>
              );
            })}
            {!expenses.length && <div className="empty">Tickets, taxis, shop runs and dinners all go here.</div>}
          </div>
        </>
      )}
      <div className="s" style={{ textAlign: 'center', opacity: 0.5, fontSize: 12, marginTop: 24 }}>Version {__BUILD__} UTC</div>

      {sel && (
        <div className="col" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(86px + var(--safe-b))', zIndex: 20, gap: 10, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 18, padding: 14, boxShadow: '0 12px 30px -14px rgba(0,0,0,.5)', maxWidth: 560, margin: '0 auto' }}>
          <div className="between"><span style={{ font: '600 14px var(--sans)' }}>{selRows.length ? `${selRows.length} cost${selRows.length === 1 ? '' : 's'} · ${money(selTotal, head.currency)}` : 'Tap costs to select them'}</span>{selRows.length > 0 && <span style={{ font: '500 12.5px var(--sans)', color: '#CFC6B8' }}>your share {money(selMine, head.currency)}</span>}</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={!selRows.length} style={{ flex: 1, background: '#F3EEE6', color: 'var(--ink)' }} onClick={() => setPickFor(selRows)}>Set category</button>
            <button className="btn" disabled={!selRows.length} style={{ border: '1px solid #5A5148' }} onClick={() => { if (confirm(`Delete ${selRows.length} cost${selRows.length === 1 ? '' : 's'}?`)) { flat(selRows).forEach((e) => remove('expenses', e.id)); setSel(null); } }}>Delete</button>
          </div>
        </div>
      )}
      {pickFor && (
        <Sheet title={`Category for ${pickFor.length} cost${pickFor.length === 1 ? '' : 's'}`} onClose={() => setPickFor(null)}>
          <CatChips value={null} onPick={(k) => setCategory(pickFor, k)} />
        </Sheet>
      )}

      {add && <CostSheet t={t} me={me} e={add.id ? add : null} own={add.own || null} onClose={() => setAdd(null)} />}
      {scan && <ReceiptSplit t={t} me={me} onClose={() => setScan(false)} />}
    </div>
  );
}

// Someone paid someone back outside the app (cash, a bank transfer): record it so the balances move.
export function PaySheet({ t, me, onClose }) {
  const emails = t.members.map((m) => m.email.toLowerCase());
  const cur = (t.trip.currency || 'EUR').toUpperCase();
  // Start from what you owe the most, if anything.
  const net = useMemo(() => ledgers(t.expenses || [], t.settlements || [], cur).find((l) => l.currency === cur), [t.expenses, t.settlements]);
  const owe = net ? simplify(net.net).filter((x) => x.from === me).sort((a, b) => b.amount - a.amount)[0] : null;
  const [from, setFrom] = useState(me);
  const [to, setTo] = useState(owe?.to || emails.find((e) => e !== me) || '');
  const [amount, setAmount] = useState(owe ? String(owe.amount) : '');
  const [id] = useState(() => uid());
  const a = toMinor(amount, cur);
  const ok = from && to && from !== to && a > 0;
  const nm = (e) => (e === me ? 'You' : nameOf(t.members, e));
  function save() {
    upsert('settlements', { id, client_key: id, trip_id: t.trip.id, from_email: from, to_email: to, amount: fromMinor(a, cur), currency: cur, amount_minor: a, schema_version: 2 });
    toast(`${nm(from)} paid ${nm(to)} ${money(fromMinor(a, cur), cur)}`, { label: 'See balances', go: { tab: 'money' } });
    onClose();
  }
  return (
    <Sheet title="Record a payment" onClose={onClose}>
      <div className="s">Someone paid someone back outside the app. It counts towards settling up.</div>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="f grow">Who paid<select className="in" value={from} onChange={(e) => setFrom(e.target.value)}>{emails.map((e) => <option key={e} value={e}>{nm(e)}</option>)}</select></label>
        <span style={{ paddingBottom: 12 }}>→</span>
        <label className="f grow">To<select className="in" value={to} onChange={(e) => setTo(e.target.value)}>{emails.filter((e) => e !== from).map((e) => <option key={e} value={e}>{nm(e)}</option>)}</select></label>
      </div>
      <label className="f">Amount ({cur})<input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(',', '.'))} placeholder="0.00" /></label>
      {owe && from === me && to === owe.to && <div className="s">You owe {nm(owe.to)} {money(owe.amount, cur)} at the moment.</div>}
      <button className="btn block" disabled={!ok} onClick={save}>Record {ok ? money(fromMinor(a, cur), cur) : 'payment'}</button>
    </Sheet>
  );
}

// Numbers that count up to their new value (half a second), or jump for people who want less motion.
function useCountUp(v) {
  const [shown, setShown] = useState(v);
  const from = useRef(0);
  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(v); from.current = v; return; }
    const a = from.current, start = performance.now();
    let raf;
    const step = (now) => {
      const k = Math.min(1, (now - start) / 550);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(Math.round((a + (v - a) * e) * 100) / 100);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = v;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return shown;
}

export function CatChips({ value, onPick }) {
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      {SPEND.map((c) => (
        <button key={c.key} type="button" className={'chip' + (value === c.key ? ' on' : '')} onClick={() => onPick(c.key)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.color }} />{c.label}
        </button>
      ))}
    </div>
  );
}

// The ring: one arc per category, drawn round when it appears. Tap a slice (or a row) to show only it.
function Ring({ cats, total, sub, on, onPick, cur }) {
  const R = 86, W = 30, C = 2 * Math.PI * R;
  let at = 0;
  return (
    <svg role="img" aria-label={`Spending by category: ${cats.map((c) => `${c.label} ${Math.round((c.amount / (total || 1)) * 100)}%`).join(', ')}`} width="220" height="220" viewBox="0 0 220 220" style={{ display: 'block', margin: '0 auto' }}>
      <g transform="rotate(-90 110 110)">
        {cats.map((c, i) => {
          const len = (c.amount / (total || 1)) * C;
          const gap = cats.length > 1 ? Math.min(3, len / 3) : 0;
          const el = (
            <circle key={c.key} cx="110" cy="110" r={R} fill="none" stroke={c.color} strokeWidth={on === c.key ? W + 8 : W}
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-at} opacity={on && on !== c.key ? 0.22 : 1}
              style={{ cursor: 'pointer', transition: 'opacity .25s, stroke-width .25s', animation: `ringdraw .7s cubic-bezier(.2,.8,.2,1) ${i * 70}ms backwards` }}
              onClick={() => onPick(on === c.key ? null : c.key)} />
          );
          at += len;
          return el;
        })}
      </g>
      <text x="110" y="108" textAnchor="middle" style={{ font: '400 30px var(--serif)', fill: 'var(--ink)' }}>{money(on ? cats.find((c) => c.key === on)?.amount || 0 : total, cur).replace(/\.\d\d$/, '')}</text>
      <text x="110" y="130" textAnchor="middle" style={{ font: '400 11.5px var(--sans)', fill: 'var(--mute)' }}>{sub}</text>
    </svg>
  );
}

function Breakdown({ t, me, head, expenses, whose, setWhose, cat, setCat, row, listed, catKey }) {
  const items = t.items || [];
  const cats = byCategory(expenses, items, whose, t.places || []);
  const total = Math.round(cats.reduce((a, c) => a + c.amount, 0) * 100) / 100;
  const days = byDay(expenses, whose);
  const maxDay = Math.max(1, ...days.map((d) => d.amount));
  const topDay = days.reduce((a, d) => (!a || d.amount > a.amount ? d : a), null);
  const people = Math.max(1, t.members.length);
  const biggest = expenses.reduce((a, e) => (!a || +e.amount > +a.amount ? e : a), null);
  const picked = cat ? cats.find((c) => c.key === cat) : null;
  const pickedRows = cat ? listed.filter((e) => catKey(e) === cat) : [];
  const cur = head.currency;
  const wd = (d) => (d === 'undated' ? '–' : new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' }));
  if (!expenses.length) return <div className="empty">Add a few costs and the breakdown appears here.</div>;
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 6, justifyContent: 'center' }}>
        <button className={'chip' + (!whose ? ' on' : '')} onClick={() => setWhose(null)}>Whole group</button>
        <button className={'chip' + (whose ? ' on' : '')} onClick={() => setWhose(me)}>Just my share</button>
      </div>
      <Ring key={whose || 'all'} cur={cur} cats={cats} total={total} on={cat} onPick={setCat}
        sub={picked ? `${picked.label.toLowerCase()} · ${Math.round((picked.amount / total) * 100)}%` : `${whose ? 'your share' : 'whole group'} · ${days.length} day${days.length === 1 ? '' : 's'}`} />
      {!picked && <div style={{ font: '400 19px/1.3 var(--serif)', textAlign: 'center' }}>{spendLine(cats)}</div>}
      {picked ? (
        <div className="col" style={{ gap: 6 }}>
          <div className="between"><span className="row" style={{ gap: 8 }}><span style={{ width: 12, height: 12, borderRadius: '50%', background: picked.color }} /><span style={{ font: '400 24px var(--serif)' }}>{picked.label}</span></span><button className="chip" onClick={() => setCat(null)}>✕ All</button></div>
          <div className="s">{pickedRows.length} cost{pickedRows.length === 1 ? '' : 's'} · {money(picked.amount, cur)}{whose ? ' your share' : ''}</div>
          <div className="card" style={{ padding: '2px 14px' }}><div className="list">{pickedRows.sort((a, b) => (+b.amount || 0) - (+a.amount || 0)).map(row)}</div></div>
        </div>
      ) : (
        <div className="card" style={{ padding: '2px 14px' }}>
          <div className="list">
            {cats.map((c) => (
              <button key={c.key} className="li" onClick={() => setCat(c.key)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer' }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', background: c.color, flex: 'none' }} />
                <span className="grow" style={{ font: '500 14px var(--sans)' }}>{c.label}</span>
                <span className="s" style={{ width: 40, textAlign: 'right' }}>{Math.round((c.amount / total) * 100)}%</span>
                <span style={{ width: 90, textAlign: 'right', font: '600 14px var(--sans)' }}>{money(c.amount, cur)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {days.length > 1 && (
        <div className="card col" style={{ gap: 10 }}>
          <div className="k" style={{ color: 'var(--ink)' }}>By day</div>
          <div role="img" aria-label="Spending by day" style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 110 }}>
            {days.map((d, i) => (
              <div key={d.day} className="col" style={{ flex: 1, gap: 4, alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
                <div title={money(d.amount, cur)} style={{ width: '100%', maxWidth: 44, height: `${Math.max(4, (d.amount / maxDay) * 86)}%`, borderRadius: 6, background: d === topDay ? 'var(--ink)' : '#C9BFB0', transformOrigin: 'bottom', animation: `barup .5s cubic-bezier(.2,.8,.2,1) ${i * 50}ms backwards` }} />
                <span className="s" style={{ fontSize: 10.5 }}>{wd(d.day)}</span>
              </div>
            ))}
          </div>
          {topDay && <div className="s">{new Date(topDay.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long' })} was the big one: {money(topDay.amount, cur)}.</div>}
        </div>
      )}
      <div className="card col" style={{ gap: 0, padding: '2px 14px' }}>
        <div className="li"><span className="grow" style={{ font: '500 14px var(--sans)' }}>{whose ? 'You, per day' : 'Per person, per day'}</span><span style={{ font: '600 14px var(--sans)' }}>{money(Math.round((total / (whose ? 1 : people) / Math.max(1, days.length)) * 100) / 100, cur)}</span></div>
        {biggest && <div className="li"><span className="grow" style={{ font: '500 14px var(--sans)' }}>Biggest single cost</span><span style={{ font: '600 14px var(--sans)' }}>{biggest.title} · {money(biggest.amount, biggest.currency || cur)}</span></div>}
      </div>
      {head.currency && expenses.length && <div className="s" style={{ fontSize: 11.5 }}>Categories come from the plan and the cost’s name. Tap a cost to change one, or Select several on Costs.</div>}
    </div>
  );
}

export function CostSheet({ t, me, e: e0, own, onClose, startMode }) {
  const e = e0 || (own ? own[0] : null);
  const emails = t.members.map((m) => m.email.toLowerCase());
  // An edit keeps the cost's own currency (F6); a new cost uses the trip's.
  const cur = (e?.currency || t.trip.currency || 'EUR').toUpperCase();
  // The id is fixed when the sheet opens, so a double tap saves the same row twice, not two rows.
  const [id] = useState(() => e?.id || uid());
  const [title, setTitle] = useState(e?.title || '');
  const [amount, setAmount] = useState(own ? String(Math.round(own.reduce((a, r) => a + (+r.amount || 0), 0) * 100) / 100) : e?.amount ? String(e.amount) : '');
  const [payer, setPayer] = useState(e?.payer_email || me);
  // An even split stays even; anything else (custom, from a receipt, by %) opens as the
  // amounts it actually has, so saving a title change doesn't re-split it evenly (F4).
  const startShares = e ? e.shares_minor || Object.fromEntries(Object.entries(e.shares || {}).map(([k, v]) => [k, toMinor(v, cur)])) : null;
  const wasEven = !e || (() => {
    const ks = Object.keys(startShares);
    const even = evenMinor(e.amount_minor ?? toMinor(e.amount, cur), ks);
    return ks.length > 0 && ks.every((k) => even[k] === startShares[k]);
  })();
  const [mode, setMode] = useState(own ? 'own' : startMode || (wasEven ? 'evenly' : 'custom'));
  const [ownAmts, setOwnAmts] = useState(() => own ? Object.fromEntries(own.map((r) => [r.payer_email, String(r.amount)])) : {});
  const ownMinor = Object.fromEntries(Object.entries(ownAmts).map(([k, v]) => [k, toMinor(v, cur)]).filter(([, v]) => v > 0));
  const ownTotal = Object.values(ownMinor).reduce((a, b) => a + b, 0);
  const [who, setWho] = useState(e ? Object.keys(e.shares || {}) : emails);
  const [custom, setCustom] = useState(wasEven ? {} : Object.fromEntries(Object.entries(startShares).map(([k, v]) => [k, String(fromMinor(v, cur))])));
  const amtMinor = toMinor(amount, cur);
  const amt = fromMinor(amtMinor, cur);
  const customMinor = Object.fromEntries(Object.entries(custom).map(([k, v]) => [k, toMinor(v, cur)]).filter(([, v]) => v));
  const customSum = fromMinor(Object.values(customMinor).reduce((a, b) => a + b, 0), cur);
  // Custom shares must add up exactly, to the penny (F7).
  const ok = title.trim() && (mode === 'own' ? ownTotal > 0 : amtMinor > 0 && (mode === 'evenly' ? who.length > 0 : sharesValid(amtMinor, customMinor)));
  const changedSplit = !e || mode !== (wasEven ? 'evenly' : 'custom') || amtMinor !== (e.amount_minor ?? toMinor(e.amount, cur)) ||
    (mode === 'evenly' ? who.join() !== Object.keys(e.shares || {}).join() : JSON.stringify(customMinor) !== JSON.stringify(Object.fromEntries(Object.entries(startShares).filter(([, v]) => v))));
  const saving = useRef(false);
  // What it was for: chosen here, or worked out from the plan and the name.
  const [catPick, setCatPick] = useState(e?.category || null);
  const guess = catOfCost({ ...(e || {}), category: null, title }, t.items || [], t.places || []);
  const catNow = catPick || guess.key;

  function save() {
    if (saving.current) return;
    saving.current = true;
    if (mode === 'own') {
      const { rows, drop } = ownRows({ group: (own && ownGroupOf(own[0])) || id, existing: own || (e ? [e] : []), title: title.trim(), currency: cur, amounts: ownMinor, tripId: t.trip.id, newId: uid });
      rows.forEach((r) => upsert('expenses', catPick ? { ...r, category: catPick } : r));
      drop.forEach((x) => remove('expenses', x));
      if (!e) notify(t.trip.id, { title: `${nameOf(t.members, me)} added ${title.trim()}`, body: `${money(fromMinor(ownTotal, cur), cur)} · each paid their own`, tag: 'money' });
      onClose();
      return;
    }
    // Was "each paid their own", now split: the other people's rows go, this one carries the bill.
    if (own) own.filter((r) => r.id !== id).forEach((r) => remove('expenses', r.id));
    const sharesMinor = mode === 'evenly' ? evenMinor(amtMinor, who) : customMinor;
    const method = !changedSplit ? e.method : mode === 'evenly' ? (who.length === emails.length ? 'evenly' : who.map((x) => nameOf(t.members, x)).join(' + ')) : 'custom';
    if (!e) notify(t.trip.id, { title: `${nameOf(t.members, me)} added ${title.trim()}`, body: `${money(amt, cur)} · you owe ${money(fromMinor(sharesMinor[me] || 0, cur), cur)}`, tag: 'money' });
    upsert('expenses', {
      ...(e || {}), id, client_key: e?.client_key || id, trip_id: t.trip.id, title: title.trim(), payer_email: payer, method, receipt: own ? null : e?.receipt ?? null,
      ...(catPick ? { category: catPick } : {}),
      ...expenseFields({ amountMinor: amtMinor, sharesMinor, currency: cur, kind: e?.kind || 'expense', adjustments: changedSplit ? [] : e?.adjustments || [], validation: changedSplit ? 'manual' : e?.validation || 'manual' }),
    });
    onClose();
  }

  return (
    <Sheet title={e ? 'Edit cost' : 'Add a cost'} onClose={onClose}>
      <label className="f">What<input className="in" value={title} onChange={(x) => setTitle(x.target.value)} placeholder="Taxi home, club tickets…" /></label>
      {mode !== 'own' && <>
        <label className="f">Amount<input className="in" inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} placeholder="0.00" /></label>
        <label className="f">Paid by<select className="in" value={payer} onChange={(x) => setPayer(x.target.value)}>{t.members.map((m) => <option key={m.id} value={m.email.toLowerCase()}>{m.name || m.email}</option>)}</select></label>
      </>}
      <div className="col" style={{ gap: 6 }}>
        <span className="k">What for</span>
        <CatChips value={catNow} onPick={setCatPick} />
        {!catPick && title.trim() && <div className="s" style={{ fontSize: 12 }}>{guess.how === 'plan' ? 'Set from the plan.' : guess.how === 'name' ? 'Guessed from the name.' : 'A guess. Tap to change.'}</div>}
      </div>
      <Seg value={mode} onChange={setMode} options={[['evenly', 'Evenly'], ['custom', 'Custom'], ['own', 'Paid own']]} label="Split method" />
      {mode === 'own' ? (
        <div className="col">
          <div className="s">Everyone paid for their own. Put in what each person spent: it counts in the trip total and their spend, and nobody owes anybody.</div>
          {t.members.map((m) => {
            const k = m.email.toLowerCase();
            return <label key={m.id} className="row" style={{ font: '500 14px var(--sans)' }}><span className="grow">{k === me ? 'You' : m.name || m.email}</span><input className="in" style={{ width: 110 }} inputMode="decimal" value={ownAmts[k] || ''} onChange={(x) => setOwnAmts({ ...ownAmts, [k]: x.target.value })} placeholder="0.00" /></label>;
          })}
          <div className="s">Total {money(fromMinor(ownTotal, cur), cur)}</div>
        </div>
      ) : mode === 'evenly' ? (
        <div className="chips">
          {t.members.map((m) => {
            const k = m.email.toLowerCase();
            const on = who.includes(k);
            return <button key={m.id} className={'chip' + (on ? ' on' : '')} onClick={() => setWho(on ? who.filter((x) => x !== k) : [...who, k])}>{m.name || m.email}{on && amtMinor ? ' · ' + money(fromMinor(evenMinor(amtMinor, who)[k], cur), cur) : ''}</button>;
          })}
        </div>
      ) : (
        <div className="col">
          {t.members.map((m) => {
            const k = m.email.toLowerCase();
            return <label key={m.id} className="row" style={{ font: '500 14px var(--sans)' }}><span className="grow">{m.name || m.email}</span><input className="in" style={{ width: 110 }} inputMode="decimal" value={custom[k] || ''} onChange={(x) => setCustom({ ...custom, [k]: x.target.value })} placeholder="0.00" /></label>;
          })}
          <div className="s">{money(customSum, cur)} of {money(amt, cur)} assigned</div>
        </div>
      )}
      <button className="btn block" disabled={!ok} onClick={save}>{e ? 'Save' : 'Add cost'}</button>
      {e && <button className="btn ghost block" onClick={() => { if (confirm('Delete this cost?')) { (own || [e]).forEach((r) => remove('expenses', r.id)); onClose(); } }}>Delete</button>}
    </Sheet>
  );
}

// Photograph the bill → tap who had what → submit to trip expenses. Runs entirely on the phone.
export function ReceiptSplit({ t, me, onClose, file: givenFile }) {
  const [ownPaid, setOwnPaid] = useState(false);
  const fileRef = useRef();
  const emails = t.members.map((m) => m.email.toLowerCase());
  const tripCur = (t.trip.currency || 'EUR').toUpperCase();
  // The receipt's own currency when it prints one (a £ bill on a € trip stays in £).
  const [cur, setCur] = useState(tripCur);
  const [id] = useState(() => uid());
  const [busy, setBusy] = useState('');
  const [r, setR] = useState(null);
  const [adjustments, setAdjustments] = useState([]);
  const [lines, setLines] = useState([]);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState('item');
  const [tip, setTip] = useState(0);
  const [payer, setPayer] = useState(me);
  const [pct, setPct] = useState(() => Object.fromEntries(emails.map((e) => [e, Math.round(100 / emails.length)])));
  const [thumb, setThumb] = useState(null);
  const [inspect, setInspect] = useState(null);

  const startedRead = useRef(false);
  useEffect(() => { if (givenFile && !startedRead.current) { startedRead.current = true; read(givenFile); } }, []);
  async function read(file) {
    if (!file) return;
    setBusy('Reading the receipt on your phone…');
    try {
      const t0 = performance.now();
      const { img } = await loadImage(file);
      const photo = toCanvas(img, 2400);
      // Cut out the paper, turn it upright, even out the light, read it row by row.
      let res = await readReceipt(photo, setBusy);
      let parsed = parseReceipt(res.text);
      // Doesn't add up yet? A second reader (Paddle) reads the upright photo too, and the more
      // believable of the two readings is kept. Skipped if it can't load (first time with no signal).
      let second = null;
      if (!parsed.matchesTotal) {
        try {
          setBusy(typeof caches !== 'undefined' && !(await caches.match('/ocr/paddle/rec.onnx')) ? 'Getting the second reader ready (first time only, about 25 MB)…' : 'Second reader taking a look…');
          const t1 = performance.now();
          const text = await readWithPaddle(uprightCopy(res.src, res.angle), (m) => m.stage === 'progress' ? setBusy(`Second reader taking a look… ${Math.round((m.i / m.n) * 100)}%`) : setBusy('Second reader taking a look…'));
          const p2 = parseReceipt(text);
          second = { ms: Math.round(performance.now() - t1), text, parsed: p2, used: believability(p2) > believability(parsed) };
          if (second.used) { res = { ...res, text, corrections: [] }; parsed = p2; }
        } catch (e) { second = { error: e.message }; }
      }
      const log = { kind: 'receipt', totalMs: performance.now() - t0, size: [photo.width, photo.height], angle: res.angle, ocrConfidence: Math.round(res.conf), reader: second?.used ? 'paddle' : 'tesseract', text: res.text, parsed, second };
      saveInspection(log);
      setInspect(log);
      setThumb(await thumbBlob(photo, 900));
      setR(parsed);
      // A printed service amount is kept as its own line (F1); a printed % with no amount
      // pre-fills the tip; "service compris" → none.
      const start = splitInputs(parsed);
      // Only a total or amount paid read (a payment slip): start from it as one line.
      // Lines a closer look corrected (the text was fixed, so mark them here).
      for (const c of res.corrections || []) { const ln = start.lines.find((l) => l.name === c.name && Math.abs(l.price - c.to) < 0.005); if (ln) ln.corrected = { from: c.from, reason: c.reason }; }
      const startLines = start.lines.length ? start.lines : parsed.printedTotal ? [{ name: 'Total', price: parsed.printedTotal }] : [];
      setLines(startLines.map((l) => ({ ...l, who: [...emails] })));
      setAdjustments(start.adjustments);
      setTip(start.tipPct);
      // The shop's name: the first real-looking line, without reader debris around it ("i  CAFE JACKS").
      const clean = (x) => x.replace(/^(\S{1,2}\s+)+/, '').replace(/(\s+\S{1,3})+$/, '').trim();
      if (parsed.currency) setCur(parsed.currency);
      setTitle(res.text.split('\n').map(clean).find((x) => /\p{L}{4,}/u.test(x) && x.length < 40 && (x.match(/\p{L}/gu) || []).length / x.replace(/\s/g, '').length > 0.7) || 'Dinner');
      setBusy('');
    } catch (e) { setBusy('Couldn’t read that: ' + e.message); }
  }

  const sub = fromMinor(lines.reduce((a, l) => a + toMinor(l.price, cur), 0), cur);
  const adjMinor = adjustments.map((a) => ({ ...a, minor: toMinor(a.amount, cur) }));
  let result;
  if (mode === 'item') result = itemShares(lines.map((l) => ({ price: l.price, who: l.who })), tip, payer, cur, adjMinor).minor;
  else {
    const base = toMinor(sub, cur) + adjMinor.reduce((a, x) => a + x.minor, 0);
    const total = base + Math.round((base * tip) / 100);
    const weights = mode === 'even' ? Object.fromEntries(emails.map((e) => [e, 1])) : Object.fromEntries(emails.map((e) => [e, pct[e] || 0]));
    result = { shares: allocate(total, weights), total };
  }
  const shown = (m) => fromMinor(m || 0, cur);
  // Checked again on every edit (F3): fixing a misread line can turn a difference into a match.
  const check = r ? checkTotal(r.printedTotal != null ? toMinor(r.printedTotal, cur) : null, toMinor(sub, cur), adjMinor.reduce((a, x) => a + x.minor, 0), adjustments.length ? null : r.servicePct) : null;
  const unassigned = mode === 'item' && lines.some((l) => !l.who.length);

  // Locked from the first tap: the photo upload takes a moment and a second tap used to add the bill twice (F8).
  const [sending, setSending] = useState(false);
  async function submit() {
    if (sending) return;
    setSending(true);
    const path = thumb ? await storeFile(thumb, { tripId: t.trip.id }).catch(() => null) : null;
    notify(t.trip.id, { title: `${nameOf(t.members, me)} split ${title || 'the bill'}`, body: `${money(shown(result.total), cur)} · see your share`, tag: 'money' });
    // Typed in by hand: nothing to check against. Otherwise the check as it stands at submit.
    const validation = !r?.validation ? 'manual' : check.status;
    if (ownPaid) {
      // Everyone paid for what they had: each person's share becomes their own row, no debts.
      const { rows } = ownRows({ group: id, title: title || 'Dinner', currency: cur, amounts: result.shares, tripId: t.trip.id, newId: uid,
        extra: { receipt_path: path }, firstExtra: { receipt: { lines, tip, adjustments, serviceIncluded: r?.serviceIncluded } } });
      rows.forEach((x) => upsert('expenses', x));
      onClose();
      return;
    }
    upsert('expenses', {
      id, client_key: id, trip_id: t.trip.id, title: title || 'Dinner', payer_email: payer,
      method: { item: 'per item, from receipt', even: 'evenly, from receipt', pct: 'by %, from receipt' }[mode],
      ...expenseFields({ amountMinor: result.total, sharesMinor: result.shares, currency: cur, adjustments: adjMinor.map(({ kind, label, minor }) => ({ kind, label, amount_minor: minor })), validation }),
      receipt: { lines, tip, adjustments, serviceIncluded: r?.serviceIncluded }, receipt_path: path,
    });
    onClose();
  }

  return (
    <Sheet full onClose={onClose}>
      <div className="between"><button className="link" style={{ textDecoration: 'none' }} onClick={onClose}>Close</button><span className="k amber">Split the bill</span><span style={{ width: 40 }} /></div>
      {!r ? (
        <>
          <h1 className="h1" style={{ fontSize: 30 }}>Photograph the bill</h1>
          <button className="btn block" onClick={() => fileRef.current.click()}><Icon n="camera" color="#F3EEE6" size={18} />Take or choose a photo</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => read(e.target.files[0])} />
          <div className="s">Read on your phone — works with no signal. Flat, well-lit and the whole receipt in frame works best.</div>
          <button className="btn ghost block" onClick={() => { setR({ lines: [], serviceIncluded: false }); setLines([{ name: '', price: '', who: [...emails] }]); }}>Type the items in instead</button>
          {busy && <div className="s">{busy}</div>}
        </>
      ) : (
        <>
          <input className="in" value={title} onChange={(e) => setTitle(e.target.value)} style={{ font: '400 26px var(--serif)', border: 0, background: 'transparent', padding: 0 }} aria-label="Name for this bill" placeholder="Name this bill" />
          {!ownPaid && <label className="f">Paid by<select className="in" value={payer} onChange={(e) => setPayer(e.target.value)}>{t.members.map((m) => <option key={m.id} value={m.email.toLowerCase()}>{m.name || m.email}</option>)}</select></label>}
          <label className="row" style={{ justifyContent: 'space-between', font: '500 14px var(--sans)' }}>Everyone paid their own
            <input type="checkbox" checked={ownPaid} onChange={(e) => setOwnPaid(e.target.checked)} style={{ width: 22, height: 22, accentColor: '#1E1A16' }} />
          </label>
          {ownPaid && <div className="s">Each person's share is what they paid. It counts in the total and their spend, and nobody owes anybody.</div>}
          {cur !== tripCur && <div className="s">This bill is in {cur}; the trip uses {tripCur}. It’s kept in {cur} and settled separately. <button className="link" onClick={() => setCur(tripCur)}>Use {tripCur} instead</button></div>}
          <Seg value={mode} onChange={setMode} options={[['item', 'Per item'], ['even', 'Evenly'], ['pct', 'By %']]} label="Split method" />
          <div className="card" style={{ padding: '2px 12px' }}>
            <div className="list">
              {lines.map((l, i) => (
                <div key={i} className="row" style={{ padding: '7px 0', flexWrap: 'wrap', gap: 6 }}>
                  <input className="in grow" style={{ height: 36, font: '500 15px var(--serif)', border: 0, padding: 0, background: 'transparent', minWidth: 120 }} value={l.name} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Item" />
                  {l.corrected && <span className="s" style={{ whiteSpace: 'nowrap', color: 'var(--gold)' }} title={`Read as ${money(l.corrected.from, cur)}; changed by ${l.corrected.reason} so the lines match the receipt’s total`}>was {money(l.corrected.from, cur)} · fixed to match the total</span>}
                  {(l.quantity > 1 || l.unitPrice) && <span className="s" style={{ whiteSpace: 'nowrap' }}>{l.quantity > 1 ? `${l.quantity} × ` : ''}{l.unitPrice ? money(l.unitPrice, cur) : ''}</span>}
                  {mode === 'item' && (
                    <div className="row" style={{ gap: 4 }}>
                      {t.members.map((m, k) => {
                        const em = m.email.toLowerCase();
                        const on = l.who.includes(em);
                        return (
                          <button key={m.id} aria-label={(on ? 'Remove ' : 'Add ') + (m.name || m.email)} onClick={() => setLines(lines.map((x, j) => (j === i ? { ...x, who: on ? x.who.filter((w) => w !== em) : [...x.who, em] } : x)))}
                            style={{ width: 30, height: 30, borderRadius: '50%', font: '600 11px var(--sans)', cursor: 'pointer', ...(on ? { background: ['#1E1A16', '#2F6B57', '#8E3A5C', '#4A3F9C', '#8A5A14', '#2E5C8A'][k % 6], color: '#fff', border: 0 } : { background: 'transparent', color: '#8A8074', border: '1px dashed #CFC5B6' }) }}>
                            {(m.name || m.email)[0].toUpperCase()}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <input className="in" inputMode="decimal" style={{ width: 74, height: 36, textAlign: 'right' }} value={l.price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(',', '.') } : x)))} />
                </div>
              ))}
            </div>
            <button className="link" onClick={() => setLines([...lines, { name: '', price: '', who: [...emails] }])}>+ Add a line</button>
          </div>
          {adjustments.map((a, i) => (
            <div key={i} className="between">
              <div><div style={{ font: '500 13px var(--sans)' }}>{a.kind === 'discount' ? a.label || 'Discount' : `${a.label || 'Service'} on the bill`}</div><div className="s">{a.kind === 'discount' ? 'Taken off in proportion to what each had' : 'Shared in proportion to what each had'}</div></div>
              <div className="row" style={{ gap: 6 }}>
                <input className="in" inputMode="decimal" style={{ width: 74, height: 36, textAlign: 'right' }} value={a.amount} onChange={(e) => setAdjustments(adjustments.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(',', '.') } : x)))} aria-label="Service amount" />
                <button className="link" onClick={() => setAdjustments(adjustments.filter((_, j) => j !== i))}>Remove</button>
              </div>
            </div>
          ))}
          {mode === 'pct' && (
            <div className="col">
              {t.members.map((m) => {
                const em = m.email.toLowerCase();
                return <label key={m.id} className="row" style={{ font: '500 14px var(--sans)' }}><span className="grow">{m.name || m.email}</span><input className="in" style={{ width: 80 }} inputMode="numeric" value={pct[em] ?? 0} onChange={(e) => setPct({ ...pct, [em]: +e.target.value || 0 })} />%</label>;
              })}
            </div>
          )}
          <div className="between">
            <div>
              <div style={{ font: '500 13px var(--sans)' }}>{r.serviceIncluded ? 'Service compris' : r.servicePct ? `Service ${r.servicePct}% on the bill` : 'Tip'}</div>
              <div className="s">{r.serviceIncluded ? 'Already in the prices. Tip on top?' : 'Shared in proportion to what each had'}</div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              {[0, 5, 10, 12.5].map((x) => <button key={x} className={'chip' + (tip === x ? ' on' : '')} style={{ padding: '7px 9px', fontSize: 12 }} onClick={() => setTip(x)}>{x ? x + '%' : 'None'}</button>)}
            </div>
          </div>
          {r.validation && check.status === 'difference' && <div className="card dashed s">The receipt’s total says {money(r.printedTotal, cur)}; the lines and service come to {money(r.printedTotal - shown(check.diff), cur)}, {money(Math.abs(shown(check.diff)), cur)} {check.diff > 0 ? 'short' : 'over'}. Check for a missed or misread line — nobody’s share absorbs the gap.</div>}
          {r.validation && check.status === 'reconciled' && r.lines?.length > 0 && <div className="s">✓ Adds up to the receipt’s total of {money(r.printedTotal, cur)}.</div>}
          {r.validation && !r.lines?.length && (r.printedTotal
            ? <div className="card dashed s">Only the total ({money(r.printedTotal, cur)}) could be read, no item lines. It’s added as one line: split it evenly, or add the items yourself.</div>
            : <div className="card dashed s">{r.anyMoney === false ? 'This doesn’t look like a bill: there are no prices on it.' : 'Couldn’t pick out any prices. A straight, flat photo of the paper receipt works best — or add the lines yourself.'}</div>)}
          {r.validation && check.status === 'unverified' && r.lines?.length > 0 && <div className="card dashed s">No total found on the receipt, so these lines couldn’t be checked against it. Worth a quick look.</div>}
          <div className="card dark col">
            <div className="between"><span className="k" style={{ color: 'var(--gold)' }}>Total {money(shown(result.total), cur)}</span>{tip ? <span className="s" style={{ color: '#B7AC9C' }}>incl. {tip}% tip</span> : null}</div>
            <div className="row wrap">
              {t.members.map((m) => (
                <div key={m.id} style={{ flex: '1 1 90px', background: '#2B2621', borderRadius: 12, padding: '8px 10px' }}>
                  <div className="s" style={{ color: '#B7AC9C' }}>{m.name || m.email}</div>
                  <div style={{ font: '500 19px var(--serif)' }}>{money(shown(result.shares[m.email.toLowerCase()]), cur)}</div>
                </div>
              ))}
            </div>
            <button className="btn gold block" disabled={unassigned || !result.total || sending} onClick={submit}>{unassigned ? 'Give every line a name first' : sending ? 'Adding…' : 'Submit to trip expenses →'}</button>
          </div>
          <InspectPanel data={inspect} />
        </>
      )}
    </Sheet>
  );
}
