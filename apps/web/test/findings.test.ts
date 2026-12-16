import { scene } from '@kn5-inspector/test-fixtures';
import { RULES, type Finding } from '@kn5-inspector/validator';
import { expect, test } from 'vitest';
import { coverage, groupFindings, layoutFor, reveal, rowsFor, tabLabel } from '../src/findings.ts';
import { buildRows, isShown, type Filter } from '../src/rows.ts';

const finding = (change: Partial<Finding>): Finding => ({ ruleId: 'R14', severity: 'warning', message: 'm', source: 's', layouts: ['', 'b'], ...change });

const mesh = (name: string, change: Partial<Finding> = {}) => finding({ file: 'a.kn5', nodeIndex: 1, message: `\`${name}\` has no key.`, object: { name, parents: ['g'], position: [0, 0, 0] }, ...change });
const roof = (name: string) => ({ file: 's.kn5', nodePath: '', nodeIndex: 9, object: { name, parents: [], position: [0, 0, 0] as [number, number, number] } });

test('groups by severity, rule and problem, and says what is shared once', () => {
  const groups = groupFindings({
    layouts: ['', 'b'],
    findings: [
      finding({ ruleId: 'R01', severity: 'error', layouts: ['b'] }),
      ...Array.from({ length: 25 }, (_, i) => mesh(`AC_PIT_${i}`, { ruleId: 'R10', explanation: 'same', message: `\`roof\` is ${i} m above \`AC_PIT_${i}\`.`, layouts: ['b'], related: roof('roof') })),
      mesh('A'), mesh('B'), mesh('B', { object: { name: 'B', parents: ['h'], position: [0, 0, 0] } }), mesh('C', { file: 'b.kn5', message: '`C` has two keys.' }),
      mesh('D', { severity: 'info' }),
    ],
  });
  expect(groups.map(({ severity, count, rules }) => [severity, count, rules.map((rule) => [rule.ruleId, rule.count, rule.where, rule.problems.length])])).toEqual([
    ['error', 1, [['R01', 1, 'layout b', 1]]], ['warning', 29, [['R10', 25, 'a.kn5, layout b', 1], ['R14', 4, '', 2]]], ['info', 1, [['R14', 1, 'a.kn5, all layouts', 1]]],
  ]);
  const [r10, r14] = groups[1]?.rules ?? [];
  expect([r10?.title, r10?.explanation]).toEqual(['Roof over a spawn, or no ground below it', 'same']);
  // The numbers differ, so each finding keeps its own message.
  expect([r10?.problems[0]?.heading, r10?.problems[0]?.items[3]?.text]).toEqual(['`roof` causes all of these:', '`roof` is 3 m above `AC_PIT_3`.']);
  expect(r14?.problems.map(({ heading, where, items }) => [heading, where, items.map(({ text }) => text)])).toEqual([
    ['Each object below has no key.', 'a.kn5, all layouts', ['`A`', '`B` under `g`', '`B` under `h`']],
    [undefined, 'b.kn5, all layouts', ['`C` has two keys.']],
  ]);
  // A place is not worth saying when there is only one.
  expect(groupFindings({ layouts: [''], findings: [finding({ layouts: [''] })] })[0]?.rules[0]?.where).toBe('');
});

test('a finding keeps the layout on screen when it applies there', () => {
  expect(layoutFor(finding({}), 'b')).toBe('b');
  expect(layoutFor(finding({ layouts: ['x', 'y'] }), 'b')).toBe('x');
  expect(layoutFor(finding({ layouts: [] }), 'b')).toBe('b');
});

const flags = { castShadows: true, visible: false, transparent: false };
const rows = buildRows([{ file: 'a.kn5' }], new Map([['a.kn5', scene().material('m').base('AC_PIT_0').base('holder', undefined, (g) => g.mesh('1WALL_roof', { flags })).build()]]));

test('finds the node and the one it names', () => {
  const roof = finding({ file: 'a.kn5', nodeIndex: 1, related: { file: 'a.kn5', nodePath: '', nodeIndex: 3, object: { name: '1WALL_roof', parents: ['holder'], position: [0, 0, 0] } } });
  expect(rowsFor(roof, rows).map((row) => row.label)).toEqual(['AC_PIT_0', '1WALL_roof']);
  expect(rowsFor(finding({ file: 'a.kn5' }), rows)).toEqual([]);
  expect(rowsFor(finding({ file: 'b.kn5', nodeIndex: 1 }), rows)).toEqual([]);
});

test('what is jumped to is shown, whatever hides it, and nothing else is', () => {
  const [, , holder, roof] = rows;
  if (!holder || !roof) throw new Error('missing');
  const hiding: Filter = { ac: true, undrawn: false, physics: false, hidden: new Set([holder]), surfaceOff: new Set([roof]), revealed: new Set() };
  expect(isShown(roof, hiding)).toBe(false);
  expect(isShown(roof, reveal(hiding, [roof]))).toBe(true);
  expect(isShown(holder, reveal(hiding, [roof]))).toBe(false);
});

test('a file that was not checked never reads as a pass', () => {
  const all = RULES.map(({ id }) => id);
  const broken = { ruleIds: all, reason: 'x' }, some = { ruleIds: ['R01'], reason: 'y' };
  expect([coverage({ skipped: [] }, 1), coverage({ skipped: [some] }, 1), coverage({ skipped: [broken] }, 1)]).toEqual(['all', 'part', 'nothing']);
  // One of two loose files is broken, and the other was checked.
  expect(coverage({ skipped: [broken, some] }, 2)).toBe('part');
  expect([tabLabel(0, 'all'), tabLabel(0, 'part'), tabLabel(0, 'nothing')]).toEqual(['Findings (0)', 'Findings (0), incomplete', 'Findings: not checked']);
});
