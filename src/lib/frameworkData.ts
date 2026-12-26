// OSINT Framework 2.0: turns the hand-kept technique records (src/data/osint-framework) into the one tree file the
// page loads, and checks them. Pure: used by the build (src/pages/osint-framework-2) and by the tests. No Astro, no DOM.
//
// What is kept by hand:
//   nodes/*.json   the techniques: one record each, with the id of the record it sits under
//   edges.json     lineage (`to` grew out of `from`), related links between two fields, and counter links (`to`
//                  spots or counters `from`)
//
// The tree file has the shape of the original OSINT Framework's arf.json: one root, every item with a `name`, a
// `description` and its `children`.

/** The one label a technique can carry: its sources disagree. */
export type Status = 'disputed';
/** A variant is a named, narrower form of the technique or method it sits under; it is always a leaf. */
export type Kind = 'domain' | 'family' | 'technique' | 'concept' | 'milestone' | 'variant';

/** What became of a technique later, with the page that says so. */
export interface Headed { text: string; url: string }
/** A book, paper, archive or page worth reading next, and why. */
export interface Reading { title: string; url: string; by?: string; year?: string; kind: string; why: string }
/** A little-known fact, with the page that says so. */
export interface Fact { fact: string; url: string }
/** The most further reading and little-known facts one technique may carry, so the details card stays short. */
export const MOST_EXTRAS = 5;
/** How it works: between LEAST_STEPS and MOST_STEPS steps, taken from one source. */
export const LEAST_STEPS = 3;
export const MOST_STEPS = 6;
/** What a record is for the Learn tab, when it is something to learn from rather than a technique: training, a CTF,
 *  reading or a paper. The record stays in the tree; the tab is a view of it. */
export type Learn = 'training' | 'ctf' | 'reading' | 'paper';
export const LEARN_KINDS: readonly Learn[] = ['training', 'ctf', 'reading', 'paper'];
/** A public challenge, write-up or exercise where the technique can be practised. */
export interface Practice { title: string; url: string; by?: string; year?: string; why?: string }

/** One technique as it is kept by hand. */
export interface Technique {
  id: string; title: string; parent: string | null; kind: Kind; summary: string;
  why?: string; year?: string; who?: string; origin?: string; source?: string;
  status?: Status; roots?: string[];
  headed?: Headed; more?: Reading[]; rare?: Fact[];
  /** how it works, step by step, and the page the steps are taken from */
  steps?: string[]; stepsSource?: string;
  practice?: Practice[];
  /** active: it reaches the target's own systems directly (confirmed); shown as a grey "Active" label */
  active?: boolean;
  /** a grey area: it goes after a password, or uses a password reset to reveal account details */
  grey?: boolean;
  /** shown in the Learn tab, under this kind */
  learn?: Learn;
}
/** A counter link: `to` spots, detects or counters `from`. */
export interface Edge { from: string; to: string; kind: 'lineage' | 'related' | 'counter'; why?: string }

/** One item of the tree file. */
export interface TreeItem {
  id: string; name: string; kind: Kind | 'root' | 'tool'; description: string;
  why?: string; year?: string; who?: string; origin?: string; source?: string;
  status?: Status; roots?: string[];
  /** what became of it later */
  headed?: Headed;
  /** further reading */
  more?: Reading[];
  /** little-known facts */
  rare?: Fact[];
  /** how it works, step by step */
  steps?: string[];
  /** the page the steps are taken from */
  stepsSource?: string;
  /** where to practise it */
  practice?: Practice[];
  /** active: it reaches the target's own systems directly. For a tool, set from active-tools.json. */
  active?: boolean;
  /** a grey area: passwords or password resets. For a tool, set from grey-tools.json. */
  grey?: boolean;
  /** listed in the Learn tab under this kind */
  learn?: Learn;
  /** what spots or counters this one, and how */
  counteredBy?: Array<{ id: string; why?: string }>;
  /** what this one spots or counters, and how */
  counters?: Array<{ id: string; why?: string }>;
  /** the techniques this one grew out of */
  from?: string[];
  /** the techniques that grew out of this one */
  to?: string[];
  /** the same idea in another field, and why the two are linked */
  related?: Array<{ id: string; why?: string }>;
  /** a tool: its entry in the site's tool library, and how it is used (form and access, the library's own words) */
  link?: string; form?: string; access?: string;
  /** a technique: the part of the library most of its tools are in, and how many tools there are not in the tree */
  moreIn?: MoreIn;
  /** on a framework's root: the items of the other frameworks that its own items link to, by id */
  elsewhere?: Record<string, Away>;
  children?: TreeItem[];
}
/** More tools of one kind in the library: how many are not in the tree, and the library's category for them. */
export interface MoreIn { n: number; category: string }
/** A tool of the library that no technique of the tree holds. */
export interface Unplaced { id: string; name: string; category: string }
/** An item of another framework: its name, which framework it is in, and the address that opens it there. */
export interface Away { name: string; where: string; href: string; field: string }

