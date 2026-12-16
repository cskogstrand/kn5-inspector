import { expect, test } from 'vitest';
import { decodeDxt } from '../src/dxt.ts';

const RED = [0x00, 0xf8], BLUE = [0x1f, 0x00];
const pixel = (image: Uint8Array, at: number) => [...image.subarray(at * 4, at * 4 + 4)];

test('DXT1 with the first colour above the second blends in thirds', () => {
  // The first row uses codes 0, 1, 2 and 3.
  const image = decodeDxt(Uint8Array.of(...RED, ...BLUE, 0b11100100, 0, 0, 0), 4, 4, 1);
  expect([0, 1, 2, 3].map((at) => pixel(image, at))).toEqual([[255, 0, 0, 255], [0, 0, 255, 255], [170, 0, 85, 255], [85, 0, 170, 255]]);
});

test('DXT1 the other way round has a halfway colour and a see-through one', () => {
  const image = decodeDxt(Uint8Array.of(...BLUE, ...RED, 0b11100100, 0, 0, 0), 4, 4, 1);
  expect([2, 3].map((at) => pixel(image, at))).toEqual([[127, 0, 127, 255], [0, 0, 0, 0]]);
});

test('DXT5 reads eight alpha steps', () => {
  // Codes 0, 1, 2, 7 for the first row: 0 | 1 << 3 | 2 << 6 | 7 << 9.
  const image = decodeDxt(Uint8Array.of(255, 0, 0x88, 0x0e, 0, 0, 0, 0, ...RED, ...BLUE, 0, 0, 0, 0), 4, 4, 5);
  expect([0, 1, 2, 3].map((at) => pixel(image, at)[3])).toEqual([255, 0, 218, 36]);
});

test('DXT3 reads four bits of alpha', () => {
  const image = decodeDxt(Uint8Array.of(0xf0, 0x08, 0, 0, 0, 0, 0, 0, ...RED, ...BLUE, 0, 0, 0, 0), 4, 4, 3);
  expect([0, 1, 2].map((at) => pixel(image, at)[3])).toEqual([0, 255, 136]);
});

test('a size that is not a multiple of 4 cuts off the rest of the last blocks', () => {
  const red = [...RED, ...BLUE, 0, 0, 0, 0], blue = [...BLUE, ...RED, 0, 0, 0, 0];
  const image = decodeDxt(Uint8Array.of(...red, ...blue), 5, 1, 1);
  expect(image).toHaveLength(20);
  expect([3, 4].map((at) => pixel(image, at))).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
});
