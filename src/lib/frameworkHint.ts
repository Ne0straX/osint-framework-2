// OSINT Framework 2.0: the words the search box types out by itself while nobody is using it, to show what can be
// looked for. Pure. This is the page's own: arf.js has a plain placeholder and nothing more.

/** Searches worth trying. Each one finds at least one technique (tests/framework-dist.test.mjs holds it to that). */
export const EXAMPLES: readonly string[] = [
  'reverse image search',
  'EXIF',
  'file carving',
  'WHOIS',
  'chi-square',
  'geolocation',
  'memory forensics',
  'spectrogram',
  'certificate transparency',
];
/** The searches typed out on each framework's page: each finds something in that framework. */
export const EXAMPLES_BY_FIELD: Readonly<Record<string, readonly string[]>> = {
  osint: ['reverse image search', 'WHOIS', 'username', 'geolocation', 'certificate transparency', 'dork'],
  stego: ['least significant bit', 'chi-square', 'spectrogram', 'palette', 'audio'],
  forensics: ['file carving', 'memory forensics', 'timeline', 'registry', 'prefetch'],
};

/** milliseconds for one letter typed, one letter wiped, a finished line left to be read, and the wait before the first */
export const TYPE = 55;
export const ERASE = 28;
export const HOLD = 1900;
export const FIRST = 2600;

/** The lines in the order they are typed: the box's own placeholder, then each example. */
export const hintLines = (rest: string, examples: readonly string[] = EXAMPLES): string[] =>
  [rest, ...examples.map((x) => `Search for ${x}`)];

/**
 * Every text shown on the way from one line to the next, the last of them being the next line: wiped back a letter
 * at a time to what the two lines share, then typed out a letter at a time. Nothing when the lines are the same.
 */
export function steps(from: string, to: string): string[] {
  const a = Array.from(from), b = Array.from(to);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  const out: string[] = [];
  for (let n = a.length - 1; n >= same; n--) out.push(a.slice(0, n).join(''));
  for (let n = same + 1; n <= b.length; n++) out.push(b.slice(0, n).join(''));
  return out;
}
