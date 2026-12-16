import { expect, test } from 'vitest';
import { shortcutFor } from '../src/keys.ts';

const press = (key: string, change = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...change });

test('shortcuts leave fields, the browser and the keys that move the camera alone', () => {
  expect(['n', 'P', 'h', 'Escape'].map((key) => shortcutFor(press(key), false))).toEqual(['n', 'p', 'h', 'Escape']);
  expect([...'wasdqe', 'Enter', ' ', 'ArrowDown'].map((key) => shortcutFor(press(key), false)).filter(Boolean)).toEqual([]);
  expect(shortcutFor(press('n'), true)).toBeUndefined();
  for (const used of ['ctrlKey', 'metaKey', 'altKey', 'defaultPrevented']) expect(shortcutFor(press('p', { [used]: true }), false)).toBeUndefined();
});
