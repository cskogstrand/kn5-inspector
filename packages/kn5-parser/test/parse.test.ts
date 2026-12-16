import { describe, expect, test } from 'vitest';
import { scene } from '@kn5-inspector/test-fixtures';
import { parseKn5, Kn5ParseError, type Kn5Scene } from '../src/index.ts';

const MATRIX = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 10.5, 2, -30.25, 1];

/** Every field differs from the builder's default, so a swapped or skipped field shows up. */
function fullScene(version: number, extra?: number) {
  const geometry = {
    active: false,
    flags: { castShadows: false, visible: true, transparent: true },
    positions: Float32Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9),
    normals: Float32Array.of(0, 1, 0, 1, 0, 0, 0, 0, 1),
    uvs: Float32Array.of(0.25, -0.5, 3, 4, -5, 6),
    tangents: Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, -1),
    indices: Uint16Array.of(2, 1, 0),
    materialId: 1,
    layer: 7,
    lodIn: 12.5,
    lodOut: 300,
  };
  return scene(version, extra)
    .texture('road.dds', Uint8Array.of(1, 2, 3))
    .texture('Skjærmbilde.png', Uint8Array.of(4), false)
    .material('road', {
      properties: [{ name: 'ksDiffuse', a: 0.5, b: [1, 2], c: [3, 4, 5], d: [6, 7, 8, 9] }],
      samplers: [{ name: 'txDiffuse', slot: 3, texture: 'road.dds' }],
    })
    .material('glass', { shader: 'ksPerPixelAT', blendMode: 2, alphaTested: true, ...(version > 4 && { depthMode: 1 }) })
    .base('AC_START_0', MATRIX)
    .base('group', MATRIX, (g) =>
      g.base('inner', MATRIX, (i) =>
        i.mesh('1ROAD_main', { ...geometry, boundingSphere: { center: [1, 2, 3], radius: 4 }, renderable: false })))
    .skinned('body', {
      ...geometry,
      bones: [{ name: 'A', transform: Float32Array.from(MATRIX) }, { name: 'B', transform: new Float32Array(16) }],
      weights: Float32Array.of(0.5, 0.25, 0.25, 0, 1, 0, 0, 0, 0, 0, 0, 1),
      boneIndices: Float32Array.of(0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1),
    })
    .mesh('last');
}

const withoutOffsets = (parsed: Kn5Scene) => ({
  ...parsed,
  textures: parsed.textures.map((texture) => ({ ...texture, offset: 0 })),
});

function failure(bytes: Uint8Array): Kn5ParseError {
  try {
    parseKn5(bytes);
  } catch (error) {
    if (error instanceof Kn5ParseError) return error;
    throw error;
  }
  throw new Error('expected parseKn5 to throw');
}

/** Offset just past the first occurrence of `text`. */
const after = (bytes: Uint8Array, text: string) => Buffer.from(bytes).indexOf(text) + text.length;

function patched(bytes: Uint8Array, offset: number, int32: number) {
  const copy = bytes.slice();
  new DataView(copy.buffer).setInt32(offset, int32, true);
  return copy;
}

describe('round trip', () => {
  test.each([[4, undefined], [5, undefined], [6, 673425]])('version %i', (version, extra) => {
    const source = fullScene(version, extra);
    expect(withoutOffsets(parseKn5(source.write()))).toEqual(source.build());
  });

  test('accepts an ArrayBuffer and a view at an unaligned offset', () => {
    const source = fullScene(5);
    const bytes = source.write();
    const shifted = new Uint8Array(bytes.length + 3);
    shifted.set(bytes, 3);
    expect(withoutOffsets(parseKn5(shifted.subarray(3)))).toEqual(source.build());
    expect(withoutOffsets(parseKn5(bytes.buffer as ArrayBuffer))).toEqual(source.build());
  });

  test('skipTextureData leaves a usable byte range', () => {
    const bytes = fullScene(5).write();
    const [texture] = parseKn5(bytes, { skipTextureData: true }).textures;
    expect(texture).toEqual({ name: 'road.dds', active: true, offset: expect.any(Number), length: 3 });
    expect([...bytes.subarray(texture?.offset, (texture?.offset ?? 0) + 3)]).toEqual([1, 2, 3]);
  });

  test('vertex arrays own their buffers, so each can be transferred', () => {
    const mesh = parseKn5(scene().mesh('a').write()).root.children[0];
    if (mesh?.kind !== 'mesh') throw new Error('expected a mesh');
    for (const array of [mesh.positions, mesh.normals, mesh.uvs, mesh.tangents, mesh.indices]) {
      expect(array.byteLength).toBe(array.buffer.byteLength);
    }
  });
});

