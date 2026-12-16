/** `system` follows the operating system. */
export type Theme = 'system' | 'light' | 'dark';

const KEY = 'theme';

export const parseTheme = (stored: string | null | undefined): Theme => stored === 'light' || stored === 'dark' ? stored : 'system';

/** The choice from last time. Storage can be blocked by the browser; then every visit starts with the system's theme. */
export function readTheme(storage: () => Storage = () => localStorage): Theme {
  try {
    return parseTheme(storage().getItem(KEY));
  } catch {
    return 'system';
  }
}

/** `style.css` picks the colours from `data-theme`. A script in `index.html` sets it before the first paint, with the same key. */
export function applyTheme(theme: Theme, root: { dataset: DOMStringMap } = document.documentElement, storage: () => Storage = () => localStorage): void {
  root.dataset['theme'] = theme;
  try {
    storage().setItem(KEY, theme);
  } catch {
    // The theme still changes, but is not remembered.
  }
}
