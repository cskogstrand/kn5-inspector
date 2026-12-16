import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { scene } from '@kn5-inspector/test-fixtures';

const main = join(import.meta.dirname, '../src/main.ts');
const run = (...args: string[]) => spawnSync(process.execPath, [main, ...args], { encoding: 'utf8' });

let dir: string;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'kn5-')); });
afterAll(() => { rmSync(dir, { recursive: true }); });

test('dump prints tree and materials without vertex arrays', () => {
  const file = join(dir, 'ok.kn5');
  writeFileSync(file, scene().texture('a.dds', Uint8Array.of(1, 2)).material('road')
    .base('group', undefined, (g) => g.mesh('1ROAD_main')).skinned('body').write());
  const { status, stdout, stderr } = run('dump', file);
  expect([status, stderr]).toEqual([0, '']);
  const dump = JSON.parse(stdout);
  expect(dump).toMatchObject({
    version: 5,
    textures: [{ name: 'a.dds', length: 2 }],
    materials: [{ name: 'road', shader: 'ksPerPixel' }],
    root: {
      kind: 'base',
      children: [
        { name: 'group', children: [{ kind: 'mesh', name: '1ROAD_main', vertexCount: 4, triangleCount: 2, renderable: true }] },
        { kind: 'skinned', name: 'body', vertexCount: 4, triangleCount: 2, bones: [{ name: 'BONE_0' }] },
      ],
    },
  });
  expect(dump.root.transform).toHaveLength(16);
  for (const key of ['positions', 'normals', 'uvs', 'tangents', 'indices', 'weights', 'boneIndices']) {
    expect(stdout).not.toContain(`"${key}"`);
  }
});

test('a broken file gives one readable line and exit code 1', () => {
  const file = join(dir, 'broken.kn5');
  writeFileSync(file, scene().mesh('1ROAD_main').write().subarray(0, 120));
  const { status, stdout, stderr } = run('dump', file);
  expect([status, stdout]).toEqual([1, '']);
  expect(stderr).toMatch(/^\[kn5\]\[cli\] .*broken\.kn5: .* at byte \d+ while reading node root\/.*\n$/);
  expect(run('dump', join(dir, 'missing.kn5'))).toMatchObject({ status: 1, stdout: '' });
});

test('wrong usage gives exit code 2', () => {
  expect(run()).toMatchObject({ status: 2, stdout: '' });
  expect(run('dump')).toMatchObject({ status: 2, stdout: '' });
});
