/** What the user dropped or picked. Paths are relative to the track folder. */
export type TrackInput = {
  name: string;
  isFolder: boolean;
  files: { path: string; file: File }[];
  /**
   * Finds the files as they are on disk now. A `File` cannot be read once the file has changed, so it takes what the files came
   * from. An `<input>` gives nothing like that, and then this is absent. See docs/decisions.md.
   */
  reread?: () => Promise<TrackInput | undefined>;
};

/** A `File` whose file was changed, replaced or removed since it was opened. */
export const isStale = (error: unknown) => error instanceof DOMException && (error.name === 'NotReadableError' || error.name === 'NotFoundError');

export function readError(error: unknown): string {
  if (isStale(error)) return 'It could not be read from disk. It has probably changed since it was opened, maybe because the export is still writing it. Reload when the export is done.';
  return error instanceof Error ? error.message : String(error);
}

/** Undefined when there is no kn5 file and no folder in it. */
export async function fromDrop(data: DataTransfer): Promise<TrackInput | undefined> {
  // Must run before the first await: the browser empties the list after the event.
  return fromEntries([...data.items].flatMap((item) => item.webkitGetAsEntry() ?? []));
}

async function fromEntries(entries: FileSystemEntry[]): Promise<TrackInput | undefined> {
  const reread = () => fromEntries(entries);
  const folder = entries.find((entry) => entry.isDirectory);
  if (folder) return { name: folder.name, isFolder: true, files: await filesBelow(folder as FileSystemDirectoryEntry, ''), reread };
  return looseFiles(await Promise.all(entries.map((entry) => fileOf(entry as FileSystemFileEntry))), reread);
}

/** From the pickers of the File System Access API. */
export async function fromHandles(handles: (FileSystemDirectoryHandle | FileSystemFileHandle)[]): Promise<TrackInput | undefined> {
  const reread = () => fromHandles(handles);
  const folder = handles.find((handle) => handle.kind === 'directory');
  if (folder) return { name: folder.name, isFolder: true, files: await filesIn(folder, ''), reread };
  return looseFiles(await Promise.all(handles.filter((handle) => handle.kind === 'file').map((handle) => handle.getFile())), reread);
}

async function filesIn(folder: FileSystemDirectoryHandle, prefix: string): Promise<TrackInput['files']> {
  const files: TrackInput['files'] = [];
  for await (const handle of folder.values()) {
    const path = prefix + handle.name;
    if (handle.kind === 'directory') files.push(...await filesIn(handle, `${path}/`));
    else files.push({ path, file: await handle.getFile() });
  }
  return files;
}

export function fromPicker(files: Iterable<File>): TrackInput | undefined {
  const list = [...files];
  const name = list[0]?.webkitRelativePath?.split('/')[0];
  if (!name) return looseFiles(list);
  return { name, isFolder: true, files: list.map((file) => ({ path: file.webkitRelativePath.slice(name.length + 1), file })) };
}

function looseFiles(files: File[], reread?: TrackInput['reread']): TrackInput | undefined {
  const kn5 = files.filter((file) => /\.kn5$/i.test(file.name)).map((file) => ({ path: file.name, file }));
  if (!kn5[0]) return undefined;
  return { name: kn5.length === 1 ? kn5[0].path : `${kn5.length} files`, isFolder: false, files: kn5, ...(reread && { reread }) };
}

const fileOf = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => { entry.file(resolve, reject); });

async function filesBelow(folder: FileSystemDirectoryEntry, prefix: string): Promise<TrackInput['files']> {
  const reader = folder.createReader();
  const files: TrackInput['files'] = [];
  for (;;) {
    const part = await new Promise<FileSystemEntry[]>((resolve, reject) => { reader.readEntries(resolve, reject); });
    if (part.length === 0) return files;
    for (const entry of part) {
      const path = prefix + entry.name;
      if (entry.isDirectory) files.push(...await filesBelow(entry as FileSystemDirectoryEntry, `${path}/`));
      else files.push({ path, file: await fileOf(entry as FileSystemFileEntry) });
    }
  }
}
