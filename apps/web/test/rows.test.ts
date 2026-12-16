import { scene } from '@kn5-inspector/test-fixtures';
import { expect, test } from 'vitest';
import { buildRows, isShown, listRows, type Filter } from '../src/rows.ts';

const at = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const flags = { castShadows: true, visible: false, transparent: false };
const track = scene().material('asphalt')
  .base('holder', at(5), (nodes) => nodes.mesh('1ROAD_a').mesh('TREE_a'))
  .base('AC_POBJECT_0', at(0), (nodes) => nodes.mesh('1CONE'))
  .mesh('1WALL_x', { flags })
  .base('1ROAD_b', at(0))
  .build();
const rows = buildRows([{ file: 'a.kn5', placement: { position: [100, 0, 0], rotation: [0, 0, 0] } }, { file: 'b.kn5' }], new Map([['a.kn5', track], ['b.kn5', track]]));
const named = (name: string, file = 'a.kn5') => {
  const row = rows.find((candidate) => candidate.node.name === name && candidate.file === file);
  if (!row) throw new Error(name);
  return row;
};
const all: Filter = { physical: true, visual: true, ac: true, undrawn: true, physics: false, hidden: new Set(), surfaceOff: new Set(), revealed: new Set() };

test('rows follow file order, so index is the validator\'s nodeIndex', () => {
  expect(rows.slice(0, 5).map((row) => [row.index, row.depth, row.label])).toEqual([
    [0, 0, 'a.kn5'], [1, 1, 'holder'], [2, 2, '1ROAD_a'], [3, 2, 'TREE_a'], [4, 1, 'AC_POBJECT_0'],
  ]);
  expect(named('holder', 'b.kn5').index).toBe(1);
  expect(named('TREE_a').parent).toBe(named('holder'));
  expect(named('TREE_a').material?.name).toBe('asphalt');
});

test('the placement from models.ini moves the whole file', () => {
  expect(named('1ROAD_a').world[12]).toBe(105);
  expect(named('1ROAD_a', 'b.kn5').world[12]).toBe(5);
});

test('groups', () => {
  expect(['1ROAD_a', 'TREE_a', '1CONE', 'AC_POBJECT_0', 'holder'].map((name) => named(name).group)).toEqual(['physical', 'visual', 'ac', 'ac', undefined]);
});

test('hiding a node or a group hides what is below it', () => {
  const shown = (filter: Partial<Filter>) => ['1ROAD_a', 'TREE_a', '1CONE', '1WALL_x'].filter((name) => isShown(named(name), { ...all, ...filter }));
  expect(shown({})).toEqual(['1ROAD_a', 'TREE_a', '1CONE', '1WALL_x']);
  expect(shown({ hidden: new Set([named('holder')]) })).toEqual(['1CONE', '1WALL_x']);
  expect(shown({ physical: false })).toEqual(['TREE_a', '1CONE']);
  expect(shown({ undrawn: false })).toEqual(['1ROAD_a', 'TREE_a', '1CONE']);
});

test('the list shows open branches, or matches with everything above them', () => {
  const names = (open: string[], query: string) => listRows(rows, new Set(open.map((name) => named(name))), query).map((row) => row.label);
  expect(names([], '')).toEqual(['a.kn5', 'b.kn5']);
  expect(names(['root', 'holder'], '')).toEqual(['a.kn5', 'holder', '1ROAD_a', 'TREE_a', 'AC_POBJECT_0', '1WALL_x', '1ROAD_b', 'b.kn5']);
  expect(names([], ' tree')).toEqual(['a.kn5', 'holder', 'TREE_a', 'b.kn5', 'holder', 'TREE_a']);
});