describe('problems left for the validator', () => {
  test('materialId outside the list is kept (R19)', () => {
    const parsed = parseKn5(scene().mesh('a', { materialId: 4_000_000_000 }).write());
    expect(parsed.root.children[0]).toMatchObject({ materialId: 4_000_000_000 });
  });

  test('children of a mesh are read (R15)', () => {
    const parsed = parseKn5(scene().mesh('a', {}, (m) => m.base('child')).mesh('b').write());
    expect(parsed.root.children.map((node) => [node.name, node.children.length])).toEqual([['a', 1], ['b', 0]]);
  });

  test('trailing bytes are counted', () => {
    expect(parseKn5(Buffer.concat([scene().write(), Buffer.alloc(5)])).trailingBytes).toBe(5);
  });
});

describe('bad files', () => {
  test('wrong magic', () => {
    const bytes = fullScene(5).write();
    bytes[0] = 0;
    expect(failure(bytes)).toMatchObject({ code: 'bad-magic', offset: 0, reading: 'header' });
    expect(failure(new Uint8Array(0))).toMatchObject({ code: 'truncated', offset: 0 });
  });

  test.each([4, 5, 6])('truncated at every possible length, version %i', (version) => {
    const bytes = fullScene(version, 1).write();
    for (let length = 0; length < bytes.length; length++) {
      const error = failure(bytes.subarray(0, length));
      expect(['truncated', 'bad-length']).toContain(error.code);
      expect(error.offset).toBeLessThanOrEqual(length);
    }
  });

  test('unknown node class names the node', () => {
    const bytes = scene().base('group', undefined, (g) => g.base('odd')).write();
    const offset = after(bytes, 'odd') - 'odd'.length - 8;
    const error = failure(patched(bytes, offset, 9));
    expect(error).toMatchObject({ code: 'unknown-node-class', offset, reading: 'node root/group/[0]' });
    expect(error.message).toContain(`byte ${offset}`);
    expect(error.message).toContain('root/group/[0]');
  });

  test.each([-1, 2_000_000_000])('length %i', (length) => {
    const bytes = fullScene(5).write();
    const cases: [offset: number, reading: string][] = [
      [10, 'textures'],
      [after(bytes, 'road.dds') - 12, 'texture 0'],
      [after(bytes, 'road.dds'), 'texture 0 (road.dds)'],
      [after(bytes, 'ksPerPixel') + 6, 'material 0 (road)'],
      [after(bytes, 'group'), 'node root/group'],
      [after(bytes, '1ROAD_main') + 8, 'node root/group/inner/1ROAD_main'],
      [after(bytes, '1ROAD_main') + 8 + 4 + 3 * 44, 'node root/group/inner/1ROAD_main'],
      [after(bytes, 'body') + 8, 'node root/body'],
    ];
    for (const [offset, reading] of cases) {
      expect(failure(patched(bytes, offset, length)), reading).toMatchObject({ code: 'bad-length', offset, reading });
    }
  });

  test('endless nesting is a typed error, not a stack overflow', () => {
    const root = scene().write();
    const node = root.slice(18);
    new DataView(node.buffer).setInt32(4 + 4 + 4, 1, true);
    const bytes = Buffer.concat([root.subarray(0, 18), ...Array<Uint8Array>(50_000).fill(node)]);
    expect(failure(bytes)).toMatchObject({ code: 'too-deep' });
  });
});
