// OSINT Framework 2.0: the numbers of the tree drawing and the sums that place it in its window. Pure.
// Adapted from the OSINT Framework's arf.js. Copyright (c) 2017 Justin Nordine, MIT licence:
// public/licences/osint-framework.txt. Each part names the lines of arf.js it follows, and says where it leaves
// them: the page takes the original's behaviour, not its faults.

/** the room the layout first spreads the tree over, down and across (arf.js 1 to 3, 10 to 11) */
export const WIDTH = 1020;
export const HEIGHT = 760;
/**
 * Milliseconds a branch takes to open or close, and the tree takes to move to a node. arf.js takes 1250 for both,
 * which keeps the reader waiting on every click.
 */
export const DURATION = 420;
export const PAN = 600;
/** from one level of the tree to the next, at the least (arf.js 98, 127) */
export const LEVEL = 180;
/** how far the drawing zooms out and in (arf.js 25) */
export const ZOOM_RANGE: [number, number] = [0.1, 3];
/** how far the first fit zooms in. arf.js goes to 3, which sets a small tree in very large letters. */
export const FIT_MAX = 1.25;
/** clear space kept round the tree when it is fitted (arf.js 107), and in a narrow window */
export const PAD = 40;
export const PAD_NARROW = 16;
/** the smallest phones (under 360 px) give half of that to the names */
export const padFor = (width: number): number => (width < 360 ? PAD_NARROW / 2 : PAD_NARROW);
/** on a phone the buttons lie along the top and the foot of the drawing: the rows are kept clear of them */
export const PAD_BUTTONS = 48;
/** a circle, and a circle the search has found (arf.js 189) */
export const RADIUS = 6;
export const RADIUS_FOUND = 9;

// --- Where the names stand is this page's own: no name may overlap a line, a circle or another name. ---
// arf.js puts every level 180 apart and squeezes all the rows into 760, so long names run into the next column and
// lines run through them. Here every name is on the left of its circle, a level stands as far from the last as its
// longest name needs, lines stop short of the names, and rows are never closer than ROW.

/** from a circle to the end of its name (arf.js 162 has the same 10) */
export const NAME_GAP = 10;
/** space inside the root's red mark, round its name */
export const ROOT_PAD = 7;
/**
 * The root's red mark and where its name goes, for a name `w` wide. The mark ends at NAME_GAP left of the circle's
 * centre, so it stays clear of the circle even at its found size; the name moves left to keep its padding.
 */
export function rootMark(w: number): { textX: number; x: number; width: number } {
  const textX = -(NAME_GAP + ROOT_PAD);
  return { textX, x: textX - w - ROOT_PAD, width: w + 2 * ROOT_PAD };
}
/** clear space between the end of a line and the name it leads to */
export const LINE_GAP = 6;
/** the room, beyond the parent's circle, in which the lines to a level curve; no name stands in it */
export const CURVE = 110;
/** in a window narrower than this (a phone) the columns of the tree stand closer, so its names open at a size that reads */
export const NARROW = 600;
export const CURVE_NARROW = 44;
/** on the smallest phones the curve is shorter still, which leaves the room to the names */
export const curveFor = (width: number): number => (width >= NARROW ? CURVE : width < 375 ? 24 : CURVE_NARROW);
/** A main branch's name on a phone: without a note in brackets at its end, as one long name would shrink all the others. */
export const briefName = (name: string): string => name.replace(/\s+\([^()]*\)$/, '') || name;
/** the smallest the names should open at: 12 px of their 13 */
export const READS = 12 / 13;
/** the closest the rows are drawn, as a part of arf.js's 760, in a window too low for all of it */
export const ROWS_LEAST = 0.5;
/** the least distance between two rows (the names are 13 px tall) */
export const ROW = 24;
/** how near the edge of what the reader can see a node they have just chosen may be */
export const EDGE = 28;

/** A node of the drawing: x runs down the page and y across it, as the layout gives them. */
export interface Spot { x: number; y: number; /** how far its name reaches to the left of it */ reach?: number }
export interface Shift { x: number; y: number; k: number }
/** The part of the drawing's box the reader can see: its size, less what a panel covers on the right or below. */
export interface Seen { width: number; height: number; right?: number; bottom?: number }

/**
 * Where each level stands, given the width of the longest name shown at each level. `at` is where a level's circles
 * are. `bend` is where the lines to that level stop curving: from there each runs straight along its own row to its
 * name, so a line never crosses the name of another node. A level is at least LEVEL from the last, as in arf.js.
 */
export function columns(widest: readonly number[], curve = CURVE): { at: number[]; bend: number[] } {
  const at = [0];
  const bend = [-(NAME_GAP + (widest[0] ?? 0) + LINE_GAP)];
  for (let d = 1; d < widest.length; d++) {
    const name = NAME_GAP + widest[d] + LINE_GAP;
    at.push(at[d - 1] + Math.max(LEVEL, Math.ceil(RADIUS + curve + name)));
    bend.push(at[d] - name);
  }
  return { at, bend };
}

