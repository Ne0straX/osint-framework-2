// OSINT Framework 2.0: the details panel on the right. It shows one node of the tree at a time: its name and the
// way to it, a button to its source, what it is, where it came from, what it grew out of and what it led to.
//
// Adapted from openPanel and closePanel in the OSINT Framework's arf.js (lines 432 to 653). Copyright (c) 2017
// Justin Nordine, MIT licence: public/licences/osint-framework.txt. The original's panel describes a tool (its
// description, usage, input and output, OPSEC); this one has the same parts in the same order for a technique.
import { categoryHref, isWebLink, pivotHref } from '../lib/frameworkData';
import type { Away, ToolDetails, TreeItem } from '../lib/frameworkData';
import { pathLine } from '../lib/frameworkSearch';
import { SHORT_SHEET, newest, smallSheet } from '../lib/frameworkView';
import { suggestLinks } from '../lib/suggest';
import { ACTIVE_BADGE, ACTIVE_MEANS, GREY_BADGE, HAVE, KIND_WORD, LED_TO_HOW, STATUS_MEANS, STATUS_WORD, hostOf, moreTools, otherTools, priceLook, toolMarks, toolPanel, withA } from '../lib/frameworkText';
import type { TreeNode } from './frameworkTree';

export interface Panel {
  /** Show a node; the node already shown is closed instead (arf.js 439 to 443). Returns whether the panel is open. */
  pick(d: TreeNode): boolean;
  /** Show a node, whatever is shown now. */
  show(d: TreeNode): void;
  /** Close the panel. Returns the node it was showing, if it was open. */
  close(): TreeNode | null;
  /** The node the panel is showing, or null when it is closed. */
  current(): TreeNode | null;
  /** The window has changed size: whether a phone's sheet has more to show is worked out again. */
  resize(): void;
  destroy(): void;
}

/** milliseconds that Copy link says what happened before it goes back to its own words */
const COPIED_FOR = 2000;
/** a drag up or down the sheet's handle of at least this many pixels opens it out or brings it back */
const DRAG = 24;
/** in px: the least of an entry that a small sheet shows, the line about suggestions, and the sheet's two edges (framework.css) */
const ENTRY_LEAST = 64, LINE_HIGH = 40, EDGES = 2;
interface Closer { onclose: (() => void) | null; destroy(): void }

/**
 * `go` is called when the reader follows a link to another technique; `closed` when the panel's own button closes
 * it, with the node it was showing. While it is open the page behind is dimmed (`is-reading` on the framework's box,
 * see framework.css) but nothing there is shut off: the panel opens for branches too, and the reader goes on opening the
 * tree beside it. `elsewhere` holds the items of
 * the other frameworks that this one links to: a link to one of them goes to its own page.
 */
