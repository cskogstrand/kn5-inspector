import { describe, expect, test } from 'vitest';
import { scene } from '@kn5-inspector/test-fixtures';
import { RULES } from '../src/index.ts';
import { at, backwards, FILES, ground, leaning, objects, quad, run, validate } from './helpers.ts';

const has = (...parts: string[]) => parts.map((part) => expect.stringContaining(part));
const AB = ['AC_AB_START_L', 'AC_AB_START_R', 'AC_AB_FINISH_L', 'AC_AB_FINISH_R'];
const CIRCUIT = ['AC_START_0', 'AC_START_1', 'AC_TIME_0_L', 'AC_TIME_0_R', 'AC_TIME_1_L', 'AC_TIME_1_R'];
const aToB = { skip: CIRCUIT, add: (b: ReturnType<typeof scene>) => AB.forEach((name) => b.base(name)) };

test('the registry has R01 to R24 once each', () => {
  expect(RULES.map((rule) => rule.id)).toEqual(Array.from({ length: 24 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`));
});

test('a healthy circuit triggers no rule at all', async () => {
  expect((await validate({ 'track.kn5': ground(objects(scene())).write(), ...FILES })).findings).toEqual([]);
});

test('a healthy A-to-B track triggers no rule either', async () => {
  for (const rule of RULES) expect([rule.id, await run(rule.id, aToB)]).toEqual([rule.id, []]);
});

describe('R01', () => {
  test('missing pits or gates is an error, missing starts a warning', async () => {
    expect(await run('R01', { skip: ['AC_PIT_0', 'AC_PIT_1'] })).toEqual(has('error: There is no `AC_PIT_0`'));
    expect(await run('R01', { skip: CIRCUIT.slice(2) })).toEqual(has('error: There are no timing gates'));
    expect(await run('R01', { skip: ['AC_START_0', 'AC_START_1', 'AC_HOTLAP_START_0'] }))
      .toEqual(has('warning: There is no `AC_START_0`', 'warning: There is no `AC_HOTLAP_START_0`'));
  });
  test('half an A-to-B set is an error', async () => {
    expect(await run('R01', { add: (b) => b.base('AC_AB_START_L').base('AC_AB_START_R') })).toEqual(has('error: There is an `AC_AB_START` gate but no'));
  });
});

test('R02: one start, pit or gate, or more than three gates', async () => {
  expect(await run('R02', { skip: ['AC_PIT_1', 'AC_TIME_1_L', 'AC_TIME_1_R'] })).toEqual(has('Missing: `AC_PIT_1`, `AC_TIME_1_L`, `AC_TIME_1_R`'));
  const gates = [2, 3].flatMap((n) => [`AC_TIME_${n}_L`, `AC_TIME_${n}_R`]);
  expect(await run('R02', { add: (b) => gates.forEach((name) => b.base(name)) })).toEqual(has('info: There are 4 timing gates'));
});

test('R03: gaps, a first number that is not 0, and leading zeros', async () => {
  expect(await run('R03', { add: (b) => b.base('AC_PIT_3').base('AC_PIT_4') })).toEqual(has('error: `AC_PIT_2` is missing'));
  expect(await run('R03', { skip: ['AC_PIT_0'] })).toEqual(has('`AC_PIT_0` is missing'));
  expect(await run('R03', { add: (b) => b.base('AC_PIT_02') })).toEqual(has('Use `AC_PIT_2`'));
  expect(await run('R03', { add: (b) => b.base('AC_TIME_3_L').base('AC_TIME_3_R') })).toEqual(has('`AC_TIME_2` is missing'));
  expect(await run('R03', { add: (b) => b.base('AC_POBJECT_5').base('AC_CREW_07') })).toEqual([]);
});

test('R04: pits are counted up to the first gap', async () => {
  const pitboxes = (value: string) => ({ files: { 'ui/ui_track.json': `{"pitboxes":${value}}` } });
  expect(await run('R04', pitboxes('"3"'))).toEqual(has('error: `ui_track.json` promises 3 pitboxes, but only 2'));
  expect(await run('R04', { ...pitboxes('"3"'), add: (b) => b.base('AC_PIT_3') })).toEqual(has('only 2'));
  expect(await run('R04', pitboxes('1'))).toEqual([]);
  expect(await run('R04', pitboxes('"many"'))).toEqual(has('warning: `pitboxes`'));
});

test('R05: fewer starts than pits', async () => {
  expect(await run('R05', { add: (b) => b.base('AC_PIT_2') })).toEqual(has('warning: There are 2 start positions for 3 pits'));
  expect(await run('R05', { add: (b) => b.base('AC_START_2') })).toEqual([]);
});

test('R06: a gate with one side', async () => {
  expect(await run('R06', { skip: ['AC_TIME_1_R'] })).toEqual(has('error: `AC_TIME_1_L` has no matching `AC_TIME_1_R`'));
  expect(await run('R06', { add: (b) => b.base('AC_OPEN_FINISH_R') })).toEqual(has('no matching `AC_OPEN_FINISH_L`'));
});

describe('R07', () => {
  test.each([
    ['ac_start_0', 'AC_START_0'], ['AC_PIT_0.001', 'AC_PIT_0'], ['AC_TIME_L_0', 'AC_TIME_0_L'], ['AC_Pit_01', 'AC_PIT_1'], ['ac_pobject_1', 'AC_POBJECT_1'],
  ])('%s is a near miss of %s', async (name, intended) => {
    expect(await run('R07', { add: (b) => b.base(name) })).toEqual(has(`error: \`${name}\` looks like \`${intended}\``));
  });
  test('other AC_ names are a warning', async () => {
    expect(await run('R07', { add: (b) => b.base('AC_FOO_0') })).toEqual(has('warning: `AC_FOO_0` is not a documented'));
  });
  test('accepts documented names, sound nodes, meshes below a marker and names that only resemble it', async () => {
    expect(await run('R07', {
      add: (b) => ['AC_POBJECT_24', 'AC_POBJECTcone', 'AC_AUDIO_1', 'AC_REVERB_1', 'AC_CREW_0_LODB5', 'AC_TIME_ATTACK_0', 'AC_OPEN_START_L', 'AC_SPEAKER', 'ac_unit_roof']
        .reduce((builder, name) => builder.base(name), b.base('AC_AUDIO_2', undefined, (g) => g.mesh('AC_PIT_0.001').mesh('AC_FOO'))),
      files: { 'data/audio_sources.ini': '[A]\nNODE=AC_SPEAKER' },
    })).toEqual([]);
  });
  test('a leading zero is only reported as R03', async () => {
    expect(await run('R07', { add: (b) => b.base('AC_PIT_02') })).toEqual([]);
  });
});

