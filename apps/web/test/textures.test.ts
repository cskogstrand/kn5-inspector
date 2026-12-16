import { scene } from '@kn5-inspector/test-fixtures';
import { expect, test } from 'vitest';
import { textureSource } from '../src/textures.ts';

test('a file that changed on disk is one problem, not one for each texture', async () => {
  const built = scene().texture('a.dds').texture('b.dds')
    .material('a', { samplers: [{ name: 'txDiffuse', slot: 0, texture: 'a.dds' }] }).material('b', { samplers: [{ name: 'txDiffuse', slot: 0, texture: 'b.dds' }] }).build();
  const stale = { slice: () => stale, arrayBuffer: () => Promise.reject(new DOMException('x', 'NotReadableError')) } as unknown as Blob;
  const problems = new Set<string>();
  const load = textureSource(new Map([['t.kn5', stale]]), new Map([['t.kn5', built]]), true, (problem) => problems.add(problem));
  for (const material of built.materials) expect(await load(material, 't.kn5')).toBeUndefined();
  expect([...problems]).toEqual(['t.kn5 has changed on disk since it was opened, so its other textures cannot be read. Reload.']);
});
