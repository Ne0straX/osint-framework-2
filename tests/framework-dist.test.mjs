// OSINT Framework 2.0 and its two sister frameworks: checks on the built pages and their tree files. Run
// `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { DIST, htmlFiles } from './helpers.mjs';

const read = (p) => readFileSync(join(DIST, p), 'utf8');
/** the three frameworks: each a page of its own, with a tree file of its own */
const PAGES = [
  { field: 'osint', dir: 'osint-framework-2', name: 'OSINT Framework 2.0', short: 'OSINT' },
  { field: 'stego', dir: 'stego-framework', name: 'Steganography Framework', short: 'Steganography' },
  { field: 'forensics', dir: 'forensics-framework', name: 'Forensics Framework', short: 'Forensics' },
];
/** the built style sheets, with the rules read back as property maps (the build rewrites the text, so the tests read meaning, not spelling) */
const sheets = () => readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');
/** every rule whose selector list has `sel` as one of its items, in file order, each as { property: value } */
const rules = (css, sel) => [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(',').map((x) => x.trim()).includes(sel))
  .map((m) => Object.fromEntries(m[2].split(';').filter(Boolean).map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; })));
const decl = (css, sel) => Object.assign({}, ...rules(css, sel));
/** the bodies of every @media (or other at-rule) block that starts with `marker` */
const blocks = (css, marker) => {
  const out = [];
  for (let at = css.indexOf(marker); at >= 0; at = css.indexOf(marker, at + 1)) {
    const open = css.indexOf('{', at);
    let depth = 0, i = open;
    for (; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) break; }
    out.push(css.slice(open + 1, i));
  }
  return out;
};
const zOf = (css, sel) => Number(rules(css, sel).find((r) => r['z-index'])?.['z-index']);
const pageOf = (field) => read(`${PAGES.find((p) => p.field === field).dir}/index.html`);
const page = () => pageOf('osint');
const treeText = (field) => read(`osint-framework-2/data/tree-${field}.json`);
const treeOf = (field) => JSON.parse(treeText(field));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
import { EXAMPLES_BY_FIELD } from '../src/lib/frameworkHint.ts';
import { find } from '../src/lib/frameworkSearch.ts';
import { ACTIVE_BADGE, ACTIVE_MEANS, GREY_BADGE, KIND_WORD, PRICE_UNKNOWN, STATUS_MEANS, STATUS_WORD, TOOL_FORM, TOOL_PRICE } from '../src/lib/frameworkText.ts';
const flatten = (n, out = []) => { out.push(n); (n.children ?? []).forEach((c) => flatten(c, out)); return out; };
const FIELD_IDS = ['osint', 'stego', 'forensics'];
/** the parts a framework's details are kept in: its field, and each family (the third level down) */
const partsOf = (field) => [field, ...treeOf(field).children[0].children.flatMap((b) => b.children ?? []).filter((n) => n.kind !== 'tool').map((n) => n.id)];
const partFile = (part) => JSON.parse(read(`osint-framework-2/data/details-${encodeURIComponent(part)}.json`));
/** all of a framework's details, from all its parts */
const detailsOf = (field) => Object.assign({}, ...partsOf(field).map(partFile));
const detailFiles = () => readdirSync(join(DIST, 'osint-framework-2/data')).filter((n) => n.startsWith('details-')).map((n) => join(DIST, 'osint-framework-2/data', n));
/** a framework's tree file with its details put back into its items, as the page does */
const wholeOf = (field) => {
  const root = treeOf(field);
  const byId = new Map(flatten(root).map((n) => [n.id, n]));
  for (const [id, more] of Object.entries(detailsOf(field))) Object.assign(byId.get(id), more);
  return root;
};
/** every technique of the three frameworks, details and all: no roots, no tools */
const allItems = () => FIELD_IDS.flatMap((f) => flatten(wholeOf(f)).slice(1)).filter((n) => n.kind !== 'tool');
const css = () => readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');

test('three pages, one for each framework, each with its title, its tree box and links to the other two', () => {
  for (const p of PAGES) {
    const html = pageOf(p.field);
    assert.match(html, new RegExp(`<title>${p.name.replace(/\./g, '\\.')} · Neostrax</title>`), p.dir);
    assert.match(html, new RegExp(`<h1 class="fw-title"[^>]*>${p.name.replace(/\./g, '\\.')}</h1>`), p.dir);
    assert.match(html, new RegExp(`<section class="fw"[^>]* data-framework data-field="${p.field}" data-src="/osint-framework-2/data/tree-${p.field}\\.json"`), p.dir);
    const sisters = html.match(/<nav class="fw-sisters"[\s\S]*?<\/nav>/)?.[0] ?? '';
    for (const q of PAGES) assert.match(sisters, new RegExp(`<a href="/${q.dir}/"${q === p ? ' aria-current="page"' : ''}>${q.short}</a>`), `${p.dir} links to ${q.dir}`);
  }
});

test('the parts of the page: search box, details panel and the Key; the Notes panel is gone and its words live in the Key', () => {
  const html = page();
  assert.match(html, /<input type="search"[^>]* data-search placeholder="Search techniques\.\.\."[^>]* aria-label="Search techniques"/);
  assert.match(html, /<div class="fw-results" data-results hidden>/);
  assert.match(html, /<aside class="fw-panel"[^>]* data-panel aria-label="Details"/);
  // no Notes: no button, no panel, no overlay, no code for them, nothing in the styles
  for (const f of ['osint', 'stego', 'forensics']) for (const gone of ['data-notes', 'fw-notes', 'fw-overlay', '>Notes<']) assert.ok(!pageOf(f).includes(gone), `${f}: ${gone}`);
  assert.doesNotMatch(sheets(), /\.fw-notes|\.fw-overlay|\.fw-btn\b/);
  const js = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f)).map((f) => read(`_astro/${f}`)).join('\n');
  assert.doesNotMatch(js, /data-notes|toggleNotes/);
  // the circle lines and Disputed are in the Key, once each
  assert.equal(html.split('A filled circle has more inside').length - 1, 1, 'the filled circle line appears once');
  assert.equal(html.split('A hollow circle is open already').length - 1, 1, 'the hollow circle line appears once');
  // getting around is one short line of button-like chips on every page, no long sentences
  for (const p of PAGES) {
    const box = pageOf(p.field).match(/<div class="fw-keybox"[\s\S]*?<!-- the details panel -->/)?.[0] ?? '';
    const row = box.match(/<p class="fw-keyget">[\s\S]*?<\/p>/)?.[0] ?? '';
    assert.ok(row, `${p.field}: the getting-around line is there`);
    assert.equal((row.match(/class="fw-keygo"/g) ?? []).length, 3, `${p.field}: three short items`);
    for (const w of ['>Search<', '>Tree<', '>Mind map<', 'Back<', 'returns you to the same spot']) assert.ok(row.includes(w), `${p.field}: ${w}`);
    assert.doesNotMatch(box, /Getting around|fw-keynote|Under each technique/, `${p.field}: no long Getting around sentences`);
  }
  // the credit says "the panels" now there is one panel
  assert.ok(!/the two panels/.test(html) && html.includes('the search, the panels and the layout: adapted from the <a'));
});

