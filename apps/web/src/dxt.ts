// Block layout: https://learn.microsoft.com/en-us/windows/win32/direct3d10/d3d10-graphics-programming-guide-resources-block-compression

/** Unpacks one DXT1, 3 or 5 image to RGBA, for images that WebGL or the device does not take packed. */
export function decodeDxt(data: Uint8Array, width: number, height: number, kind: 1 | 3 | 5): Uint8Array<ArrayBuffer> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const image = new Uint8Array(width * height * 4);
  const color = new Uint8Array(16);
  const alpha = new Uint8Array(8);
  let at = 0;
  for (let top = 0; top < height; top += 4) {
    for (let left = 0; left < width; left += 4) {
      if (kind === 5) readAlphas(alpha, view.getUint8(at), view.getUint8(at + 1));
      const alphaAt = at;
      if (kind !== 1) at += 8;
      readColors(color, view.getUint16(at, true), view.getUint16(at + 2, true), kind === 1);
      const codes = view.getUint32(at + 4, true);
      at += 8;
      for (let i = 0; i < 16; i++) {
        const x = left + i % 4, y = top + (i >> 2);
        if (x >= width || y >= height) continue;
        const to = (y * width + x) * 4;
        const from = (codes >>> i * 2 & 3) * 4;
        for (let k = 0; k < 4; k++) image[to + k] = color[from + k] as number;
        if (kind === 3) image[to + 3] = (view.getUint8(alphaAt + (i >> 1)) >> i % 2 * 4 & 15) * 17;
        // 3 bits each, after the two alpha bytes. No code crosses the middle of the 48 bits.
        if (kind === 5) image[to + 3] = alpha[alphaBits(view, alphaAt + (i < 8 ? 2 : 5)) >> i % 8 * 3 & 7] as number;
      }
    }
  }
  return image;
}

const alphaBits = (view: DataView, at: number) => view.getUint16(at, true) | view.getUint8(at + 2) << 16;

function readAlphas(alpha: Uint8Array, a: number, b: number): void {
  const steps = a > b ? 7 : 5;
  alpha[0] = a;
  alpha[1] = b;
  for (let i = 1; i < steps; i++) alpha[i + 1] = (a * (steps - i) + b * i) / steps;
  if (steps === 5) [alpha[6], alpha[7]] = [0, 255];
}

function readColors(color: Uint8Array, a: number, b: number, canBeClear: boolean): void {
  const inThirds = a > b || !canBeClear;
  for (let k = 0; k < 3; k++) {
    const [first, second] = [a, b].map((packed) => {
      const value = k === 0 ? packed >> 11 : k === 1 ? packed >> 5 & 63 : packed & 31;
      return value * 255 / (k === 1 ? 63 : 31);
    }) as [number, number];
    color[k] = first;
    color[4 + k] = second;
    color[8 + k] = inThirds ? (2 * first + second) / 3 : (first + second) / 2;
    color[12 + k] = inThirds ? (first + 2 * second) / 3 : 0;
  }
  color[3] = color[7] = color[11] = 255;
  color[15] = inThirds ? 255 : 0;
}
