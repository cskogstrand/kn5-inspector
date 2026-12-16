// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
// https://github.com/taskbar198/acdecomp/blob/6c20e998ee8e/acphys/track.py
import type { Kn5Node } from '@kn5-inspector/kn5-parser';
import type { Surface } from '@kn5-inspector/track-folder';

/** A mesh takes part in physics when its name starts with a number other than 0. Skinned meshes never do. */
export function isPhysical(node: Kn5Node): boolean {
  return node.kind === 'mesh' && (parseInt(node.name, 10) || 0) !== 0;
}

/**
 * Every surface whose key is found in the mesh name, or undefined for a mesh without physics.
 * Only a mesh with exactly one gets that surface. With none or several the game uses a default one.
 */
export function matchSurfaces(node: Kn5Node, surfaces: readonly Surface[]): Surface[] | undefined {
  if (!isPhysical(node)) return undefined;
  const name = node.name.toUpperCase();
  return surfaces.filter((surface) => name.includes(surface.key));
}