test('the tree files: a root named for its framework over its one field, every technique once in all three, links that lead somewhere', () => {
  const seen = new Map();
  const idsOf = Object.fromEntries(FIELD_IDS.map((f) => [f, new Set(flatten(treeOf(f)).map((n) => n.id))]));
  let away = 0;
  for (const p of PAGES) {
    const root = wholeOf(p.field);
    assert.equal(root.id, 'root');
    assert.equal(root.name, p.name);
    assert.deepEqual(root.children.map((c) => c.id), [p.field]);
    const all = flatten(root);
    const ids = new Set(all.map((n) => n.id));
    assert.equal(ids.size, all.length, `${p.field}: no id twice`);
    for (const n of all.slice(1)) {
      if (n.kind === 'tool') continue;
      assert.ok(!seen.has(n.id), `${n.id} is in two frameworks`);
      seen.set(n.id, p.field);
      assert.ok(n.name && n.description, `${n.id}: a name and a description`);
      // a link leads to an item of this framework, or to one of another framework that the root names
      for (const id of [...(n.from ?? []), ...(n.to ?? []), ...(n.related ?? []).map((r) => r.id), ...(n.counters ?? []).map((c) => c.id), ...(n.counteredBy ?? []).map((c) => c.id)]) {
        if (ids.has(id)) continue;
        const e = root.elsewhere?.[id];
        assert.ok(e, `${p.field}: ${n.id} links to ${id}, which is nowhere`);
        const there = PAGES.find((q) => q.short === e.where);
        assert.ok(there && there.field !== p.field && there.field === e.field, `${id}: which framework`);
        assert.ok(idsOf[there.field].has(id), `${id} is in ${there.field}`);
        assert.equal(e.href, `/${there.dir}/?open=${encodeURIComponent(id)}`);
        away++;
      }
      if (n.source !== undefined) assert.match(n.source, /^https?:\/\//, n.id);
    }
  }
  assert.ok(seen.size > 600, `${seen.size} techniques`);
  // links between fields were not lost in the split: they lead to the other framework's page
  assert.ok(away > 100, `${away} links to another framework`);
});

test('the tools of the library: under the techniques that do them, a link to their entry and nothing more of the library', () => {
  const map = JSON.parse(readFileSync(new URL('../src/data/osint-framework/tools-map.json', import.meta.url), 'utf8'));
  const library = JSON.parse(readFileSync(new URL('../src/data/library/tools.json', import.meta.url), 'utf8'));
  const activeTools = JSON.parse(readFileSync(new URL('../src/data/osint-framework/active-tools.json', import.meta.url), 'utf8'));
const greyTools = JSON.parse(readFileSync(new URL('../src/data/osint-framework/grey-tools.json', import.meta.url), 'utf8'));
  const lib = new Map(library.map((t) => [t.id, t]));
  const osint = flatten(treeOf('osint'));
  const byId = new Map(osint.map((n) => [n.id, n]));
  let tools = 0;
  for (const [id, toolIds] of Object.entries(map)) {
    const item = byId.get(id);
    assert.ok(item && item.kind !== 'tool', `tools map: ${id} is an OSINT technique`);
    const under = (item.children ?? []).filter((c) => c.kind === 'tool');
    assert.deepEqual(under.map((t) => t.id).sort(), toolIds.map((t) => `tool:${id}:${t}`).sort(), id);
    for (const t of under) {
      const entry = lib.get(t.id.slice(`tool:${id}:`.length));
      assert.ok(entry, `${t.id} is in the library`);
      // the page carries the name, the link to the library and the two marks (and, for a tool that contacts the target,
      // the grey-area flag); the library keeps the rest
      const own = t.id.slice(`tool:${id}:`.length);
      const reaches = activeTools.includes(own), grey = greyTools.includes(own) || !!item.grey;
      assert.deepEqual(Object.keys(t).sort(), ['access', ...(reaches ? ['active'] : []), 'description', 'form', ...(grey ? ['grey'] : []), 'id', 'kind', 'link', 'name']);
      assert.equal(t.active, reaches ? true : undefined, `${t.id}: Active exactly when it is in active-tools.json`);
      assert.equal(t.grey, grey ? true : undefined, `${t.id}: Grey area exactly when it is in grey-tools.json`);
      assert.equal(t.name, entry.name);
      assert.equal(t.description, '');
      assert.equal(t.link, `/library/#${encodeURIComponent(entry.id)}`);
      tools++;
    }
  }
  assert.equal(osint.filter((n) => n.kind === 'tool').length, tools, 'no tool the map does not name');
  for (const f of ['stego', 'forensics']) assert.ok(!flatten(treeOf(f)).some((n) => n.kind === 'tool'), `no tools in ${f}`);
  // the details card lists a technique's tools, and the Key says where a tool goes
  assert.match(page(), /data-p="tools-s" hidden>\s*<h3 class="fw-lbl" data-p="tools-lbl">Tools in the library<\/h3>/);
  // the long "Under each technique are the tools..." sentence went with the old Getting around row
  for (const f of ['osint', 'stego', 'forensics']) assert.doesNotMatch(pageOf(f), /Under each technique are the tools/);
});

test('the details card has a place for what became of it, little-known facts and further reading, and the tree file fills them', () => {
  const panel = page().match(/<aside class="fw-panel"[\s\S]*?<\/aside>/)?.[0] ?? '';
  for (const [part, label] of [['headed', 'What became of it'], ['rare', 'Little-known facts'], ['more', 'Further reading']]) {
    assert.match(panel, new RegExp(`data-p="${part}-s" hidden>\\s*<h3 class="fw-lbl">${label}</h3>`), label);
    assert.match(panel, new RegExp(`data-p="${part}"`), part);
  }
  assert.match(panel, /<a class="fw-cite" data-p="headed-src" target="_blank" rel="noopener noreferrer">/);
  // the deeper layer's parts: how it works, where to practise, and what spots or counters it, each hidden until filled
  for (const [part, label] of [['steps', 'How it works'], ['practice', 'Practise it'], ['counter', 'Spotting or countering it']]) {
    assert.match(panel, new RegExp(`data-p="${part}-s" hidden>\\s*<h3 class="fw-lbl">${label}</h3>`), label);
  }
  assert.match(panel, /<ol class="fw-steps" data-p="steps"><\/ol>/);
  assert.match(panel, /<a class="fw-cite" data-p="steps-src" target="_blank" rel="noopener noreferrer">/);
  assert.match(panel, /data-p="countered-by-s" hidden>\s*<h4 class="fw-sublbl">Spotted or countered by<\/h4>/);
  assert.match(panel, /data-p="counters-s" hidden>\s*<h4 class="fw-sublbl">Spots or counters<\/h4>/);
  // in reading order: what it is, how it works, where it came from ... little-known facts, similar, tools, further reading, practise it
  const at = (p) => panel.indexOf(`data-p="${p}-s"`);
  assert.ok(at('why') < at('steps') && at('steps') < at('origin'));
  assert.ok(at('counter') < at('rare') && at('rare') < at('related') && at('related') < at('tools') && at('tools') < at('more') && at('more') < at('practice'));
  const all = allItems();
  // how far a record has been checked is not on the page, not in the tree file; only Disputed is shown
  assert.equal(at('checked'), -1);
  for (const gone of ['How far this has been checked', 'How far to trust it', 'two readers', 'second reader', 'double-checked', 'is-verified', 'is-unverified', 'is-legend']) assert.ok(!page().includes(gone), gone);
  for (const p of PAGES) assert.match(pageOf(p.field), /<span class="fw-pill is-disputed">Disputed<\/span>/);
  for (const n of all) if ('status' in n) assert.equal(n.status, 'disputed', `${n.id}.status`);
  assert.ok(all.some((n) => n.status === 'disputed'), 'the disputed records keep their label');
  const web = /^https?:\/\//;
  assert.ok(all.some((n) => n.headed) && all.some((n) => n.more?.length) && all.some((n) => n.rare?.length), 'some techniques carry each');
  for (const n of all) {
    if (n.headed) assert.match(n.headed.url, web, `${n.id}.headed`);
    for (const m of n.more ?? []) assert.match(m.url, web, `${n.id}.more`);
    for (const r of n.rare ?? []) assert.match(r.url, web, `${n.id}.rare`);
  }
});

test('with scripts off each page still lists every technique of its framework, each once and by its whole name', () => {
  for (const p of PAGES) {
    const html = pageOf(p.field);
    const list = html.slice(html.indexOf('data-static'), html.indexOf('class="fw-zoom"'));
    assert.ok(list.length > 1000, p.field);
    // the names as the list gives them: a group in its summary, everything else at the start of a list item
    const listed = [...list.matchAll(/<summary[^>]*>([^<]*?)\s*<span|<li[^>]*>([^<]+)/g)].map((m) => (m[1] ?? m[2]).trim()).sort();
    // the root and the field are the page itself; the tools are in the library
    const all = flatten(treeOf(p.field)).slice(2).filter((n) => n.kind !== 'tool').map((n) => esc(n.name)).sort();
    assert.deepEqual(listed, all, p.field);
  }
});

test('nothing on the page looks usable before it is: the search, the theme switch and zoom wait for the tree', () => {
  const css = [page(), ...readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`))].join('\n');
  assert.match(css, /\.fw:not\(\.is-live\) \.fw-actions,\.fw:not\(\.is-live\) \.fw-zoom\{display:none\}/);
  assert.match(css, /\.fw:not\(\.is-live\) \.fw-search\{visibility:hidden\}/);
  assert.doesNotMatch(page(), /<section class="fw[^"]*is-live/);
});

test('the details panel is a full-height drawer on the right of the window, with no overlay and nothing shut off behind it', () => {
  const html = page();
  const stage = html.slice(html.indexOf('data-stage'), html.indexOf('class="fw-foot"'));
  assert.match(stage, /<aside class="fw-panel"[^>]* data-panel/, 'the panel is inside the stage, where the keyboard meets it after the tree');
  assert.doesNotMatch(html, /data-panel-overlay|class="fw-overlay/);
  const css = sheets();
  // on a desk (769px and wider): fixed, top 0 to bottom 0, right 0, 380px, sliding by transform, with its own edge and shadow
  const desk = blocks(css, '@media (width>=769px)').join('\n');
  const d = decl(desk, '.fw-panel');
  assert.deepEqual([d.position, d.top, d.bottom, d.right, d.width], ['fixed', '0', '0', '0', '380px']);
  assert.equal(d['max-height'], 'none');
  assert.match(d.transform, /^translate(X)?\(100%\)$/);
  assert.match(d.transition, /^transform \.24s/);
  // no thin line down its side: its own fill and its shadow set it apart
  assert.match(String(d.border), /^(0|none)/, 'no line down its side');
  assert.equal(d['border-width'], undefined);
  assert.match(d['box-shadow'], /^-14px 0 36px/, 'and a shadow, so it reads as a separate layer');
  assert.equal(decl(desk, '.fw-panel.open').transform, 'none');
  // above everything: the search box, the Key, the buttons and Credits
  const panelZ = zOf(css, '.fw-panel');
  for (const under of ['.fw-search', '.fw-keybox', '.fw-view', '.fw-zoom', '.fw.is-live .fw-credits-box']) assert.ok(panelZ > zOf(css, under), `the drawer (${panelZ}) is over ${under} (${zOf(css, under)})`);
  // phones keep the bottom sheet (and the Key becomes a sheet over the whole screen)
  const phone = blocks(css, '@media (width<=768px)').join('\n');
  const sheet = decl(phone, '.fw-panel');
  assert.equal(sheet.inset, 'auto 8px 8px', 'along the bottom, 8px in from the sides');
  assert.equal(sheet['max-height'], '46%');
  // nothing the drawer is on is faded, moved or filtered, which would hold the fixed box to it
  for (const sel of ['.fw', '.fw-stage', '.fw-head', '.fw-search']) for (const k of ['transform', 'filter', 'perspective', 'contain', 'will-change']) assert.ok(!(k in decl(css, sel)), `${sel} has ${k}`);
  for (const b of ['data-zoom-in', 'data-zoom-out', 'data-zoom-fit']) assert.ok(stage.includes(b), b);
  assert.match(stage, /data-zoom-fit[^>]*>Fit<\/button>\s*<button[^>]*data-reset hidden[^>]*>Reset<\/button>/, 'Reset sits beside Fit, hidden until a branch is open');
});

test('while the drawer is out the page behind it is dimmed by one class: a darker ground, the way to the picked item at full strength, the names still readable', () => {
  const css = sheets();
  // the ground sinks (the box itself, in a colour of its own for each theme)
  assert.equal(decl(css, '.fw.is-reading')['background-color'], 'var(--fw-sunk)');
  assert.match(decl(css, '.fw')['--fw-sunk'], /^light-dark\(color-mix\(in srgb,#000 \d+%,var\(--bg\)\),color-mix\(in srgb,#000 \d+%,var\(--bg\)\)\)$/);
  // lines and marks fade almost out, except the way to the picked item (is-path) and a node pointed at (is-thread)
  assert.equal(decl(css, '.fw.is-reading .fw-link:not(.is-path):not(.is-near):not(.is-thread)').opacity, '.22');
  assert.equal(decl(css, '.fw.is-reading .fw-node:not(.is-path):not(.is-near):not(.is-thread)>:not(text)').opacity, '.25');
  // the names fade least, in the text colour (3.9:1 or better on either ground); never set on the node itself, which the open and close move fades
  const names = decl(css, '.fw.is-reading .fw-node:not(.is-path):not(.is-near):not(.is-thread)>text');
  assert.equal(names.opacity, '.55');
  assert.equal(names.fill, 'var(--fg)');
  assert.ok(!/is-reading[^{,]*\.fw-node(:not\([^)]*\))*\{/.test(css), 'no rule sets the node itself');
  const way = decl(css, '.fw.is-reading .fw-link.is-path');
  assert.deepEqual([way.stroke, way['stroke-width']], ['var(--accent)', '2px']);
  assert.equal(decl(css, '.fw.is-reading .fw-node.is-path text').fill, 'var(--fg)');
  // the head, search and the view and zoom buttons still work, so they do not fade with the tree
  assert.doesNotMatch(css, /\.is-reading \.fw-(?:head|search|view|zoom)\b/);
  // the class is put on and taken off by the panel itself
  const js = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f)).map((f) => read(`_astro/${f}`)).join('\n');
  assert.match(js, /is-reading/);
  // no layer catches clicks, and a click on the background no longer closes the drawer
  assert.doesNotMatch(css, /\.fw-dim|\.is-reading::(?:before|after)/);
  assert.doesNotMatch(js, /background\(\)\s*\{\s*closePanel/);
  // reduced motion: the drawer does not slide
  const calm = blocks(css, '@media (prefers-reduced-motion:reduce)').map((b) => rules(b, '.fw-panel')).flat();
  assert.ok(calm.some((r) => r.transition === 'none'), 'no slide for those who ask for no motion');
});

test('the page script is its own file, fetched only on this page', () => {
  const script = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f));
  assert.equal(script.length, 1);
  const js = read(`_astro/${script[0]}`);
  // nothing of the original's ratings, reports or click tracking came with the code
  assert.doesNotMatch(js, /sendBeacon|\/api\/(track|vote|report|tool-stats)|sessionStorage/);
  for (const f of htmlFiles()) assert.ok(!/<script[^>]*src="[^"]*\/framework\./.test(readFileSync(f, 'utf8')), `${f}: loads the tree script up front`);
});

test('the credit: at the foot of each page, naming the original, saying the page is independent, with the licence', () => {
  for (const p of PAGES) {
    const html = pageOf(p.field);
    assert.match(html, /<ul class="fw-credit-list">\s*<li>The tree, the search, the panels and the layout: adapted from the <a href="https:\/\/osintframework\.com\/"/, p.field);
    assert.doesNotMatch(html, /inspired by/i, p.field);
  }
  const credit = page().match(/<ul class="fw-credit-list">[\s\S]*?<\/ul>\s*<p class="fw-credit">[\s\S]*?<\/p>/)?.[0] ?? '';
  assert.match(credit, /<a href="https:\/\/osintframework\.com\/" rel="noopener noreferrer">OSINT Framework<\/a> by Justin Nordine/);
  assert.match(credit, /<a href="https:\/\/github\.com\/lockfale\/OSINT-Framework" rel="noopener noreferrer">/);
  assert.match(credit, /my own project and is not affiliated with or endorsed by the OSINT Framework/);
  assert.match(credit, /used under the MIT licence \(<a href="\/licences\/osint-framework\.txt">licence notices<\/a>\)/);
  // the credits sit in the strip at the foot of the framework, after the tree and before the site's (hidden) footer: a button
  // (aria-expanded, aria-controls) opens them upward over the tree; without scripts they are plain text at the foot
  const h = page();
  assert.ok(h.indexOf('class="fw-foot"') > h.indexOf('data-stage') && h.indexOf('class="fw-foot"') < h.indexOf('</section>'));
  const btn = h.match(/<button[^>]*data-credits-open[^>]*>Credits<\/button>/)?.[0] ?? '';
  assert.match(btn, /^<button type="button"/);
  assert.match(btn, /aria-expanded="false"/);
  assert.match(btn, /aria-controls="fw-credits"/);
  const credits = h.match(/<div class="fw-credits-box" id="fw-credits"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? '';
  assert.match(credits, /role="region" aria-label="Credits" tabindex="0"/, 'its own scroll, reachable by keyboard');
  assert.ok(!/<details/.test(credits));
  assert.match(credits, /<a href="https:\/\/d3js\.org\/" rel="noopener noreferrer">D3<\/a> by Mike Bostock/);
  assert.match(credits, /<a href="https:\/\/github\.com\/d3\/d3" rel="noopener noreferrer">its source<\/a>\), used under the ISC licence/);
  assert.match(credits, /Each technique's sources are in its panel\./);
  // calmer: the two code credits are a short list under a small "Code used" label, each keeping its
  // author, source link, licence and notice link; the independence line follows them on its own
  assert.match(credits, /<p class="fw-credit-label">Code used<\/p>\s*<ul class="fw-credit-list">\s*<li>The tree, the search[\s\S]*?MIT licence[\s\S]*?<\/li>\s*<li>Drawing the tree and the mind map: <a href="https:\/\/d3js\.org\/"[\s\S]*?ISC licence \(<a href="\/licences\/osint-framework\.txt">licence notices<\/a>\)\.<\/li>\s*<\/ul>\s*<p class="fw-credit">The techniques and everything written about them are my own\./);
  assert.equal(credits.split('licence notices').length - 1, 2, 'one notice link after each credit');
  // the red note stays first, its words unchanged
  assert.match(credits, /<h2 class="fw-credits-title">Credits<\/h2>\s*<p class="fw-credit is-own">Everything here is what I have gathered over years of studying, researching and practising OSINT\. My reads and favourite books are all in the <a href="\/osint-framework-2\/learn\/">Learn OSINT<\/a> page, for you to have a look\.<\/p>/);
  for (const f of ['stego', 'forensics']) assert.ok(!pageOf(f).includes('is-own'));
  // the sign-off is in the strip at the foot of the page
  assert.match(h, /<div class="fw-strip">\s*<button[^>]*data-credits-open[^>]*>Credits<\/button>\s*<p class="foot-made">Made with <svg class="foot-heart"/);
  assert.doesNotMatch(page(), /inspired by/i);
  assert.ok(existsSync(join(DIST, 'licences/osint-framework.txt')));
  const licence = read('licences/osint-framework.txt');
  assert.match(licence, /MIT License\s+Copyright \(c\) 2017 Justin Nordine \(https:\/\/github\.com\/s0lray\)/);
  assert.match(licence, /The above copyright notice and this permission notice shall be included in all\s+copies or substantial portions of the Software\./);
  assert.match(licence, /Copyright 2010-20\d\d Mike Bostock/);
  assert.match(licence, /Copyright 2001 Robert Penner/);
});

test('the only other sites the pages link to are the credited projects: the original\'s two addresses and D3\'s two', () => {
  for (const p of PAGES) {
    const main = pageOf(p.field).match(/<main[\s\S]*?<\/main>/)?.[0] ?? '';
    // (the suggestion forms, on this project's own page on GitHub, are checked in suggest.test.mjs)
    const out = new Set([...main.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('https://github.com/Ne0straX/osint-framework-2/issues/new?')));
    assert.deepEqual([...out].sort(), ['https://d3js.org/', 'https://github.com/d3/d3', 'https://github.com/lockfale/OSINT-Framework', 'https://osintframework.com/'], p.field);
  }
});

test('the root, the framework\'s name, has a red mark behind its name, with cream text and no dark edge round the letters', () => {
  const css = readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');
  assert.match(css, /\.fw-root-mark\{fill:var\(--cta\)/);
  assert.match(css, /\.fw-node\.is-root text[^{]*\{fill:var\(--whip\);stroke:none;stroke-width:0\}/);
  const js = readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.js')).map((n) => read(`_astro/${n}`)).join('\n');
  assert.match(js, /fw-root-mark/);
  assert.match(js, /is-root/);
});

test('a link does not run through a name: names are outlined in the page colour and drawn over the links', () => {
  const css = [page(), ...readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`))].join('\n');
  const rule = css.match(/\.fw-node text\{[^}]*\}/)?.[0] ?? '';
  assert.match(rule, /paint-order:stroke/);
  assert.match(rule, /stroke:var\(--bg\)/);
  assert.match(rule, /stroke-width:5px/);
  // the links go into the drawing before the nodes, so a name is painted over a line and not under it
  assert.match(readFileSync(new URL('../src/scripts/frameworkTree.ts', import.meta.url), 'utf8'), /link\.enter\(\)\.insert\('path', 'g'\)/);
});