export function createPanel(el: HTMLElement, byId: ReadonlyMap<string, TreeNode>, on: {
  go(d: TreeNode): void; closed(was: TreeNode): void;
  /** words for a screen reader */
  say(text: string): void;
  /** the details (or, for a tool, its text) still to be fetched for a node: a promise to wait for, or null when it is all here */
  need?(d: TreeNode): Promise<void> | null;
  /** the library's text for a tool, once its file has come */
  tool?(d: TreeNode): ToolDetails | undefined;
}, elsewhere: Readonly<Record<string, Away>> = {}): Panel {
  const part = <T extends HTMLElement = HTMLElement>(name: string) => el.querySelector<T>(`[data-p="${name}"]`)!;
  const stop = new AbortController();
  let shown: TreeNode | null = null;
  /** the technique a tool was opened from, how far down its panel the reader was, and the tool */
  let left: { id: string; top: number; tool: string } | null = null;
  const waits = newest();

  /** The framework's box says whether something is being read: the page behind the drawer is dimmed by it. */
  const reading = (on: boolean) => el.closest('.fw')?.classList.toggle('is-reading', on);

  /** Fill a part with words and show it, or hide it when there are none. */
  const words = (section: string, field: string, value: string | undefined) => {
    part(field).textContent = value ?? '';
    part(section).hidden = !value;
  };
  /** Fill a list with buttons to other techniques. */
  const links = (section: string, list: string, items: Array<{ id: string; why?: string }>) => {
    const ul = part(list);
    ul.replaceChildren();
    for (const item of items) {
      const to = byId.get(item.id);
      const away = to ? undefined : elsewhere[item.id];
      if (!to && !away) continue;
      const li = document.createElement('li');
      if (to) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fw-go';
        b.textContent = to.data.name;
        b.addEventListener('click', () => on.go(to), { signal: stop.signal });
        li.append(b);
      } else {
        // in another framework: a link to its page, named with the framework it is in
        const a = document.createElement('a');
        a.className = 'fw-go is-away';
        a.href = away!.href;
        a.textContent = away!.name;
        const where = document.createElement('span');
        where.className = 'fw-where';
        where.textContent = away!.where;
        li.append(a, where);
      }
      if (item.why) { const why = document.createElement('span'); why.className = 'fw-go-why'; why.textContent = item.why; li.append(why); }
      ul.append(li);
    }
    part(section).hidden = !ul.childElementCount;
  };
  /** A link that opens another site in a new tab, never with this page as its opener. */
  const away = (url: string, text: string, cls: string) => {
    const a = document.createElement('a');
    a.className = cls;
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = text;
    return a;
  };
  const note = (text: string) => { const s = document.createElement('span'); s.className = 'fw-go-why'; s.textContent = text; return s; };
  /** Fill a list with items that each carry a link to their own page, or hide it when there are none. */
  const extras = <T extends { url: string }>(section: string, list: string, items: T[], row: (item: T, li: HTMLLIElement) => void) => {
    const ul = part(list);
    ul.replaceChildren();
    for (const item of items) {
      if (!isWebLink(item.url)) continue;
      const li = document.createElement('li');
      row(item, li);
      ul.append(li);
    }
    part(section).hidden = !ul.childElementCount;
  };
  const pill = (text: string, cls: string, means?: string) => {
    const s = document.createElement('span');
    s.className = `fw-pill ${cls}`;
    s.textContent = text;
    if (means) s.title = means;
    return s;
  };

  /** A row for a tool: its name, which opens its panel, and how it is used. */
  const toolRow = (t: TreeItem) => {
    const li = document.createElement('li');
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'fw-go', textContent: t.name });
    b.dataset.tool = t.id;
    b.addEventListener('click', () => {
      // where the reader was in the technique's panel, for the way back to it
      if (shown && shown.data.kind !== 'tool') left = { id: shown.data.id, top: part('body').scrollTop, tool: t.id };
      on.go(byId.get(t.id)!);
    }, { signal: stop.signal });
    li.append(b);
    const marks = [toolMarks(t.form, t.access), t.active ? ACTIVE_BADGE.toLowerCase() : '', t.grey ? GREY_BADGE.toLowerCase() : ''].filter(Boolean).join(', ');
    if (marks) li.append(note(marks));
    return li;
  };
  const toolsOf = (item: TreeItem) => (item.children ?? []).filter((c) => c.kind === 'tool' && byId.has(c.id));
  /** A line that leads on to another page of the site, or nothing. */
  const onward = (name: string, before: string, link?: { text: string; href: string }, after = '') => {
    const p = part(name);
    p.replaceChildren();
    if (link) p.append(before, Object.assign(document.createElement('a'), { href: link.href, textContent: link.text }), after);
    p.hidden = !link;
  };

  /** The grey labels: Active, and Grey area. A tool without one makes no claim either way. */
  const labels = (item: { active?: boolean; grey?: boolean }): HTMLElement[] => [
    ...(item.active ? [pill(ACTIVE_BADGE, 'is-grey', `Active: it ${ACTIVE_MEANS}`)] : []),
    ...(item.grey ? [pill(GREY_BADGE, 'is-grey')] : []),
  ];

  /** A tool's own view: its name, what it is, what it does, how it is used, and the button to its own site. */
  function fillTool(d: TreeNode, failed: boolean) {
    const item = d.data;
    // what is shown is worked out apart from the drawing, in src/lib/frameworkText.ts
    const m = toolPanel(item, d.parent ? (d.parent as TreeNode).data : null, on.tool?.(d), failed);
    part('title').textContent = m.title;
    const crumb = pathLine(d.ancestors().reverse().map((a) => a.data.name));
    part('crumb').textContent = crumb;
    part('crumb').hidden = !crumb;

    // the way back to the entry it was opened from
    const back = part<HTMLButtonElement>('t-back');
    back.textContent = m.back ? `← ${m.back}` : '';
    back.hidden = !m.back;

    const badges = part('t-badges');
    badges.replaceChildren(pill(KIND_WORD.tool, 'is-kind'));
    badges.append(...labels(item));
    badges.append(pill(m.price, priceLook(m.price)));

    // the library's words, once the file has come; until then the name and its marks are shown, and the rest waits
    words('t-desc-s', 't-desc', m.description);
    words('t-use-s', 't-use', m.useCase);
    words('t-form-s', 't-form', m.form);
    words('t-access-s', 't-access', m.access);
    part('t-marks-s').hidden = !(m.form || m.access);

    // two others that do the same job
    const up = d.parent ? (d.parent as TreeNode).data : null;
    const others = up ? otherTools(item, toolsOf(up)) : [];
    part('t-also-lbl').textContent = up ? `Also for ${up.name}` : '';
    part('t-also').replaceChildren(...others.map(toolRow));
    part('t-also-s').hidden = !others.length;

    // one click to the tool's own site, in a new tab, never with this page as its opener
    const open = part<HTMLAnchorElement>('t-open');
    if (m.site) open.href = m.site; else open.removeAttribute('href');
    part('t-host').textContent = m.host;
    part('t-cta').hidden = !m.site;
    // its entry in the site's tool library
    const lib = part<HTMLAnchorElement>('t-library');
    if (m.library) lib.href = m.library; else lib.removeAttribute('href');
    lib.hidden = !m.library;
    part('body').scrollTop = 0;
  }

  /** The forms and the email open with the name of what is shown; a tool is suggested for the technique it sits under. */
  function suggest(d: TreeNode) {
    const under = d.data.kind === 'tool' && d.parent ? (d.parent as TreeNode).data.name : d.data.name;
    const to = suggestLinks(d.data.name, under, (d.ancestors().at(-1) as TreeNode).data.name);
    for (const a of el.querySelectorAll<HTMLAnchorElement>('[data-suggest] [data-to]')) a.href = to[a.dataset.to as keyof typeof to];
  }

  function fill(d: TreeNode, failed = false) {
    write(d, failed);
    copy.hidden = !copyHref();
  }
  function write(d: TreeNode, failed: boolean) {
    const item = d.data;
    const isTool = item.kind === 'tool';
    suggest(d);
    el.classList.toggle('is-tool', isTool);
    part('entry').hidden = isTool;
    part('tool').hidden = !isTool;
    if (isTool) { fillTool(d, failed); return; }
    part('title').textContent = item.name;

    // the way to it, without the root and without the node itself (arf.js 468 to 481)
    const crumb = pathLine(d.ancestors().reverse().map((a) => a.data.name));
    part('crumb').textContent = crumb;
    part('crumb').hidden = !crumb;

    // the button (arf.js 587 to 617): for a technique, the source its origin was taken from
    const open = part<HTMLAnchorElement>('open');
    const hasSource = isWebLink(item.source);
    if (hasSource) {
      open.href = item.source!;
      open.textContent = 'Open the source';
      part('host').textContent = hostOf(item.source!);
    } else open.removeAttribute('href');
    part('cta').hidden = !hasSource;

    // what it is, and Disputed where the sources disagree (arf.js 483 to 524)
    const badges = part('badges');
    badges.replaceChildren(pill(KIND_WORD[item.kind] ?? item.kind, 'is-kind'));
    if (item.status && STATUS_WORD[item.status]) badges.append(pill(STATUS_WORD[item.status] ?? item.status, `is-${item.status}`, STATUS_MEANS[item.status]));
    badges.append(...labels(item));

    // arf.js 526 to 538
    part('desc').textContent = item.description;
    words('why-s', 'why', item.why);

    // how it works: numbered steps, with the page they are taken from
    const steps = item.steps?.length && isWebLink(item.stepsSource) ? item.steps : [];
    part('steps').replaceChildren(...steps.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    const stepsSrc = part<HTMLAnchorElement>('steps-src');
    if (steps.length) { stepsSrc.href = item.stepsSource!; stepsSrc.textContent = hostOf(item.stepsSource!); } else { stepsSrc.removeAttribute('href'); stepsSrc.textContent = ''; }
    part('steps-s').hidden = !steps.length;

    // where it came from
    words('when-s', 'when', item.year);
    words('who-s', 'who', item.who);
    words('roots-s', 'roots', item.roots?.join('; '));
    words('origin-p', 'origin', item.origin);
    part('origin-s').hidden = !(item.year || item.who || item.roots?.length || item.origin);

    // what became of it, little-known facts and further reading: each with the page that says so
    const headed = item.headed && isWebLink(item.headed.url) ? item.headed : undefined;
    words('headed-s', 'headed', headed?.text);
    const cite = part<HTMLAnchorElement>('headed-src');
    if (headed) { cite.href = headed.url; cite.textContent = hostOf(headed.url); } else { cite.removeAttribute('href'); cite.textContent = ''; }
    extras('rare-s', 'rare', item.rare ?? [], (f, li) => li.append(Object.assign(document.createElement('span'), { textContent: f.fact }), away(f.url, hostOf(f.url), 'fw-cite')));
    extras('more-s', 'more', item.more ?? [], (m, li) => {
      li.append(away(m.url, m.title, 'fw-ext'));
      const by = [m.by, m.year].filter(Boolean).join(', ');
      li.append(note([by, m.why].filter(Boolean).join('. ')));
    });

    // the tools of the library that do it, each a link to its entry there
    // each opens a panel of its own, with a way back to this one
    const tools = toolsOf(item);
    part('tools').replaceChildren(...tools.map(toolRow));
    // the rest of the site, where it has more: other tools of the kind in the library, and the Pivot finder for a
    // reader who already has something to start from
    const more = item.moreIn;
    onward('more-in', '', more && { text: moreTools(more), href: categoryHref(more.category) }, ' in the Library');
    const have = more && HAVE[more.category];
    onward('pivot', have ? `Have ${withA(have)} already? Start in the ` : '', have ? { text: 'Pivot finder', href: pivotHref(have) } : undefined);
    part('tools-lbl').textContent = `Tools in the library (${tools.length})`;
    part('tools-s').hidden = !tools.length;

    links('from-s', 'from', (item.from ?? []).map((id) => ({ id })));
    links('to-s', 'to', (item.to ?? []).map((id) => ({ id })));
    // "led to" says how it is decided
    part('to-how').textContent = LED_TO_HOW;
    links('related-s', 'related', item.related ?? []);
    extras('practice-s', 'practice', item.practice ?? [], (p, li) => {
      li.append(away(p.url, p.title, 'fw-ext'));
      const by = [p.by, p.year].filter(Boolean).join(', ');
      if (by || p.why) li.append(note([by, p.why].filter(Boolean).join('. ')));
    });

    // what spots or counters it, and what it spots or counters
    links('countered-by-s', 'countered-by', item.counteredBy ?? []);
    links('counters-s', 'counters', item.counters ?? []);
    part('counter-s').hidden = part('countered-by-s').hidden && part('counters-s').hidden;
    part('body').scrollTop = 0;
  }

  // --- a phone's sheet opens short, with the tree in view above it, and opens out to nearly the whole screen for a
  // longer read (https://www.nngroup.com/articles/bottom-sheet/): by its handle, pressed or dragged. Where the browser
  // lets a page answer the phone's Back (https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher), Back brings it
  // down again. On a desk the handle is not shown. ---
  const grow = el.querySelector<HTMLButtonElement>('[data-panel-grow]')!;
  let closer: Closer | null = null;
  const isTall = () => el.classList.contains('is-tall');
  const phone = matchMedia('(max-width:768px)');
  /** the handle is there only when there is more to show, or to put back; the small sheet's height, and whether it has
   *  the line about suggestions, depend on how long the entry's name is. While the details are still `coming`, the text counts as long, so
   *  the sheet does not grow over the tree once they are here */
  const canGrow = (coming = false) => {
    const b = part('body'), stage = el.offsetParent;
    el.style.removeProperty('max-height');
    el.classList.remove('is-snug');
    // measured with the handle there, which takes some of the room
    el.classList.add('can-grow');
    const measure = () => phone.matches && !isTall() && stage
      ? smallSheet(Math.round(stage.clientHeight * SHORT_SHEET) - EDGES, b.offsetTop, coming ? Infinity : b.scrollHeight, LINE_HIGH, ENTRY_LEAST) : null;
    let sheet = measure();
    // a long name on a small phone: the line about where the entry sits makes room first, and is there when it opens out
    if (sheet?.height) { el.classList.add('is-snug'); sheet = measure(); }
    el.classList.toggle('has-line', !!sheet?.line);
    if (sheet?.height) el.style.maxHeight = `${sheet.height + EDGES}px`;
    el.classList.toggle('can-grow', isTall() || b.scrollHeight > b.clientHeight + 4);
  };
  function setTall(on: boolean) {
    el.classList.toggle('is-tall', on);
    grow.setAttribute('aria-expanded', String(on));
    grow.setAttribute('aria-label', on ? 'Show less of the details' : 'Show more of the details');
    closer?.destroy();
    closer = null;
    const Watcher = (window as unknown as { CloseWatcher?: new () => Closer }).CloseWatcher;
    if (on && Watcher) {
      try { closer = new Watcher(); closer.onclose = () => { closer = null; if (isTall()) setTall(false); }; } catch { /* Back does what it always did */ }
    }
    canGrow();
  }
  let from: number | null = null, dragged = false;
  grow.addEventListener('pointerdown', (e) => { from = e.clientY; dragged = false; grow.setPointerCapture(e.pointerId); }, { signal: stop.signal });
  grow.addEventListener('pointerup', (e) => {
    const by = from === null ? 0 : e.clientY - from;
    from = null;
    if (Math.abs(by) < DRAG) return;
    dragged = true;
    setTall(by < 0);
  }, { signal: stop.signal });
  grow.addEventListener('pointercancel', () => { from = null; }, { signal: stop.signal });
  // the click that ends a drag is not a press (a key press has no pointer before it)
  grow.addEventListener('click', (e) => { if (dragged && e.detail) { dragged = false; return; } setTall(!isTall()); }, { signal: stop.signal });
  // the one line about suggestions in a small sheet: the sheet opens out, with the whole of it at the bottom
  el.querySelector('[data-panel-suggest]')?.addEventListener('click', () => {
    setTall(true);
    el.querySelector<HTMLAnchorElement>('[data-suggest] a')?.focus({ preventScroll: true });
  }, { signal: stop.signal });

  // --- Copy link: where the panel's red button goes, the tool's own site or a technique's source, on the clipboard
  //. Without such a link the button is not shown. ---
  const copy = el.querySelector<HTMLButtonElement>('[data-panel-copy]')!;
  const copyHref = () => part<HTMLAnchorElement>(el.classList.contains('is-tool') ? 't-open' : 'open').getAttribute('href');
  let copyTimer = 0;
  const copySays = (text: string) => { clearTimeout(copyTimer); copy.textContent = text; };
  copy.addEventListener('click', async () => {
    const href = copyHref();
    if (!shown || !href) return;
    const d = shown;
    let ok = true;
    try { await navigator.clipboard.writeText(href); } catch { ok = false; }
    if (shown !== d) return;
    copySays(ok ? 'Copied' : 'Not copied');
    on.say(ok ? 'Link copied' : 'The link could not be copied');
    copyTimer = window.setTimeout(() => copySays('Copy link'), COPIED_FOR);
  }, { signal: stop.signal });

  function show(d: TreeNode) {
    if (shown !== d) copySays('Copy link');
    if (shown) shown.picked = false;
    shown = d;
    d.picked = true;
    fill(d);
    el.classList.add('open');
    reading(true);
    // the details of its field still on their way: the name and what it is are shown now, the rest when they come
    const coming = on.need?.(d);
    canGrow(!!coming);
    // only the newest card's wait may end the busy mark, so one opened from a part already here clears it at once
    const wait = waits.next();
    if (!coming) { el.removeAttribute('aria-busy'); return; }
    el.setAttribute('aria-busy', 'true');
    coming.then(() => {
      if (shown !== d) return;
      const body = part('body'), top = body.scrollTop;
      fill(d);
      body.scrollTop = top;
      canGrow();
    }, () => {
      // a tool whose text did not come says so; a technique's details that did not come leave what is shown
      if (shown === d && d.data.kind === 'tool') { fill(d, true); canGrow(); }
    }).finally(() => { if (waits.isNewest(wait)) el.removeAttribute('aria-busy'); });
  }

  function close(): TreeNode | null {
    const was = shown;
    if (isTall()) setTall(false);
    el.classList.remove('open', 'is-grey', 'is-tool');
    reading(false);
    if (shown) shown.picked = false;
    shown = null;
    return was;
  }

  // from a tool's panel back to the entry it was opened from
  part('t-back').addEventListener('click', () => { 
    const up = shown?.parent as TreeNode | null | undefined;
    if (!up) return;
    const spot = left?.id === up.data.id ? left : null;
    on.go(up);
    if (!spot) return;
    // back where the reader was in the list, with the keyboard on the tool they opened
    part('body').scrollTop = spot.top;
    [...part('tools').querySelectorAll<HTMLButtonElement>('.fw-go')].find((b) => b.dataset.tool === spot.tool)?.focus({ preventScroll: true });
  }, { signal: stop.signal });
  el.querySelector('[data-panel-close]')!.addEventListener('click', () => { const was = close(); if (was) on.closed(was); }, { signal: stop.signal });

  return {
    pick(d) { if (shown === d) { close(); return false; } show(d); return true; },
    show, close,
    current: () => shown,
    resize() { if (shown) canGrow(); },
    destroy() { stop.abort(); clearTimeout(copyTimer); close(); },
  };
}
