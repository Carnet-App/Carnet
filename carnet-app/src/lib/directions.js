// Directions in the phone's own maps app: Apple Maps on iPhone, Google Maps elsewhere.
// mode: 'transit' (default), 'walk' or 'drive'.
export function directionsUrl(to, mode = 'transit') {
  if (!to || to.lat == null) return null;
  const ll = `${to.lat},${to.lng}`;
  const apple = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
  if (apple) return `https://maps.apple.com/?daddr=${ll}&dirflg=${{ transit: 'r', walk: 'w', drive: 'd' }[mode] || 'r'}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=${{ transit: 'transit', walk: 'walking', drive: 'driving' }[mode] || 'transit'}`;
}
export const openDirections = (to, mode) => { const u = directionsUrl(to, mode); if (u) window.open(u, '_blank', 'noopener'); };
