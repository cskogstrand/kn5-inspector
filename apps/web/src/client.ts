import type { Kn5ErrorCode, Kn5Scene } from '@kn5-inspector/kn5-parser';
import type { TrackFolder } from '@kn5-inspector/track-folder';
import type { Report } from '@kn5-inspector/validator';
import type { TrackInput } from './input.ts';
import { emptyScene } from './load.ts';
import type { Request, Response } from './worker.ts';

export type Progress = { path: string; read: number; total: number };

type Waiting<T> = { resolve: (value: T) => void; reject: (error: Error) => void };

/** A kn5 the parser could not make sense of. The message is for someone who knows the format. */
export class DamagedFile extends Error {
  readonly code: Kn5ErrorCode;
  constructor(message: string, code: Kn5ErrorCode) {
    super(message);
    this.code = code;
  }
}

/** One opened track and its worker. Each kn5 is parsed once, however many layouts use it, and for validation too. */
export class TrackSession {
  readonly files: ReadonlyMap<string, File>;
  readonly track: Promise<TrackFolder>;
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private readonly loads = new Map<string, Promise<Kn5Scene>>();
  private readonly waiting = new Map<string, Waiting<Kn5Scene>>();
  private readonly report = Promise.withResolvers<Report>();
  /** Gets the file that is read for validation, or undefined while the rules run. */
  onValidating: (path: string | undefined) => void = () => undefined;

  constructor(input: TrackInput, onProgress: (progress: Progress) => void) {
    this.files = new Map(input.files.map(({ path, file }) => [path, file]));
    const opened = Promise.withResolvers<TrackFolder>();
    this.track = opened.promise;
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.type === 'progress') onProgress(data);
      else if (data.type === 'track') opened.resolve(data.track);
      else if (data.type === 'scene') this.waiting.get(data.path)?.resolve(data.scene);
      else if (data.type === 'validating') this.onValidating(data.path);
      else if (data.type === 'report') this.report.resolve(data.report);
      else {
        const { of: failed, message, code } = data;
        const { reject } = typeof failed === 'string' ? this.waiting.get(failed) ?? opened : failed.request === 'open' ? opened : this.report;
        reject(code ? new DamagedFile(message, code) : new Error(message));
      }
    };
    // Out of memory, or a message that could not be copied.
    const stop = (reason: string) => {
      const error = new Error(`The loader stopped: ${reason}`);
      opened.reject(error);
      this.report.reject(error);
      for (const { reject } of this.waiting.values()) reject(error);
    };
    this.worker.onerror = (event) => { stop(event.message || 'unknown reason, maybe out of memory'); };
    this.worker.onmessageerror = () => { stop('a message could not be read, maybe out of memory'); };
    // Nobody listens before `validate`. Without this an early failure is logged as unhandled.
    this.report.promise.catch(() => undefined);
    const { name, isFolder, files } = input;
    this.post({ type: 'open', input: { name, isFolder, files } });
  }

  load(path: string): Promise<Kn5Scene> {
    const known = this.loads.get(path);
    if (known) return known;
    const { promise, ...waiting } = Promise.withResolvers<Kn5Scene>();
    this.waiting.set(path, waiting);
    this.loads.set(path, promise);
    this.post({ type: 'load', path });
    return promise;
  }

  /** Reads the files no layout has asked for yet, then runs every rule. Loads that come meanwhile go first. Call it once. */
  validate(): Promise<Report> {
    this.post({ type: 'validate' });
    return this.report.promise;
  }

  /** Also empties the scenes. Something that is slow to let go of them, such as an effect from an earlier render, then keeps little. */
  close(): void {
    this.worker.terminate();
    for (const load of this.loads.values()) load.then(emptyScene, () => undefined);
  }

  private post(request: Request): void {
    this.worker.postMessage(request);
  }
}
