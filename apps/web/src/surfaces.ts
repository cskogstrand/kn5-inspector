import type { Kn5Node } from '@kn5-inspector/kn5-parser';
import { BUILT_IN_SURFACES, type Surface } from '@kn5-inspector/track-folder';
import { matchSurfaces } from '@kn5-inspector/validator';
import { isMesh, type Row } from './rows.ts';

export type SurfaceKind = 'road' | 'grass' | 'kerb' | 'sand' | 'wall' | 'pit' | 'custom' | 'unknown' | 'none';

/**
 * How a kind looks in the 3D view and the legend. Each has its own pattern, so the colour is not needed to tell them apart.
 * `pattern` says in GLSL where `second` goes, with `p` in screen pixels. `style.css` draws the same in the legend.
 */
export const SURFACE_STYLES: Record<SurfaceKind, { label: string; color: string; second: string; pattern: string }> = {
  road: { label: 'ROAD', color: '#59636b', second: '#59636b', pattern: 'false' },
  grass: { label: 'GRASS', color: '#4f9a46', second: '#35702e', pattern: 'mod(p.y, 8.) < 2.' },
  kerb: { label: 'KERB', color: '#d8402f', second: '#ffffff', pattern: 'mod(p.x, 8.) < 4.' },
  sand: { label: 'SAND', color: '#e3b04b', second: '#8f6715', pattern: 'length(mod(p, 8.) - 4.) < 1.6' },
  wall: { label: 'WALL', color: '#3b62b8', second: '#a9c0f2', pattern: 'mod(p.x, 8.) < 1. || mod(p.y, 8.) < 1.' },
  pit: { label: 'Pit lane', color: '#1fa3a8', second: '#0c5f63', pattern: 'mod(p.x - p.y, 8.) < 3.' },
  custom: { label: 'Custom surface', color: '#8a56b5', second: '#d9bdf0', pattern: 'mod(p.x + p.y, 12.) < 3.' },
  unknown: { label: 'No key, or several', color: '#f01fc0', second: '#2a0022', pattern: '(mod(p.x, 12.) < 6.) == (mod(p.y, 12.) < 6.)' },
  // Gaps instead of a second colour: they show the physics below, or that there is none.
  none: { label: 'No physics', color: '#ffffff', second: 'transparent', pattern: 'mod(p.x + p.y, 8.) < 4.' },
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
