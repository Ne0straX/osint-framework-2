// OSINT Framework 2.0: the hand-kept records in src/data/osint-framework check out, and hold nothing that is not
// for readers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build, checkData, flatten } from '../src/lib/frameworkData.ts';

const load = (p) => JSON.parse(readFileSync(new URL(`../src/data/osint-framework/${p}`, import.meta.url), 'utf8'));
const techniques = ['osint', 'stego', 'forensics'].flatMap((f) => load(`nodes/${f}.json`));
const edges = load('edges.json');

test('the records check out', () => assert.deepEqual(checkData(techniques, edges), []));

test('a record holds only the fields the page knows', () => {
  const known = new Set(['id', 'title', 'parent', 'kind', 'summary', 'why', 'year', 'who', 'origin', 'source', 'status', 'roots', 'headed', 'more', 'rare', 'steps', 'stepsSource', 'practice', 'active', 'grey', 'learn']);
  for (const m of techniques) for (const k of Object.keys(m)) assert.ok(known.has(k), `${m.id}: unexpected field "${k}"`);
  // further reading and facts hold only their known fields too
  for (const m of techniques) {
    if (m.headed) assert.deepEqual(Object.keys(m.headed).sort(), ['text', 'url'], `${m.id}.headed`);
    for (const r of m.rare ?? []) assert.deepEqual(Object.keys(r).sort(), ['fact', 'url'], `${m.id}.rare`);
    for (const r of m.more ?? []) for (const k of Object.keys(r)) assert.ok(['title', 'url', 'by', 'year', 'kind', 'why'].includes(k), `${m.id}.more: unexpected field "${k}"`);
  }
});

test('a link between two entries never leans on a source the reader cannot see', () => {
  // the reason beside a link stands alone in the panel, with no source under it: "The course says" leaves the reader
  // asking which course. The fact is given on its own, or whoever said it is named.
  const unnamed = /\b(the|this|that) (?:[\w-]+ )?(course|book|authors?|guide|article|page|paper|post|video|talk|report|lesson|lecture|tutorial|manual|study|survey|blog|write-?up|handbook|readme|standard) (says?|said|lists?|listed|shows?|gives?|calls?|warns?|suggests?|advises?|recommends?|describes?|finds?|found|notes?|cites?|does)\b|\b(source|page) read\b|\b(this record|in a different family|in two (branches|families))\b/i;
  for (const e of edges) assert.doesNotMatch(String(e.why ?? ''), unnamed, `${e.from} -> ${e.to}`);
});

test('no working remark reaches a reader', () => {
  const remark = /\b(Part [AB]|root node|family node|umbrella node|this node|domain root|openQuestions|from memory|search[- ]result snippet|not fetched|unsourced)\b|[—–]/i;
  for (const m of techniques) for (const k of ['title', 'summary', 'why', 'origin']) assert.doesNotMatch(String(m[k] ?? ''), remark, `${m.id}.${k}`);
  // a date or a name may be a range ("1998–2001"), so only the words are looked for there
  for (const m of techniques) for (const k of ['year', 'who']) assert.doesNotMatch(String(m[k] ?? ''), /from memory|not fetched|unsourced|[-,;(]\s*$/i, `${m.id}.${k}`);
  for (const m of techniques) for (const r of m.roots ?? []) assert.doesNotMatch(r, remark, `${m.id}.roots`);
  for (const e of edges) assert.doesNotMatch(String(e.why ?? ''), remark, `${e.from} -> ${e.to}`);
  for (const m of techniques) {
    if (m.headed) assert.doesNotMatch(m.headed.text, remark, `${m.id}.headed`);
    for (const r of m.rare ?? []) assert.doesNotMatch(r.fact, remark, `${m.id}.rare`);
    for (const r of m.more ?? []) for (const k of ['title', 'by', 'why']) assert.doesNotMatch(String(r[k] ?? ''), remark, `${m.id}.more.${k}`);
  }
});

test('the tree holds every technique once, under the root', () => {
  const root = build(techniques, edges);
  const all = flatten(root);
  assert.equal(all.length, techniques.length + 1);
  assert.equal(new Set(all.map((n) => n.id)).size, all.length);
  assert.deepEqual(root.children.map((c) => c.name), ['Open source intelligence', 'Steganography', 'Digital forensics']);
  const lineage = edges.filter((e) => e.kind === 'lineage').length, related = edges.filter((e) => e.kind === 'related').length;
  assert.equal(all.reduce((n, i) => n + (i.from?.length ?? 0), 0), lineage);
  assert.equal(all.reduce((n, i) => n + (i.to?.length ?? 0), 0), lineage);
  assert.equal(all.reduce((n, i) => n + (i.related?.length ?? 0), 0), related * 2);
});
