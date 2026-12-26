// OSINT Framework 2.0: the search box's matching. Pure.
// Adapted from doSearch in the OSINT Framework's arf.js (lines 348 to 353). Copyright (c) 2017 Justin Nordine,
// MIT licence: public/licences/osint-framework.txt.

export interface Entry {
  name: string; description?: string;
  /** the name of the entry it sits under */ up?: string;
  /** a nudge up the list for the larger subjects, 0 to 6 */ weight?: number;
}
/** How large a subject an item is, for `weight`. Past a dozen things under it size says no more, so an entry with many tools does not pass the one it sits under. */
export const weightOf = (n: { kind?: string; children?: readonly unknown[] }): number =>
  n.kind === 'tool' ? 0 : n.kind === 'family' || n.kind === 'technique' ? 3 + Math.min(3, (n.children?.length ?? 0) / 4) : 1;
/** the most results shown */
export const MAX_RESULTS = 50;
/** with fewer sure matches than this, the loose ones fill the list up to it; with more, they are left out */
export const SHORT_LIST = 6;

/** The words of a text, in lower case and without accents: letters and figures of any language. */
const wordsOf = (text: string): string[] => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];
const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/** the most names offered when nothing matches */
export const MAX_NEAREST = 5;
/** words of a question that say nothing about what is looked for, left out when the query has others */
const SMALL = new Set(('a an and any are as at be by can could did do does for from give had has have how i if in into is it its me my of off on or our out should show '
  + 'so than that the their them then there these they this those to tell up us want was we were what when where which who whom whose why will with would you your '
  + 'about some something im ive id need needs please help just only one').split(' '));
/** words that fit nearly everything here: they help to rank, but nothing has to hold them */
const LOOSE = new Set(('locator locators find finding finder search searching look looking lookup lookups check checking checker get getting see use using tool tools online osint free best good way ways '
  + 'someone somebody person his her him she he').split(' '));

