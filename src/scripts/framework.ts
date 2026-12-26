// OSINT Framework 2.0: starts the page. Loads the tree file, draws the tree, and wires the search box, the details
// panel and the Key. Fetched only on this page (src/scripts/page.ts).
//
// The search box is adapted from the OSINT Framework's arf.js (lines 296 to 415 and 655 to 665). Copyright (c) 2017 Justin Nordine, MIT licence: public/licences/osint-framework.txt.
import { FRAMEWORKS, libraryHref, libraryIdOf, librarySearchHref, partOf, pivotHref } from '../lib/frameworkData';
import type { Details, ToolDetails, TreeItem } from '../lib/frameworkData';
import { deepestOpen, parseAddress, refreshedHash, writeAddress } from '../lib/frameworkAddress';
import { SHORT_SHEET } from '../lib/frameworkView';
import { keepPlaces } from '../lib/frameworkPlace';
import type { Address, ViewName } from '../lib/frameworkAddress';
import { find, heldValue, maybeUsername, nearest, pathLine, weightOf } from '../lib/frameworkSearch';
import { KIND_WORD, withA } from '../lib/frameworkText';
import { suggestLinks } from '../lib/suggest';
import { EXAMPLES_BY_FIELD } from '../lib/frameworkHint';
import { createHint } from './frameworkHint';
import { createMap } from './frameworkMap';
import type { MapView } from './frameworkMap';
import { createPanel } from './frameworkPanel';
import type { Panel } from './frameworkPanel';
import { createTree, hasKids } from './frameworkTree';
import type { TreeNode, TreeView } from './frameworkTree';

/** milliseconds after the last key before the search runs (arf.js 305) */
const SEARCH_WAIT = 200;
/** milliseconds after the last change before the page's address is brought up to date */
const ADDRESS_WAIT = 150;

/**
 * True once, when the reader has just refreshed this page: it then starts clean. Opening a shared link and coming back
 * with the Back button are not a refresh, nor is a phone's browser loading a tab again that it had put to sleep.
 */
let firstRun = true;
function refreshed(): boolean {
  if (!firstRun) return false;
  firstRun = false;
  const load = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (load?.type !== 'reload' || (document as { wasDiscarded?: boolean }).wasDiscarded) return false;
  // moving between the site's pages does not load them anew, so it may be another page that was refreshed
  return new URL(load.name).pathname === location.pathname;
}

