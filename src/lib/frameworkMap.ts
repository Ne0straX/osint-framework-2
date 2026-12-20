// OSINT Framework 2.0: the sums of the mind map, which draws every group and technique as a dot in one of three
// orbs, one for each field, with a line for each link (what it sits under, what it grew out of, the same idea in
// another field, what spots or counters it), and each variant as a small dot beside its technique. Pure.
//
// Rules the map keeps: no name lies on another name or on a lit dot, and no name is cut off by the
// edge. The sums here lay out the orbs, turn them and see them in perspective, size the dots, and move the keyboard.

/** how far the map zooms out and in */
export const MAP_ZOOM: [number, number] = [0.15, 4];
/** room kept between two dots, and the gap between two orbs, in the scene's own units */
export const ORB_SPACE = 22;
export const ORB_GAP = 120;
/** how far the eye stands from the middle, as a share of the scene's reach: the nearer, the deeper it looks */
export const ORB_EYE = 3.4;
/**
 * How far the orbs may be tipped towards or away from the reader, in radians (about 75 degrees), so that they never go
 * over the top and turn upside down. Round their upright axis they turn all the way, without a limit.
 */
export const TIP_MOST = 1.3;
/** A tip kept within the limit. */
export const clampTip = (pitch: number): number => Math.max(-TIP_MOST, Math.min(TIP_MOST, pitch));

export type LinkKind = 'tree' | 'lineage' | 'related' | 'counter';
export interface WebLink { kind: LinkKind; source: string; target: string }
export interface WebItem { id: string; parent: string | null; to?: readonly string[]; related?: readonly string[]; counteredBy?: readonly string[] }

/**
 * Every line of the web: from each item to what it sits under, from each technique to each one that grew out of it,
 * once between the two ends of a related pair, and from each technique to each one that spots or counters it. A link
 * to an id that is not in the map is left out.
 */
export function webLinks(items: readonly WebItem[]): WebLink[] {
  const ids = new Set(items.map((i) => i.id));
  const out: WebLink[] = [];
  const pairs = new Set<string>();
  for (const i of items) {
    if (i.parent && ids.has(i.parent)) out.push({ kind: 'tree', source: i.parent, target: i.id });
    for (const t of i.to ?? []) if (ids.has(t) && t !== i.id) out.push({ kind: 'lineage', source: i.id, target: t });
    for (const r of i.related ?? []) {
      if (!ids.has(r) || r === i.id) continue;
      const key = i.id < r ? `${i.id} ${r}` : `${r} ${i.id}`;
      if (pairs.has(key)) continue;
      pairs.add(key);
      out.push({ kind: 'related', source: i.id < r ? i.id : r, target: i.id < r ? r : i.id });
    }
    for (const c of i.counteredBy ?? []) {
      if (!ids.has(c) || c === i.id || pairs.has(`c ${i.id} ${c}`)) continue;
      pairs.add(`c ${i.id} ${c}`);
      out.push({ kind: 'counter', source: i.id, target: c });
    }
  }
  return out;
}

/**
 * The lines that size a dot: what it sits under, what grew out of it and the same idea elsewhere. A variant's line to
 * its technique and the counter lines leave the dots the size they were before variants and counters were drawn.
 */
export const sizesDot = (l: WebLink, isVariant: (id: string) => boolean): boolean =>
  l.kind !== 'counter' && !(l.kind === 'tree' && isVariant(l.target));

/** How many lines meet at each item. */
export function degrees(links: readonly WebLink[]): Map<string, number> {
  const d = new Map<string, number>();
  for (const l of links) {
    d.set(l.source, (d.get(l.source) ?? 0) + 1);
    d.set(l.target, (d.get(l.target) ?? 0) + 1);
  }
  return d;
}

/** A circle's radius from how many lines meet at it: its area, not its radius, grows with the count. */
export const radiusFor = (degree: number, base = 3, per = 1.9): number => base + per * Math.sqrt(Math.max(0, degree));