test('R08: a spawn that is only a mesh, and a second dummy', async () => {
  expect(await run('R08', { add: (b) => b.mesh('AC_PIT_2') })).toEqual(has('error: `AC_PIT_2` is a mesh without a dummy'));
  expect(await run('R08', { add: (b) => b.base('AC_PIT_2', at(0, 1, 0), (g) => g.mesh('AC_PIT_2')) })).toEqual([]);
  expect(await run('R08', { add: (b) => b.base('AC_PIT_1') })).toEqual(has('warning: `AC_PIT_1` exists more than once. The first one, in `track.kn5`'));
});

test('R09: how far a spawn leans', async () => {
  const lean = (matrix: number[]) => run('R09', { skip: ['AC_PIT_0'], add: (b) => b.base('AC_PIT_0', matrix) });
  expect(await lean(leaning(14))).toEqual([]);
  expect(await lean(leaning(30))).toEqual(has('warning: The Y axis of `AC_PIT_0` leans 30°'));
  expect(await lean(leaning(90))).toEqual(has('error: The Y axis of `AC_PIT_0` leans 90°'));
  expect(await lean(new Array<number>(16).fill(0))).toEqual(has('error: `AC_PIT_0` has no direction'));
});

describe('R10', () => {
  test('no ground, too far down, and ground that faces down are errors', async () => {
    const spawn = (...position: [number, number, number]) => run('R10', { add: (b) => b.base('AC_PIT_2', at(...position)) });
    expect(await spawn(200, 1, 0)).toEqual(has('error: No physical surface'));
    expect(await spawn(0, 91, 0)).toEqual(has('error: No physical surface'));
    expect(await spawn(0, 89, 0)).toEqual([]);
    expect(await run('R10', { bare: true, add: (b) => b.base('AC_PIT_0', at(0, 1, 0)).mesh('1ROAD', quad(0, 5, false)) })).toEqual(has('error: No physical surface'));
  });
  test('a physical roof up to 10 m above is a warning; a visual one, a higher one and its underside are fine', async () => {
    const roof = (name: string, y: number, up = true) => run('R10', { skip: ['AC_PIT_1', 'AC_START_0', 'AC_START_1', 'AC_HOTLAP_START_0'], add: (b) => b.mesh(name, quad(y, 1, up)) });
    expect(await roof('1WALL_roof', 4.5)).toEqual(has('warning: `1WALL_roof` is 3.5 m above `AC_PIT_0`'));
    expect(await roof('WALL_roof', 4.5)).toEqual([]);
    expect(await roof('1WALL_roof', 12)).toEqual([]);
    expect(await roof('1WALL_roof', 4.5, false)).toEqual([]);
    expect(await roof('1ROAD_lift', 1.4)).toEqual([]);
  });
  test('any physical surface counts as ground, and a ray does not slip through a shared edge', async () => {
    expect(await run('R10', { bare: true, add: (b) => b.base('AC_PIT_0', at(0, 1, 0)).base('AC_PIT_1', at(1.1, 1, 1.1)).mesh('1RALLY', quad(0, 5)) })).toEqual([]);
  });
  test('parent matrices move both ground and spawns', async () => {
    const add = (groundX: number) => run('R10', {
      bare: true,
      add: (b) => b.base('spawns', at(500, 0, 0), (g) => g.base('AC_PIT_0', at(0, 1, 0))).base('ground', at(groundX, 0, 0), (g) => g.mesh('1ROAD', quad(0))),
    });
    expect(await add(500)).toEqual([]);
    expect(await add(0)).toEqual(has('error: No physical surface'));
  });
});

