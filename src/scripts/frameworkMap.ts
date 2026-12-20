// The frameworks: the mind map, as orbs (one for each field: each framework page has one). Each field's techniques gather in a ball of dots of their own,
// with clear space between the three; each group of a field takes a patch of its ball, in a shade of the field's
// colour, and each technique's variants stand round it as small dots, like moons. Faint lines join each technique to
// what it sits under and to what grew out of it; the links between fields cross the gaps, a little brighter; dashed
// lines join a technique to what spots or counters it. The fields are named on pills, the groups once the reader zooms in, and the
// techniques when pointed at, chosen, or zoomed in close. Choosing a technique lights its whole line of descent.
// Dragging moves the view (one finger on a screen; two fingers pinch to zoom). The orbs turn with a drag with the right
// mouse button, the two turn buttons, or Shift and the arrow keys: all the way round, and tipped short of upside down.
// On opening they turn a little, then go on turning slowly on their own until the reader does anything with the map
// (a click, a drag, the wheel, a key, the Tab key coming in, a button, a search); then they stay still until the
// reader presses the play button, which starts the slow turn again from where the orbs are. The
// slow turn waits while the map is out of sight, and never runs for a reader who asks for no motion. Nothing else
// happens while the reader drags: no text
// is selected, no menu opens and no dot is chosen. The layout and the sums for seeing it in depth are in
// src/lib/frameworkMap.ts.
import { select } from 'd3-selection';
import { zoom as zoomBehaviour, zoomIdentity, zoomTransform } from 'd3-zoom';
import type { D3ZoomEvent, ZoomTransform } from 'd3-zoom';
import 'd3-transition';
import type { TreeItem } from '../lib/frameworkData';
import { MAP_ZOOM, ORB_EYE, ORB_GAP, ORB_SPACE, boxesMeet, chain, clampTip, degrees, headSize, boxMeetsOutline, hull, isBridge, mapSpot, moonSpots, nearest, orbLayout, project, radiusFor, segmentMeetsBox, sizesDot, trim, webLinks } from '../lib/frameworkMap';
import type { Box, LinkKind, OrbField } from '../lib/frameworkMap';
import { EDGE, PAN, intoView } from '../lib/frameworkView';
import type { Seen } from '../lib/frameworkView';

export interface MapView {
  /** Mark the technique whose details are shown, or none. */
  pick(id: string | null): void;
  /** Mark the technique the search found, or none. */
  found(id: string | null): void;
  /** Bring a technique to the middle of what the reader sees, near enough to read. */
  centre(id: string): void;
  /** Move the map just enough that a technique is in sight and clear of the panel. */
  clear(id: string): void;
  focus(id: string): void;
  resize(): void;
  zoomBy(factor: number): void;
  fitAll(): void;
  /** Turn the orbs round their upright axis by `angle` (radians; positive turns their fronts to the right). */
  turnBy(angle: number): void;
  /** Start the slow turn again, from where the orbs are (never for a reader who asks for no motion). */
  play(): void;
  /** Stop the slow turn where it is. */
  pause(): void;
  destroy(): void;
}

interface Dot {
  id: string; item: TreeItem; field: string; group: number; groups: number; isGroup: boolean; isVariant: boolean; deg: number; r: number;
  /** a tool of the library, drawn round its technique while that is picked; the end of a short line out to a technique
   *  of another framework; and for both, the technique they stand round */
  isTool?: boolean; isAway?: boolean; up?: string;
  /** where it stands in the scene, and the middle of its orb */
  wx: number; wy: number; wz: number; ox: number; oz: number;
  /** where it falls on the drawing as the scene is turned now, how much larger it is drawn, and how near it is (0 to 1) */
  x: number; y: number; s: number; z: number;
}
interface Line { kind: LinkKind; cross: boolean; source: Dot; target: Dot; on: boolean; head: boolean }
/** a name on the drawing, in the window's own pixels */
interface Name { key: string; text: string; x: number; y: number; w: number; h: number; pill: boolean; field: string; strong: boolean }

/** how far the scene is tipped towards the reader at first (the most either way is TIP_MOST, in the sums) */
const PITCH = 0.25;
/** how much a turn moves: per pixel dragged, and per key press */
const DRAG_TURN = 0.006;
const KEY_TURN = Math.PI / 12;
/** a press that moves less than this many pixels is a click, not a drag (a finger drifts more than a mouse) */
const STILL = 4;
const STILL_TOUCH = 10;
/** past this zoom the dots stop growing on screen */
const DOT_K = 1.2;
const grow = (k: number) => Math.min(1, DOT_K / k);
/** the groups are named from this zoom on, and every technique in sight from this one */
const GROUP_K = 1.4;
const NAME_K = 2.4;
/** and every variant in sight from this one, closer still */
const VARIANT_K = 3.6;
/** a variant's dot, and how far it stands from its technique's, in the scene's own units */
const VARIANT_R = 2.2;
const MOON = 12;
/** a tool's dot, and how far the ring of tools stands from its technique (further for more tools) */
const TOOL_R = 1.5;
const TOOL_RING = 20;
/** the dot at the end of a line out to another framework, and the line's length */
const AWAY_R = 1.6;
const AWAY_LEN = 7;
/** the most technique names shown at once besides the lit ones */
const NAMES = 60;
/** the opening turn: how far, and how long (under five seconds, so it needs no pause control: WCAG 2.2 SC 2.2.2) */
const OPEN_TURN = 0.6;
const OPEN_MS = 3200;
/** then the slow turn: radians a second (a whole turn in about two minutes), reached gradually over SPIN_UP ms */
const SPIN = 0.05;
const SPIN_UP = 2000;
/** and how often it is drawn: at this speed a dot moves under half a pixel between drawings, so a few a second look
 * as smooth as sixty, for a fraction of the work (each drawing takes some milliseconds) */