export const ROOT = 'root';
export const ROOT_NAME = 'OSINT Framework 2.0';
export const ROOT_ABOUT = 'How open source intelligence, steganography and digital forensics grew, one technique at a time: where each technique came from and what it led to.';
/** The three fields, in the order they hang from the root. */
export const FIELDS = ['osint', 'stego', 'forensics'];

/**
 * Each field is a framework of its own, on a page of its own: OSINT Framework 2.0 keeps its
 * address. The records stay in one set; the pages are cut from it when the site is built.
 */
export interface Framework { field: string; name: string; path: string; about: string; short: string }
export const FRAMEWORKS: Framework[] = [
  { field: 'osint', name: 'OSINT Framework 2.0', path: '/osint-framework-2/', short: 'OSINT',
    about: 'How open source intelligence grew, one technique at a time: where each technique came from, what it led to, and the tools that do the job today.' },
  { field: 'stego', name: 'Steganography Framework', path: '/stego-framework/', short: 'Steganography',
    about: 'How steganography, the art of hiding a message inside something else, grew one technique at a time: where each technique came from and what it led to.' },
  { field: 'forensics', name: 'Forensics Framework', path: '/forensics-framework/', short: 'Forensics',
    about: 'How digital forensics grew, one technique at a time: where each technique came from and what it led to.' },
];
export const frameworkOf = (field: string): Framework => {
  const f = FRAMEWORKS.find((x) => x.field === field);
  if (!f) throw new Error(`no framework for the field "${field}"`);
  return f;
};
/** The address that opens an item on its framework's page with its details shown. */
export const openHref = (f: Framework, id: string): string => `${f.path}?open=${encodeURIComponent(id)}`;

/** One tool of the site's tool library (src/data/library/tools.json, kept by the library, read here and never changed). */
export interface LibraryTool { id: string; name: string; category: string; link: string; description: string; useCase: string; access: string; form: string; region: string }
/** Which tools of the library do which technique: technique id to tool ids (src/data/osint-framework/tools-map.json). */
export type ToolsMap = Record<string, string[]>;
/** A tool's id in the tree: one for each technique it hangs under (a tool may do up to three), and technique ids never
 *  hold a colon, so the two never meet. */
export const toolItemId = (technique: string, id: string): string => `tool:${technique}:${id}`;
/** A tool's entry in the library page. */
export const libraryHref = (id: string): string => `/library/#${encodeURIComponent(id)}`;
/** A category's place in the library page. */
export const categoryHref = (category: string): string => `/library/#cat-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
/** The library's page, and the Pivot finder: what you can find from something you already have. */
export const LIBRARY = '/library/';
export const PIVOT = '/library/pivot/';
/** The library's page with a search already run. After the #, so the words are not sent to the server. */
export const librarySearchHref = (words: string): string => `${LIBRARY}#q=${encodeURIComponent(words)}`;
/** What someone has, and the Pivot finder's own name for that type. */
const PIVOT_TYPE: Record<string, string> = {
  username: 'username', 'email address': 'email', 'phone number': 'phone', 'IP address': 'ip', 'web address': 'url', domain: 'domain', 'wallet address': 'crypto_wallet',
};
/** The Pivot finder with the type chosen. It carries the type and never the value. */
export const pivotHref = (has: string): string => (PIVOT_TYPE[has] ? `${PIVOT}#have=${PIVOT_TYPE[has]}` : PIVOT);
/** a category with more tools than this outside the tree is too broad to say anything about one technique */
export const MOST_MORE = 60;
/** the least part of a technique's tools that one category has to hold to speak for it */
const MOSTLY = 0.6;

/** The tools of the library that no technique holds. */
export const unplacedTools = (map: ToolsMap, library: readonly Unplaced[]): Unplaced[] => {
  const placed = new Set(Object.values(map).flat());
  return library.filter((t) => !placed.has(t.id)).map(({ id, name, category }) => ({ id, name, category }));
};

