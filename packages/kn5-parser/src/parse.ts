// Layout references, read but not copied:
// https://github.com/gro-ove/actools/blob/master/AcTools/Kn5File/Kn5Basic.cs
// https://github.com/jes/kn5-converter/blob/master/kn5conv.cs
import { BinaryReader } from './reader.ts';
import type { Kn5Material, Kn5Node, Kn5Scene, Kn5Texture } from './types.ts';

export type ParseOptions = {
  /** Record only where each texture is, instead of copying its bytes. */
  skipTextureData?: boolean;
};

// shortcut: far deeper than any real track and safe for recursive consumers, raise if a valid file hits it.
const MAX_DEPTH = 256;

// Smallest possible size of each record, used to reject absurd counts before looping or allocating.
const TEXTURE_MIN = 12;
const MATERIAL_MIN = 18;
const PROPERTY_MIN = 44;
const SAMPLER_MIN = 12;
const NODE_MIN = 13;
const BONE_MIN = 68;

const MESH_ATTRIBUTES = [3, 3, 2, 3];
const SKINNED_ATTRIBUTES = [...MESH_ATTRIBUTES, 4, 4];

const times = <T>(count: number, read: (index: number) => T): T[] => {
  const items: T[] = [];
  for (let i = 0; i < count; i++) items.push(read(i));
  return items;
};

/** Reads a kn5 file. Throws `Kn5ParseError` when the bytes cannot be a kn5; suspicious content is left to the validator. */
export function parseKn5(buffer: ArrayBuffer | Uint8Array, options: ParseOptions = {}): Kn5Scene {
  const reader = new BinaryReader(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer));

  const magic = String.fromCharCode(...times(6, () => reader.u8()));
  if (magic !== 'sc6969') reader.fail('bad-magic', 'Not a kn5 file: expected "sc6969"', 0);
  const version = reader.i32();
  const extra = version > 5 ? { extra: reader.i32() } : {};

  reader.reading = 'textures';
  const textures = times(reader.count(TEXTURE_MIN, 'texture count'), (i) =>
    readTexture(reader, i, options.skipTextureData ?? false));

  reader.reading = 'materials';
  const materials = times(reader.count(MATERIAL_MIN, 'material count'), (i) => readMaterial(reader, i, version));

  const root = readNode(reader, '', 0, 0);
  return { version, ...extra, textures, materials, root, trailingBytes: reader.remaining };
}

function readTexture(reader: BinaryReader, index: number, skipData: boolean): Kn5Texture {
  reader.reading = `texture ${index}`;
  const active = reader.i32() === 1;
  const name = reader.string();
  reader.reading = `texture ${index} (${name})`;
  const length = reader.countU32(1, 'texture size');
  const offset = reader.offset;
  if (!skipData) return { name, active, offset, length, data: reader.copy(length) };
  reader.skip(length);
  return { name, active, offset, length };
}

function readMaterial(reader: BinaryReader, index: number, version: number): Kn5Material {
  reader.reading = `material ${index}`;
  const name = reader.string();
  reader.reading = `material ${index} (${name})`;
  return {
    name,
    shader: reader.string(),
    blendMode: reader.u8(),
    alphaTested: reader.bool(),
    ...(version > 4 && { depthMode: reader.i32() }),
    properties: times(reader.count(PROPERTY_MIN, 'shader property count'), () => ({
      name: reader.string(),
      a: reader.f32(),
      b: [reader.f32(), reader.f32()],
      c: [reader.f32(), reader.f32(), reader.f32()],
      d: [reader.f32(), reader.f32(), reader.f32(), reader.f32()],
    })),
    samplers: times(reader.count(SAMPLER_MIN, 'texture mapping count'), () => ({
      name: reader.string(),
      slot: reader.i32(),
      texture: reader.string(),
    })),
  };
}

function readNode(reader: BinaryReader, parentPath: string, index: number, depth: number): Kn5Node {
  reader.reading = `node ${parentPath}[${index}]`;
  if (depth > MAX_DEPTH) reader.fail('too-deep', `Nodes are nested more than ${MAX_DEPTH} levels`);
  const nodeClass = reader.i32();
  if (nodeClass < 1 || nodeClass > 3) reader.fail('unknown-node-class', `Unknown node class ${nodeClass}`, reader.offset - 4);

  const name = reader.string();
  const path = parentPath + name;
  reader.reading = `node ${path}`;
  const childCount = reader.count(NODE_MIN, 'child count');
  const active = reader.bool();

  const children: Kn5Node[] = [];
  const node: Kn5Node = nodeClass === 1
    ? { kind: 'base', name, active, transform: reader.matrix(), children }
    : { name, active, ...readMesh(reader, nodeClass === 3), children };
  for (let i = 0; i < childCount; i++) children.push(readNode(reader, `${path}/`, i, depth + 1));
  return node;
}

function readMesh(reader: BinaryReader, skinned: boolean) {
  const flags = { castShadows: reader.bool(), visible: reader.bool(), transparent: reader.bool() };
  const bones = skinned
    ? times(reader.countU32(BONE_MIN, 'bone count'), () => ({ name: reader.string(), transform: reader.matrix() }))
    : [];
  const sizes = skinned ? SKINNED_ATTRIBUTES : MESH_ATTRIBUTES;
  const vertexCount = reader.countU32(skinned ? 76 : 44, 'vertex count');
  const [positions, normals, uvs, tangents, weights, boneIndices] = reader.vertices(vertexCount, sizes) as
    [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  const indexCount = reader.countU32(2, 'index count');
  const common = {
    flags, positions, normals, uvs, tangents,
    // Assumes a little-endian host, as every platform with Node or a browser is today.
    indices: new Uint16Array(reader.copy(indexCount * 2).buffer),
    materialId: reader.u32(),
    layer: reader.u32(),
    lodIn: reader.f32(),
    lodOut: reader.f32(),
  };
  if (skinned) return { kind: 'skinned' as const, ...common, bones, weights, boneIndices };
  const center: [number, number, number] = [reader.f32(), reader.f32(), reader.f32()];
  return { kind: 'mesh' as const, ...common, boundingSphere: { center, radius: reader.f32() }, renderable: reader.bool() };
}
