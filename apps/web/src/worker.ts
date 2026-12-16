import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import type { TrackInput } from './input.ts';
import { loadKn5, openTrack, splitForViewer } from './load.ts';

export type Request = { type: 'open'; input: TrackInput } | { type: 'load'; path: string };
export type Response =
  | { type: 'track'; track: TrackFolder }
  | { type: 'progress'; path: string; read: number; total: number }
  | { type: 'scene'; path: string; scene: Kn5Scene }
  | { type: 'error'; path?: string; message: string };

const files = new Map<string, File>();
/** Every parsed kn5, with positions and indices, so `validateTrack` can run here without parsing again. */
const scenes = new Map<string, Kn5Scene>();

const post = (message: Response, transfer: Transferable[] = []) => { self.postMessage(message, { transfer }); };

async function handle(request: Request): Promise<void> {
  try {
    if (request.type === 'open') {
      for (const { path, file } of request.input.files) files.set(path, file);
      post({ type: 'track', track: await openTrack(request.input) });
      return;
    }
    const { path } = request;
    const file = files.get(path);
    if (!file) throw new Error('not among the opened files');
    const scene = await loadKn5(file, (read) => { post({ type: 'progress', path, read, total: file.size }); });
    const transfer = splitForViewer(scene);
    scenes.set(path, scene);
    post({ type: 'scene', path, scene }, transfer);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post(request.type === 'open' ? { type: 'error', message } : { type: 'error', path: request.path, message });
  }
}

// One at a time, so only one whole file is in memory.
let queue = Promise.resolve();
self.addEventListener('message', ({ data }: MessageEvent<Request>) => { queue = queue.then(() => handle(data)); });
