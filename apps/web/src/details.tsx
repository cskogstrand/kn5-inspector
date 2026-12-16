import { useState } from 'preact/hooks';
import type { Surface } from '@kn5-inspector/track-folder';
import type { Row } from './rows.ts';
import { describeSurface } from './surfaces.ts';
import { describe } from './tree.tsx';

/** Everything the file says about one node. With `canFold` it starts as one line, so it leaves room for the list above. */
export function Details({ row, surfaces, canFold, onClose }: { row: Row; surfaces: readonly Surface[]; canFold: boolean; onClose: () => void }) {
  const [isOpen, setIsOpen] = useState(!canFold);
  const { node, material } = row;
  const flags = Object.entries({ active: node.active, ...(node.kind !== 'base' && node.flags), ...(node.kind === 'mesh' && { renderable: node.renderable }) });
  const facts: [string, string][] = [['Type', `${describe(row)} (${node.kind})`]];
  if (node.kind === 'base') {
    facts.push(['Children', count(node.children.length)]);
    facts.push(['Position', [12, 13, 14].map((i) => (row.world[i] ?? 0).toFixed(2)).join(', ')]);
  } else {
    facts.push(
      ['Surface', describeSurface(node, surfaces)],
      ['Size', `${count(node.positions.length / 3)} vertices, ${count(node.indices.length / 3)} triangles`],
      ['Material', material ? `${material.name} (${material.shader})` : `number ${node.materialId}, not in the file`],
      ['Layer', String(node.layer)],
      ['LOD', node.lodOut > 0 ? `${metres(node.lodIn)} to ${metres(node.lodOut)} m` : node.lodIn > 0 ? `from ${metres(node.lodIn)} m` : 'any distance'],
    );
  }
  return (
    <section class="details" aria-label="Selected node">
      <div class="head"><h2 title={row.label}>{row.label}</h2>{canFold && <button type="button" aria-expanded={isOpen} onClick={() => { setIsOpen(!isOpen); }}>Details</button>}<button type="button" onClick={onClose}>Deselect <kbd>Esc</kbd></button></div>
      <dl hidden={!isOpen}>
        {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        <div><dt>Flags</dt><dd>{flags.map(([name, on]) => <span key={name} class={on ? 'flag' : 'flag off'}>{on ? name : `not ${name}`}</span>)}</dd></div>
        <div><dt>File</dt><dd>{row.file}, node {row.index}</dd></div>
      </dl>
    </section>
  );
}

const count = (value: number) => value.toLocaleString('en');
const metres = (value: number) => String(Math.round(value * 10) / 10);
