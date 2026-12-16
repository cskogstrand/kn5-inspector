import type { Finding } from '@kn5-inspector/validator';
import type { TrackInput } from './input.ts';
import type { Row } from './rows.ts';

/** A node in words. `nodeIndex` can be another one after an export, and a `Row` would keep the old track in memory. */
type NodeRef = { file: string; path: string; name: string; nth: number; of: number };

/** What was on screen, to put back when the same track is opened again. */
export type KeptView = {
  layoutId: string;
  /** False when nothing was shown, so there is no camera worth keeping. */
  hasCamera: boolean;
  selected: NodeRef[];
  hidden: NodeRef[];
  open: NodeRef[];
  revealed: NodeRef[];
  /** The one that was clicked last. */
  finding: Finding | undefined;
  /** The kn5 files that could be read. If one of them no longer can, the export is probably not done. */
  readable: ReadonlySet<string>;
  /** The state on disk of the files that stopped the last reload. */
  failed: Map<string, string>;
};

/** Without the root node: exporters can put a path or a date in its name. */
function pathOf(row: Row): string {
  return row.parent ? `${pathOf(row.parent)}\0${row.node.name}` : row.file;
}

function groupBy(rows: readonly Row[], keyOf: (row: Row) => string): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

export function remember(rows: readonly Row[], wanted: ReadonlySet<Row>): NodeRef[] {
  if (wanted.size === 0) return [];
  const byPath = groupBy(rows, pathOf);
  return rows.filter((row) => wanted.has(row)).map((row) => {
    const path = pathOf(row);
    const same = byPath.get(path) ?? [];
    return { file: row.file, path, name: row.node.name, nth: same.indexOf(row), of: same.length };
  });
}

/** The same nodes in `rows`. One that cannot be told from others with its name is left out. */
export function findAgain(rows: readonly Row[], refs: readonly NodeRef[]): Set<Row> {
  if (refs.length === 0) return new Set();
  const byPath = groupBy(rows, pathOf);
  const nameKey = (file: string, name: string) => `${file}\0${name}`;
  const byName = groupBy(rows.filter((row) => row.parent), (row) => nameKey(row.file, row.node.name));
  return new Set(refs.flatMap(({ file, path, name, nth, of }) => {
    const same = byPath.get(path) ?? [];
    if (same.length === of) return same[nth] ?? [];
    const named = byName.get(nameKey(file, name)) ?? [];
    return named.length === 1 ? named : [];
  }));
}

/** Loose files have no folder name to go by, so they must be the same ones. */
export function isSameTrack(a: TrackInput, b: TrackInput): boolean {
  const names = ({ files }: TrackInput) => files.map(({ path }) => path).sort().join('\0');
  return a.name === b.name && a.isFolder === b.isFolder && (a.isFolder || names(a) === names(b));
}
