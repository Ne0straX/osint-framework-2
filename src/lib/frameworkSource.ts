// OSINT Framework 2.0 and its two sister frameworks: reads the hand-kept records and builds the trees. Build only (it
// imports JSON through Vite): the pages and their data files use it; the tests read the JSON themselves and call
// frameworkData directly.
import osint from '../data/osint-framework/nodes/osint.json';
import stego from '../data/osint-framework/nodes/stego.json';
import forensics from '../data/osint-framework/nodes/forensics.json';
import edges from '../data/osint-framework/edges.json';
import toolsMap from '../data/osint-framework/tools-map.json';
// the site's tool library, read and never changed: the frameworks link to its entries
import library from '../data/library/tools.json';
// the tools that contact the target directly: library ids, drawn grey (kept here, so the library stays the library's)
import activeTools from '../data/osint-framework/active-tools.json';
import greyTools from '../data/osint-framework/grey-tools.json';
import { FIELDS, addMoreIn, build, fieldTree, splitTree, toolsFile, unplacedTools, type Edge, type LibraryTool, type Technique, type ToolDetails, type ToolsMap, type TreeItem, type Unplaced } from './frameworkData';

export const techniques = [...osint, ...stego, ...forensics] as Technique[];
export const tree: TreeItem = build(techniques, edges as Edge[]);
/** The details each field's panel shows: one file per field. */
export const split = splitTree(tree);
/** Each framework's tree file, without the details: one per field. */
const whole: Record<string, TreeItem> = Object.fromEntries(
  FIELDS.map((f) => [f, fieldTree(tree, f, toolsMap as ToolsMap, library as LibraryTool[], activeTools as string[], greyTools as string[])]),
);
/** The tools of the library that are not in the tree: their names only. A copy of the site whose library holds just the tools in
 *  the tree lists the others in src/data/library/more.json. */
const listed = Object.values(import.meta.glob<Unplaced[]>('../data/library/more.json', { eager: true, import: 'default' })).flat();
export const unplaced: Unplaced[] = [...unplacedTools(toolsMap as ToolsMap, library as LibraryTool[]), ...listed];
for (const f of FIELDS) addMoreIn(whole[f], toolsMap as ToolsMap, library as LibraryTool[], unplaced);
export const fieldTrees: Record<string, TreeItem> = Object.fromEntries(FIELDS.map((f) => [f, splitTree(whole[f]).tree]));
/** Each framework's tools file: the library's text for the tools placed in it. Frameworks with no tools have none. */
export const toolFiles: Record<string, Record<string, ToolDetails>> = Object.fromEntries(
  FIELDS.map((f) => [f, toolsFile(whole[f], library as LibraryTool[])]).filter(([, t]) => Object.keys(t as object).length),
);
