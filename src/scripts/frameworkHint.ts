// OSINT Framework 2.0: types example searches into the search box's placeholder while the box is empty, unused and
// in sight. It stops, and the plain placeholder comes back, the moment the reader turns to the box, the box leaves
// the screen or the tab goes to the back. A reader who has asked for less motion gets the plain placeholder only.
import { ERASE, FIRST, HOLD, TYPE, hintLines, steps } from '../lib/frameworkHint';

export interface Hint {
  /** start typing again, if the box is free: for when the page empties the box itself */
  wake(): void;
  destroy(): void;
}

export function createHint(input: HTMLInputElement, examples?: readonly string[]): Hint {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return { wake() {}, destroy() {} };
  const rest = input.placeholder;
  const lines = hintLines(rest, examples);
  const stop = new AbortController();
  let timer = 0;
  let at = 0;
  let queue: string[] = [];
  let seen = true;

  const free = () => !input.value && document.activeElement !== input && !document.hidden && seen;

  function halt() {
    clearTimeout(timer);
    timer = 0;
    queue = [];
    at = 0;
    if (input.placeholder !== rest) input.placeholder = rest;
  }

  function tick() {
    timer = 0;
    if (!free()) { halt(); return; }
    if (!queue.length) {
      at = (at + 1) % lines.length;
      queue = steps(input.placeholder, lines[at]);
    }
    const next = queue.shift();
    if (next === undefined) { timer = window.setTimeout(tick, HOLD); return; }
    const wiping = next.length < input.placeholder.length;
    input.placeholder = next;
    // a finished line is left to be read; a letter follows a letter at once
    timer = window.setTimeout(tick, queue.length ? (wiping ? ERASE : TYPE) : HOLD);
  }

  function wake() {
    if (!timer && free()) timer = window.setTimeout(tick, FIRST);
  }

  input.addEventListener('focus', halt, { signal: stop.signal });
  // a press on the box comes before its focus, and comes even when the window itself is not in front
  input.addEventListener('pointerdown', halt, { signal: stop.signal });
  input.addEventListener('blur', wake, { signal: stop.signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else wake(); }, { signal: stop.signal });
  const watch = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    if (seen) wake(); else halt();
  });
  watch.observe(input);
  wake();

  return {
    wake,
    destroy() {
      stop.abort();
      watch.disconnect();
      halt();
    },
  };
}
