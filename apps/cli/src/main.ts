#!/usr/bin/env node
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { parseKn5, type Kn5Node } from '@kn5-inspector/kn5-parser';

/** readFileSync stops at 2 GiB, and a single read does too. */
function readLarge(path: string): Uint8Array {
  const file = openSync(path, 'r');
  try {
    const bytes = new Uint8Array(fstatSync(file).size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = readSync(file, bytes, offset, Math.min(bytes.length - offset, 2 ** 30), offset);
      if (read === 0) break;
      offset += read;
    }
    return bytes.subarray(0, offset);
  } finally {
    closeSync(file);
  }
}

function summarize(node: Kn5Node): unknown {
  const children = node.children.map(summarize);
  if (node.kind === 'base') return { ...node, transform: [...node.transform], children };
  const { positions, indices, ...rest } = node;
  const summary = {
    ...rest,
    vertexCount: positions.length / 3,
    triangleCount: indices.length / 3,
    normals: undefined, uvs: undefined, tangents: undefined, weights: undefined, boneIndices: undefined,
    children,
  };
  if (rest.kind === 'mesh') return summary;
  return { ...summary, bones: rest.bones.map((bone) => ({ ...bone, transform: [...bone.transform] })) };
}

const [command, path] = process.argv.slice(2);
if (command !== 'dump' || path === undefined) {
  console.error('Usage: kn5-inspect dump <file.kn5>');
  process.exitCode = 2;
} else {
  try {
    const scene = parseKn5(readLarge(path), { skipTextureData: true });
    console.log(JSON.stringify({ ...scene, root: summarize(scene.root) }, null, 2));
  } catch (error) {
    console.error(`[kn5][cli] ${path}: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