/** Says, on each technique with tools of mostly one category, how many more of that category the library has. Changes the tree given. */
export function addMoreIn(tree: TreeItem, map: ToolsMap, library: readonly LibraryTool[], unplaced: readonly Unplaced[]): void {
  const kindOf = new Map(library.map((t) => [t.id, t.category]));
  const rest = new Map<string, number>();
  for (const t of unplaced) rest.set(t.category, (rest.get(t.category) ?? 0) + 1);
  for (const n of flatten(tree)) {
    const ids = map[n.id] ?? [];
    if (ids.length < 2) continue;
    const held = new Map<string, number>();
    for (const id of ids) { const c = kindOf.get(id); if (c) held.set(c, (held.get(c) ?? 0) + 1); }
    const [category, count] = [...held].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    const more = rest.get(category) ?? 0;
    if (count / ids.length >= MOSTLY && more && more <= MOST_MORE) n.moreIn = { n: more, category };
  }
}

/**
 * The page a person can read for an address that gives raw data: GitHub's API and raw files have one each, with the same
 * content. Any other address is returned as it is.
 */
export function readablePage(url: string): string {
  const raw = /^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(?:refs\/heads\/)?([^/]+)\/(.+)$/.exec(url);
  if (raw) return `https://github.com/${raw[1]}/blob/${raw[2]}/${raw[3]}`;
  const gist = /^https:\/\/api\.github\.com\/gists\/([0-9a-f]+)$/.exec(url);
  if (gist) return `https://gist.github.com/${gist[1]}`;
  const repo = /^https:\/\/api\.github\.com\/repos\/([^/?]+\/[^/?]+)$/.exec(url);
  if (repo) return `https://github.com/${repo[1]}`;
  const commits = /^https:\/\/api\.github\.com\/repos\/([^/?]+\/[^/?]+)\/commits\?(?:.*&)?until=(\d{4}-\d{2}-\d{2})/.exec(url);
  if (commits) return `https://github.com/${commits[1]}/commits?until=${commits[2]}`;
  const release = /^https:\/\/api\.github\.com\/repos\/([^/?]+\/[^/?]+)\/(?:releases\/tags\/([^/?]+)|releases(?:\?.*)?|commits\/([0-9a-f]+))$/.exec(url);
  if (release) return `https://github.com/${release[1]}/${release[2] ? `releases/tag/${release[2]}` : release[3] ? `commit/${release[3]}` : 'releases'}`;
  return url;
}

/** The library's id of a tool item of the tree (see toolItemId), or null when the item is not one. */
export const libraryIdOf = (itemId: string): string | null => {
  const m = /^tool:[^:]+:(.+)$/.exec(itemId);
  return m ? m[1] : null;
};

/**
 * What a tool's own panel shows, kept in a file of its own for each framework (/osint-framework-2/data/tools-<field>.json)
 * so the tree file stays small: the library's words for the tool, read when a tool is first selected.
 */
export interface ToolDetails { id: string; name: string; description: string; useCase: string; link: string; form: string; access: string }

/** Problems in the list of tools that contact the target: each must be in the library, once. */
export function checkActiveTools(active: unknown, library: LibraryTool[]): string[] {
  if (!Array.isArray(active)) return ['active tools: the file does not hold a list'];
  const problems: string[] = [];
  const tools = new Set(library.map((t) => t.id));
  if (new Set(active).size !== active.length) problems.push('active tools: a tool is named twice');
  for (const id of active) if (typeof id !== 'string' || !tools.has(id)) problems.push(`active tools: "${String(id)}" is not in the library`);
  return problems;
}

/**
 * The tools file of one framework: the library's text for each tool placed in that framework's tree, by library id.
 * A tool the framework does not use is not in it, and a tool placed under several techniques is in it once.
 */
export function toolsFile(framework: TreeItem, library: LibraryTool[]): Record<string, ToolDetails> {
  const lib = new Map(library.map((t) => [t.id, t]));
  const out: Record<string, ToolDetails> = {};
  for (const n of flatten(framework)) {
    const id = n.kind === 'tool' ? libraryIdOf(n.id) : null;
    const t = id ? lib.get(id) : undefined;
    if (!id || !t || out[id]) continue;
    out[id] = { id, name: t.name, description: t.description, useCase: t.useCase, link: t.link, form: t.form, access: t.access };
  }
  return out;
}

