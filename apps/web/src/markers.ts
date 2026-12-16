import { isGate, isSpawn } from '@kn5-inspector/validator';
import type { Row } from './rows.ts';

export type SpawnKind = 'start' | 'pit' | 'hotlap';
export type Spawn = { row: Row; kind: SpawnKind };
/** A timing line. One side is missing when the track has only `_L` or `_R`. */
export type Gate = { name: string; left?: Row; right?: Row };

const kindOf = (name: string): SpawnKind => name.startsWith('AC_PIT') ? 'pit' : name.startsWith('AC_START') ? 'start' : 'hotlap';

export const findSpawns = (rows: readonly Row[]): Spawn[] =>
  rows.filter(({ node }) => node.kind === 'base' && isSpawn(node.name)).map((row) => ({ row, kind: kindOf(row.node.name) }));

export function findGates(rows: readonly Row[]): Gate[] {
  const gates = new Map<string, Gate>();
  for (const row of rows) {
    if (!isGate(row.node.name)) continue;
    const name = row.node.name.slice(0, -2);
    const gate = gates.get(name) ?? { name };
    // The game uses the first node with a name.
    gate[row.node.name.endsWith('L') ? 'left' : 'right'] ??= row;
    gates.set(name, gate);
  }
  return [...gates.values()];
}
