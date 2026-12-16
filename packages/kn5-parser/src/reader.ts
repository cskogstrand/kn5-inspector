import { Kn5ParseError, type Kn5ErrorCode } from './error.ts';

// Without ignoreBOM a name starting with a BOM would silently lose it.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** Little-endian cursor. Every read is checked against the remaining bytes first. */
export class BinaryReader {
  offset = 0;
  /** Context for error messages; the parser updates it as it goes. */
  reading = 'header';
  readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  fail(code: Kn5ErrorCode, detail: string, offset = this.offset): never {
    throw new Kn5ParseError(code, detail, offset, this.reading);
  }

  /** Moves past `size` bytes and returns where they start. */
  skip(size: number): number {
    if (size > this.remaining) this.fail('truncated', `Need ${size} bytes but only ${this.remaining} are left`);
    const start = this.offset;
    this.offset += size;
    return start;
  }

  copy(size: number): Uint8Array<ArrayBuffer> {
    const start = this.skip(size);
    // Not Uint8Array.slice: on a Node Buffer that returns a view instead of a copy.
    return new Uint8Array(this.bytes.subarray(start, start + size));
  }

  u8(): number {
    return this.view.getUint8(this.skip(1));
  }

  bool(): boolean {
    return this.u8() !== 0;
  }

  i32(): number {
    return this.view.getInt32(this.skip(4), true);
  }

  u32(): number {
    return this.view.getUint32(this.skip(4), true);
  }

  f32(): number {
    return this.view.getFloat32(this.skip(4), true);
  }

  /** Rejects a count whose items, at `itemSize` bytes each or more, cannot fit in the rest of the file. */
  private checked(count: number, itemSize: number, what: string): number {
    if (count < 0 || count * itemSize > this.remaining) {
      this.fail('bad-length', `Invalid ${what} ${count} with ${this.remaining} bytes left`, this.offset - 4);
    }
    return count;
  }

  count(itemSize: number, what: string): number {
    return this.checked(this.i32(), itemSize, what);
  }

  countU32(itemSize: number, what: string): number {
    return this.checked(this.u32(), itemSize, what);
  }

  string(): string {
    const length = this.count(1, 'string length');
    const start = this.skip(length);
    return decoder.decode(this.bytes.subarray(start, start + length));
  }

  matrix(): Float32Array {
    return Float32Array.from({ length: 16 }, () => this.f32());
  }

  /**
   * Splits interleaved float32 vertices into one array per attribute, each with its own buffer.
   * `sizes` is the number of floats per attribute.
   */
  vertices(count: number, sizes: number[]): Float32Array[] {
    const stride = sizes.reduce((sum, size) => sum + size, 0) * 4;
    let start = this.skip(count * stride);
    return sizes.map((size) => {
      const values = new Float32Array(count * size);
      for (let vertex = 0, at = 0; vertex < count; vertex++) {
        for (let i = 0; i < size; i++) values[at++] = this.view.getFloat32(start + vertex * stride + i * 4, true);
      }
      start += size * 4;
      return values;
    });
  }
}
