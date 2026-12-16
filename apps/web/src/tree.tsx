import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isShown, type Filter, type Row } from './rows.ts';

const ROW_HEIGHT = matchMedia('(pointer: coarse)').matches ? 44 : 24;
/** Extra rows above and below what is visible, so scrolling does not show gaps. */
const MARGIN = 10;

type Props = {
  rows: Row[];
  open: ReadonlySet<Row>;
  searching: boolean;
  filter: Filter;
  selected: Row | undefined;
  onSelect: (row: Row) => void;
  onToggle: (row: Row) => void;
  onToggleHidden: (row: Row) => void;
};

/** Only the rows in view are in the page, so the number of nodes does not matter. */
export function Tree({ rows, open, searching, filter, selected, onSelect, onToggle, onToggleHidden }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const at = selected ? rows.indexOf(selected) : -1;

  useEffect(() => {
    const element = box.current as HTMLDivElement;
    const measure = () => { setView({ top: element.scrollTop, height: element.clientHeight }); };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, []);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || at < 0) return;
    const top = at * ROW_HEIGHT;
    const isVisible = top >= element.scrollTop && top + ROW_HEIGHT <= element.scrollTop + element.clientHeight;
    if (!isVisible) element.scrollTop = top - element.clientHeight / 2;
  }, [selected, at]);

  const onKeyDown = (event: KeyboardEvent) => {
    const row = rows[at];
    const isOpen = row !== undefined && (searching || open.has(row));
    const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (move !== undefined) {
      const next = rows[Math.max(0, Math.min(rows.length - 1, move))];
      if (next) onSelect(next);
    } else if (event.key === 'ArrowRight' && row && row.children.length > 0 && !isOpen) onToggle(row);
    else if (event.key === 'ArrowLeft' && row && isOpen && !searching && row.children.length > 0) onToggle(row);
    else if (event.key === 'ArrowLeft' && row?.parent) onSelect(row.parent);
    else if (event.key === ' ' && row) onToggleHidden(row);
    else return;
    event.preventDefault();
  };

  const first = Math.max(0, Math.floor(view.top / ROW_HEIGHT) - MARGIN);
  const last = Math.ceil((view.top + view.height) / ROW_HEIGHT) + MARGIN;
  return (
    <div class="tree" role="tree" aria-label="Scene tree" tabIndex={0} ref={box} onKeyDown={onKeyDown}
      aria-activedescendant={at >= 0 ? `row-${at}` : undefined}
      onScroll={(event) => { setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight }); }}>
      <div style={{ height: `${rows.length * ROW_HEIGHT}px` }}>
        {rows.slice(first, last).map((row, i) => {
          const index = first + i;
          const isOpen = searching || open.has(row);
          const hasChildren = row.children.length > 0;
          const shown = isShown(row, filter);
          return (
            <div key={`${row.file}#${row.index}@${index}`} id={`row-${index}`} role="treeitem" aria-level={row.depth + 1} aria-selected={row === selected}
              aria-expanded={hasChildren ? isOpen : undefined} aria-setsize={rows.length} aria-posinset={index + 1}
              class={shown ? '' : 'off'} title={row.label} aria-label={row.label}
              style={{ top: `${index * ROW_HEIGHT}px`, height: `${ROW_HEIGHT}px`, paddingLeft: `${row.depth * 12}px` }} onClick={() => { onSelect(row); }}>
              {hasChildren && !searching
                ? <button type="button" class="twist" tabIndex={-1} aria-label={isOpen ? 'Close' : 'Open'}
                  onClick={(event) => { event.stopPropagation(); onToggle(row); }}>{isOpen ? '▾' : '▸'}</button>
                : <span class="twist" />}
              <span class={`kind ${row.group ?? 'none'}`} title={describe(row)} />
              <span class="name">{row.label}</span>
              <span class="side">{row.node.kind === 'base' ? (hasChildren ? row.children.length : '') : row.material?.name ?? 'no material'}</span>
              {row.node.kind !== 'base' && <span class="count">{(row.node.indices.length / 3).toLocaleString('en')}</span>}
              <button type="button" class="eye" tabIndex={-1} aria-pressed={filter.hidden.has(row)} aria-label={`Hide ${row.label}`}
                onClick={(event) => { event.stopPropagation(); onToggleHidden(row); }}>{filter.hidden.has(row) ? 'Show' : 'Hide'}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const GROUP_NAMES = { physical: 'Physical mesh', visual: 'Visual mesh', ac: 'AC object' };
export const describe = (row: Row) => row.group ? GROUP_NAMES[row.group] : row.parent ? 'Group node' : 'File';
