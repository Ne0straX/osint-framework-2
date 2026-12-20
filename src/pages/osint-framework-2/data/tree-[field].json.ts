// Each framework's tree, as a static file: /osint-framework-2/data/tree-<field>.json (osint, stego, forensics). Built
// from src/data/osint-framework by src/lib/frameworkData.ts. The details each panel shows are in details-<field>.json.
import type { APIRoute, GetStaticPaths } from 'astro';
import { fieldTrees } from '../../../lib/frameworkSource';

export const getStaticPaths: GetStaticPaths = () => Object.keys(fieldTrees).map((field) => ({ params: { field } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(fieldTrees[params.field!]), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