/** A word without its ending, so "tracking", "tracker" and "tracks" meet. Only ever compared with another such word. */
export function stem(w: string): string {
  if (w.length < 4 || /\d/.test(w)) return w;
  let s = w;
  // a locator is a thing that looks something up, most often a person in prison: not "located"
  if (/^locators?$/.test(s)) return 'locator';
  if (s.endsWith('ies') && s.length > 4) s = `${s.slice(0, -3)}y`;
  else if (/(?:ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.endsWith('s') && !/(?:ss|us|is)$/.test(s)) s = s.slice(0, -1);
  for (const end of ['ing', 'ers', 'er', 'or', 'ed']) if (s.endsWith(end) && s.length - end.length >= 4) { s = s.slice(0, -end.length); break; }
  return s.length > 5 && s.endsWith('e') ? s.slice(0, -1) : s.replace(/^(imag|fak|trac)$/, '$1e');
}

/** Everyday words and the words the entries use for the same thing. A match through one of these counts for less than the word itself. */
const SAME: string[][] = [
  ['photo', 'photograph', 'picture', 'pic', 'image', 'selfie', 'screenshot'],
  ['face', 'facial'],
  ['video', 'clip', 'footage', 'movie'],
  ['phone', 'telephone', 'mobile', 'cell', 'cellphone', 'caller'],
  ['email', 'mail', 'gmail', 'inbox'],
  ['location', 'place', 'geolocation', 'geolocate', 'whereabouts', 'located'],
  ['car', 'vehicle', 'automobile', 'plate'],
  ['licence', 'license'],
  ['plane', 'airplane', 'aeroplane', 'aircraft', 'flight', 'jet', 'helicopter'],
  ['ship', 'boat', 'vessel', 'yacht', 'ais'],
  ['train', 'rail', 'railway'],
  ['company', 'business', 'corporate', 'firm', 'organisation', 'organization'],
  ['owner', 'ownership', 'own', 'owns', 'owned', 'registrant', 'whois'],
  ['website', 'site', 'domain'],
  ['crypto', 'cryptocurrency', 'bitcoin', 'btc', 'ethereum', 'blockchain', 'wallet'],
  ['password', 'credential', 'breach', 'leak', 'hacked', 'pwned'],
  ['fake', 'synthetic', 'manipulated', 'deepfake', 'generated', 'edited', 'photoshopped', 'real', 'genuine', 'authentic'],
  ['dark', 'onion', 'tor', 'darknet', 'darkweb', 'deepweb'],
  ['dead', 'death', 'obituary', 'cemetery', 'grave'],
  ['ancestor', 'ancestry', 'genealogy', 'family'],
  ['deleted', 'removed', 'archived', 'archive', 'wayback', 'cached', 'old', 'older', 'version', 'historical', 'history'],
  ['translate', 'translation', 'language'],
  ['transcribe', 'transcription', 'subtitle'],
  ['voice', 'speech', 'audio', 'sound'],
  ['hidden', 'hide', 'hiding', 'steganography', 'stego', 'concealed'],
  ['court', 'lawsuit', 'litigation', 'legal'],
  ['prison', 'inmate', 'jail', 'offender', 'criminal'],
  ['house', 'property', 'land', 'estate'],
  ['war', 'conflict', 'military'],
  ['satellite', 'aerial'],
  ['weather', 'climate'],
  ['shadow', 'sun'],
  ['virus', 'malware'],
  ['hacker', 'threat', 'actor'],
  ['recover', 'recovery', 'undelete', 'restore', 'carving'],
  ['metadata', 'exif'],
  ['map', 'maps', 'cartography'],
  ['address', 'residence'],
  ['charity', 'nonprofit', 'ngo'],
  ['fingerprint', 'fingerprinting'],
  ['ad', 'advert', 'advertising', 'advertisement'],
  ['tax', 'finance', 'financial'],
  ['salary', 'pay', 'payroll', 'wage', 'earnings'],
];
const alike = new Map<string, Set<string>>();
for (const group of SAME) {
  const stems = group.map(stem);
  for (const s of stems) { const set = alike.get(s) ?? new Set<string>(); stems.forEach((x) => { if (x !== s) set.add(x); }); alike.set(s, set); }
}
/** the words of those groups alone: a brand or a network that only leads somewhere is not an everyday word */
const EVERYDAY = new Set(SAME.flat().map(stem));
/** Words that lead to another word, but not back: one social network is no answer to a search for another. */
const LEADS: Record<string, string[]> = {
  facebook: ['social'], instagram: ['social'], twitter: ['social'], tiktok: ['social'], linkedin: ['social'], snapchat: ['social'], tweet: ['twitter', 'social', 'content'], post: ['social', 'content'],
  handle: ['username'], nickname: ['username'], alias: ['username'], screenname: ['username'], safe: ['safety', 'security'],
  typosquatting: ['alike'], typosquat: ['alike'], homograph: ['alike'], lookalike: ['alike'], defaced: ['defacement'],
  steam: ['gaming'], xbox: ['gaming'], playstation: ['gaming'], game: ['gaming'], gamer: ['gaming'], gamertag: ['gaming'],
  fugitive: ['wanted'], earn: ['pay'], ebay: ['marketplace'], craigslist: ['marketplace'], gumtree: ['marketplace'],
  cctv: ['webcam'], gps: ['coordinates'], hiking: ['trail'], hike: ['trail'], undersea: ['cable'], submarine: ['cable'], tank: ['military'], drone: ['military'], weapon: ['military'], missile: ['military'],
  ai: ['synthetic', 'generated', 'deepfake'],
  clone: ['copy'], mirror: ['copy'], youtube: ['video'], parcel: ['shipment'], package: ['parcel'], timetable: ['schedule'],
  photo: ['media'], photograph: ['media'], picture: ['media'], pic: ['media'], image: ['media'], video: ['media'], website: ['web'], site: ['web'], verify: ['verification'],
};
for (const [w, to] of Object.entries(LEADS)) { const set = alike.get(stem(w)) ?? new Set<string>(); to.forEach((x) => set.add(stem(x))); alike.set(stem(w), set); }
/** Two words of a query that are one word in the entries, or the other way about. */
const JOINED: Array<[RegExp, string]> = [
  [/\be[\s-]mails?\b/g, 'email'], [/\buser[\s-]names?\b/g, 'username'], [/\bgeo[\s-]?locat(?:e|ion|ing)\b/g, 'geolocation'], [/\bmeta[\s-]data\b/g, 'metadata'],
  [/\bsub[\s-]domains?\b/g, 'subdomain'], [/\bdata[\s-]?bases?\b/g, 'database'], [/\bdeep[\s-]fakes?\b/g, 'deepfake'], [/\bblock[\s-]chains?\b/g, 'blockchain'],
  [/\bnumber plates?\b|\blicen[cs]e plates?\b/g, 'plate'], [/\bdark[\s-]?(?:web|net)\b/g, 'dark web'], [/\bwi[\s-]?fi\b/g, 'wifi'], [/\bsock[\s-]?puppets?\b/g, 'sock puppet'],
  [/\b(?:short|shortened|tiny) (?:url|link)s?\b|\b(?:url|link) shorteners?\b/g, 'short link'],
  [/\belectoral (?:roll|register)s?\b/g, 'voter records'], [/\bsecond[\s-]?hand\b/g, 'marketplace'],
  [/\bplagiaris(?:m|ed|e|ing)\b/g, 'copied text'],
  [/\b(?:zip|post(?:al)?)[\s-]?codes?\b/g, 'address coordinates'], [/\b(?:car|road|traffic) (?:crash|accident|collision)(?:es|s)?\b/g, 'road crash'], [/\bdownloaders?\b/g, 'download'],
  [/\bfamily (?:tree|history)\b/g, 'genealogy'], [/\bopsec\b/g, 'operational security'], [/\b(?:photo|image|picture) locat(?:or|ion)s?\b/g, 'photo geolocation'],
  // engines by the name of their picture search
  [/\bgoogle lens\b/g, 'google images'], [/\bbing visual search\b/g, 'bing images'], [/\bbaidu shitu\b/g, 'baidu images'],
];

/** Words for a subject whose entry has another name. That entry comes first, and what holds the words as typed after it. */
const RENAMED: [RegExp, string] = [/\breal estate\b|\bestate agents?\b/g, 'property listings'];

/** The words a query is judged on: those an entry has to hold, and those that only help it up the list. */
function askedFor(query: string): { must: string[]; may: string[] } {
  let text = plain(query).replace(/[’']s\b/g, '').replace(/[’']/g, '');
  for (const [re, word] of JOINED) text = text.replace(re, word);
  const all = [...new Set(wordsOf(text))];
  const telling = all.filter((w) => !SMALL.has(w));
  const must = telling.filter((w) => !LOOSE.has(w));
  if (must.length) return { must, may: telling.filter((w) => LOOSE.has(w)) };
  return { must: telling.length ? telling : all, may: [] };
}

/** An entry made ready for searching, once. */
interface Ready { name: string; names: string[]; nameStems: string[]; text: string; texts: Set<string>; textStems: Set<string>; textList: string[]; up: Set<string> }
const made = new WeakMap<object, Ready>();
function ready(e: Entry): Ready {
  let r = made.get(e);
  if (!r) {
    const name = plain(e.name || ''), text = plain(e.description || '');
    const names = wordsOf(name), list = [...new Set(wordsOf(text))];
    r = { name, names, nameStems: names.map(stem), text, texts: new Set(list), textStems: new Set(list.map(stem)), textList: list, up: new Set(wordsOf(e.up ?? '').map(stem)) };
    made.set(e, r);
  }
  return r;
}

/** How sure a match is: the word itself in the name, an everyday word for it in the name, the word in the description, or only a hint of it. */
const NAMED = 4, MEANT = 3, TOLD = 2, HINT = 1;
interface Met { score: number; sure: number }

/** How well one word of a query is met by an entry, and how sure that is: 0 when it is not. */
function meets(w: string, r: Ready): Met {
  const s = stem(w), same = alike.get(s);
  if (r.names.includes(w)) return { score: 12, sure: NAMED };
  if (r.nameStems.includes(s)) return { score: 11, sure: NAMED };
  if (same && r.nameStems.some((n) => same.has(n))) return { score: 8, sure: MEANT };
  // the start of a word, as it is while the reader is still typing
  if (w.length > 1 && r.names.some((n) => n.startsWith(w))) return { score: w.length > 3 ? 7 : 5, sure: NAMED };
  if (w.length > 3 && r.name.includes(w)) return { score: 5, sure: NAMED };
  // a word as common as "finding" says little in a description
  const told = LOOSE.has(w) ? HINT : TOLD;
  if (r.texts.has(w)) return { score: 3, sure: told };
  if (r.textStems.has(s)) return { score: 2.8, sure: told };
  if (w.length > 3 && r.textList.some((n) => n.startsWith(w))) return { score: 2, sure: HINT };
  if (r.up.has(s)) return { score: 2, sure: HINT };
  if (same) for (const x of same) { if (r.textStems.has(x)) return { score: 1.4, sure: HINT }; if (r.up.has(x)) return { score: 1.2, sure: HINT }; }
  return { score: 0, sure: 0 };
}

/** the words of `name` hold the words of `phrase` one after the other */
const holds = (name: string[], phrase: string[]): number => {
  for (let i = 0; i + phrase.length <= name.length; i++) if (phrase.every((w, j) => name[i + j] === w)) return i;
  return -1;
};

/** How well an entry answers a query: higher is better, `missed` counts the words it does not
 * hold and `named` those in its name, and `sure` is how sure the match is: 0 when it misses one. */
function judge(asked: { must: string[]; may: string[] }, phrase: string, e: Entry): Met & { missed: number; named: number } {
  const r = ready(e);
  let score = 0, sure = NAMED, missed = 0, named = 0;
  for (const w of asked.must) { const m = meets(w, r); score += m.score; sure = Math.min(sure, m.sure); if (!m.score) missed++; if (m.sure >= MEANT) named++; }
  for (const w of asked.may) { const m = meets(w, r); score += m.sure >= MEANT ? m.score / 3 : m.score / 6; }
  // the query as typed
  const typed = wordsOf(phrase);
  // a tool named with everyday words only, such as Photo Location, does not pass the entry about the subject
  const everyday = e.weight === 0 && r.names.length > 1 && r.names.every((w) => EVERYDAY.has(stem(w)));
  if (r.name === phrase || (typed.length && typed.length === r.names.length && holds(r.names, typed) === 0)) score += everyday ? 0 : 60;
  else if (typed.length) {
    const at = holds(r.names, typed);
    // a tool that starts with the words (its weight is 0) stays behind the entry about them
    if (at === 0) score += typed.length > 1 ? (e.weight === 0 ? 8 : 14) : 3;
    else if (at > 0) score += typed.length > 1 ? (e.weight === 0 ? 5 : 9) : 1;
    // the same words with another ending: "wedding registry" and "Gift and wedding registries"
    else if (typed.length > 1 && e.weight !== 0 && holds(r.nameStems, typed.map(stem)) >= 0) score += 6;
    else if (phrase.length > 2 && r.name.startsWith(phrase)) score += 2;
    else if (phrase.length > 3 && r.text.includes(phrase)) score += 1;
  }
  // its own name, letter for letter, whatever its signs do to the words: "That'sThem"
  if (r.name === phrase) sure = NAMED;
  // a name that is about the query and little else, then the larger subjects, ahead of the rest
  if (named && !everyday) score += 6 * (named / Math.max(r.names.length, asked.must.length)) + Math.min(6, e.weight ?? 0);
  // of several words, one in the name carries the others
  if (sure && named && asked.must.length > 1) sure = Math.max(sure, TOLD);
  return { score, sure, missed, named };
}

/**
 * The entries that hold every telling word of the query, whatever the case, in any order, the best first and 50 at the
 * most. A word counts for most in the name (the word itself, then its plural or other ending, its start, an everyday
 * word for the same thing), and for less in the description or the name of the entry above. Those that only hint at a
 * word (by the entry above, or by an everyday word in the description) come last, and only when there is little else.
 * Equal ones keep the order given. Blank queries match nothing.
 */
export function find<T extends Entry>(query: string, entries: readonly T[]): T[] {
  const phrase = plain(query).trim().replace(/\s+/g, ' ');
  if (!phrase) return [];
  const renamed = phrase.replace(...RENAMED);
  if (renamed === phrase) return look(phrase, phrase, entries);
  return [...new Set([...look(renamed, phrase, entries), ...look(phrase, phrase, entries)])].slice(0, MAX_RESULTS);
}

/** `words` are what an entry is judged on, `phrase` is the query as it was typed. */
function look<T extends Entry>(words: string, phrase: string, entries: readonly T[]): T[] {
  const asked = askedFor(words);
  const out: Array<{ e: T; score: number; sure: number; at: number }> = [];
  entries.forEach((e, at) => {
    if (!asked.must.length) {
      // nothing but signs: as typed, in the name or the description
      const r = ready(e);
      if (r.name.includes(phrase) || r.text.includes(phrase)) out.push({ e, score: 0, sure: TOLD, at });
      return;
    }
    const j = judge(asked, phrase, e);
    if (j.sure) out.push({ e, score: j.score, sure: j.sure, at });
  });
  out.sort((a, b) => Number(b.sure > HINT) - Number(a.sure > HINT) || b.score - a.score || a.at - b.at);
  const sure = out.filter((o) => o.sure > HINT).length;
  return out.slice(0, Math.min(MAX_RESULTS, Math.max(sure, SHORT_LIST))).map((o) => o.e);
}

/** How many letters have to be added, dropped, changed or swapped with the next to make one word of another; past `most`, most + 1. */
export function lettersApart(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = last; last = row;
  }
  return Math.min(last[b.length], most + 1);
}

