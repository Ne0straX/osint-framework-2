// A branch that is closed and opened again comes back with the tool or technique the reader had open in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepPlaces } from '../src/lib/frameworkPlace.ts';
import { refreshedHash } from '../src/lib/frameworkAddress.ts';

const node = (parent, open = false) => ({ parent, children: open ? [] : undefined });
const tree = () => {
  const root = node(null, true), media = node(root, true), images = node(media, true);
  return { root, media, images, tool: node(images), other: node(images), faces: node(media) };
};

test('a branch opened again shows the tool that was open in it', () => {
  const t = tree(), places = keepPlaces();
  places.read(t.tool);
  assert.equal(places.within(t.images), t.tool);
  assert.equal(places.within(t.media), t.tool);
  // looking at something beside the branch does not lose the place inside it
  places.read(t.faces);
  assert.equal(places.within(t.images), t.tool);
  assert.equal(places.within(t.media), t.faces);
});

test('a branch still closed further in is shown first, and then brings its own tool back', () => {
  const t = tree(), places = keepPlaces();
  places.read(t.tool);
  t.images.children = undefined;
  assert.equal(places.within(t.media), t.images);
  // the page then shows that closed branch in the panel, which must not lose the tool inside it
  places.read(t.images);
  t.images.children = [];
  assert.equal(places.within(t.images), t.tool);
});

test('a branch with nothing read in it shows its own details, and so does one left for them', () => {
  const t = tree(), places = keepPlaces();
  assert.equal(places.within(t.images), t.images);
  places.read(t.tool);
  places.read(t.images);
  assert.equal(places.within(t.images), t.images);
});

test('details that were put away, and a tree that was reset, are not brought back', () => {
  const t = tree(), places = keepPlaces();
  places.read(t.tool);
  places.read(null);
  assert.equal(places.within(t.images), t.images);
  places.read(t.other);
  places.clear();
  assert.equal(places.within(t.images), t.images);
});

test('a refresh keeps the view the reader chose and forgets what was open, picked or searched for', () => {
  assert.equal(refreshedHash('#open=reverse-image-search&pick=tineye'), '');
  assert.equal(refreshedHash('#mind-map&open=people&pick=people'), '#mind-map');
  assert.equal(refreshedHash('#q=telegram'), '');
  assert.equal(refreshedHash('#main'), '#main');
  assert.equal(refreshedHash(''), '');
});
