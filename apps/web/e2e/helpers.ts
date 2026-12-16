import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TestInfo } from '@playwright/test';
import { scene } from '@kn5-inspector/test-fixtures';
import { FILES, ground, objects, quad } from '../../../packages/validator/test/helpers.ts';

const hidden = { flags: { castShadows: true, visible: false, transparent: false } };

export function writeFolder(info: TestInfo, name: string, files: Record<string, string | Uint8Array>): string {
  const folder = info.outputPath(name);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
}

/** A healthy main layout, and a layout `pit` with a roof over its spawns that the game does not draw. */
export const twoLayouts = () => ({
  ...FILES, 'ui/pit/ui_track.json': '{"pitboxes":"2"}', 'pit/data/surfaces.ini': FILES['data/surfaces.ini'],
  'models.ini': '[MODEL_0]\nFILE=road.kn5\n[MODEL_1]\nFILE=spawns.kn5', 'models_pit.ini': '[MODEL_0]\nFILE=road.kn5\n[MODEL_1]\nFILE=roof.kn5',
  'road.kn5': ground(scene()).mesh('GRASS_look', quad(0.02, 60)).write(),
  'spawns.kn5': objects(scene()).write(),
  'roof.kn5': objects(scene()).material('roof').mesh('1WALL_roof', { ...quad(5, 1), ...hidden }).write(),
});