/** Problems in the tools map, in words: every technique and every tool it names must exist. */
export function checkTools(map: ToolsMap, tree: TreeItem, library: LibraryTool[]): string[] {
  const problems: string[] = [];
  const items = new Map(flatten(tree).map((n) => [n.id, n]));
  const tools = new Set(library.map((t) => t.id));
  for (const [id, ids] of Object.entries(map)) {
    const item = items.get(id);
    if (!item || item.kind === 'root' || FIELDS.includes(id)) problems.push(`tools map: "${id}" is not a technique`);
    if (!Array.isArray(ids)) { problems.push(`tools map: "${id}" does not hold a list`); continue; }
    if (new Set(ids).size !== ids.length) problems.push(`tools map: "${id}" names a tool twice`);
    for (const t of ids) if (!tools.has(t)) problems.push(`tools map: "${id}" names "${t}", which is not in the library`);
  }
  return problems;
}

/**
 * One framework's tree: a root with the framework's name over its one field, the tools of the library hung under the
 * techniques that do them, and on the root the items of other frameworks that its own items link to. The whole tree
 * given is not changed.
 */
export function fieldTree(whole: TreeItem, field: string, map: ToolsMap = {}, library: LibraryTool[] = [], active: readonly string[] = [], greyTools: readonly string[] = []): TreeItem {
  const fw = frameworkOf(field);
  const top = whole.children?.find((c) => c.id === field);
  if (!top) throw new Error(`the tree has no field "${field}"`);
  const problems = [...checkTools(map, whole, library), ...checkActiveTools(active, library), ...checkActiveTools(greyTools, library).map((p) => p.replace('active tools', 'grey-area tools'))];
  const reaches = new Set(active);
  const grey = new Set(greyTools);
  if (problems.length) throw new Error(`OSINT Framework 2.0 tools: ${problems.length} problem(s)\n - ${problems.slice(0, 40).join('\n - ')}`);
  const lib = new Map(library.map((t) => [t.id, t]));
  const fieldOfId = new Map<string, string>();
  for (const f of whole.children ?? []) for (const n of flatten(f)) fieldOfId.set(n.id, f.id);
  const named = new Map(flatten(whole).map((n) => [n.id, n.name]));
  const elsewhere: Record<string, Away> = {};
  const copy = (n: TreeItem): TreeItem => {
    const out: TreeItem = { ...n };
    const linked = [...(n.from ?? []), ...(n.to ?? []), ...(n.related ?? []).map((r) => r.id), ...(n.counters ?? []).map((c) => c.id), ...(n.counteredBy ?? []).map((c) => c.id)];
    for (const id of linked) {
      const there = fieldOfId.get(id);
      if (there && there !== field) { const f = frameworkOf(there); elsewhere[id] = { name: named.get(id)!, where: f.short, href: openHref(f, id), field: there }; }
    }
    const kids = (n.children ?? []).map(copy);
    // the library's tools after the technique's own branches, in name order (the library's own order);
    // a tool on a grey-area entry is a grey area too (DeHashed under Commercial breach search engines)
    const tools = (map[n.id] ?? []).map((id) => lib.get(id)!).sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map((t): TreeItem => ({ id: toolItemId(n.id, t.id), name: t.name, kind: 'tool', description: '', link: libraryHref(t.id), form: t.form, access: t.access, ...(reaches.has(t.id) ? { active: true } : {}), ...(grey.has(t.id) || n.grey ? { grey: true } : {}) }));
    if (kids.length || tools.length) out.children = [...kids, ...tools]; else delete out.children;
    return out;
  };
  const root: TreeItem = { id: ROOT, name: fw.name, kind: 'root', description: fw.about, children: [copy(top)] };
  if (Object.keys(elsewhere).length) root.elsewhere = elsewhere;
  return root;
}
const KINDS = new Set(['domain', 'family', 'technique', 'concept', 'milestone', 'variant']);
/** what a variant may sit under */
const VARIANT_PARENTS = new Set(['technique']);
const STATUSES = new Set(['disputed']);
const LEARNS = new Set<string>(LEARN_KINDS);

