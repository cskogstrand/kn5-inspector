import { Kn5ParseError, type Kn5ErrorCode, type Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import type { Report } from '@kn5-inspector/validator';
import { readError, type TrackInput } from './input.ts';
import { loadKn5, openTrack, splitForViewer } from './load.ts';
import { validateOpened } from './validate.ts';

export type Request = { type: 'open'; input: TrackInput } | { type: 'load'; path: string } | { type: 'validate' };
export type Response =
  | { type: 'track'; track: TrackFolder }
  | { type: 'progress'; path: string; read: number; total: number }
  | { type: 'scene'; path: string; scene: Kn5Scene }
  /** The file that is read for validation, or none while the rules run. */
  | { type: 'validating'; path?: string }
  | { type: 'report'; report: Report }
  /** `of` is the path for a load. */
  | { type: 'error'; of: string | { request: 'open' | 'validate' }; message: string; code?: Kn5ErrorCode };

const files = new Map<string, File>();
/** Every parsed kn5, with positions and indices, so `validateTrack` can run here without parsing again. */
const scenes = new Map<string, Kn5Scene>();
const unreadable = new Map<string, string>();
let opened: { track: TrackFolder; isFolder: boolean } | undefined;

const post = (message: Response, transfer: Transferable[] = []) => { self.postMessage(message, { transfer }); };

async function parse(path: string): Promise<Kn5Scene> {
  const known = scenes.get(path);
  if (known) return known;
  try {
    const file = files.get(path);
    if (!file) throw new Error('not among the opened files');
    const scene = await loadKn5(file, (read) => { post({ type: 'progress', path, read, total: file.size }); });
    scenes.set(path, scene);
    return scene;
  } catch (error) {
    unreadable.set(path, readError(error));
    throw error;
  }
}

/** Parses one file that is still missing and asks for the next, so a layout the user picks meanwhile comes first. */
async function validate(): Promise<void> {
  if (!opened) return;
  const { track, isFolder } = opened;
  const next = track.layouts.flatMap(({ models }) => models).find(({ path }) => path !== undefined && !scenes.has(path) && !unreadable.has(path))?.path;
  if (next === undefined) {
    post({ type: 'validating' });
    post({ type: 'report', report: validateOpened(isFolder, track, scenes, unreadable) });
    return;
  }
  post({ type: 'validating', path: next });
  await parse(next).catch(() => undefined); // It is in `unreadable`, and so in the report.
  enqueue({ type: 'validate' });
}

async function handle(request: Request): Promise<void> {
  try {
    if (request.type === 'validate') {
      await validate();
      return;
    }
    if (request.type === 'open') {
      for (const { path, file } of request.input.files) files.set(path, file);
      opened = { track: await openTrack(request.input), isFolder: request.input.isFolder };
      post({ type: 'track', track: opened.track });
      return;
    }
    const { path } = request;
    const scene = await parse(path);
    // The client asks for each path once, so normals and UVs are still here.
    post({ type: 'scene', path, scene }, splitForViewer(scene));
  } catch (error) {
    post({ type: 'error', of: request.type === 'load' ? request.path : { request: request.type }, message: readError(error), ...(error instanceof Kn5ParseError && { code: error.code }) });
  }
}

// One at a time, so only one whole file is in memory.
let queue = Promise.resolve();
const enqueue = (request: Request) => { queue = queue.then(() => handle(request)); };
self.addEventListener('message', ({ data }: MessageEvent<Request>) => { enqueue(data); });