export interface Box { x: number; y: number; w: number; h: number }
export const boxesMeet = (a: Box, b: Box, pad = 0): boolean =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
export interface Segment { x1: number; y1: number; x2: number; y2: number }
/** Whether a straight line meets a box grown by `pad` on every side (Liang and Barsky's clipping test). */
export function segmentMeetsBox(l: Segment, b: Box, pad = 0): boolean {
  const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.w + pad, y1 = b.y + b.h + pad;
  const dx = l.x2 - l.x1, dy = l.y2 - l.y1;
  let lo = 0, hi = 1;
  for (const [p, q] of [[-dx, l.x1 - x0], [dx, x1 - l.x1], [-dy, l.y1 - y0], [dy, y1 - l.y1]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > hi) return false; if (t > lo) lo = t; } else { if (t < lo) return false; if (t < hi) hi = t; }
  }
  return lo <= hi;
}

/** The smallest convex outline round some points, corner by corner (Andrew's monotone chain). */
export function hull(points: readonly { x: number; y: number }[]): { x: number; y: number }[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: typeof p) => {
    const out: typeof p = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** Whether a box grown by `pad` meets a convex outline: inside it, round it, or across one of its sides. */
export function boxMeetsOutline(outline: readonly { x: number; y: number }[], b: Box, pad = 0): boolean {
  if (outline.length < 3) return false;
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const a = outline[i], c = outline[(i + 1) % n];
    if (segmentMeetsBox({ x1: a.x, y1: a.y, x2: c.x, y2: c.y }, b, pad)) return true;
  }
  // no side crosses the box: it is either wholly inside the outline or wholly apart from it
  const x = b.x + b.w / 2, y = b.y + b.h / 2;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = outline[i], c = outline[(i + 1) % n];
    const s = Math.sign((c.x - a.x) * (y - a.y) - (c.y - a.y) * (x - a.x));
    if (s === 0) continue;
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}

/**
 * Where an arrow key takes the keyboard: to the nearest item that lies that way (within 60 degrees either side of
 * straight that way), the nearest along the way counting more than the nearest across it. The same id when nothing
 * lies that way.
 */
export function nearest(id: string, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown', points: readonly { id: string; x: number; y: number }[]): string {
  const me = points.find((p) => p.id === id);
  if (!me) return id;
  const [ux, uy] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : [0, 1];
  let best = id, score = Infinity;
  for (const p of points) {
    if (p.id === id) continue;
    const dx = p.x - me.x, dy = p.y - me.y;
    const along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
    if (along <= 0 || across > along * Math.tan(Math.PI / 3)) continue;
    const s = along + 2 * across;
    if (s < score) { score = s; best = p.id; }
  }
  return best;
}

/** Where a straight line from a to b ends so that it stops `short` before b's centre (at the rim of b's circle). */
export function trim(a: { x: number; y: number }, b: { x: number; y: number }, short: number): { x: number; y: number } {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len <= short) return { x: a.x, y: a.y };
  return { x: b.x - (dx / len) * short, y: b.y - (dy / len) * short };
}

/** How large, in the map's own units, an arrow-head is drawn so that it is `px` pixels on screen at every zoom. */
export const headSize = (k: number, px = 8): number => px / (k || 1);

/**
 * Everything a technique grew out of, however far back, and everything that grew out of it, however far on, with
 * the technique itself: its whole line of descent.
 */
export function chain(id: string, from: ReadonlyMap<string, readonly string[]>, to: ReadonlyMap<string, readonly string[]>): Set<string> {
  const seen = new Set<string>([id]);
  const walk = (start: string, next: ReadonlyMap<string, readonly string[]>) => {
    const queue = [start];
    for (let n = queue.pop(); n !== undefined; n = queue.pop()) {
      for (const m of next.get(n) ?? []) if (!seen.has(m)) { seen.add(m); queue.push(m); }
    }
  };
  walk(id, from);
  walk(id, to);
  return seen;
}

/** A source of numbers from 0 to 1 that runs the same from the same seed (an LCG, as d3's own). */
export function seeded(seed = 1): () => number {
  let s = seed >>> 0;
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
}

/**
 * The dot that stands for an item on the map: its own, or for an item with none (a field, drawn as an orb), the
 * nearest item above it that has one.
 */
export function mapSpot(id: string, has: (id: string) => boolean, parentOf: ReadonlyMap<string, string | null>): string | null {
  for (let at: string | null | undefined = id; at; at = parentOf.get(at)) if (has(at)) return at;
  return null;
}
/** Whether a line joins two fields: a bridge. The middle (no field) belongs to none. */
export const isBridge = (a: string, b: string): boolean => !!a && !!b && a !== b;

