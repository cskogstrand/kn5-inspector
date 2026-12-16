import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parseKn5, type Kn5Node } from '../src/index.ts';

// Expected values come from fixtures/generate_blender_sample.py, not from our own writer.
const parsed = parseKn5(readFileSync(join(import.meta.dirname, '../../../fixtures/blender-sample.kn5')));
const flatten = (node: Kn5Node): Kn5Node[] => [node, ...node.children.flatMap(flatten)];
const nodes = flatten(parsed.root);

function find<K extends Kn5Node['kind']>(kind: K, name: string) {
  const node = nodes.find((candidate) => candidate.kind === kind && candidate.name === name);
  if (!node) throw new Error(`${name} not found`);
  return node as Extract<Kn5Node, { kind: K }>;
}

const rows = (values: Float32Array, size: number) =>
  Array.from({ length: values.length / size }, (_, i) => Array.from(values.subarray(i * size, (i + 1) * size)));

test('totals match the Blender scene', () => {
  expect(parsed).toMatchObject({ version: 5, trailingBytes: 0 });
  expect(parsed.materials.map((material) => material.name)).toEqual(['road', 'sign']);
  expect(parsed.textures.map((texture) => texture.name)).toEqual(['corners.png']);
  expect(Buffer.from(parsed.textures[0]?.data ?? []).subarray(1, 4).toString()).toBe('PNG');
  expect([find('mesh', '1ROAD_L').positions.length / 3, find('mesh', '1ROAD_L').indices.length / 3]).toEqual([6, 4]);
  expect([find('mesh', 'SIGN').positions.length / 3, find('mesh', 'SIGN').indices.length / 3]).toEqual([4, 2]);
});

test('the L shape is Blender (x, y, z) -> kn5 (x, z, -y), not mirrored', () => {
  const corners = rows(find('mesh', '1ROAD_L').positions, 3).map(([x = 0, y = 0, z = 0]) => [x + 0, y + 0, z + 0]);
  expect(corners.sort()).toEqual([[0, 0, 0], [6, 0, 0], [6, 0, -1], [1, 0, -1], [1, 0, -3], [0, 0, -3]].sort());
});

test('triangles are counter-clockwise seen from the front in a right-handed system', () => {
  const { positions, indices } = find('mesh', '1ROAD_L');
  const points = rows(positions, 3);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => points[indices[i + corner] ?? -1] ?? []) as [number[], number[], number[]];
    const normalY = ((b[2] ?? 0) - (a[2] ?? 0)) * ((c[0] ?? 0) - (a[0] ?? 0))
      - ((b[0] ?? 0) - (a[0] ?? 0)) * ((c[2] ?? 0) - (a[2] ?? 0));
    expect(normalY).toBeGreaterThan(0);
  }
});

test('AC_START_0 faces Blender +X along its local Z row', () => {
  const { transform } = find('base', 'AC_START_0');
  const expected = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 2, 1, -0.5, 1];
  transform.forEach((value, i) => { expect(value).toBeCloseTo(expected[i] ?? NaN, 6); });
});

test('V points down: the top of the sign is at -1, its bottom at 0', () => {
  const { positions, uvs } = find('mesh', 'SIGN');
  const heights = rows(positions, 3).map((point) => point[1]);
  expect(rows(uvs, 2).map((uv, i) => [heights[i], (uv[1] ?? 0) + 0]).sort()).toEqual([[1, 0], [1, 0], [2, -1], [2, -1]]);
});
