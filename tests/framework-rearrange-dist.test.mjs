// OSINT Framework 2.0, the rearrangement's site code, on the built pages: the panel's order, a tool's own panel and
// its file, the grey area, the Learn tab and the page's address. Run `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { DIST } from './helpers.mjs';

const read = (p) => readFileSync(join(DIST, p), 'utf8');
const page = (dir = 'osint-framework-2') => read(`${dir}/index.html`);
const panelOf = (html) => html.match(/<aside class="fw-panel"[\s\S]*?<\/aside>/)?.[0] ?? '';
const css = () => readdirSync(join(DIST, '_astro')).filter((n) => n.endsWith('.css')).map((n) => read(`_astro/${n}`)).join('\n');
const script = () => {
  const names = readdirSync(join(DIST, '_astro')).filter((f) => /^framework\..*\.js$/.test(f));
  assert.equal(names.length, 1);
  return read(`_astro/${names[0]}`);
};
const flatten = (n, out = []) => { out.push(n); (n.children ?? []).forEach((c) => flatten(c, out)); return out; };
const project = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));

test('every entry\'s panel reads description, led to, similar, tools, in that order, with a short line under led to and similar', () => {
  for (const dir of ['osint-framework-2', 'stego-framework', 'forensics-framework']) {
    const entry = panelOf(page(dir)).match(/<div class="fw-entry"[\s\S]*?<div class="fw-tool"/)?.[0] ?? '';
    assert.ok(entry, `${dir}: the entry part of the panel`);
    const marks = ['Description', 'Led to', 'Similar'].map((l) => entry.indexOf(`<h3 class="fw-lbl">${l}</h3>`));
    const tools = entry.indexOf('data-p="tools-lbl"');
    assert.ok(marks.every((m) => m > 0) && tools > 0, `${dir}: all four parts are there`);
    assert.ok(marks[0] < marks[1] && marks[1] < marks[2] && marks[2] < tools, `${dir}: order ${marks} ${tools}`);
    // the rest of the parts come after the four
    for (const later of ['What sets it apart', 'How it works', 'Where it came from', 'Grew out of', 'What became of it', 'Spotting or countering it', 'Little-known facts', 'Further reading', 'Practise it']) {
      const i = entry.indexOf(`<h3 class="fw-lbl">${later}</h3>`);
      assert.ok(i > tools, `${dir}: "${later}" comes after the tools`);
    }
    assert.doesNotMatch(entry, /The same idea elsewhere/, 'it is called Similar now');
    // a line for each, under its heading and above its list
    assert.match(entry, /<h3 class="fw-lbl">Led to<\/h3>\s*<span class="fw-how" data-p="to-how"><\/span>\s*<ul class="fw-links" data-p="to">/);
    assert.match(entry, /<h3 class="fw-lbl">Similar<\/h3>\s*<ul class="fw-links" data-p="related">/);
  }
  // the lines are the script's: the same on every entry
  const js = script();
  assert.ok(js.includes('Grew out of this one.'));
  assert.ok(!js.includes('Each with its reason'), 'no line under Similar');
  // "similar" shows the reason the data already has: each item carries its why
  assert.ok(js.includes('fw-go-why'));
});

