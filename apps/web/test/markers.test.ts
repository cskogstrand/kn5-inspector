import { scene } from '@kn5-inspector/test-fixtures';
import { expect, test } from 'vitest';
import { findGates, findSpawns } from '../src/markers.ts';
import { buildRows } from '../src/rows.ts';

const rows = (build: ReturnType<typeof scene>) => buildRows([{ file: 'a.kn5' }], new Map([['a.kn5', build.build()]]));

test('spawns are base nodes with a known name', () => {
  const found = findSpawns(rows(scene().base('AC_START_0').base('AC_PIT_12').base('AC_HOTLAP_START_0').base('AC_PIT_01').mesh('AC_START_1')));
  expect(found.map(({ row, kind }) => [row.node.name, kind])).toEqual([['AC_START_0', 'start'], ['AC_PIT_12', 'pit'], ['AC_HOTLAP_START_0', 'hotlap']]);
});

test('gates join _L and _R, and keep one that has no partner', () => {
  const found = findGates(rows(scene().base('AC_TIME_0_R').base('AC_TIME_0_L').base('AC_AB_START_L').base('AC_TIME_x_L')));
  expect(found.map((gate) => [gate.name, gate.left?.node.name, gate.right?.node.name])).toEqual([
    ['AC_TIME_0', 'AC_TIME_0_L', 'AC_TIME_0_R'], ['AC_AB_START', 'AC_AB_START_L', undefined],
  ]);
});
