import type { Kn5Node } from '@kn5-inspector/kn5-parser';
import type { Model, Vec3 } from '@kn5-inspector/track-folder';
import type { FoundObject } from './types.ts';

export type SceneNode = {
  node: Kn5Node;
  file: string;
  path: string;
  index: number;
  /** Row-major for row vectors, like the file. For a mesh: the matrix of its parents. */
  world: ArrayLike<number>;
  /** Some node above it has a name starting with `AC_`. */
  belowAc: boolean;
};

/** Lists a kn5's nodes in file order. `rootMatrix` replaces the root's own matrix. */
export function flatten(root: Kn5Node, file: string, rootMatrix?: ArrayLike<number>): SceneNode[] {
  const nodes: SceneNode[] = [];
  const visit = (node: Kn5Node, parentPath: string, parentWorld: ArrayLike<number> | undefined, belowAc: boolean) => {
    const own = parentWorld === undefined && rootMatrix ? rootMatrix : node.kind === 'base' ? node.transform : IDENTITY;
    const world = parentWorld === undefined ? own : node.kind === 'base' ? multiply(own, parentWorld) : parentWorld;
    const path = parentPath + node.name;
    nodes.push({ node, file, path, index: nodes.length, world, belowAc });
    for (const child of node.children) visit(child, `${path}/`, world, belowAc || node.name.startsWith('AC_'));
  };
  visit(root, '', undefined, false);
  return nodes;
}

/** Describes the nodes with these numbers in file order. */
export function objectsAt(root: Kn5Node, indexes: ReadonlySet<number>): Map<number, FoundObject> {
  const found = new Map<number, FoundObject>();
  const nodes = flatten(root, '');
  let next = 0;
  const visit = (node: Kn5Node, parents: string[]) => {
    const index = next++;
    if (indexes.has(index)) found.set(index, { name: node.name, parents: parents.slice(1), position: positionOf(nodes[index] as SceneNode) });
    for (const child of node.children) visit(child, [...parents, node.name]);
  };
  visit(root, []);
  return found;
}

function positionOf({ node, world }: SceneNode): Vec3 {
  if (node.kind === 'base') return translation(world);
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < node.positions.length; i += 3) {
    const [x, y, z] = [at(node.positions, i), at(node.positions, i + 1), at(node.positions, i + 2)];
    for (const axis of [0, 1, 2] as const) {
      const value = x * at(world, axis) + y * at(world, 4 + axis) + z * at(world, 8 + axis) + at(world, 12 + axis);
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  return [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
}

/**
 * The root matrix of a model placed by a models ini: ROTATION is applied before the root's own matrix and POSITION
 * replaces its translation.
 * https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/loader.rs
 */
export function placedRoot(root: Kn5Node, placement: Model['placement']): ArrayLike<number> {
  const own = root.kind === 'base' ? root.transform : IDENTITY;
  if (!placement) return own;
  const matrix = Array.from(placement.rotation.some((angle) => angle !== 0)
    ? multiply(rotation(placement.rotation), own) : own);
  matrix.splice(12, 3, ...placement.position);
  return matrix;
}

export const IDENTITY: ArrayLike<number> = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Heading, pitch and roll in degrees. Same as three.js' `Euler(-pitch, -heading, -roll, 'YXZ')`. */
function rotation([heading, pitch, roll]: Vec3): ArrayLike<number> {
  const [h, p, r] = [heading, pitch, roll].map((degrees) => -degrees * Math.PI / 180) as Vec3;
  const aboutY = [Math.cos(h), 0, -Math.sin(h), 0, 0, 1, 0, 0, Math.sin(h), 0, Math.cos(h), 0, 0, 0, 0, 1];
  const aboutX = [1, 0, 0, 0, 0, Math.cos(p), Math.sin(p), 0, 0, -Math.sin(p), Math.cos(p), 0, 0, 0, 0, 1];
  const aboutZ = [Math.cos(r), Math.sin(r), 0, 0, -Math.sin(r), Math.cos(r), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return multiply(multiply(aboutZ, aboutX), aboutY);
}

/** `a` is applied first. */
function multiply(a: ArrayLike<number>, b: ArrayLike<number>): ArrayLike<number> {
  return Float64Array.from({ length: 16 }, (_, i) => {
    const row = i - i % 4;
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += at(a, row + k) * at(b, k * 4 + i % 4);
    return sum;
  });
}

const at = (values: ArrayLike<number>, index: number) => values[index] ?? NaN;

export const translation = (matrix: ArrayLike<number>): Vec3 => [at(matrix, 12), at(matrix, 13), at(matrix, 14)];
/** Local +Y and +Z of a node. +Z is the driving direction of a spawn (docs/decisions.md). */
export const axisY = (matrix: ArrayLike<number>): Vec3 => [at(matrix, 4), at(matrix, 5), at(matrix, 6)];
export const axisZ = (matrix: ArrayLike<number>): Vec3 => [at(matrix, 8), at(matrix, 9), at(matrix, 10)];

/** Degrees between two directions. NaN when one has no length. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const cosine = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * 180 / Math.PI;
}
