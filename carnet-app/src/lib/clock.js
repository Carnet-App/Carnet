// The app's clock and, in test mode, a pretend place. Test mode lets you try "it's the last day",
// "you're at the old hotel on moving day" or "it's Monday and you're still here" without waiting
// for it. It lives on this phone only, sends nothing, and switches itself off after an hour.
// Time keeps running from the moment you pick (an offset, not a frozen clock).
const KEY = 'carnet.test';
const HOUR = 36e5;
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (!v || Date.now() - v.set > HOUR) { if (v) localStorage.removeItem(KEY); return null; }
    return v;
  } catch { return null; }
};
let test = typeof localStorage === 'undefined' ? null : read();

export const testMode = () => test;
// Now: real, or shifted by test mode.
export const now = () => (test?.offset ? new Date(Date.now() + test.offset) : new Date());
// A pretend place ({ lat, lng, name }) or null.
export const testPlace = () => test?.place || null;

// Turn it on (or change it): at is a Date to pretend it is (or null for real time), place as above.
// The app reloads so every screen picks it up.
export function setTest({ at = null, place = null, label = null } = {}) {
  const v = { set: Date.now(), offset: at ? at.getTime() - Date.now() : 0, place, label };
  if (!v.offset && !v.place) return clearTest();
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {}
  location.reload();
}
export function clearTest() {
  try { localStorage.removeItem(KEY); } catch {}
  location.reload();
}
