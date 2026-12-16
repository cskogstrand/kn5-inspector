import { useEffect, useRef } from 'preact/hooks';

/** Letters that are not among W A S D Q E, which move the camera. The buttons show them. */
export type Shortcut = 'n' | 'p' | 'h' | 'Escape';

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented'>;

/** Undefined when the key belongs to something else: a field, the browser, or who has used it already. */
export function shortcutFor({ key, ctrlKey, metaKey, altKey, defaultPrevented }: Press, isField: boolean): Shortcut | undefined {
  if (isField || ctrlKey || metaKey || altKey || defaultPrevented) return undefined;
  const name = key.length === 1 ? key.toLowerCase() : key;
  return name === 'n' || name === 'p' || name === 'h' || name === 'Escape' ? name : undefined;
}

/** A list picks an option by its letter, and the search field has its own Escape. */
const isField = (target: EventTarget | null) => target instanceof HTMLElement
  && (target.isContentEditable || target.matches('select, textarea, input:not([type="checkbox"], [type="file"])'));

export function useShortcuts(actions: Partial<Record<Shortcut, () => void>>): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Escape closes that first.
      if (document.querySelector(':popover-open')) return;
      const shortcut = shortcutFor(event, isField(event.target));
      if (shortcut) latest.current[shortcut]?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => { window.removeEventListener('keydown', onKeyDown); };
  }, []);
}
