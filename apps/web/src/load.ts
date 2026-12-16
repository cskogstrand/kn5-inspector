import { parseKn5, type Kn5Node, type Kn5Scene } from '@kn5-inspector/kn5-parser';
import { BUILT_IN_SURFACES, readTrackFolder, type TrackFolder } from '@kn5-inspector/track-folder';
import type { TrackInput } from './input.ts';

export async function openTrack({ name, isFolder, files }: TrackInput): Promise<TrackFolder> {
  const paths = files.map(({ path }) => path);
  if (!isFolder) {
    const layout = { id: '', models: paths.map((path) => ({ file: path, path })), surfaces: [...BUILT_IN_SURFACES], missing: [] };
    return { name, layouts: [layout], audioNodes: new Set(), unusedKn5: [], unlistedLayouts: [] };
  }
  const byPath = new Map(files.map(({ path, file }) => [path, file]));
  return readTrackFolder({
    name, paths,
    read: async (path) => new Uint8Array(await (byPath.get(path) as File).arrayBuffer()),
  });
}

/** Reads and parses without texture data. `onProgress` gets the bytes read so far. */
export async function loadKn5(file: File, onProgress: (read: number) => void, step = 2 ** 24): Promise<Kn5Scene> {
  const bytes = new Uint8Array(file.size);
  for (let start = 0; start < bytes.length; start += step) {
    bytes.set(new Uint8Array(await file.slice(start, start + step).arrayBuffer()), start);
    onProgress(Math.min(start + step, bytes.length));
  }
  try {
    return parseKn5(bytes, { skipTextureData: true });
  } finally {
    // The parser has copied what it needs. This frees the file now instead of at the next garbage collection.
    bytes.buffer.transfer(0);
  }
}

/** Frees the geometry now, not at the next garbage collection: the next track is on its way in. The scene cannot be drawn afterwards. */
export function emptyScene({ root }: Kn5Scene): void {
  const visit = (node: Kn5Node) => {
    if (node.kind !== 'base') {
      for (const { buffer } of [node.positions, node.normals, node.uvs, node.indices]) if (!(buffer as ArrayBuffer).detached) (buffer as ArrayBuffer).transfer(0);
    }
    node.children.forEach(visit);
  };
  visit(root);
}

/**
 * Buffers to transfer when posting `scene` to the viewer. Positions and indices are not among them, so they are copied:
 * the viewer draws and picks with them, and the validator reads them here. Arrays nobody uses are dropped.
 */
export function splitForViewer(scene: Kn5Scene): ArrayBuffer[] {
  const transfer: ArrayBuffer[] = [];
  const visit = (node: Kn5Node) => {
    if (node.kind !== 'base') {
      node.tangents = new Float32Array();
      if (node.kind === 'skinned') node.weights = node.boneIndices = new Float32Array();
      transfer.push(node.normals.buffer as ArrayBuffer, node.uvs.buffer as ArrayBuffer);
    }
    node.children.forEach(visit);
  };
  visit(scene.root);
  return transfer;
}
