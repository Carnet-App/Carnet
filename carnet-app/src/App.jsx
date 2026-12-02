import { useEffect, useState, lazy, Suspense } from 'react';
import { supabase } from './lib/supabase';
import { loadLocal, startSync, useStore, retryNow, getState, patch } from './lib/store';
import { googleFill } from './lib/googleFill';
import { locatePlans } from './lib/locatePlans';
import { factsFill } from './lib/factsFill';
import { setNear } from './lib/near';
import { stayFor, todayISO } from './lib/util';
import { TabBar, Icon } from './ui';
import Login from './screens/Login';
import Home from './screens/Home';
import Today from './screens/Today';
import Plan from './screens/Plan';
import Places from './screens/Places';
import Wallet from './screens/Wallet';
import Money from './screens/Money';
import Crew from './screens/Crew';
const MapView = lazy(() => import('./screens/MapView'));
const Recap = lazy(() => import('./screens/Recap'));
import Menu from './screens/Menu';
import AddSheet, { AddFab, Toaster } from './screens/Add';
import Stay from './screens/Stay';
import TestMode from './screens/TestMode';
import { testMode, clearTest } from './lib/clock';
import { daysBetween } from './lib/util';
import { useTrip } from './lib/hooks';
import { recoverOwnProposals } from './lib/proposals';
import { setMe } from './lib/me';

const saved = (() => { try { return JSON.parse(localStorage.getItem('carnet-route')) || {}; } catch { return {}; } })();

export default function App() {
  const [session, setSession] = useState(undefined);
  const [route, setRoute] = useState({ view: 'home', tab: 'today', ...saved, overlay: null });
  const online = useStore((s) => s.online);
  const pending = useStore((s) => s.outbox.length);
  const failed = useStore((s) => s.failed);

  useEffect(() => {
    loadLocal();
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (session) startSync(); }, [session?.user?.id]);
  useEffect(() => {
    const { overlay, ...keep } = route;
    localStorage.setItem('carnet-route', JSON.stringify(keep));
  }, [route]);

  const go = (r) => setRoute((x) => ({ ...x, overlay: null, ...r }));
  setMe(session);
  const me = session?.user?.email?.toLowerCase();

  if (session === undefined) return <div className="app" />;
  if (!session) return <Login />;

  const status = failed.length
    ? `${failed.length} change${failed.length > 1 ? 's' : ''} not saved to the server — kept on this phone`
    : !online ? `Offline${pending ? ` · ${pending} waiting to sync` : ''}` : pending ? `Syncing ${pending}…` : null;

  return (
    <div className="app">
      {testMode() && <button className="status" onClick={clearTest} style={{ background: '#E7B65A', color: '#3D2A08', border: 0, cursor: 'pointer', font: '600 12px var(--sans)', top: 'auto', bottom: 'calc(92px + var(--safe-b))', whiteSpace: 'nowrap', maxWidth: '92vw', overflow: 'hidden', textOverflow: 'ellipsis' }}>Test mode · {testMode().label} · tap to turn off</button>}
      {status && <div className="status" title={failed[0]?.error} onClick={() => { if (!failed.length) return; if (confirm(`Server said: ${failed[failed.length - 1].error}\n\nTry sending ${failed.length > 1 ? 'them' : 'it'} again now?`)) retryNow(); }}>{status}</div>}
      {route.view === 'home' && <Home me={me} go={go} />}
      {route.view === 'guide' && <Places city={route.city} me={me} go={go} onBack={() => go({ view: 'home' })} />}
      {route.view === 'trip' && <TripShell myId={session?.user?.id} route={route} go={go} me={me} setRoute={setRoute} />}
    </div>
  );
}

