// Pages load without moving: every built page preloads both Inter files, the stand-in font is
// Arial sized to Inter's metrics, and the framework's tree box holds the drawing's height from the first paint.
// Run `npm run build` first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, htmlFiles } from './helpers.mjs';

const FILES = ['inter-latin-400-normal.woff2', 'inter-latin-600-normal.woff2'];

test('every page preloads both Inter files, with crossorigin as fonts need', () => {
  // every page but the front door, which only sends the reader on to OSINT Framework 2.0
  const pages = htmlFiles().filter((p) => !/[\\/]dist[\\/]index\.html$/.test(p));
  assert.ok(pages.length >= 8, `${pages.length} pages built`);
  for (const p of pages) {
    const html = readFileSync(p, 'utf8');
    if (!html.includes('<head>')) continue; // redirect stubs have no head of their own
    for (const f of FILES) {
      assert.match(html, new RegExp(`<link rel="preload" href="/fonts/${f.replace(/\./g, '\\.')}" as="font" type="font/woff2" crossorigin`), `${p} preloads ${f}`);
      assert.ok(existsSync(join(DIST, 'fonts', f)), `${f} is in the build`);
    }
  }
});

test('the stand-in font is Arial sized to Inter and comes straight after Inter', () => {
  const css = readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(DIST, '_astro', f), 'utf8')).join('\n');
  const face = css.match(/@font-face\{font-family:Inter Fallback;[^}]*\}|@font-face\{font-family:"Inter Fallback";[^}]*\}/);
  assert.ok(face, 'the Inter Fallback face is built');
  for (const bit of ['local(', 'Arial', 'ascent-override:90.4365%', 'descent-override:22.518%', 'line-gap-override:0%', 'size-adjust:107.119%'])
    assert.ok(face[0].includes(bit), `the fallback face has ${bit}`);
  assert.match(css, /font:16px\/1\.65\s*"?Inter"?,\s*"?Inter Fallback"?,/, 'the body font list puts the fallback right after Inter');
});

test('with scripts on, the framework tree box holds the drawing\'s height before the tree file arrives', () => {
  const css = readdirSync(join(DIST, '_astro')).filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(DIST, '_astro', f), 'utf8')).join('\n');
  assert.match(css, /@media \(scripting:\s*enabled\)\{\.fw-stage\{min-height:max\(420px,calc\(100dvh - var\(--fw-above,186px\)\)\)\}\}/);
  // the drawing itself is the same height, so box and drawing agree once the script measures what is above
  assert.match(css, /\.fw-svg\{[^}]*height:max\(420px,calc\(100dvh - var\(--fw-above,186px\)\)\)/);
});