/** A word nothing holds, put right: the nearest word of the names, a slip or two away, or null. The commonest wins a tie. */
function putRight(w: string, entries: readonly Entry[]): string | null {
  const slips = w.length > 7 ? 2 : w.length > 4 ? 1 : 0;
  if (!slips || /^\d+$/.test(w)) return null;
  const seen = new Map<string, number>();
  for (const e of entries) for (const n of ready(e).names) if (n.length > 2) seen.set(n, (seen.get(n) ?? 0) + 1);
  for (const n of [...alike.keys()]) if (n.length > 3 && !seen.has(n)) seen.set(n, 0);
  let best: string | null = null, off = slips + 1, often = -1;
  for (const [n, count] of seen) {
    const d = lettersApart(w, n, slips);
    if (d < off || (d === off && d <= slips && count > often)) { best = n; off = d; often = count; }
  }
  return best;
}

/**
 * For a query nothing answers: the nearest entries, the best first, five at the most. A misspelt word is put right
 * first; if that answers it, those are the entries. Otherwise the ones that hold the most of its words, in the name or
 * at least half of them. Empty when nothing comes near.
 */
export function nearest<T extends Entry>(query: string, entries: readonly T[], most = MAX_NEAREST): T[] {
  const asked = askedFor(query);
  const must = asked.must.filter((w) => w.length > 2);
  if (!must.length) return [];
  let fixed = false;
  const words = must.map((w) => {
    if (entries.some((e) => meets(w, ready(e)).score)) return w;
    const right = putRight(w, entries);
    if (right) fixed = true;
    return right ?? w;
  });
  if (fixed) { const found = find(words.join(' '), entries); if (found.length) return found.slice(0, most); }
  return entries
    .map((e, at) => ({ e, at, ...judge({ must: words, may: asked.may }, words.join(' '), e) }))
    .filter((o) => o.missed < words.length && (o.named > 0 || o.missed <= words.length / 2))
    .sort((a, b) => a.missed - b.missed || b.score - a.score || a.at - b.at)
    .slice(0, most).map((o) => o.e);
}