test('every search a framework\'s box types out as an example finds something there, and the plain placeholder is what the page is built with', () => {
  for (const p of PAGES) {
    const all = flatten(treeOf(p.field)).slice(1);
    assert.ok(EXAMPLES_BY_FIELD[p.field]?.length >= 3, p.field);
    for (const x of EXAMPLES_BY_FIELD[p.field]) assert.ok(find(x, all).length > 0, `${p.field}: "${x}" finds nothing`);
    assert.match(pageOf(p.field), /data-search placeholder="Search techniques\.\.\."/);
    // and a line under the box for what the same search finds in the other two
    assert.match(pageOf(p.field), /<p class="fw-also" data-also aria-live="polite" hidden><\/p>/);
  }
});

test('what lies over what: the drawer over everything, Credits over the Key, the Key over the buttons', () => {
  const css = sheets();
  assert.ok(zOf(css, '.fw-keybox') > zOf(css, '.fw-view'), 'the Key over the view switch');
  assert.ok(zOf(css, '.fw.is-live .fw-credits-box') > zOf(css, '.fw-keybox'), 'Credits over the Key');
  assert.ok(zOf(css, '.fw-search') > zOf(css, '.fw-keybox'), 'the search results over the Key');
});

test('the Key: a disclosure button at the end of the view switch, and every label word in its box', () => {
  const html = page();
  // a real button, closed to begin with, pointing at its box; no role on the box (APG: read me first, disclosure pattern)
  const btn = html.match(/<button[^>]*data-key-open[^>]*>Key<\/button>/)?.[0] ?? '';
  assert.match(btn, /^<button type="button"/);
  assert.match(btn, /aria-expanded="false"/);
  assert.match(btn, /aria-controls="fw-keybox"/);
  const box = html.slice(html.indexOf('<div class="fw-keybox"'), html.indexOf('<!-- the details panel -->'));
  assert.ok(box.length > 500, 'the Key box is on the page');
  // a labelled dialog, closed to begin with (aria-modal is set by the script, only while it is a full-screen sheet on a phone)
  assert.match(box.slice(0, box.indexOf('>') + 1), /^<div class="fw-keybox" id="fw-keybox" data-key-box role="dialog" aria-label="Key" hidden>$/, 'closed, a labelled dialog');
  assert.match(box, /<button type="button" class="fw-x fw-keyx" data-key-close aria-label="Close the Key">/, 'its own cross, shown on a phone');
  // three columns (marks of the open view, what each entry is, labels), and no "Getting around" row
  assert.equal((box.match(/<div class="fw-keycol">/g) ?? []).length, 3);
  assert.ok(box.indexOf('What each entry is') > box.indexOf('In the mind map') && box.indexOf('>Labels<') > box.indexOf('What each entry is'));
  assert.ok(!box.includes('Getting around'), 'no Getting around row');
  assert.ok(html.indexOf('data-view="learn"') < html.indexOf('data-key-open'), 'the Key follows Tree, Mind map and Learn');
  assert.ok(html.indexOf('data-key-open') < html.indexOf('id="fw-keybox"'));
  // every word comes from the constants
  for (const w of [...Object.entries(KIND_WORD).filter(([k]) => k !== 'root').map(([, w]) => w), ...Object.values(STATUS_WORD), ...Object.values(TOOL_PRICE), PRICE_UNKNOWN, ...Object.values(TOOL_FORM)]) assert.ok(box.includes(`>${w}<`), `Key shows the label ${w}`);
  for (const w of [KIND_WORD.root]) assert.ok(!box.includes(`>${w}<`), `the Key leaves out ${w}`);
  assert.ok(box.includes(esc(STATUS_MEANS.disputed)));
  assert.ok(box.includes(`>${ACTIVE_BADGE}<`) && box.includes('can contact the person or company you are researching directly') && box.includes(`>${GREY_BADGE}<`), 'the Key shows Active with its meaning, and Grey area alone');
  // the two circle lines are drawn there, the mind map's items sit in the same box, and the other pages have no tool words
  assert.ok(box.includes('A filled circle has more inside. Select it to open the branch.') && box.includes('A hollow circle is open already, or has nothing under it.'));
  assert.ok(box.includes('<ul class="fw-map-key"'));
  for (const field of ['stego', 'forensics']) {
    const other = pageOf(field);
    assert.match(other, /data-key-open aria-expanded="false" aria-controls="fw-keybox"/);
    assert.ok(!other.includes(`>${KIND_WORD.tool}<`) && !other.includes('>Freemium<'), `${field}: no tool words in its Key`);
  }
  // the Escape key and a press outside close it; on a desk it is a wide sheet that never scrolls, on a phone a full-screen dialog
  const script = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f)).map((f) => read(`_astro/${f}`)).join('\n');
  assert.match(script, /data-key-open/);
  assert.match(script, /data-key-close/);
  assert.match(script, /aria-modal/);
  const css = sheets();
  const sheet = rules(css, '.fw-keybox')[0];
  assert.equal(sheet.width, 'min(920px,100% - 24px)');
  assert.equal(sheet['max-height'], 'calc(100% - 68px)');
  assert.equal(sheet.overflow, 'auto');
  assert.equal(sheet.display, 'grid');
  // beside the drawer, not under it
  assert.equal(decl(blocks(css, '@media (width>=769px)').join('\n'), '.fw.is-reading .fw-keybox').width, 'min(920px,100% - 404px)');
  // on a phone: a sheet over the whole screen, type no smaller than 12px
  const phone = decl(blocks(css, '@media (width<=768px)').join('\n'), '.fw-keybox');
  assert.deepEqual([phone.position, phone.inset, phone['font-size']], ['fixed', '0', '12px']);
});

