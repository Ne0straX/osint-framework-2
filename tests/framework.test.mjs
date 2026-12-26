// OSINT Framework 2.0: the pure parts. The record checks and the tree they build, the search box's matching, and
// the sums that place the drawing (which follow the original OSINT Framework's arf.js, line for line).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, checkData, flatten, ROOT, ROOT_NAME, MOST_EXTRAS, LEAST_STEPS, MOST_STEPS } from '../src/lib/frameworkData.ts';
import { find, lettersApart, nearest, pathLine, MAX_NEAREST, MAX_RESULTS } from '../src/lib/frameworkSearch.ts';
import * as view from '../src/lib/frameworkView.ts';
import { steps, hintLines, EXAMPLES } from '../src/lib/frameworkHint.ts';
import * as map from '../src/lib/frameworkMap.ts';
import * as data from '../src/lib/frameworkData.ts';
import { hostOf, STATUS_WORD, STATUS_MEANS, KIND_WORD } from '../src/lib/frameworkText.ts';

const t = (id, parent, more = {}) => ({ id, title: `T ${id}`, parent, kind: parent ? 'technique' : 'domain', summary: `About ${id}.`, ...more });
const fields = () => [t('osint', null), t('stego', null), t('forensics', null)];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('records that check out give no problems', () => {
  assert.deepEqual(checkData([...fields(), t('a', 'osint'), t('b', 'a')], [{ from: 'a', to: 'b', kind: 'lineage' }]), []);
});

test('each kind of mistake in a record is named', () => {
  const has = (list, edges, re) => assert.ok(checkData(list, edges).some((p) => re.test(p)), `${re}: ${checkData(list, edges).join(' | ')}`);
  has([...fields(), t('a', 'osint'), t('a', 'osint')], [], /used twice/);
  has([...fields(), t('Bad_Id', 'osint')], [], /lower-case letters/);
  has([...fields(), t(ROOT, 'osint')], [], /taken by the page/);
  has([...fields(), t('a', 'nowhere')], [], /which is not a technique/);
  has([...fields(), t('a', 'b'), t('b', 'a')], [], /sits in a loop/);
  has([...fields(), t('a', null)], [], /top-level technique must be one of/);
  has([t('osint', null), t('stego', null)], [], /field "forensics" is missing/);
  has([...fields(), t('a', 'osint', { title: ' ' })], [], /no title/);
  has([...fields(), t('a', 'osint', { summary: '' })], [], /no summary/);
  has([...fields(), t('a', 'osint', { kind: 'tool' })], [], /unknown kind/);
  has([...fields(), t('a', 'osint', { status: 'sure' })], [], /unknown status/);
  has([...fields(), t('a', 'osint', { source: 'javascript:alert(1)' })], [], /not a web address/);
  has([...fields(), t('a', 'osint', { roots: [' '] })], [], /empty older root/);
  // a record with no id at all, and a field put under another technique (it would be in the tree twice)
  has([...fields(), { ...t('a', 'osint'), id: undefined }], [], /an id is lower-case letters/);
  has([t('osint', null), t('stego', 'osint'), t('forensics', null)], [], /a field sits at the top/);
  // what became of it, further reading and little-known facts: each needs words and a web address of its own
  const url = 'https://example.org/a', read = { title: 'A book', url, kind: 'book', why: 'It tells the story.' };
  has([...fields(), t('a', 'osint', { headed: { text: ' ', url } })], [], /what became of it, with no words/);
  has([...fields(), t('a', 'osint', { headed: { text: 'It grew.', url: 'not a link' } })], [], /what became of it has no web address/);
  has([...fields(), t('a', 'osint', { more: [{ ...read, why: '' }] })], [], /further reading needs a title, a kind and a why/);
  has([...fields(), t('a', 'osint', { more: [{ ...read, url: 'javascript:alert(1)' }] })], [], /further reading "A book" has no web address/);
  has([...fields(), t('a', 'osint', { more: Array(MOST_EXTRAS + 1).fill(read) })], [], /more than 5 pieces of further reading/);
  has([...fields(), t('a', 'osint', { rare: [{ fact: ' ', url }] })], [], /an empty little-known fact/);
  has([...fields(), t('a', 'osint', { rare: [{ fact: 'True.', url: '' }] })], [], /a little-known fact has no web address/);
  has([...fields(), t('a', 'osint', { rare: Array(MOST_EXTRAS + 1).fill({ fact: 'True.', url }) })], [], /more than 5 little-known facts/);
  assert.deepEqual(checkData([...fields(), t('a', 'osint', { headed: { text: 'It grew.', url }, more: [read], rare: [{ fact: 'True.', url }] })], []), []);
});

test('each kind of mistake in a link is named', () => {
  const list = [...fields(), t('a', 'osint'), t('b', 'osint')];
  const has = (edges, re) => assert.ok(checkData(list, edges).some((p) => re.test(p)), `${re}`);
  has([{ from: 'a', to: 'zz', kind: 'lineage' }], /"zz" is not a technique/);
  has([{ from: 'a', to: 'a', kind: 'lineage' }], /to itself/);
  has([{ from: 'a', to: 'b', kind: 'cousin' }], /unknown kind/);
  has([{ from: 'a', to: 'b', kind: 'related' }], /says why/);
  has([{ from: 'a', to: 'b', kind: 'lineage' }, { from: 'a', to: 'b', kind: 'lineage' }], /given twice/);
  has([{ from: 'a', to: 'b', kind: 'related', why: 'x' }, { from: 'b', to: 'a', kind: 'related', why: 'x' }], /given twice/);
  has([{ from: 'a', to: 'b', kind: 'lineage' }, { from: 'b', to: 'a', kind: 'lineage' }], /runs in a circle/);
});

