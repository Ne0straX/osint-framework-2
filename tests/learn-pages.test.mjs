// Learn OSINT: a front page with four section cards, and one page per section whose items show only
// their titles until one is opened. Read from the built site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DIST } from './helpers.mjs';

const read = (p) => readFileSync(join(DIST, p), 'utf8');
const learn = JSON.parse(readFileSync(new URL('../src/data/osint-framework/learn.json', import.meta.url), 'utf8'));
const SECTIONS = [['training', 'Training'], ['ctfs', 'CTFs'], ['reading', 'Reading'], ['papers', 'Papers']];

test('the front page shows four cards, each opening its own section page, and no list', () => {
  const html = read('osint-framework-2/learn/index.html');
  assert.match(html, /<title>Learn OSINT · OSINT Framework 2\.0/);
  const cards = [...html.matchAll(/<a class="lp-card" href="([^"]+)">[\s\S]*?<span class="lp-card-title">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(cards, SECTIONS.map(([slug, t]) => [`/osint-framework-2/learn/${slug}/`, t]));
  assert.doesNotMatch(html, /lp-item/, 'the front page holds no items');
  assert.match(html, /<a class="lp-back" href="\/osint-framework-2\/">/);
});

test('each card shows the first two titles of its section (all three when there are only three), then how many more there are, and no repeated "Open"', () => {
  const html = read('osint-framework-2/learn/index.html');
  assert.doesNotMatch(html, /lp-card-go|Open (&rarr;|→|&#x2192;)/);
  const text = (s) => s.replace(/&amp;/g, '&');
  for (const [slug] of SECTIONS) {
    const titles = [...read(`osint-framework-2/learn/${slug}/index.html`).matchAll(/<span class="lp-title">([^<]*)<\/span>/g)].map((m) => text(m[1]));
    const card = html.match(new RegExp(`<a class="lp-card" href="/osint-framework-2/learn/${slug}/">([\\s\\S]*?)</a>`))[1];
    assert.match(card, /<span class="lp-peek" aria-hidden="true">/, `${slug}: the preview is kept out of the link's name`);
    const leaves = [...card.matchAll(/<span class="lp-leaf( is-more)?">([^<]*)<\/span>/g)].map((m) => text(m[2]));
    const shown = titles.length === 3 ? 3 : 2;
    const rest = titles.length - shown;
    assert.deepEqual(leaves, [...titles.slice(0, shown), ...(rest > 0 ? [`and ${rest} more`] : [])], slug);
  }
});

test('each section page lists its items as closed titles that open one at a time, with the section links', () => {
  let total = 0;
  for (const [slug, title] of SECTIONS) {
    const path = `osint-framework-2/learn/${slug}/index.html`;
    assert.ok(existsSync(join(DIST, path)), path);
    const html = read(path);
    assert.match(html, new RegExp(`<h1 class="fw-title" id="lp-title">${title}</h1>`));
    assert.match(html, new RegExp(`<a href="/osint-framework-2/learn/${slug}/" aria-current="page">${title}</a>`));
    assert.match(html, /<p class="lp-lede">[^<]{20,130}<\/p>/, `${slug} says what is in it`);
    const items = html.match(/<details class="lp-item" name="learn">/g) ?? [];
    assert.ok(items.length > 0, `${slug} has items`);
    assert.doesNotMatch(html, /<details class="lp-item"[^>]*\sopen/, 'every item starts closed');
    total += items.length;
  }
  // every outside link is on a page, opening in a new tab without this page as its opener
  const all = SECTIONS.map(([slug]) => read(`osint-framework-2/learn/${slug}/index.html`)).join('\n');
  for (const l of learn) assert.ok(all.includes(`href="${l.link.replace(/&/g, '&amp;')}" target="_blank" rel="noopener noreferrer"`), l.title);
  // learning material is not in the tree, so every item opens its own site
  assert.doesNotMatch(all, /Open in the framework/);
  assert.equal(total, learn.length);
});

test('the framework links to Learn OSINT from its pill and from Credits', () => {
  const html = read('osint-framework-2/index.html');
  assert.match(html, /<a class="fw-learn-pill" href="\/osint-framework-2\/learn\/"><span>Learn OSINT<\/span><\/a>/);
  assert.match(html, /<a href="\/osint-framework-2\/learn\/">Learn OSINT<\/a> page/);
});

test('each section has a price filter that starts on All, offers only prices it has with the right counts, and the rows stay plain titles', () => {
  const css = readFileSync(new URL('../src/styles/learn.css', import.meta.url), 'utf8');
  for (const [slug] of SECTIONS) {
    const html = read(`osint-framework-2/learn/${slug}/index.html`);
    const filter = html.match(/<fieldset class="lp-filter">([\s\S]*?)<\/fieldset>/)?.[1] ?? '';
    const offered = [...filter.matchAll(/<input type="radio" name="price" value="([a-z]+)"( checked)?[^>]*>[\s\S]*?<span class="lp-filter-n">(\d+)<\/span>/g)].map((m) => [m[1], Boolean(m[2]), Number(m[3])]);
    const rows = [...html.matchAll(/<li(?: data-price="([a-z]+)")?>\s*<details class="lp-item"/g)].map((m) => m[1]);
    // one price for the whole section: nothing to choose between, so no filter
    if (rows.every((r) => r && r === rows[0])) { assert.equal(filter, '', slug); continue; }
    assert.deepEqual(offered[0], ['all', true, rows.length], slug);
    const want = ['free', 'freemium', 'paid'].filter((w) => rows.includes(w)).map((w) => [w, false, rows.filter((x) => x === w).length]);
    assert.deepEqual(offered.slice(1), want, slug);
    for (const [w] of want) assert.ok(css.includes(`input[value=${w}]:checked) .lp-page-list>li:not([data-price=${w}])`), `${w} filters the list`);
    assert.doesNotMatch(html, /lp-dot|lp-key/, slug);
  }
});

test('the framework and Learn pages use no arrows on buttons or source links, no dots between details, and no coloured side edge', () => {
  const pages = ['osint-framework-2', 'stego-framework', 'forensics-framework', 'osint-framework-2/learn', ...SECTIONS.map(([slug]) => `osint-framework-2/learn/${slug}`)];
  for (const dir of pages) {
    const body = read(`${dir}/index.html`).replace(/^[\s\S]*?<body/, '');
    assert.doesNotMatch(body, /↗|&#x2197;|lp-card-arrow/, dir);
    if (dir.includes('/learn')) assert.doesNotMatch(body.replace(/<script[\s\S]*?<\/script>/g, ''), /class="lp-by">[^\n]* · /, dir);
  }
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(src('scripts/frameworkPanel.ts'), /↗/);
  for (const f of ['styles/framework.css', 'styles/learn.css']) assert.doesNotMatch(src(f), /border-left:[2-9]px solid var\(--(brick|accent|cta)\)|inset [2-9]px 0 0|text-transform:uppercase/, f);
});

test('panel headings are larger than the text and smaller than the panel title, with more space above than below', () => {
  const css = readFileSync(new URL('../src/styles/framework.css', import.meta.url), 'utf8');
  const px = (rule, prop) => Number(css.match(new RegExp(`\\n\\${rule}\\{[^}]*?\\b${prop}:(\\d+)px`))[1]);
  assert.ok(px('.fw-lbl', 'font-size') >= px('.fw-panel-body', 'font-size') + 3);
  assert.ok(px('.fw-panel-title', 'font-size') > px('.fw-lbl', 'font-size'));
  assert.ok(px('.fw-entry,.fw-tool', 'gap') + px('.fw-part', 'margin-top') >= 3 * px('.fw-part', 'gap'));
});
