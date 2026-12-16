import type { Surface } from '@kn5-inspector/track-folder';
import { useMemo } from 'preact/hooks';
import { COMPACT } from './media.ts';
import type { Row } from './rows.ts';
import { onlyKind, SURFACE_STYLES, surfaceLegend, type SurfaceKind } from './surfaces.ts';

/** What the colours and patterns of the surface mode mean, with the number of meshes in the layout, and which of them are shown. */
export function Legend({ rows, surfaces, isFolder, off, onToggle, onOnly }: {
  rows: readonly Row[]; surfaces: readonly Surface[]; isFolder: boolean;
  off: ReadonlySet<SurfaceKind>; onToggle: (kind: SurfaceKind) => void; onOnly: (kind: SurfaceKind) => void;
}) {
  const lines = useMemo(() => surfaceLegend(rows, surfaces), [rows, surfaces]);
  const only = onlyKind(off);
  return (
    <details class="legend" open={!matchMedia(COMPACT).matches}>
      <summary>Colours, and what is shown</summary>
      <ul>
        {lines.map(({ kind, count, undrawn, keys }) => {
          const { label } = SURFACE_STYLES[kind];
          return (
            <li key={kind} class={count === 0 ? 'empty' : ''}>
              <label>
                <input type="checkbox" checked={!off.has(kind)} disabled={count === 0} onChange={() => { onToggle(kind); }} />
                <span class={`swatch ${kind}`} />
                <span>{label}{keys.length > 0 && `: ${keys.join(', ')}`}</span>
                <span class="number">{count.toLocaleString('en')}{undrawn > 0 && kind !== 'none' && <small>{undrawn} invisible in game</small>}</span>
              </label>
              <button type="button" aria-pressed={only === kind} aria-label={`Only ${label}`} disabled={count === 0} onClick={() => { onOnly(kind); }}>Only</button>
            </li>
          );
        })}
      </ul>
      <p>Physics is shown also where the game draws nothing. Through the gaps in “No physics” you see the physics behind it, if there is any.</p>
      {!isFolder && <p>Only the built-in surfaces are known. Open the track folder to include its surfaces.ini.</p>}
    </details>
  );
}
