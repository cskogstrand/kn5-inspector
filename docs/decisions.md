# Decisions

Answers to the phase 1 questions in [initial-spec.md](../initial-spec.md), with evidence. "Local track" is Rudskogen: a
track made by others and later partly edited with custom scripts.

## Axes and handedness: right-handed, same as three.js

kn5 uses Y up, right-handed coordinates, with counter-clockwise front faces. Row 2 of a spawn's matrix (its local +Z)
is the driving direction. Seen along +Z with Y up, local +X points **left**.

| Evidence | Result |
| --- | --- |
| `fixtures/blender-sample.kn5` | The asymmetric L arrives as `(x, z, -y)`: a pure rotation, no mirroring. Winding unchanged. |
| Text textures on upright faces of the local track's main file, read as right-handed | 470 of 470 triangles unmirrored on seven textures (`rudskogen_logo`, `1_sign_1_2`, `rudskogen_motorsenter_text`, `bridgestone-logo`, `banner_assetto`, `polaris_banner`, `drs_sign_www`). Left-handed would mirror them all. Only `rudskogen_motorsenter_text` was opened to confirm that the image itself is not mirrored. |
| `AC_TIME_0..2`, `_L` to `_R`, against the driving direction in `ai/fast_lane.ai` | `_R` is on the right only in a right-handed reading (dot product 1.00, 1.00, 0.90). |
| `AC_START_0..2`, `AC_PIT_0..1`, `AC_HOTLAP_START_0` against the same line | Local +Z matches the driving direction (dot product ≥ 0.999). |
| Winding of `ROAD`/`GRASS`/`KERB`/`SAND` meshes | 99.3 % of triangles are counter-clockwise seen from above. |
| [actools renderer](https://github.com/gro-ove/actools/blob/master/AcTools.Render/Base/Utils/SlimDxExtension.cs) | Negates X and swaps two indices per triangle (`ToVector3FixX`, `ToIndicesFixX`) to feed a left-handed DirectX camera. |

**Viewer:** use positions, normals and indices unchanged, with `FrontSide`. No axis flip. The "one conversion function" in the
spec is not needed.

**Matrices:** kn5 stores row-major matrices for row vectors, which is the same memory order as three.js' column-major ones.
Use `matrix.fromArray(node.transform)` without transposing, and set `matrixAutoUpdate = false`. World matrix = parent × local in
three.js order, which its scene graph does by itself.

**Blender:** kn5 `(x, y, z)` = Blender `(x, z, -y)`. With the moppius exporter, an empty drives along its local **-Y**.

## V coordinate: V points down, do not flip it

`v = 0` is the first stored pixel row (the top), as in DirectX. Values outside 0..1 are normal; textures repeat.

| Evidence | Result |
| --- | --- |
| `fixtures/blender-sample.kn5` | Blender V 0 (bottom) and 1 (top) are stored as 0 and -1. The exporter writes `-v`. |
| Upright triangles in the local track's main file | V increases downwards on 87 %, and on 100 % of those using the text textures above. This test does not depend on handedness. |
| kn5conv and actools | Both flip V when exporting to formats where V points up (`1 - v` and `-v`). |

**Viewer:** pass `uvs` unchanged and make sure the first pixel row is uploaded first: `texture.flipY = false`. That is already
the default for `DDSLoader` (compressed textures cannot be flipped), but PNG and JPEG through `TextureLoader` default to `true`
and must be set to `false`. Use `RepeatWrapping`.

The matrix and `flipY` defaults were checked with three.js itself; nothing has been rendered yet.

## Parser behaviour

- **`materialId` outside the list is not a parse error.** The spec lists it as a bad file, but also as rule R19. Throwing would
  make R19 impossible to report, so the parser keeps the raw value. The same goes for children under a mesh (R15), indices
  beyond the vertex count and bytes after the root node (`trailingBytes`).
- **Tangents are kept as stored and should not be trusted.** The moppius exporter writes them in Blender axes by mistake, and
  files may have zeros. three.js can derive them when needed.
- **Nesting is limited to 256 levels**, so a corrupt file gives a typed error instead of a stack overflow.
- **Textures** in the local track are 230 DXT1, 98 DXT5, 37 PNG and 1 JPEG. No BC7.

## Blender fixture

`fixtures/generate_blender_sample.py` runs the add-on at commit 5f0c163 in Blender 5.1.2. The add-on crashes there as shipped: it
reads `loop.tangent` after freeing the mesh. The script works around it by copying that one vector; the add-on still writes the
whole file.

## Totals on the local track (phase 1 acceptance)

Compared 16 December 2026. `parseKn5` gives exactly the reference numbers for all three files. They describe these builds
only: check the size before comparing again, since the files change when the track is rebuilt.

| File | Bytes | Vertices | Triangles | Meshes | Materials | Textures | Reference |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `gatebil.kn5` | 221,653,931 | 3,444,566 | 2,574,124 | 680 | 86 | 86 | Blender export log |
| `gatebil_track.kn5` | 34,536,781 | 341,591 | 244,735 | 231 | 28 | 28 | Blender export log |
| `rudskogen_motorsenter.kn5` | 674,375,055 | 3,609,867 | 2,746,038 | 2,193 | 225 | 250 | Python parser |

- **Blender export log:** the track repo's `export_kn5_batched.py`, 12 December, as reported by the session working on that
  track. It counts what the exporter wrote, not the Blender scene. File sizes at export were not reported; both files are dated
  12 December.
- **Python parser:** the track repo's `kn5_parse.py`, as reported by the same session. Its `kn5read.py`, run here, agrees.
  This compares two parsers. There is no Blender number for this file, since it is edited by splicing bytes and never exported
  whole.
