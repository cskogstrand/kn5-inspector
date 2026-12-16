import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { scene } from '@kn5-inspector/test-fixtures';

const main = join(import.meta.dirname, '../src/main.ts');
const run = (...args: string[]) => spawnSync(process.execPath, [main, ...args], { encoding: 'utf8' });

let dir: string;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'kn5-')); });
afterAll(() => { rmSync(dir, { recursive: true }); });

const write = (path: string, content: string | Uint8Array) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), content);
  return join(dir, path);
};
const spawn = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1];
const track = (name: string) => {
  write(`${name}/ui/ui_track.json`, '{"pitboxes": "1"}');
  write(`${name}/models.ini`, '[MODEL_0]\nFILE=road.kn5\n[MODEL_1]\nFILE=objects.kn5\n');
  write(`${name}/road.kn5`, scene().material('road').mesh('1ROAD').write());
  write(`${name}/objects.kn5`, scene().base('AC_PIT_0', spawn).base('AC_START_0', spawn).base('AC_TIME_0_L').base('AC_TIME_0_R').write());
  return join(dir, name);
};

test('a track folder without errors gives exit code 0', () => {
  const { status, stdout, stderr } = run(track('good'));
  expect([status, stderr]).toEqual([0, '']);
  expect(stdout).toMatch(/^# good\n\n0 errors, 1 warning, 3 info\n/);
});

test('one error gives exit code 1, with --json too', () => {
  const path = track('bad');
  write('bad/ui/ui_track.json', '{"pitboxes": "9"}');
  expect(run(`${path}/`)).toMatchObject({ status: 1, stdout: expect.stringContaining('### R04') });
  const { status, stdout } = run('--json', path);
  expect(status).toBe(1);
  expect(JSON.parse(stdout)).toMatchObject({ target: 'bad', layouts: [''], counts: { error: 1 }, findings: [{ ruleId: 'R04', severity: 'error', layouts: [''] }, {}, {}, {}, {}] });
});

test('a single kn5 says which rules were skipped', () => {
  const file = write('single.kn5', scene().material('road').mesh('1ROAD').write());
  const { status, stdout } = run(file);
  expect(status).toBe(0);
  expect(stdout).toContain('Not checked: R01, ');
});

test('--agent names the files and the rules, but no path on this computer', () => {
  const path = track('agent');
  const { status, stdout } = run(path, '--agent');
  expect(status).toBe(0);
  expect(stdout).toMatch(/^# Track check: `agent`\n/);
  expect(stdout).toMatch(/`road\.kn5`, [\d,]+ bytes\n- File: `objects\.kn5`/);
  expect(stdout).not.toContain(dir);
  expect(run(join(path, 'road.kn5'), '--agent').stdout).toContain('PATH_TO_KN5_FILE --agent');
});

test('unreadable input and wrong usage give exit code 2 and nothing on stdout', () => {
  const path = track('broken');
  write('broken/objects.kn5', 'sc6969');
  expect(run(path)).toMatchObject({ status: 2, stdout: '', stderr: expect.stringMatching(/^\[kn5\]\[cli\] .*objects\.kn5: .* at byte 6 .*\n$/) });
  expect(run(join(dir, 'nowhere'))).toMatchObject({ status: 2, stdout: '' });
  for (const args of [['dump'], ['a', 'b'], ['--nope', path], ['dump', 'a', '--json'], ['dump', 'a', '--agent'], ['--json', '--agent', path]]) {
    expect(run(...args)).toMatchObject({ status: 2, stdout: '', stderr: expect.stringContaining('Usage:') });
  }
});

const local = process.env['KN5_LOCAL_TRACK'];

test.skipIf(!local)('checks the local track', () => {
  const { status, stdout, stderr } = run(local ?? '', '--json');
  expect([stderr, status === 0 || status === 1]).toEqual(['', true]);
  const { layouts, counts } = JSON.parse(stdout);
  console.log('[kn5][test] local track', JSON.stringify({ layouts, counts }));
}, 60_000);
