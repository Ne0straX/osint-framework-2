// OSINT Framework 2.0: what the page's address (its #fragment) records, so that coming back to the page from another one
// (the tool library, say) brings the reader to the same spot: which view is shown, which branches are open, and which
// entry or tool is selected. Pure. The address is written with replaceState as the reader goes, so it adds nothing to
// the history; the fragments "#mind-map" and "#learn" on their own mean what they always have.
//
//   #mind-map                          the mind map
//   #learn                             the Learn tab
//   #open=a,b&pick=c                   the tree, branches a and b open (and everything above them), c selected
//   #mind-map&open=a&pick=tool:a:x     the mind map, with the same on top

export type ViewName = 'tree' | 'map' | 'learn';
export interface Address { view: ViewName; open: string[]; pick: string | null }

/** The words in the address for a view that is not the tree. */
export const VIEW_WORD: Record<Exclude<ViewName, 'tree'>, string> = { map: 'mind-map', learn: 'learn' };
/** the most branches, and the longest id, an address is read for: a longer one is somebody's mistake or mischief */
export const MOST_OPEN = 40;
const MOST_ID = 160;

const decode = (s: string): string | null => { try { return decodeURIComponent(s); } catch { return null; } };
const encode = (id: string): string => encodeURIComponent(id).replace(/%3A/gi, ':');

/** What an address says, or null when it says nothing of the framework (it may be #main, or none at all). */
export function parseAddress(hash: string): Address | null {
  const text = hash.replace(/^#/, '');
  if (!text) return null;
  const out: Address = { view: 'tree', open: [], pick: null };
  let known = false;
  for (const part of text.split('&')) {
    const eq = part.indexOf('=');
    const key = eq < 0 ? part : part.slice(0, eq);
    const value = eq < 0 ? '' : part.slice(eq + 1);
    if (eq < 0) {
      if (key === VIEW_WORD.map) { out.view = 'map'; known = true; }
      else if (key === VIEW_WORD.learn) { out.view = 'learn'; known = true; }
    } else if (key === 'open') {
      for (const raw of value.split(',')) {
        const id = decode(raw);
        if (id && id.length <= MOST_ID && !out.open.includes(id) && out.open.length < MOST_OPEN) { out.open.push(id); known = true; }
      }
    } else if (key === 'pick') {
      const id = decode(value);
      if (id && id.length <= MOST_ID) { out.pick = id; known = true; }
    }
  }
  return known ? out : null;
}

/** What is left of an address when the reader refreshes: the view they chose. What was open, picked or searched for goes. */
export function refreshedHash(hash: string): string {
  const a = parseAddress(hash);
  if (!a) return hash.startsWith('#q=') ? '' : hash;
  return writeAddress({ view: a.view, open: [], pick: null });
}

/** The address for a state: empty for the tree with nothing open and nothing selected. */
export function writeAddress(a: Address): string {
  const parts: string[] = [];
  if (a.view !== 'tree') parts.push(VIEW_WORD[a.view]);
  if (a.open.length) parts.push(`open=${a.open.slice(0, MOST_OPEN).map(encode).join(',')}`);
  if (a.pick) parts.push(`pick=${encode(a.pick)}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

/**
 * Of the branches that are open, the ones with no open branch under them: opening one opens everything above it, so the
 * rest need not be written. `parentOf` gives the id an item hangs from, or null at the top.
 */
export function deepestOpen(open: readonly string[], parentOf: (id: string) => string | null): string[] {
  const above = new Set<string>();
  for (const id of open) for (let p = parentOf(id); p; p = parentOf(p)) above.add(p);
  return open.filter((id) => !above.has(id));
}