test('the tree: one root, the three fields in order, children in the order of the records, links on both ends', () => {
  const list = [t('forensics', null), t('osint', null), t('stego', null), t('b', 'osint'), t('a', 'osint', { year: '1999', who: 'Ann', origin: 'It began.', why: 'Its own thing.', roots: ['older'], source: 'https://example.org/a' }), t('c', 'a'), t('s', 'stego')];
  const root = build(list, [{ from: 'b', to: 'a', kind: 'lineage' }, { from: 'a', to: 'c', kind: 'lineage' }, { from: 'a', to: 's', kind: 'related', why: 'Same idea.' }]);
  assert.equal(root.id, ROOT);
  assert.equal(root.name, ROOT_NAME);
  assert.deepEqual(root.children.map((c) => c.id), ['osint', 'stego', 'forensics']);
  const osint = root.children[0];
  assert.deepEqual(osint.children.map((c) => c.id), ['b', 'a']);
  const a = osint.children[1];
  assert.deepEqual({ ...a, children: undefined }, {
    id: 'a', name: 'T a', kind: 'technique', description: 'About a.', why: 'Its own thing.', year: '1999', who: 'Ann', origin: 'It began.',
    source: 'https://example.org/a', roots: ['older'], from: ['b'], to: ['c'], related: [{ id: 's', why: 'Same idea.' }], children: undefined,
  });
  assert.deepEqual(root.children[1].children[0].related, [{ id: 'a', why: 'Same idea.' }]);
  // what became of it, further reading and little-known facts go into the tree file as they are kept
  const extras = { headed: { text: 'It grew.', url: 'https://example.org/h' }, more: [{ title: 'A book', url: 'https://example.org/m', kind: 'book', why: 'It tells the story.' }], rare: [{ fact: 'True.', url: 'https://example.org/r' }] };
  const withExtras = build([...fields(), t('x', 'osint', extras)], []).children[0].children[0];
  assert.deepEqual({ headed: withExtras.headed, more: withExtras.more, rare: withExtras.rare }, extras);
  assert.equal('more' in a, false, 'a technique with no further reading has no list for it');
  // the tree file tells readers only that the sources disagree, never how far a record has been checked
  const kept = build([...fields(), t('d', 'osint', { status: 'disputed', source: 'https://example.org/d', origin: 'Two stories.' }), t('v', 'osint', { source: 'https://example.org/v', origin: 'It began.' })], []).children[0].children;
  assert.deepEqual(kept.map((n) => [n.id, n.status]), [['d', 'disputed'], ['v', undefined]]);
  assert.equal(osint.children[0].children, undefined, 'a technique with nothing under it has no children list');
  assert.deepEqual(flatten(root).map((n) => n.id), ['root', 'osint', 'b', 'a', 'c', 'stego', 's', 'forensics']);
});

test('the deeper layer: variants, steps, places to practise and counter links are checked', () => {
  const has = (list, edges, re) => assert.ok(checkData(list, edges).some((p) => re.test(p)), `${re}: ${checkData(list, edges).join(' | ')}`);
  const none = (list, edges) => assert.deepEqual(checkData(list, edges), []);
  const v = (id, parent, more = {}) => t(id, parent, { kind: 'variant', ...more });
  const steps = (n) => Array.from({ length: n }, (_, i) => `Step ${i + 1}.`);
  const url = 'https://example.org/how';
  // a variant sits under a technique, and nothing sits under it; there is no method kind any more
  none([...fields(), t('a', 'osint'), v('a1', 'a')], []);
  has([...fields(), t('m', 'osint', { kind: 'method' })], [], /unknown kind "method"/);
  has([...fields(), t('ms', 'osint', { kind: 'milestone' }), v('ms1', 'ms')], [], /a variant sits under a technique, not a milestone/);
  has([...fields(), t('f', 'osint', { kind: 'family' }), v('f1', 'f')], [], /a variant sits under a technique, not a family/);
  has([...fields(), v('d1', 'osint')], [], /not a domain/);
  has([...fields(), t('a', 'osint'), v('a1', 'a'), t('a2', 'a1')], [], /sits under a variant/);
  // how it works: LEAST_STEPS to MOST_STEPS steps, none empty, with the page they come from
  none([...fields(), t('a', 'osint', { steps: steps(LEAST_STEPS), stepsSource: url })], []);
  none([...fields(), t('a', 'osint', { steps: steps(MOST_STEPS), stepsSource: url })], []);
  has([...fields(), t('a', 'osint', { steps: steps(LEAST_STEPS - 1), stepsSource: url })], [], /takes 3 to 6 steps/);
  has([...fields(), t('a', 'osint', { steps: steps(MOST_STEPS + 1), stepsSource: url })], [], /takes 3 to 6 steps/);
  has([...fields(), t('a', 'osint', { steps: ['One.', ' ', 'Three.'], stepsSource: url })], [], /an empty step/);
  has([...fields(), t('a', 'osint', { steps: steps(3) })], [], /steps name no web address/);
  has([...fields(), t('a', 'osint', { steps: steps(3), stepsSource: 'javascript:alert(1)' })], [], /steps name no web address/);
  has([...fields(), t('a', 'osint', { stepsSource: url })], [], /a source for steps it does not have/);
  // places to practise: a title and a web address each, at most MOST_EXTRAS
  const place = (i) => ({ title: `Challenge ${i}`, url: `https://example.org/c${i}` });
  none([...fields(), t('a', 'osint', { practice: [place(1)] })], []);
  has([...fields(), t('a', 'osint', { practice: Array.from({ length: MOST_EXTRAS + 1 }, (_, i) => place(i)) })], [], /more than 5 places to practise/);
  has([...fields(), t('a', 'osint', { practice: [{ title: ' ', url }] })], [], /needs a title/);
  has([...fields(), t('a', 'osint', { practice: [{ title: 'X', url: 'ftp://x' }] })], [], /"X" has no web address/);
  // a counter link says how, and is not given twice; it may run either way between the same two
  none([...fields(), t('a', 'stego'), t('b', 'forensics')], [{ from: 'a', to: 'b', kind: 'counter', why: 'B finds A.' }]);
  has([...fields(), t('a', 'stego'), t('b', 'forensics')], [{ from: 'a', to: 'b', kind: 'counter' }], /a counter link says how/);
  has([...fields(), t('a', 'stego'), t('b', 'forensics')], [{ from: 'a', to: 'b', kind: 'counter', why: 'x' }, { from: 'a', to: 'b', kind: 'counter', why: 'y' }], /given twice/);
  none([...fields(), t('a', 'stego'), t('b', 'forensics')], [{ from: 'a', to: 'b', kind: 'counter', why: 'x' }, { from: 'b', to: 'a', kind: 'counter', why: 'y' }]);
  // a counter link is not lineage: one each way makes no circle
  none([...fields(), t('a', 'stego'), t('b', 'forensics')], [{ from: 'a', to: 'b', kind: 'counter', why: 'x' }, { from: 'b', to: 'a', kind: 'lineage' }]);
});

