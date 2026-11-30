// Movement that explains what changed: when a list reorders (a filter, a refresh, "Show more"),
// each thing glides from where it was to where it is now, and new things fade up into place with a
// slight stagger. Anything with data-flip="<key>" inside the container takes part. Off for people
// who've asked their phone for less motion.
import { useLayoutEffect, useRef } from 'react';

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

export function useFlip(ref, { enterOnFirst = true } = {}) {
  const last = useRef(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || typeof root.animate !== 'function') return;
    const box = root.getBoundingClientRect();
    const now = new Map();
    root.querySelectorAll('[data-flip]').forEach((el) => {
      const r = el.getBoundingClientRect();
      now.set(el.dataset.flip, { el, x: r.left - box.left, y: r.top - box.top });
    });
    const prev = last.current;
    last.current = now;
    if (still() || (!prev && !enterOnFirst)) return;
    let n = 0;
    now.forEach(({ el, x, y }, key) => {
      const was = prev?.get(key);
      if (was) {
        const dx = was.x - x, dy = was.y - y;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 340, easing: EASE });
      } else if (n < 14) {
        // Only what's on screen-ish gets the entrance; the rest just appears.
        el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: n * 28, easing: EASE, fill: 'backwards' });
        n++;
      }
    });
  });
}
