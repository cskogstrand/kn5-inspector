import type { Kn5Node } from '@kn5-inspector/kn5-parser';
import { BUILT_IN_SURFACES, type Surface } from '@kn5-inspector/track-folder';
import { matchSurfaces } from '@kn5-inspector/validator';
import { isMesh, type Row } from './rows.ts';

export type SurfaceKind = 'road' | 'grass' | 'kerb' | 'sand' | 'wall' | 'pit' | 'custom' | 'unknown' | 'none';

/**
 * How a kind looks in the 3D view and the legend. Each has its own pattern, so the colour is not needed to tell them apart.
 * `pattern` says in GLSL where the second colour goes, with `p` in screen pixels. `style.css` has the colours, `--s-road` and so on,
 * and draws the same patterns in the legend.
 */
export const SURFACE_STYLES: Record<SurfaceKind, { label: string; pattern: string }> = {
  road: { label: 'ROAD', pattern: 'false' },
  grass: { label: 'GRASS', pattern: 'mod(p.y, 8.) < 2.' },
  kerb: { label: 'KERB', pattern: 'mod(p.x, 8.) < 4.' },
  sand: { label: 'SAND', pattern: 'length(mod(p, 8.) - 4.) < 1.6' },
  wall: { label: 'WALL', pattern: 'mod(p.x, 8.) < 1. || mod(p.y, 8.) < 1.' },
  pit: { label: 'Pit lane', pattern: 'mod(p.x - p.y, 8.) < 3.' },
  custom: { label: 'Custom surface', pattern: 'mod(p.x + p.y, 12.) < 3.' },
  unknown: { label: 'No key, or several', pattern: '(mod(p.x, 12.) < 6.) == (mod(p.y, 12.) < 6.)' },
  // Gaps instead of a second colour: they show the physics below, or that there is none.
  none: { label: 'No physics', pattern: 'mod(p.x + p.y, 8.) < 6.' },
};
export const SURFACE_KINDS = Object.keys(SURFACE_STYLES) as SurfaceKind[];

const BUILT_IN = new Map(BUILT_IN_SURFACES.map(({ key }) => [key, key.toLowerCase() as SurfaceKind]));

export function surfaceKind(node: Kn5Node, surfaces: readonly Surface[]): SurfaceKind {
  const matches = matchSurfaces(node, surfaces);
  if (!matches) return 'none';
  const [only] = matches;
  if (!only || matches.length > 1) return 'unknown';
  return only.isPitlane ? 'pit' : BUILT_IN.get(only.key) ?? 'custom';
}

/** In words, for the selected mesh. */
export function describeSurface(node: Kn5Node, surfaces: readonly Surface[]): string {
  const keys = (matchSurfaces(node, surfaces) ?? []).map(({ key }) => key);
  const kind = surfaceKind(node, surfaces);
  if (kind === 'none') return 'none, this mesh has no physics';
  if (kind === 'unknown') return keys.length === 0 ? 'the name has no known key' : `unclear, the name has several keys: ${keys.join(', ')}`;
  return `${keys.join()}${kind === 'pit' ? ' (pit lane)' : kind === 'custom' ? ' (custom)' : ''}`;
}

/** What Physical and Visual stand for. They switch kinds, so they cannot say something else than the legend. */
export const GROUP_KINDS = { physical: SURFACE_KINDS.filter((kind) => kind !== 'none'), visual: ['none'] } as const satisfies Record<string, readonly SurfaceKind[]>;

/** Switches all of a group off, or on when any of it is off. */
export function toggleGroup(off: ReadonlySet<SurfaceKind>, group: keyof typeof GROUP_KINDS): Set<SurfaceKind> {
  const kinds: readonly SurfaceKind[] = GROUP_KINDS[group];
  const isOn = kinds.every((kind) => !off.has(kind));
  return new Set([...[...off].filter((kind) => !kinds.includes(kind)), ...(isOn ? kinds : [])]);
}

/** The meshes of these kinds. Those of AC objects have their own switch. */
export function rowsOfKinds(rows: readonly Row[], surfaces: readonly Surface[], kinds: ReadonlySet<SurfaceKind>): Set<Row> {
  return new Set(kinds.size === 0 ? [] : rows.filter(({ node, group }) => isMesh(node) && group !== 'ac' && kinds.has(surfaceKind(node, surfaces))));
}

/** The only kind that is not switched off. */
export const onlyKind = (off: ReadonlySet<SurfaceKind>) => off.size === SURFACE_KINDS.length - 1 ? SURFACE_KINDS.find((kind) => !off.has(kind)) : undefined;

/** Switches off every other kind, or all on again when that is how it was. */
export const toggleOnly = (off: ReadonlySet<SurfaceKind>, kind: SurfaceKind) => new Set(onlyKind(off) === kind ? [] : SURFACE_KINDS.filter((other) => other !== kind));

/** Everything someone has hidden, in words. Undefined when nothing is. What the game does not draw is not among it: that is how a track starts. */
export function describeOff(off: ReadonlySet<SurfaceKind>, ac = true, objects = 0): string | undefined {
  const isOff = (kinds: readonly SurfaceKind[]) => kinds.every((kind) => off.has(kind));
  const rest = [...(ac ? [] : ['AC objects']), ...(objects > 0 ? [objects === 1 ? '1 object' : `${objects} objects`] : [])];
  const only = onlyKind(off);
  if (only && only !== 'none') return `Only ${SURFACE_STYLES[only].label} is shown${rest.length > 0 ? `. Also hidden: ${rest.join(', ')}` : ''}`;
  const physical = isOff(GROUP_KINDS.physical) ? ['Physical'] : GROUP_KINDS.physical.filter((kind) => off.has(kind)).map((kind) => SURFACE_STYLES[kind].label);
  const hidden = [...physical, ...(isOff(GROUP_KINDS.visual) ? ['Visual'] : []), ...rest];
  return hidden.length > 0 ? `Hidden: ${hidden.join(', ')}` : undefined;
}

export type LegendLine = { kind: SurfaceKind; count: number; undrawn: number; keys: string[] };

/** Every kind, also those with no mesh: that there are none is worth knowing. `keys` is for kinds that can stand for several. */
export function surfaceLegend(rows: readonly Row[], surfaces: readonly Surface[]): LegendLine[] {
  const lines = new Map(SURFACE_KINDS.map((kind): [SurfaceKind, LegendLine] => [kind, { kind, count: 0, undrawn: 0, keys: [] }]));
  for (const { node, undrawn } of rows) {
    if (!isMesh(node)) continue;
    const line = lines.get(surfaceKind(node, surfaces)) as LegendLine;
    line.count++;
    if (undrawn) line.undrawn++;
    if (line.kind !== 'pit' && line.kind !== 'custom') continue;
    for (const { key } of matchSurfaces(node, surfaces) ?? []) if (!line.keys.includes(key)) line.keys.push(key);
  }
  return [...lines.values()];
}
