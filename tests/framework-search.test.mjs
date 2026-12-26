// The search, judged by real questions: what a person types, and the entry that has to come first. Also what the search
// hands on to (the Pivot finder and the Library), and the ways from a technique or a tool to the rest of the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { find, heldValue, maybeUsername, nearest, stem, weightOf } from '../src/lib/frameworkSearch.ts';
import { FIELDS, MOST_MORE, addMoreIn, build, categoryHref, fieldTree, librarySearchHref, pivotHref, readablePage, unplacedTools } from '../src/lib/frameworkData.ts';
import { HAVE, otherTools, withA } from '../src/lib/frameworkText.ts';
import { KIDS_LEAST, showKids } from '../src/lib/frameworkView.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const json = (p) => JSON.parse(src(p));
const nodes = FIELDS.flatMap((f) => json(`src/data/osint-framework/nodes/${f}.json`));
const map = json('src/data/osint-framework/tools-map.json');
const library = json('src/data/library/tools.json');
const tree = fieldTree(build(nodes, json('src/data/osint-framework/edges.json')), 'osint', map, library, [], []);

// as the page makes them
const entries = [];
(function walk(n, up, depth) {
  if (depth) {
    const weight = weightOf(n);
    entries.push({ name: n.name, description: n.description, up: depth > 1 ? up.name : undefined, weight });
  }
  for (const c of n.children ?? []) walk(c, n, depth + 1);
})(tree, null, 0);
const first = (q, n = 1) => (find(q, entries).length ? find(q, entries) : nearest(q, entries)).slice(0, n).map((e) => e.name);

/** what is typed, what has to be first */
const QUESTIONS = {
  username: 'Username checkers',
  'what can I do with a username': 'Username checkers',
  'tools for usernames': 'Username checkers',
  email: 'Email address pivoting',
  'e-mail': 'Email address pivoting',
  'phone number': 'Phone number pivoting',
  face: 'Face search',
  'free face search': 'Face search',
  'reverse image search': 'Reverse image search',
  'reverse image': 'Reverse image search',
  'photo location': 'Geolocation',
  'where was this photo taken': 'Geolocation',
  'is this photo fake': 'Synthetic and manipulated media checks',
  'check if an image is real': 'Synthetic and manipulated media checks',
  deepfake: 'Synthetic and manipulated media checks',
  'photo metadata': 'Image and file metadata analysis (EXIF)',
  exif: 'Image and file metadata analysis (EXIF)',
  whois: 'WHOIS',
  'who owns this domain': 'WHOIS',
  'how do I find who owns a website': 'WHOIS',
  subdomains: 'Subdomain enumeration',
  'who owns a company': 'Company registry and ownership research',
  'company owner': 'Company registry and ownership research',
  'court records': 'Court and litigation records',
  'house owner': 'Property records',
  'number plate': 'Number plate reading',
  'ship tracking': 'Vessel tracking (AIS)',
  boat: 'Vessel tracking (AIS)',
  'flight tracking': 'Aircraft tracking (ADS-B)',
  'trace bitcoin': 'Cryptocurrency and blockchain tracing',
  'dark web': 'Dark web research',
  tor: 'Tor and onion services',
  'old version of a website': 'Public web archives',
  'deleted tweets': 'Deleted content retrieval',
  'leaked passwords': 'Breach and credential-leak lookup',
  'family tree': 'Genealogy and historical records research',
  obituary: 'Newspaper and obituary archives',
  'sock puppet': 'Sock puppet accounts',
  'voice clone': 'Synthetic and cloned voice detection',
  gunshot: 'Gunshot and explosion acoustics',
  sanctions: 'Sanctions lists',
  maltego: 'Maltego',
  tineye: 'TinEye',
  reddit: 'Reddit',
  twitter: 'X (Twitter)',
  steam: 'Gaming accounts',
  'verify an email address': 'Email address verification',
  'work email': 'Work email address lookup',
  'email header': 'Email header analysis',
  'where is this ip address': 'IP address location',
  typosquatting: 'Look-alike domains',
  'is this website a scam': 'Website reputation and scam checks',
  'shortened url': 'Short links and redirects',
  'defaced website': 'Defacement archives',
  'wedding registry': 'Gift and wedding registries',
  yearbook: 'Schools and old classmates',
  'mac address': 'IMEI and MAC addresses',
  'missing person': 'Missing people',
  'stolen bike': 'Stolen property registers',
  'electoral roll': 'Voter records',
  salary: 'Public pay records',
  'vat number': 'Tax and VAT number lookup',
  'real estate': 'Property listings',
  ebay: 'Marketplaces and classified ads',
  podcast: 'Podcast search',
  plagiarism: 'Copied text search',
  scraper: 'Web scraping',
  'open directories': 'Document and open directory search',
  'when was this page published': 'Web page age',
  webcam: 'Live webcams',
  cctv: 'Live webcams',
  'zip code': 'Addresses, place names and coordinates',
  'hiking map': 'Terrain, trail and sea maps',
  'old map of a town': 'Old maps',
  'power lines': 'Infrastructure maps',
  'how many people were at the protest': 'Crowd size estimates',
  'car crash': 'Crime and accident maps',
  'terrorist groups': 'Terrorism and extremism databases',
  'what tank is this': 'Military equipment references',
  'satellite pass': 'Satellite tracking',
  vin: 'Vehicle identification numbers (VIN)',
  'licence plate check': 'Vehicle checks by number plate',
  'track a parcel': 'Parcels, containers and cargo',
  'plane photos': 'Aircraft and ship photos',
  'flight timetable': 'Flight schedules and airports',
  'search for a video': 'Video search',
  'youtube downloader': 'Online video and picture downloads',
  screenshot: 'Screenshots and screen recording',
  'website screenshot': 'Website screenshots and PDFs',
  'clone a website': 'Full website copies',
  'ai geolocation': 'AI geolocation',
  ghunt: 'GHunt',
  // still being typed
  usernam: 'Username checkers',
  geoloc: 'Geolocation',
  // misspelt
  usrname: 'Username checkers',
  emial: 'Email address pivoting',
  geolocaton: 'Geolocation',
  'reverse imge serch': 'Reverse image search',
};