/** How far to the left of its circle the line to a node stops: just short of its name. */
export const lineStop = (nameWidth: number): number => NAME_GAP + nameWidth + LINE_GAP;

/**
 * How much the rows have to be spread so that no two nodes of one level are closer than `row`. 1 when they already
 * have the room, as they do while few branches are open.
 */
export function rowSpread(spots: readonly { x: number; depth: number }[], row = ROW): number {
  const levels = new Map<number, number[]>();
  for (const d of spots) levels.set(d.depth, [...(levels.get(d.depth) ?? []), d.x]);
  let least = Infinity;
  for (const xs of levels.values()) {
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) least = Math.min(least, xs[i] - xs[i - 1]);
  }
  return least > 0 && least < row ? row / least : 1;
}

/**
 * The zoom that fits the nodes in what the reader can see: left edge padded, centred top to bottom (arf.js 99 to
 * 115). A node's name counts as part of it (`reach`), so the root's name is not cut off at the left edge as it is
 * in arf.js. The drawing's own units are the window's pixels, so the names are the same size on a phone as on a
 * desk (arf.js draws in a fixed 1280 and shrinks the lot to fit).
 */
export function fit(spots: readonly Spot[], seen: Seen, most = FIT_MAX): Shift {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const d of spots) {
    const left = d.y - (d.reach ?? 0);
    if (d.x < minX) minX = d.x;
    if (d.x > maxX) maxX = d.x;
    if (left < minY) minY = left;
    if (d.y > maxY) maxY = d.y;
  }
  const pad = seen.width < NARROW ? padFor(seen.width) : PAD;
  const padY = seen.width < NARROW ? PAD_BUTTONS : PAD;
  const w = seen.width - (seen.right ?? 0), h = seen.height - (seen.bottom ?? 0);
  const bw = (maxY - minY) || 1;
  const bh = (maxX - minX) || 1;
  // room is left for the circles at the right-hand end and for half a row above and below
  const k = Math.max(ZOOM_RANGE[0], Math.min((w - pad * 2 - RADIUS) / bw, (h - padY * 2 - ROW) / bh, most));
  const cy = (minX + maxX) / 2;
  return { x: pad - minY * k, y: h / 2 - cy * k, k };
}

/** How close the rows stand for a window `height` tall: all of arf.js's 760 where it fits, less where it would shrink the names. */
export const rowsFor = (height: number, width: number): number =>
  Math.min(1, Math.max(ROWS_LEAST, (height - 2 * (width < NARROW ? PAD_BUTTONS : PAD) - ROW) / HEIGHT));

/**
 * Whether a phone `width` wide has room, at a size that reads, for a root's mark with a name `root` wide and a first
 * level whose longest name is `first` wide.
 */
export const rootFits = (width: number, root: number, first: number): boolean => {
  const need = NAME_GAP + root + 2 * ROOT_PAD + Math.max(LEVEL, RADIUS + curveFor(width) + lineStop(first));
  return (width - 2 * padFor(width) - RADIUS) / need >= READS;
};

/** the size of the names, and the smallest the root's name is set in */
export const NAME_SIZE = 13;
export const ROOT_LEAST = 10;
/** the curve of the lines where the root's name leaves little room */
export const CURVE_TIGHT = 24;
/**
 * How the root's name is set on a phone `width` wide, and how wide the lines curve. Where it would push the first
 * level under a readable size the lines curve shorter and the name is set smaller, down to ROOT_LEAST: the red mark
 * always carries the framework's name.
 */
export function rootSet(width: number, root: number, first: number): { size: number; curve: number } {
  if (rootFits(width, root, first)) return { size: NAME_SIZE, curve: curveFor(width) };
  const room = (width - 2 * padFor(width) - RADIUS) / READS - NAME_GAP - 2 * ROOT_PAD - Math.max(LEVEL, RADIUS + CURVE_TIGHT + lineStop(first));
  const size = Math.floor((NAME_SIZE * room / root) * 10) / 10;
  return { size: Math.min(NAME_SIZE, Math.max(ROOT_LEAST, size)), curve: CURVE_TIGHT };
}

/** The shift that brings a node to the middle of what the reader can see, at the zoom already set (arf.js 283 to 291). */
export function centreOn(d: Spot, k: number, seen: Seen): Shift {
  return { x: (seen.width - (seen.right ?? 0)) / 2 - d.y * k, y: (seen.height - (seen.bottom ?? 0)) / 2 - d.x * k, k };
}

/**
 * How far to move the drawing, in window pixels, so that a point on it is inside what the reader can see and not
 * under a panel. Nothing when it already is.
 */
