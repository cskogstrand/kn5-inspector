import type { Surface } from '@kn5-inspector/track-folder';
import { firstByName, isAtoB, numbered } from '../names.ts';
import { HAGN_KN5, HAGN_SURFACES, OWN, RA_SURFACE } from '../sources.ts';
import { isPhysical, matchSurfaces } from '../surface.ts';
import type { Draft, LayoutScene, Rule } from '../types.ts';

const physical = ({ nodes, layout }: LayoutScene) => nodes.flatMap((at) => {
  const surfaces = matchSurfaces(at.node, layout.surfaces);
  return surfaces ? [{ at, surfaces }] : [];
});
const keys = (surfaces: readonly Surface[]) => surfaces.map(({ key }) => `\`${key}\``).join(', ');

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/port/tracks.md (stock tracks without a ROAD mesh)
export const R12: Rule = {
  id: 'R12', title: 'Nothing to drive on', source: RA_SURFACE, scope: 'layout',
  check(scene) {
    // A mesh with no or several keys gets a default surface that counts as valid track (R13, R14).
    const drivable = physical(scene).some(({ surfaces: [only, ...more] }) =>
      !only || more.length > 0 || (only.isValidTrack && only.key !== 'WALL'));
    return drivable ? [] : [{
      severity: 'error',
      message: 'No physical mesh has a surface with `IS_VALID_TRACK=1`. A road mesh needs a name that starts with a number and contains such a key, for example `1ROAD_main`.',
    }];
  },
};

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
// https://assettocorsamods.net/goto/post?id=20391 (log text seen by a user)
export const R13: Rule = {
  id: 'R13', title: 'Physical mesh without a surface', source: RA_SURFACE, scope: 'layout',
  check(scene) {
    return physical(scene).filter(({ surfaces }) => surfaces.length === 0).map(({ at }): Draft => ({
      severity: 'warning', at,
      message: `\`${at.node.name}\` starts with a number but contains no surface key.`,
      explanation: `The game is reported to use a default surface: full grip, and the car body passes through it. Keys here: ${keys(scene.layout.surfaces)}.`,
    }));
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
export const R14: Rule = {
  id: 'R14', title: 'Physical mesh matches several surfaces', source: RA_SURFACE, scope: 'layout',
  check(scene) {
    return physical(scene).filter(({ surfaces }) => surfaces.length > 1).map(({ at, surfaces }): Draft => ({
      severity: 'warning', at,
      message: `\`${at.node.name}\` contains several surface keys: ${keys(surfaces)}.`,
      explanation: 'The game is reported to use none of them, but a default surface: full grip, and the car body passes through it.',
    }));
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
// https://github.com/moppius/blender-assetto-corsa-tools/blob/5f0c163cd75f/exporter/node_writer.py (refuses to write it)
export const R15: Rule = {
  id: 'R15', title: 'Mesh has children', source: HAGN_KN5, scope: 'file',
  check({ nodes }) {
    return nodes.filter(({ node }) => node.kind !== 'base' && node.children.length > 0).map((at): Draft => ({
      severity: 'error', at,
      message: `Mesh \`${at.node.name}\` has ${at.node.children.length} child node(s). This is reported to crash the game. Only dummies can have children.`,
    }));
  },
};

const MAX_VERTICES = 65_536;

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md (16-bit indices)
// 60,000 is our own limit for "getting close".
export const R16: Rule = {
  id: 'R16', title: 'Vertex count at the limit, or invalid indices', source: RA_SURFACE, scope: 'file',
  check({ nodes }) {
    return nodes.flatMap((at): Draft[] => {
      if (at.node.kind === 'base') return [];
      const { name, positions, indices } = at.node;
      const count = positions.length / 3;
      const findings: Draft[] = [];
      if (count > MAX_VERTICES) {
        findings.push({ severity: 'error', at, message: `\`${name}\` has ${count} vertices. Indices are 16 bit, so a mesh can use at most ${MAX_VERTICES}. Split it.` });
      } else if (count > 60_000) {
        findings.push({ severity: 'info', at, message: `\`${name}\` has ${count} vertices, close to the limit of ${MAX_VERTICES}. It works as it is.` });
      }
      const highest = indices.reduce((max, index) => Math.max(max, index), -1);
      if (highest >= count) {
        findings.push({ severity: 'error', at, message: `\`${name}\` has a triangle that uses vertex ${highest}, but the mesh only has ${count} vertices.` });
      }
      return findings;
    });
  },
};

// Own sanity check, no outside source: docs/rules-research.md, R19.
export const R19: Rule = {
  id: 'R19', title: 'Mesh uses a material that does not exist', source: OWN, scope: 'file',
  check({ nodes, scene }) {
    return nodes.flatMap((at): Draft[] =>
      at.node.kind === 'base' || at.node.materialId < scene.materials.length ? [] : [{
        severity: 'error', at,
        message: `\`${at.node.name}\` uses material number ${at.node.materialId}, but the file has ${scene.materials.length} (numbered from 0).`,
      }]);
  },
};

// Own rule: docs/rules-research.md, R23. The guide tells people to hide AC_ objects, so those are skipped.
// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
export const R23: Rule = {
  id: 'R23', title: 'Hidden mesh without physics', source: OWN, scope: 'file',
  check({ nodes }) {
    return nodes.flatMap((at): Draft[] => {
      const { node } = at;
      if (node.kind === 'base' || isPhysical(node) || at.belowAc || node.name.startsWith('AC_')) return [];
      if (node.flags.visible && (node.kind === 'skinned' || node.renderable)) return [];
      return [{ severity: 'info', at, message: `\`${node.name}\` is hidden and has no physics, so it does nothing by itself. Left behind?` }];
    });
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/data/surfaces-ini
export const R24: Rule = {
  id: 'R24', title: 'No surface turns on the pit limiter', source: HAGN_SURFACES, scope: 'layout',
  check(scene) {
    const names = firstByName(scene.nodes);
    if (isAtoB(names) || ![...names.keys()].some((name) => numbered('AC_PIT').test(name))) return [];
    return physical(scene).some(({ surfaces: [only, ...more] }) => only?.isPitlane && more.length === 0) ? [] : [{
      severity: 'info', message: 'There are pits, but no mesh has a surface with `IS_PITLANE=1`, so the pit speed limiter never turns on.',
    }];
  },
};
