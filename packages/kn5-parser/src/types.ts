/** Everything is kept exactly as stored in the file. See docs/decisions.md for axes and the V direction. */
export type Kn5Scene = {
  version: number;
  /** Only present when version > 5. Meaning unknown. */
  extra?: number;
  textures: Kn5Texture[];
  materials: Kn5Material[];
  root: Kn5Node;
  /** Bytes left after the root node. 0 in a healthy file. */
  trailingBytes: number;
};

export type Kn5Texture = {
  name: string;
  active: boolean;
  /** Byte range of the raw image file (DDS, PNG, ...) within the kn5. */
  offset: number;
  length: number;
  /** A copy of the image bytes. Absent with `skipTextureData`. */
  data?: Uint8Array;
};

export type Kn5Material = {
  name: string;
  shader: string;
  /** 0 opaque, 1 alpha blend, 2 alpha to coverage. Unknown values are kept. */
  blendMode: number;
  alphaTested: boolean;
  /** 0 normal, 1 no write, 2 off. Only present when version > 4. */
  depthMode?: number;
  properties: ShaderProperty[];
  samplers: { name: string; slot: number; texture: string }[];
};

export type ShaderProperty = {
  name: string;
  a: number;
  b: [number, number];
  c: [number, number, number];
  d: [number, number, number, number];
};

export type Kn5Node = Kn5Base | Kn5Mesh | Kn5Skinned;

type NodeCommon = {
  name: string;
  active: boolean;
  /** Only base nodes should have children, but the parser reads them on any node so a rule can report it. */
  children: Kn5Node[];
};

export type Kn5Base = NodeCommon & {
  kind: 'base';
  /** 16 floats, row-major for row vectors: translation in [12..14]. */
  transform: Float32Array;
};

export type MeshFlags = { castShadows: boolean; visible: boolean; transparent: boolean };

type MeshCommon = NodeCommon & {
  flags: MeshFlags;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tangents: Float32Array;
  /** Not checked against the vertex count. */
  indices: Uint16Array;
  /** Not checked against the material list. */
  materialId: number;
  layer: number;
  lodIn: number;
  lodOut: number;
};

export type Kn5Mesh = MeshCommon & {
  kind: 'mesh';
  boundingSphere: { center: [number, number, number]; radius: number };
  renderable: boolean;
};

export type Kn5Skinned = MeshCommon & {
  kind: 'skinned';
  bones: { name: string; transform: Float32Array }[];
  /** 4 floats per vertex. */
  weights: Float32Array;
  /** 4 floats per vertex; the format stores bone indices as floats. */
  boneIndices: Float32Array;
};
