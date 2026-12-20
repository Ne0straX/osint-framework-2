// Learn OSINT's sections and their items, worked out at build time from the OSINT tree and learn.json. Pure.
import { fieldTrees } from './frameworkSource';
import { FRAMEWORKS, checkLearnLinks, isWebLink, type LearnLink, type TreeItem } from './frameworkData';
import { writeAddress } from './frameworkAddress';
import { learnGroups } from './frameworkText';
import learnList from '../data/osint-framework/learn.json';

export const LEARN_HOME = '/osint-framework-2/learn/';
/** each section's address word */
export const LEARN_SLUG: Record<string, string> = { training: 'training', ctf: 'ctfs', reading: 'reading', paper: 'papers' };
/** one line under each section's card on the front page */
export const LEARN_BLURB: Record<string, string> = {
  training: 'Courses and videos that teach you OSINT, with things to try as you go.',
  ctf: 'Challenges to test yourself on, from weekly CTFs to guessing where a photo was taken.',
  reading: 'Books, newsletters, magazines, guides and reports. Pick whatever catches your eye.',
  paper: 'The research behind some of the techniques, for when you want to know how they work.',
};
/** how many of a section's titles its card shows on the front page; one title left over is shown too, since "and 1 more" would take the same line */
export const LEARN_PEEK = 2;
export const learnPeek = <T>(items: readonly T[]): T[] => items.slice(0, items.length === LEARN_PEEK + 1 ? items.length : LEARN_PEEK);
/** the card's last line, when the section holds more than the titles shown */
export const learnMore = (n: number): string => `and ${n} more`;
export interface LearnRow { title: string; by: string; note: string; href: string; outside: boolean; free?: boolean | 'part' }
export interface LearnSection { kind: string; slug: string; title: string; path: string; items: LearnRow[] }

export function learnSections(): { sections: LearnSection[]; total: number; osintPath: string } {
  const problems = checkLearnLinks(learnList);
  if (problems.length) throw new Error(`Learn OSINT list: ${problems.length} problem(s)\n - ${problems.join('\n - ')}`);
  const osintPath = FRAMEWORKS.find((f) => f.field === 'osint')!.path;
  type Row = { learn?: string; row: LearnRow };
  const rows: Row[] = [];
  (function walk(n: TreeItem, top: boolean) {
    if (!top && n.learn) rows.push({ learn: n.learn, row: { title: n.name, by: '', note: n.description, href: `${osintPath}${writeAddress({ view: 'tree', open: [], pick: n.id })}`, outside: false } });
    n.children?.forEach((c) => walk(c, false));
  })(fieldTrees.osint, true);
  for (const l of learnList as LearnLink[]) {
    if (!isWebLink(l.link)) continue;
    rows.push({ learn: l.kind, row: { title: l.title, by: l.year ? `${l.by}, ${l.year}` : l.by, note: l.note, href: l.link, outside: true, free: l.free } });
  }
  const sections = learnGroups(rows).map((g) => ({ kind: g.kind, slug: LEARN_SLUG[g.kind], title: g.title, path: `${LEARN_HOME}${LEARN_SLUG[g.kind]}/`, items: g.items.map((i) => i.row) }));
  return { sections, total: rows.length, osintPath };
}
