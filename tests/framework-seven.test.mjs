// A forgiving search that opens what it finds, a phone sheet that opens out, readable
// names on a phone, Copy link, real headings and a readable hint in the search box.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { find, lettersApart, nearest, MAX_NEAREST } from '../src/lib/frameworkSearch.ts';
import { briefName, columns, curveFor, rowSpread, rootFits, rootSet, rowsFor, CURVE_NARROW, ROW, ROWS_LEAST } from '../src/lib/frameworkView.ts';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const names = (list) => list.map((e) => e.name);
const entries = [
  { name: 'Maps', description: 'Finding the location a photo was taken from.' },
  { name: 'Photo location', description: 'Working out a place.' },
  { name: 'Location in a photo', description: 'Another way.' },
  { name: 'Geolocation', description: 'Placing a picture on a map.' },
  { name: 'WHOIS', description: 'Who holds a domain name.' },
];

test('search: every word counts, in any order, the phrase as typed first, then the names, then the rest', () => {
  assert.deepEqual(names(find('photo location', entries)), ['Photo location', 'Location in a photo', 'Geolocation', 'Maps']);
  assert.deepEqual(names(find('the location of a photo', entries)), ['Photo location', 'Location in a photo', 'Geolocation', 'Maps'], 'small words are left out');
  assert.deepEqual(names(find('photo whois', entries)), [], 'every word has to be there');
  assert.deepEqual(find('  ?! ', entries), []);
});

test('search: when nothing matches, the nearest names are offered, and none when nothing is near', () => {
  assert.equal(nearest('geolocaton', entries)[0].name, 'Geolocation');
  assert.equal(nearest('whios', entries)[0].name, 'WHOIS', 'two letters the wrong way round');
  assert.deepEqual(nearest('zzqqxx', entries), []);
  assert.deepEqual(nearest('', entries), []);
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `Method ${i}` }));
  assert.equal(nearest('methid', many).length, MAX_NEAREST);
  assert.equal(lettersApart('cat', 'cat', 2), 0);
  assert.equal(lettersApart('form', 'from', 2), 1);
  assert.equal(lettersApart('short', 'a much longer word', 2), 3);
});

test('search: a result opens its details and says what kind of entry it is', () => {
  const fw = src('src/scripts/framework.ts');
  assert.match(fw, /panel\.show\(m\.node\);\s*view\.reveal\(m\.node\);/);
  assert.match(fw, /KIND_WORD\[m\.node\.data\.kind\]/);
});

test('a phone: the sheet opens out to nearly the whole screen, and the tree stands closer so its names can be read', () => {
  const css = src('src/styles/framework.css');
  assert.match(css, /\.fw-panel\.is-tall\{position:fixed;[^}]*max-height:calc\(100dvh - 40px\)/);
  assert.match(css, /\.fw-grow\{display:none\}/, 'the handle is for a phone only');
  assert.match(src('src/components/Framework.astro'), /data-panel-grow aria-expanded="false" aria-label="Show more of the details"/);
  const wide = columns([100, 200]), narrow = columns([100, 200], CURVE_NARROW);
  assert.ok(narrow.at[1] < wide.at[1]);
  // closer rows still keep the least distance between two names
  const crowded = [{ x: 0, depth: 1 }, { x: 10, depth: 1 }];
  assert.ok(10 * ROWS_LEAST * rowSpread(crowded, ROW / ROWS_LEAST) >= ROW - 1e-9);
  // a tall window keeps the full spacing, a low one closes the rows up, never past the least
  assert.equal(rowsFor(1000, 1280), 1);
  assert.ok(rowsFor(600, 1280) < 1 && rowsFor(600, 1280) > ROWS_LEAST);
  assert.equal(rowsFor(200, 390), ROWS_LEAST);
  // the smallest phones get a shorter curve, and a main branch drops the note in brackets at the end of its name
  assert.ok(curveFor(340) < curveFor(390) && curveFor(390) === CURVE_NARROW && curveFor(390) < curveFor(1280));
  assert.equal(briefName('Document forensics (PDF and Office internals)'), 'Document forensics');
  assert.equal(briefName('People'), 'People');
  assert.equal(briefName('(all)'), '(all)');
  assert.equal(rootFits(390, 45, 200), true);
  assert.equal(rootFits(390, 95, 260), false, 'the name is set smaller when it would shrink the rest');
  // the red mark always carries a word: full size where it fits, smaller where it does not, never under 10
  assert.deepEqual(rootSet(390, 45, 200), { size: 13, curve: CURVE_NARROW });
  for (const w of [320, 360, 390, 412]) for (const [root, first] of [[92, 233], [62, 268]]) {
    const { size, curve } = rootSet(w, root, first);
    assert.ok(size >= 10 && size <= 13 && curve <= CURVE_NARROW, `${w} ${root}: ${size}`);
  }
});

test('Copy link is in the panel, and every section title there is a real heading', () => {
  const page = src('src/components/Framework.astro');
  assert.match(page, /<button type="button" class="fw-copy" data-panel-copy>Copy link<\/button>/);
  // it copies where the red button goes: the tool's own site, or a technique's source
  const panel = src('src/scripts/frameworkPanel.ts');
  assert.match(panel, /contains\('is-tool'\) \? 't-open' : 'open'\)\.getAttribute\('href'\)/);
  assert.match(panel, /navigator\.clipboard\.writeText\(href\)/);
  assert.match(panel, /copy\.hidden = !copyHref\(\)/);
  assert.doesNotMatch(page, /<span class="fw-(?:sub)?lbl"/);
  assert.ok((page.match(/<h3 class="fw-lbl"/g) ?? []).length >= 14);
  assert.match(src('src/styles/framework.css'), /\.fw-q::placeholder\{color:var\(--muted\);opacity:1\}/);
});
