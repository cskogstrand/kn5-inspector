import {
  CompressedTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGB_S3TC_DXT1_Format, RGBA_S3TC_DXT1_Format,
  SRGBColorSpace, Texture, type CompressedPixelFormat,
} from 'three';
import type { Kn5Scene } from '@kn5-inspector/kn5-parser';
import { DDSLoader } from 'three/addons/loaders/DDSLoader.js';
import { decodeDxt } from './dxt.ts';
import { isStale } from './input.ts';
import type { TextureSource } from './viewer.ts';

/** Loads each diffuse texture once, when a material first asks for it. */
export function textureSource(
  files: ReadonlyMap<string, Blob>,
  scenes: ReadonlyMap<string, Kn5Scene>,
  hasS3tc: boolean,
  onProblem: (problem: string) => void,
): TextureSource {
  const textures = new Map<string, Promise<Texture | undefined>>();
  // A few at a time, so a track with hundreds of textures does not hold them all in memory at once.
  const lanes = Array.from({ length: 4 }, () => Promise.resolve<unknown>(undefined));
  let next = 0;
  return (material, file) => {
    const name = material.samplers.find((sampler) => sampler.name === 'txDiffuse')?.texture;
    if (!name) return Promise.resolve(undefined);
    const key = `${file}\n${name}`;
    const known = textures.get(key);
    if (known) return known;
    const lane = next++ % lanes.length;
    const texture = (lanes[lane] as Promise<unknown>).then(async () => {
      const entry = scenes.get(file)?.textures.find((candidate) => candidate.name === name);
      const source = files.get(file);
      if (!entry || !source) throw new Error('not in the file');
      return readTexture(source.slice(entry.offset, entry.offset + entry.length), hasS3tc);
    }).catch((error: unknown) => {
      // One for the file, not one for each of its textures.
      onProblem(isStale(error) ? `${file} has changed on disk since it was opened, so its other textures cannot be read. Reload.` : `${file}: texture ${name}: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    });
    lanes[lane] = texture;
    textures.set(key, texture);
    return texture;
  };
}

const DDS = 0x20534444;

/** Decodes DDS, PNG and JPEG (and whatever else the browser can). Throws for a format that cannot be shown. */
export async function readTexture(image: Blob, hasS3tc: boolean): Promise<Texture> {
  const start = new DataView(await image.slice(0, 4).arrayBuffer());
  const isDds = start.byteLength === 4 && start.getUint32(0, true) === DDS;
  const texture = isDds ? readDds(await image.arrayBuffer(), hasS3tc) : await readBitmap(image);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  // kn5 has V pointing down, so the first row is uploaded first. See docs/decisions.md.
  texture.flipY = false;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

async function readBitmap(image: Blob): Promise<Texture> {
  const bitmap = await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    .catch(() => { throw new Error('not a DDS, PNG or JPEG image'); });
  const texture = new Texture(bitmap);
  // Frees the pixels once the GPU has them.
  texture.onUpdate = () => { bitmap.close(); };
  return texture;
}

function readDds(buffer: ArrayBuffer, hasS3tc: boolean): Texture {
  // The loader's types say `format` is always set; for an unsupported format it is null and there are no mipmaps.
  const { mipmaps, width, height, format, isCubemap } = new DDSLoader().parse(buffer, true);
  const fourCC = new TextDecoder().decode(new Uint8Array(buffer, 84, 4)).replace(/[^ -~]/g, '') || 'uncompressed';
  if (mipmaps.length === 0 || isCubemap) throw new Error(`DDS format ${isCubemap ? 'cube map' : fourCC} is not supported`);

  // WebGL takes a compressed image only when its sides are multiples of 4, and many phones take none. It cannot make
  // mipmaps for one either, and without them a ground texture flickers.
  const isDxt = /^DXT[135]$/.test(fourCC);
  if (isDxt && (!hasS3tc || width % 4 !== 0 || height % 4 !== 0 || mipmaps.length === 1)) {
    // Unpacked images are 4 to 8 times larger, so a device that needs it for all of them gets a smaller version.
    const source = (hasS3tc ? undefined : mipmaps.find((mip) => Math.max(mip.width, mip.height) <= 512)) ?? mipmaps[0] as typeof mipmaps[number];
    const pixels = decodeDxt(source.data as Uint8Array, source.width, source.height, Number(fourCC[3]) as 1 | 3 | 5);
    const texture = new DataTexture(pixels, source.width, source.height);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.onUpdate = () => { texture.image.data = null; };
    return texture;
  }
  // DXT1 can have see-through pixels; materials without alpha ignore them.
  const texture = new CompressedTexture(mipmaps, width, height,
    (format === RGB_S3TC_DXT1_Format ? RGBA_S3TC_DXT1_Format : format) as CompressedPixelFormat);
  if (mipmaps.length === 1) texture.minFilter = LinearFilter;
  // Frees the file's bytes once the GPU has them. Hundreds of MB on a real track.
  texture.onUpdate = () => { texture.mipmaps = []; };
  return texture;
}