// --- the map: three orbs ---

export interface Point3 { x: number; y: number; z: number }
/** where a point falls on the drawing, how much larger it is drawn there (1 at the middle's depth), and how near it is
 * (0 at the back of the scene, 1 at the front) */
export interface Seen3 { x: number; y: number; s: number; z: number }

/** `n` directions spread evenly over a sphere (a Fibonacci lattice), as unit vectors. */
export function sphereDirections(n: number): Point3[] {
  const out: Point3[] = [];
  const turn = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    out.push({ x: Math.cos(i * turn) * r, y, z: Math.sin(i * turn) * r });
  }
  return out;
}

export interface OrbGroup { id: string; spots: string[] }
export interface OrbField { id: string; groups: OrbGroup[] }
export interface Orbs {
  /** where each group and technique stands */
  at: Map<string, Point3>;
  /** the middle and size of each orb */
  orbs: Map<string, { centre: Point3; r: number }>;
}

/**
 * The three orbs: each field's techniques fill a ball, each group taking a patch of it as large as its share of the
 * techniques, round a direction of its own spread evenly over the ball; the group itself stands in the middle of its
 * patch. The balls are set on a triangle facing the reader, `gap` apart. Then dots nearer than `space` are pushed
 * apart, staying inside their ball. The same every time for the same `seed`.
 */
export function orbLayout(fields: readonly OrbField[], space: number, gap: number, seed = 7): Orbs {
  const random = seeded(seed);
  const at = new Map<string, Point3>();
  const orbs = new Map<string, { centre: Point3; r: number }>();
  const radii = fields.map((f) => {
    const n = f.groups.reduce((t, g) => t + g.spots.length + 1, 0);
    // a ball holding n dots `space` apart, packed about as tightly as dots settle (about half the room is between them)
    return Math.max(space * 2, space * Math.cbrt(n / 0.5) * 0.62);
  });
  // the middles: on a triangle (or a line, with fewer than three), each pair of balls `gap` apart at their nearest
  const centres: Point3[] = fields.map(() => ({ x: 0, y: 0, z: 0 }));
  if (fields.length === 3) {
    const [a, b, c] = radii;
    const ab = a + b + gap, ac = a + c + gap, bc = b + c + gap;
    const cx = (ab * ab + ac * ac - bc * bc) / (2 * ab);
    centres[1] = { x: ab, y: 0, z: 0 };
    centres[2] = { x: cx, y: Math.sqrt(Math.max(0, ac * ac - cx * cx)), z: 0 };
  } else {
    let x = 0;
    fields.forEach((_, i) => { centres[i] = { x: x + radii[i], y: 0, z: 0 }; x += 2 * radii[i] + gap; });
  }
  // the triangle's middle at the origin, its point at the top
  const mid = centres.reduce((m, c) => ({ x: m.x + c.x / centres.length, y: m.y + c.y / centres.length, z: 0 }), { x: 0, y: 0, z: 0 });
  for (const c of centres) { c.x -= mid.x; c.y = mid.y - c.y; }
  fields.forEach((f, fi) => {
    const R = radii[fi], o = centres[fi];
    orbs.set(f.id, { centre: o, r: R });
    const total = f.groups.reduce((t, g) => t + g.spots.length + 1, 0);
    const heads = sphereDirections(f.groups.length);
    const mine: { id: string; p: Point3; fixed: boolean }[] = [];
    f.groups.forEach((g, gi) => {
      const d = heads[gi];
      // the patch: a cone round d holding the group's share of the ball
      const share = (g.spots.length + 1) / total;
      const cosCap = Math.max(-1, 1 - 2 * share);
      const head = { x: o.x + d.x * R * 0.55, y: o.y + d.y * R * 0.55, z: o.z + d.z * R * 0.55 };
      mine.push({ id: g.id, p: head, fixed: false });
      // a frame round d, to turn points of the cone onto it
      const u = Math.abs(d.y) < 0.9 ? norm(cross(d, { x: 0, y: 1, z: 0 })) : norm(cross(d, { x: 1, y: 0, z: 0 }));
      const v = cross(d, u);
      g.spots.forEach((id, i) => {
        // spread over the cap (a Fibonacci spiral in it), at a depth that fills the ball's outer part
        const t = (i + 0.5) / g.spots.length;
        const cos = 1 - t * (1 - cosCap), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
        const a = i * Math.PI * (3 - Math.sqrt(5)) + random() * 0.3;
        const dir = { x: d.x * cos + (u.x * Math.cos(a) + v.x * Math.sin(a)) * sin, y: d.y * cos + (u.y * Math.cos(a) + v.y * Math.sin(a)) * sin, z: d.z * cos + (u.z * Math.cos(a) + v.z * Math.sin(a)) * sin };
        const r = R * Math.cbrt(0.2 + 0.8 * random());
        mine.push({ id, p: { x: o.x + dir.x * r, y: o.y + dir.y * r, z: o.z + dir.z * r }, fixed: false });
      });
    });
    // push apart dots nearer than `space`, keeping each inside its ball
    for (let round = 0; round < 60; round++) {
      let moved = 0;
      for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
        const a = mine[i].p, b = mine[j].p;
        let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        let d = Math.hypot(dx, dy, dz);
        if (d >= space) continue;
        if (d < 1e-6) { dx = random() - 0.5; dy = random() - 0.5; dz = random() - 0.5; d = Math.hypot(dx, dy, dz); }
        const push = (space - d) / 2 / d;
        a.x -= dx * push; a.y -= dy * push; a.z -= dz * push;
        b.x += dx * push; b.y += dy * push; b.z += dz * push;
        moved++;
      }
      for (const m of mine) {
        const dx = m.p.x - o.x, dy = m.p.y - o.y, dz = m.p.z - o.z, d = Math.hypot(dx, dy, dz);
        if (d > R) { m.p.x = o.x + (dx / d) * R; m.p.y = o.y + (dy / d) * R; m.p.z = o.z + (dz / d) * R; }
      }
      if (!moved) break;
    }
    for (const m of mine) at.set(m.id, m.p);
  });
  return { at, orbs };
}
/**
 * Where a technique's `n` variants stand: like moons round it, `dist` away, on a ring square to the line from its
 * orb's middle and tilted a little outwards, so that they sit on the outer side of their technique, evenly spaced.
 */