test('the tree file carries steps, places to practise and counter links on both ends', () => {
  const url = 'https://example.org/how';
  const tree = build([...fields(), t('a', 'stego', { steps: ['One.', 'Two.', 'Three.'], stepsSource: url, practice: [{ title: 'C', url: 'https://example.org/c', by: 'Neostrax', year: '2026' }] }), t('b', 'forensics'), t('a1', 'a', { kind: 'variant' })],
    [{ from: 'a', to: 'b', kind: 'counter', why: 'B finds A.' }]);
  const by = new Map(flatten(tree).map((i) => [i.id, i]));
  assert.deepEqual(by.get('a').steps, ['One.', 'Two.', 'Three.']);
  assert.equal(by.get('a').stepsSource, url);
  assert.deepEqual(by.get('a').practice, [{ title: 'C', url: 'https://example.org/c', by: 'Neostrax', year: '2026' }]);
  assert.deepEqual(by.get('a').counteredBy, [{ id: 'b', why: 'B finds A.' }]);
  assert.deepEqual(by.get('b').counters, [{ id: 'a', why: 'B finds A.' }]);
  // counter links are not lineage and not "the same idea in another field"
  assert.equal(by.get('a').to, undefined);
  assert.equal(by.get('a').related, undefined);
  assert.equal(by.get('a1').kind, 'variant');
  assert.equal(by.get('b').steps, undefined);
  assert.equal(by.get('b').practice, undefined);
});

test('the tree splits into a slim tree and each field\'s details, and the two together are the whole tree again', () => {
  const extras = { why: 'Why.', year: '1999', origin: 'It began.', source: 'https://example.org/a', roots: ['older'],
    headed: { text: 'It grew.', url: 'https://example.org/h' }, steps: ['One.', 'Two.', 'Three.'], stepsSource: 'https://example.org/s' };
  const root = build([...fields(), t('a', 'osint', extras), t('b', 'stego', { status: 'disputed', source: 'https://example.org/b', origin: 'Two stories.' })], []);
  const before = JSON.stringify(root);
  const { tree, details } = data.splitTree(root);
  assert.equal(JSON.stringify(root), before, 'the tree given is not changed');
  const items = flatten(tree);
  for (const n of items) for (const k of data.DETAIL_KEYS) assert.equal(k in n, false, `${n.id}.${k}`);
  assert.deepEqual(Object.keys(details).sort(), ['forensics', 'osint', 'stego']);
  assert.deepEqual(details.osint.a, { why: 'Why.', year: '1999', origin: 'It began.', source: 'https://example.org/a', roots: ['older'], headed: extras.headed, steps: extras.steps, stepsSource: extras.stepsSource });
  assert.equal(items.find((n) => n.id === 'b').status, 'disputed', 'Disputed stays in the tree');
  assert.deepEqual(details.forensics, {}, 'a field with nothing to add still has its (empty) file');
  // put back, as the page does, it is the tree as built
  const byId = new Map(items.map((n) => [n.id, n]));
  for (const per of Object.values(details)) for (const [id, more] of Object.entries(per)) Object.assign(byId.get(id), more);
  assert.deepEqual(tree, root);
});

test('the details are kept in parts: a family each, and its field for the field and its top branches', () => {
  assert.equal(data.partOf(['root']), null);
  assert.equal(data.partOf(['root', 'osint']), 'osint');
  assert.equal(data.partOf(['root', 'osint', 'top']), 'osint');
  assert.equal(data.partOf(['root', 'osint', 'top', 'fam']), 'fam');
  assert.equal(data.partOf(['root', 'osint', 'top', 'fam', 'tech', 'variant']), 'fam');
  const root = build([...fields(), t('top', 'osint'), t('fam', 'top', { origin: 'F.' }), t('tech', 'fam', { origin: 'T.' }), t('bare', 'top')], []);
  const { details } = data.splitTree(root);
  assert.deepEqual(Object.keys(details).sort(), ['bare', 'fam', 'forensics', 'osint', 'stego']);
  assert.deepEqual(Object.keys(details.fam).sort(), ['fam', 'tech'], 'a family and all under it share one file');
  assert.equal(details.osint.top?.origin, undefined);
  assert.deepEqual(details.bare, {}, 'a family with nothing to add still has its (empty) file');
});

test('the mind map: variants stand round their technique like moons, and a field is shown by no dot', () => {
  const at = { x: 50, y: 0, z: 0 }, centre = { x: 0, y: 0, z: 0 };
  const moons = map.moonSpots(at, centre, 5, 9);
  assert.equal(moons.length, 5);
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  for (const m of moons) {
    assert.ok(Math.abs(gap(m, at) - 9) < 1e-9, 'each the same way from its technique');
    assert.ok(gap(m, centre) > gap(at, centre), 'on the outer side of its technique');
  }
  for (let i = 0; i < moons.length; i++) for (let j = i + 1; j < moons.length; j++) assert.ok(gap(moons[i], moons[j]) > 5, 'never on each other');
  assert.deepEqual(map.moonSpots(at, centre, 0, 9), []);
  assert.ok(Math.abs(gap(map.moonSpots({ x: 0, y: 30, z: 0 }, centre, 1, 9)[0], { x: 0, y: 30, z: 0 }) - 9) < 1e-9, 'straight above the middle too');
  const parentOf = new Map([['osint', 'root'], ['a', 'osint'], ['a1', 'a'], ['root', null]]);
  const has = (id) => ['osint', 'a'].includes(id);
  assert.equal(map.mapSpot('a', has, parentOf), 'a');
  assert.equal(map.mapSpot('root', has, parentOf), null);
  assert.equal(map.mapSpot('nowhere', has, parentOf), null);
});

test('records with a problem are not built: every problem is listed', () => {
  assert.throws(() => build([...fields(), t('a', 'nowhere'), t('a', 'osint')], []), /2 problem\(s\)[\s\S]*used twice[\s\S]*not a technique/);
});

test('search: the query anywhere in the name or the description, whatever the case', () => {
  const entries = [{ name: 'EXIF metadata', description: 'Data a camera writes into a picture.' }, { name: 'Reverse image search', description: 'Finding where a picture came from.' }, { name: 'WHOIS' }];
  assert.deepEqual(find('exif', entries).map((e) => e.name), ['EXIF metadata']);
  assert.deepEqual(find('PICTURE', entries).map((e) => e.name), ['Reverse image search', 'EXIF metadata'], 'an image is a picture, and a name counts for more than a description');
  assert.deepEqual(find('  whois ', entries).map((e) => e.name), ['WHOIS'], 'spaces round the query are dropped');
  assert.deepEqual(find('image search', entries).map((e) => e.name), ['Reverse image search', 'EXIF metadata'], 'the words as typed first');
  assert.deepEqual(find('zzz', entries), []);
  assert.deepEqual(find('', entries), []);
  assert.deepEqual(find('   ', entries), []);
});

test('search: no more than fifty results, the first fifty', () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ name: `Method ${i}` }));
  const got = find('method', many);
  assert.equal(MAX_RESULTS, 50);
  assert.equal(got.length, 50);
  assert.equal(got[0].name, 'Method 0');
  assert.equal(got[49].name, 'Method 49');
});

test('the path line leaves out the root and the item itself', () => {
  assert.equal(pathLine(['OSINT Framework 2.0', 'Steganography', 'Images', 'LSB replacement']), 'Steganography › Images');
  assert.equal(pathLine(['OSINT Framework 2.0', 'Steganography']), '');
  assert.equal(pathLine(['OSINT Framework 2.0']), '');
});

