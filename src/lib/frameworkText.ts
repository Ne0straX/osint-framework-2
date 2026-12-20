// OSINT Framework 2.0: the words the page shows for a status and a kind, and the site a link goes to. Pure.
import { isWebLink } from './frameworkData.ts';

// only Disputed is shown to readers; how far a record has been checked stays in the data files
export const STATUS_WORD: Record<string, string> = { disputed: 'Disputed' };
export const STATUS_MEANS: Record<string, string> = { disputed: 'The sources disagree. Both accounts are given.' };
export const KIND_WORD: Record<string, string> = {
  root: 'Start', domain: 'Field', family: 'Family', technique: 'Technique', concept: 'Concept', milestone: 'Milestone', variant: 'Variant', tool: 'Tool',
};
/** What each kind is, in a few plain words, for the Key. Same keys as KIND_WORD. */
export const KIND_MEANS: Record<string, string> = {
  root: 'where the tree begins',
  domain: 'a whole subject area',
  family: 'a group of related techniques',
  technique: 'one way of doing something',
  concept: 'a term, report or reference work',
  milestone: 'an organisation or event in the field\'s history',
  variant: 'a narrower form of a technique',
  tool: 'a program from the tool library',
};

/** The site a link goes to, without "www.". Empty when the link is not a web address. */
export function hostOf(link: string): string {
  try { const u = new URL(link); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; }
}

// A tool's marks: how it is used and what it costs, in the tool library's own words (src/lib/library.ts on the site),
// as OSINT Framework 1.0 marks a tool that must be installed (T) or needs registration (R).
export const TOOL_FORM: Record<string, string> = { web_only: 'Website', cli: 'Command line', api: 'API', browser_extension: 'Browser extension', desktop: 'Desktop program' };
const TOOL_ACCESS: Record<string, string> = { free: 'Free', freemium: 'Freemium', paid: 'Paid', api_key_required: 'API key' };
/** A tool's marks, as words: "Command line, Free". Empty when the library gives neither. */
export const toolMarks = (form?: string, access?: string): string =>
  [TOOL_FORM[form ?? ''], TOOL_ACCESS[access ?? '']].filter(Boolean).join(', ');

/** The word for a tool's form and for its cost, in the library's own words (see toolMarks). Empty when there is none. */
export const toolForm = (form?: string): string => TOOL_FORM[form ?? ''] ?? '';
export const toolAccess = (access?: string): string => TOOL_ACCESS[access ?? ''] ?? '';
/** The red price label at the top of a tool's panel: a tool whose price is not checked yet is "Under review". */
export const TOOL_PRICE: Record<string, string> = { free: 'Free', freemium: 'Freemium', paid: 'Paid', api_key_required: 'API key' };
/** The price label of a tool whose price has not been checked yet. */
export const PRICE_UNKNOWN = 'Under review';
/** each price label's own colour, as a class on the pill; the same in the panels, the Key and Learn OSINT */
export const priceLook = (word: string): string => `is-price ${({ Free: 'is-free', Freemium: 'is-freemium', Paid: 'is-paid', 'API key': 'is-apikey' } as Record<string, string>)[word] ?? 'is-unknown'}`;
export const toolPrice = (access?: string): string => TOOL_PRICE[access ?? ''] ?? PRICE_UNKNOWN;

/**
 * Two grey labels. No claim is made about unlabelled items (not everything has been checked). Active: confirmed to reach the target's own
 * systems directly. Grey area: goes after a password, or uses a password reset to show account details; it carries no
 * further explanation, on purpose.
 */
export const ACTIVE_BADGE = 'Active';
export const ACTIVE_MEANS = 'can contact the person or company you are researching directly';
export const GREY_BADGE = 'Grey area';
/** The short line under "Led to": how it is decided. */
export const LED_TO_HOW = 'Grew out of this one.';
/** The way back from a tool's panel to the entry it was opened from. */
export const backTo = (entry: string): string => `Back to ${entry}`;
/** In a tool's panel, when its text could not be fetched. */
export const TOOL_LOST = 'The details of this tool could not be loaded. Its entry in the tool library is linked below.';

