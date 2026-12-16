import { expect, test } from 'vitest';
import { memoryFiles } from '@kn5-inspector/test-fixtures';
import { readTrackFolder } from '../src/index.ts';

const read = (contents: Record<string, string>, name = 'track') => readTrackFolder(memoryFiles(name, contents));
const model = (n: number, file: string, rest = '') => `[MODEL_${n}]\nFILE=${file}\n${rest}\n`;

test('a folder without layouts or models.ini falls back to <folder>.kn5', async () => {
  const track = await read({ 'Track.kn5': '', 'ui/ui_track.json': '{"pitboxes":"25"}' });
  expect(track.layouts).toHaveLength(1);
  expect(track.layouts[0]).toMatchObject({
    id: '', models: [{ file: 'track.kn5', path: 'Track.kn5' }], pitboxes: 25,
    missing: ['data/surfaces.ini', 'map.png', 'ui/preview.png', 'ui/outline.png'],
  });
  expect(track.layouts[0]?.models[0]).not.toHaveProperty('placement');
});

test('finds layouts by ui_track.json and reads each one from its own files', async () => {
  const track = await read({
    'models.ini': model(0, 'a.kn5', 'POSITION=1,2,3\nROTATION=90,0,0') + model(1, 'gone.kn5') + model(3, 'after_gap.kn5'),
    'models_b.ini': model(0, 'sub\\B.KN5'),
    'a.kn5': '', 'sub/b.kn5': '', 'spare.kn5': '', 'extension/tree.kn5': '',
    'ui/ui_track.json': '{"pitboxes": 2}', 'ui/b/ui_track.json': '{}', 'ui/c/UI_track.json': '{}', 'ui/d/preview.png': '',
    'data/surfaces.ini': '[SURFACE_0]\nKEY=PITS\nIS_VALID_TRACK=1\nIS_PITLANE=1\n[SURFACE_1]\nKEY=ROAD\nIS_VALID_TRACK=0',
    'b/data/audio_sources.ini': '[AUDIO_0]\nNODE=AC_SPEAKER',
  });
  expect(track.layouts.map((layout) => layout.id)).toEqual(['', 'b', 'c']);
  const [main, b, c] = track.layouts;
  expect(main?.models).toEqual([
    { file: 'a.kn5', path: 'a.kn5', placement: { position: [1, 2, 3], rotation: [90, 0, 0] } },
    { file: 'gone.kn5', placement: { position: [0, 0, 0], rotation: [0, 0, 0] } },
  ]);
  expect(main?.surfaces).toContainEqual({ key: 'PITS', isValidTrack: true, isPitlane: true });
  expect(main?.surfaces.filter((s) => s.key === 'ROAD')).toEqual([{ key: 'ROAD', isValidTrack: false, isPitlane: false }]);
  // No fallback from b/data to data: only the built-in keys.
  expect(b?.surfaces.map((s) => s.key).sort()).toEqual(['GRASS', 'KERB', 'ROAD', 'SAND', 'WALL']);
  expect(b?.models[0]?.path).toBe('sub/b.kn5');
  expect(c).toMatchObject({ models: [] });
  expect(c?.missing).toContain('models_c.ini');
  expect([...track.audioNodes]).toEqual(['AC_SPEAKER']);
  expect(track.unusedKn5).toEqual(['spare.kn5']);
});

test('files named by any models ini or a dynamic object count as used', async () => {
  const track = await read({
    'models.ini': `${model(0, 'a.kn5')}[DYNAMIC_OBJECT_0]\nFILE=balloon.kn5`, 'models_x.ini': model(0, 'x.kn5'),
    'a.kn5': '', 'x.kn5': '', 'balloon.kn5': '', 'ui/ui_track.json': '{}',
  });
  expect(track.unusedKn5).toEqual([]);
  expect(track.unlistedLayouts).toEqual(['x']);
});

test('broken json and ini are recorded, not thrown', async () => {
  const broken = await read({ 'models.ini': 'garbage', 'data/surfaces.ini': '\u0000[[[', 'ui/ui_track.json': '{"pitboxes": 2' });
  expect(broken.layouts[0]).toMatchObject({ models: [], uiError: expect.stringMatching(/JSON/) });
  expect(broken.layouts[0]?.surfaces).toHaveLength(5);
  expect((await read({ 'ui/ui_track.json': 'null' })).layouts[0]?.uiError).toMatch(/not a JSON object/);
  const pitboxes = async (value: string) => (await read({ 'ui/ui_track.json': `\uFEFF{"pitboxes": ${value}}` })).layouts[0]?.pitboxes;
  expect(await Promise.all(['" 12 "', '"many"', '""', 'null', '-1', '[]'].map(pitboxes)))
    .toEqual([12, undefined, undefined, undefined, undefined, undefined]);
});

test('an empty surface key is ignored: it would match every name', async () => {
  const track = await read({ 'data/surfaces.ini': '[SURFACE_0]\nKEY=\n[SURFACE_1]\nKEY=GRAVEL' });
  expect(track.layouts[0]?.surfaces.map((s) => s.key)).toEqual(['WALL', 'ROAD', 'GRASS', 'KERB', 'SAND', 'GRAVEL']);
});
