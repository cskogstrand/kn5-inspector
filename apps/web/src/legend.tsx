import type { Surface } from '@kn5-inspector/track-folder';
import { useMemo } from 'preact/hooks';
import type { Row } from './rows.ts';
import { SURFACE_STYLES, surfaceLegend } from './surfaces.ts';

/** What the colours and patterns of the surface mode mean, with the number of meshes in the layout. */
export function Legend({ rows, surfaces, isFolder }: { rows: readonly Row[]; surfaces: readonly Surface[]; isFolder: boolean }) {
  const lines = useMemo(() => surfaceLegend(rows, surfaces), [rows, surfaces]);
  return (
    <details class="legend" open={!matchMedia('(max-width: 760px)').matches}>
      <summary>What the colours mean</summary>
      <dl>
        {lines.map(({ kind, count, undrawn, keys }) => {
          const { label, color, second } = SURFACE_STYLES[kind];
          return (
            <div key={kind} class={count === 0 ? 'empty' : ''}>
              <dt><span class={`swatch ${kind}`} style={{ '--first': color, '--second': second }} />{label}{keys.length > 0 && `: ${keys.join(', ')}`}</dt>
              <dd>{count.toLocaleString('en')}{undrawn > 0 && kind !== 'none' && <small>{undrawn} invisible in game</small>}</dd>
            </div>
          );
        })}
      </dl>
      <p>Physics is shown also where the game draws nothing. Through the gaps in “No physics” you see the physics behind it, if there is any.</p>
      {!isFolder && <p>Only the built-in surfaces are known. Open the track folder to include its surfaces.ini.</p>}
    </details>
  );
}