/** The Learn tab: what each kind is called as a heading, in the order the headings come. */
export const LEARN_WORD: Record<string, string> = { training: 'Training', ctf: 'CTFs', reading: 'Reading', paper: 'Papers' };
export const LEARN_ORDER = ['training', 'ctf', 'reading', 'paper'] as const;
/** The mark on an outside link in the Learn tab: whether it costs anything. */
export const LEARN_FREE = 'Free';
export const LEARN_PAID = 'Paid';
export const LEARN_PART = 'Freemium';
/** What the Learn tab says while no record is marked for it. */
export const LEARN_EMPTY = 'Nothing is listed here yet. Training, CTFs, reading and papers will appear here as they are added.';
export interface LearnGroup<T> { kind: string; title: string; items: T[] }
/** The records marked for the Learn tab, grouped under Training, CTFs, Reading and Papers (a group with none is left out), each group in the order given. */
export function learnGroups<T extends { learn?: string }>(items: readonly T[]): Array<LearnGroup<T>> {
  return LEARN_ORDER
    .map((kind) => ({ kind, title: LEARN_WORD[kind], items: items.filter((i) => i.learn === kind) }))
    .filter((g) => g.items.length);
}

/** What someone may already have when they come to a technique, by the library's category of its tools: the Pivot finder starts from it. */
export const HAVE: Record<string, string> = { Usernames: 'username', 'Email Addresses': 'email address', 'Phone Numbers': 'phone number' };
/** "an email address", "a username" */
export const withA = (what: string): string => `${/^(?!user)[aeiou]/i.test(what) ? 'an' : 'a'} ${what}`;
/** "12 more tools under Usernames" */
export const moreTools = (m: { n: number; category: string }): string => `${m.n} more ${m.n === 1 ? 'tool' : 'tools'} under ${m.category}`;

/**
 * Two other tools of the same technique, for a tool's panel: of the same form first, then free ones, and those after it in the
 * list before those ahead of it, so a reader who goes on from one to the next sees them all. A grey area comes last.
 */
export function otherTools<T extends { id: string; form?: string; access?: string; grey?: boolean }>(tool: T, all: readonly T[], most = 2): T[] {
  const at = all.findIndex((t) => t.id === tool.id);
  const rank = (t: T) => (t.grey && !tool.grey ? 4 : 0) + (t.form === tool.form ? 0 : 2) + (t.access === 'free' ? 0 : 1);
  return [...all.slice(at + 1), ...all.slice(0, Math.max(at, 0))].map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).slice(0, most).map((x) => x.t);
}

/** Everything a tool's own panel shows, worked out from the tree's item for it, the library's text for it (once its file has come) and the entry it was opened from. */
export interface ToolPanelModel {
  title: string; description: string; useCase: string; form: string; access: string;
  /** the tool's own site: a web address, or empty (then there is no button) */
  site: string; host: string;
  /** the tool's entry in the site's library, or empty */
  library: string;
  /** the words of the link back to the entry, or empty when the tool hangs under nothing */
  back: string;
  /** the price label: Free, Freemium, Paid, API key or Under review */
  price: string;
  active: boolean;
  grey: boolean;
}
export function toolPanel(
  item: { name: string; link?: string; form?: string; access?: string; active?: boolean; grey?: boolean },
  entry: { name: string } | null,
  info?: { name: string; description: string; useCase: string; link: string; form: string; access: string },
  failed = false,
): ToolPanelModel {
  const site = info && isWebLink(info.link) ? info.link : '';
  return {
    title: info?.name ?? item.name,
    description: info?.description || (failed ? TOOL_LOST : ''),
    useCase: info?.useCase ?? '',
    form: toolForm(info?.form ?? item.form),
    access: toolAccess(info?.access ?? item.access),
    site, host: site ? hostOf(site) : '',
    library: item.link ?? '',
    back: entry ? backTo(entry.name) : '',
    price: toolPrice(info?.access ?? item.access),
    active: !!item.active,
    grey: !!item.grey,
  };
}
