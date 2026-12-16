import type { Vec3 } from '@kn5-inspector/track-folder';
import {
  countFromZero, firstByName, intendedName, isAtoB, isKnown, isSpawn, numbered, numbersOf, withoutLeadingZeros,
} from '../names.ts';
import { castDown } from '../raycast.ts';
import { angleBetween, axisY, axisZ, translation, type SceneNode } from '../scene.ts';
import { GUIDE, HAGN_KN5, HAGN_UI, RA_ATLAS, RA_SURFACE, RA_TIMING } from '../sources.ts';
import { isPhysical } from '../surface.ts';
import { code } from '../text.ts';
import type { Draft, LayoutScene, Rule } from '../types.ts';

const PIT = numbered('AC_PIT');
const START = numbered('AC_START');
const GATES = numbered('AC_TIME', '_[LR]');
const UP: Vec3 = [0, 1, 0];

/** The base nodes the game would use as spawns. */
const spawnsOf = ({ nodes }: LayoutScene) =>
  [...firstByName(nodes.filter(({ node }) => node.kind === 'base' && isSpawn(node.name))).values()];

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/port/tracks.md (stock tracks without a start grid)
export const R01: Rule = {
  id: 'R01', title: 'Required spawns or gates are missing', source: GUIDE, scope: 'layout',
  advice: {
    consequence: 'A session may not start without a pit spawn. Without gates no lap is timed, and without start or hotlap spawns those modes have nowhere to place the car.',
    fix: 'Add an empty (Add > Empty > Arrows) for each missing name and give it exactly that name. Put a spawn about 1 m above the road, upright and facing the driving direction. A gate is two empties at road height, one on each side of the track: `_L` on the driver\'s left and `_R` on the right.',
    ask: 'Where should the missing spawns or gates be, and which way is the track driven, if the scene does not show it?',
    done: 'Each missing name exists once as an empty that is part of the export.',
  },
  check({ nodes }) {
    const names = firstByName(nodes);
    const none = (pattern: RegExp) => ![...names.keys()].some((name) => pattern.test(name));
    const findings: Draft[] = [];
    if (none(PIT)) findings.push({ severity: 'error', message: 'There is no `AC_PIT_0`. Every track needs at least one pit spawn.' });
    if (none(GATES) && none(/^AC_(AB_START|AB_FINISH|OPEN_FINISH)_[LR]$/)) {
      findings.push({
        severity: 'error',
        message: 'There are no timing gates: neither `AC_TIME_0_L`/`_R` (circuit) nor `AC_AB_START_L`/`_R` with `AC_AB_FINISH_L`/`_R` (A to B).',
      });
    }
    if (isAtoB(names)) {
      for (const [have, lack] of [['START', 'FINISH'], ['FINISH', 'START']] as const) {
        if (none(new RegExp(`^AC_AB_${lack}_[LR]$`))) {
          findings.push({ severity: 'error', message: `There is an \`AC_AB_${have}\` gate but no \`AC_AB_${lack}_L\`/\`_R\`. An A-to-B track needs both gates.` });
        }
      }
    } else if (none(START)) {
      findings.push({ severity: 'warning', message: 'There is no `AC_START_0`. Sessions with a start grid have nowhere to place cars.' });
    }
    if (none(numbered('AC_HOTLAP_START'))) {
      findings.push({ severity: 'warning', message: 'There is no `AC_HOTLAP_START_0`, the start position for hotlap mode.' });
    }
    return findings;
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
export const R02: Rule = {
  id: 'R02', title: 'Not the objects recommended for a circuit', source: GUIDE, scope: 'layout',
  advice: {
    consequence: 'Probably none. The guide calls these the recommended minimum, and some tracks that come with the game have fewer.',
    fix: 'Add the missing empties next to the ones with number 0, with the next number in the name. Leave extra gates as they are.',
    ask: 'Is the extra pit, start or gate wanted at all?',
    done: 'The names in the finding exist as empties, or the person has said that they are not wanted.',
  },
  check({ nodes }) {
    const names = firstByName(nodes);
    if (isAtoB(names)) return [];
    const findings: Draft[] = [];
    // A missing number 0 is R01 or R03.
    const missing = [['AC_PIT_0', 'AC_PIT_1'], ['AC_START_0', 'AC_START_1'], ['AC_TIME_0_L', 'AC_TIME_1_L'], ['AC_TIME_0_R', 'AC_TIME_1_R']]
      .flatMap(([first = '', second = '']) => names.has(first) && !names.has(second) ? [code(second)] : []);
    if (missing.length > 0) {
      findings.push({ severity: 'info', message: `The guide recommends two pits, two starts and two gates. Missing: ${missing.join(', ')}.` });
    }
    const gates = numbersOf(names.keys(), GATES).length;
    if (gates > 3) {
      findings.push({ severity: 'info', message: `There are ${gates} timing gates. The standard split times app is reported to show at most three.` });
    }
    return findings;
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/timing.rs (stops at a gap)
export const R03: Rule = {
  id: 'R03', title: 'Numbering has gaps or leading zeros', source: RA_TIMING, scope: 'layout',
  advice: {
    consequence: 'The game counts from 0 and stops at the first missing number, so every spawn or gate after a gap is ignored. A name with a leading zero is not found.',
    fix: 'Rename the empties so each series runs 0, 1, 2 and so on without gaps or leading zeros, for example `AC_PIT_7` and not `AC_PIT_07`. Keep the order, and rename `_L` and `_R` of a gate together. Blender adds `.001` when a name is taken, so free the new name first.',
    done: 'Sorted by number, each series starts at 0 and has no gap, and no name ends in `.001`.',
  },
  check({ nodes }) {
    const names = firstByName(nodes);
    const findings: Draft[] = [];
    for (const [name, at] of names) {
      const fixed = withoutLeadingZeros(name);
      if (fixed !== name && /^AC_(START|PIT|HOTLAP_START|TIME_ATTACK|TIME)_/.test(name) && isKnown(fixed)) {
        findings.push({ severity: 'error', at, message: `${code(name)} has a leading zero, so the game does not find it. Use ${code(fixed)}.` });
      }
    }
    for (const [prefix, suffix] of [['AC_START', ''], ['AC_PIT', ''], ['AC_HOTLAP_START', ''], ['AC_TIME_ATTACK', ''], ['AC_TIME', '_[LR]']] as const) {
      const pattern = numbered(prefix, suffix);
      const numbers = numbersOf(names.keys(), pattern);
      const count = countFromZero(numbers);
      if (count === numbers.length) continue;
      const firstLost = [...names].find(([name]) => Number(pattern.exec(name)?.[1]) === numbers[count]);
      findings.push({
        severity: 'error', ...(firstLost && { at: firstLost[1] }),
        message: `\`${prefix}_${count}\` is missing. The game stops counting there, so ${numbers.length - count} later ${prefix} number(s) are not used: ${numbers.slice(count).join(', ')}.`,
      });
    }
    return findings;
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/ui/ui_track-json
export const R04: Rule = {
  id: 'R04', title: 'Too few pits, or no usable `pitboxes`', source: HAGN_UI, scope: 'layout',
  advice: {
    consequence: 'Servers and launchers offer more cars than there are places in the pits. What happens to the extra cars is not known.',
    fix: 'Either add `AC_PIT_n` empties until the count matches, or lower `pitboxes` in the `ui_track.json` of the layout. If `pitboxes` is missing, set it to the number of pits, as text: `"pitboxes": "24"`.',
    ask: 'Which number is right: the one in `ui_track.json` or the number of pits in the scene?',
    done: 'The number of `AC_PIT_n` from 0 without a gap is at least `pitboxes` in every layout named below.',
  },
  check({ layout, nodes }) {
    if (layout.uiError !== undefined || layout.missing.some((path) => path.endsWith('ui_track.json'))) return []; // R22
    if (layout.pitboxes === undefined) {
      return [{ severity: 'warning', message: '`pitboxes` in `ui_track.json` is missing or not a whole number, so the pit count was not checked.' }];
    }
    const pits = countFromZero(numbersOf(firstByName(nodes).keys(), PIT));
    return pits >= layout.pitboxes ? [] : [{
      severity: 'error',
      message: `\`ui_track.json\` promises ${layout.pitboxes} pitboxes, but only ${pits} \`AC_PIT_n\` count from 0 without a gap.`,
    }];
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
export const R05: Rule = {
  id: 'R05', title: 'Fewer starts than pits', source: HAGN_KN5, scope: 'layout',
  advice: {
    consequence: 'A race with a full field has cars without a place on the grid.',
    fix: 'Add `AC_START_n` empties with the next numbers, continuing the pattern of the grid, upright and facing the driving direction.',
    ask: 'Is the layout meant for races with a full grid? Layouts for drifting or free driving can be right with fewer starts.',
    done: 'There are as many `AC_START_n` as `AC_PIT_n`, both counted from 0.',
  },
  check({ nodes }) {
    const names = firstByName(nodes);
    const starts = countFromZero(numbersOf(names.keys(), START));
    const pits = countFromZero(numbersOf(names.keys(), PIT));
    // No start at all is R01 or R03.
    return isAtoB(names) || starts === 0 || starts >= pits ? [] : [{
      severity: 'warning', message: `There are ${starts} start positions for ${pits} pits. Every car on the grid needs its own \`AC_START_n\`.`,
    }];
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/timing.rs
export const R06: Rule = {
  id: 'R06', title: 'Gate without its `_L` or `_R`', source: HAGN_KN5, scope: 'layout',
  advice: {
    consequence: 'The game stops at the first gate that is not complete. That gate and every later one do not count, so laps or sectors are not timed.',
    fix: 'Add the missing empty on the other side of the track: `_L` is on the driver\'s left and `_R` on the right. If it exists under a slightly different name, rename it instead.',
    done: 'Every gate has both `_L` and `_R`, one on each side of the track.',
  },
  check({ nodes }) {
    const names = firstByName(nodes);
    return [...names].flatMap(([name, at]): Draft[] => {
      if (!/^AC_(TIME_(0|[1-9]\d*)|AB_START|AB_FINISH|OPEN_FINISH)_[LR]$/.test(name)) return [];
      const other = name.slice(0, -1) + (name.endsWith('L') ? 'R' : 'L');
      if (names.has(other)) return [];
      const later = name.startsWith('AC_TIME_') ? ' and every later `AC_TIME` gate' : '';
      return [{ severity: 'error', at, message: `${code(name)} has no matching ${code(other)}, so this gate${later} does not work.` }];
    });
  },
};

// https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
// https://assettocorsamods.net/goto/post?id=20391 (AC_PIT_0.001)
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md (AC_ nodes are hidden)
export const R07: Rule = {
  id: 'R07', title: 'Unknown `AC_` name', source: RA_SURFACE, scope: 'file',
  advice: {
    consequence: 'A name that is almost right is not found, so that spawn or gate does not exist for the game. Every object with a name starting with `AC_` is reported to be hidden, and one guide says that unknown names can stop the track from loading.',
    fix: 'If the finding suggests a name, rename the object to exactly that, with the same capitals. Blender adds `.001` when a name is taken, so first find out what holds the name. If the object is something to look at, give it a name that does not start with `AC_`.',
    ask: 'What is the object for, if the finding suggests no name? It can belong to a script or to an extension such as Custom Shaders Patch.',
    done: 'The name is exactly as suggested, or no longer starts with `AC_`.',
  },
  check({ nodes, audioNodes }) {
    return nodes.flatMap((at): Draft[] => {
      const { name, kind } = at.node;
      // A marker is often a dummy with a mesh of any name below it.
      if (isKnown(name) || audioNodes.has(name) || (kind !== 'base' && at.belowAc)) return [];
      const intended = intendedName(name);
      if (intended !== undefined) {
        // Only a leading zero is R03.
        return withoutLeadingZeros(name) === intended ? []
          : [{ severity: 'error', at, message: `${code(name)} looks like ${code(intended)}, but the game only finds the exact name.` }];
      }
      return name.startsWith('AC_') ? [{
        severity: 'warning', at,
        message: `${code(name)} is not a documented \`AC_\` name.`,
        explanation: 'The game is reported to hide every node that starts with `AC_`. One guide says unknown names can stop loading.',
      }] : [];
    });
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/loader.rs
export const R08: Rule = {
  id: 'R08', title: 'Spawn is a mesh, or exists twice', source: GUIDE, scope: 'layout',
  advice: {
    consequence: 'A spawn that is only a mesh has no position of its own, so cars could start at the origin of the track. Of two spawns with the same name only the first is used.',
    fix: 'For a mesh: add an empty with the same position, direction and name, and delete the mesh or make it a child of the empty under another name. For a double: remove the one that is not wanted, or give it the next free number.',
    ask: 'Which of the two spawns is the right one, if the name exists twice?',
    done: 'Each spawn name exists once among all the files of the layout, and it is an empty.',
  },
  check({ nodes }) {
    const spawns = nodes.filter(({ node }) => isSpawn(node.name));
    const bases = spawns.filter(({ node }) => node.kind === 'base');
    const first = firstByName(bases);
    return [
      ...[...firstByName(spawns)].filter(([name]) => !first.has(name)).map(([name, at]): Draft => ({
        severity: 'error', at,
        message: `${code(name)} is a mesh without a dummy. A mesh has no position or direction of its own in a kn5, so the spawn would end up at the origin.`,
      })),
      ...bases.filter((at) => first.get(at.node.name) !== at).map((at): Draft => ({
        severity: 'warning', at,
        message: `${code(at.node.name)} exists more than once. The first one, in ${code(first.get(at.node.name)?.file ?? '')}, is used and this one is ignored.`,
      })),
    ];
  },
};

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/ (Y up, Z forward). Both limits are our own.
export const R09: Rule = {
  id: 'R09', title: 'Spawn does not stand upright', source: GUIDE, scope: 'file',
  advice: {
    consequence: 'The car could be placed facing the wrong way or leaning.',
    fix: 'Rotate the empty so it stands upright: in the kn5 its local +Y axis points up and its local +Z in the driving direction. A lean of 90° usually means that the axes were not converted for the game. If the scale is 0 on any axis, set it to 1.',
    done: 'The axes of the empty match those of a spawn without a finding.',
  },
  check({ nodes }) {
    return nodes.flatMap((at): Draft[] => {
      if (at.node.kind !== 'base' || !isSpawn(at.node.name)) return [];
      const angle = angleBetween(axisY(at.node.transform), UP);
      if (angle <= 15) return [];
      if (Number.isNaN(angle)) return [{ severity: 'error', at, message: `${code(at.node.name)} has no direction: its scale is zero or not a number.` }];
      return [{
        severity: angle > 45 ? 'error' : 'warning', at,
        message: `The Y axis of ${code(at.node.name)} leans ${angle.toFixed(0)}° from straight up. It should point up, with Z in the driving direction.`,
      }];
    });
  },
};

/** Our own limit: less is a spawn set slightly into the ground, which the game's ray corrects. */
const ROOF_HEIGHT = 0.5;

// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/timing.rs
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md
export const R10: Rule = {
  id: 'R10', title: 'Roof over a spawn, or no ground below it', source: RA_TIMING, scope: 'layout',
  advice: {
    consequence: 'The game is reported to put each car on the first physical surface below a point 10 m above its spawn. Under a physical roof the car can start on top of the roof. Without ground it can fall.',
    fix: 'For a roof: keep it visible but take away its physics above the spawns. Separate the roof faces from the mesh (Edit Mode, P > Selection) and give the new object a name that does not start with a number. Keep the walls physical. For missing ground: put the spawn about 1 m above the road, or check that the road below has a name such as `1ROAD_main` and faces up (Mesh > Normals > Recalculate Outside).',
    ask: 'May the roof lose its physics, or should the spawns move out from under it instead? Some tracks have their pits in a garage on purpose.',
    done: 'No mesh with a name that starts with a number has a face that points up between 0.5 and 10 m above the spawn, and there is one below it.',
  },
  check(scene) {
    const meshes = scene.nodes.filter(({ node }) => isPhysical(node));
    if (meshes.length === 0) return []; // R12
    const spawns = spawnsOf(scene);
    const hits = castDown(spawns.map(({ world }) => translation(world)), meshes);
    return spawns.flatMap((at, i): Draft[] => {
      const hit = hits[i];
      const name = at.node.name;
      if (!hit) {
        return [{ severity: 'error', at, message: `No physical surface that faces up was found from 10 m above to 90 m below ${code(name)}, so there is nothing to stand on.` }];
      }
      const above = hit.y - translation(at.world)[1];
      return above <= ROOF_HEIGHT ? [] : [{
        severity: 'warning', at, related: hit.mesh,
        message: `${code(hit.mesh.node.name)} is ${above.toFixed(1)} m above ${code(name)}.`,
        explanation: 'The game is reported to place each car on the first physical surface below a point 10 m above the spawn. Cars could start on top of these.',
      }];
    });
  },
};

/** Our own limit: further apart, the track can turn around between them. */
const NEAR_GATE = 300;
/** Our own limit: a mistake turns the start by 180°, while one near 90° just stands sideways to the lap, like in a garage. */
const REVERSED = 135;

// https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/ (Z forward, _L on the driver's left)
// https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md (gates count in one direction)
export const R11: Rule = {
  id: 'R11', title: 'Start and gate 0 point in different directions', source: RA_ATLAS, scope: 'layout',
  advice: {
    consequence: 'Cars start against the driving direction, or gate 0 does not count laps because it only works in one direction.',
    fix: 'Look at which one is wrong. If the start faces the wrong way, turn `AC_START_0` and the rest of the grid by 180° about the vertical axis. If the gate is wrong, swap the names of `AC_TIME_0_L` and `AC_TIME_0_R` so that `_L` is on the driver\'s left.',
    ask: 'Which way is the track driven, if the scene does not show it?',
    done: 'Seen from above in the driving direction, the start points forward and `AC_TIME_0_L` is on the left.',
  },
  check({ nodes }) {
    const bases = firstByName(nodes.filter(({ node }) => node.kind === 'base'));
    const start = bases.get('AC_START_0');
    const left = bases.get('AC_TIME_0_L');
    const right = bases.get('AC_TIME_0_R');
    if (isAtoB(bases) || !start || !left || !right) return [];
    const [l, r, s] = [left, right, start].map(({ world }) => translation(world)) as [Vec3, Vec3, Vec3];
    if (Math.hypot(s[0] - (l[0] + r[0]) / 2, s[2] - (l[2] + r[2]) / 2) > NEAR_GATE) return [];
    const level = (at: SceneNode): Vec3 => { const [x, , z] = axisZ(at.world); return [x, 0, z]; };
    // A grid that points several ways, like a kart paddock, says nothing about the direction of the lap.
    if ([...bases].some(([name, at]) => START.test(name) && angleBetween(level(at), level(start)) > 90)) return [];
    // Right-handed with Y up: forward = left x up.
    const angle = angleBetween(level(start), [r[2] - l[2], 0, l[0] - r[0]]);
    return angle > REVERSED ? [{
      severity: 'warning', at: start,
      message: `\`AC_START_0\` points ${angle.toFixed(0)}° away from the direction of gate 0. Either the start is turned around, or \`AC_TIME_0_L\` and \`AC_TIME_0_R\` are swapped (\`_L\` is on the driver's left).`,
    }] : [];
  },
};
