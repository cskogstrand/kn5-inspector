import type { Finding, Report } from '@kn5-inspector/validator';
import { expect, test } from 'vitest';
import { compare, describeChange, isAsComplete, type Check } from '../src/compare.ts';

type Change = Partial<Finding> & { name?: string; parents?: string[] };
let index = 0;
const finding = ({ name, parents = [], ...change }: Change = {}): Finding => ({
  ruleId: 'R14', severity: 'warning', source: 's', file: 'a.kn5', layouts: ['', 'pit'], message: `\`${name ?? ''}\` is 1.${index} m off`,
  ...(name !== undefined && { nodeIndex: index++, object: { name, parents, position: [index, 0, 0] } }), ...change,
});
const check = (findings: Finding[], { files = ['a.kn5', 'b.kn5'], layouts = ['', 'pit'], skipped = [], stamp = String(index++) }:
{ files?: string[]; layouts?: string[]; skipped?: Report['skipped']; stamp?: string } = {}): Check => ({
  report: { target: 't', layouts, findings, skipped }, checked: { time: new Date(2026, 0, 1, 12, 40), files: files.map((path) => ({ path, size: 1 })) },
  stamps: new Map(files.map((path) => [path, stamp])),
});
/** What was fixed and what is new by name, then the counts of unchanged, unknown and unseen. */
const result = (before: Check, now: Check) => {
  const { fixed, fresh, unchanged, unknown, unseen } = compare(before, now);
  const names = (list: Iterable<Finding>) => [...list].map(({ object, message }) => object?.name ?? message);
  return [names(fixed), names(fresh), unchanged, unknown.length, unseen];
};

test('fixed, new and unchanged, whatever the node numbers and measurements are now', () => {
  expect(result(check([finding({ name: 'A' }), finding({ name: 'B' })]), check([finding({ name: 'C' }), finding({ name: 'B' })]))).toEqual([['A'], ['C'], 1, 0, 0]);
  // Another rule, file or layout is another finding.
  for (const change of [{ ruleId: 'R15' }, { file: 'b.kn5' }, { layouts: ['pit'] }]) {
    expect(result(check([finding({ name: 'A' })]), check([finding({ name: 'A', ...change })]))).toEqual([['A'], ['A'], 0, 0, 0]);
  }
});

test('a renamed object is one fixed and one new, a moved one is the same', () => {
  expect(result(check([finding({ name: 'A' })]), check([finding({ name: 'A2' })]))).toEqual([['A'], ['A2'], 0, 0, 0]);
  expect(result(check([finding({ name: 'A', parents: ['x'] })]), check([finding({ name: 'A', parents: ['y'] })]))).toEqual([[], [], 1, 0, 0]);
  // With two of that name nobody can tell which one moved.
  expect(result(check([finding({ name: 'A', parents: ['x'] }), finding({ name: 'A', parents: ['y'] })]),
    check([finding({ name: 'A', parents: ['z'] }), finding({ name: 'A', parents: ['w'] })]))).toEqual([['A', 'A'], ['A', 'A'], 0, 0, 0]);
});

test('objects with the same name and path are counted one by one', () => {
  const same = (count: number) => check(Array.from({ length: count }, () => finding({ name: 'A' })));
  expect(result(same(2), same(1))).toEqual([['A'], [], 1, 0, 0]);
  expect(result(same(2), same(3))).toEqual([[], ['A'], 2, 0, 0]);
  expect(result(same(2), same(2))).toEqual([[], [], 2, 0, 0]);
});

test('another roof over the same spawn is the same finding', () => {
  const under = (name: string) => finding({ name: 'AC_PIT_0', related: { file: 'a.kn5', nodePath: '', nodeIndex: 1, object: { name, parents: [], position: [0, 0, 0] } } });
  expect(result(check([under('roof')]), check([under('roof.001')]))).toEqual([[], [], 1, 0, 0]);
});

test('without an object the names in the message say what it is about', () => {
  const about = (message: string) => check([finding({ message })]);
  expect(result(about('Texture `a` is not here. Used by `m`.'), about('Texture `b` is not here. Used by `m`.'))[2]).toBe(0);
  expect(result(about('3 unused: `a`, `b`, `c`.'), about('2 unused: `b`, `c`.'))).toEqual([[], [], 1, 0, 0]);
  expect(result(about('There are 4 gates.'), about('There are 5 gates.'))).toEqual([[], [], 1, 0, 0]);
});

test('what could not be checked is not fixed', () => {
  const before = check([finding({ name: 'A' }), finding({ name: 'B', file: 'b.kn5' })]);
  const unreadable = { ruleIds: ['R14'], reason: '`b.kn5` could not be read: `damaged`.' };
  expect(result(before, check([], { skipped: [unreadable] }))).toEqual([['A'], [], 0, 1, 0]);
  expect(result(before, check([], { skipped: [{ ruleIds: ['R14'], reason: 'They need the folder.' }] }))).toEqual([[], [], 0, 2, 0]);
  expect(result(before, check([], { skipped: [{ ruleIds: ['R14'], reason: 'Layout `pit` needs `c.kn5`.' }] }))).toEqual([[], [], 0, 2, 0]);
  // It is still there in the layout that could be checked.
  expect(result(check([finding({ name: 'A' })]), check([finding({ name: 'A', layouts: [''] })], { skipped: [{ ruleIds: ['R14'], reason: 'Layout `pit` needs `c.kn5`.' }] })))
    .toEqual([[], [], 1, 0, 0]);
  // Another rule was skipped.
  expect(result(before, check([], { skipped: [{ ...unreadable, ruleIds: ['R01'] }] }))[3]).toBe(0);
  // A file that is gone, with its objects.
  expect(result(before, check([], { files: ['a.kn5'] }))).toEqual([['A'], [], 0, 1, 0]);
  // And the other way: nobody looked at it then.
  expect(result(check([], { skipped: [unreadable] }), before)).toEqual([[], ['A'], 0, 0, 1]);
});

test('a layout that is added or removed does not make the rest new', () => {
  const inAll = (layouts: string[]) => check([finding({ name: 'A', layouts })], { layouts });
  expect(result(inAll(['', 'pit']), inAll(['', 'pit', 'x']))).toEqual([[], [], 1, 0, 0]);
  expect(result(inAll(['', 'pit']), inAll(['']))).toEqual([[], [], 1, 0, 0]);
  expect(result(check([finding({ name: 'A', layouts: ['pit'] })]), check([], { layouts: [''] }))).toEqual([[], [], 0, 1, 0]);
});

test('in words, and which check to compare with next time', () => {
  const before = check([finding({ name: 'A' }), finding({ name: 'B' })], { stamp: 's' });
  expect(describeChange(compare(before, check([finding({ name: 'B' })])))).toBe('Since 12:40: 1 fixed, 0 new, 1 unchanged.');
  expect(describeChange(compare(before, before))).toBe('The files have not changed since 12:40.');
  const broken = check([], { skipped: [{ ruleIds: ['R14'], reason: 'x' }] });
  expect(describeChange(compare(before, broken))).toBe('Since 12:40: 0 fixed, 0 new, 0 unchanged. 2 could not be checked again.');
  expect([isAsComplete(undefined, broken), isAsComplete(before, broken), isAsComplete(broken, before)]).toEqual([true, false, true]);
});
