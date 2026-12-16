export type Kn5ErrorCode = 'bad-magic' | 'truncated' | 'bad-length' | 'unknown-node-class' | 'too-deep';

export class Kn5ParseError extends Error {
  override name = 'Kn5ParseError';
  readonly code: Kn5ErrorCode;
  /** Byte offset of the field that could not be read. */
  readonly offset: number;
  /** What was being read, e.g. `texture 3 (road.dds)` or `node root/group/1ROAD_main`. */
  readonly reading: string;

  constructor(code: Kn5ErrorCode, detail: string, offset: number, reading: string) {
    super(`${detail} at byte ${offset} while reading ${reading}`);
    this.code = code;
    this.offset = offset;
    this.reading = reading;
  }
}
