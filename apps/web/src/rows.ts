import type { Kn5Material, Kn5Node, Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { Model } from '@kn5-inspector/track-folder';
import { flatten, isPhysical, placedRoot } from '@kn5-inspector/validator';

export type Group = 'physical' | 'visual' | 'ac';

/** A node in the tree and the scene. `file` and `index` are the validator's `file` and `nodeIndex`. */
export type Row = {
  node: Kn5Node;
  file: string;
  index: number;
  /** What the tree shows: the file name for a root. */
  label: string;
  depth: number;
  parent: Row | undefined;
  children: Row[];
  world: ArrayLike<number>;
  /** Absent for a base node that is not an AC object. */
  group: Group | undefined;
  /** The game never draws it: inactive, not visible or not renderable. */
  undrawn: boolean;
  material: Kn5Material | undefined;
};

export type Filter = {
  ac: boolean;
  undrawn: boolean;
  /** Also show undrawn meshes that have physics. */
  physics: boolean;
  hidden: ReadonlySet<Row>;
  /** Meshes of a surface that is switched off, in the legend or with Physical or Visual. */
  surfaceOff: ReadonlySet<Row>;
  /** Shown whatever the rest says. */
  revealed: ReadonlySet<Row>;
};

export const isMesh = (node: Kn5Node) => node.kind !== 'base';

/** All nodes of a layout in file order, parents before children. Models that were not parsed are left out. */
export function buildRows(models: readonly Pick<Model, 'file' | 'path' | 'placement'>[], scenes: ReadonlyMap<string, Kn5Scene>): Row[] {
  return models.flatMap(({ file, path = file, placement }) => {
    const scene = scenes.get(path);
    if (!scene) return [];
    const nodes = flatten(scene.root, path, placedRoot(scene.root, placement));
    const rows: Row[] = [];
    const visit = (node: Kn5Node, parent: Row | undefined) => {
      const index = rows.length;
      const { world, belowAc } = nodes[index] as (typeof nodes)[number];
      const row: Row = {
        node, file: path, index, parent, world, children: [],
        label: parent ? node.name : path,
        depth: parent ? parent.depth + 1 : 0,
        group: belowAc || node.name.startsWith('AC_') ? 'ac' : isPhysical(node) ? 'physical' : isMesh(node) ? 'visual' : undefined,
        undrawn: parent?.undrawn || !node.active || (node.kind !== 'base' && !node.flags.visible) || (node.kind === 'mesh' && !node.renderable),
        material: node.kind === 'base' ? undefined : scene.materials[node.materialId],
      };
      rows.push(row);
      parent?.children.push(row);
      for (const child of node.children) visit(child, row);
    };
    visit(scene.root, undefined);
    return rows;
  });
}

export function isShown(row: Row, filter: Filter): boolean {
  if (filter.revealed.has(row)) return true;
  if (filter.surfaceOff.has(row)) return false;
  if (row.group === 'ac' && !filter.ac) return false;
  if (row.undrawn && !filter.undrawn && !(filter.physics && isPhysical(row.node))) return false;
  for (let at: Row | undefined = row; at; at = at.parent) if (filter.hidden.has(at)) return false;
  return true;
}

/** The lines of the tree: open branches, or with a query every match and the nodes above it. */
export function listRows(rows: readonly Row[], open: ReadonlySet<Row>, query: string): Row[] {
  const wanted = query.trim().toLowerCase();
  const listed = new Set<Row>();
  if (wanted === '') {
    // Parents come first, so a listed and open parent is already known.
    for (const row of rows) if (!row.parent || (listed.has(row.parent) && open.has(row.parent))) listed.add(row);
    return [...listed];
  }
  for (const row of rows) {
    if (!row.label.toLowerCase().includes(wanted)) continue;
    for (let at: Row | undefined = row; at && !listed.has(at); at = at.parent) listed.add(at);
  }
  return rows.filter((row) => listed.has(row));
}