test('the drawing: the original\'s numbers where they are kept, and the ones this page changed', () => {
  // kept from arf.js: the room the layout starts from, the least distance between levels, the zoom's limits, the
  // padding of the first fit, the two sizes of circle, the gap between a circle and its name
  assert.deepEqual([view.WIDTH, view.HEIGHT], [1020, 760]);
  assert.equal(view.LEVEL, 180);
  assert.deepEqual(view.ZOOM_RANGE, [0.1, 3]);
  assert.equal(view.PAD, 40);
  assert.deepEqual([view.RADIUS, view.RADIUS_FOUND], [6, 9]);
  assert.equal(view.NAME_GAP, 10);
  // changed: a branch opens in under half a second (1250 in arf.js) and the first fit does not blow a small tree up
  assert.ok(view.DURATION >= 250 && view.DURATION <= 500, `${view.DURATION} ms`);
  assert.ok(view.PAN >= view.DURATION && view.PAN <= 800);
  assert.ok(view.FIT_MAX <= 1.5);
  assert.deepEqual([view.LINE_GAP, view.CURVE, view.ROW], [6, 110, 24]);
});

test('the first fit: padded on the left, centred top to bottom, never blown up', () => {
  const seen = { width: 1280, height: 680 };
  // the root and three fields: 180 across, 560 down
  const start = view.fit([{ x: 380, y: 0 }, { x: 100, y: 180 }, { x: 380, y: 180 }, { x: 660, y: 180 }], seen);
  near(start.k, (680 - 80 - 24) / 560);
  near(start.x, 40);
  near(start.y, 340 - 380 * start.k);
  // one node alone: the zoom stops at FIT_MAX
  assert.deepEqual(view.fit([{ x: 380, y: 0 }], seen), { x: 40, y: 340 - 380 * view.FIT_MAX, k: view.FIT_MAX });
  // a wide tree is held by its width, and starts 40 in from the left
  const wide = view.fit([{ x: 0, y: 180 }, { x: 100, y: 3180 }], seen);
  near(wide.k, (1280 - 80 - 6) / 3000);
  near(wide.x, 40 - 180 * wide.k);
  // a tree far too big for the window: the zoom stops at its lower limit
  assert.equal(view.fit([{ x: 0, y: 0 }, { x: 100, y: 99999 }], seen).k, 0.1);
});

test('the first fit counts a name as part of its node, so the root\'s name is not cut off', () => {
  // the root's name reaches 120 to its left: the fit starts from there
  const start = view.fit([{ x: 380, y: 0, reach: 120 }, { x: 100, y: 180 }, { x: 660, y: 180 }], { width: 1280, height: 680 });
  near(start.x, 40 + 120 * start.k);
  // a name that is the widest thing holds the zoom
  near(view.fit([{ x: 0, y: 0, reach: 1200 }, { x: 100, y: 1200 }], { width: 1280, height: 680 }).k, (1280 - 86) / 2400);
});

test('the fit in a narrow window, and beside a panel', () => {
  // a phone: less padding, and the names keep their size because the zoom is not pushed past FIT_MAX
  const phone = view.fit([{ x: 0, y: 0, reach: 130 }, { x: 300, y: 210 }], { width: 375, height: 560 });
  near(phone.k, (375 - 32 - 6) / 340);
  near(phone.x, 16 + 130 * phone.k);
  // a card over the right of the drawing: the tree is fitted in what is left
  const beside = view.fit([{ x: 0, y: 0 }, { x: 100, y: 2000 }], { width: 1280, height: 680, right: 364 });
  near(beside.k, (1280 - 364 - 86) / 2000);
  // a sheet along the bottom: centred in what is left above it
  // a panel along the foot, and the buttons along the top and the foot, are kept clear of
  const low = view.fit([{ x: 0, y: 0 }, { x: 200, y: 100 }], { width: 375, height: 600, bottom: 270 });
  near(low.k, (330 - 2 * view.PAD_BUTTONS - view.ROW) / 200);
  near(low.y, 165 - 100 * low.k);
});

test('each level stands as far from the last as its longest name needs, and never nearer than the original\'s 180', () => {
  const { at, bend } = view.columns([120, 30, 300.4, 64]);
  // a short name: the original's distance. A long one: the parent's circle, the room to curve, then the name
  assert.deepEqual(at, [0, 180, 180 + 433, 180 + 433 + 196]);
  assert.equal(6 + 110 + 10 + 300.4 + 6 <= 433, true);
  // the lines to a level stop curving just short of where its longest name begins
  near(bend[1], 180 - 10 - 30 - 6);
  near(bend[2], 613 - 10 - 300.4 - 6);
  // from the parent's circle to there, the curve always has its room
  for (let d = 1; d < at.length; d++) assert.ok(bend[d] - at[d - 1] >= view.RADIUS + view.CURVE, `level ${d}`);
  assert.deepEqual(view.columns([50]), { at: [0], bend: [-66] });
});

test('a line stops short of the name it leads to', () => {
  assert.equal(view.lineStop(100), 116);
  // no name is wider than its level's widest, so no line ends before the curve does
  const { at, bend } = view.columns([0, 240]);
  for (const w of [0, 17.5, 240]) assert.ok(at[1] - view.lineStop(w) >= bend[1]);
});

test('rows are spread until no two nodes of a level are closer than the least distance', () => {
  // already apart: left alone
  assert.equal(view.rowSpread([{ x: 0, depth: 1 }, { x: 380, depth: 1 }, { x: 760, depth: 1 }]), 1);
  // 6 apart: four times as far
  near(view.rowSpread([{ x: 100, depth: 2 }, { x: 106, depth: 2 }, { x: 300, depth: 2 }]), 4);
  // nodes of different levels may share a row
  assert.equal(view.rowSpread([{ x: 100, depth: 1 }, { x: 100, depth: 2 }, { x: 400, depth: 2 }]), 1);
  assert.equal(view.rowSpread([{ x: 100, depth: 0 }]), 1);
  assert.equal(view.rowSpread([]), 1);
  near(view.rowSpread([{ x: 0, depth: 1 }, { x: 10, depth: 1 }], 30), 3);
});

test('a found node is brought to the middle of what the reader can see, at the zoom already set', () => {
  assert.deepEqual(view.centreOn({ x: 300, y: 540 }, 1.2, { width: 1280, height: 600 }), { x: 640 - 648, y: 300 - 360, k: 1.2 });
  // beside the details card, and above the sheet on a phone: the middle of what is left
  assert.deepEqual(view.centreOn({ x: 300, y: 540 }, 1, { width: 1280, height: 600, right: 364 }), { x: 458 - 540, y: 0, k: 1 });
  assert.deepEqual(view.centreOn({ x: 100, y: 200 }, 1, { width: 375, height: 600, bottom: 270 }), { x: 187.5 - 200, y: 165 - 100, k: 1 });
});

