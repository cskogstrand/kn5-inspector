import { expect, test } from 'vitest';
import { fromDrop, fromHandles, fromPicker, readError } from '../src/input.ts';

const fileEntry = (name: string) => ({
  isFile: true, isDirectory: false, name, file: (done: (file: File) => void) => { done(new File(['x'], name)); },
});
/** `readEntries` gives a part at a time, and an empty list at the end. */
const folderEntry = (name: string, children: unknown[]) => ({
  isFile: false, isDirectory: true, name,
  createReader: () => {
    const left = [...children];
    return { readEntries: (done: (entries: unknown[]) => void) => { done(left.splice(0, 1)); } };
  },
});
const transfer = (...entries: unknown[]) =>
  ({ items: entries.map((entry) => ({ webkitGetAsEntry: () => entry })) }) as unknown as DataTransfer;

test('a dropped folder keeps every path relative to the folder', async () => {
  const dropped = transfer(folderEntry('spa', [fileEntry('spa.kn5'), folderEntry('data', [fileEntry('surfaces.ini'), fileEntry('b.ini')])]));
  const input = await fromDrop(dropped);
  expect(input).toMatchObject({ name: 'spa', isFolder: true });
  expect(input?.files.map((file) => file.path)).toEqual(['spa.kn5', 'data/surfaces.ini', 'data/b.ini']);
});

test('dropped files that are not kn5 are left out', async () => {
  const input = await fromDrop(transfer(fileEntry('a.kn5'), fileEntry('notes.txt'), fileEntry('B.KN5')));
  expect(input).toMatchObject({ name: '2 files', isFolder: false });
  expect(input?.files.map((file) => file.path)).toEqual(['a.kn5', 'B.KN5']);
  expect(await fromDrop(transfer(fileEntry('notes.txt')))).toBeUndefined();
});

test('the folder picker gives the same paths as a drop', () => {
  const file = Object.defineProperty(new File(['x'], 'surfaces.ini'), 'webkitRelativePath', { value: 'spa/data/surfaces.ini' });
  expect(fromPicker([file])).toMatchObject({ name: 'spa', isFolder: true, files: [{ path: 'data/surfaces.ini' }] });
  expect(fromPicker([new File(['x'], 'a.kn5')])).toMatchObject({ name: 'a.kn5', isFolder: false });
  expect(fromPicker([])).toBeUndefined();
});

test('a drop and the pickers of Chromium can be read again, an input cannot', async () => {
  const children = [fileEntry('a.kn5')];
  const dropped = await fromDrop(transfer(folderEntry('spa', children)));
  children.push(fileEntry('b.kn5'));
  expect((await dropped?.reread?.())?.files.map((file) => file.path)).toEqual(['a.kn5', 'b.kn5']);

  const fileHandle = (name: string) => ({ kind: 'file', name, getFile: () => Promise.resolve(new File(['x'], name)) });
  const inFolder = [fileHandle('a.kn5'), { kind: 'directory', name: 'data', values: () => [fileHandle('surfaces.ini')] }];
  const picked = await fromHandles([{ kind: 'directory', name: 'spa', values: () => inFolder }] as never);
  expect(picked).toMatchObject({ name: 'spa', isFolder: true });
  inFolder.shift();
  expect((await picked?.reread?.())?.files.map((file) => file.path)).toEqual(['data/surfaces.ini']);
  expect(await fromHandles([fileHandle('a.kn5')] as never)).toMatchObject({ name: 'a.kn5', isFolder: false });

  expect(fromPicker([new File(['x'], 'a.kn5')])?.reread).toBeUndefined();
});

test('a file that changed on disk is told from one that is broken', () => {
  expect(readError(new DOMException('x', 'NotReadableError'))).toContain('changed since it was opened');
  expect(readError(new Error('ended at byte 6'))).toBe('ended at byte 6');
});
