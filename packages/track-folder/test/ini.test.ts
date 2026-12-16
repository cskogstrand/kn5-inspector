import { expect, test } from 'vitest';
import { numbered, parseIni } from '../src/ini.ts';

const read = (text: string) => Object.fromEntries([...parseIni(text)].map(([name, keys]) => [name, Object.fromEntries(keys)]));

test('reads sections and keys, with CRLF, comments and blank lines', () => {
  expect(read('; top\r\n[A]\r\nX=1 ; one\r\n\r\n;Y=2\r\n[B]\r\nZ=a=b\r\n')).toEqual({ A: { X: '1' }, B: { Z: 'a=b' } });
});

test('follows the game: first value wins, a repeated section starts over, keys are not trimmed', () => {
  expect(read('[A]\nX=\nX=1\nX=2')).toEqual({ A: { X: '1' } });
  expect(read('[A]\nX=1\n[A]\nY=2')).toEqual({ A: { Y: '2' } });
  expect(read('[A]\nX = 1')).toEqual({ A: { 'X ': ' 1' } });
});

test('ignores text that is not ini', () => {
  expect(read('')).toEqual({});
  expect(read('X=1\nhello\n\0\u0001=\n[A]\njunk')).toEqual({ A: {} });
  expect(read('[__proto__]\nX=1')).toEqual(Object.fromEntries([['__proto__', { X: '1' }]]));
});

test('numbered sections stop at the first gap', () => {
  expect(numbered(parseIni('[M_1]\nX=b\n[M_0]\nX=a\n[M_3]\nX=d'), 'M').map((keys) => keys.get('X'))).toEqual(['a', 'b']);
});
