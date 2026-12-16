import { parseKn5 } from '@kn5-inspector/kn5-parser';
import { memoryFiles, scene, type SceneBuilder } from '@kn5-inspector/test-fixtures';
import { readTrackFolder } from '@kn5-inspector/track-folder';
import { validateTrack, type Report } from '../src/index.ts';

export const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** Turned half way round: drives towards -Z. */
export const backwards = (x: number, y: number, z: number) => [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, x, y, z, 1];
/** Leans `degrees` about X. */
export const leaning = (degrees: number) => {
  const [s, c] = [Math.sin(degrees * Math.PI / 180), Math.cos(degrees * Math.PI / 180)];
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 1, 0, 1];
};

/** Quad facing up, or down with `up: false`. */
export const quad = (y: number, size = 50, up = true) => ({
  positions: Float32Array.of(-size, y, -size, -size, y, size, size, y, size, size, y, -size),
  indices: up ? Uint16Array.of(0, 1, 2, 0, 2, 3) : Uint16Array.of(0, 2, 1, 0, 3, 2),
});

/** Every object a circuit needs. Give names in `skip` to leave some out. +X is left when driving towards +Z. */
export function objects(builder: SceneBuilder, skip: string[] = []): SceneBuilder {
  const all = {
    AC_PIT_0: at(0, 1, 0), AC_PIT_1: at(2, 1, 0), AC_START_0: at(0, 1, 5), AC_START_1: at(2, 1, 5), AC_HOTLAP_START_0: at(0, 1, -5),
    AC_TIME_0_L: at(5, 1, 10), AC_TIME_0_R: at(-5, 1, 10), AC_TIME_1_L: at(5, 1, 40), AC_TIME_1_R: at(-5, 1, 40),
  };
  for (const [name, matrix] of Object.entries(all)) if (!skip.includes(name)) builder.base(name, matrix);
  return builder;
}

export const ground = (builder: SceneBuilder) => builder.texture('road.dds')
  .material('road', { samplers: [{ name: 'txDiffuse', slot: 0, texture: 'road.dds' }] })
  .mesh('1ROAD_main', quad(0)).mesh('1PITLANE_main', quad(-1));

export const FILES = {
  'ui/ui_track.json': '{"pitboxes":"2"}', 'ui/preview.png': '', 'ui/outline.png': '', 'map.png': '',
  'data/surfaces.ini': '[SURFACE_0]\nKEY=PITLANE\nIS_VALID_TRACK=1\nIS_PITLANE=1\n[SURFACE_1]\nKEY=GRAVEL\nIS_VALID_TRACK=0',
};

export async function validate(contents: Record<string, string | Uint8Array>, name = 'track'): Promise<Report> {
  const files = memoryFiles(name, contents);
  const track = await readTrackFolder(files);
  const paths = new Set(track.layouts.flatMap((layout) => layout.models.flatMap((model) => model.path ?? [])));
  const scenes = new Map(await Promise.all([...paths].map(async (path) => [path, parseKn5(await files.read(path))] as const)));
  return validateTrack(track, scenes);
}

/** Validates a healthy track with a change, and returns `severity: message` for one rule. */
export async function run(ruleId: string, change: {
  skip?: string[]; add?: (builder: SceneBuilder) => unknown; files?: Record<string, string | Uint8Array | undefined>; bare?: boolean; name?: string;
} = {}): Promise<string[]> {
  const builder = change.bare ? scene() : ground(objects(scene(), change.skip));
  change.add?.(builder);
  const name = change.name ?? 'track';
  const contents: Record<string, string | Uint8Array> = {};
  for (const [path, content] of Object.entries({ [`${name}.kn5`]: builder.write(), ...FILES, ...change.files })) {
    if (content !== undefined) contents[path] = content;
  }
  const { findings } = await validate(contents, name);
  return findings.filter((finding) => finding.ruleId === ruleId).map(({ severity, message }) => `${severity}: ${message}`);
}
