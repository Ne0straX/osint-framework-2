// OSINT Framework 2.0, the rearrangement's site code: the grey area, the Learn tab, a tool's own panel, the panel's
// order and the page's address. The pure parts only, on fixtures;
// the built page is checked in framework-rearrange-dist.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as data from '../src/lib/frameworkData.ts';
import * as text from '../src/lib/frameworkText.ts';
import { parseAddress, writeAddress, deepestOpen, MOST_OPEN } from '../src/lib/frameworkAddress.ts';

const t = (id, parent, more = {}) => ({ id, title: `T ${id}`, parent, kind: parent ? 'technique' : 'domain', summary: `About ${id}.`, ...more });
const fields = () => [t('osint', null), t('stego', null), t('forensics', null)];
const lib = (id, more = {}) => ({ id, name: `Tool ${id}`, category: 'c', link: `https://example.org/${id}`, description: `What ${id} is.`, useCase: `What ${id} does.`, access: 'free', form: 'cli', region: '', ...more });
const three = () => data.build([...fields(), t('a', 'osint'), t('b', 'a'), t('s', 'stego')], []);
const flat = data.flatten;
const problems = (list) => data.checkData(list, []);

// --- 4. the grey area: records and tools flagged `active`; `learn` marks a record for the Learn tab ---

test('active and learn are checked, so a bad value fails the build', () => {
  assert.deepEqual(problems([...fields(), t('a', 'osint', { active: true, learn: 'training' }), t('b', 'osint', { active: false, learn: 'paper' })]), []);
  const has = (list, re) => assert.ok(problems(list).some((p) => re.test(p)), `${re}: ${problems(list).join(' | ')}`);
  has([...fields(), t('a', 'osint', { active: 'yes' })], /"active" is true or false/);
  has([...fields(), t('a', 'osint', { active: 1 })], /"active" is true or false/);
  has([...fields(), t('a', 'osint', { learn: 'video' })], /unknown learn kind "video"/);
  has([...fields(), t('a', 'osint', { learn: '' })], /unknown learn kind/);
  assert.throws(() => data.build([...fields(), t('a', 'osint', { active: 'maybe' })], []), /data: 1 problem/);
  assert.deepEqual([...data.LEARN_KINDS], ['training', 'ctf', 'reading', 'paper']);
});

test('active and learn go into the tree only when set, and stay in the tree file', () => {
  const root = data.build([...fields(), t('a', 'osint', { active: true, learn: 'ctf' }), t('b', 'osint', { active: false }), t('c', 'osint')], []);
  const [a, b, c] = root.children[0].children;
  assert.equal(a.active, true);
  assert.equal(a.learn, 'ctf');
  assert.equal('active' in b, false, 'false is the same as not saying');
  assert.equal('active' in c || 'learn' in c, false);
  // not details: the tree, the map and the Learn tab need them before any details file has come
  assert.ok(!data.DETAIL_KEYS.includes('active') && !data.DETAIL_KEYS.includes('learn'));
  const slim = data.splitTree(root).tree.children[0].children[0];
  assert.equal(slim.active, true);
  assert.equal(slim.learn, 'ctf');
});

test('a tool listed in active-tools.json is drawn grey; no list, no grey', () => {
  const library = [lib('zeta'), lib('alpha')];
  const grey = flat(data.fieldTree(three(), 'osint', { a: ['zeta', 'alpha'] }, library, ['zeta'])).filter((n) => n.kind === 'tool');
  assert.deepEqual(grey.map((n) => [n.id, n.active]), [['tool:a:alpha', undefined], ['tool:a:zeta', true]]);
  // with the list empty (as it is made) the tool items are exactly what they were
  const plain = flat(data.fieldTree(three(), 'osint', { a: ['zeta'] }, library, [])).find((n) => n.kind === 'tool');
  assert.deepEqual(Object.keys(plain).sort(), ['access', 'description', 'form', 'id', 'kind', 'link', 'name']);
  // an entry flagged active keeps the flag in the framework's tree
  const root = data.build([...fields(), t('a', 'osint', { active: true })], []);
  assert.equal(flat(data.fieldTree(root, 'osint')).find((n) => n.id === 'a').active, true);
  // the list is checked: every id must be in the library, once
  assert.deepEqual(data.checkActiveTools([], library), []);
  assert.deepEqual(data.checkActiveTools(['zeta'], library), []);
  assert.match(data.checkActiveTools(['gone'], library)[0], /"gone" is not in the library/);
  assert.match(data.checkActiveTools(['zeta', 'zeta'], library)[0], /named twice/);
  assert.match(data.checkActiveTools('zeta', library)[0], /does not hold a list/);
  assert.throws(() => data.fieldTree(three(), 'osint', {}, library, ['gone']), /tools: 1 problem/);
});

