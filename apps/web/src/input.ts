/** What the user dropped or picked. Paths are relative to the track folder. */
export type TrackInput = { name: string; isFolder: boolean; files: { path: string; file: File }[] };

/** Undefined when there is no kn5 file and no folder in it. */
export async function fromDrop(data: DataTransfer): Promise<TrackInput | undefined> {
  // Must run before the first await: the browser empties the list after the event.
  const entries = [...data.items].flatMap((item) => item.webkitGetAsEntry() ?? []);
  const folder = entries.find((entry) => entry.isDirectory);
  if (folder) return { name: folder.name, isFolder: true, files: await filesBelow(folder as FileSystemDirectoryEntry, '') };
  return looseFiles(await Promise.all(entries.map((entry) => fileOf(entry as FileSystemFileEntry))));
}

export function fromPicker(files: Iterable<File>): TrackInput | undefined {
  const list = [...files];
  const name = list[0]?.webkitRelativePath?.split('/')[0];
  if (!name) return looseFiles(list);
  return { name, isFolder: true, files: list.map((file) => ({ path: file.webkitRelativePath.slice(name.length + 1), file })) };
}

function looseFiles(files: File[]): TrackInput | undefined {
  const kn5 = files.filter((file) => /\.kn5$/i.test(file.name)).map((file) => ({ path: file.name, file }));
  if (!kn5[0]) return undefined;
  return { name: kn5.length === 1 ? kn5[0].path : `${kn5.length} files`, isFolder: false, files: kn5 };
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
