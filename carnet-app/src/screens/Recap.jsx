// "Your Paris": the trip once it's over. Photos of where you went, a sentence of what you did
// (in the words people use: three restaurants, two bars, a show), where on the map, the ones you
// loved, and what's left for next time.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Sheet } from '../ui';
import { cat, dayLabel, tripNow } from '../lib/util';
import { planSpot } from '../lib/near';
import { useAllRatings, mineOf, rate } from '../lib/ratings';
import { tally, tallySentence, whereLine, nightMin } from '../lib/tripGrid';
import { PlacePhoto } from './Places';
import { saveItem } from './TripView';

maplibregl.setWorkerUrl(new URL(mapWorkerUrl, location.href).href);
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const OK_KEY = 'carnet.recap.ok';
const okSet = () => { try { return new Set(JSON.parse(localStorage.getItem(OK_KEY) || '[]')); } catch { return new Set(); } };

export default function Recap({ t, me, days, onClose }) {
  const ratings = useAllRatings();
  const now = tripNow();
  const [ok, setOk] = useState(okSet);
  const placeOf = (i) => (i.place_id ? t.places.find((p) => p.id === i.place_id) : null);
  // What happened: plans on a day that's been, not travel or admin, not someone's busy time.
  const done = t.items
    .filter((i) => i.day && i.day <= now.day && i.category !== 'other' && i.visibility !== 'busy')
    .sort((a, b) => (a.day + (a.start_time || '')).localeCompare(b.day + (b.start_time || '')));
  const rows = tally(done);
  const sentence = tallySentence(rows);
  const where = whereLine(done.map((i) => ({ ...i, address: i.address || placeOf(i)?.address })), t.trip.city);
  const loved = [];
  for (const i of done) {
    const p = placeOf(i);
    if (!p || loved.some((x) => x.p.id === p.id)) continue;
    const list = ratings.get(p.id) || [];
    const mine = mineOf(list);
    if (mine ? mine.vote > 0 : list.some((r) => r.vote > 0)) loved.push({ p, i });
  }
  // Photos: the ones you loved first, then anywhere with a photo.
  const withPhoto = [...loved.map((x) => x.p), ...done.map(placeOf)].filter((p, k, a) => p && (p.photo_url || p.photo_path) && a.findIndex((x) => x?.id === p.id) === k).slice(0, 3);
  // Not ticked off: places you haven't said you went to.
  const unsure = done.filter((i) => { const p = placeOf(i); if (!p || ok.has(i.id)) return false; const mine = mineOf(ratings.get(p.id) || []); return !mine?.visited; });
  const ask = unsure[0];
  const markOk = (ids) => { const s = new Set(ok); ids.forEach((x) => s.add(x)); setOk(s); try { localStorage.setItem(OK_KEY, JSON.stringify([...s].slice(-500))); } catch {} };
  const yes = (i) => { const p = placeOf(i); if (p) rate(p, ratings.get(p.id) || [], { visited: true }, t.trip.id); markOk([i.id]); };
  // Didn't happen: back to the list, for next time.
  const didnt = (i) => { saveItem(t, i, { ...i, day: null, start_time: null, end_time: null, status: 'idea' }); markOk([i.id]); };
  const left = t.items.filter((i) => !i.day && i.visibility !== 'busy');
  const name = t.trip.city || t.trip.name;
  const share = async () => {
    const text = [`My ${name}, ${dayLabel(days[0], { day: 'numeric', month: 'long' })}–${dayLabel(days[days.length - 1], { day: 'numeric', month: 'long' })}.`, sentence, where, loved.length ? `Loved: ${loved.map((x) => x.p.name).join(', ')}.` : ''].filter(Boolean).join(' ');
    try { if (navigator.share) await navigator.share({ title: `My ${name}`, text }); else await navigator.clipboard.writeText(text); } catch {}
  };

  return (
    <Sheet full onClose={onClose}>
      <div className="between">
        <button className="link" style={{ color: '#8A5A14', font: '600 14px var(--sans)' }} onClick={onClose}>‹ Plan</button>
        <button className="btn sm" onClick={share}>Share</button>
      </div>

      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: withPhoto.length > 1 ? '1.35fr 1fr' : '1fr', gridTemplateRows: withPhoto.length ? '150px 150px' : '120px', gap: 5, borderRadius: 20, overflow: 'hidden', background: 'var(--ink)', flex: 'none' }}>
        {withPhoto.map((p, k) => <PlacePhoto key={p.id} p={p} size={undefined} style={{ width: '100%', height: '100%', borderRadius: 0, objectFit: 'cover', gridRow: k === 0 || withPhoto.length === 2 ? '1 / 3' : undefined }} />)}
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(20,16,12,.6) 0%, rgba(20,16,12,0) 50%)' }} />
        <div style={{ position: 'absolute', left: 16, top: 14, color: '#fff' }}>
          <div className="k" style={{ color: '#F1E3C8' }}>{dayLabel(days[0], { day: 'numeric' })}–{dayLabel(days[days.length - 1], { day: 'numeric', month: 'long' })}</div>
          <div style={{ font: '400 44px/1 var(--serif)', marginTop: 4 }}>Your {name}</div>
        </div>
      </div>

      {sentence && <div style={{ font: '400 25px/1.22 var(--serif)' }}>{sentence}</div>}

      <RecapMap t={t} done={done} days={days} loved={new Set(loved.map((x) => x.p.id))} where={where} />

      {rows.length > 0 && (
        <div className="col" style={{ gap: 0 }}>
          {rows.map((r) => (
            <div key={r.kind} style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: 12, alignItems: 'baseline', padding: '11px 0', borderTop: '1px solid var(--soft)' }}>
              <b style={{ font: '400 40px/1 var(--serif)' }}>{r.n}</b>
              <div>
                <div className="row" style={{ gap: 7, font: '600 15px var(--sans)' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: cat(done.find((i) => r.names.includes(i.title))?.category).color }} />{r.word}</div>
                <div className="s" style={{ marginTop: 3 }}>{r.names.join(', ')}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {loved.length > 0 && (
        <div className="col" style={{ gap: 10 }}>
          <div className="k" style={{ color: 'var(--ink)' }}>The ones you loved</div>
          <div className="row hscroll" style={{ gap: 10, alignItems: 'flex-start' }}>
            {loved.map(({ p, i }) => (
              <div key={p.id} className="col" style={{ width: 132, flex: 'none', gap: 6 }}>
                <PlacePhoto p={p} size={undefined} style={{ width: 132, height: 150, borderRadius: 14, objectFit: 'cover' }} />
                <div style={{ font: '400 17px/1.1 var(--serif)' }}>{p.name}</div>
                <div className="s" style={{ fontSize: 11.5 }}>{dayLabel(i.day, { weekday: 'short' })} {partWord(i.start_time)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {ask && (
        <div className="col" style={{ gap: 8, background: 'var(--card)', border: '1px solid #E2DACC', borderRadius: 14, padding: '10px 12px' }}>
          <div className="row" style={{ gap: 10 }}>
            <div className="grow" style={{ font: '500 13px/1.35 var(--sans)' }}>Did {ask.title} happen? <span className="s" style={{ fontSize: 12 }}>{dayLabel(ask.day, { weekday: 'short' })} {partWord(ask.start_time)}</span></div>
            <button className="btn sm" style={{ background: '#2F7A55' }} onClick={() => yes(ask)}>Yes</button>
            <button className="btn sm ghost" onClick={() => didnt(ask)}>Didn’t</button>
          </div>
          {unsure.length > 1 && <button className="link" style={{ alignSelf: 'flex-start', color: '#8A5A14', fontSize: 12.5 }} onClick={() => unsure.forEach(yes)}>{unsure.length - 1} more to check · they all happened</button>}
        </div>
      )}

      {left.length > 0 && (
        <div className="col" style={{ gap: 8, background: 'var(--ink)', color: '#F3EEE6', borderRadius: 18, padding: 16 }}>
          <div style={{ font: '400 22px/1.2 var(--serif)' }}>Next time in {name}</div>
          <div style={{ font: '400 13px/1.4 var(--sans)', color: '#CFC6B8' }}>{left.length} place{left.length === 1 ? '' : 's'} you didn’t get to{left.length > 1 ? `, including ${left.slice(0, 3).map((i) => i.title).join(', ')}` : `: ${left[0].title}`}. They stay on your list for the next trip here.</div>
        </div>
      )}

      <button className="btn ghost" style={{ marginBottom: 'calc(20px + var(--safe-b))' }} onClick={share}>Share</button>
    </Sheet>
  );
}

const partWord = (time) => { const m = nightMin(time); return m == null ? '' : m < 12 * 60 ? 'morning' : m < 15 * 60 ? 'lunch' : m < 18 * 60 ? 'afternoon' : m < 22.5 * 60 ? 'evening' : 'night'; };

// Where you went: a dot per place in its colour, a gold ring on favourites, each day's route.
function RecapMap({ t, done, days, loved, where }) {
  const box = useRef(null);
  const map = useRef(null);
  const [day, setDay] = useState(null);
  const pts = useMemo(() => done.map((i) => ({ i, s: planSpot(i, t.places) })).filter((x) => x.s), [done.length]);
  const data = (d) => {
    const list = d ? pts.filter((x) => x.i.day === d) : pts;
    const lines = days.filter((x) => !d || x === d).map((x) => list.filter((p) => p.i.day === x).map((p) => [p.s.lng, p.s.lat])).filter((l) => l.length > 1);
    return {
      dots: { type: 'FeatureCollection', features: list.map(({ i, s }) => ({ type: 'Feature', properties: { c: cat(i.category).color, fav: loved.has(i.place_id) ? 1 : 0 }, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } })) },
      route: { type: 'FeatureCollection', features: lines.map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })) },
      list,
    };
  };
  const frame = (list, animate) => {
    if (!map.current || !list.length) return;
    const lngs = list.map((p) => p.s.lng), lats = list.map((p) => p.s.lat);
    map.current.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 36, maxZoom: 15, duration: animate ? 500 : 0 });
  };
  useEffect(() => {
    if (!box.current || !pts.length) return;
    const m = new maplibregl.Map({ container: box.current, style: STYLE, center: [pts[0].s.lng, pts[0].s.lat], zoom: 12, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, cooperativeGestures: true });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    frame(pts, false);
    m.on('load', () => {
      for (const l of m.getStyle().layers) {
        try {
          if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', '#EFE8DC');
          if (/water/.test(l.id) && l.type === 'fill') m.setPaintProperty(l.id, 'fill-color', '#C9D7D4');
          if (/park|landuse_park|wood|grass/.test(l.id) && l.type === 'fill') m.setPaintProperty(l.id, 'fill-color', '#DDE6D3');
        } catch {}
      }
      const d = data(null);
      m.addSource('route', { type: 'geojson', data: d.route });
      m.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4F473E', 'line-width': 1.6, 'line-opacity': 0.55, 'line-dasharray': [2, 2.5] } });
      m.addSource('dots', { type: 'geojson', data: d.dots });
      m.addLayer({ id: 'dots', type: 'circle', source: 'dots', paint: { 'circle-radius': ['case', ['==', ['get', 'fav'], 1], 8, 6.5], 'circle-color': ['get', 'c'], 'circle-stroke-width': ['case', ['==', ['get', 'fav'], 1], 3, 2], 'circle-stroke-color': ['case', ['==', ['get', 'fav'], 1], '#E7B65A', '#FAF8F3'] } });
    });
    return () => m.remove();
  }, [pts.length]);
  useEffect(() => {
    const m = map.current;
    if (!m || !m.getSource('dots')) return;
    const d = data(day);
    m.getSource('dots').setData(d.dots);
    m.getSource('route').setData(d.route);
    frame(d.list.length ? d.list : pts, true);
  }, [day]);
  if (!pts.length) return null;
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 18, overflow: 'hidden', flex: 'none' }}>
      <div ref={box} role="img" aria-label={`Map of the ${pts.length} places you went`} style={{ height: 300, isolation: 'isolate', zIndex: 0 }} />
      <div className="col" style={{ padding: '12px 14px 14px', gap: 10 }}>
        {where && <div style={{ font: '500 14px/1.4 var(--sans)' }}>{where}</div>}
        <div className="row" style={{ gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
          {[null, ...days].map((d) => (
            <button key={d || 'all'} aria-pressed={day === d} onClick={() => setDay(d)} style={{ flex: 'none', height: 34, borderRadius: 17, padding: '0 12px', font: '600 12px var(--sans)', cursor: 'pointer', border: '1px solid ' + (day === d ? 'var(--ink)' : '#E2DACC'), background: day === d ? 'var(--ink)' : 'transparent', color: day === d ? '#F3EEE6' : '#4F473E' }}>{d ? dayLabel(d, { weekday: 'short' }) : 'All'}</button>
          ))}
        </div>
        <div className="s" style={{ fontSize: 11.5 }}>{loved.size ? 'Gold rings are the ones you loved. ' : ''}Tap a day to see just its route.</div>
      </div>
    </div>
  );
}
