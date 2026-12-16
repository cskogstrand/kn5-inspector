import type { Kn5Base, Kn5Material, Kn5Mesh, Kn5Node, Kn5Scene, Kn5Skinned } from '@kn5-inspector/kn5-parser';
import { writeKn5 } from './writer.ts';

type Options<T> = Partial<Omit<T, 'kind' | 'name' | 'children'>>;
type Nested = (children: NodeBuilder) => void;

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const repeat = (values: number[], count: number) =>
  Float32Array.from({ length: values.length * count }, (_, i) => values[i % values.length] ?? 0);

/** Default geometry: a 10 x 10 m quad in the XZ plane, facing up. */
function meshFields(options: Options<Kn5Mesh>) {
  const positions = options.positions ?? Float32Array.of(-5, 0, -5, -5, 0, 5, 5, 0, 5, 5, 0, -5);
  const count = positions.length / 3;
  return {
    active: true,
    flags: { castShadows: true, visible: true, transparent: false },
    positions,
    normals: repeat([0, 1, 0], count),
    uvs: options.positions ? new Float32Array(count * 2) : Float32Array.of(0, 0, 0, 1, 1, 1, 1, 0),
    tangents: repeat([1, 0, 0], count),
    indices: Uint16Array.of(0, 1, 2, 0, 2, 3),
    materialId: 0,
    layer: 0,
    lodIn: 0,
    lodOut: 0,
  };
}

class NodeBuilder {
  protected readonly nodes: Kn5Node[] = [];

  static collect(nested?: Nested): Kn5Node[] {
    const builder = new NodeBuilder();
    nested?.(builder);
    return builder.nodes;
  }

  base(name: string, transform: ArrayLike<number> = IDENTITY, nested?: Nested): this {
    const node: Kn5Base = {
      kind: 'base', name, active: true, transform: Float32Array.from(transform), children: NodeBuilder.collect(nested),
    };
    this.nodes.push(node);
    return this;
  }

  /** `nested` puts children under the mesh, which is invalid on purpose. */
  mesh(name: string, options: Options<Kn5Mesh> = {}, nested?: Nested): this {
    this.nodes.push({
      ...meshFields(options),
      boundingSphere: { center: [0, 0, 0], radius: 10 },
      renderable: true,
      ...options,
      kind: 'mesh', name, children: NodeBuilder.collect(nested),
    });
    return this;
  }

  skinned(name: string, options: Options<Kn5Skinned> = {}): this {
    const fields = meshFields(options);
    const count = fields.positions.length / 3;
    this.nodes.push({
      ...fields,
      bones: [{ name: 'BONE_0', transform: Float32Array.from(IDENTITY) }],
      weights: repeat([1, 0, 0, 0], count),
      boneIndices: new Float32Array(count * 4),
      ...options,
      kind: 'skinned', name, children: [],
    });
    return this;
  }
}

export class SceneBuilder extends NodeBuilder {
  private readonly textures: Kn5Scene['textures'] = [];
  private readonly materials: Kn5Material[] = [];
  private readonly header: { version: number; extra?: number };

  constructor(version: number, extra?: number) {
    super();
    this.header = extra === undefined ? { version } : { version, extra };
  }

  texture(name: string, data = new Uint8Array(0), active = true): this {
    this.textures.push({ name, active, offset: 0, length: data.length, data });
    return this;
  }

  material(name: string, options: Partial<Omit<Kn5Material, 'name'>> = {}): this {
    this.materials.push({
      shader: 'ksPerPixel', blendMode: 0, alphaTested: false, properties: [], samplers: [],
      ...(this.header.version > 4 && { depthMode: 0 }),
      ...options,
      name,
    });
    return this;
  }

  /** Texture offsets are 0 here; only the parser knows them. */
  build(): Kn5Scene {
    return {
      ...this.header,
      textures: this.textures,
      materials: this.materials,
      root: { kind: 'base', name: 'root', active: true, transform: Float32Array.from(IDENTITY), children: this.nodes },
      trailingBytes: 0,
    };
  }

  write(): Uint8Array {
    return writeKn5(this.build());
  }
}

/** `scene().material('road').base('AC_START_0', matrix).mesh('1ROAD_main').write()` */
export const scene = (version = 5, extra?: number) => new SceneBuilder(version, extra);
