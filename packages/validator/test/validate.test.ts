import { expect, test } from 'vitest';
import { memoryFiles, scene } from '@kn5-inspector/test-fixtures';
import { readTrackFolder } from '@kn5-inspector/track-folder';
import { formatJson, formatMarkdown, placedRoot, validateFile, validateTrack } from '../src/index.ts';
import { castDown } from '../src/raycast.ts';
import { flatten } from '../src/scene.ts';
import { at, FILES, ground, objects, quad, validate } from './helpers.ts';

const ini = (...files: string[]) => files.map((file, i) => `[MODEL_${i}]\nFILE=${file}\n`).join('');
const inLayout = (id: string) => Object.fromEntries(Object.entries(FILES).map(([path, content]) =>
  [path.startsWith('ui/') ? path.replace('ui/', `ui/${id}/`) : `${id}/${path}`, content]));

test('a layout is one scene, and the same finding in several layouts is reported once', async () => {
  const report = await validate({
    ...FILES, ...inLayout('b'), ...inLayout('c'),
    'models.ini': ini('road.kn5', 'spawns.kn5'), 'models_b.ini': ini('road.kn5', 'spawns.kn5'), 'models_c.ini': ini('road.kn5', 'few.kn5'),
    'road.kn5': ground(scene()).mesh('1GRASS_road', quad(-5)).mesh('1ROAD_kids', quad(-5), (g) => g.mesh('kid')).write(),
    'spawns.kn5': objects(scene()).write(),
    'few.kn5': objects(scene(), ['AC_PIT_1']).write(),
  });
  expect(report.layouts).toEqual(['', 'b', 'c']);
  expect(report.findings.map(({ ruleId, file, nodePath, nodeIndex, layouts }) => ({ ruleId, file, nodePath, nodeIndex, layouts }))).toEqual([
    { ruleId: 'R04', layouts: ['c'] },
    { ruleId: 'R15', file: 'road.kn5', nodePath: 'root/1ROAD_kids', nodeIndex: 4, layouts: ['', 'b', 'c'] },
    { ruleId: 'R14', file: 'road.kn5', nodePath: 'root/1GRASS_road', nodeIndex: 3, layouts: ['', 'b', 'c'] },
    { ruleId: 'R02', layouts: ['c'] },
  ]);
});

test('POSITION and ROTATION from the models ini move the model', async () => {
  const moved = (placement: string) => validate({
    ...FILES, 'models.ini': `${ini('spawns.kn5', 'road.kn5')}${placement}`, 'spawns.kn5': objects(scene()).write(), 'road.kn5': ground(scene()).write(),
  }).then(({ findings }) => new Set(findings.map((finding) => finding.ruleId)));
  expect(await moved('POSITION=0,0.5,0\nROTATION=90,0,0')).toEqual(new Set());
  expect(await moved('POSITION=500,0,0')).toEqual(new Set(['R10']));
  expect(await moved('ROTATION=0,180,0')).toEqual(new Set(['R10']));
});

test('a placement replaces the translation of the root and turns it by heading, pitch, roll', () => {
  const { root } = scene().build();
  if (root.kind === 'base') root.transform = Float32Array.from(at(7, 7, 7));
  expect([...Array.from(placedRoot(root, undefined))].slice(12, 15)).toEqual([7, 7, 7]);
  const matrix = Array.from(placedRoot(root, { position: [1, 2, 3], rotation: [90, 0, 0] }), (value) => Math.round(value) + 0);
  expect(matrix).toEqual([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 2, 3, 1]);
});

test('a layout without any model skips the object rules instead of reporting everything as missing', async () => {
  const report = await validate({ ...FILES, 'models.ini': ini('gone.kn5') });
  expect(report.findings.map((finding) => finding.ruleId)).toEqual(['R20']);
  expect(report.skipped[0]?.ruleIds).toContain('R01');
});