const SPIN_FPS = 12;
/** zoomed in at least this far when a technique is brought to the middle */
const NEAR = 1.8;
/** the size of the names, and of the pills */
const TYPE = 12;
const PILL_TYPE = 12.5;

export function createMap(host: HTMLElement, data: TreeItem, on: { node(id: string): void; background?(): void; cover(): { right: number; bottom: number }; turning?(on: boolean): void }): MapView {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pan = still ? 0 : PAN;

  // what the reader has chosen, found, reached by keyboard and lit (set further down)
  let pickedId: string | null = null, foundId: string | null = null, keyId: string | null = null, litId: string | null = null;
  // --- the dots: every group and technique of each field (the fields are named on pills, not drawn as dots) ---
  const dots: Dot[] = [];
  const fields: OrbField[] = [];
  const fieldName = new Map<string, string>();
  const parentOf = new Map<string, string | null>();
  const all: TreeItem[] = [];
  const walk = (item: TreeItem, parent: string | null) => {
    parentOf.set(item.id, parent);
    all.push(item);
    for (const c of item.children ?? []) walk(c, item.id);
  };
  walk(data, null);
  for (const f of data.children ?? []) {
    const groups = f.children ?? [];
    const field: OrbField = { id: f.id, groups: [] };
    fields.push(field);
    fieldName.set(f.id, f.name);
    groups.forEach((g, gi) => {
      const spots: string[] = [];
      const make = (item: TreeItem, isGroup: boolean) => dots.push({
        id: item.id, item, field: f.id, group: gi, groups: groups.length, isGroup, isVariant: item.kind === 'variant', deg: 0, r: 0,
        wx: 0, wy: 0, wz: 0, ox: 0, oz: 0, x: 0, y: 0, s: 1, z: 0.5,
      });
      make(g, true);
      // a variant gets a dot of its own but no room in the orb: it stands beside its technique (placed below)
      // a tool gets no room in the orb either: it is drawn round its technique only while that is picked (below)
      const under = (item: TreeItem) => { for (const c of item.children ?? []) { if (c.kind === 'tool') continue; if (c.kind !== 'variant') spots.push(c.id); make(c, false); under(c); } };
      under(g);
      field.groups.push({ id: g.id, spots });
    });
  }
  const byId = new Map(dots.map((d) => [d.id, d]));
  /** the dot that stands for an item: its own, or for a field (drawn as an orb, not a dot) none */
  const spot = (id: string) => mapSpot(id, (i) => byId.has(i), parentOf);
  const raw = webLinks(all.map((i) => ({
    id: i.id, parent: parentOf.get(i.id) ?? null, to: i.to, related: i.related?.map((r) => r.id), counteredBy: i.counteredBy?.map((c) => c.id),
  }))).filter((l) => byId.has(l.source) && byId.has(l.target));
  // a dot's size counts the lines it had before variants and counters were drawn, so the map keeps its look
  const deg = degrees(raw.filter((l) => sizesDot(l, (id) => !!byId.get(id)?.isVariant)));
  for (const d of dots) {
    d.deg = deg.get(d.id) ?? 0;
    d.r = d.isGroup ? 5.5 : d.isVariant ? VARIANT_R : Math.min(4.5, radiusFor(d.deg, 2.4, 0.6));
  }
  const lines: Line[] = raw.map((l) => {
    const source = byId.get(l.source)!, target = byId.get(l.target)!;
    return { kind: l.kind, cross: isBridge(source.field, target.field), source, target, on: false, head: false };
  });
  // what grew out of what, and what each technique is linked to
  const from = new Map<string, string[]>(), to = new Map<string, string[]>();
  for (const d of dots) {
    if (d.item.from?.length) from.set(d.id, d.item.from.filter((id) => byId.has(id)));
    if (d.item.to?.length) to.set(d.id, d.item.to.filter((id) => byId.has(id)));
  }
  const near = new Map<string, Set<string>>(dots.map((d) => [d.id, new Set<string>()]));
  for (const l of lines) { near.get(l.source.id)!.add(l.target.id); near.get(l.target.id)!.add(l.source.id); }

  // --- where everything stands: worked out once ---
  const { at, orbs } = orbLayout(fields, ORB_SPACE, ORB_GAP);
  for (const d of dots) {
    if (d.isVariant) continue;
    const p = at.get(d.id)!, o = orbs.get(d.field)!.centre;
    d.wx = p.x; d.wy = p.y; d.wz = p.z; d.ox = o.x; d.oz = o.z;
  }
  // each technique's variants round it, like moons
  for (const d of dots) {
    const moons = (d.item.children ?? []).filter((c) => c.kind === 'variant');
    if (!moons.length) continue;
    const o = orbs.get(d.field)!.centre;
    moonSpots({ x: d.wx, y: d.wy, z: d.wz }, o, moons.length, MOON).forEach((p, i) => {
      const m = byId.get(moons[i].id)!;
      m.wx = p.x; m.wy = p.y; m.wz = p.z; m.ox = o.x; m.oz = o.z;
    });
  }
  // round a technique: the tools of the library that do it, drawn only while it is picked, and a short line out to
  // each technique of another framework it is linked to, which goes there when chosen
  const elsewhere = data.elsewhere ?? {};
  const awayOf = (item: TreeItem) => {
    const out = new Map<string, LinkKind>();
    for (const id of [...(item.from ?? []), ...(item.to ?? [])]) out.set(id, 'lineage');
    for (const r of item.related ?? []) if (!out.has(r.id)) out.set(r.id, 'related');
    for (const c of [...(item.counters ?? []), ...(item.counteredBy ?? [])]) if (!out.has(c.id)) out.set(c.id, 'counter');
    return [...out].filter(([id]) => elsewhere[id] && !byId.has(id));
  };
  const extra = (item: TreeItem, at: Dot, p: { x: number; y: number; z: number }, field: string, tool: boolean): Dot => {
    const d: Dot = {
      id: item.id, item, field, group: at.group, groups: at.groups, isGroup: false, isVariant: false, isTool: tool, isAway: !tool, up: at.id,
      deg: 0, r: tool ? TOOL_R : AWAY_R, wx: p.x, wy: p.y, wz: p.z, ox: at.ox, oz: at.oz, x: 0, y: 0, s: 1, z: 0.5,
    };
    dots.push(d);
    byId.set(d.id, d);
    near.set(d.id, new Set([at.id]));
    near.get(at.id)!.add(d.id);
    return d;
  };
  for (const d of [...dots]) {
    const o = orbs.get(d.field)!.centre, here = { x: d.wx, y: d.wy, z: d.wz };
    const tools = (d.item.children ?? []).filter((c) => c.kind === 'tool');
    if (tools.length) moonSpots(here, o, tools.length, TOOL_RING + tools.length * 0.3).forEach((p, i) => {
      lines.push({ kind: 'tree', cross: false, source: d, target: extra(tools[i], d, p, d.field, true), on: false, head: false });
    });
    const away = awayOf(d.item);
    if (away.length) moonSpots(here, o, away.length, AWAY_LEN).forEach((p, i) => {
      const [id, kind] = away[i], e = elsewhere[id];
      const item: TreeItem = { id: `away:${d.id}:${id}`, name: `${e.name} (${e.where})`, kind: 'technique', description: '', link: e.href };
      lines.push({ kind, cross: true, source: d, target: extra(item, d, p, e.field, false), on: false, head: false });
    });
  }
  /** the dots of the orb itself; the tools and the lines out are drawn round them */
  const base = dots.filter((d) => !d.isTool && !d.isAway);
  /** whether a dot is drawn now: a tool only round the technique that is picked */
  const showing = (d: Dot) => !d.isTool || d.up === pickedId;
  const reach = Math.max(1, ...base.map((d) => Math.hypot(d.wx, d.wy, d.wz)));
  const eye = reach * ORB_EYE;
  // on opening, the orbs start a little turned and come round to rest (straight away if the reader asks for no motion)
  const REST = 0.35;
  let yaw = still ? REST : REST - OPEN_TURN, pitch = PITCH;
  /** where the orbs are being turned to; the same as yaw when they are still */
  let aim = yaw;
  let tween = 0;

  // --- the drawing ---
  const svg = select(host).insert('svg', ':first-child').attr('class', 'fw-svg fw-map').attr('role', 'group')
    .attr('aria-label', 'Mind map of techniques, as an orb. It turns slowly until you use the map. Drag to move; drag with the right mouse button to turn it. The arrow keys move to the nearest technique that way; with Shift they turn the orb.');
  const svgEl = svg.node()!;
  const defs = svg.append('defs');
  const head = defs.append('marker');
  head
    .attr('id', 'fw-orb-arrow').attr('viewBox', '0 0 8 8').attr('refX', 7.5).attr('refY', 4)
    .attr('markerWidth', 7).attr('markerHeight', 7).attr('markerUnits', 'userSpaceOnUse').attr('orient', 'auto')
    .append('path').attr('d', 'M0,0.8L7.6,4L0,7.2z');
  const vis = svg.append('g');
  const lineSel = vis.append('g').attr('class', 'fw-orb-lines').selectAll<SVGLineElement, Line>('line').data(lines).enter().append('line')
    .attr('class', (l) => `fw-orb-line is-${l.kind}${l.cross ? ' is-cross' : ''}${l.target.isTool ? ' is-tool' : ''}${l.target.isAway ? ' is-away' : ''}`);
  const dotSel = vis.append('g').attr('class', 'fw-orb-dots').selectAll<SVGCircleElement, Dot>('circle').data(dots).enter().append('circle')
    .attr('class', (d) => `fw-orb-dot is-${d.field}${d.isGroup ? ' is-group' : ''}${d.isVariant ? ' is-variant' : ''}${d.isTool ? ' is-tool' : ''}${d.isAway ? ' is-away' : ''}`)
    // one stop for the Tab key in the whole map; the arrow keys go between techniques
    .attr('tabindex', (_d, i) => (i === 0 ? 0 : -1))
    .attr('role', 'button')
    .attr('aria-label', (d) => `${d.item.name}${d.isTool ? ', a tool' : ''}${d.item.active ? ', active' : ''}${d.item.grey ? ', a grey area' : ''}`)
    // each group a shade of its field's colour: from darker to lighter round the field
    .style('fill', (d) => {
      // a tool, the end of a line out and a grey-area dot take their look from the style sheet
      if (d.isTool || d.isAway) return null;
      const t = d.groups > 1 ? d.group / (d.groups - 1) : 0.5;
      return t < 0.5
        ? `color-mix(in oklch, var(--orb-c), var(--orb-dark) ${Math.round((0.5 - t) * 110)}%)`
        : `color-mix(in oklch, var(--orb-c), var(--orb-light) ${Math.round((t - 0.5) * 120)}%)`;
    });
  // a tool, and the end of a line out, say on hover what they are and where a click goes; a grey-area dot says so
  dotSel.filter((d) => !!(d.isTool || d.isAway)).append('title')
    .text((d) => (d.isTool ? `${d.item.name}: open its panel` : d.isAway ? `${d.item.name}: open it there` : d.item.name));
  // the marks of the technique chosen, found, and reached by keyboard: rings just outside the dot
  const rings = vis.append('g').attr('class', 'fw-orb-rings');
  const ring = (kind: string) => rings.append('circle').attr('class', `fw-orb-ring is-${kind}`).attr('display', 'none');
  const pickedRing = ring('picked'), foundRing = ring('found'), keyRing = ring('key');
  // the names lie over the drawing, in the window's own pixels, so they keep their size at any zoom
  const nameLayer = svg.append('g').attr('class', 'fw-orb-names').attr('aria-hidden', 'true');

  // --- what is lit: the technique pointed at or chosen, its whole line of descent, and what it is linked to ---
  foundId = null; keyId = null; litId = null;
  let lit = new Set<string>();
  /** set while the dots are put in order of nearness, when the keyboard's leaving and coming back are not real */
  let keep = false;
  function light(id: string | null) {
    litId = id && byId.has(id) ? id : null;
    svg.classed('is-lit', !!litId);
    if (!litId) lit = new Set();
    else {
      const line = chain(litId, from, to);
      lit = new Set([...line, ...near.get(litId)!]);
      for (const l of lines) {
        l.head = l.kind === 'lineage' && line.has(l.source.id) && line.has(l.target.id);
        l.on = l.head || l.source.id === litId || l.target.id === litId;
      }
    }
    if (!litId) for (const l of lines) { l.on = false; l.head = false; }
    dotSel.classed('is-on', (d) => lit.has(d.id));
    lineSel.classed('is-on', (l) => l.on).attr('marker-end', (l) => (l.head ? 'url(#fw-orb-arrow)' : null));
    // the lit lines come to the front of the lines
    lineSel.filter((l) => l.on).raise();
    draw();
  }

  /** works out where every dot falls as the scene is turned now, and draws the dots, lines, marks and names there */
  function draw(t: ZoomTransform = zoomTransform(svgEl)) {
    const k = t.k, g = grow(k);
    for (const d of dots) Object.assign(d, project({ x: d.wx, y: d.wy, z: d.wz }, yaw, pitch, eye, reach));
    dotSel
      .attr('display', (d) => (showing(d) ? null : 'none'))
      .attr('cx', (d) => d.x.toFixed(1)).attr('cy', (d) => d.y.toFixed(1))
      .attr('r', (d) => (d.r * d.s * g).toFixed(2))
      // the further a dot, a little fainter: never below 0.9, so the darkest shade keeps 3:1 against the ground
      .attr('fill-opacity', (d) => (0.9 + 0.1 * d.z).toFixed(2));
    lineSel
      .attr('display', (l) => (showing(l.target) ? null : 'none'))
      .attr('x1', (l) => l.source.x.toFixed(1)).attr('y1', (l) => l.source.y.toFixed(1))
      .each(function (l) {
        // a lit line that grew into something stops at the rim of that dot, where its arrow-head goes
        const end = l.head ? trim(l.source, l.target, l.target.r * l.target.s * g + 1.5 / k) : l.target;
        this.setAttribute('x2', end.x.toFixed(1));
        this.setAttribute('y2', end.y.toFixed(1));
      })
      .attr('stroke-opacity', (l) => (l.on ? 0.85 : (l.kind === 'counter' ? 0.45 : l.cross ? 0.22 : 0.14) * (0.35 + 0.65 * (l.source.z + l.target.z) / 2)).toFixed(3));
    const size = headSize(k);
    head.attr('markerWidth', size).attr('markerHeight', size);
    // the nearer dots are drawn over the further ones; the lit ones over all
    // (moving the focused dot in the page takes the keyboard off it: put it back, as if it had never left)
    const had = document.activeElement;
    keep = true;
    dotSel.sort((a, b) => (lit.has(a.id) ? 1 : 0) - (lit.has(b.id) ? 1 : 0) || a.z - b.z);
    if (had instanceof SVGElement && had.isConnected && document.activeElement !== had) had.focus({ preventScroll: true });
    keep = false;
    for (const [sel, id, gap] of [[pickedRing, pickedId, 3.5], [foundRing, foundId, 3.5], [keyRing, keyId, 6]] as const) {
      const d = id ? byId.get(id) : undefined;
      sel.attr('display', d ? null : 'none');
      if (d) sel.attr('cx', d.x).attr('cy', d.y).attr('r', d.r * d.s * g + gap / k);
    }
    names(t);
  }

  // --- the names: the fields on pills, always; the groups on pills once zoomed in; the techniques that are lit,
  // pointed at or found, and every technique in sight once zoomed in close. No name goes over another, under the
  // controls, or out of sight; the nearer and the lit ones are placed first. ---
  const widths = new Map<string, number>();
  const measure = nameLayer.append('text').attr('class', 'fw-orb-name').attr('visibility', 'hidden');
  const widthOf = (text: string, size: number, weight = 500) => {
    const key = `${size}|${weight}|${text}`;
    let w = widths.get(key);
    if (w === undefined) {
      measure.style('font-size', `${size}px`).style('font-weight', weight).text(text);
      w = (measure.node()!.getComputedTextLength() || text.length * size * 0.55);
      widths.set(key, w);
    }
    return w;
  };
  /** the controls that float over the drawing, in the drawing's own pixels */
  function covers(): Box[] {
    const at = svgEl.getBoundingClientRect();
    const fw = host.closest('.fw') ?? host;
    return [...fw.querySelectorAll('.fw-view, .fw-zoom, .fw-panel.open')]
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width)
      .map((r) => ({ x: r.left - at.left - 6, y: r.top - at.top - 6, w: r.width + 12, h: r.height + 12 }));
  }
  function names(t: ZoomTransform) {
    const s = seen();
    const view: Box = { x: 4, y: 4, w: s.width - 8, h: s.height - 8 };
    const taken: Box[] = covers();
    const out: Name[] = [];
    const k = t.k, g = grow(k);
    // the dots a name must not cover: the lit ones while something is lit, else those at the front
    const discs = dots
      .filter((d) => showing(d) && ((litId ? lit.has(d.id) : d.z > 0.55) || d.id === foundId || d.id === keyId))
      .map((d) => ({ x: t.x + d.x * k, y: t.y + d.y * k, r: d.r * d.s * g * k + 2 }));
    const onDisc = (b: Box) => discs.some((c) => {
      const nx = Math.max(b.x, Math.min(c.x, b.x + b.w)), ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
      return (c.x - nx) ** 2 + (c.y - ny) ** 2 < c.r * c.r;
    });
    const clear = (b: Box) => b.x >= view.x && b.y >= view.y && b.x + b.w <= view.x + view.w && b.y + b.h <= view.y + view.h && !taken.some((o) => boxesMeet(b, o, 3));
    // the lit lines, on screen: a name keeps off them, so the whole line of descent stays in sight
    const litLines = lines.filter((l) => l.on).map((l) => ({
      x1: t.x + l.source.x * k, y1: t.y + l.source.y * k, x2: t.x + l.target.x * k, y2: t.y + l.target.y * k,
    }));
    const offLines = (b: Box) => !litLines.some((l) => segmentMeetsBox(l, b, 1));
    // the fan of tools round the picked technique: no name but the technique's own goes inside it, where it would
    // lie across the spokes
    const sx = (d: Dot) => t.x + d.x * t.k, sy = (d: Dot) => t.y + d.y * t.k;
    const fanDots = dots.filter((d) => d.isTool && showing(d));
    const fan = fanDots.length ? hull([fanDots[0], ...fanDots].map((d, i) => (i === 0 ? byId.get(d.up!)! : d)).map((d) => ({ x: sx(d), y: sy(d) }))) : [];
    const offFan = (b: Box) => !boxMeetsOutline(fan, b, 2);
    const fits = (b: Box) => clear(b) && !onDisc(b) && offLines(b) && offFan(b);
    // a lit name with no room off the lines still stands on its own backing, rather than not being named
    const fitsAtAll = (b: Box) => clear(b) && !onDisc(b);
    const place = (n: Name) => { taken.push(n); out.push(n); };
    // the fields are not named on the map: the page heading already names it
    // the dots that may be named, the lit and the nearest first
    const want: Dot[] = [];
    for (const d of dots) {
      if (!showing(d)) continue;
      const shown = lit.has(d.id) || d.id === foundId || d.id === keyId;
      // the end of a line out is named only while its technique is lit
      if (d.isAway && !shown) continue;
      if (shown || (d.isGroup && k >= GROUP_K && d.z > 0.4) || (!d.isGroup && k >= (d.isVariant ? VARIANT_K : NAME_K) && d.z > 0.45)) want.push(d);
    }
    // a technique is named before its variants
    const rank = (d: Dot) => (d.id === litId ? 4 : d.id === pickedId || d.id === foundId || d.id === keyId ? 3 : lit.has(d.id) ? 2 : d.isGroup ? 1 : d.isVariant ? -1 : d.isTool ? -2 : 0);
    want.sort((a, b) => rank(b) - rank(a) || b.z - a.z);
    let plain = 0;
    for (const d of want) {
      const strong = rank(d) >= 2;
      if (!strong && !d.isGroup && plain >= NAMES) continue;
      const x = sx(d), y = sy(d), r = d.r * d.s * g * k;
      const text = d.item.name;
      let b: Box | null = null;
      if (d.isGroup && !strong) {
        // a group on a pill, just above its dot
        const w = widthOf(text, TYPE, 600) + 26, h = TYPE + 10;
        const tryAt = [{ x: x - w / 2, y: y - r - h - 4 }, { x: x - w / 2, y: y + r + 4 }];
        b = tryAt.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), w, h })).find(fits) ?? null;
        if (b) place({ key: d.id, text, ...b, pill: true, field: d.field, strong: false });
        continue;
      }
      const w = widthOf(text, TYPE, strong ? 600 : 500), h = TYPE + 4;
      // beside, above or below the dot; then at its corners; then a line further out above or below
      const tryAt = [
        { x: x + r + 5, y: y - h / 2 }, { x: x - r - 5 - w, y: y - h / 2 },
        { x: x - w / 2, y: y - r - 3 - h }, { x: x - w / 2, y: y + r + 3 },
        { x: x + r + 2, y: y - r - 2 - h }, { x: x - r - 2 - w, y: y - r - 2 - h },
        { x: x + r + 2, y: y + r + 2 }, { x: x - r - 2 - w, y: y + r + 2 },
        { x: x - w / 2, y: y - r - 6 - 2 * h }, { x: x - w / 2, y: y + r + 6 + h },
      ];
      // the technique at the heart of a fan of tools is named just below the fan, or just above it
      if (fan.length && fanDots[0].up === d.id) {
        const lo = Math.max(...fan.map((p) => p.y)), hi = Math.min(...fan.map((p) => p.y));
        tryAt.unshift({ x: x - w / 2, y: lo + 6 }, { x: x - w / 2, y: hi - 6 - h });
      }
      // only a lit, found or focused name goes further than the four sides: the others are simply left out
      const boxes = tryAt.slice(0, strong ? tryAt.length : 4).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), w, h }));
      // the one searched for, chosen or reached by keyboard is always named: in a crowd it may lie over an unlit dot
      // a tool is named only off the fan and its spokes, or not at all: its card and the tree list every one
      b = d.isTool ? boxes.find(fits) ?? null : boxes.find(fits) ?? (strong ? boxes.find(fitsAtAll) : undefined) ?? (rank(d) >= 3 ? boxes.find(clear) : undefined) ?? null;
      if (!b) continue;
      place({ key: d.id, text, ...b, pill: false, field: d.field, strong });
      if (!strong) plain++;
    }
    // a name that changes between a pill and plain text is made afresh, so it never keeps the other's parts
    const sel = nameLayer.selectAll<SVGGElement, Name>('g.fw-orb-label').data(out, (n) => `${n.key}|${n.pill ? 1 : 0}`);
    sel.exit().remove();
    const made = sel.enter().append('g').attr('class', (n) => `fw-orb-label is-${n.field}${n.pill ? ' is-pill' : ''}`);
    // every name stands on a backing of the ground's colour, so no line shows through it
    made.append('rect').attr('class', (n) => (n.pill ? 'fw-orb-pill' : 'fw-orb-back'));
    made.filter((n) => n.pill).append('circle').attr('class', 'fw-orb-pill-dot');
    made.append('text').attr('class', 'fw-orb-name');
    const both = made.merge(sel);
    both.classed('is-strong', (n) => n.strong);
    both.attr('transform', (n) => `translate(${n.x},${n.y})`);
    both.select('rect.fw-orb-pill').attr('width', (n) => n.w).attr('height', (n) => n.h).attr('rx', (n) => n.h / 2);
    both.select('rect.fw-orb-back').attr('x', -2).attr('width', (n) => n.w + 4).attr('height', (n) => n.h).attr('rx', 3);
    both.select('circle').attr('cx', 11).attr('cy', (n) => n.h / 2).attr('r', 3.5);
    both.select('text')
      .style('font-size', (n) => `${n.pill && n.key.startsWith('f:') ? PILL_TYPE : TYPE}px`)
      .attr('x', (n) => (n.pill ? 20 : 0)).attr('y', (n) => n.h / 2).attr('dy', '0.35em')
      .text((n) => n.text);
  }

  // --- what the reader can see ---
  let box = { width: 1280, height: 800 };
  /** whether the reader has moved the view yet: until then, all of it is kept in sight as the window changes */
  let moved = false;
  const seen = (): Seen => {
    const below = window.innerHeight - svgEl.getBoundingClientRect().top;
    return { width: box.width, height: below > 0 ? Math.min(box.height, below) : box.height, ...on.cover() };
  };
  /** all three orbs, as they are turned to rest, in the middle of what the reader can see, with room for the pills */
  function whole(): ZoomTransform {
    const s = seen();
    const w = s.width - (s.right ?? 0), h = s.height - (s.bottom ?? 0);
    const seenAt = base.map((d) => project({ x: d.wx, y: d.wy, z: d.wz }, aim, pitch, eye, reach));
    const m = 12 + Math.max(...base.map((d) => d.r * 1.5));
    const x0 = Math.min(...seenAt.map((p) => p.x)) - m, x1 = Math.max(...seenAt.map((p) => p.x)) + m;
    const y0 = Math.min(...seenAt.map((p) => p.y)) - m, y1 = Math.max(...seenAt.map((p) => p.y)) + m;
    // no field pills above the orbs, so no room is kept for them
    const room = 0;
    const k = Math.min(MAP_ZOOM[1], Math.max(MAP_ZOOM[0], Math.min(w / (x1 - x0), (h - room) / (y1 - y0)) * 0.92));
    return zoomIdentity.translate(w / 2 - ((x0 + x1) / 2) * k, room + (h - room) / 2 - ((y0 + y1) / 2) * k).scale(k);
  }

  // --- zoom: the wheel, and two fingers on a screen; d3-zoom moves between two views along its own smooth path ---
  const zoom = zoomBehaviour<SVGSVGElement, unknown>().scaleExtent([MAP_ZOOM[0], MAP_ZOOM[1] * 2])
    // one finger or a mouse button held down turns the orbs instead (below)
    .filter((e: Event) => e.type === 'wheel' || (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent && e.touches.length > 1))
    .on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      if (event.sourceEvent) {
        moved = true; settle();
        // zoomed by the wheel in the middle of a drag: the drag goes on from the new view, not back to the old one
        if (grip && !grip.turn) { grip.t = event.transform; grip.x = grip.lx; grip.y = grip.ly; goTo = null; }
      }
      vis.attr('transform', event.transform.toString());
      draw(event.transform);
    });
  svg.call(zoom);
  svg.on('dblclick.zoom', null);

  function resize() {
    const r = svgEl.getBoundingClientRect();
    if (r.width && r.height) box = { width: Math.round(r.width), height: Math.round(r.height) };
    svg.attr('viewBox', `0 0 ${box.width} ${box.height}`);
    if (!moved) svg.call(zoom.transform, whole());
    else draw();
  }

  // --- turning ---
  /** turn the orbs to `to`, smoothly unless the reader asks for no motion, then do `then` */
  function turnTo(to: number, ms = 350, then?: () => void, ease = (u: number) => 1 - (1 - u) ** 3) {
    cancelAnimationFrame(tween);
    aim = to;
    const from = yaw;
    if (still || ms <= 0) { yaw = to; draw(); then?.(); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const u = Math.min(1, (now - t0) / ms);
      yaw = from + (to - from) * ease(u);
      draw();
      if (u < 1) tween = requestAnimationFrame(step);
      else then?.();
    };
    tween = requestAnimationFrame(step);
  }
  /** whether the orbs turn on their own: the opening turn, then the slow turn; any use of the map stops them where
   * they are, until the play button starts the slow turn again */
  let opening = false;
  /** whether the map is on screen: the slow turn waits while it is not (hidden by the Tree, or scrolled away) */
  let inSight = true, spinning = false, opened = false;
  function spin() {
    if (!opening || !opened || spinning || !inSight) return;
    spinning = true;
    const t0 = performance.now();
    let last = t0;
    const step = (now: number) => {
      if (!opening || !inSight) { spinning = false; return; }
      if (now - last >= 1000 / SPIN_FPS - 4) {
        // a long gap (a background tab) is not made up in one jump
        const dt = Math.min(0.25, (now - last) / 1000);
        last = now;
        yaw += SPIN * Math.min(1, (now - t0) / SPIN_UP) * dt;
        aim = yaw;
        draw();
      }
      tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  }
  const sight = new IntersectionObserver(([e]) => { inSight = e.isIntersecting; if (inSight) spin(); });
  sight.observe(svgEl);
  function settle() {
    if (!opening) return;
    opening = false;
    spinning = false;
    cancelAnimationFrame(tween);
    aim = yaw;
    on.turning?.(false);
  }
  function play() {
    if (still || opening) return;
    // a turn from the buttons still under way ends where it has got to; the slow turn eases in from there
    cancelAnimationFrame(tween);
    aim = yaw;
    opening = opened = true;
    on.turning?.(true);
    spin();
  }
  function turnBy(angle: number) {
    settle();
    moved = true;
    // a press during a turn adds to where that turn was going, not to where it had got to
    turnTo(aim + angle);
  }

  // --- dragging: a drag with the left button moves the view; with the right button it turns the orbs. One finger on a
  // screen moves the view, two pinch (d3-zoom, above). A press that hardly moves is a click on what was pressed. ---
  const pressed = new Set<number>();
  let grip: { x: number; y: number; lx: number; ly: number; yaw: number; pitch: number; t: ZoomTransform; turn: boolean; id: number; far: boolean; dot: Dot | null } | null = null;
  /** one drawing per frame however often the pointer moves */
  let frame = 0;
  let goTo: ZoomTransform | null = null;
  const drawSoon = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      if (goTo) { const t = goTo; goTo = null; svg.call(zoom.transform, t); } else draw();
    });
  };
  // while a drag lasts, nothing on the page is selected (the map itself never is: framework.css)
  const noSelect = (e: Event) => e.preventDefault();
  const root = document.documentElement;
  const letGo = () => {
    grip = null;
    goTo = null;
    svg.classed('is-turning', false).classed('is-moving', false);
    root.classList.remove('fw-dragging');
    document.removeEventListener('selectstart', noSelect, true);
    removeEventListener('pointerup', outside);
    removeEventListener('pointercancel', outside);
    removeEventListener('blur', outside);
  };
  // let go off the map before the map took hold of the pointer, or the window lost the pointer: the drag ends there
  // too (heard after the map's own handlers, which have already ended it if the pointer was over the map)
  function outside(e: Event) {
    if (e instanceof PointerEvent) pressed.delete(e.pointerId);
    else pressed.clear();
    if (grip) letGo();
  }
  svg
    .on('wheel.settle keydown.settle focusin.settle', () => settle())
    // no menu over the map: the right button turns the orbs
    .on('contextmenu.turn', (e: MouseEvent) => e.preventDefault())
    // nor is any part of the drawing picked up and dragged away
    .on('dragstart.turn', (e: DragEvent) => e.preventDefault())
    .on('pointerdown.turn', (e: PointerEvent) => {
      settle();
      // the left button (or a finger or pen) and the right; not the middle
      if (e.button !== 0 && e.button !== 2) return;
      pressed.add(e.pointerId);
      // a second finger is for zooming: stop moving
      if (pressed.size > 1) { letGo(); return; }
      if (e.pointerType === 'mouse') {
        // whatever was selected on the page goes, as with any click, and nothing new is begun
        getSelection()?.removeAllRanges();
        root.classList.add('fw-dragging');
        document.addEventListener('selectstart', noSelect, true);
      }
      addEventListener('pointerup', outside);
      addEventListener('pointercancel', outside);
      addEventListener('blur', outside);
      // the hand takes over from a turn by the buttons, from where that turn had got to
      cancelAnimationFrame(tween);
      aim = yaw;
        const dot = (e.target as Element).closest?.('.fw-orb-dot');
      grip = {
        x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, yaw, pitch, t: zoomTransform(svgEl),
        turn: e.pointerType !== 'touch' && e.button === 2,
        id: e.pointerId, far: false, dot: dot ? (select(dot).datum() as Dot) : null,
      };
    })
    .on('pointermove.turn', (e: PointerEvent) => {
      if (!grip || e.pointerId !== grip.id) return;
      // the button was let go outside the map, where the map did not hear it
      if (e.pointerType === 'mouse' && e.buttons === 0) { pressed.delete(e.pointerId); letGo(); return; }
      grip.lx = e.clientX; grip.ly = e.clientY;
      const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
      if (!grip.far && Math.hypot(dx, dy) < (e.pointerType === 'touch' ? STILL_TOUCH : STILL)) return;
      if (!grip.far) {
        grip.far = true;
        // Capture throws NotFoundError when the pointer is no longer active (it was lifted between events);
        // the drag still works without it, so it is not fatal.
        try { svgEl.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
        svg.classed(grip.turn ? 'is-turning' : 'is-moving', true);
        light(pickedId);
      }
      moved = true;
      if (grip.turn) {
        yaw = aim = grip.yaw + dx * DRAG_TURN;
        pitch = clampTip(grip.pitch + dy * DRAG_TURN);
          } else {
        // the view follows the pointer: the point pressed stays under it
        goTo = grip.t.translate(dx / grip.t.k, dy / grip.t.k);
      }
      drawSoon();
    })
    .on('pointerup.turn pointercancel.turn', (e: PointerEvent) => {
      pressed.delete(e.pointerId);
      const was = grip;
      if (!was || e.pointerId !== was.id) return;
      letGo();
      // a drag, a cancelled press or a right click chooses nothing
      if (was.far || e.type === 'pointercancel' || was.turn) return;
      if (was.dot) choose(was.dot.id);
      else on.background?.();
    })
    .on('lostpointercapture.turn', (e: PointerEvent) => {
      if (grip?.far && e.pointerId === grip.id) { pressed.delete(e.pointerId); letGo(); }
    });

  /** a dot chosen: the end of a line out goes to that technique's own framework; anything else is the page's to show */
  function choose(id: string) {
    const d = byId.get(id);
    if (d?.isAway && d.item.link) location.assign(d.item.link);
    else on.node(id);
  }

  // --- the reader's pointer and keyboard on the dots ---
  function focus(id: string) {
    dotSel.filter((d) => d.id === id).each(function () { this.focus({ preventScroll: true }); });
  }
  dotSel
    // pointing at a dot lights its line of descent, while nothing is being dragged
    .on('mouseenter', (_e: MouseEvent, d) => { if (!grip?.far) light(d.id); })
    .on('mouseleave', () => { if (!grip?.far) light(pickedId); })
    // a click with no pointer behind it (a screen reader or voice control pressing the button) chooses the dot; a real
    // press is chosen on pointerup, above
    .on('click', (event: MouseEvent, d) => { if (event.detail === 0) choose(d.id); })
    .on('keydown', (event: KeyboardEvent, d) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose(d.id);
      } else if (event.altKey || event.ctrlKey || event.metaKey) {
        // the browser's own shortcuts (Alt with an arrow goes back a page) are left alone
        return;
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        if (event.shiftKey) {
          // Shift with an arrow turns the orbs: round, or tipped towards or away from the reader
          moved = true;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') turnBy((event.key === 'ArrowLeft' ? -1 : 1) * KEY_TURN);
          else { pitch = clampTip(pitch + (event.key === 'ArrowUp' ? -1 : 1) * KEY_TURN); draw(); }
          return;
        }
        // to the nearest dot that way, of those on the half of their orb that faces the reader
        const mid = new Map(fields.map((f) => [f.id, project(orbs.get(f.id)!.centre, yaw, pitch, eye, reach).z]));
        const next = nearest(d.id, event.key, dots.filter((n) => n === d || (showing(n) && !n.isAway && n.z >= (mid.get(n.field) ?? mid.get(d.field) ?? 0))));
        if (next !== d.id) focus(next);
      }
    })
    .on('focus', function (_e: FocusEvent, d) {
      if (keep) return;
      // the Tab key comes back to wherever the keyboard last was in the map
      dotSel.attr('tabindex', (n) => (n === d ? 0 : -1));
      keyId = this.matches(':focus-visible') ? d.id : null;
      light(d.id);
      if (!keyId) return;
      // the keyboard has come to a dot that is out of sight or too small to read: bring it near
      const t = zoomTransform(svgEl);
      const off = intoView({ x: t.x + d.x * t.k, y: t.y + d.y * t.k }, seen(), EDGE);
      if (off.x || off.y || t.k < 1) centre(d.id);
    })
    .on('blur', () => { if (keep) return; keyId = null; light(pickedId); });

  /** bring a dot round to the front of its orb if it is on the far side, then to the middle of the view */
  function centre(id: string) {
    const d = byId.get(spot(id) ?? '');
    if (!d) return;
    settle();
    moved = true;
    const go = () => {
      const s = seen();
      const k = Math.max(zoomTransform(svgEl).k, NEAR);
      const to = { x: (s.width - (s.right ?? 0)) / 2 - d.x * k, y: (s.height - (s.bottom ?? 0)) / 2 - d.y * k };
      svg.transition().duration(pan).call(zoom.transform, zoomIdentity.translate(to.x, to.y).scale(k));
    };
    // facing away inside its orb: turn the least way that brings it round to face the reader
    const vx = d.wx - d.ox, vz = d.wz - d.oz;
    if (-vx * Math.sin(yaw) + vz * Math.cos(yaw) < 0) {
      const face = -Math.atan2(vx, vz);
      const turn = Math.atan2(Math.sin(face - yaw), Math.cos(face - yaw));
      turnTo(yaw + turn, 500, go);
    } else go();
  }

  draw(zoomIdentity);
  resize();
  if (!still) {
    // the opening turn: once, a little way, slowing down; then the slow turn, until the reader takes over
    opening = true;
    turnTo(REST, OPEN_MS, () => { opened = true; spin(); }, (u) => 1 - (1 - u) ** 2);
  }

  return {
    pick(id) {
      if (id) settle();
      pickedId = id ? spot(id) : null;
      dotSel.classed('is-picked', (d) => d.id === pickedId);
      light(pickedId);
    },
    found(id) {
      if (id) settle();
      foundId = id ? spot(id) : null;
      dotSel.classed('is-found', (d) => d.id === foundId);
      draw();
    },
    centre,
    clear(id) {
      const d = byId.get(spot(id) ?? '');
      if (!d) return;
      settle();
      const t = zoomTransform(svgEl);
      const s = seen(), x = t.x + d.x * t.k, y = t.y + d.y * t.k;
      const off = intoView({ x, y }, s, EDGE);
      if (!off.x && !off.y) return;
      // under the card, or too near its edge: brought to the middle of what is left in sight, so that its line of
      // descent has room round it to be named
      moved = true;
      const to = { x: (s.width - (s.right ?? 0)) / 2 - x, y: (s.height - (s.bottom ?? 0)) / 2 - y };
      svg.transition().duration(still ? 0 : 300).call(zoom.translateBy, to.x / t.k, to.y / t.k);
    },
    focus(id) { focus(byId.has(id) ? id : pickedId ?? dots[0].id); },
    resize,
    zoomBy(factor) {
      settle();
      moved = true;
      const s = seen();
      svg.transition().duration(still ? 0 : 200).call(zoom.scaleBy, factor, [(s.width - (s.right ?? 0)) / 2, (s.height - (s.bottom ?? 0)) / 2]);
    },
    fitAll() { settle(); moved = false; svg.transition().duration(pan).call(zoom.transform, whole()); },
    turnBy,
    play,
    pause: settle,
    destroy() {
      opening = false;
      sight.disconnect();
      cancelAnimationFrame(tween);
      cancelAnimationFrame(frame);
      letGo();
      svg.interrupt();
      svg.on('.zoom', null).on('.turn', null).on('.settle', null);
      svg.remove();
    },
  };
}