test('a chosen node is moved only as far as it takes to be in sight and clear of a panel', () => {
  const seen = { width: 1280, height: 600, right: 364 };
  assert.deepEqual(view.intoView({ x: 500, y: 300 }, seen), { x: 0, y: 0 }, 'already in sight: left where it is');
  assert.deepEqual(view.intoView({ x: 1000, y: 300 }, seen), { x: 1280 - 364 - 28 - 1000, y: 0 }, 'under the card: out from under it');
  assert.deepEqual(view.intoView({ x: 5, y: 590 }, { width: 375, height: 600, bottom: 270 }), { x: 23, y: 330 - 28 - 590 }, 'under the sheet and off the left');
  assert.deepEqual(view.intoView({ x: 400, y: -40 }, { width: 800, height: 600 }), { x: 0, y: 68 });
  // a panel that leaves no room at all: nothing is moved
  assert.deepEqual(view.intoView({ x: 300, y: 100 }, { width: 340, height: 600, right: 340 }), { x: 0, y: 0 });
});

test('a small sheet on a phone always shows some of the entry, whatever the length of its name', () => {
  // usual height, name, text, suggestion line, least text
  assert.deepEqual(view.smallSheet(320, 130, 900, 40, 72), { line: true, height: null }, 'room for both');
  assert.deepEqual(view.smallSheet(240, 130, 900, 40, 72), { line: false, height: null }, 'room for the text only: no line');
  assert.deepEqual(view.smallSheet(157, 157, 900, 40, 72), { line: false, height: 229 }, 'the name fills the sheet: it is made higher');
  // a short text needs no more than its own height
  assert.deepEqual(view.smallSheet(240, 150, 50, 40, 72), { line: true, height: null });
  assert.deepEqual(view.smallSheet(157, 157, 50, 40, 72), { line: false, height: 207 });
});

test('a chosen name is moved out from under the buttons that float in the corners', () => {
  const seen = { width: 1041, height: 727, right: 480 };
  const buttons = [{ left: 12, right: 262, top: 90, bottom: 134 }, { left: 12, right: 220, top: 670, bottom: 714 }];
  assert.equal(view.offControls({ left: 60, right: 200, y: 400 }, buttons, seen), 0, 'clear of them: left where it is');
  assert.equal(view.offControls({ left: 60, right: 200, y: 120 }, buttons, seen), 134 + 12 - 120, 'under the upper ones: below them');
  assert.equal(view.offControls({ left: 28, right: 190, y: 695 }, buttons, seen), 670 - 12 - 695, 'under the lower ones: above them');
  assert.equal(view.offControls({ left: 300, right: 420, y: 120 }, buttons, seen), 0, 'beside them: left where it is');
  assert.equal(view.offControls({ left: 60, right: 200, y: 20 }, [{ left: 12, right: 262, top: 4, bottom: 48 }], { width: 375, height: 100, bottom: 60 }), 0, 'no room: not moved');
});

test('the open-and-close move starts fast and comes gently to rest', () => {
  assert.equal(view.easeOut(0), 0);
  assert.equal(view.easeOut(1), 1);
  assert.ok(view.easeOut(0.25) > 0.5, 'more than half way in the first quarter');
  for (let i = 1; i <= 10; i++) assert.ok(view.easeOut(i / 10) > view.easeOut((i - 1) / 10));
});

test('the words: the status and every kind have them; a link shows its site', () => {
  assert.deepEqual(Object.keys(STATUS_WORD), ['disputed']);
  assert.deepEqual(Object.keys(STATUS_MEANS), ['disputed']);
  for (const k of ['root', 'domain', 'family', 'technique', 'concept', 'milestone']) assert.ok(KIND_WORD[k]);
  assert.equal(hostOf('https://www.example.org/a/b?c=1'), 'example.org');
  assert.equal(hostOf('javascript:alert(1)'), '');
  assert.equal(hostOf('not a link'), '');
});

test('the search box\'s typed examples: a line is wiped back to what the next shares with it, then typed out, a letter at a time', () => {
  assert.deepEqual(steps('Search techniques...', 'Search for EXIF').slice(0, 2), ['Search techniques..', 'Search techniques.']);
  const way = steps('Search techniques...', 'Search for EXIF');
  assert.equal(way.at(-1), 'Search for EXIF');
  assert.equal(Math.min(...way.map((w) => w.length)), 'Search '.length, 'never wiped past what the two lines share');
  let was = 'Search techniques...';
  for (const now of way) {
    assert.equal(Math.abs(now.length - was.length), 1, `${was} -> ${now}`);
    assert.ok(was.startsWith(now) || now.startsWith(was), `${was} -> ${now}`);
    was = now;
  }
  assert.deepEqual(steps('abc', 'abc'), []);
  assert.deepEqual(steps('', 'ab'), ['a', 'ab']);
  assert.deepEqual(steps('ab', ''), ['a', '']);
  assert.deepEqual(steps('abc', 'abd'), ['ab', 'abd']);
});

test('the typed examples start from the box\'s own placeholder and name each example once', () => {
  const lines = hintLines('Search techniques...');
  assert.equal(lines[0], 'Search techniques...');
  assert.equal(lines.length, EXAMPLES.length + 1);
  assert.equal(new Set(lines).size, lines.length);
  for (const [i, x] of EXAMPLES.entries()) assert.equal(lines[i + 1], `Search for ${x}`);
});

test('a branch that has just opened makes room for what came out of it, without losing its own name', () => {
  const seen = { width: 1000, height: 600 };
  assert.equal(view.roomFor(300, 0, seen, 200, 80), 0, 'room enough already');
  assert.equal(view.roomFor(900, 0, seen, 200, 80), 1000 - view.EDGE - view.RADIUS - 200 - 900, 'moved left until the children fit');
  assert.equal(view.roomFor(700, 0, { ...seen, right: 364 }, 200, 80), 1000 - 364 - view.EDGE - view.RADIUS - 200 - 700, 'clear of a panel on the right');
  assert.equal(view.roomFor(500, 0, seen, 2000, 80), view.EDGE + 80 - 500, 'no further than keeps its own name in sight');
  assert.equal(view.roomFor(100, 0, seen, 2000, 80), 0, 'a name already at the edge is not pushed further');
  assert.equal(view.roomFor(10, 18, seen, 100, 4), 18, 'the move already owed to bring the branch into view is kept');
  assert.equal(view.roomFor(239, 0, { width: 1041, height: 700, right: 396 }, 500, 280), view.EDGE + 280 - 239, 'a name cut off at the left is brought in whole');
  assert.equal(view.roomFor(239, 0, { width: 780, height: 700, right: 396 }, 500, 400), 780 - 396 - view.EDGE - 239, 'but its circle stays clear of the panel');
});