export function moonSpots(at: Point3, centre: Point3, n: number, dist: number): Point3[] {
  const out = norm({ x: at.x - centre.x, y: at.y - centre.y, z: at.z - centre.z });
  const u = Math.abs(out.y) < 0.9 ? norm(cross(out, { x: 0, y: 1, z: 0 })) : norm(cross(out, { x: 1, y: 0, z: 0 }));
  const v = cross(out, u);
  const spots: Point3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n + 0.4;
    const lift = 0.5, side = Math.sqrt(1 - lift * lift);
    spots.push({
      x: at.x + dist * (side * (u.x * Math.cos(a) + v.x * Math.sin(a)) + lift * out.x),
      y: at.y + dist * (side * (u.y * Math.cos(a) + v.y * Math.sin(a)) + lift * out.y),
      z: at.z + dist * (side * (u.z * Math.cos(a) + v.z * Math.sin(a)) + lift * out.z),
    });
  }
  return spots;
}
const cross = (a: Point3, b: Point3): Point3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Point3): Point3 => { const d = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / d, y: a.y / d, z: a.z / d }; };

/**
 * Where a point falls on the drawing when the scene is turned `yaw` round its upright axis and tipped `pitch` towards
 * the reader, seen from `eye` units in front of the middle; `reach` is how far the scene reaches from the middle, so
 * that z runs from 0 at the back to 1 at the front.
 */
export function project(p: Point3, yaw: number, pitch: number, eye: number, reach: number): Seen3 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy;
  // tipped towards the reader: the top comes nearer, so the front of the scene sinks on the drawing and is seen from
  // a little above
  const y2 = p.y * cp + z1 * sp, z2 = -p.y * sp + z1 * cp;
  // z2 grows towards the reader
  const s = eye / Math.max(eye * 0.2, eye - z2);
  return { x: x1 * s, y: y2 * s, s, z: Math.min(1, Math.max(0, (z2 + reach) / (2 * reach))) };
}