test('R11: start against gate 0', async () => {
  const start = (matrix: number[], add?: string) => run('R11', {
    skip: ['AC_START_0'], add: (b) => { b.base('AC_START_0', matrix); if (add) b.base(add, at(0, 1, 0)); },
  });
  expect(await run('R11', { skip: ['AC_START_0', 'AC_START_1'], add: (b) => b.base('AC_START_0', backwards(0, 1, 5)) }))
    .toEqual(has('warning: `AC_START_0` points 180° away'));
  expect(await run('R11', { skip: ['AC_TIME_0_L', 'AC_TIME_0_R'], add: (b) => b.base('AC_TIME_0_R', at(5, 1, 10)).base('AC_TIME_0_L', at(-5, 1, 10)) }))
    .toEqual(has('180°'));
  expect(await start(at(0, 1, 5))).toEqual([]);
  // Sideways to the lap, like in a garage.
  expect(await run('R11', { skip: ['AC_START_0', 'AC_START_1'], add: (b) => b.base('AC_START_0', [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, -0.1, 0, 0, 1, 5, 1]) })).toEqual([]);
  // The other starts point the other way: not a grid.
  expect(await start(backwards(0, 1, 5))).toEqual([]);
  expect(await run('R11', { skip: ['AC_START_0', 'AC_START_1'], add: (b) => b.base('AC_START_0', backwards(0, 1, 400)) })).toEqual([]);
});

test('R12: something to drive on', async () => {
  const only = (name: string) => run('R12', { bare: true, add: (b) => b.mesh(name) });
  for (const name of ['1GRASS', '1WALL', 'ROAD', '0ROAD', '1GRAVEL_x']) expect(await only(name)).toEqual(has('error: No physical mesh'));
  for (const name of ['1ROAD', '01kerb', '12_main_road', '1PITLANE', '1ASPHALT']) expect(await only(name)).toEqual([]);
});

test('R13: a physical mesh without a key', async () => {
  expect(await run('R13', { add: (b) => b.mesh('1ASPHALT').mesh('0ASPHALT').mesh('ASPHALT').skinned('1SKIN').base('1GROUP') }))
    .toEqual(has('warning: `1ASPHALT` starts with a number'));
  expect(await run('R13', { add: (b) => b.mesh('12_x_gravel_2') })).toEqual([]);
});

test('R14: several keys', async () => {
  expect(await run('R14', { add: (b) => b.mesh('1GRAVEL_pit_sand_01').mesh('GRASS_ROAD') })).toEqual(has('warning: `1GRAVEL_pit_sand_01` contains several surface keys: `SAND`, `GRAVEL`'));
  expect(await run('R14', { add: (b) => b.mesh('1ROAD_road') })).toEqual([]);
});

test('R15: a mesh with children', async () => {
  expect(await run('R15', { add: (b) => b.mesh('tree', {}, (g) => g.mesh('leaf')) })).toEqual(has('error: Mesh `tree` has 1 child'));
  expect(await run('R15', { add: (b) => b.base('tree', undefined, (g) => g.mesh('leaf')) })).toEqual([]);
});

test('R16: vertex count and indices', async () => {
  const vertices = (count: number) => run('R16', { add: (b) => b.mesh('big', { positions: new Float32Array(count * 3) }) });
  expect(await vertices(60_000)).toEqual([]);
  expect(await vertices(65_536)).toEqual(has('info: `big` has 65536'));
  expect(await vertices(65_537)).toEqual(has('error: `big` has 65537'));
  expect(await run('R16', { add: (b) => b.mesh('bad', { indices: Uint16Array.of(0, 1, 4) }) })).toEqual(has('error: `bad` has a triangle that uses vertex 4'));
});

