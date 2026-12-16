import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parseKn5, type Kn5Node } from '../src/index.ts';

// KN5_LOCAL_TRACK=/path/to/track corepack pnpm test
const track = process.env['KN5_LOCAL_TRACK'];
const files = track ? readdirSync(track).filter((name) => name.endsWith('.kn5')) : [];

test.skipIf(!track)('the local track folder has kn5 files', () => { expect(files).not.toEqual([]); });

test.skipIf(!track).each(files)('parses %s to the last byte', (name) => {
  const bytes = readFileSync(join(track ?? '', name));
  const start = performance.now();
  const parsed = parseKn5(bytes, { skipTextureData: true });
  const ms = Math.round(performance.now() - start);

  const totals = { nodes: 0, meshes: 0, vertices: 0, triangles: 0 };
  const visit = (node: Kn5Node) => {
    totals.nodes++;
    if (node.kind !== 'base') {
      totals.meshes++;
      totals.vertices += node.positions.length / 3;
      totals.triangles += node.indices.length / 3;
    }
    node.children.forEach(visit);
  };
  visit(parsed.root);
  console.log(`[kn5][test] ${name}`, JSON.stringify({
    ...totals, materials: parsed.materials.length, textures: parsed.textures.length, ms,
  }));
  expect(parsed.trailingBytes).toBe(0);
}, 60_000);