test('the mind map: the web has a line to what each item sits under, each lineage link, and each related pair once', () => {
  const items = [
    { id: 'root', parent: null }, { id: 'a', parent: 'root', to: ['b', 'gone'] }, { id: 'b', parent: 'root', related: ['a'] },
    { id: 'c', parent: 'a', related: ['b', 'c'] }, { id: 'x', parent: 'gone' },
  ];
  const links = map.webLinks([...items, { id: 'a2', parent: 'a', related: ['a'] }]);
  const has = (kind, s, t) => links.some((l) => l.kind === kind && l.source === s && l.target === t);
  assert.ok(has('tree', 'root', 'a') && has('tree', 'a', 'c') && has('lineage', 'a', 'b'));
  assert.ok(has('related', 'a', 'b') && has('related', 'b', 'c') && has('related', 'a', 'a2'));
  assert.equal(links.filter((l) => l.kind === 'related' && l.source === 'a' && l.target === 'b').length, 1, 'a pair named from both ends is one line');
  assert.ok(!links.some((l) => l.source === 'gone' || l.target === 'gone' || l.source === l.target), 'no line to a missing item, nor to itself');
  const d = map.degrees(links);
  assert.equal(d.get('a'), 6, 'root, c, a2 twice (under it and related), b twice (grew into it and related)');
  assert.equal(d.get('x'), undefined, 'under a missing item: no line');
  // what spots or counters a technique: one dashed line from it to each, once, and none that size a dot
  const withCounters = map.webLinks([...items, { id: 'v', parent: 'a' }, { id: 'det', parent: 'root' }, { id: 'h', parent: 'root', counteredBy: ['det', 'det', 'gone', 'h'] }]);
  assert.deepEqual(withCounters.filter((l) => l.kind === 'counter'), [{ kind: 'counter', source: 'h', target: 'det' }]);
  const sized = withCounters.filter((l) => map.sizesDot(l, (id) => id === 'v'));
  assert.ok(!sized.some((l) => l.kind === 'counter' || l.target === 'v'), 'a variant\'s line and a counter line leave the sizes as they were');
  assert.equal(map.degrees(sized).get('a'), map.degrees(map.webLinks(items)).get('a'), 'a keeps the size it had without its variant');
});

test('the mind map: a circle grows in area, not radius, with its links', () => {
  assert.equal(map.radiusFor(0), 3);
  const area = (k) => (map.radiusFor(k) - 3) ** 2;
  assert.ok(Math.abs(area(16) / area(4) - 4) < 1e-9, 'four times the links, four times the (added) area');
  assert.equal(map.radiusFor(-2), 3);
});

test('the mind map: a line meets a box only where it really crosses it', () => {
  const box = { x: 0, y: 0, w: 10, h: 10 };
  assert.ok(map.segmentMeetsBox({ x1: -5, y1: 5, x2: 15, y2: 5 }, box), 'straight through');
  assert.ok(map.segmentMeetsBox({ x1: 2, y1: 2, x2: 3, y2: 3 }, box), 'wholly inside');
  assert.ok(!map.segmentMeetsBox({ x1: -5, y1: -5, x2: -1, y2: 20 }, box), 'beside it');
  // the outline round a fan of tools, and whether a name lies in it
  const ring = Array.from({ length: 12 }, (_, i) => ({ x: 50 + 30 * Math.cos(i * Math.PI / 6), y: 50 + 30 * Math.sin(i * Math.PI / 6) }));
  const out = map.hull([{ x: 50, y: 50 }, ...ring]);
  assert.equal(out.length, 12, 'the centre is not a corner');
  assert.ok(map.boxMeetsOutline(out, { x: 45, y: 45, w: 10, h: 6 }), 'wholly inside the fan');
  assert.ok(map.boxMeetsOutline(out, { x: 70, y: 45, w: 30, h: 6 }), 'across its edge');
  assert.ok(!map.boxMeetsOutline(out, { x: 85, y: 45, w: 30, h: 6 }), 'beside it');
  assert.ok(!map.boxMeetsOutline(out.slice(0, 2), { x: 45, y: 45, w: 10, h: 6 }), 'two points make no outline');
  assert.ok(!map.segmentMeetsBox({ x1: -5, y1: 4, x2: 4, y2: -5 }, box), 'past the corner');
  assert.ok(map.segmentMeetsBox({ x1: -5, y1: 4, x2: 4, y2: -5 }, box, 2), 'past the corner, but within the pad');
  assert.ok(!map.segmentMeetsBox({ x1: 12, y1: 0, x2: 12, y2: 10 }, box), 'parallel and outside');
});

test('the mind map: the arrow keys go to the nearest technique that way, and nowhere when nothing is', () => {
  const pts = [{ id: 'm', x: 0, y: 0 }, { id: 'r', x: 50, y: 5 }, { id: 'far', x: 200, y: 0 }, { id: 'u', x: 3, y: -40 }, { id: 'side', x: 5, y: 60 }];
  assert.equal(map.nearest('m', 'ArrowRight', pts), 'r');
  assert.equal(map.nearest('m', 'ArrowUp', pts), 'u');
  assert.equal(map.nearest('m', 'ArrowDown', pts), 'side');
  assert.equal(map.nearest('m', 'ArrowLeft', pts), 'm');
  assert.equal(map.nearest('gone', 'ArrowLeft', pts), 'gone');
  assert.equal(map.nearest('r', 'ArrowLeft', pts), 'm');
});

test('the mind map: a line that grew into something stops at the rim of that circle', () => {
  const end = map.trim({ x: 0, y: 0 }, { x: 10, y: 0 }, 4);
  near(end.x, 6); near(end.y, 0);
  assert.deepEqual(map.trim({ x: 0, y: 0 }, { x: 2, y: 0 }, 4), { x: 0, y: 0 });
});

test('the mind map: a line of descent is everything a technique grew out of and everything it led to', () => {
  const from = new Map([['c', ['b']], ['b', ['a']], ['x', ['a']], ['d', ['c', 'q']]]);
  const to = new Map([['a', ['b', 'x']], ['b', ['c']], ['c', ['d']], ['q', ['d']]]);
  assert.deepEqual([...map.chain('c', from, to)].sort(), ['a', 'b', 'c', 'd'], 'not a cousin (x), nor the other parent of a child (q)');
  assert.deepEqual([...map.chain('a', from, to)].sort(), ['a', 'b', 'c', 'd', 'x']);
  assert.deepEqual([...map.chain('z', from, to)], ['z']);
  const loop = new Map([['a', ['b']], ['b', ['a']]]);
  assert.deepEqual([...map.chain('a', loop, loop)].sort(), ['a', 'b'], 'a circle in the records does not hang it');
});

