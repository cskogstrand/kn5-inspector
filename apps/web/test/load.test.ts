import { scene } from '@kn5-inspector/test-fixtures';
import { expect, test } from 'vitest';
import { emptyScene, loadKn5, openTrack, splitForViewer } from '../src/load.ts';

const kn5 = () => scene().material('road').base('AC_PIT_0').mesh('1ROAD').skinned('FLAG').write();
const file = (bytes: Uint8Array) => new File([new Uint8Array(bytes)], 'x.kn5');

test('reads in steps, reports progress and parses', async () => {
  const bytes = kn5();
  const progress: number[] = [];
  const parsed = await loadKn5(file(bytes), (read) => progress.push(read), 100);
  expect(parsed.root.children.map((node) => node.name)).toEqual(['AC_PIT_0', '1ROAD', 'FLAG']);
  expect(progress.slice(0, 2)).toEqual([100, 200]);
  expect(progress.at(-1)).toBe(bytes.length);
});

test('a broken file gives the byte offset and the node', async () => {
  const bytes = kn5();
  await expect(loadKn5(file(bytes.subarray(0, bytes.length - 40)), () => undefined)).rejects.toThrow(/at byte \d+ while reading node root\/FLAG/);
});

test('the viewer takes normals and UVs, and the worker keeps what the validator reads', async () => {
  const parsed = await loadKn5(file(kn5()), () => undefined);
  const copy = structuredClone(parsed, { transfer: splitForViewer(parsed) });
  const [, kept] = parsed.root.children, [, sent, skinned] = copy.root.children;
  if (kept?.kind !== 'mesh' || sent?.kind !== 'mesh' || skinned?.kind !== 'skinned') throw new Error('wrong nodes');
  expect([sent.positions.length, sent.normals.length, sent.uvs.length, sent.indices.length]).toEqual([12, 12, 8, 6]);
  expect([kept.positions.length, kept.normals.length, kept.uvs.length, kept.indices.length]).toEqual([12, 0, 0, 6]);
  expect([sent.tangents.length, skinned.weights.length, skinned.boneIndices.length]).toEqual([0, 0, 0]);
});

test('a closed scene holds no geometry, and can be closed twice', async () => {
  const parsed = await loadKn5(file(kn5()), () => undefined);
  emptyScene(parsed);
  emptyScene(parsed);
  expect(parsed.root.children.map((node) => node.kind === 'base' ? undefined : [node.positions.length, node.normals.length, node.uvs.length, node.indices.length]))
    .toEqual([undefined, [0, 0, 0, 0], [0, 0, 0, 0]]);
});

const files = (contents: Record<string, string>) => Object.entries(contents).map(([path, text]) => ({ path, file: new File([text], path) }));

test('a folder is read with readTrackFolder', async () => {
  const contents = { 'models.ini': '[MODEL_0]\nFILE=a.kn5\n[MODEL_1]\nFILE=gone.kn5', 'a.kn5': '' };
  const track = await openTrack({ name: 'spa', isFolder: true, files: files(contents) });
  expect(track.layouts[0]?.models.map((model) => model.path)).toEqual(['a.kn5', undefined]);
  expect(track.layouts[0]?.missing).toContain('map.png');
});

test('loose kn5 files become one layout without missing files', async () => {
  const track = await openTrack({ name: '2 files', isFolder: false, files: files({ 'a.kn5': '', 'b.kn5': '' }) });
  expect(track.layouts).toMatchObject([{ id: '', missing: [], models: [{ path: 'a.kn5' }, { path: 'b.kn5' }] }]);
});