test('the two grey labels keep their wording: Active with its meaning, Grey area with none', () => {
  assert.equal(text.ACTIVE_BADGE, 'Active');
  assert.equal(text.ACTIVE_MEANS, 'can contact the person or company you are researching directly');
  assert.equal(text.GREY_BADGE, 'Grey area');
  assert.equal('GREY_LINE' in text, false);
});

test('a tool listed in grey-tools.json carries the grey-area flag, apart from active', () => {
  const library = [{ id: 'alpha', name: 'Alpha' }, { id: 'zeta', name: 'Zeta' }];
  const flat = (n) => [n, ...(n.children ?? []).flatMap(flat)];
  const tools = flat(data.fieldTree(three(), 'osint', { a: ['zeta', 'alpha'] }, library, ['alpha'], ['zeta'])).filter((n) => n.kind === 'tool');
  assert.deepEqual(tools.map((n) => [n.id, n.active, n.grey]), [['tool:a:alpha', true, undefined], ['tool:a:zeta', undefined, true]]);
  assert.throws(() => data.fieldTree(three(), 'osint', {}, library, [], ['gone']), /grey-area tools/);
});

// --- 2. a tool's own panel, and the file its text comes from ---

test('the tools file holds the library\'s text for the tools placed in a framework, once each, and nothing else', () => {
  const library = [lib('zeta'), lib('alpha', { form: 'web_only', access: 'paid' }), lib('unused'), lib('other')];
  const o = data.fieldTree(three(), 'osint', { a: ['zeta', 'alpha'], b: ['zeta'] }, library);
  const file = data.toolsFile(o, library);
  assert.deepEqual(Object.keys(file).sort(), ['alpha', 'zeta'], 'zeta is on two techniques and in the file once; unused tools are not in it');
  assert.deepEqual(file.alpha, { id: 'alpha', name: 'Tool alpha', description: 'What alpha is.', useCase: 'What alpha does.', link: 'https://example.org/alpha', form: 'web_only', access: 'paid' });
  // the tree file leaves all of that text out, so it stays small
  const item = flat(o).find((n) => n.id === 'tool:a:alpha');
  assert.equal(item.description, '');
  assert.ok(!JSON.stringify(data.splitTree(o).tree).includes('What alpha does'));
  // a framework with no tools has an empty file
  assert.deepEqual(data.toolsFile(data.fieldTree(three(), 'stego'), library), {});
  assert.equal(data.libraryIdOf('tool:a:alpha'), 'alpha');
  assert.equal(data.libraryIdOf('tool:a:x:y'), 'x:y');
  assert.equal(data.libraryIdOf('a'), null);
});

