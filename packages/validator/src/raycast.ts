import type { Vec3 } from '@kn5-inspector/track-folder';
import { IDENTITY, type SceneNode } from './scene.ts';

export type Hit = { y: number; mesh: SceneNode };

const ABOVE = 10;
const LENGTH = 100;

/**
 * For each point: the first surface facing up that a ray meets from 10 m above it and 100 m down, as the game casts it.
 * https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/timing.rs
 */
export function castDown(points: readonly Vec3[], meshes: readonly SceneNode[]): (Hit | undefined)[] {
  const hits: (Hit | undefined)[] = points.map(() => undefined);
  for (const mesh of meshes) {
    if (mesh.node.kind === 'base') continue;
    const p = worldPositions(mesh.node.positions, mesh.world);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] as number, z = p[i + 2] as number;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    points.forEach(([x, y, z], ray) => {
      if (!(x >= minX && x <= maxX && z >= minZ && z <= maxZ)) return;
      const height = highest(p, (mesh.node as { indices: Uint16Array }).indices, x, z, y + ABOVE, y + ABOVE - LENGTH);
      if (height > (hits[ray]?.y ?? -Infinity)) hits[ray] = { y: height, mesh };
    });
  }
  return hits;
}

/** Height of the highest up-facing triangle over (x, z) between `bottom` and `top`, or -Infinity. */
function highest(p: ArrayLike<number>, indices: Uint16Array, x: number, z: number, top: number, bottom: number): number {
  let best = -Infinity;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] as number * 3, b = indices[i + 1] as number * 3, c = indices[i + 2] as number * 3;
    const ax = p[a] as number - x, bx = p[b] as number - x, cx = p[c] as number - x;
    if ((ax > 0 && bx > 0 && cx > 0) || (ax < 0 && bx < 0 && cx < 0)) continue;
    const az = p[a + 2] as number - z, bz = p[b + 2] as number - z, cz = p[c + 2] as number - z;
    // Twice the area of each sub-triangle seen from above, and so its vertex' weight. Positive = facing up.
    const wa = bz * cx - bx * cz, wb = cz * ax - cx * az, wc = az * bx - ax * bz;
    const area = wa + wb + wc;
    // The slack keeps a ray from slipping through a shared edge. An index outside the mesh gives NaN and fails here.
    if (!(area > 0 && Math.min(wa, wb, wc) >= area * -1e-9)) continue;
    const y = (wa * (p[a + 1] as number) + wb * (p[b + 1] as number) + wc * (p[c + 1] as number)) / area;
    if (y > best && y <= top && y >= bottom) best = y;
  }
  return best;
}

function worldPositions(positions: Float32Array, m: ArrayLike<number>): ArrayLike<number> {
  if (Array.from(m).every((value, i) => value === IDENTITY[i])) return positions;
  const moved = new Float64Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      moved[i + k] = (positions[i] as number) * (m[k] as number) + (positions[i + 1] as number) * (m[4 + k] as number)
        + (positions[i + 2] as number) * (m[8 + k] as number) + (m[12 + k] as number);
    }
  }
  return moved;
}