test('the mind map: the layout is the same on every visit, and an arrow-head is the same size on screen at every zoom', () => {
  const a = map.seeded(7), b = map.seeded(7);
  const xs = [a(), a(), a()];
  assert.deepEqual(xs, [b(), b(), b()]);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  for (const k of [0.1, 0.5, 1, 3, 8]) near(map.headSize(k) * k, 8);
  assert.equal(map.headSize(0), 8);
});

test('map: a bridge joins two fields; the middle is in none', () => {
  assert.equal(map.isBridge('osint', 'stego'), true);
  assert.equal(map.isBridge('osint', 'osint'), false);
  assert.equal(map.isBridge('', 'osint'), false);
});

test('map orbs: directions spread over a sphere are unit length and evenly spread', () => {
  const d = map.sphereDirections(50);
  assert.equal(d.length, 50);
  for (const p of d) assert.ok(Math.abs(Math.hypot(p.x, p.y, p.z) - 1) < 1e-9);
  const mean = d.reduce((m, p) => ({ x: m.x + p.x / 50, y: m.y + p.y / 50, z: m.z + p.z / 50 }), { x: 0, y: 0, z: 0 });
  assert.ok(Math.hypot(mean.x, mean.y, mean.z) < 0.05);
});

test('map orbs: each field is a ball of its own, apart from the others, with every dot in it and none too near', () => {
  const field = (id, sizes) => ({ id, groups: sizes.map((n, g) => ({ id: `${id}-g${g}`, spots: Array.from({ length: n }, (_, i) => `${id}-g${g}-${i}`) })) });
  const fields = [field('a', [5, 40, 40]), field('b', [7, 6, 15, 4]), field('c', [6, 5, 4, 6])];
  const ids = fields.flatMap((f) => f.groups.flatMap((g) => [g.id, ...g.spots]));
  const { at, orbs } = map.orbLayout(fields, 10, 60);
  assert.deepEqual([...at.keys()].sort(), [...ids].sort());
  for (const f of fields) {
    const { centre, r } = orbs.get(f.id);
    for (const id of f.groups.flatMap((g) => [g.id, ...g.spots])) {
      const p = at.get(id);
      assert.ok(Math.hypot(p.x - centre.x, p.y - centre.y, p.z - centre.z) <= r + 1e-6, `${id} inside its ball`);
    }
  }
  // the balls are apart, with the gap between them
  const o = [...orbs.values()];
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const d = Math.hypot(o[i].centre.x - o[j].centre.x, o[i].centre.y - o[j].centre.y, o[i].centre.z - o[j].centre.z);
    assert.ok(d >= o[i].r + o[j].r + 59.9, `balls ${i} and ${j} apart`);
  }
  // almost no two dots nearer than the spacing (the pushing stops after a set number of rounds)
  const pts = [...at.values()];
  let near = 0;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y, pts[i].z - pts[j].z) < 7) near++;
  assert.ok(near <= 2, `${near} pairs too near`);
  // the same every time
  const again = map.orbLayout(fields, 10, 60);
  assert.deepEqual(again.at.get('a-g1-3'), at.get('a-g1-3'));
});