test('R17: a missing texture', async () => {
  const uses = (texture: string) => run('R17', { add: (b) => b.material('m', { samplers: [{ name: 'txDiffuse', slot: 0, texture }] }) });
  expect(await uses('gone.dds')).toEqual(has('warning: Texture `gone.dds` is not in this kn5. Used by material `m`'));
  expect(await uses('road.dds')).toEqual([]);
  expect(await uses('')).toEqual([]);
});

test('R18: unused textures and materials', async () => {
  expect(await run('R18', { add: (b) => b.texture('a.dds').texture('b.dds').material('m') }))
    .toEqual(has('info: 2 unused texture(s): `a.dds`, `b.dds`', 'info: 1 unused material(s): `m`'));
});

test('R19: a material number that does not exist', async () => {
  expect(await run('R19', { add: (b) => b.mesh('x', { materialId: 1 }) })).toEqual(has('error: `x` uses material number 1, but the file has 1'));
  expect(await run('R19', { add: (b) => b.material('m').mesh('x', { materialId: 1 }) })).toEqual([]);
});

test('R20: models ini and kn5 files', async () => {
  const ini = (file: string) => `[MODEL_0]\nFILE=${file}`;
  expect(await run('R20', { files: { 'track.kn5': undefined } })).toEqual(has('error: There is neither `models.ini` nor `track.kn5`'));
  expect(await run('R20', { files: { 'models.ini': ini('TRACK.kn5') } })).toEqual([]);
  expect(await run('R20', { files: { 'models.ini': ini('other.kn5') } })).toEqual(has('error: `other.kn5` is listed', 'info: No models ini uses `track.kn5`'));
  expect(await run('R20', { files: { 'models.ini': '[MODEL_0]\nFILE = track.kn5' } })).toEqual(has('error: `[MODEL_0]` in `models.ini` has no `FILE=`', 'info'));
  expect(await run('R20', { files: { 'models.ini': 'junk' } })).toEqual(has('error: `models.ini` has no `[MODEL_0]`', 'info'));
  expect(await run('R20', { files: { 'ui/b/ui_track.json': '{}' } })).toEqual(has('error: `models_b.ini` is missing'));
});

test('R21: folder names', async () => {
  expect(await run('R21', { name: 'My Track' })).toEqual(has('info: The track folder name `My Track` has other characters'));
  expect(await run('R21', { name: 'a'.repeat(33) })).toEqual(has('33 characters'));
  expect(await run('R21', { name: 'trento-bondone_2' })).toEqual([]);
  expect(await run('R21', { files: { 'ui/GP/ui_track.json': '{}' } })).toEqual(has('The layout name `GP`'));
});

test('R22: ui files', async () => {
  expect(await run('R22', { files: { 'ui/ui_track.json': undefined } })).toEqual(has('warning: `ui/ui_track.json` is missing'));
  expect(await run('R22', { files: { 'ui/ui_track.json': '{' } })).toEqual(has('warning: `ui_track.json` could not be read'));
  expect(await run('R22', { files: { 'map.png': undefined, 'ui/outline.png': undefined } })).toEqual(has('info: Missing: `map.png`, `ui/outline.png`'));
  expect(await run('R22', { files: { 'models_b.ini': '' } })).toEqual(has('warning: `models_b.ini` exists but'));
});

test('R23: hidden meshes', async () => {
  const flags = { castShadows: true, visible: false, transparent: false };
  expect(await run('R23', { add: (b) => b.mesh('OBJ32', { flags }).mesh('fence', { renderable: false }) })).toEqual(has('info: `OBJ32` is hidden', 'info: `fence`'));
  expect(await run('R23', {
    add: (b) => b.mesh('1WALL_x', { flags }).mesh('AC_POBJECT_1', { flags }).base('AC_CREW_0', undefined, (g) => g.mesh('box', { flags })),
  })).toEqual([]);
});

test('R24: the flag counts, not the word PIT', async () => {
  const surfaces = (text: string) => run('R24', { files: { 'data/surfaces.ini': text } });
  expect(await surfaces('[SURFACE_0]\nKEY=PITLANE\nIS_PITLANE=0')).toEqual(has('info: There are pits, but no mesh'));
  expect(await surfaces('[SURFACE_0]\nKEY=MAIN\nIS_PITLANE=1\n[SURFACE_1]\nKEY=PITLANE')).toEqual(has('info'));
  expect(await run('R24')).toEqual([]);
});
