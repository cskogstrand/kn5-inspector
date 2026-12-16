import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SURFACE_KINDS } from '../src/surfaces.ts';
import { applyTheme, readTheme } from '../src/theme.ts';

const memory = (value: string | null = null) => {
  const store = { value, getItem: () => store.value, setItem: (_: string, next: string) => { store.value = next; } };
  return store as unknown as Storage & { value: string | null };
};
const blocked = (): Storage => { throw new Error('blocked'); };

test('the choice is remembered, and anything unknown follows the system', () => {
  const storage = memory();
  expect(readTheme(() => storage)).toBe('system');
  const root = { dataset: {} as DOMStringMap };
  for (const theme of ['dark', 'light', 'system'] as const) {
    applyTheme(theme, root, () => storage);
    expect([root.dataset['theme'], readTheme(() => storage)]).toEqual([theme, theme]);
  }
  expect(readTheme(() => memory('purple'))).toBe('system');
});

test('works when the browser blocks storage', () => {
  const root = { dataset: {} as DOMStringMap };
  applyTheme('dark', root, blocked);
  expect(root.dataset['theme']).toBe('dark');
  expect(readTheme(blocked)).toBe('system');
});

const css = readFileSync(join(import.meta.dirname, '../src/style.css'), 'utf8');
const colors = new Map([...css.matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\);/g)].map(([, name, light, dark]) => [name, { light, dark }]));
const linear = (channel: number) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
const luminance = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => sum + weight * linear(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255), 0);

describe.each(['light', 'dark'] as const)('contrast in the %s theme', (theme) => {
  const contrast = (a: string, b: string) => {
    const [x, y] = [a, b].map((name) => {
      const color = colors.get(name)?.[theme];
      if (!color) throw new Error(`no --${name}`);
      return luminance(color);
    }) as [number, number];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const atLeast = (limit: number, pairs: [string, string][]) => {
    expect(pairs.map(([a, b]) => `${a} on ${b}: ${contrast(a, b).toFixed(2)}`).filter((line) => parseFloat(line.split(': ')[1] ?? '') < limit)).toEqual([]);
  };
  const on = (names: string[], grounds: string[]) => grounds.flatMap((ground) => names.map((name): [string, string] => [name, ground]));

  test('text has 4.5:1', () => {
    atLeast(4.5, [
      ...on(['ink', 'quiet', 'pick'], ['paper', 'raised', 'hover', 'pick-soft']),
      ...on(['error'], ['paper']), ['warn', 'warn-soft'], ['on-pick', 'pick'],
    ]);
  });
  test('controls, icons, selection and markers have 3:1', () => {
    atLeast(3, [
      ...on(['edge'], ['paper', 'raised']), ...on(['pick'], ['sky', 'paper']), ...on(['warning', 'mesh', 'visual', 'spawn'], ['paper', 'pick-soft']),
      ...on(['start', 'pit', 'hotlap', 'gate', 'up', 'marked'], ['sky']), ['marked', 'marked-2'],
    ]);
  });
  test('what has no physics does not look like the road below it', () => {
    atLeast(2, [['s-none', 's-road']]);
  });
  test('each surface has 3:1 against the 3D background in its colour or its pattern', () => {
    const weak = SURFACE_KINDS.filter((kind) => Math.max(contrast(`s-${kind}`, 'sky'), kind === 'road' || kind === 'none' ? 0 : contrast(`s-${kind}-2`, 'sky')) < 3);
    expect(weak).toEqual([]);
  });
});
