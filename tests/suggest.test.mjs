import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { suggestLinks } from '../src/lib/suggest.ts';

const dist = (f) => readFileSync(new URL(`../dist/${f}`, import.meta.url), 'utf8');

test('the suggestion links open the right form with the entry filled in', () => {
  const l = suggestLinks('C&C "servers" #1', undefined, 'Forensics Framework');
  for (const [k, file, id] of [['fact', 'fix-a-fact.yml', 'entry'], ['link', 'report-a-dead-link.yml', 'entry'], ['tool', 'suggest-a-tool.yml', 'technique']]) {
    const u = new URL(l[k]);
    assert.equal(u.origin + u.pathname, 'https://github.com/Ne0straX/osint-framework-2/issues/new');
    assert.equal(u.searchParams.get('template'), file);
    assert.equal(u.searchParams.get(id), 'C&C "servers" #1', 'a name with special characters arrives whole');
    const yml = new URL(`../.github/ISSUE_TEMPLATE/${file}`, import.meta.url);
    if (existsSync(yml)) assert.match(readFileSync(yml, 'utf8'), new RegExp(`id: ${id}\\b`), `${file} has the field`);
  }
  assert.equal(new URL(l.email).searchParams.get('subject'), 'Suggested change: C&C "servers" #1, Forensics Framework');
  assert.equal(new URL(suggestLinks('Hivemapper', 'Street imagery').tool).searchParams.get('technique'), 'Street imagery');
});

test('every framework page offers it in the panel, in Credits and behind a button at the foot, and every Learn page once', () => {
  for (const dir of ['osint-framework-2', 'stego-framework', 'forensics-framework']) {
    const html = dist(`${dir}/index.html`);
    assert.equal(html.match(/data-suggest[ >]/g).length, 3, dir);
    assert.match(html, /<button[^>]*data-suggest-open aria-expanded="false" aria-controls="fw-suggest">Suggest a change<\/button>/);
    assert.match(html, /<b>Suggest a fix or a change\.<\/b>/);
    assert.equal(html.match(/<!--email_off--><a href="mailto:/g).length, 3, 'the address is left as written by Cloudflare');
  }
  for (const s of ['', 'training/', 'ctfs/', 'reading/', 'papers/']) assert.equal(dist(`osint-framework-2/learn/${s}index.html`).match(/data-suggest/g)?.length, 1, s);
});