test('map orbs: a group\'s techniques sit nearer their own group than other groups of the field, on the whole', () => {
  const field = { id: 'a', groups: [0, 1, 2, 3].map((g) => ({ id: `g${g}`, spots: Array.from({ length: 12 }, (_, i) => `g${g}-${i}`) })) };
  const { at } = map.orbLayout([field], 10, 60);
  let own = 0;
  for (const g of field.groups) for (const id of g.spots) {
    const p = at.get(id);
    const d = (q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
    const best = field.groups.reduce((b, h) => (d(at.get(h.id)) < d(at.get(b.id)) ? h : b));
    if (best === g) own++;
  }
  assert.ok(own >= 0.75 * 48, `${own} of 48 nearest their own group`);
});

test('map orbs: a point is turned and seen in perspective', () => {
  // the middle stays in the middle at its own size; a point in front is drawn larger and nearer
  assert.deepEqual(map.project({ x: 0, y: 0, z: 0 }, 1, 0.3, 1000, 100), { x: 0, y: 0, s: 1, z: 0.5 });
  const front = map.project({ x: 0, y: 0, z: 100 }, 0, 0, 1000, 100);
  assert.ok(front.s > 1 && front.z === 1);
  // a quarter turn takes a point on the right to the back
  const turned = map.project({ x: 100, y: 0, z: 0 }, Math.PI / 2, 0, 1000, 100);
  assert.ok(Math.abs(turned.x) < 1e-9 && turned.z < 0.01);
  // a small turn takes a point in front to the right; tipped towards the reader, the front sinks and the top comes near
  assert.ok(map.project({ x: 0, y: 0, z: 100 }, 0.3, 0, 1000, 100).x > 0);
  assert.ok(map.project({ x: 0, y: 0, z: 100 }, 0, 0.3, 1000, 100).y > 0);
  assert.ok(map.project({ x: 0, y: -100, z: 0 }, 0, 0.3, 1000, 100).z > 0.5);
  // nearness stays between 0 and 1, and a point behind the eye is not drawn larger than five times
  const behind = map.project({ x: 0, y: 0, z: 5000 }, 0, 0, 1000, 100);
  assert.ok(behind.z === 1 && behind.s <= 5);
});

test('map orbs: a tip is kept short of upside down, and left alone inside the limit', () => {
  assert.equal(map.clampTip(-0.1), -0.1);
  assert.equal(map.clampTip(3), map.TIP_MOST);
  assert.equal(map.clampTip(-3), -map.TIP_MOST);
  assert.ok(map.TIP_MOST < Math.PI / 2);
  assert.ok(!('TURN_MOST' in map), 'the orbs turn all the way round');
});

test('the root\'s red mark stays clear of its circle, even at the found size, and keeps its padding round the name', () => {
  for (const w of [40, 120, 300]) {
    const m = view.rootMark(w);
    const right = m.x + m.width;
    // the circle's left edge at its found size, with half its 1.5px line
    assert.ok(right < -(view.RADIUS_FOUND + 0.75), `mark ends at ${right}`);
    assert.equal(m.textX - w - m.x, view.ROOT_PAD);
    assert.equal(right - m.textX, view.ROOT_PAD);
  }
});

// --- the three frameworks, and the tools of the library under the OSINT techniques ---
const lib = (id, more = {}) => ({ id, name: `Tool ${id}`, category: 'X', link: `https://example.org/${id}`, description: 'd', useCase: 'u', access: 'free', form: 'cli', region: '', ...more });
const three = () => build(
  [...fields(), t('a', 'osint'), t('b', 'a'), t('c', 'stego'), t('d', 'forensics')],
  [{ from: 'a', to: 'b', kind: 'lineage' }, { from: 'b', to: 'c', kind: 'related', why: 'alike' }, { from: 'c', to: 'd', kind: 'counter', why: 'spots it' }],
);

test('frameworks: one for each field, in the order of the fields, each with its own page', () => {
  assert.deepEqual(data.FRAMEWORKS.map((f) => f.field), data.FIELDS);
  assert.equal(data.frameworkOf('osint').path, '/osint-framework-2/');
  assert.equal(data.frameworkOf('osint').name, 'OSINT Framework 2.0');
  assert.equal(new Set(data.FRAMEWORKS.map((f) => f.path)).size, 3);
  assert.throws(() => data.frameworkOf('nope'), /no framework/);
  assert.equal(data.openHref(data.frameworkOf('stego'), 'a b'), '/stego-framework/?open=a%20b');
});

test('a framework\'s tree: its own field under a root of its name, and a link to another field named on the root', () => {
  const whole = three();
  const before = JSON.stringify(whole);
  const o = data.fieldTree(whole, 'osint');
  assert.equal(JSON.stringify(whole), before, 'the whole tree is not changed');
  assert.equal(o.name, 'OSINT Framework 2.0');
  assert.deepEqual(o.children.map((c) => c.id), ['osint']);
  assert.deepEqual(flatten(o).map((n) => n.id), ['root', 'osint', 'a', 'b']);
  // b's related link goes to c, in the steganography framework: named, with the address that opens it there
  assert.deepEqual(o.elsewhere, { c: { name: 'T c', where: 'Steganography', href: '/stego-framework/?open=c', field: 'stego' } });
  const s = data.fieldTree(whole, 'stego');
  assert.deepEqual(Object.keys(s.elsewhere).sort(), ['b', 'd']);
  assert.equal(s.elsewhere.d.href, '/forensics-framework/?open=d');
  assert.throws(() => data.fieldTree(whole, 'nope'), /no framework/);
});

test('tools: hung under their technique after its own branches, in name order, with a link to the library and nothing more of it', () => {
  const library = [lib('zeta'), lib('alpha', { form: 'web_only', access: 'paid' }), lib('unused')];
  const o = data.fieldTree(three(), 'osint', { a: ['zeta', 'alpha'] }, library);
  const a = flatten(o).find((n) => n.id === 'a');
  assert.deepEqual(a.children.map((c) => c.id), ['b', 'tool:a:alpha', 'tool:a:zeta']);
  assert.deepEqual(a.children[1], { id: 'tool:a:alpha', name: 'Tool alpha', kind: 'tool', description: '', link: '/library/#alpha', form: 'web_only', access: 'paid' });
  assert.ok(!flatten(o).some((n) => n.id.endsWith(':unused')), 'a tool no technique names is not on the page');
  // a tool that does two techniques hangs under both, with an id for each place
  const both = flatten(data.fieldTree(three(), 'osint', { a: ['zeta'], b: ['zeta'] }, library)).filter((n) => n.kind === 'tool');
  assert.deepEqual(both.map((n) => n.id).sort(), ['tool:a:zeta', 'tool:b:zeta']);
  assert.ok(both.every((n) => n.link === '/library/#zeta'));
  // a leaf that gets tools gains children; one without stays a leaf
  const b = data.fieldTree(three(), 'osint', { b: ['zeta'] }, library);
  assert.deepEqual(flatten(b).find((n) => n.id === 'b').children.map((c) => c.id), ['tool:b:zeta']);
  assert.equal('children' in flatten(data.fieldTree(three(), 'osint')).find((n) => n.id === 'b'), false);
  // tools stay in the tree file when it is split from the details: the tree shows them
  assert.ok(flatten(data.splitTree(o).tree).some((n) => n.id === 'tool:a:zeta'));
  assert.equal(data.libraryHref('a b'), '/library/#a%20b');
});

test('tools: the map is checked, every technique and every tool must exist', () => {
  const whole = three();
  const library = [lib('zeta')];
  assert.deepEqual(data.checkTools({ a: ['zeta'] }, whole, library), []);
  const has = (map, re) => assert.ok(data.checkTools(map, whole, library).some((p) => re.test(p)), `${re}`);
  has({ nowhere: ['zeta'] }, /"nowhere" is not a technique/);
  has({ osint: ['zeta'] }, /"osint" is not a technique/);
  has({ a: ['gone'] }, /names "gone", which is not in the library/);
  has({ a: ['zeta', 'zeta'] }, /names a tool twice/);
  has({ a: 'zeta' }, /does not hold a list/);
  assert.throws(() => data.fieldTree(whole, 'osint', { a: ['gone'] }, library), /tools: 1 problem/);
});

test('a tool\'s marks, in the library\'s own words', async () => {
  const { toolMarks } = await import('../src/lib/frameworkText.ts');
  assert.equal(toolMarks('cli', 'free'), 'Command line, Free');
  assert.equal(toolMarks('web_only', 'api_key_required'), 'Website, API key');
  assert.equal(toolMarks('', 'paid'), 'Paid');
  assert.equal(toolMarks(undefined, undefined), '');
  assert.equal(KIND_WORD.tool, 'Tool');
});

test('only the newest wait may end the busy mark', () => {
  const w = view.newest();
  const a = w.next();
  const b = w.next();
  assert.equal(w.isNewest(a), false, 'a card opened earlier finishing late does not clear the mark');
  assert.equal(w.isNewest(b), true);
});

test('the way to a picked item: the item and every node above it, up to the root, and no other', () => {
  const root = { id: 'root', parent: null }, a = { id: 'a', parent: root }, b = { id: 'b', parent: a }, c = { id: 'c', parent: a }, tool = { id: 't', parent: b };
  const up = (n) => n.parent;
  assert.deepEqual([...view.wayTo(tool, up)].map((n) => n.id), ['t', 'b', 'a', 'root']);
  assert.deepEqual([...view.wayTo(a, up)].map((n) => n.id), ['a', 'root']);
  assert.ok(!view.wayTo(tool, up).has(c), 'a sibling branch is not on the way');
  assert.equal(view.wayTo(null, up).size, 0, 'nothing picked, nothing on a way');
  assert.equal(view.wayTo(undefined, up).size, 0);
  // a loop in the data does not hang it
  const x = { id: 'x', parent: null }; x.parent = x;
  assert.equal(view.wayTo(x, up).size, 1);
});
