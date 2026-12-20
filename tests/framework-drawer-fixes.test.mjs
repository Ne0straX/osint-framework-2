// Fixes to the drawer: the picked entry's own branches stay lit, the light
// theme's dim is a plain darker shade (not a navy tint, which turned the cream khaki), and on a phone the details,
// Credits and the Key never stand over the tree at the same time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the dim leaves the picked entry\'s own branches lit', () => {
  const tree = src('src/scripts/frameworkTree.ts');
  assert.match(tree, /const near = new Set<TreeNode>\(\(picked\?\.children \?\? \[\]\)/);
  assert.match(tree, /\.classed\('is-near', \(d\) => near\.has\(d\)\)/);
  assert.match(tree, /\.classed\('is-near', \(d\) => near\.has\(d\.target\)\)/);
  const css = src('src/styles/framework.css');
  for (const sel of ['.fw-link:not(.is-path):not(.is-near)', '.fw-node:not(.is-path):not(.is-near):not(.is-thread)>:not(text)', '.fw-node:not(.is-path):not(.is-near):not(.is-thread)>text']) {
    assert.ok(css.includes(`.fw.is-reading ${sel}`), sel);
  }
});

test('the light theme dims with a darker shade of its own ground, not the navy', () => {
  const css = src('src/styles/framework.css');
  const sunk = css.match(/--fw-sunk:light-dark\(([^;]*)\);/)?.[1] ?? '';
  assert.ok(sunk, 'the dim colour is set');
  assert.doesNotMatch(sunk.split('),')[0], /--space/, 'no navy mixed into the light ground');
  assert.match(sunk, /color-mix\(in srgb,#000 \d+%,var\(--bg\)\)/);
});

test('on a phone the details, Credits and the Key never stand over the tree together, and the details come back', () => {
  const fw = src('src/scripts/framework.ts');
  // opening the details puts Credits (and on a phone the Key) away, only at the moment they open
  assert.match(fw, /const opened = now && !wasReading;[\s\S]*?if \(!opened\) return;\s*putAway\(\);\s*if \(onPhone\(\) && !keyBox\.hidden\) setKey\(false\);/);
  // opening Credits or the Key on a phone only tucks the details away; closing them brings the details back as they were
  assert.match(fw, /const tuck = \(\) => fwBox\.classList\.toggle\('is-tucked', onPhone\(\) && \(!keyBox\.hidden \|\| isOpen\(creditsBox\) \|\| isOpen\(suggestBox\)\)\);/);
  assert.match(fw, /function putAway\(\) \{ setCredits\(false\); setSuggest\(false\); \}/);
  assert.equal((fw.match(/\n    tuck\(\);\n  \}/g) ?? []).length, 2, 'setKey and setBox (Credits, Suggest a change) both re-tuck');
  assert.doesNotMatch(fw, /if \(onPhone\(\) && creditsBox\.classList\.contains\('is-open'\)\) closePanel\(\)/, 'Credits no longer closes the details');
  assert.match(src('src/styles/framework.css'), /@media \(max-width:768px\)\{\.fw\.is-tucked \.fw-panel\{visibility:hidden\}\}/);
});

test('in the dim, the names\' outline is the dimmed ground, so no pale ring shows round them', () => {
  assert.match(src('src/styles/framework.css'), /\.fw\.is-reading \.fw-node text\{stroke:var\(--fw-sunk\)\}/);
});

test('the Key makes no claim that unlabelled items are passive (not everything has been checked)', () => {
  const page = src('src/components/Framework.astro');
  assert.doesNotMatch(page, /unlabell?ed is passive/i);
  assert.doesNotMatch(page, /passive unless/i);
});

test('the Key follows one rule on all three pages: every kind and label on the page, nothing that is not, the same words', () => {
  const key = (f) => {
    const s = readFileSync(new URL(`../dist/${f === 'osint' ? 'osint-framework-2' : `${f}-framework`}/index.html`, import.meta.url), 'utf8');
    return s.slice(s.indexOf('What each entry is'), s.indexOf('<!-- the details panel -->'));
  };
  const [osint, stego, forensics] = ['osint', 'stego', 'forensics'].map(key);
  for (const k of [osint, stego, forensics]) {
    assert.doesNotMatch(k, /OSINT's history|OSINT&#39;s history/, 'no framework-specific wording');
    assert.match(k, /a narrower form of a technique/);
  }
  // OSINT has tools, Active and Grey area entries and milestones; Steganography has none of them; Forensics has one milestone
  assert.match(osint, /a program from the tool library/);
  assert.match(osint, /can contact the person or company/);
  for (const k of [stego, forensics]) {
    assert.doesNotMatch(k, /a program from the tool library|can contact the person or company|Grey area|Freemium/);
  }
  assert.doesNotMatch(stego, />Milestone</);
  assert.match(forensics, />Milestone</);
});

test('a slow load shows no long plain page first, and a failed load brings the plain list back', () => {
  const css = src('src/styles/framework.css');
  assert.match(css, /@media \(scripting:enabled\)\{\.fw:not\(\.is-live\):not\(\.is-failed\) \.fw-static,\.fw:not\(\.is-live\):not\(\.is-failed\) \.fw-credits-box\{display:none\}\}/);
  assert.match(src('src/scripts/framework.ts'), /Every technique is in the list below\.';\s*el\.classList\.add\('is-failed'\);/);
});

test('the Learn link in Credits hands the keyboard to the Learn button instead of dropping it', () => {
  const fw = src('src/scripts/framework.ts');
  assert.match(fw, /const fromCredits = creditsBox\.contains\(a\);[\s\S]*?setCredits\(false\);\s*if \(fromCredits\) q<HTMLButtonElement>\(`\[data-view="\$\{want\}"\]`\)\.focus/);
});

test('the Key re-sets its mode when the window crosses the phone width while it is open', () => {
  assert.match(src('src/scripts/framework.ts'), /matchMedia\('\(max-width:768px\)'\)\.addEventListener\('change', \(\) => \{ if \(!keyBox\.hidden\) setKey\(true\); \}/);
});

test('a bare page is no taller than the visible window on a phone', () => {
  assert.match(src('src/styles/global.css'), /body\.is-bare\{min-height:100vh;min-height:100dvh\}/);
});

test('on the narrowest phones the zoom buttons go to the foot so they do not overlap the view buttons', () => {
  assert.match(src('src/styles/framework.css'), /@media \(max-width:374px\)\{\.fw-zoom\{top:auto;bottom:8px\}\}\s*$/);
});

test('Learn links are checked for a web address when the Learn pages are built', () => {
  assert.match(src('src/lib/learnPages.ts'), /if \(!isWebLink\(l\.link\)\) continue;/);
});