/** A value someone holds rather than something to read about: what it is, in words, or null. Only clear shapes count. */
export type Held = 'email address' | 'IP address' | 'phone number' | 'web address' | 'domain' | 'wallet address' | 'username';
export function heldValue(query: string): Held | null {
  const q = query.trim();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(q)) return 'email address';
  if (/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(q) || (/^[0-9a-f:]+$/i.test(q) && (q.match(/:/g)?.length ?? 0) > 2)) return 'IP address';
  if (/^https?:\/\/\S+$/i.test(q)) return 'web address';
  if (/^(?:0x[0-9a-fA-F]{40}|bc1[0-9a-z]{25,60}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(q)) return 'wallet address';
  if (/^\+?[\d\s().-]+$/.test(q)) { const n = q.replace(/\D/g, '').length; if (n >= 8 && n <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(q)) return 'phone number'; }
  if (/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(q)) return 'domain';
  if (/^@[\w.-]{2,}$/.test(q)) return 'username';
  return null;
}
/** Something that could be a username, for when nothing else was found: one word with a figure or an underscore in it. */
export const maybeUsername = (query: string): boolean => /^(?=.*[a-z])(?=.*[\d_])[\w.-]{4,40}$/i.test(query.trim());

/** The names on the way to an item, without the root and without the item itself, as one line. */
export const pathLine = (names: readonly string[]): string => names.slice(1, -1).join(' › ');