export async function initFramework(el: HTMLElement): Promise<() => void> {
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const said = q('[data-said]');
  const stop = new AbortController();

  let data: TreeItem;
  try {
    const res = await fetch(el.dataset.src!, { signal: stop.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json() as TreeItem;
  } catch (err) {
    console.error('framework: the tree file did not load', err);
    said.textContent = 'The tree could not be loaded. Every technique is in the list below.';
    el.classList.add('is-failed');
    return () => stop.abort();
  }
  // the names are measured to set the tree's columns, so the page's typeface has to be in first
  await document.fonts?.ready;
  // the reader has gone to another page while the file was on its way
  if (!el.isConnected) return () => {};

  const stage = q('[data-stage]');
  const fallback = q('[data-static]');
  const announce = q('[data-announce]');
  // The drawing fills the window below everything above it. How much is above (the site's header, the title, the
  // search box) depends on the window's width, so it is measured.
  const place = () => el.style.setProperty('--fw-above', `${Math.round(stage.getBoundingClientRect().top + window.scrollY)}px`);
  fallback.hidden = true;
  said.textContent = '';
  el.classList.add('is-live');
  place();

  const byId = new Map<string, TreeNode>();
  /** the part whose details file holds a node's details */
  const partOfNode = (d: TreeNode) => partOf(d.ancestors().reverse().map((a) => a.data.id));
  const panelEl = q('[data-panel]');
  let view: TreeView;
  let panel: Panel;
  // the mind map is drawn the first time the reader asks for it
  let map: MapView | null = null;
  let mapOn = false;
  /** the page's address follows what the reader has open, from the moment the first view is set up */
  let ready = false;
  const startPath = location.pathname;
  /** the page's own title: the name of what is open goes before it, so a tab or a bookmark says what it is */
  const pageTitle = document.title;
  /** a tool's text is in a file of its own, fetched the first time a tool is selected */
  let tools: Map<string, ToolDetails> | null = null;
  let toolsComing: Promise<void> | null = null;
  function loadTools(): Promise<void> | null {
    const url = el.dataset.tools;
    if (!url) return null;
    toolsComing ??= fetch(url, { signal: stop.signal })
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json() as Promise<Record<string, ToolDetails>>; })
      .then((all) => { tools = new Map(Object.entries(all)); })
      .catch((err) => {
        // tried again the next time a tool is selected
        toolsComing = null;
        if (!stop.signal.aborted) console.error('framework: the tools file did not load', err);
        throw err;
      });
    return toolsComing;
  }
  const isTool = (d: TreeNode) => d.data.kind === 'tool';
  /** the entry whose branch a node is drawn on: a tool stands on the dot of the technique it hangs under */
  const upOf = (d: TreeNode): TreeNode => (isTool(d) && d.parent ? d.parent as TreeNode : d);
  /** what was last read inside each branch */
  const places = keepPlaces<TreeNode>();
  /** fetches one part's details file, once */
  let details: (part: string) => Promise<void> = () => Promise.resolve();
  // The details panel lies over the drawing: on a desk it is a drawer down the right of the window (its width, and a
  // little air), on a phone a sheet along the bottom. Tree and map both keep what the reader has chosen out from
  // under it. (offsetWidth, not the drawn box: the drawer is still sliding in when the tree is asked.)
  const cover = () => {
    if (!panelEl.classList.contains('open')) return { right: 0, bottom: 0 };
    // (opened out over the tree, it counts at its small height; with its details still on their way, at its full one)
    const usual = Math.round(stage.clientHeight * SHORT_SHEET);
    return matchMedia('(max-width:768px)').matches ? { right: 0, bottom: panelEl.classList.contains('is-tall') ? usual : Math.max(panelEl.offsetHeight, panelEl.hasAttribute('aria-busy') ? usual : 0) } : { right: panelEl.offsetWidth + 16, bottom: 0 };
  };
  try {
    view = createTree(stage, data, {
      // on a phone the root's mark carries the framework's short name, so the names after it can be read at full size
      shortRoot: FRAMEWORKS.find((f) => f.field === el.dataset.field)?.short,
      // arf.js 137 to 145. There a click opens the panel for a tool and opens or closes anything else. Here every
      // technique has details, so a click on a branch does both, in one redraw: a second click on the same branch
      // closes it and its details together. A tool opens a panel of its own. A branch closed with one of its tools
      // open shows its own details meanwhile, and brings the tool back when it is opened again.
      node(d) {
        const branch = hasKids(d);
        if (branch) view.toggle(d);
        let on: TreeNode | null = d;
        // a branch that opens always has details beside it, so the tree and the panel cannot fall out of step
        if (branch && d.children) panel.show(on = places.within(d));
        else if (!panel.pick(d)) on = null;
        // the node stays where the reader clicked it, and clear of the panel, while the tree moves round it
        view.update(d);
        announce.textContent = on ? `Details shown: ${on.data.name}` : 'Details closed';
        // closing a branch is not reading it: what was open inside it is kept
        if (branch && !d.children) requestSync(); else changed();
      },
      // (no click on the background closes the drawer: it stays out until its cross or Escape)
      // the pointer or the keyboard resting on a node: its details are fetched now, so its card is whole when opened
      hover(d) {
        if (isTool(d)) { loadTools()?.catch(() => {}); return; }
        const p = partOfNode(d);
        if (p && !loaded.has(p)) details(p).catch(() => {});
      },
      cover,
      // a branch opened or closed: the address says which are open
      changed: requestSync,
    });
    byId.set(view.root.data.id, view.root);
    for (const d of view.all) byId.set(d.data.id, d);
    // a framework is one field: its branch is open from the start, as the original's first level is
    const only = view.root.children?.length === 1 ? view.root.children[0] as TreeNode : null;
    // (and the whole of it, opened, fitted in the window: the first fit was made with it closed)
    if (only?._children) { view.toggle(only); view.update(); view.fitAll(); }

    // the details (where it came from, further reading, steps and so on) are kept out of the tree file so the page
    // opens sooner, in a small file for each family; each is fetched once, and put into the items the tree and map share
    const loading = new Map<string, Promise<void>>();
    const loaded = new Set<string>();
    details = (part: string) => {
      let coming = loading.get(part);
      if (!coming) {
        coming = fetch(`${el.dataset.details}${encodeURIComponent(part)}.json`, { signal: stop.signal })
          .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json() as Promise<Record<string, Details>>; })
          .then((all) => {
            for (const [id, more] of Object.entries(all)) { const d = byId.get(id); if (d) Object.assign(d.data, more); }
            loaded.add(part);
          })
          .catch((err) => {
            // tried again the next time a technique of that part is opened
            loading.delete(part);
            if (!stop.signal.aborted) console.error(`framework: the details of ${part} did not load`, err);
            throw err;
          });
        loading.set(part, coming);
      }
      return coming;
    };

    panel = createPanel(panelEl, byId, {
      // a tool's text is in the tools file; any other item's details are in the file of its part
      need(d) {
        if (isTool(d)) return tools ? null : loadTools();
        const part = partOfNode(d);
        return part && !loaded.has(part) ? details(part) : null;
      },
      tool(d) { const id = libraryIdOf(d.data.id); return id ? tools?.get(id) : undefined; },
      // a link in the panel to another technique or to a tool (or the way back from a tool to its entry): found in
      // the tree as a search result is, and shown. The reader is reading the panel, so the keyboard stays in it, at
      // its new title.
      go(d) {
        const before = panel.current();
        // a tool, and the way back from a tool to its own entry, move within the branch that is open: nothing is closed.
        // A link to another technique takes the tree to it, as a search result does.
        const near = isTool(d) || (!!before && isTool(before) && before.parent === d);
        panel.show(d);
        if (mapOn) onMap(d);
        else if (near) {
          const was = d.shown;
          view.openTo(d);
          view.update();
          if (!was) view.centre(d);
        } else view.reveal(d);
        q('[data-p="title"]').focus({ preventScroll: true });
        announce.textContent = `Details shown: ${d.data.name}`;
        changed();
      },
      // the panel's own button: the keyboard goes back to the node the panel was about
      closed(was) { view.update(); map?.pick(null); if (isTool(was)) map?.found(null); back(was); announce.textContent = 'Details closed'; changed(); },
      say(text) { announce.textContent = text; },
    }, data.elsewhere ?? {});
  } catch (err) {
    // a tree file that loaded but cannot be drawn: the list comes back
    console.error('framework: the tree could not be drawn', err);
    stage.querySelector('svg')?.remove();
    fallback.hidden = false;
    el.classList.remove('is-live');
    said.textContent = 'The tree could not be drawn. Every technique is in the list below.';
    return () => stop.abort();
  }
  window.addEventListener('resize', () => { place(); view.resize(); map?.resize(); panel.resize(); }, { signal: stop.signal });

  // arf.js 640 to 653
  function closePanel(withKeyboard = false) {
    // the keyboard was in the panel, which is about to go: it returns to the tree with the reader (Escape always sends it back)
    const within = withKeyboard || panelEl.contains(document.activeElement);
    const was = panel.close();
    if (!was) return;
    view.update();
    map?.pick(null);
    if (isTool(was)) map?.found(null);
    if (within) back(was);
    announce.textContent = 'Details closed';
    changed();
  }
  /** What the panel shows, on the map: a tool is shown round its technique, which is the one picked, and itself marked. */
  function onMap(d: TreeNode) {
    const up = upOf(d).data.id;
    map?.pick(up);
    map?.found(isTool(d) ? d.data.id : null);
    map?.centre(up);
  }
  /** The keyboard goes back to the node the panel was about; if a search has since folded that node away, to the
   *  node the search found, or to the search box. */
  function back(was: TreeNode) {
    if (mapOn) { map?.focus(upOf(was).data.id); return; }
    const drawn = view.root.descendants() as TreeNode[];
    const to = drawn.includes(was) ? was : drawn.find((d) => d.found);
    if (to) view.focus(to);
    else q<HTMLInputElement>('[data-search]').focus({ preventScroll: true });
  }

  // --- the three buttons at the foot of the drawing: nearer, further, everything (not in arf.js, where only the
  // mouse wheel zooms, which a keyboard cannot do and a reader has to discover) ---
  q('[data-zoom-in]').addEventListener('click', () => (mapOn && map ? map : view).zoomBy(1.4), { signal: stop.signal });
  q('[data-zoom-out]').addEventListener('click', () => (mapOn && map ? map : view).zoomBy(1 / 1.4), { signal: stop.signal });
  q('[data-zoom-fit]').addEventListener('click', () => (mapOn && map ? map : view).fitAll(), { signal: stop.signal });
  // back to the tree as it was when the page opened: every branch closed, the details and the search put away
  q('[data-reset]').addEventListener('click', () => {
    clearTimeout(timer);
    input.value = '';
    hideResults();
    hint.wake();
    if (panel.current()) panel.close();
    places.clear();
    map?.pick(null);
    map?.found(null);
    view.reset();
    // the button goes once nothing is open: the keyboard moves to the one beside it
    q('[data-zoom-fit]').focus({ preventScroll: true });
    changed();
    announce.textContent = 'Tree reset: every branch closed';
  }, { signal: stop.signal });
  // turning, in the mind map only (the buttons are hidden with the tree)
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-turn]')) b.addEventListener('click', () => { if (mapOn && map) map.turnBy(Number(b.dataset.turn) * Math.PI / 8); }, { signal: stop.signal });
  // the slow turn of the orbs: pressed means paused. Any use of the map pauses it as well, and says so here. For a
  // reader who asks for no motion the orbs never turn on their own, so there is nothing to pause.
  const spinBtn = q<HTMLButtonElement>('[data-spin]');
  spinBtn.hidden = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const spinShown = (on: boolean) => {
    spinBtn.setAttribute('aria-pressed', String(!on));
    spinBtn.title = on ? 'Pause the slow turn' : 'Turn the map slowly again';
  };
  spinBtn.addEventListener('click', () => {
    if (!mapOn || !map) return;
    if (spinBtn.getAttribute('aria-pressed') === 'true') map.play(); else map.pause();
  }, { signal: stop.signal });

  // --- the page's address: it records which view is shown, which branches are open and which entry or tool is
  // selected, so coming back to the page (from the tool library, say) brings the reader to the same spot. It is
  // written with replaceState, so the history gains nothing; "#mind-map" on its own still shows the map. ---
  let addressTimer = 0;
  function currentAddress(): Address {
    const open = view.openBranches().map((d) => d.data.id);
    const up = (id: string) => (byId.get(id)?.parent as TreeNode | null | undefined)?.data.id ?? null;
    return { view: mapOn ? 'map' : 'tree', open: deepestOpen(open, up), pick: panel.current()?.data.id ?? null };
  }
  function writeNow() {
    clearTimeout(addressTimer);
    // not while the page is being left for another one (the address is then the other page's), nor before it is set up
    if (!ready || !el.isConnected || location.pathname !== startPath) return;
    const about = panel.current()?.data.name;
    document.title = about ? `${about} · ${pageTitle}` : pageTitle;
    const next = writeAddress(currentAddress());
    // another part of the address, such as #main, is left alone while there is nothing to say
    if (next === location.hash || (!next && !parseAddress(location.hash))) return;
    try { history.replaceState(history.state, '', location.pathname + location.search + next); } catch { /* some browsers limit how often */ }
  }
  function requestSync() {
    if (!ready) return;
    showReset();
    clearTimeout(addressTimer);
    addressTimer = window.setTimeout(writeNow, ADDRESS_WAIT);
  }
  /** Reset is offered only while there is something to close */
  function showReset() { q('[data-reset]').hidden = !view.openBranches().length; }
  /** something the address records has changed, or what the reader is on */
  function changed() { places.read(panel.current()); requestSync(); }

  // --- tree or mind map: two views in the same box, one shown at a time (Learn has its own page). ---
  const viewBtns = [...el.querySelectorAll<HTMLButtonElement>('[data-view]')];
  /** Learn has its own page now: an old "#learn" address goes there on OSINT, and means the tree elsewhere. */
  function learnMoved(a: Address | null): boolean {
    if (a?.view !== 'learn') return false;
    if (el.dataset.field === 'osint') { location.replace('/osint-framework-2/learn/'); return true; }
    a.view = 'tree';
    return false;
  }
  const VIEW_SAID: Record<ViewName, string> = { tree: 'Tree shown', map: 'Mind map shown: every technique, with what each grew out of', learn: 'Learn shown: training, CTFs, reading and papers' };
  function setView(next: ViewName, say = true) {
    const toMap = next === 'map';
    mapOn = toMap;
    el.classList.toggle('is-map', toMap);
    for (const b of viewBtns) b.setAttribute('aria-pressed', String(b.dataset.view === next));
    const shown = [...byId.values()].find((d) => d.picked);
    if (toMap) {
      try {
        map ??= createMap(stage, data, {
          // a click shows the technique's details and lights its line of descent; a second click puts both away
          node(id) {
            const d = byId.get(id);
            if (!d) return;
            const before = panel.current();
            const open = panel.pick(d);
            view.update();
            // a tool is shown round its technique, which stays the one picked, and is itself marked
            map?.pick(open ? upOf(d).data.id : null);
            if (isTool(d) || (before && isTool(before))) map?.found(open && isTool(d) ? id : null);
            if (open) map?.clear(upOf(d).data.id);
            announce.textContent = open ? `Details shown: ${d.data.name}` : 'Details closed';
            changed();
          },
          cover,
          turning: spinShown,
        });
      } catch (err) {
        console.error('framework: the mind map could not be drawn', err);
        stage.querySelector('svg.fw-map')?.remove();
        setView('tree', false);
        announce.textContent = 'The mind map could not be drawn. The tree is shown.';
        return;
      }
      map.resize();
      map.pick(shown ? upOf(shown).data.id : null);
      // what the search last found is marked in the map as it is in the tree (and a tool shown, round its technique)
      map.found(shown && isTool(shown) ? shown.data.id : [...byId.values()].find((d) => d.found)?.data.id ?? null);
    } else {
      view.resize();
      // the technique whose details are open is opened in the tree as well, wherever it sits
      // (only if it is folded away: what the reader had open, and what the search found, stay as they were)
      if (shown && shown.parent && !shown.shown) {
        const found = [...byId.values()].find((d) => d.found);
        view.reveal(shown);
        view.clearFound();
        if (found) found.found = true;
      }
      view.update();
    }
    writeNow();
    if (say) announce.textContent = VIEW_SAID[next];
  }
  for (const b of viewBtns) b.addEventListener('click', () => setView((b.dataset.view as ViewName | undefined) ?? 'tree'), { signal: stop.signal });

  /**
   * Bring the page to what an address says: its branches open (and everything above them), its entry or tool
   * selected. Nothing the reader has open is closed. Names the address holds that are not in the tree are left out.
   */
  function restore(a: Address) {
    for (const id of a.open) { const d = byId.get(id); if (d && d !== view.root) view.openTo(d, true); }
    const sel = a.pick ? byId.get(a.pick) : undefined;
    if (sel && sel !== view.root) {
      view.openTo(sel);
      panel.show(sel);
      places.read(sel);
    }
    view.update();
    return sel && sel !== view.root ? sel : null;
  }
  // (another part of the page's address, such as #main, says nothing about the view either way)
  // a link elsewhere on the page that names a view (the note in Credits points to Learn): switch to it and bring the framework into sight
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-show-view]');
    if (!a) return;
    const want = a.dataset.showView as ViewName;
    if (want !== 'tree' && want !== 'map') return;
    e.preventDefault();
    // the link sits in Credits, which closes: the keyboard moves on to the view it opened rather than being dropped
    const fromCredits = creditsBox.contains(a);
    setView(want);
    setCredits(false);
    if (fromCredits) q<HTMLButtonElement>(`[data-view="${want}"]`).focus({ preventScroll: true });
    el.scrollIntoView({ block: 'start' });
  }, { signal: stop.signal });
  window.addEventListener('hashchange', () => {
    const a = parseAddress(location.hash);
    if (learnMoved(a)) return;
    if (a) {
      const sel = restore(a);
      if (sel && !a.open.length) view.centre(sel);
      if ((a.view === 'map') !== mapOn) setView(a.view);
      else changed();
    } else if (!location.hash && mapOn) setView('tree');
  }, { signal: stop.signal });
  if (refreshed()) try { history.replaceState(history.state, '', location.pathname + refreshedHash(location.hash)); } catch { /* the page then opens as its address says */ }
  const asked0 = parseAddress(location.hash);
  // the page is leaving for Learn OSINT: nothing more to set up
  if (learnMoved(asked0)) return () => stop.abort();
  if (asked0) {
    const sel = restore(asked0);
    if (sel) view.centre(sel); else if (asked0.open.length) view.fitAll();
    if (asked0.view !== 'tree') setView(asked0.view, false);
    // the map is drawn by now when the address asks for it: the selected entry is brought to its middle
    const drawnMap = map as MapView | null;
    if (mapOn && sel && drawnMap) drawnMap.centre(upOf(sel).data.id);
  }

  // --- the search box (arf.js 296 to 415) ---
  const input = q<HTMLInputElement>('[data-search]');
  const results = q('[data-results]');
  const entries = view.all.map((node) => {
    const { name, description } = node.data;
    // of two that answer as well, the technique comes before a tool, and the larger subject before the smaller
    const weight = weightOf(node.data);
    const up = node.parent && node.parent !== view.root ? (node.parent as TreeNode).data.name : undefined;
    return { name, description, up, weight, node };
  });
  let matches: typeof entries = [];
  let timer = 0;
  // while the box is empty and unused it types out a few searches worth trying
  const hint = createHint(input, EXAMPLES_BY_FIELD[el.dataset.field ?? '']);

  function hideResults() {
    results.replaceChildren();
    results.hidden = true;
    matches = [];
    also.replaceChildren();
    also.hidden = true;
  }

  // --- what the same search finds in the other two frameworks: their tree files are fetched the first time the
  // reader searches, and the line links to the same search there ---
  const also = q('[data-also]');
  const here = el.dataset.field;
  const others = FRAMEWORKS.filter((f) => f.field !== here);
  let otherEntries: Promise<Array<{ fw: (typeof FRAMEWORKS)[number]; entries: Array<{ name: string; description: string }> }>> | null = null;
  const flat = (n: TreeItem, out: Array<{ name: string; description: string }> = []) => {
    if (n.kind !== 'root') out.push({ name: n.name, description: n.description });
    for (const c of n.children ?? []) flat(c, out);
    return out;
  };
  function loadOthers() {
    otherEntries ??= Promise.all(others.map((fw) => fetch(`${el.dataset.trees}${fw.field}.json`, { signal: stop.signal })
      .then((res) => (res.ok ? res.json() as Promise<TreeItem> : null))
      .then((t) => ({ fw, entries: t ? flat(t) : [] }), () => ({ fw, entries: [] }))));
    return otherEntries;
  }
  // --- the tools of the library that are not in the tree: their names, fetched when the reader first turns to the search ---
  let shelf: Array<{ id: string; name: string }> | null = null;
  let shelfComing: Promise<void> | null = null;
  function loadShelf() {
    const url = el.dataset.library;
    if (!url || shelf) return;
    shelfComing ??= fetch(url, { signal: stop.signal })
      .then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.json() as Promise<Array<[string, string]>>; })
      .then((all) => {
        shelf = all.map(([id, name]) => ({ id, name }));
        // a search is already on show: it is run again with the library, unless the reader has moved into the list
        const query = input.value.trim();
        if (query && !results.hidden && !results.contains(document.activeElement)) doSearch(query);
      })
      .catch(() => { shelfComing = null; });
  }
  async function countElsewhere(query: string) {
    const all = await loadOthers();
    // the reader has typed on since
    if (input.value.trim() !== query || results.hidden) return;
    const found = all.map((o) => ({ fw: o.fw, n: find(query, o.entries).length })).filter((o) => o.n);
    also.replaceChildren();
    if (!found.length) { also.hidden = true; return; }
    also.append('Also ');
    found.forEach((o, i) => {
      if (i) also.append(' and ');
      const a = document.createElement('a');
      // after the #, so the words are not sent to the server
      a.href = `${o.fw.path}#q=${encodeURIComponent(query)}`;
      a.textContent = `${o.n} in ${o.fw.short}`;
      also.append(a);
    });
    also.hidden = false;
  }

  /** the query the results are for, so Enter knows whether they answer what is typed now */
  let answered = '';
  function doSearch(query: string) {
    answered = query;
    // the mark of the last find goes whenever the query changes, from the drawing as well as from the records
    // (arf.js redraws only when the box is emptied, so its mark stays on screen through the next search)
    view.clearFound();
    view.update();
    map?.found(null);
    results.replaceChildren();
    if (!query) {
      hideResults();
      return;
    }
    results.hidden = false;
    loadShelf();
    // something the reader has, not something to read about: the Pivot finder starts from it. What was typed is not passed on.
    const held = el.dataset.library ? heldValue(query) : null;
    const value = held && held !== 'domain' && held !== 'username';
    matches = value ? [] : find(query, entries);
    const domainNamed = held === 'domain' && matches.some((m) => m.name.toLowerCase().includes(query.toLowerCase()));
    const looks = held && `That looks like ${withA(held)}.`;
    if (held && !domainNamed) line('fw-hand').append(`${looks} The `, link('Pivot finder', pivotHref(held)), ' shows what you can find from one.');
    if (value) {
      also.replaceChildren();
      also.hidden = true;
      announce.textContent = `${looks} Try the Pivot finder.`;
      return;
    }
    countElsewhere(query).catch(() => {});

    // the library has far more tools than the tree: those that answer are offered when the tree has little or nothing
    // to say, and always when one has the very name that was typed
    const near = find(query, shelf ?? []);
    const exact = near.filter((t) => t.name.toLowerCase() === query.toLowerCase());
    const hits = exact.length ? exact : near;
    let more = matches.length ? (matches.length < 5 ? hits.slice(0, 3) : exact.slice(0, 1)) : hits.slice(0, 5);
    const some = matches.length > 0;
    if (!some) {
      if (!hits.length) matches = nearest(query, entries);
      // a slip in the name of a tool that only the library has
      if (!more.length && !/\s/.test(query)) more = nearest(query, shelf ?? [], 2);
      line('fw-none').textContent = hits.length
        ? (exact.length ? `${exact[0].name} is in the Library, not in the tree yet.` : `Nothing in the tree for “${query}”, but the Library has:`)
        : `No results found for “${query}”.${matches.length || more.length ? ' The nearest names:' : ''}`;
    }
    if (matches.length) {
      const box = document.createElement('div');
      box.setAttribute('role', 'listbox');
      box.setAttribute('aria-label', some ? 'Search results' : 'Nearest names');
      listIn(box);
      results.append(box);
    }
    if (more.length) {
      if (matches.length) line('fw-shelf').textContent = 'In the Library, not in the tree';
      for (const t of more) {
        const a = link(t.name, libraryHref(t.id));
        a.className = 'fw-lib';
        a.append(Object.assign(document.createElement('span'), { className: 'fw-pill', textContent: 'Library' }));
        results.append(a);
      }
    }
    if (!some) {
      if (!held && el.dataset.library && maybeUsername(query)) line('fw-missing').append('If that is a username, the ', link('Pivot finder', pivotHref('username')), ' shows what you can find from one.');
      if (!exact.length) {
        // its page searches more than names
        if (el.dataset.library && held !== 'username' && !maybeUsername(query)) line('fw-missing').append(link(`Search the Library for “${query}”`, librarySearchHref(query)));
        const a = Object.assign(link('Suggest a tool', suggestLinks().tool), { target: '_blank', rel: 'noopener noreferrer' });
        line('fw-missing').append('Is something missing? ', a, ' on GitHub.');
      }
    }
    const n = matches.length;
    const said = [n ? (some ? `${n} ${n === 1 ? 'result' : 'results'}` : `${n} near ${n === 1 ? 'name' : 'names'}`) : '', more.length ? `${more.length} in the Library` : ''].filter(Boolean).join(', ');
    announce.textContent = some ? `${said}. Enter opens ${matches[0].name}` : `No results for ${query}${said ? `. ${said}` : ''}`;
  }
  /** a line of words in the results */
  function line(cls: string) { const p = document.createElement('p'); p.className = cls; results.append(p); return p; }
  function link(text: string, href: string) { return Object.assign(document.createElement('a'), { href, textContent: text }); }

  /** the matches, each with its name, what it is and the way to it */
  function listIn(box: HTMLElement) {
    matches.forEach((m, idx) => {
      const item = document.createElement('div');
      item.className = 'fw-result';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      // one stop for the Tab key; the arrow keys go through the rest
      item.tabIndex = idx ? -1 : 0;
      item.dataset.idx = String(idx);
      const name = document.createElement('div');
      name.className = 'fw-result-name';
      name.textContent = m.name;
      const kind = document.createElement('span');
      kind.className = 'fw-pill';
      kind.textContent = KIND_WORD[m.node.data.kind] ?? m.node.data.kind;
      const top = document.createElement('div');
      top.className = 'fw-result-top';
      top.append(name, kind);
      item.append(top);
      const path = pathLine(m.node.ancestors().reverse().map((a) => a.data.name));
      if (path) { const p = document.createElement('div'); p.className = 'fw-result-path'; p.textContent = path; item.append(p); }
      box.append(item);
    });
  }

  // arf.js 380 to 415: show the node in the tree, then put the search box away. Here its details open too, as they do
  // for a click on the node
  function choose(target: EventTarget | null) {
    const item = (target as Element | null)?.closest<HTMLElement>('.fw-result');
    const m = item ? matches[Number(item.dataset.idx)] : undefined;
    if (!m) return;
    // a search still waiting on the last key would bring the list back over the tree
    clearTimeout(timer);
    // the details first, so the tree brings the node clear of them
    panel.show(m.node);
    view.reveal(m.node);
    hideResults();
    input.value = '';
    if (mapOn) onMap(m.node);
    // the keyboard goes with the reader, to the details; closing them takes it to the node, as it does for a link in the panel
    q('[data-p="title"]').focus({ preventScroll: true });
    announce.textContent = `Details shown: ${m.name}`;
    // the box is empty again and the reader has left it
    hint.wake();
    changed();
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const query = input.value.trim();
    timer = window.setTimeout(() => doSearch(query), SEARCH_WAIT);
  }, { signal: stop.signal });
  // The list hangs over the tree (in arf.js it pushes the tree down), so it has to go away when the reader turns
  // to something else, and come back when they return to the box.
  input.addEventListener('focus', () => { loadShelf(); if (results.hidden && input.value.trim()) doSearch(input.value.trim()); }, { signal: stop.signal });
  const ROWS = '.fw-result,.fw-lib';
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const query = input.value.trim();
    // Enter opens the best result at once. A guess at what was meant is not opened: the keyboard goes to it, to be looked at first.
    if (e.key === 'Enter' && query) {
      e.preventDefault();
      clearTimeout(timer);
      if (results.hidden || answered !== query) doSearch(query);
      const list = results.querySelector('[role=listbox]');
      if (list?.getAttribute('aria-label') === 'Search results') choose(list.querySelector('.fw-result')!);
      else results.querySelector<HTMLElement>(ROWS)?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' || results.hidden) return;
    const first = results.querySelector<HTMLElement>(ROWS);
    if (first) { e.preventDefault(); first.focus(); }
  }, { signal: stop.signal });
  document.addEventListener('pointerdown', (e) => {
    if (!results.hidden && !(e.target as Element).closest('.fw-search')) { clearTimeout(timer); hideResults(); }
  }, { signal: stop.signal });
  results.addEventListener('click', (e) => choose(e.target), { signal: stop.signal });
  results.addEventListener('keydown', (e) => {
    const item = (e.target as Element).closest<HTMLElement>(ROWS);
    if (!item) return;
    if (item.matches('.fw-result') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(item); return; }
    const rows = [...results.querySelectorAll<HTMLElement>(ROWS)], at = rows.indexOf(item);
    const to = e.key === 'ArrowDown' ? rows[at + 1] : e.key === 'ArrowUp' ? rows[at - 1] ?? input : null;
    if (to) { e.preventDefault(); to.focus(); }
  }, { signal: stop.signal });

  // --- an address can carry what to show: ?open=<id> opens an item with its details (a link from another
  // framework, or one passed on), #q=<words> runs that search (from the search of another framework; ?q= does too) ---
  function wordsIn(hash: string): string | null {
    if (!hash.startsWith('#q=')) return null;
    try { return decodeURIComponent(hash.slice(3)).trim().slice(0, 120) || null; } catch { return null; }
  }
  window.addEventListener('hashchange', () => { const words = wordsIn(location.hash); if (words) { input.value = words; doSearch(words); } }, { signal: stop.signal });
  const asked = new URLSearchParams(location.search);
  const openId = asked.get('open'), askedQ = wordsIn(location.hash) ?? asked.get('q')?.trim().slice(0, 120);
  const opened = openId ? byId.get(openId) : undefined;
  // (an address that records the reader's own spot, written as they went, comes after this one and wins over it)
  if (!asked0?.pick && !asked0?.open.length && opened && opened !== view.root && opened.data.kind !== 'tool') {
    view.reveal(opened);
    view.clearFound();
    panel.show(opened);
    // (the map is already drawn when the address also asks for it: #mind-map)
    const drawn = map as MapView | null;
    if (mapOn && drawn) { drawn.pick(opened.data.id); drawn.centre(opened.data.id); }
    view.update(opened);
    announce.textContent = `Details shown: ${opened.data.name}`;
    changed();
  } else if (askedQ && !asked0?.pick && !asked0?.open.length) {
    input.value = askedQ;
    doSearch(askedQ);
  }

  // --- the Key: a disclosure (https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/). A real button with aria-expanded;
  // Enter and Space toggle it as for any button. Escape and a press outside close it; Escape puts the keyboard back on the button.
  // On a phone it fills the screen and is a modal dialog (https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/): the keyboard
  // goes into it, stays in it, and comes back to the button. ---
  const keyBtn = q<HTMLButtonElement>('[data-key-open]');
  const keyBox = q('[data-key-box]');
  const keyClose = q<HTMLButtonElement>('[data-key-close]');
  const onPhone = () => matchMedia('(max-width:768px)').matches;
  // a window turned or resized across the phone width while the Key is open: its sheet changes, and so do its dialog
  // marking and where the keyboard is
  matchMedia('(max-width:768px)').addEventListener('change', () => { if (!keyBox.hidden) setKey(true); }, { signal: stop.signal });
  const fwBox = el.closest('.fw') ?? el;
  // On a phone the details sheet steps aside while Credits or the Key is open over the tree, and comes back as it
  // was when they close: it is only hidden, never closed.
  const tuck = () => fwBox.classList.toggle('is-tucked', onPhone() && (!keyBox.hidden || isOpen(creditsBox) || isOpen(suggestBox)));
  function setKey(open: boolean, back = false) {
    keyBox.hidden = !open;
    keyBtn.setAttribute('aria-expanded', String(open));
    // only a full-screen sheet shuts the page behind it out; on a desk the page stays in use
    if (open && onPhone()) { keyBox.setAttribute('aria-modal', 'true'); keyClose.focus({ preventScroll: true }); } else keyBox.removeAttribute('aria-modal');
    if (!open && (back || onPhone())) keyBtn.focus({ preventScroll: true });
    tuck();
  }
  keyBtn.addEventListener('click', () => { if (keyBox.hidden) putAway(); setKey(keyBox.hidden); }, { signal: stop.signal });
  keyClose.addEventListener('click', () => setKey(false), { signal: stop.signal });
  // capture: the map and the tree take some presses for themselves
  document.addEventListener('pointerdown', (e) => {
    if (keyBox.hidden) return;
    const at = e.target as Node;
    if (!keyBox.contains(at) && !keyBtn.contains(at)) setKey(false);
  }, { capture: true, signal: stop.signal });
  // --- Credits: a button in the strip at the foot opens the credits upward over the tree, a disclosure like the Key. Escape
  // and a press outside close it. (In a short window, or without scripts, the credits are plain text at the foot of the page
  // and the button is not shown: the class only matters to the stylesheet's one-screen shell.) ---
  const creditsBtn = q<HTMLButtonElement>('[data-credits-open]');
  const creditsBox = q('[data-credits]');
  // Suggest a change, at the other end of the strip, opens and closes in the same way; one of the two is open at a time
  const suggestBtn = q<HTMLButtonElement>('[data-suggest-open]');
  const suggestBox = q('[data-suggest-box]');
  function isOpen(box: HTMLElement) { return box.classList.contains('is-open'); }
  function setBox(box: HTMLElement, btn: HTMLButtonElement, open: boolean, back = false) {
    box.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (back) btn.focus({ preventScroll: true });
    tuck();
  }
  function setCredits(open: boolean, back = false) { setBox(creditsBox, creditsBtn, open, back); }
  function setSuggest(open: boolean, back = false) { setBox(suggestBox, suggestBtn, open, back); }
  function putAway() { setCredits(false); setSuggest(false); }
  for (const [box, btn] of [[creditsBox, creditsBtn], [suggestBox, suggestBtn]] as const) {
    btn.addEventListener('click', () => {
      const open = !isOpen(box);
      if (open) { setKey(false); putAway(); }
      setBox(box, btn, open);
    }, { signal: stop.signal });
    document.addEventListener('pointerdown', (e) => {
      if (!isOpen(box)) return;
      const at = e.target as Node;
      if (!box.contains(at) && !btn.contains(at)) setBox(box, btn, false);
    }, { capture: true, signal: stop.signal });
  }
  // only one thing stands over the tree at a time on a phone: opening the details puts Credits and the Key away, and
  // opening either of those tucks the details away until they close (they were stacked on top of each
  // other). On a desk the Key sits beside the drawer, so only Credits makes way there.
  let wasReading = fwBox.classList.contains('is-reading');
  new MutationObserver(() => {
    // only the moment the details open: the box's other classes (the tuck among them) change too
    const now = fwBox.classList.contains('is-reading');
    const opened = now && !wasReading;
    wasReading = now;
    if (!opened) return;
    putAway();
    if (onPhone() && !keyBox.hidden) setKey(false);
  }).observe(fwBox, { attributes: true, attributeFilter: ['class'] });
  // the sheet on a phone keeps the Tab key to itself
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || keyBox.hidden || !onPhone()) return;
    const stops = [...keyBox.querySelectorAll<HTMLElement>('button, a[href]')];
    const first = stops[0], last = stops[stops.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    if (!keyBox.contains(at) || at === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  }, { signal: stop.signal });

  // Escape puts away, one at a time: the Key, then Credits, then the search results (when they are over the tree), then the details
  // drawer, which sends the keyboard back to the item it was about.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!keyBox.hidden) setKey(false, true);
    else if (isOpen(creditsBox)) setCredits(false, true);
    else if (isOpen(suggestBox)) setSuggest(false, true);
    // the box takes the keyboard first: its focus brings the list back only when the list is away
    else if (!results.hidden) { clearTimeout(timer); input.focus({ preventScroll: true }); hideResults(); }
    else closePanel(true);
  }, { signal: stop.signal });

  // from here the address follows the reader (and says what an address with `?open=` has just opened)
  ready = true;
  showReset();
  writeNow();

  return () => {
    stop.abort();
    clearTimeout(timer);
    clearTimeout(addressTimer);
    hint.destroy();
    map?.destroy();
    panel.destroy();
    view.destroy();
  };
}
