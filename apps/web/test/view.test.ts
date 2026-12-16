import { scene, type SceneBuilder } from '@kn5-inspector/test-fixtures';
import { expect, test } from 'vitest';
import { buildRows } from '../src/rows.ts';
import { findAgain, isSameTrack, remember } from '../src/view.ts';

const rowsOf = (builder: SceneBuilder, root = 'root', file = 'a.kn5') => {
  const built = builder.build();
  built.root.name = root;
  return buildRows([{ file }], new Map([[file, built]]));
};
/** The places of what is found in `after` for the nodes called `name` in `before`. */
const again = (before: SceneBuilder, after: SceneBuilder, name: string) => {
  const rows = rowsOf(before, 'C:/old.fbx');
  return [...findAgain(rowsOf(after, 'C:/new.fbx'), remember(rows, new Set(rows.filter((row) => row.label === name))))].map(({ index }) => index);
};

test('finds nodes when others were added before them, whatever the root is called', () => {
  expect(again(scene().mesh('a').mesh('b'), scene().mesh('new').mesh('a').mesh('b'), 'b')).toEqual([3]);
  expect(again(scene().mesh('a'), scene().mesh('a'), 'a.kn5')).toEqual([0]);
});

test('the same name in two places is told apart by its path', () => {
  const build = () => scene().base('g', undefined, (g) => g.mesh('a')).mesh('a');
  const before = rowsOf(build());
  const found = findAgain(rowsOf(scene().mesh('a').base('g', undefined, (g) => g.mesh('a'))), remember(before, new Set(before.slice(2, 3))));
  expect([...found].map(({ index }) => index)).toEqual([3]);
});

test('several with the same path are told apart by their order, but not when their number changed', () => {
  const rows = rowsOf(scene().mesh('a').mesh('a'));
  const refs = remember(rows, new Set(rows.slice(2)));
  expect([...findAgain(rowsOf(scene().mesh('x').mesh('a').mesh('a')), refs)].map(({ index }) => index)).toEqual([3]);
  expect(findAgain(rowsOf(scene().mesh('a').mesh('a').mesh('a')), refs).size).toBe(0);
});

test('a node that moved to another parent is found by its name, and one that is gone is not', () => {
  expect(again(scene().mesh('a'), scene().base('g', undefined, (g) => g.mesh('a')), 'a')).toEqual([2]);
  expect(again(scene().mesh('a'), scene().mesh('b'), 'a')).toEqual([]);
});

test('a track is the same by folder name, or by its files when they are loose', () => {
  const input = (name: string, isFolder: boolean, ...paths: string[]) => ({ name, isFolder, files: paths.map((path) => ({ path, file: new File([], path) })) });
  expect(isSameTrack(input('t', true, 'a.kn5'), input('t', true, 'b.kn5'))).toBe(true);
  expect(isSameTrack(input('t', true), input('u', true))).toBe(false);
  expect(isSameTrack(input('2 files', false, 'a.kn5', 'b.kn5'), input('2 files', false, 'b.kn5', 'a.kn5'))).toBe(true);
  expect(isSameTrack(input('2 files', false, 'a.kn5', 'b.kn5'), input('2 files', false, 'a.kn5', 'c.kn5'))).toBe(false);
});