function TripShell({ route, go, me, myId, setRoute }) {
  // Files from holding the + (opened straight to the sorter), and links pasted anywhere.
  const [dropFiles, setDropFiles] = useState(null);
  useEffect(() => {
    const onPaste = (e) => {
      const el = e.target;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const text = e.clipboardData?.getData('text') || '';
      const url = text.match(/https?:\/\/\S+/)?.[0];
      const files = [...(e.clipboardData?.files || [])];
      if (files.length) { setDropFiles(files); setRoute((x) => ({ ...x, overlay: { name: 'capture' } })); }
      else if (url) setRoute((x) => ({ ...x, overlay: { name: 'capture', link: url } }));
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  const t = useTrip(route.tripId, me, myId);
  // Changes refused as proposals while the app wrongly thought you needed approval: apply them now.
  useEffect(() => { recoverOwnProposals(t); }, [t.canEdit, t.trip?.id]);
  // "See all near this" from a plan's sheet: over to Places (which opens on that plan).
  useEffect(() => {
    const on = (e) => go({ tab: e.detail?.tab || 'places' });
    window.addEventListener('carnet:go', on);
    return () => window.removeEventListener('carnet:go', on);
  }, []);
  // A different trip starts from you again.
  useEffect(() => () => setNear(null), [t.trip?.id]);
  // Once the trip has synced, let Google finish your unfinished places and add missing photos.
  const placeCount = t.places?.length || 0;
  useEffect(() => {
    if (!t.trip || t.trip.kind === 'tab' || !myId || !placeCount || !navigator.onLine) return;
    const timer = setTimeout(() => {
      const city = t.trip.city;
      const places = Object.values(getState().places).filter((p) => p.city?.toLowerCase() === city?.toLowerCase());
      const pins = places.filter((p) => p.lat != null && !p.needs_check);
      const mid = (xs) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
      const stay = stayFor(t.stays || [], todayISO());
      const centre = pins.length >= 3 ? { lat: mid(pins.map((p) => p.lat)), lng: mid(pins.map((p) => p.lng)) } : stay ? { lat: stay.lat, lng: stay.lng } : pins[0] || null;
      // Pins and photos first; then cuisine, price and hours for your places (free map data first).
      googleFill(places, { myId, city, centre, save: (id, f) => patch('places', id, f) }).catch(() => {})
        .then(() => factsFill(Object.values(getState().places).filter((p) => p.city?.toLowerCase() === city?.toLowerCase()), { myId, save: (id, f) => patch('places', id, f) }))
        .catch(() => {});
      // Plans typed in by hand get a spot on the map, so the day knows what's near them.
      if (t.canEdit) {
        const items = Object.values(getState().items).filter((i) => i.trip_id === t.trip.id && i.day);
        locatePlans(items, { places, city, centre, save: (id, f) => patch('items', id, f) }).catch(() => {});
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [t.trip?.id, myId, placeCount]);
  if (!t.trip) return (
    <div className="page"><div className="empty">This trip isn’t on this phone yet.<br /><button className="btn" style={{ marginTop: 14 }} onClick={() => go({ view: 'home' })}>Back to trips</button></div></div>
  );
  const open = (overlay) => setRoute((x) => ({ ...x, overlay }));
  const close = () => setRoute((x) => ({ ...x, overlay: null }));
  const props = { t, me, go, open, route };
  if (t.trip.kind === 'tab') {
    // A one-off tab: just the money, no schedule.
    return (
      <>
        <button className="link" style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 2px)', left: 20, textDecoration: 'none', zIndex: 5 }} onClick={() => go({ view: 'home' })}>‹ Carnet</button>
        <div style={{ paddingTop: 20 }}><Money {...props} /></div>
        <button className="btn sm ghost" style={{ position: 'fixed', right: 'max(20px, calc(50% - 260px))', bottom: 'calc(24px + env(safe-area-inset-bottom))', background: 'var(--card)' }} onClick={() => open({ name: 'crew' })}>People</button>
        {route.overlay?.name === 'crew' && <Crew t={t} me={me} onClose={close} go={go} />}
      </>
    );
  }
  const Tab = { today: Today, plan: Plan, places: Places, wallet: Wallet, money: Money }[route.tab] || Today;
  return (
    <>
      <Tab {...props} city={t.trip.city} />
      {route.overlay?.name !== 'capture' && <AddFab tab={route.tab} onOpen={() => open({ name: 'capture' })} onFiles={(f) => { setDropFiles(f); open({ name: 'capture' }); }} />}
      <TabBar tab={route.tab} setTab={(tab) => go({ tab })} />
      {route.overlay?.name === 'capture' && <AddSheet t={t} me={me} tab={route.tab} go={go} files={dropFiles} link={route.overlay.link} onClose={() => { setDropFiles(null); close(); }} />}
      <Toaster go={go} />
      {route.overlay?.name === 'crew' && <Crew t={t} me={me} onClose={close} go={go} />}
      {route.overlay?.name === 'menu' && <Menu t={t} me={me} go={go} open={open} onClose={close} />}
      {route.overlay?.name === 'stay' && (() => { const s = t.stays.find((x) => x.id === route.overlay.id) || t.stays[0]; return s ? <Stay t={t} stay={s} onClose={close} onAddStay={() => open({ name: 'crew' })} /> : null; })()}
      {route.overlay?.name === 'test' && <TestMode t={t} onClose={close} />}
      {route.overlay?.name === 'recap' && <Suspense fallback={null}><Recap t={t} me={me} days={daysBetween(t.trip.start_date, t.trip.end_date)} onClose={close} /></Suspense>}
      {route.overlay?.name === 'map' && <Suspense fallback={null}><MapView t={t} places={t.places} onClose={close} focus={route.overlay.focus} /></Suspense>}
    </>
  );
}