/** Something to learn from that lives outside the tree: a book, a course, a CTF or a paper, with its own site. */
export interface LearnLink { kind: Learn; title: string; by: string; year?: string; link: string; /** 'part': some of it is free; left out when the price isn't confirmed */ free?: boolean | 'part'; note: string }
/** Problems in the Learn tab's list of outside links, in words; an empty list means it can be built. */
export function checkLearnLinks(list: unknown): string[] {
  const problems: string[] = [];
  if (!Array.isArray(list)) return ['the Learn list is not a list'];
  const seen = new Set<string>();
  list.forEach((l: Partial<LearnLink>, i) => {
    const at = `Learn item ${i + 1} (${l?.title ?? 'no title'})`;
    if (!l || typeof l !== 'object') { problems.push(`${at}: not a record`); return; }
    if (!LEARN_KINDS.includes(l.kind as Learn)) problems.push(`${at}: unknown kind "${String(l.kind)}"`);
    if (!l.title?.trim()) problems.push(`${at}: no title`);
    if (!l.by?.trim()) problems.push(`${at}: no author or maker`);
    if (!isWebLink(l.link)) problems.push(`${at}: the link is not a web address`);
    if (l.free !== undefined && typeof l.free !== 'boolean' && l.free !== 'part') problems.push(`${at}: free must be true, false or "part"`);
    if (!l.note?.trim()) problems.push(`${at}: no note`);
    const key = `${l.kind}|${l.title}`;
    if (seen.has(key)) problems.push(`${at}: listed twice`);
    seen.add(key);
  });
  return problems;
}

