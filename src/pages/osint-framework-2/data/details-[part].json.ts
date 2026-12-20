// The frameworks' details, in small files: /osint-framework-2/data/details-<part>.json. A part is a family of
// techniques (the third level down from a field), or the field itself for the field and its top branches. Each file
// holds, by id, what the details panel shows of every item in that part; the tree file leaves it out, and a card
// loads only its own part's file.
import type { APIRoute, GetStaticPaths } from 'astro';
import { split } from '../../../lib/frameworkSource';

export const getStaticPaths: GetStaticPaths = () => Object.keys(split.details).map((part) => ({ params: { part } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(split.details[params.part!] ?? {}), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