export function intoView(at: { x: number; y: number }, seen: Seen, edge = EDGE): { x: number; y: number } {
  const right = seen.width - (seen.right ?? 0) - edge, bottom = seen.height - (seen.bottom ?? 0) - edge;
  const dx = at.x > right ? right - at.x : at.x < edge ? edge - at.x : 0;
  const dy = at.y > bottom ? bottom - at.y : at.y < edge ? edge - at.y : 0;
  return { x: right < edge ? 0 : dx, y: bottom < edge ? 0 : dy };
}

/** How much of the drawing's height a phone's small sheet takes (the panel's max-height at 768px in framework.css). */
export const SHORT_SHEET = 0.46;

/**
 * A phone's small sheet, in px: `cap` is its usual height, `head` what the entry's name takes of it, `entry` the whole text,
 * `line` the line about suggestions, `least` the text that has to show. The line is there only when the text keeps that
 * much. A long name on a small phone can fill the sheet: then it is made higher, and `height` says how high.
 */
export function smallSheet(cap: number, head: number, entry: number, line: number, least: number): { line: boolean; height: number | null } {
  const enough = (room: number) => room >= Math.min(entry, least);
  if (enough(cap - head - line)) return { line: true, height: null };
  return { line: false, height: enough(cap - head) ? null : head + Math.min(entry, least) };
}

/** a control that floats over the drawing, in the drawing's own pixels */
export interface Control { left: number; right: number; top: number; bottom: number }

/**
 * How far up or down a chosen name still has to move to be clear of the controls that float in the corners. `at` is
 * where the name will be: its two ends and the middle of its row. Under a control in the upper half it goes below it, under
 * one in the lower half above it. Nothing where the panel leaves no room for that.
 */
export function offControls(at: { left: number; right: number; y: number }, controls: readonly Control[], seen: Seen): number {
  const foot = seen.height - (seen.bottom ?? 0), half = ROW / 2;
  for (const c of controls) {
    if (at.right < c.left || at.left > c.right || at.y + half < c.top || at.y - half > c.bottom) continue;
    const y = (c.top + c.bottom) / 2 < foot / 2 ? c.bottom + half : c.top - half;
    return y > half && y < foot - half ? y - at.y : 0;
  }
  return 0;
}

/**
 * How far, in window pixels, to move the drawing sideways when a branch has just opened: enough that what came out
 * of it (`far` to its right) is in sight and clear of a panel, but never so far that the branch's own name (`reach`
 * to its left) leaves the window. `nudge` is the move already owed to bring the branch itself into view.
 */
export function roomFor(atX: number, nudge: number, seen: Seen, far: number, reach: number, edge = EDGE): number {
  const room = seen.width - (seen.right ?? 0) - edge - RADIUS - far;
  // (a name cut off at the left is brought in whole, as far as a panel leaves room for its circle)
  const least = atX - reach < 0 ? Math.max(atX, Math.min(edge + reach, seen.width - (seen.right ?? 0) - edge)) : Math.min(atX, edge + reach);
  return Math.max(Math.min(atX + nudge, room), least) - atX;
}

/** the smallest the names of a branch just opened on a phone are shown at: 10 px of their 13 */
export const KIDS_LEAST = 10 / 13;
/**
 * Where to put the drawing on a phone so that what has just come out of a branch is in sight: whole names, above the sheet and
 * below the buttons, at the zoom it has or a little less. Where there are too many to fit, it starts from the first.
 */
export function showKids(kids: readonly Spot[], k: number, seen: Seen): Shift {
  const right = seen.width - (seen.right ?? 0) - PAD_NARROW - RADIUS, bottom = seen.height - (seen.bottom ?? 0) - ROW;
  const room = Math.max(bottom - PAD_BUTTONS - ROW / 2, ROW);
  const top = Math.min(...kids.map((d) => d.x)), low = Math.max(...kids.map((d) => d.x));
  const from = Math.min(...kids.map((d) => d.y - (d.reach ?? 0))), to = Math.max(...kids.map((d) => d.y));
  const at = Math.max(KIDS_LEAST, Math.min(Math.max(k, READS), (right - PAD_NARROW) / Math.max(to - from, 1), room / Math.max(low - top, 1)));
  const tall = (low - top) * at;
  const y = tall > room ? PAD_BUTTONS + ROW / 2 - top * at : PAD_BUTTONS + ROW / 2 + (room - tall) / 2 - top * at;
  return { x: right - to * at, y, k: at };
}

/** The open-and-close move: quick away, gentle to rest. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** Numbers each wait, so only the newest one may end it: an older one that finishes late must not. */
export function newest(): { next(): number; isNewest(n: number): boolean } {
  let last = 0;
  return { next: () => ++last, isNewest: (n) => n === last };
}

/**
 * The way from the root down to a node, the node included: the nodes (and so the lines into them) that stay at full
 * strength while the details drawer dims the rest of the tree. `up` says which node is above one.
 */
export function wayTo<T extends object>(node: T | null | undefined, up: (n: T) => T | null | undefined): Set<T> {
  const way = new Set<T>();
  for (let n = node; n && !way.has(n); n = up(n)) way.add(n);
  return way;
}
