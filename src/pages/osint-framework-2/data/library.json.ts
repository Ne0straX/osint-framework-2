// The tools of the library that are not in the tree, as a static file: /osint-framework-2/data/library.json, a list of
// [library id, name]. The search reads it, so a tool the tree does not hold is found in the library instead of nowhere.
import type { APIRoute } from 'astro';
import { unplaced } from '../../../lib/frameworkSource';

export const GET: APIRoute = () =>
  new Response(JSON.stringify(unplaced.map((t) => [t.id, t.name])), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