export const isWebLink = (s: unknown): boolean => typeof s === 'string' && /^https?:\/\/[^\s<>"']+$/i.test(s);

/** Problems in the records, in words; an empty list means the tree can be built. */
export function checkData(techniques: Technique[], edges: Edge[]): string[] {
  const problems: string[] = [];
  const say = (m: string) => problems.push(m);
  const byId = new Map<string, Technique>();
  for (const n of techniques) {
    if (typeof n.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n.id)) say(`technique "${n.id}": an id is lower-case letters, digits and single hyphens`);
    if (n.id === ROOT) say(`technique "${n.id}": that id is taken by the page itself`);
    if (byId.has(n.id)) say(`the id "${n.id}" is used twice`);
    byId.set(n.id, n);
  }
  for (const n of techniques) {
    const at = `technique ${n.id}`;
    if (!n.title?.trim()) say(`${at}: no title`);
    if (!n.summary?.trim()) say(`${at}: no summary`);
    if (!KINDS.has(n.kind)) say(`${at}: unknown kind "${n.kind}"`);
    if (n.status !== undefined && !STATUSES.has(n.status)) say(`${at}: unknown status "${n.status}"`);
    if (n.source !== undefined && !isWebLink(n.source)) say(`${at}: the source is not a web address`);
    if (n.active !== undefined && typeof n.active !== 'boolean') say(`${at}: "active" is true or false, not "${String(n.active)}"`);
    if (n.grey !== undefined && typeof n.grey !== 'boolean') say(`${at}: "grey" is true or false, not "${String(n.grey)}"`);
    if (n.learn !== undefined && !LEARNS.has(n.learn)) say(`${at}: unknown learn kind "${String(n.learn)}" (training, ctf, reading or paper)`);
    if (n.parent === null) { if (!FIELDS.includes(n.id)) say(`${at}: a top-level technique must be one of ${FIELDS.join(', ')}`); }
    // a field hangs from the root: under another technique it would be in the tree twice
    else if (FIELDS.includes(n.id)) say(`${at}: a field sits at the top, under nothing`);
    else if (!byId.has(n.parent)) say(`${at}: sits under "${n.parent}", which is not a technique`);
    // a technique that sits under itself, however far up
    const seen = new Set<string>();
    for (let c: Technique | undefined = n; c; c = c.parent ? byId.get(c.parent) : undefined) {
      if (seen.has(c.id)) { say(`${at}: sits in a loop`); break; }
      seen.add(c.id);
    }
    for (const r of n.roots ?? []) if (!r.trim()) say(`${at}: an empty older root`);
    if (n.headed !== undefined) {
      if (!n.headed.text?.trim()) say(`${at}: says what became of it, with no words`);
      if (!isWebLink(n.headed.url)) say(`${at}: what became of it has no web address`);
    }
    if ((n.more?.length ?? 0) > MOST_EXTRAS) say(`${at}: more than ${MOST_EXTRAS} pieces of further reading`);
    for (const m of n.more ?? []) {
      if (!m.title?.trim() || !m.why?.trim() || !m.kind?.trim()) say(`${at}: further reading needs a title, a kind and a why`);
      if (!isWebLink(m.url)) say(`${at}: further reading "${m.title}" has no web address`);
    }
    if ((n.rare?.length ?? 0) > MOST_EXTRAS) say(`${at}: more than ${MOST_EXTRAS} little-known facts`);
    for (const f of n.rare ?? []) {
      if (!f.fact?.trim()) say(`${at}: an empty little-known fact`);
      if (!isWebLink(f.url)) say(`${at}: a little-known fact has no web address`);
    }
    if (n.kind === 'variant') {
      const up = n.parent ? byId.get(n.parent) : undefined;
      if (up && !VARIANT_PARENTS.has(up.kind)) say(`${at}: a variant sits under a technique, not a ${up.kind}`);
    }
    if (n.steps !== undefined) {
      if (n.steps.length < LEAST_STEPS || n.steps.length > MOST_STEPS) say(`${at}: how it works takes ${LEAST_STEPS} to ${MOST_STEPS} steps`);
      if (n.steps.some((t) => typeof t !== 'string' || !t.trim())) say(`${at}: an empty step`);
      if (!isWebLink(n.stepsSource)) say(`${at}: its steps name no web address they are taken from`);
    } else if (n.stepsSource !== undefined) say(`${at}: a source for steps it does not have`);
    if ((n.practice?.length ?? 0) > MOST_EXTRAS) say(`${at}: more than ${MOST_EXTRAS} places to practise`);
    for (const p of n.practice ?? []) {
      if (!p.title?.trim()) say(`${at}: a place to practise needs a title`);
      if (!isWebLink(p.url)) say(`${at}: a place to practise "${p.title}" has no web address`);
    }
  }
  // a variant is the narrowest item: nothing sits under it
  for (const n of techniques) {
    const up = n.parent ? byId.get(n.parent) : undefined;
    if (up?.kind === 'variant') say(`technique ${n.id}: sits under a variant, which has nothing under it`);
  }
  for (const top of FIELDS) if (!byId.has(top)) say(`the field "${top}" is missing`);

  const seenEdges = new Set<string>();
  for (const e of edges) {
    const at = `link ${e.from} -> ${e.to}`;
    if (e.kind !== 'lineage' && e.kind !== 'related' && e.kind !== 'counter') say(`${at}: unknown kind "${e.kind}"`);
    for (const end of [e.from, e.to]) if (!byId.has(end)) say(`${at}: "${end}" is not a technique`);
    if (e.from === e.to) say(`${at}: links a technique to itself`);
    if (e.kind === 'related' && !e.why?.trim()) say(`${at}: a related link says why`);
    if (e.kind === 'counter' && !e.why?.trim()) say(`${at}: a counter link says how`);
    const key = e.kind === 'related' ? `r ${[e.from, e.to].sort().join(' ')}` : `${e.kind === 'counter' ? 'c' : 'l'} ${e.from} ${e.to}`;
    if (seenEdges.has(key)) say(`${at}: given twice`);
    seenEdges.add(key);
  }
  // lineage must not run in a circle: nothing can be its own ancestor
  const parents = new Map<string, string[]>();
  for (const e of edges) if (e.kind === 'lineage') parents.set(e.to, [...(parents.get(e.to) ?? []), e.from]);
  const state = new Map<string, number>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    for (const p of parents.get(id) ?? []) if (visit(p)) { state.set(id, 2); say(`lineage runs in a circle through "${id}"`); return false; }
    state.set(id, 2);
    return false;
  };
  for (const id of parents.keys()) visit(id);
  return problems;
}

