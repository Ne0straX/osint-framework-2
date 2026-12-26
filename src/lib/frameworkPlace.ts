// Where the reader was inside each branch of the tree, so that a branch closed and opened again comes back with the
// tool or technique they had open in it, not only with its names.

/** a node of the tree, as far as this file needs it: `children` is there only while its branch is open */
export interface Spot<T> { parent: T | null; children?: T[] | undefined }

export interface PlaceKeeper<T> {
  /** what the panel shows now; null when the reader has put the details away, which forgets what they were on */
  read(d: T | null): void;
  /** what to show for a branch that has just been opened: what was last read inside it, or the branch itself */
  within(branch: T): T;
  clear(): void;
}

export function keepPlaces<T extends Spot<T>>(): PlaceKeeper<T> {
  const last = new Map<T, T>();
  let now: T | null = null;
  return {
    read(d) {
      if (!d) for (const [branch, was] of last) if (was === now) last.delete(branch);
      now = d;
      if (!d) return;
      // an open branch's own details, read after a tool in it, are what the reader is on now; a branch still closed is
      // only shown in place of what it holds, so it keeps its place
      if (d.children) last.delete(d);
      for (let up = d.parent; up; up = up.parent) last.set(up, d);
    },
    within(branch) {
      const was = last.get(branch);
      if (!was) return branch;
      // a branch further in may be closed still: then it is that one, which is in view, and it remembers in its turn
      let seen = was;
      for (let d: T | null = was; d && d !== branch; d = d.parent) if (!d.children) seen = d;
      return seen;
    },
    clear() { last.clear(); now = null; },
  };
}