test('a tool\'s panel: name, description, what it does, form and access, one button to its own site, a way back', () => {
  const item = { name: 'Tool alpha', link: '/library/#alpha', form: 'cli', access: 'free' };
  const info = { id: 'alpha', name: 'Tool Alpha', description: 'What it is.', useCase: 'What it does.', link: 'https://www.example.org/alpha', form: 'web_only', access: 'paid' };
  const m = text.toolPanel(item, { name: 'Some entry' }, info);
  assert.deepEqual(m, {
    title: 'Tool Alpha', description: 'What it is.', useCase: 'What it does.', form: 'Website', access: 'Paid',
    site: 'https://www.example.org/alpha', host: 'example.org', library: '/library/#alpha', back: 'Back to Some entry', price: 'Paid', active: false, grey: false,
  });
  // the red price label: every library price has its word, and a price nobody has checked says so
  assert.deepEqual(['free', 'freemium', 'paid', 'api_key_required', 'unknown', undefined].map((a) => text.toolPrice(a)), ['Free', 'Freemium', 'Paid', 'API key', 'Under review', 'Under review']);
  assert.equal(text.toolPanel(item, null).price, 'Free', 'before the file comes, the price is the tree\'s');
  // before the file has come: the name and the marks from the tree, no button, no words yet
  const early = text.toolPanel(item, { name: 'Some entry' });
  assert.deepEqual([early.title, early.description, early.useCase, early.form, early.access, early.site], ['Tool alpha', '', '', 'Command line', 'Free', '']);
  // if it never comes: a line says so, and the library link is still there
  const lost = text.toolPanel(item, { name: 'Some entry' }, undefined, true);
  assert.equal(lost.description, text.TOOL_LOST);
  assert.equal(lost.library, '/library/#alpha');
  // only a web address becomes a button: nothing else is ever put in an href
  for (const link of ['javascript:alert(1)', '', 'data:text/html,x', '//example.org', 'ftp://example.org']) assert.equal(text.toolPanel(item, null, { ...info, link }).site, '', link);
  assert.equal(text.toolPanel(item, null, info).back, '', 'a tool under nothing has no way back');
  // an active tool and a grey-area tool say so, each on its own
  assert.equal(text.toolPanel({ ...item, active: true }, null, info).active, true);
  assert.equal(text.toolPanel({ ...item, grey: true }, null, info).grey, true);
  assert.equal(text.backTo('X'), 'Back to X');
  assert.equal(text.toolForm('browser_extension'), 'Browser extension');
  assert.equal(text.toolAccess('api_key_required'), 'API key');
  // the Access row, the entry's tool list and the red price label agree on the free tier's name
  const looks = ['Free', 'Freemium', 'Paid', 'API key', 'Under review'].map((w) => text.priceLook(w));
  assert.equal(new Set(looks).size, 5, 'each price label has its own colour');
  assert.equal(text.toolAccess('freemium'), 'Freemium');
  assert.equal(text.toolMarks('cli', 'freemium'), 'Command line, Freemium');
  assert.equal(text.toolAccess('freemium'), text.toolPrice('freemium'));
  // the Key's words: a meaning for every kind
  assert.deepEqual(Object.keys(text.KIND_MEANS).sort(), Object.keys(text.KIND_WORD).sort());
  assert.equal(text.toolForm('nonsense'), '');
});

// --- 1. the panel's order and its two short lines ---

test('"led to" says in one short line how it is decided, and "similar" has no such line', () => {
  assert.equal(text.LED_TO_HOW, 'Grew out of this one.');
  assert.equal(text.SIMILAR_HOW, undefined);
  for (const line of [text.LED_TO_HOW]) {
    assert.ok(line.split(' ').length <= 6, 'a few words');
    assert.ok(!/investigator/i.test(line));
    assert.ok(!/[—–]/.test(line), 'no dashes');
  }
});

// --- 5. the Learn tab ---

test('the Learn tab groups its records under Training, CTFs, Reading and Papers, in that order, and leaves out an empty group', () => {
  const items = [
    { id: 'p1', learn: 'paper' }, { id: 'r1', learn: 'reading' }, { id: 'x' }, { id: 'g1', learn: 'ctf' },
    { id: 'r2', learn: 'reading' }, { id: 'unknown', learn: 'video' },
  ];
  const groups = text.learnGroups(items);
  assert.deepEqual(groups.map((g) => [g.kind, g.title, g.items.map((i) => i.id)]), [
    ['ctf', 'CTFs', ['g1']], ['reading', 'Reading', ['r1', 'r2']], ['paper', 'Papers', ['p1']],
  ]);
  assert.deepEqual(text.learnGroups([]), [], 'none yet: no group, and the page says so in one line');
  assert.deepEqual(text.learnGroups([{ id: 'x' }]), []);
  const all = text.learnGroups([{ learn: 'paper' }, { learn: 'training' }, { learn: 'reading' }, { learn: 'ctf' }]);
  assert.deepEqual(all.map((g) => g.title), ['Training', 'CTFs', 'Reading', 'Papers']);
  assert.match(text.LEARN_EMPTY, /^Nothing is listed here yet\./);
  assert.ok(!text.LEARN_EMPTY.includes('\n'));
  // the same kinds the records are checked against
  assert.deepEqual([...text.LEARN_ORDER], [...data.LEARN_KINDS]);
});

// --- 3. the address: view, open branches and the selected entry or tool ---

