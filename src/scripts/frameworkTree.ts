// OSINT Framework 2.0: the tree drawing. A left-to-right tree with a circle for every item and a curved line to
// each child, one column for each level; a click opens or closes a branch; drag to move it, scroll to zoom.
//
// Adapted from the OSINT Framework's arf.js (lines 1 to 294 and 381 to 404). Copyright (c) 2017 Justin Nordine,
// MIT licence: public/licences/osint-framework.txt. Each part names the lines of arf.js it follows.
//
// Where it leaves arf.js, it is to mend something a reader would trip on (the original's
// behaviour, not its faults). The sums are in src/lib/frameworkView.ts:
// - names never overlap: every name is on the left of its circle, each level is as far from the last as its
//   longest name needs, a line stops short of the name it leads to, and rows keep a least distance;
// - the drawing's units are the window's pixels, so names are as large on a phone as on a desk;
// - a branch opens in under half a second, its nodes fading in whole as they leave their parent, and the node the
//   reader clicked stays where it is while the tree makes room round it;
// - colours are set by classes (src/styles/framework.css), so a change of theme needs no redraw.
import { hierarchy, tree as treeLayout } from 'd3-hierarchy';
import type { HierarchyPointNode } from 'd3-hierarchy';
import { linkHorizontal } from 'd3-shape';
import { select } from 'd3-selection';
import type { Selection } from 'd3-selection';
import { zoom as zoomBehaviour, zoomIdentity, zoomTransform } from 'd3-zoom';
import type { D3ZoomEvent } from 'd3-zoom';
import 'd3-transition';
import type { TreeItem } from '../lib/frameworkData';
import { DURATION, EDGE, HEIGHT, NAME_GAP, NAME_SIZE, NARROW, PAN, RADIUS, ROW, RADIUS_FOUND, WIDTH, ZOOM_RANGE, briefName, centreOn, columns, curveFor, easeOut, fit, intoView, lineStop, offControls, rootSet, rootMark, rowSpread, rowsFor, roomFor, showKids, wayTo } from '../lib/frameworkView';
import type { Control, Seen, Spot } from '../lib/frameworkView';

export type TreeNode = HierarchyPointNode<TreeItem> & {
  /** where the node was drawn last, for the next move to start from */
  x0: number; y0: number;
  /** it was in the drawing after the last redraw */
  shown?: boolean;
  /** the children of a closed branch */
  _children?: TreeNode[];
  /** the search has just brought the reader here */
  found?: boolean;
  /** its details are in the panel */
  picked?: boolean;
  /** its place in reading order, each node before the ones under it */
  order?: number;
  /** how wide its name is drawn */
  w: number;
  /** where the line to it stops curving, and where that line ends */
  bend: number; stop: number;
};
type Link = { source: TreeNode; target: TreeNode };

export interface TreeView {
  root: TreeNode;
  /** every node but the root, open or not, in the order the tree was read */
  all: TreeNode[];
  /** Redraw. With `hold`, that node stays where the reader sees it (and clear of any panel) while the tree moves round it. */
  update(hold?: TreeNode): void;
  toggle(d: TreeNode): void;
  reveal(d: TreeNode): void;
  clearFound(): void;
  /** Open the branches above a node (and the node itself when `self` is set and it is a branch) without closing any other. Redraw with update(). */
  openTo(d: TreeNode, self?: boolean): void;
  /** The branches open now, the root and the one field a framework is made of left out. */
  openBranches(): TreeNode[];
  /** Close every branch, as the tree was when the page opened, and fit it in the window. */
  reset(): void;
  /** Move the drawing so the node is in the middle of what the reader sees, at the zoom it has. */
  centre(d: TreeNode): void;
  /** Put the keyboard on a node, if it is in the drawing. */
  focus(d: TreeNode): void;
  /** The window has changed size: show the drawing in the box's new shape. */
  resize(): void;
  /** Zoom in or out about the middle of what the reader sees: 1.4 is a step in, 1 / 1.4 a step out. */
  zoomBy(factor: number): void;
  /** Bring everything now open into view. */
  fitAll(): void;
  destroy(): void;
}