test('a tool has a panel of its own: its name, description, what it does, form and access, a way back, and one red button to its site', () => {
  const html = page();
  const tool = panelOf(html).match(/<div class="fw-tool"[\s\S]*?<\/aside>/)?.[0] ?? '';
  for (const word of ['data-p="t-back"', 'data-p="t-badges"', 'Description', 'What it does', '<dt>Form</dt>', '<dt>Access</dt>', 'Open the tool', 'See it in the tool library']) assert.ok(tool.includes(word), word);
  // the order: the way back, then the button, then the library link, then the badges and the words
  const at = (w) => tool.indexOf(w);
  assert.ok(at('data-p="t-back"') < at('data-p="t-open"') && at('data-p="t-open"') < at('data-p="t-library"') && at('data-p="t-library"') < at('data-p="t-badges"') && at('data-p="t-badges"') < at('data-p="t-desc-s"'), 'back, open, library, badges, description');
  // the button: the site's red call to action, in the middle, in a new tab, never with this page as its opener
  const button = tool.match(/<a class="btn btn-main" data-p="t-open"[^>]*>/)?.[0] ?? '';
  assert.ok(button, 'the button');
  assert.match(button, /target="_blank"/);
  assert.match(button, /rel="noopener noreferrer"/);
  assert.doesNotMatch(button, /href=/, 'the address is put in by the script, only when it is a web address');
  assert.match(tool, /<div class="fw-cta fw-tool-cta" data-p="t-cta" hidden>/);
  const style = css();
  assert.match(style, /\.btn-main\{background:var\(--cta\)/, 'the red is the site\'s own call-to-action colour');
  assert.match(style, /\.fw-cta\{[^}]*align-items:center/, 'centred');
  assert.doesNotMatch(style.match(/\.fw-tool-cta[^{]*\{[^}]*\}/g)?.join('') ?? '', /#[0-9a-f]{3,6}\b|rgb\(/i, 'no colour of its own');
  // the script: no more jumping to the library when a tool is selected; the way back and the line are its words
  const js = script();
  assert.ok(js.includes('Back to '));
  assert.ok(js.includes('could not be loaded'));
  assert.doesNotMatch(js, /location\.assign\(d\.data\.link\)/);
  // the entry's own list of tools opens the same panel: buttons, not links to the library
  assert.match(js, /t-back/);
});

test('a tool\'s text is in a file of its own, per framework, and not in the tree file', () => {
  const lib = new Map(project('src/data/library/tools.json').map((t) => [t.id, t]));
  const map = project('src/data/osint-framework/tools-map.json');
  const placed = new Set(Object.values(map).flat());
  const file = JSON.parse(read('osint-framework-2/data/tools-osint.json'));
  assert.deepEqual(Object.keys(file).sort(), [...placed].sort(), 'exactly the tools placed in the framework');
  for (const [id, t] of Object.entries(file)) {
    const own = lib.get(id);
    assert.deepEqual(Object.keys(t).sort(), ['access', 'description', 'form', 'id', 'link', 'name', 'useCase'], id);
    assert.deepEqual(t, { id, name: own.name, description: own.description, useCase: own.useCase, link: own.link, form: own.form, access: own.access });
    assert.match(t.link, /^https?:\/\/[^\s<>"']+$/i, `${id}: a web address`);
  }
  // only a framework with tools has a file, and only its page says where it is
  for (const f of ['stego', 'forensics']) assert.ok(!existsSync(join(DIST, `osint-framework-2/data/tools-${f}.json`)), f);
  assert.match(page(), /data-tools="\/osint-framework-2\/data\/tools-osint\.json"/);
  for (const dir of ['stego-framework', 'forensics-framework']) assert.doesNotMatch(page(dir), /data-tools=/);
  // the tree file stays as small as it was: tool text is not in it
  const treeText = read('osint-framework-2/data/tree-osint.json');
  assert.ok(gzipSync(treeText).length < 80_000, 'the tree file stays under the limit');
  const sample = Object.values(file).find((t) => t.useCase.length > 20);
  assert.ok(!treeText.includes(sample.useCase), 'a tool\'s "what it does" is not in the tree file');
  assert.ok(flatten(JSON.parse(treeText)).filter((n) => n.kind === 'tool').every((n) => n.description === ''));
  // fetched when a tool is first selected, and not on page load
  const js = script();
  assert.match(js, /dataset\.tools/, 'the script reads where the file is, and fetches it when it is needed');
  assert.ok(gzipSync(JSON.stringify(file)).length < 120_000, 'the tools file is a lazy download of a sensible size');
});

test('Active and Grey area: two lists of library ids, a grey label each, and no grey look in the drawing', () => {
  const library = new Set(project('src/data/library/tools.json').map((t) => t.id));
  const placed = Object.values(project('src/data/osint-framework/tools-map.json')).flat();
  const tree = JSON.parse(read('osint-framework-2/data/tree-osint.json'));
  for (const [file, flag] of [['active-tools.json', 'active'], ['grey-tools.json', 'grey']]) {
    const list = project(`src/data/osint-framework/${file}`);
    assert.ok(Array.isArray(list), file);
    for (const id of list) assert.ok(library.has(id), `${id} is in the library`);
    assert.equal(new Set(list).size, list.length);
    const flagged = flatten(tree).filter((n) => n.kind === 'tool' && n[flag]);
    // a tool on a grey-area entry is a grey area too; otherwise a flagged tool is exactly one on the list
    const onGreyEntry = (n) => flag === 'grey' && flatten(tree).some((e) => e.grey && e.kind !== 'tool' && (e.children ?? []).includes(n));
    assert.deepEqual([...new Set(flagged.filter((n) => !onGreyEntry(n)).map((n) => n.id.replace(/^tool:[^:]+:/, '')))].sort(), list.filter((id) => placed.includes(id)).sort(), file);
  }
  // the old grey-area look is gone: no dashed grey nodes, lines, dots or panels, and no grey line of text
  const style = css();
  for (const gone of [/\.fw-node\.is-active/, /\.fw-link\.is-active/, /\.fw-orb-dot\.is-active/, /\.fw-panel\.is-grey/, /fw-grey-line/]) assert.doesNotMatch(style, gone);
  assert.match(style, /\.fw-pill\.is-grey\{/);
  const panel = panelOf(page());
  assert.doesNotMatch(panel, /fw-grey-line/);
  const js = script();
  assert.ok(!js.includes('This contacts the target directly'));
  assert.ok(js.includes('can contact the person or company you are researching directly'));
});

test('Learn has its own page: two view buttons, a Learn OSINT pill on OSINT only, and #learn goes there', () => {
  const html = page();
  const view = html.match(/<div class="fw-view"[\s\S]*?<\/div>/)?.[0] ?? '';
  assert.deepEqual([...view.matchAll(/data-view="(\w+)" aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map((m) => m.slice(1)), [['tree', 'true', 'Tree'], ['map', 'false', 'Mind map']]);
  assert.doesNotMatch(html, /data-learn|fw-learn"/);
  assert.match(html, /<a class="fw-learn-pill" href="\/osint-framework-2\/learn\/"><span>Learn OSINT<\/span><\/a>/);
  for (const f of ['stego', 'forensics']) assert.doesNotMatch(page(`${f}-framework`), /fw-learn-pill/);
  const js = script();
  assert.ok(js.includes('/osint-framework-2/learn/'), 'an old #learn address goes to the Learn page');
  assert.doesNotMatch(css(), /\.fw\.is-learn|\.fw-learn-item/);
});

test('the page\'s address records the view, the open branches and the selected entry or tool, and #mind-map still opens the map', () => {
  const js = script();
  for (const word of ['replaceState', 'hashchange', 'mind-map', 'pick=', 'open=']) assert.ok(js.includes(word), word);
  // the old address, and the ones other frameworks link with, are still read
  assert.match(js, /new URLSearchParams\(location\.search\)/);
  assert.match(js, /\.get\(.open.\)/);
  // it goes into the history without adding to it, and is not rewritten for another page
  assert.doesNotMatch(js, /pushState\(/);
  assert.doesNotMatch(js, /sessionStorage|localStorage/);
});

test('the new words are plain, with nothing about investigators and no dashes', () => {
  const js = script();
  for (const phrase of ['Grew out of this one', 'Back to ']) {
    const i = js.indexOf(phrase);
    assert.ok(i >= 0, phrase);
    assert.doesNotMatch(js.slice(i, i + 200).split(/["'`]/)[0], /investigator|[—–]/i, phrase);
  }
  // the Key carries the words now: nothing about investigators, and how to get around
  const key = page().match(/<div class="fw-keybox"[\s\S]*?<!-- the details panel -->/)?.[0] ?? '';
  assert.doesNotMatch(key, /investigator/i);
  for (const word of ['Grey area', 'switch the view', 'returns you to the same spot']) assert.ok(key.includes(word), word);
  assert.doesNotMatch(page(), /investigator/i);
});

test('the Key shows only the open view\'s marks: the tree\'s in Tree, the map\'s in Mind map', () => {
  const html = page();
  assert.match(html, /class="fw-keytree"[\s\S]*?In the tree/);
  assert.match(html, /class="fw-keymap"[\s\S]*?In the mind map/);
  const style = css().replace(/\s+/g, '');
  for (const rule of ['.fw.is-map.fw-keytree', '.fw:not(.is-map).fw-keymap']) assert.ok(style.replace(/\s/g, '').includes(rule.replace(/\s/g, '')), rule);
});
