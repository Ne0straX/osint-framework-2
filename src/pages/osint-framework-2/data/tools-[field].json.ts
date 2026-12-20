// Each framework's tools, as a static file: /osint-framework-2/data/tools-<field>.json (only a framework with tools has
// one). Holds, by library id, the library's words for each tool placed in the framework: its description, what it
// does, its link and its two marks. The tree file leaves all of that out, so it stays small; a tool's panel loads this
// file the first time a tool is selected.
import type { APIRoute, GetStaticPaths } from 'astro';
import { toolFiles } from '../../../lib/frameworkSource';

export const getStaticPaths: GetStaticPaths = () => Object.keys(toolFiles).map((field) => ({ params: { field } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(toolFiles[params.field!]), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
