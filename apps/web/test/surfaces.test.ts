import { scene } from '@kn5-inspector/test-fixtures';
import { BUILT_IN_SURFACES } from '@kn5-inspector/track-folder';
import { expect, test } from 'vitest';
import { buildRows, isShown, type Filter } from '../src/rows.ts';
import { describeOff, describeSurface, onlyKind, rowsOfKinds, surfaceKind, surfaceLegend, toggleGroup, toggleOnly, type SurfaceKind } from '../src/surfaces.ts';

const surface = (key: string, isPitlane = false) => ({ key, isValidTrack: true, isPitlane });
const surfaces = [...BUILT_IN_SURFACES, surface('BOXES', true), surface('PIT'), surface('GRAVEL')];
const flags = { castShadows: true, visible: false, transparent: false };
const names = ['1ROAD', '1GRASS', '1KERB', '1SAND', '1WALL', '1BOXES', '1PIT', '1GRAVEL', '1FOO', '1SAND_ROAD', 'ROAD'];
const builder = scene().material('m');
for (const name of names) builder.mesh(name);
const rows = buildRows([{ file: 'a' }], new Map([['a', builder.mesh('1WALL_x', { flags }).mesh('TREE', { flags }).skinned('1ROAD_flag').build()]]));
const node = (name: string) => {
  const row = rows.find(({ label }) => label === name);
  if (!row) throw new Error(name);
  return row.node;
};

test('the kind follows the matched surface, and the pit lane its flag and not its name', () => {
  expect(names.map((name) => surfaceKind(node(name), surfaces))).toEqual(
    ['road', 'grass', 'kerb', 'sand', 'wall', 'pit', 'custom', 'custom', 'unknown', 'unknown', 'none']);
  expect(surfaceKind(node('1ROAD_flag'), surfaces)).toBe('none');
  // The same mesh in a layout with other surfaces.
  expect(surfaceKind(node('1GRAVEL'), BUILT_IN_SURFACES)).toBe('unknown');
});

test('says the surface in words', () => {
  expect(['1ROAD', '1BOXES', '1GRAVEL', '1FOO', '1SAND_ROAD', 'ROAD'].map((name) => describeSurface(node(name), surfaces))).toEqual([
    'ROAD', 'BOXES (pit lane)', 'GRAVEL (custom)', 'the name has no known key', 'unclear, the name has several keys: ROAD, SAND', 'none, this mesh has no physics',
  ]);
});

test('the legend counts every kind, and names the keys of those that stand for several', () => {
  const legend = Object.fromEntries(surfaceLegend(rows, surfaces).map(({ kind, ...line }) => [kind, line]));
  expect(legend).toMatchObject({
    wall: { count: 2, undrawn: 1, keys: [] }, pit: { count: 1, keys: ['BOXES'] }, custom: { count: 2, keys: ['PIT', 'GRAVEL'] }, none: { count: 3, undrawn: 1 },
  });
  expect(surfaceLegend([], surfaces)).toHaveLength(9);
});

test('physics that is invisible in game can be shown without the rest that is', () => {
  const filter: Filter = { ac: true, undrawn: false, physics: true, hidden: new Set(), surfaceOff: new Set(), revealed: new Set() };
  expect(rows.filter((row) => row.undrawn && isShown(row, filter)).map((row) => row.label)).toEqual(['1WALL_x']);
});

test('kinds that are switched off hide their meshes, unless a finding shows one', () => {
  const hiding = (...kinds: SurfaceKind[]) => rowsOfKinds(rows, surfaces, new Set(kinds));
  expect([...hiding('sand', 'pit')].map(({ label }) => label)).toEqual(['1SAND', '1BOXES']);
  expect(hiding('none').has(rows[0] as (typeof rows)[number])).toBe(false); // The file itself is no mesh.
  const all: Filter = { ac: true, undrawn: true, physics: false, hidden: new Set(), surfaceOff: hiding('sand'), revealed: new Set() };
  const sand = rows.find(({ label }) => label === '1SAND') as (typeof rows)[number];
  expect(isShown(sand, all)).toBe(false);
  expect(isShown(sand, { ...all, revealed: new Set([sand]) })).toBe(true);
});

test('one kind can be shown alone, and the same button brings the rest back', () => {
  const road = toggleOnly(new Set(['wall']), 'road');
  expect([onlyKind(road), road.size, describeOff(road)]).toEqual(['road', 8, 'Only ROAD is shown']);
  expect(onlyKind(toggleOnly(road, 'grass'))).toBe('grass');
  expect(toggleOnly(road, 'road').size).toBe(0);
  expect(describeOff(new Set())).toBeUndefined();
  expect(describeOff(new Set(['pit', 'grass']))).toBe('Hidden: GRASS, Pit lane');
});

test('Physical and Visual switch the kinds of the legend', () => {
  const physical = toggleGroup(new Set(), 'physical');
  expect([...rowsOfKinds(rows, surfaces, physical)].some(({ group }) => group !== 'physical')).toBe(false);
  expect([physical.size, physical.has('none')]).toEqual([8, false]);
  expect([...toggleGroup(physical, 'visual')]).toHaveLength(9);
  expect(toggleGroup(physical, 'physical').size).toBe(0);
  // With only some of it off, the first click brings it back.
  expect([...toggleGroup(new Set(['sand', 'none']), 'physical')]).toEqual(['none']);
  // AC objects have a switch of their own.
  const cone = buildRows([{ file: 'c' }], new Map([['c', scene().material('m').base('AC_POBJECT_0', undefined, (nodes) => nodes.mesh('1ROAD_x')).build()]]));
  expect(rowsOfKinds(cone, surfaces, physical).size).toBe(0);
});

test('one line says everything that is hidden', () => {
  const physical = toggleGroup(new Set(), 'physical');
  expect(describeOff(physical)).toBe('Hidden: Physical');
  expect(describeOff(new Set(['none', 'sand']), false, 1)).toBe('Hidden: SAND, Visual, AC objects, 1 object');
  expect(describeOff(new Set(), true, 3)).toBe('Hidden: 3 objects');
  expect(describeOff(toggleOnly(new Set(), 'road'), true, 2)).toBe('Only ROAD is shown. Also hidden: 2 objects');
});
