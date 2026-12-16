import type { Kn5Node, Kn5Scene } from '@kn5-inspector/kn5-parser';

/** Writes what it is given, valid or not, so tests can build broken files. */
export function writeKn5(scene: Kn5Scene): Uint8Array {
  const chunks: Uint8Array[] = [];
  const raw = (bytes: Uint8Array) => chunks.push(bytes);
  const number = (size: number, set: (view: DataView) => void) => {
    const view = new DataView(new ArrayBuffer(size));
    set(view);
    raw(new Uint8Array(view.buffer));
  };
  const bool = (value: boolean) => raw(Uint8Array.of(value ? 1 : 0));
  const i32 = (value: number) => number(4, (v) => v.setInt32(0, value, true));
  const u32 = (value: number) => number(4, (v) => v.setUint32(0, value, true));
  const floats = (values: ArrayLike<number>) =>
    number(values.length * 4, (v) => Array.from(values, (f, i) => v.setFloat32(i * 4, f, true)));
  const string = (value: string) => {
    const bytes = new TextEncoder().encode(value);
    i32(bytes.length);
    raw(bytes);
  };

  const writeNode = (node: Kn5Node) => {
    i32({ base: 1, mesh: 2, skinned: 3 }[node.kind]);
    string(node.name);
    i32(node.children.length);
    bool(node.active);
    if (node.kind === 'base') {
      floats(node.transform);
    } else {
      bool(node.flags.castShadows);
      bool(node.flags.visible);
      bool(node.flags.transparent);
      if (node.kind === 'skinned') {
        u32(node.bones.length);
        for (const bone of node.bones) {
          string(bone.name);
          floats(bone.transform);
        }
      }
      const count = node.positions.length / 3;
      u32(count);
      for (let i = 0; i < count; i++) {
        floats(node.positions.subarray(i * 3, i * 3 + 3));
        floats(node.normals.subarray(i * 3, i * 3 + 3));
        floats(node.uvs.subarray(i * 2, i * 2 + 2));
        floats(node.tangents.subarray(i * 3, i * 3 + 3));
        if (node.kind === 'skinned') {
          floats(node.weights.subarray(i * 4, i * 4 + 4));
          floats(node.boneIndices.subarray(i * 4, i * 4 + 4));
        }
      }
      u32(node.indices.length);
      number(node.indices.length * 2, (v) => node.indices.forEach((index, i) => v.setUint16(i * 2, index, true)));
      u32(node.materialId);
      u32(node.layer);
      floats([node.lodIn, node.lodOut]);
      if (node.kind === 'mesh') {
        floats([...node.boundingSphere.center, node.boundingSphere.radius]);
        bool(node.renderable);
      }
    }
    node.children.forEach(writeNode);
  };

  raw(new TextEncoder().encode('sc6969'));
  i32(scene.version);
  if (scene.version > 5) i32(scene.extra ?? 0);

  i32(scene.textures.length);
  for (const texture of scene.textures) {
    const data = texture.data ?? new Uint8Array(0);
    i32(texture.active ? 1 : 0);
    string(texture.name);
    u32(data.length);
    raw(data);
  }

  i32(scene.materials.length);
  for (const material of scene.materials) {
    string(material.name);
    string(material.shader);
    raw(Uint8Array.of(material.blendMode));
    bool(material.alphaTested);
    if (scene.version > 4) i32(material.depthMode ?? 0);
    i32(material.properties.length);
    for (const property of material.properties) {
      string(property.name);
      floats([property.a, ...property.b, ...property.c, ...property.d]);
    }
    i32(material.samplers.length);
    for (const sampler of material.samplers) {
      string(sampler.name);
      i32(sampler.slot);
      string(sampler.texture);
    }
  }

  writeNode(scene.root);
  return new Uint8Array(Buffer.concat(chunks));
}