test('real estate leads to property listings, and still finds what has those words in it', () => {
  const names = find('real estate', entries).map((e) => e.name);
  assert.equal(names[0], 'Property listings');
  for (const tool of ['DC Real Property Tax Database', 'US Realty Records', 'Realtor.com']) assert.ok(names.includes(tool), tool);
  assert.equal(new Set(names).size, names.length, 'each entry once');
});

test('search: real questions put the right entry first', () => {
  const wrong = Object.entries(QUESTIONS).filter(([q, want]) => first(q)[0] !== want).map(([q, want]) => `${q}: wanted ${want}, got ${first(q, 3).join(' / ')}`);
  assert.deepEqual(wrong, []);
});

test('search: the word itself before letters inside another word, and one network is no answer for another', () => {
  assert.ok(!first('face', 5).includes('OWASP Amass'));
  assert.ok(!first('instagram', 3).some((n) => /^facebook/i.test(n)));
  assert.equal(stem('tracking'), stem('tracker'));
  assert.deepEqual(find('café', [{ name: 'Cafe finder' }]).length, 1, 'accents do not matter');
  assert.deepEqual(find('face', [{ name: 'Interface map' }, { name: 'Face search' }]).map((e) => e.name), ['Face search', 'Interface map']);
});

test('search: a search is quick enough to run while typing', () => {
  find('warm up', entries);
  const start = performance.now();
  for (const q of Object.keys(QUESTIONS)) find(q, entries);
  assert.ok((performance.now() - start) / Object.keys(QUESTIONS).length < 40);
});

test('search: something the reader has is told from something to read about', () => {
  const is = { 'name@example.com': 'email address', '203.0.113.7': 'IP address', '2001:db8::1': 'IP address', '+44 20 7946 0958': 'phone number', '020 7946 0958': 'phone number', 'https://example.com/a': 'web address', 'example.com': 'domain', '@someone': 'username' };
  for (const [q, want] of Object.entries(is)) assert.equal(heldValue(q), want, q);
  for (const q of ['username', 'email address', '2024', '2024-05-01', 'CVE-2024-1234', 'ADS-B', 'AIS', '999.1.1.1', 'who is this', '']) assert.equal(heldValue(q), null, q);
  assert.equal(heldValue(`0x${'aB'.repeat(20)}`), 'wallet address');
  assert.ok(maybeUsername('john_doe92') && !maybeUsername('john') && !maybeUsername('two words1'));
});