test('the mind map: a switch marked "Mind map" beside "Tree", its key, and one drawing shown at a time', () => {
  const html = page();
  assert.match(html, /<button type="button" class="fw-view-btn"[^>]* data-view="tree" aria-pressed="true"[^>]*>Tree<\/button>/);
  assert.match(html, /<button type="button" class="fw-view-btn"[^>]* data-view="map" aria-pressed="false"[^>]*>Mind map<\/button>/);
  const key = html.match(/<ul class="fw-map-key"[\s\S]*?<\/ul>/)?.[0] ?? '';
  for (const word of ['grew out of', 'the same idea elsewhere in this framework', 'older roots', 'a link to another framework', 'spots or counters', 'a technique and its variants', 'tools in the library that do the technique you picked']) assert.ok(key.includes(word), word);
  const css = [html, ...readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`))].join('\n');
  assert.match(css, /\.fw\.is-map \.fw-svg:not\(\.fw-map\),\.fw:not\(\.is-map\) \.fw-map,\.fw:not\(\.is-map\) \.fw-map-key\{display:none\}/);
  // variants and what spots or counters a technique are drawn on the map: dashed lines in their own colour
  assert.match(css, /\.fw-orb-line\.is-counter\{stroke:#7fd6b0;stroke-dasharray:4 3\}/);
  assert.match(css, /\.fw:not\(\.is-live\) \.fw-view[^{}]*\{display:none\}/);
  // the lines keep their weight however far out the map is zoomed, on the orbs and in the key
  assert.match(css, /\.fw-orb-line\{[^}]*vector-effect:non-scaling-stroke/);
  assert.match(css, /\.fw-mline\{vector-effect:non-scaling-stroke[;}]/);
  // the three fields have a colour each, on the orbs and in the key, and the key names them
  for (const f of ['osint', 'stego', 'forensics']) {
    assert.match(css, new RegExp(`\\.fw-orb-dot\\.is-${f}\\{--orb-c:#[0-9a-f]{6}`));
    assert.match(css, new RegExp(`\\.fw-key-${f}\\{fill:var\\(--fw-${f}\\)\\}`));
  }
  for (const word of ['a group or a technique', 'sits under']) assert.ok(key.includes(word), word);
  // each page's key is drawn in its own field's colour, and only the OSINT one has tools
  for (const p of PAGES) {
    const k = pageOf(p.field).match(/<ul class="fw-map-key"[\s\S]*?<\/ul>/)?.[0] ?? '';
    assert.ok(k.includes(`fw-key-${p.field}`), p.field);
    for (const q of PAGES) if (q !== p) assert.ok(!k.includes(`fw-key-${q.field}`), `${p.field} key has no ${q.field}`);
    assert.equal(k.includes('fw-key-tool'), p.field === 'osint', `${p.field}: tools in the key`);
  }
  // the lines out to another framework and the tools round a technique have a look of their own
  assert.match(css, /\.fw-orb-line\.is-away\{stroke-dasharray:/);
  assert.match(css, /\.fw-orb-dot\.is-away\{fill:var\(--bg\);stroke:var\(--orb-c\)/);
  assert.match(css, /\.fw-orb-dot\.is-tool\{fill:/);
});

test('the mind map has something to show: links of descent, links between fields and older roots are in the tree file', () => {
  const all = allItems();
  assert.ok(all.reduce((n, d) => n + (d.to?.length ?? 0), 0) > 150);
  assert.ok(all.some((d) => d.related?.length) && all.some((d) => d.roots?.length));
});

test('the mind map: dragging moves, the right button turns, and nothing on the page is selected meanwhile', () => {
  const css = readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');
  assert.match(css, /\.fw-svg\.fw-map\{[^}]*user-select:none/);
  assert.match(css, /\.fw-dragging,\.fw-dragging \*\{[^}]*user-select:none!important/);
  // (how a mouse moves and turns the map is told by the hint in the corner, below)
  assert.ok(!/Shift and drag/i.test(page()), 'Shift and a drag no longer turns the orbs');
});

test('the mind map: a pause button for the slow turn, and a mouse hint in the top right', () => {
  const html = page();
  const btn = html.match(/<button[^>]*data-spin[^>]*>/)?.[0] ?? '';
  assert.ok(btn, 'the pause button is on the page');
  assert.match(btn, /aria-pressed="false"/);
  assert.match(btn, /aria-label="Pause turning"/);
  const hint = html.match(/<p class="fw-map-hint"[\s\S]*?<\/p>/)?.[0] ?? '';
  assert.match(hint, /fw-hint-left[\s\S]*fw-mouse-lit[\s\S]*move<\/span>/, 'a mouse with its left button lit, to move');
  assert.match(hint, /fw-hint-right[\s\S]*fw-mouse-lit[\s\S]*turn<\/span>/, 'a mouse with its right button lit, to turn');
  const css = readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');
  assert.match(css, /\.fw-map-hint\{[^}]*pointer-events:none/);
  assert.match(css, /\.fw-map-hint\{[^}]*font-weight:300/);
  // (the pause button explains itself by its label)
});

test('the tree file carries the names and links only; the details are a small file for each part, and together they are whole', () => {
  const keys = ['why', 'year', 'who', 'origin', 'source', 'roots', 'headed', 'more', 'rare', 'steps', 'stepsSource', 'practice'];
  const reasoned = ['related', 'counters', 'counteredBy'];
  const slim = FIELD_IDS.flatMap((f) => flatten(treeOf(f)));
  const slimById = new Map(slim.map((n) => [n.id, n]));
  for (const n of slim) for (const k of keys) assert.equal(k in n, false, `${n.id}.${k} is in the tree file`);
  for (const n of slim) assert.ok(n.name && n.kind && (n.description || n.kind === 'tool'), `${n.id}: what the tree, map and search need`);
  // each part's file holds the items of that part (a family, or its field for the field and its top branches), and
  // nothing the tree file already has; there is a file for every part and no other
  const partOfId = new Map();
  const walk = (n, path) => { partOfId.set(n.id, path.length <= 3 ? path[1] : path[3]); (n.children ?? []).forEach((c) => walk(c, [...path, c.id])); };
  for (const f of FIELD_IDS) walk(treeOf(f), ['root']);
  const parts = FIELD_IDS.flatMap(partsOf);
  assert.deepEqual(detailFiles().map((p) => decodeURIComponent(p.split(/[\\/]/).at(-1).slice(8, -5))).sort(), [...parts].sort(), 'one file for each part');
  let filled = 0;
  for (const part of parts) for (const [id, more] of Object.entries(partFile(part))) {
    assert.equal(partOfId.get(id), part, `${id} is in the ${part} details`);
    for (const k of Object.keys(more)) assert.ok(keys.includes(k) || reasoned.includes(k), `${id}.${k}`);
    // the tree file has where each link leads, the details have the same links with their reasons
    for (const k of reasoned) {
      assert.deepEqual(slimById.get(id)[k] ?? [], (more[k] ?? []).map((l) => ({ id: l.id })), `${id}.${k}`);
      for (const l of more[k] ?? []) assert.ok(l.why, `${id}.${k}: ${l.id} says why`);
    }
    filled++;
  }
  assert.ok(filled > 300, `${filled} items have details`);
  // a card loads one small file, not a whole framework's
  for (const p of detailFiles()) assert.ok(readFileSync(p).length < 100_000, `${p} stays small`);
  // each page opens on far less than the three together did
  // what a visitor downloads is the compressed file (Cloudflare compresses JSON), so the limit is on that size
  for (const f of FIELD_IDS) assert.ok(gzipSync(treeText(f)).length < 80_000, `the ${f} tree file stays small to download`);
  for (const p of PAGES) assert.match(pageOf(p.field), new RegExp(`data-src="/osint-framework-2/data/tree-${p.field}\\.json" data-details="/osint-framework-2/data/details-" data-trees="/osint-framework-2/data/tree-"`), p.field);
  assert.ok(!existsSync(join(DIST, 'osint-framework-2/data/tree.json')), 'the old whole tree file is gone');
});

test('the thread to the node under the pointer stands out, and the rest steps back without hiding a node on its way in', () => {
  const style = css();
  assert.match(style, /\.fw-link\.is-thread\{[^}]*stroke:var\(--accent\)/, 'the thread is drawn in the accent');
  assert.match(style, /\.is-threading \.fw-link:not\(\.is-thread\)\{opacity:/, 'the other lines step back');
  // the parts of a node are faded, never the node itself, whose own opacity keeps a new node hidden as it comes in
  assert.match(style, /\.is-threading \.fw-node:not\(\.is-thread\)>\*\{opacity:/);
  assert.doesNotMatch(style, /\.is-threading \.fw-node:not\(\.is-thread\)\{/);
  const js = readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.js')).map((n) => read(`_astro/${n}`)).join('\n');
  assert.ok(js.includes('is-threading') && js.includes('pointerenter') && js.includes('pointerleave'), 'the tree sets the thread on pointer and keyboard');
});

test('the map cursor is a file from this site, which the image rule allows', () => {
  // img-src 'self' blocks data: images, and cursor images count as images
  assert.doesNotMatch(css(), /url\("?data:/, 'no data: image in the styles');
  assert.match(css(), /cursor:url\("?\/cursors\/turn\.svg/);
  assert.ok(existsSync(join(DIST, 'cursors/turn.svg')), 'the cursor file is built');
});

test('techniques carry only tools whose own description does that job', () => {
  // these tools only save or hold snapshots, list surname figures, or scan a submitted address
  const map = JSON.parse(readFileSync('src/data/osint-framework/tools-map.json', 'utf8'));
  const off = { 'archived-capture-comparison': ['archive-today', 'memento-time-travel', 'wayback-machine'], 'name-variant-searching': ['forebears'], 'sandbox-report-search': ['urlquery'] };
  for (const [id, tools] of Object.entries(off)) for (const tool of tools) assert.ok(!(map[id] ?? []).includes(tool), `${tool} is not on ${id}`);
});


test('the tree marks the way to the picked item on its nodes as well as its lines, so the dim leaves the whole route lit', () => {
  const js = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f)).map((f) => read(`_astro/${f}`)).join('\n');
  assert.ok((js.match(/classed\(["'`]is-path["'`]/g) ?? []).length >= 2, 'is-path is set on nodes and on links');
  // and the dim leaves them be: it is written only for what is not on the way
  assert.ok(rules(sheets(), '.fw.is-reading .fw-node:not(.is-path):not(.is-near):not(.is-thread)>text').length);
});

test('the one-screen shell: with scripts, the tree drawn and a window 520px tall or more, the page does not scroll; a strip at the foot holds Credits and the sign-off', () => {
  const css = sheets();
  const shell = blocks(css, '@media (height>=520px)').join('\n');
  const fw = decl(shell, '.fw.is-live');
  assert.deepEqual([fw.display, fw['flex-direction'], fw.height], ['flex', 'column', '100dvh']);
  assert.equal(decl(shell, '.fw.is-live .fw-stage').flex, '1 1 0');
  assert.equal(decl(shell, '.fw.is-live .fw-stage')['min-height'], '0');
  assert.equal(decl(shell, '.fw.is-live .fw-svg')['height'], '100%');
  assert.equal(decl(shell, '.fw.is-live .fw-strip').height, '28px');
  assert.equal(decl(shell, '.fw.is-live .fw-credits-open').display, 'inline-flex');
  const pop = decl(shell, '.fw.is-live .fw-credits-box');
  assert.deepEqual([pop.position, pop.bottom, pop.overflow], ['absolute', '100%', 'auto']);
  assert.equal(decl(shell, '.fw.is-live .fw-credits-box:not(.is-open)').display, 'none');
  // outside the shell (no scripts, a short window) the page is an ordinary page and the button is not shown
  assert.equal(decl(css, '.fw-credits-open').display, 'none');
  // the site's footer is not shown on a framework page; the strip carries the sign-off
  assert.equal(decl(css, '.is-bare .foot').display, 'none');
  assert.equal(decl(css, '.is-bare .foot-made').display, undefined);
  // the script: the button opens and closes Credits; Escape and a press outside close it
  const js = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f)).map((f) => read(`_astro/${f}`)).join('\n');
  assert.match(js, /data-credits-open/);
  assert.match(js, /\[data-credits\]/);
});

test('the mind map has no edge: the whole page takes its ground, and nothing sits behind the Learn OSINT button', () => {
  const css = readFileSync(new URL('../src/styles/framework.css', import.meta.url), 'utf8');
  assert.match(css, /\.fw\.is-map\{[^}]*background:#04141f;?\s*\}/);
  assert.doesNotMatch(css, /\.fw-svg\.fw-map\{[^}]*background/);
  assert.match(css, /\.fw-map-hint\{position:absolute;bottom:/);
  assert.match(css, /\.fw-learn-pill\{position:absolute;right:12px;top:12px/);
});

test('the Credits box is calm: groups spaced apart, and its suggestion line hidden where the Suggest a change button is', () => {
  const css = readFileSync(new URL('../src/styles/framework.css', import.meta.url), 'utf8');
  assert.match(css, /\.fw-credit-list \+ \.fw-credit,\.fw-credit \+ \.fw-credit\{margin-top:16px\}/);
  assert.match(css, /\.fw-credit-label\{[^}]*font-size:13px/);
  // only in the one-screen view, where Suggest a change has its own button; a short window or no scripts keeps the line
  const shell = css.slice(css.indexOf('@media (min-height:520px){'));
  assert.match(shell.slice(0, shell.indexOf('\n}')), /\.fw\.is-live #fw-credits \.fw-suggest\{display:none\}/);
  assert.match(page(), /id="fw-credits"[\s\S]*?<p class="fw-suggest fw-credit"/, 'the line stays in the page for those views');
});