test('a kn5 that could not be read stops only the rules that need it', async () => {
  const files = memoryFiles('track', {
    ...FILES, ...inLayout('b'), 'models.ini': ini('track.kn5'), 'models_b.ini': ini('track.kn5', 'cut.kn5'),
    'track.kn5': '', 'cut.kn5': '',
  });
  const track = await readTrackFolder(files);
  const scenes = new Map([['track.kn5', ground(objects(scene(), ['AC_PIT_1'])).mesh('1ROAD_kids', quad(-5), (g) => g.mesh('kid')).build()]]);
  expect(() => validateTrack(track, scenes)).toThrow('cut.kn5 was not parsed');
  const report = validateTrack(track, scenes, new Map([['cut.kn5', 'ended at byte 6']]));
  expect(report.layouts).toEqual(['', 'b']);
  expect(report.findings.map(({ ruleId, layouts }) => [ruleId, layouts])).toEqual([['R04', ['']], ['R15', ['', 'b']], ['R02', ['']]]);
  expect(report.skipped.map(({ ruleIds, reason }) => [ruleIds.includes('R15'), ruleIds.includes('R04'), reason])).toEqual([
    [true, false, '`cut.kn5` could not be read: `ended at byte 6`.'],
    [false, true, 'Layout `b` needs `cut.kn5`, which could not be read.'],
  ]);
});

test('a roof over a spawn is named in the finding, so a viewer can show both', async () => {
  const { findings } = await validate({ ...FILES, 'track.kn5': ground(objects(scene())).mesh('1WALL_roof', quad(5, 1)).write() });
  const [roof] = findings.filter(({ ruleId }) => ruleId === 'R10');
  expect(roof).toMatchObject({ nodePath: 'root/AC_PIT_0', related: { file: 'track.kn5', nodePath: 'root/1WALL_roof', nodeIndex: 12 } });
});

test('a single kn5 skips what needs the folder, and says so', () => {
  const report = validateFile('road.kn5', ground(scene()).mesh('1FOO').base('ac_pit_0').build());
  expect(report.findings.map((finding) => [finding.ruleId, finding.layouts])).toEqual([['R07', []]]);
  expect(report.skipped[0]?.ruleIds).toEqual(
    ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R08', 'R10', 'R11', 'R12', 'R13', 'R14', 'R20', 'R21', 'R22', 'R24']);
  expect(formatMarkdown(report)).toContain('Not checked: R01, R02');
});

test('formats findings as markdown and json', async () => {
  const report = await validate({
    ...FILES, ...inLayout('b'), 'models.ini': ini('track.kn5'), 'models_b.ini': ini('track.kn5', 'extra.kn5'),
    'track.kn5': ground(objects(scene())).write(), 'extra.kn5': scene().mesh('1BAD\n\u001b[31mname', { materialId: 0 }).material('m').write(),
  });
  const markdown = formatMarkdown(report);
  expect(markdown).toBe(`# track

Layouts: (main), b

0 errors, 1 warning, 0 info

## Warning

### R13 Physical mesh without a surface

Source: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md

The game is reported to use a default surface: full grip, and the car body passes through it. Keys here: \`WALL\`, \`ROAD\`, \`GRASS\`, \`KERB\`, \`SAND\`, \`PITLANE\`, \`GRAVEL\`.

- \`1BAD\\n\\u001b[31mname\` starts with a number but contains no surface key. [\`extra.kn5\`; b]
`);
  expect(JSON.parse(formatJson(report))).toMatchObject({
    target: 'track', layouts: ['', 'b'], counts: { error: 0, warning: 1, info: 0 }, findings: [{ ruleId: 'R13', file: 'extra.kn5', layouts: ['b'] }],
  });
});

test('raycasts are fast enough on 2.7 million triangles that all lie below every spawn', () => {
  const side = 180;
  const positions = Float32Array.from({ length: (side + 1) ** 2 * 3 }, (_, i) => {
    const vertex = Math.floor(i / 3);
    return [vertex % (side + 1) - side / 2, 0, Math.floor(vertex / (side + 1)) - side / 2][i % 3] ?? 0;
  });
  const indices = new Uint16Array(side * side * 6);
  for (let i = 0; i < side * side; i++) {
    const a = i + Math.floor(i / side);
    indices.set([a, a + side + 1, a + side + 2, a, a + side + 2, a + 1], i * 6);
  }
  const builder = scene();
  for (let i = 0; i < 42; i++) builder.mesh(`1ROAD_${i}`, { positions, indices });
  const meshes = flatten(builder.build().root, 'x').slice(1);
  const points = Array.from({ length: 75 }, (_, i): [number, number, number] => [i - 37.3, 1, i / 2]);
  const start = performance.now();
  const hits = castDown(points, meshes);
  const ms = performance.now() - start;
  console.log(`[kn5][test] ${points.length} rays against ${indices.length / 3 * 42} triangles: ${ms.toFixed(0)} ms`);
  expect(hits.every((hit) => hit?.y === 0)).toBe(true);
  expect(ms).toBeLessThan(5000);
});