export const hasKids = (d: TreeNode): boolean => !!(d.children || d._children);

/** how wide the Reset button is, before it shows */
const RESET = 64;
/** `cover` says how much of the drawing's box a panel is hiding, on the right or along the bottom. */
export function createTree(host: HTMLElement, data: TreeItem, on: { node(d: TreeNode): void; background?(): void; cover(): { right: number; bottom: number }; hover?(d: TreeNode): void; /** the drawing has been redrawn: which branches are open may have changed */ changed?(): void; /** the root's name in a narrow window */ shortRoot?: string }): TreeView {
  // opening and closing is a move, unless the reader has asked for less motion
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = still ? 0 : DURATION;
  const pan = still ? 0 : PAN;

  // arf.js 10 to 15
  const layout = treeLayout<TreeItem>().size([HEIGHT, WIDTH]);
  const diagonal = linkHorizontal<{ source: Spot; target: Spot }, Spot>().x((d) => d.y).y((d) => d.x);

  // arf.js 17 to 22. The drawing goes first in its box, before the panel, so the keyboard meets the tree first.
  const svg = select(host).insert('svg', ':first-child').attr('class', 'fw-svg').attr('role', 'group').attr('aria-label', 'Tree of techniques');
  const svgEl = svg.node()!;

  // arf.js 24 to 33
  const zoom = zoomBehaviour<SVGSVGElement, unknown>().scaleExtent(ZOOM_RANGE).on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
    vis.attr('transform', event.transform.toString());
  });
  svg.call(zoom);
  // a double click is two clicks on a node here, which open and close it: it does not zoom as well (in arf.js it does)
  svg.on('dblclick.zoom', null);

  // arf.js 35 to 40: a click on the background, not on a node or a line
  svg.on('click', (event: MouseEvent) => { if (event.target === svgEl) on.background?.(); });

  // arf.js 42 to 43
  const vis = svg.append('g');

  // arf.js 66 to 70
  const root = hierarchy<TreeItem>(data, (d) => d.children) as unknown as TreeNode;
  // A framework is one field, and the field's name would only repeat the framework's: it is not drawn, and its
  // branches hang straight from the root. It stays in the tree, where its details and its parts are kept.
  const via = root.children?.length === 1 ? root.children[0] as TreeNode : null;
  // arf.js 72 to 75: what the search looks through
  const all = root.descendants().filter((d) => d.parent && d !== via);

  // How wide each name is drawn, measured once in the page's own type: the columns are set by it.
  const probe = vis.append('g').attr('class', 'fw-node').attr('visibility', 'hidden').attr('aria-hidden', 'true');
  const probes = probe.selectAll('text').data(root.descendants()).enter().append('text').text((d) => d.data.name);
  probes.each(function (d) { d.w = (this as SVGTextElement).getComputedTextLength() || d.data.name.length * 7; });
  probe.remove();
  if (via) via.w = 0;

  // arf.js 77 to 85: the page starts with only the top level open
  const collapse = (d: TreeNode) => {
    if (d.children) {
      d._children = d.children;
      d._children.forEach(collapse);
      d.children = undefined;
    }
  };
  root.children?.forEach(collapse);

  // arf.js 87 to 94 sets a drawing 1280 wide to the shape of its box, once. Here one unit of the drawing is one
  // pixel of the window, and it is set again whenever the window changes size.
  let box = { width: 1280, height: 800 };
  function resize() {
    const r = svgEl.getBoundingClientRect();
    if (r.width && r.height) box = { width: Math.round(r.width), height: Math.round(r.height) };
    svg.attr('viewBox', `0 0 ${box.width} ${box.height}`);
  }
  resize();
  // In a narrow window the root's mark carries the short name and the tree is drawn closer together, so its names open
  // at a size that reads (at 9 px they did not).
  const widthOf = (text: string) => {
    const g = vis.append('g').attr('class', 'fw-node').attr('visibility', 'hidden').attr('aria-hidden', 'true');
    const w = (g.append('text').text(text).node() as SVGTextElement).getComputedTextLength() || text.length * 7;
    g.remove();
    return w;
  };
  const rootW = { full: root.w, short: on.shortRoot ? widthOf(on.shortRoot) : root.w };
  let narrow = box.width < NARROW;
  // the main branches go by their brief names in a narrow window (the panel, the search and a screen reader keep the full one)
  const main = ((via?._children ?? via?.children ?? root._children ?? root.children ?? []) as TreeNode[])
    .filter((d) => briefName(d.data.name) !== d.data.name).map((d) => ({ d, full: d.w, brief: widthOf(briefName(d.data.name)) }));
  const nameOf = (d: TreeNode) => (narrow && main.some((m) => m.d === d) ? briefName(d.data.name) : d.data.name);
  const setMain = () => { for (const m of main) m.d.w = narrow ? m.brief : m.full; };
  setMain();
  const first = Math.max(0, ...(via?._children ?? via?.children ?? root.children ?? []).map((d) => (d as TreeNode).w));
  // where even the short name would push the others under a readable size it is set smaller
  const set = () => (narrow ? rootSet(box.width, rootW.short, first) : { size: NAME_SIZE, curve: curveFor(box.width) });
  const rootName = () => (narrow && on.shortRoot ? on.shortRoot : root.data.name);
  /** the root's mark, round its name */
  const markShape = (mark: Selection<SVGRectElement, TreeNode, SVGGElement, unknown>) => {
    const tall = set().size + 11;
    mark.attr('x', rootMark(root.w).x).attr('width', rootMark(root.w).width).attr('y', -tall / 2).attr('height', tall).attr('rx', 10);
  };
  const placeName = (name: Selection<SVGTextElement, TreeNode, SVGGElement, unknown>) => {
    name.attr('x', rootMark(root.w).textX).style('font-size', `${set().size}px`);
  };
  const setRoot = () => { root.w = narrow ? rootW.short * set().size / NAME_SIZE : rootW.full; };
  setRoot();
  /** what the reader can see of the drawing: not the part below the window, nor what a panel covers */
  const seen = (): Seen => {
    const below = window.innerHeight - svgEl.getBoundingClientRect().top;
    return { width: box.width, height: below > 0 ? Math.min(box.height, below) : box.height, ...on.cover() };
  };

  /** the buttons that float in the corners of the drawing. (Reset joins the others once a branch is open, so its room is kept.) */
  const controls = (): Control[] => {
    const at = svgEl.getBoundingClientRect();
    return [...(host.closest('.fw') ?? host).querySelectorAll('.fw-view, .fw-zoom')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width)
      .map(({ e, r }) => ({ left: r.left - at.left, right: r.right - at.left + (e.querySelector('[data-reset][hidden]') ? RESET : 0), top: r.top - at.top, bottom: r.bottom - at.top }));
  };

  // arf.js 96 to 98 and 125 to 127, with room made for the names: the rows are spread until none is closer than
  // the least distance, and each level stands as far from the last as the longest name now shown in it needs
  function place(): TreeNode[] {
    layout(root);
    const nodes = root.descendants();
    // on a phone the sheet takes the lower part, so the rows stand a little closer while it is open
    const rows = rowsFor(box.height, box.width) * (narrow && seen().bottom ? 0.8 : 1);
    const spread = rows * rowSpread(nodes, ROW / rows);
    const widest: number[] = [];
    nodes.forEach((d) => { widest[d.depth] = Math.max(widest[d.depth] ?? 0, d.w); });
    const col = columns(widest, set().curve);
    nodes.forEach((d) => {
      d.x = HEIGHT / 2 + (d.x - HEIGHT / 2) * spread;
      d.y = col.at[d.depth];
      d.bend = col.bend[d.depth];
      d.stop = d.y - lineStop(d.w);
    });
    // the field that is not drawn takes no column: it sits on the root, and everything under it moves up by one
    if (via) {
      const shift = col.at[1] - col.at[0];
      nodes.forEach((d) => { if (d.depth >= 1) { d.y -= shift; d.bend -= shift; d.stop -= shift; } });
      via.bend = via.stop = via.y;
    }
    return nodes;
  }
  // A line curves from its parent's circle to where its level's names begin, then runs straight along its own row
  // to its own name. `from` and `to` are given apart so a line can start, or end, folded up at one point.
  const line = (from: Spot, to: { x: number; bend: number; stop: number }) =>
    `${diagonal({ source: from, target: { x: to.x, y: to.bend } })}H${to.stop}`;
  const folded = (o: Spot) => line(o, { x: o.x, bend: o.y, stop: o.y });
  const spots = (nodes: TreeNode[]) => nodes.map((d) => ({ x: d.x, y: d.y, reach: d.parent ? NAME_GAP + d.w : -rootMark(d.w).x }));
  const goTo = (t: { x: number; y: number; k: number }) => zoomIdentity.translate(t.x, t.y).scale(t.k);

  // arf.js 99 to 115
  svg.call(zoom.transform, goTo(fit(spots(place()), seen())));

  /** where a node is drawn now, in the layout's own terms (x down, y across) */
  function drawnAt(d: TreeNode): Spot {
    const g = vis.selectAll<SVGGElement, TreeNode>('g.fw-node').filter((n) => n === d).node();
    const m = g?.getAttribute('transform')?.match(/translate\(\s*(-?[\d.e+-]+)[\s,]+(-?[\d.e+-]+)/i);
    const y = m ? Number(m[1]) : NaN, x = m ? Number(m[2]) : NaN;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { x: d.x, y: d.y };
  }

  // arf.js 121 to 256
  /** the node whose thread stands out, while the pointer or the keyboard is on it */
  let threaded: TreeNode | null = null;
  function thread(d: TreeNode | null) {
    threaded = d;
    const on = new Set<TreeNode>(d ? d.ancestors() as TreeNode[] : []);
    svgEl.classList.toggle('is-threading', !!d);
    vis.selectAll<SVGGElement, TreeNode>('g.fw-node').classed('is-thread', (n) => on.has(n));
    vis.selectAll<SVGPathElement, Link>('path.fw-link').classed('is-thread', (l) => on.has(l.target));
  }

  function update(hold?: TreeNode) {
    // where the held node is drawn at this moment: part-way, if the last move has not finished
    const was = hold && drawnAt(hold);
    const nodes = place().reverse();
    const inView = new Set(nodes);
    const links = (root.links() as unknown as Link[]).filter((l) => l.target !== via);

    // The rows and columns make room for what has opened, which would carry the node the reader chose away from
    // under the pointer: the whole drawing moves the other way by as much, in step, so that node stays put. If a
    // panel or a button would cover it, or it is at the very edge, it is brought clear as well.
    if (hold && narrow && hold.children) {
      // a phone has no room for the branch and what came out of it: what came out is shown, and the branch slides away
      toKids(hold);
    } else if (hold && was) {
      const t = zoomTransform(svgEl);
      const s = seen();
      const at = { x: t.x + was.y * t.k, y: t.y + was.x * t.k };
      const nudge = intoView(at, s);
      // a branch that has just opened makes room on its right for what came out of it, as long as its own name
      // stays in sight; an entry with nothing under it only needs its own name in sight
      const far = hold.children ? (Math.max(...hold.children.map((c) => c.y)) - hold.y) * t.k : -RADIUS;
      nudge.x = roomFor(at.x, nudge.x, s, far, (NAME_GAP + hold.w) * t.k);
      const x = at.x + nudge.x;
      nudge.y += offControls({ left: x - (NAME_GAP + hold.w) * t.k, right: x + RADIUS_FOUND * t.k, y: at.y + nudge.y }, controls(), s);
      const dx = was.y - hold.y + nudge.x / t.k, dy = was.x - hold.x + nudge.y / t.k;
      // The drawing moves in a straight line and in step with the nodes, a little at each tick, so the two cancel
      // all the way and a turn of the wheel meanwhile is kept. (A transition handed to d3-zoom flies there on its
      // zoom-out-and-in path, which lets the held node drift mid-way.)
      svg.interrupt('hold');
      if (dx || dy) {
        let done = 0;
        svg.transition('hold').duration(duration).ease(easeOut).tween('hold', () => (u: number) => {
          svg.call(zoom.translateBy, (u - done) * dx, (u - done) * dy);
          done = u;
        });
      }
    }

    // the keyboard goes through the nodes in reading order (not in arf.js, whose nodes take no keyboard)
    let n = 0;
    root.eachBefore((d) => { d.order = n++; });
    // A node that comes in starts from the nearest node above it that was already drawn, where that node was; a
    // node that goes, goes to the nearest node above it that stays, where that node now is. (arf.js sends them all
    // from and to the one node that was clicked, which is wrong when a search opens a whole path at once.)
    const from = (d: TreeNode): Spot => {
      for (let a = d.parent as TreeNode | null; a; a = a.parent as TreeNode | null) if (a.shown) return { x: a.x0, y: a.y0 };
      return { x: d.x, y: d.y };
    };
    const to = (d: TreeNode): Spot => {
      for (let a = d.parent as TreeNode | null; a; a = a.parent as TreeNode | null) if (inView.has(a)) return { x: a.x, y: a.y };
      return { x: d.x, y: d.y };
    };

    const node = vis.selectAll<SVGGElement, TreeNode>('g.fw-node').data(nodes.filter((d) => d !== via), (d) => d.data.id);

    const nodeEnter = node.enter().append('g')
      .attr('class', 'fw-node')
      .attr('transform', (d) => { const o = from(d); return `translate(${o.y},${o.x})`; })
      // a new node is not seen at all until it has left its parent: its name would sit on its parent's
      .attr('opacity', 0)
      // nor does it take a click meant for its parent, which it lies over while it cannot be seen
      .attr('pointer-events', 'none')
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', (d) => `${d.data.name}${d.data.kind === 'tool' ? ', a tool: opens its panel' : ''}${d.data.active ? ', active' : ''}${d.data.grey ? ', a grey area' : ''}`)
      .on('click', (_event: MouseEvent, d) => on.node(d))
      // the pointer on a node: its whole thread, from the root down to it, stands out and the rest steps back
      .on('pointerenter', (_event: PointerEvent, d) => { thread(d); on.hover?.(d); })
      .on('pointerleave', () => thread(null))
      .on('blur', () => thread(null))
      // the keyboard has come to a node that is out of sight: bring it into the window
      .on('focus', function (_event: FocusEvent, d) {
        if (!this.matches(':focus-visible')) return;
        thread(d);
        on.hover?.(d);
        const t = zoomTransform(svgEl);
        const off = intoView({ x: t.x + d.y * t.k, y: t.y + d.x * t.k }, seen(), 0);
        if (off.x || off.y) zoomToNode(d);
      })
      .on('keydown', (event: KeyboardEvent, d) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        on.node(d);
      });

    nodeEnter.append('circle').attr('r', 1e-6);

    // every name is on the left of its circle (in arf.js a leaf has its name on the right, where it runs into the
    // names of the next level)
    nodeEnter.append('text')
      .attr('x', -NAME_GAP)
      .attr('dy', '.35em')
      .attr('text-anchor', 'end')
      .text((d) => (d.parent ? nameOf(d) : rootName()));

    // the root's name, the framework's, sits on a red mark of its own, behind its text
    const rootEnter = nodeEnter.filter((d) => !d.parent).classed('is-root', true);
    rootEnter.select<SVGTextElement>('text').call(placeName);
    rootEnter.insert('rect', 'text')
      .attr('class', 'fw-root-mark')
      .call(markShape);

    // a tool of the library is a leaf of its own look; what it is is in the library, where a click takes the reader
    nodeEnter.classed('is-tool', (d) => d.data.kind === 'tool');
    nodeEnter.filter((d) => d.data.kind === 'tool').insert('rect', 'text')
      .attr('class', 'fw-tool-mark').attr('x', -3.5).attr('y', -3.5).attr('width', 7).attr('height', 7).attr('rx', 1.5);
    nodeEnter.append('title').text((d) => (d.data.kind === 'tool' ? `${d.data.name}: open its panel` : d.data.description) + (d.data.active ? ' (Active)' : '') + (d.data.grey ? ' (Grey area)' : ''));

    // the way from the root to the node whose details are shown stands out: its lines, and the nodes along it, which
    // the dim behind the details drawer leaves at full strength
    const picked = nodes.find((d) => d.picked);
    const way = wayTo<TreeNode>(picked, (n) => n.parent as TreeNode | null);
    // and what opens out of it: its own branches stay readable too, as they are what one picks next
    const near = new Set<TreeNode>((picked?.children ?? []) as TreeNode[]);

    // a filled circle is a closed branch: there is more inside (arf.js 149 to 152, 190 to 200, 204)
    const nodeAll = node.merge(nodeEnter)
      .classed('is-branch', hasKids)
      .classed('is-closed', (d) => !!d._children)
      // a grey area is drawn grey and dotted, its line too
      .classed('is-grey', (d) => !!d.data.grey)
      .classed('is-found', (d) => !!d.found)
      .classed('is-picked', (d) => !!d.picked)
      .classed('is-path', (d) => way.has(d))
      .classed('is-near', (d) => near.has(d))
      .attr('aria-expanded', (d) => (hasKids(d) ? String(!!d.children) : null))
      .sort((a, b) => a.order! - b.order!);

    // a node already in the drawing takes clicks (it may have been on its way out); a new one does once it has
    // drawn clear of its parent
    node.interrupt('take').attr('pointer-events', null);
    nodeEnter.transition('take').duration(duration * 0.4).on('end', function () { this.removeAttribute('pointer-events'); });

    const nodeMove = nodeAll.transition().duration(duration).ease(easeOut)
      .attr('transform', (d) => `translate(${d.y},${d.x})`);
    nodeMove.select('circle').attr('r', (d) => (d.found ? RADIUS_FOUND : RADIUS));
    // seen late in the move, when the nodes have drawn apart
    nodeAll.transition('fade').duration(duration).ease((t) => t * t).attr('opacity', 1);

    // a node that goes is gone from sight before it reaches its parent, and takes no more clicks on the way
    const nodeExit = node.exit<TreeNode>().attr('pointer-events', 'none');
    nodeExit.transition('fade').duration(duration * 0.5).attr('opacity', 0);
    nodeExit.transition().duration(duration).ease(easeOut)
      .attr('transform', (d) => { const o = to(d); return `translate(${o.y},${o.x})`; })
      .remove()
      .select('circle').attr('r', 1e-6);

    const link = vis.selectAll<SVGPathElement, Link>('path.fw-link').data(links, (d) => d.target.data.id);
    const drawn = (d: Link) => line(d.source, d.target);
    const linkEnter = link.enter().insert('path', 'g')
      .attr('class', 'fw-link')
      .attr('d', (d) => folded(from(d.target)));
    link.merge(linkEnter)
      .classed('is-path', (d) => way.has(d.target))
      .classed('is-near', (d) => near.has(d.target))
      .classed('is-grey', (d) => !!d.target.data.grey)
      .transition().duration(duration).ease(easeOut).attr('d', drawn);
    link.exit<Link>().transition().duration(duration).ease(easeOut)
      .attr('d', (d) => folded(to(d.target)))
      .remove();

    // a node the pointer is still on keeps its thread as the drawing changes; one that has gone takes it away
    thread(threaded && nodes.includes(threaded) ? threaded : null);

    // remember where everything is, and what is in the drawing, for the next move
    root.shown = false;
    all.forEach((d) => { d.shown = false; });
    nodes.forEach((d) => { d.x0 = d.x; d.y0 = d.y; d.shown = true; });
    on.changed?.();
  }

  // arf.js 258 to 267
  function toggle(d: TreeNode) {
    if (d.children) {
      d._children = d.children;
      d.children = undefined;
    } else {
      d.children = d._children;
      d._children = undefined;
    }
  }

  function toKids(d: TreeNode) {
    svg.interrupt('hold');
    svg.transition().duration(still ? 0 : duration).call(zoom.transform, goTo(showKids(spots(d.children as TreeNode[]), zoomTransform(svgEl).k, seen())));
  }
  // arf.js 282 to 294: move the tree, at the zoom it has, so the node is in the middle of what the reader sees
  function zoomToNode(d: TreeNode) {
    svg.transition().duration(pan).call(zoom.transform, goTo(centreOn(d, zoomTransform(svgEl).k, seen())));
  }

  // arf.js 338. Every node is cleared, not only the ones in view as in arf.js, where a found node inside a
  // branch closed since would stay marked.
  function clearFound() {
    root.found = false;
    all.forEach((d) => { d.found = false; });
  }

  // arf.js 381 to 404: close everything in view, open the way down to the node (and the node itself, when it is a
  // branch: its own children show), mark it and go to it
  function reveal(d: TreeNode) {
    clearFound();
    root.descendants().forEach((n) => {
      if (n.children) {
        n._children = n.children;
        n.children = undefined;
      }
    });
    d.ancestors().forEach((a) => {
      if (a._children) {
        a.children = a._children;
        a._children = undefined;
      }
    });
    d.found = true;
    update();
    if (narrow && d.children) toKids(d); else zoomToNode(d);
  }

  // open the branches above a node, closing none (reveal, by contrast, closes all the rest first)
  function openTo(d: TreeNode, self = false) {
    for (const a of d.ancestors() as TreeNode[]) if (a !== d && a._children) { a.children = a._children; a._children = undefined; }
    if (self && d._children) { d.children = d._children; d._children = undefined; }
  }
  /** The window has changed size; crossing to or from a narrow one, the root's mark and the spacing change with it. */
  function resized() {
    resize();
    if (narrow === box.width < NARROW) return;
    narrow = !narrow;
    setRoot();
    setMain();
    for (const m of main) vis.selectAll<SVGGElement, TreeNode>('g.fw-node').filter((d) => d === m.d).select('text').text(nameOf(m.d));
    const g = vis.selectAll<SVGGElement, TreeNode>('g.fw-node.is-root');
    g.select<SVGTextElement>('text').text(rootName()).call(placeName);
    g.select<SVGRectElement>('.fw-root-mark').call(markShape);
    update();
  }
  const openBranches = () => root.descendants().filter((d) => d.children && d !== root && d !== via) as TreeNode[];

  update();

  return {
    root, all, update, toggle, reveal, clearFound, resize: resized, openTo, openBranches, centre: zoomToNode,
    focus(d) {
      vis.selectAll<SVGGElement, TreeNode>('g.fw-node').filter((n) => n === d).each(function () { this.focus({ preventScroll: true }); });
    },
    zoomBy(factor) {
      const s = seen();
      svg.transition().duration(still ? 0 : 200).call(zoom.scaleBy, factor, [(s.width - (s.right ?? 0)) / 2, (s.height - (s.bottom ?? 0)) / 2]);
    },
    fitAll() {
      svg.transition().duration(pan).call(zoom.transform, goTo(fit(spots(root.descendants()), seen())));
    },
    reset() {
      clearFound();
      all.forEach((d) => { if (d.children) { d._children = d.children; d.children = undefined; } });
      update();
      this.fitAll();
    },
    destroy() {
      svg.interrupt().interrupt('hold');
      vis.selectAll('*').interrupt().interrupt('fade').interrupt('take');
      svg.on('.zoom', null).on('click', null);
      svg.remove();
    },
  };
}