/** The tree file. Throws, listing every problem, when the records do not check out. */
export function build(techniques: Technique[], edges: Edge[]): TreeItem {
  const problems = checkData(techniques, edges);
  if (problems.length) throw new Error(`OSINT Framework 2.0 data: ${problems.length} problem(s)\n - ${problems.slice(0, 40).join('\n - ')}`);

  const items = new Map<string, TreeItem>();
  for (const n of techniques) {
    const item: TreeItem = { id: n.id, name: n.title, kind: n.kind, description: n.summary };
    if (n.why) item.why = n.why;
    if (n.year) item.year = n.year;
    if (n.who) item.who = n.who;
    if (n.origin) item.origin = n.origin;
    if (n.source) item.source = readablePage(n.source);
    // only Disputed is shown to readers; how far a record has been checked stays in the data files
    if (n.status === 'disputed') item.status = n.status;
    if (n.roots?.length) item.roots = n.roots;
    const readable = <T extends { url: string }>(x: T): T => ({ ...x, url: readablePage(x.url) });
    if (n.headed) item.headed = readable(n.headed);
    if (n.more?.length) item.more = n.more.map(readable);
    if (n.rare?.length) item.rare = n.rare.map(readable);
    if (n.steps?.length) { item.steps = n.steps; item.stepsSource = n.stepsSource && readablePage(n.stepsSource); }
    if (n.practice?.length) item.practice = n.practice.map(readable);
    // the Active and Grey area labels and the Learn tab are drawn from the tree itself, so these stay in the tree file
    if (n.active === true) item.active = true;
    if (n.grey === true) item.grey = true;
    if (n.learn) item.learn = n.learn;
    items.set(n.id, item);
  }
  for (const e of edges) {
    const from = items.get(e.from)!, to = items.get(e.to)!;
    if (e.kind === 'lineage') { (to.from ??= []).push(e.from); (from.to ??= []).push(e.to); }
    else if (e.kind === 'counter') { (from.counteredBy ??= []).push({ id: e.to, why: e.why! }); (to.counters ??= []).push({ id: e.from, why: e.why! }); }
    else { (from.related ??= []).push({ id: e.to, why: e.why! }); (to.related ??= []).push({ id: e.from, why: e.why! }); }
  }
  const root: TreeItem = { id: ROOT, name: ROOT_NAME, kind: 'root', description: ROOT_ABOUT, children: [] };
  // children keep the order of the records; the three fields hang from the root in the order of FIELDS
  for (const n of techniques) if (n.parent !== null) (items.get(n.parent)!.children ??= []).push(items.get(n.id)!);
  for (const top of FIELDS) root.children!.push(items.get(top)!);
  return root;
}

/**
 * What only an item's details panel shows. The tree file leaves these out, so the page opens on the names and links
 * alone; the details are small files of their own, one for each part, loaded as a card needs them.
 */
export const DETAIL_KEYS = ['why', 'year', 'who', 'origin', 'source', 'roots', 'headed', 'more', 'rare', 'steps', 'stepsSource', 'practice'] as const;
/** Links that give a reason. The tree file keeps where they lead, for the map; the reasons are details, read on a card. */
export const REASONED = ['related', 'counters', 'counteredBy'] as const;
export type Details = Partial<Pick<TreeItem, (typeof DETAIL_KEYS)[number] | (typeof REASONED)[number]>>;

/** How deep a family lies under the root: root, field, top branch, family. */
export const PART_DEPTH = 3;

/**
 * The part an item's details are kept in: the family it lies in (the item at PART_DEPTH on its way down), or its field
 * for the field and its top branches. `path` runs from the root down to the item. Null for the root.
 */
export const partOf = (path: readonly string[]): string | null =>
  path.length < 2 ? null : path.length <= PART_DEPTH ? path[1] : path[PART_DEPTH];

/**
 * The tree without the details, and the details of every item by part (see partOf), by id. Every field and every
 * family has its part, empty or not, so the page never asks for a file that is not there. The tree given is not changed.
 */
export function splitTree(root: TreeItem): { tree: TreeItem; details: Record<string, Record<string, Details>> } {
  const details: Record<string, Record<string, Details>> = {};
  const strip = (n: TreeItem, path: string[]): TreeItem => {
    const out: TreeItem = { ...n };
    const kept: Record<string, unknown> = {};
    for (const k of DETAIL_KEYS) if (out[k] !== undefined) { kept[k] = out[k]; delete out[k]; }
    for (const k of REASONED) if (out[k]) { kept[k] = out[k]; out[k] = out[k]!.map(({ id }) => ({ id })); }
    const part = partOf(path);
    if (part !== null && (path.length === 2 || path.length === PART_DEPTH + 1)) details[part] ??= {};
    if (part !== null && Object.keys(kept).length) (details[part] ??= {})[n.id] = kept as Details;
    if (n.children) out.children = n.children.map((c) => strip(c, [...path, c.id]));
    return out;
  };
  const tree = strip(root, [root.id]);
  return { tree, details };
}

/** Every item of a tree, the root first, each before the items under it. */
export function flatten(root: TreeItem): TreeItem[] {
  const out: TreeItem[] = [];
  const walk = (n: TreeItem) => { out.push(n); n.children?.forEach(walk); };
  walk(root);
  return out;
}
