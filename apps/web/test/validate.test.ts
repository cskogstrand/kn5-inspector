import { scene, type SceneBuilder } from '@kn5-inspector/test-fixtures';
import { validateFile } from '@kn5-inspector/validator';
import { expect, test } from 'vitest';
import { openTrack } from '../src/load.ts';
import { validateOpened } from '../src/validate.ts';

const check = async (scenes: Record<string, SceneBuilder | string>) => {
  const paths = Object.keys(scenes);
  const track = await openTrack({ name: `${paths.length} files`, isFolder: false, files: paths.map((path) => ({ path, file: new File([], path) })) });
  const built = new Map(Object.entries(scenes).flatMap(([path, item]) => typeof item === 'string' ? [] : [[path, item.build()] as const]));
  const unreadable = new Map(Object.entries(scenes).flatMap(([path, item]) => typeof item === 'string' ? [[path, item] as const] : []));
  return validateOpened(false, track, built, unreadable);
};
const typo = () => scene().base('ac_pit_0');

test('one loose kn5 gives the same report as the command line', async () => {
  expect(await check({ 'a.kn5': typo() })).toEqual(validateFile('a.kn5', typo().build()));
});

test('several loose kn5 are checked one by one, in the order of the report', async () => {
  const report = await check({ 'a.kn5': scene().material('unused'), 'b.kn5': typo(), 'c.kn5': 'ended at byte 6' });
  expect(report.target).toBe('3 files');
  expect(report.findings.map(({ ruleId, file, layouts }) => [ruleId, file, layouts])).toEqual([['R07', 'b.kn5', []], ['R18', 'a.kn5', []]]);
  expect(report.skipped).toHaveLength(2);
  expect(report.skipped[1]?.reason).toBe('`c.kn5` could not be read: `ended at byte 6`.');
});
