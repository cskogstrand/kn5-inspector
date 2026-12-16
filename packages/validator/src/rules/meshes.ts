import type { Surface } from '@kn5-inspector/track-folder';
import { firstByName, isAtoB, numbered } from '../names.ts';
import { HAGN_KN5, HAGN_SURFACES, OWN, RA_SURFACE } from '../sources.ts';
import { isPhysical, matchSurfaces } from '../surface.ts';
import { code } from '../text.ts';
import type { Draft, LayoutScene, Rule } from '../types.ts';

const physical = ({ nodes, layout }: LayoutScene) => nodes.flatMap((at) => {
  const surfaces = matchSurfaces(at.node, layout.surfaces);
  return surfaces ? [{ at, surfaces }] : [];
});
const keys = (surfaces: readonly Surface[]) => surfaces.map(({ key }) => code(key)).join(', ');

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/port/tracks.md (stock tracks without a ROAD mesh)
export const R12: Rule = {
  id: 'R12', title: 'Nothing to drive on', source: RA_SURFACE, scope: 'layout',
  advice: {
    consequence: 'There is no surface that counts as track, so every lap could be invalid, or cars have nothing to stand on.',
    fix: 'Give the road mesh a name that starts with a number other than 0 and contains one surface key with `IS_VALID_TRACK=1`, for example `1ROAD_main`. The name that counts is the one the mesh has in the kn5.',
    ask: 'Which meshes are the road, if the names and materials do not show it?',
    done: 'At least one mesh of the layout has such a name.',
  },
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
  advice: {
    consequence: 'The mesh is reported to get a default surface: full grip, and the body of the car passes through it. A wall like this does not stop a car.',
    fix: 'Rename the mesh so it contains exactly one surface key after the number, for example `1WALL_fence`. If it should have no physics, remove the number at the start of the name.',
    ask: 'Which surface is it meant to be, or should it have no physics, if the name and the material do not make that clear?',
    done: 'The name contains exactly one of the keys in the finding, or does not start with a number.',
  },
  check(scene) {
    return physical(scene).filter(({ surfaces }) => surfaces.length === 0).map(({ at }): Draft => ({
      severity: 'warning', at,
      message: `${code(at.node.name)} starts with a number but contains no surface key.`,
      explanation: `The game is reported to use a default surface: full grip, and the car body passes through it. Keys here: ${keys(scene.layout.surfaces)}.`,
    }));
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
export const R14: Rule = {
  id: 'R14', title: 'Physical mesh matches several surfaces', source: RA_SURFACE, scope: 'layout',
  advice: {
    consequence: 'The game is reported to use none of the keys, but a default surface: full grip, and the body of the car passes through it. Sand or gravel then drives like asphalt, and a wall does not stop a car.',
    fix: 'Rename the mesh so only the intended key is left. Keys count anywhere in the name, also inside a word and whatever the capitals. The extra one often comes from a material name that the export adds to the object name. In that case rename the material, or change how the exporter builds names, or the problem comes back.',
    ask: 'Which of the keys is the intended surface? The first one in the name is a likely answer, but do not decide it yourself.',
    done: 'The name of the mesh in the kn5 contains exactly one key from the `surfaces.ini` of the layout or the built-in `ROAD`, `GRASS`, `KERB`, `SAND` and `WALL`.',
  },
  check(scene) {
    return physical(scene).filter(({ surfaces }) => surfaces.length > 1).map(({ at, surfaces }): Draft => ({
      severity: 'warning', at,
      message: `${code(at.node.name)} contains several surface keys: ${keys(surfaces)}.`,
      explanation: 'The game is reported to use none of them, but a default surface: full grip, and the car body passes through it.',
    }));
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
// https://github.com/moppius/blender-assetto-corsa-tools/blob/5f0c163cd75f/exporter/node_writer.py (refuses to write it)
export const R15: Rule = {
  id: 'R15', title: 'Mesh has children', source: HAGN_KN5, scope: 'file',
  advice: {
    consequence: 'This is reported to crash the game while it loads.',
    fix: 'Take the children out of the mesh: select them, then Object > Parent > Clear and Keep Transformation. If they belong together, parent all of them to an empty instead.',
    done: 'No mesh has a child object. Only empties do.',
  },
  check({ nodes }) {
    return nodes.filter(({ node }) => node.kind !== 'base' && node.children.length > 0).map((at): Draft => ({
      severity: 'error', at,
      message: `Mesh ${code(at.node.name)} has ${at.node.children.length} child node(s). This is reported to crash the game. Only dummies can have children.`,
    }));
  },
};

const MAX_VERTICES = 65_536;

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md (16-bit indices)
// 60,000 is our own limit for "getting close".
export const R16: Rule = {
  id: 'R16', title: 'Vertex count at the limit, or invalid indices', source: RA_SURFACE, scope: 'file',
  advice: {
    consequence: 'Above 65,536 vertices, or with triangles that use vertices that do not exist, the mesh can look broken, crash the game or not load. Close to the limit nothing is wrong yet.',
    fix: 'For too many vertices: split the mesh (Edit Mode, P) into parts that each stay below 65,536 after export, and keep the number and the surface key in each name. The export splits vertices at UV seams and sharp edges, so the count in Blender is lower. For invalid triangles: export the mesh again, and check the exporter if it comes back.',
    done: 'Each part has fewer than 65,536 vertices in the kn5. For an info finding nothing has to change; just do not add more to the mesh.',
  },
  check({ nodes }) {
    return nodes.flatMap((at): Draft[] => {
      if (at.node.kind === 'base') return [];
      const { name, positions, indices } = at.node;
      const count = positions.length / 3;
      const findings: Draft[] = [];
      if (count > MAX_VERTICES) {
        findings.push({ severity: 'error', at, message: `${code(name)} has ${count} vertices. Indices are 16 bit, so a mesh can use at most ${MAX_VERTICES}. Split it.` });
      } else if (count > 60_000) {
        findings.push({ severity: 'info', at, message: `${code(name)} has ${count} vertices, close to the limit of ${MAX_VERTICES}. It works as it is.` });
      }
      const highest = indices.reduce((max, index) => Math.max(max, index), -1);
      if (highest >= count) {
        findings.push({ severity: 'error', at, message: `${code(name)} has a triangle that uses vertex ${highest}, but the mesh only has ${count} vertices.` });
      }
      return findings;
    });
  },
};

// Own sanity check, no outside source: docs/rules-research.md, R19.
export const R19: Rule = {
  id: 'R19', title: 'Mesh uses a material that does not exist', source: OWN, scope: 'file',
  advice: {
    consequence: 'The file is damaged: the mesh points to a material that is not there. It can crash the game.',
    fix: 'Give the mesh a material in Blender and export again. If it has one already, the fault is in the exporter or in the script that wrote the file.',
    ask: 'Which material should the mesh have, if it has none in Blender?',
    done: 'Each mesh has a material, and it looks right after export.',
  },
  check({ nodes, scene }) {
    return nodes.flatMap((at): Draft[] =>
      at.node.kind === 'base' || at.node.materialId < scene.materials.length ? [] : [{
        severity: 'error', at,
        message: `${code(at.node.name)} uses material number ${at.node.materialId}, but the file has ${scene.materials.length} (numbered from 0).`,
      }]);
  },
};

// Own rule: docs/rules-research.md, R23. The guide tells people to hide AC_ objects, so those are skipped.
// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
export const R23: Rule = {
  id: 'R23', title: 'Hidden mesh without physics', source: OWN, scope: 'file',
  advice: {
    consequence: 'None. The mesh is in the file, but nobody can see it or drive on it.',
    fix: 'Delete the object or leave it out of the export if it is a leftover. If it should be seen, make it visible and renderable in the export settings. If it is meant as an invisible wall, its name must start with a number and contain a key, for example `1WALL_hidden`.',
    ask: 'Is it a leftover, or should it be visible or have physics?',
    done: 'The object is gone from the kn5, or has the role the person asked for.',
  },
  check({ nodes }) {
    return nodes.flatMap((at): Draft[] => {
      const { node } = at;
      if (node.kind === 'base' || isPhysical(node) || at.belowAc || node.name.startsWith('AC_')) return [];
      if (node.flags.visible && (node.kind === 'skinned' || node.renderable)) return [];
      return [{ severity: 'info', at, message: `${code(node.name)} is hidden and has no physics, so it does nothing by itself. Left behind?` }];
    });
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/data/surfaces-ini
export const R24: Rule = {
  id: 'R24', title: 'No surface turns on the pit limiter', source: HAGN_SURFACES, scope: 'layout',
  advice: {
    consequence: 'The speed limiter does not turn on in the pit lane.',
    fix: 'In the `data/surfaces.ini` of the layout, use a surface with `IS_PITLANE=1`, for example with `KEY=PITLANE`. Then give the road mesh of the pit lane a name with that key only, for example `1PITLANE_main`. Cut the pit lane out of the road first if they are one mesh. Note that a key such as `PIT` also matches inside `PITLANE`.',
    ask: 'Should the track have a pit speed limit, and where does the pit lane begin and end?',
    done: 'One mesh in the layout has a name with that key and no other key.',
  },
  check(scene) {
    const names = firstByName(scene.nodes);
    if (isAtoB(names) || ![...names.keys()].some((name) => numbered('AC_PIT').test(name))) return [];
    return physical(scene).some(({ surfaces: [only, ...more] }) => only?.isPitlane && more.length === 0) ? [] : [{
      severity: 'info', message: 'There are pits, but no mesh has a surface with `IS_PITLANE=1`, so the pit speed limiter never turns on.',
    }];
  },
};