test('search: what was typed is never put in the link to the Pivot finder, and goes after the # to another framework', () => {
  const fw = src('src/scripts/framework.ts');
  assert.match(fw, /pivotHref\(held\)/);
  assert.doesNotMatch(fw, /pivotHref\((?!held\)|'username'\))/);
  // each kind the search can tell apart has its type, and one it does not know is left out of the address
  const types = { 'email address': 'email', 'IP address': 'ip', 'phone number': 'phone', 'web address': 'url', domain: 'domain', 'wallet address': 'crypto_wallet', username: 'username' };
  for (const [has, type] of Object.entries(types)) assert.equal(pivotHref(has), `/library/pivot/#have=${type}`);
  for (const has of Object.values(HAVE)) assert.ok(types[has], has);
  assert.equal(pivotHref('name@example.com'), '/library/pivot/');
  assert.equal(librarySearchHref('weather cam & more'), '/library/#q=weather%20cam%20%26%20more');
  assert.equal(withA('username'), 'a username');
  assert.equal(withA('IP address'), 'an IP address');
  assert.match(fw, /#q=\$\{encodeURIComponent\(query\)\}/);
  assert.doesNotMatch(fw, /\?q=\$\{/);
});

test('library: its other tools are listed for the search, and none of them is in the tree', () => {
  const more = new URL('../src/data/library/more.json', import.meta.url);
  const rest = [...unplacedTools(map, library), ...(existsSync(more) ? JSON.parse(readFileSync(more, 'utf8')) : [])];
  const placed = new Set(Object.values(map).flat());
  assert.ok(rest.length > 300, `${rest.length}`);
  assert.equal(new Set(rest.map((t) => t.id)).size, rest.length, 'each once');
  assert.ok(rest.every((t) => t.id && t.name && t.category && !placed.has(t.id)));
  const lone = rest.find((t) => /^[a-z]{6,}$/i.test(t.name) && !find(t.name, entries).length);
  assert.equal(find(lone.name, rest)[0].id, lone.id, 'one that is only in the Library is found there');

  addMoreIn(tree, map, library, rest);
  const said = [];
  (function walk(n) { if (n.moreIn) said.push(n); (n.children ?? []).forEach(walk); })(tree);
  assert.ok(said.length > 10);
  for (const n of said) {
    assert.equal(n.moreIn.n, rest.filter((t) => t.category === n.moreIn.category).length, n.name);
    assert.ok(n.moreIn.n <= MOST_MORE);
  }
  assert.equal(said.find((n) => n.name === 'Username checkers')?.moreIn.category, 'Usernames');
  assert.equal(categoryHref('Domains & Infrastructure'), '/library/#cat-domains-infrastructure');
});

test('tools: each is in the tree once', () => {
  const all = Object.values(map).flat();
  assert.deepEqual(all.filter((id, i) => all.indexOf(id) !== i), []);
  assert.ok(map['reverse-image-search'].includes('tineye') && !map['face-search'].includes('tineye'));
});

test("a tool's panel names two others: the same form first, then free, a grey area last", () => {
  const all = [{ id: 'a', form: 'web', access: 'paid' }, { id: 'b', form: 'web', access: 'free' }, { id: 'c', form: 'app', access: 'free' }, { id: 'd', form: 'web', access: 'free', grey: true }, { id: 'e', form: 'web', access: 'free' }];
  assert.deepEqual(otherTools(all[1], all).map((t) => t.id), ['e', 'a']);
  assert.deepEqual(otherTools(all[0], all).map((t) => t.id), ['b', 'e']);
  assert.deepEqual(otherTools(all[0], [all[0]]), []);
});

test('sources: a page to read, never raw data', () => {
  const api = 'https://api.github.com/repos/a/b';
  const pages = {
    'https://raw.githubusercontent.com/a/b/master/docs/README.md': 'https://github.com/a/b/blob/master/docs/README.md',
    'https://raw.githubusercontent.com/a/b/refs/heads/main/x.txt': 'https://github.com/a/b/blob/main/x.txt',
    [api]: 'https://github.com/a/b',
    'https://api.github.com/gists/0a1b': 'https://gist.github.com/0a1b',
    [`${api}/commits?until=2017-10-15T23:59:59Z`]: 'https://github.com/a/b/commits?until=2017-10-15',
    [`${api}/commits/80093b8a`]: 'https://github.com/a/b/commit/80093b8a',
    [`${api}/releases?per_page=6`]: 'https://github.com/a/b/releases',
    [`${api}/releases/tags/v5.0.0`]: 'https://github.com/a/b/releases/tag/v5.0.0',
    'https://example.com/a': 'https://example.com/a',
  };
  for (const [from, to] of Object.entries(pages)) assert.equal(readablePage(from), to);
  for (const f of FIELDS) assert.doesNotMatch(JSON.stringify(fieldTree(build(nodes, json('src/data/osint-framework/edges.json')), f, map, library, [], [])), /"https:\/\/(?:api\.github|raw\.githubusercontent)\.com/, f);
});

test('phone: what comes out of a branch is in sight above the sheet, names and all', () => {
  const seen = { width: 390, height: 600, bottom: 280 };
  const kids = [0, 22, 44, 66].map((x) => ({ x: 300 + x, y: 360, reach: 170 }));
  const s = showKids(kids, 1, seen);
  for (const d of kids) {
    const y = d.x * s.k + s.y;
    assert.ok(y > 40 && y < 320, `${y}`);
    assert.ok(d.y * s.k + s.x <= 390 && (d.y - d.reach) * s.k + s.x >= 0);
  }
  const many = Array.from({ length: 60 }, (_, i) => ({ x: i * 22, y: 360, reach: 170 }));
  const m = showKids(many, 1, seen);
  assert.ok(m.k >= KIDS_LEAST - 1e-9 && m.y > 40, 'too many: it starts from the first');
});

test('search: a name with signs in it is found when typed exactly', () => {
  for (const name of ["That'sThem", 'Freenet darknet (friends-only)']) assert.equal(find(name, entries)[0]?.name, name);
});

test('search: a picture search is found by the name its engine gives it', () => {
  const names = (q) => find(q, entries).map((e) => e.name);
  assert.equal(names('google lens')[0], 'Google Images');
  assert.equal(names('bing visual search')[0], 'Bing Images');
  assert.equal(names('baidu shitu')[0], 'Baidu Images');
});

test('search: a "locator" is not a location, and loose matches do not fill the list', () => {
  const names = (q) => find(q, entries).map((e) => e.name);
  const locator = names('locator');
  assert.equal(locator[0], 'Offender registry and inmate locator lookups');
  assert.ok(locator.slice(0, 3).includes('Federal Bureau of Prisons Inmate Locator'), locator.join(' / '));
  assert.ok(locator.length <= 6 && !locator.includes('Geolocation') && !locator.includes('Dual Maps'), locator.join(' / '));
  assert.equal(names('photo locator')[0], 'Geolocation');
  // a tool named after a brand still comes first for its own name
  assert.equal(names('xbox gamertag')[0], 'Xbox Gamertag');
  assert.equal(names('phone locator')[0], 'Phone number pivoting');
  // a search with plenty of sure answers leaves the loose ones out
  for (const [q, most] of [['username', 8], ['located', 12], ['deepfake', 12], ['tiktok', 14], ['tracker', 40], ['checker', 35], ['finder', 30]]) {
    const n = names(q).length;
    assert.ok(n > 0 && n <= most, `${q}: ${n}`);
  }
  // a word this common fills the list, so what counts is what comes first
  assert.ok(names('photo').slice(0, 5).includes('Reverse image search'), names('photo').slice(0, 5).join(' / '));
  // and one with few still shows something
  assert.ok(names('weather').length >= 2);
});