test('the address: each state is written and read back as it was', () => {
  const states = [
    { view: 'tree', open: [], pick: null },
    { view: 'map', open: [], pick: null },
    { view: 'learn', open: [], pick: null },
    { view: 'tree', open: ['a', 'b-c'], pick: 'b-c' },
    { view: 'map', open: ['a'], pick: 'tool:a:some-tool' },
    { view: 'tree', open: [], pick: 'x' },
  ];
  for (const s of states) {
    const hash = writeAddress(s);
    assert.deepEqual(parseAddress(hash), s.view === 'tree' && !s.open.length && !s.pick ? null : s, hash);
  }
  assert.equal(writeAddress(states[0]), '', 'the tree with nothing open leaves no mark');
  assert.equal(writeAddress(states[1]), '#mind-map', 'the map\'s own address is what it always was');
  assert.equal(writeAddress(states[2]), '#learn');
  assert.equal(writeAddress(states[4]), '#mind-map&open=a&pick=tool:a:some-tool');
});

test('the address: #mind-map still works, other fragments say nothing, and a bad one is harmless', () => {
  assert.deepEqual(parseAddress('#mind-map'), { view: 'map', open: [], pick: null });
  assert.deepEqual(parseAddress('mind-map'), { view: 'map', open: [], pick: null });
  assert.equal(parseAddress(''), null);
  assert.equal(parseAddress('#'), null);
  assert.equal(parseAddress('#main'), null, 'a skip link is not a word about the page');
  assert.equal(parseAddress('#unknown=1&x'), null);
  assert.deepEqual(parseAddress('#open=%E0%A4%A&pick=%'), null, 'bad escapes are dropped, not thrown');
  assert.deepEqual(parseAddress('#open=a,,a,b&pick=c'), { view: 'tree', open: ['a', 'b'], pick: 'c' }, 'empty and repeated names are dropped');
  assert.deepEqual(parseAddress('#open=tool%3Aa%3Ab'), { view: 'tree', open: ['tool:a:b'], pick: null }, 'an escaped colon reads as one');
  // nothing long or many is read
  const many = Array.from({ length: 100 }, (_, i) => `n${i}`).join(',');
  assert.equal(parseAddress(`#open=${many}`).open.length, MOST_OPEN);
  assert.equal(parseAddress(`#pick=${'x'.repeat(500)}`), null);
  assert.equal(writeAddress({ view: 'tree', open: Array.from({ length: 100 }, (_, i) => `n${i}`), pick: null }).split(',').length, MOST_OPEN);
  // the page's own ids and the library's survive their round trip, whatever is in them
  const odd = { view: 'tree', open: ['a-b-1'], pick: 'tool:a-b-1:tool & co, 100%' };
  assert.deepEqual(parseAddress(writeAddress(odd)), odd);
});

test('the address records only the deepest open branches: those above them are open with them', () => {
  const parents = { a: null, b: 'a', c: 'b', d: 'a', e: 'd', f: 'a' };
  const up = (id) => parents[id] ?? null;
  assert.deepEqual(deepestOpen(['a', 'b', 'c', 'd', 'e', 'f'], up), ['c', 'e', 'f']);
  assert.deepEqual(deepestOpen(['a'], up), ['a']);
  assert.deepEqual(deepestOpen([], up), []);
  assert.deepEqual(deepestOpen(['b', 'd'], up), ['b', 'd']);
});

test('the Learn list of outside links: every item has a kind, a title, who made it, a web address, a cost and a note', async () => {
  const data = await import('../src/lib/frameworkData.ts');
  const good = { kind: 'reading', title: 'A book', by: 'Someone', year: '2024', link: 'https://example.org/book', free: false, note: 'What it is.' };
  assert.deepEqual(data.checkLearnLinks([good]), []);
  assert.equal(data.checkLearnLinks([{ ...good, link: 'javascript:alert(1)' }]).length, 1, 'only a web address may be a link');
  assert.equal(data.checkLearnLinks([{ ...good, kind: 'film' }]).length, 1);
  assert.equal(data.checkLearnLinks([{ ...good, free: 'yes' }]).length, 1);
  assert.equal(data.checkLearnLinks([good, good]).length, 1, 'the same item twice');
  // the real list passes
  const list = JSON.parse((await import('node:fs')).readFileSync(new URL('../src/data/osint-framework/learn.json', import.meta.url), 'utf8'));
  assert.deepEqual(data.checkLearnLinks(list), []);
});
