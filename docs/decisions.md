# Decisions

Answers to the phase 1 questions in [initial-spec.md](../initial-spec.md), with evidence. "Local track" is Rudskogen: a
track made by others and later partly edited with custom scripts.

## Axes and handedness: right-handed, same as three.js

kn5 uses Y up, right-handed coordinates, with counter-clockwise front faces. Row 2 of a spawn's matrix (its local +Z)
is the driving direction. Seen along +Z with Y up, local +X points **left**.

| Evidence | Result |
| --- | --- |
| `fixtures/blender-sample.kn5` | The asymmetric L at Blender `(bx, by, bz)` arrives as `(bx, bz, -by)`: a pure rotation, no mirroring. Winding unchanged. |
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

**Blender:** the two directions are different, so here are both, with `AC_START_0` from `fixtures/generate_blender_sample.py`:

| From | To | Example |
| --- | --- | --- |
| Blender `(bx, by, bz)` | kn5 `(bx, bz, -by)` | (2, 0.5, 1) is stored as (2, 1, -0.5) |
| kn5 `(kx, ky, kz)` | Blender `(kx, -kz, ky)` | (2, 1, -0.5) is at (2, 0.5, 1) |

This is for an export that does not move, rotate or scale the scene. With the moppius exporter, an empty drives along its local **-Y**.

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

**Confirmed on screen** (step 3, local track): signs such as `RUDSKOGEN`, `WÜRTH` and `POLARIS` are readable and not mirrored from
both sides, and the grid arrows point along the straight towards `AC_TIME_0`.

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

## Validator (step 2)

The rules follow [rules-research.md](rules-research.md). These choices fill its gaps or differ from it:

- **R11 warns above 135°, not 90°.** At 90° it gave a false warning on the local track: `fri_garasje` starts inside a garage,
  91° to the lap and 94 m from gate 0. A start turned by mistake is about 180° off. It also says nothing when the
  `AC_START_n` point in opposite directions.
- **R12 accepts a mesh with no or several surface keys.** The default surface it gets counts as valid track, so an Error would
  be false. R13 and R14 report the mesh.
- **R10 ignores a surface less than 0.5 m above the spawn.** The game's ray lifts such a spawn to the ground. Own limit.
- **Follow-on findings are left out.** A missing number 0 is R03 when higher numbers exist, else R01. A layout where no kn5 can be loaded
  gives R20 only, and the object rules are listed as not checked.
- **R07 ignores unknown names in lower case** such as `ac_unit_roof`. Only near misses of a known name count there.
- **A `models_<x>.ini` without `ui/<x>/ui_track.json`** gives an R22 Warning and is not checked, since it may be a leftover.
- **Ini files are read with the game's reported quirks**: no spaces before `=`, first non-empty value wins.
- **Exit code 2** covers usage and read failures for all commands, `dump` included (it used 1 before).

**Open: do transforms move the physics?** `POSITION`/`ROTATION` and parent matrices are applied to meshes and spawns, as the plan says.
One decompilation project says the game uses neither for physics: mesh vertices and spawn matrices are used as stored
([loader.rs](https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/loader.rs)). If so, R10 and R11 are
wrong for tracks with such transforms. The local track has none, so it cannot decide this. R09 uses the node's own matrix.

**Checked on the local track** (16 December 2026, `rudskogen_motorsenter.kn5` of 674,375,055 bytes): 0 errors, 43 warnings, 4 info. A
separate Python script on that repo's `kn5read.py` gives the same 18 two-key meshes, 25 roofed spawns (0 of 76 in `spawn_std`) and 15 unused
materials.

## Viewer (step 3)

- **One three.js mesh per kn5 mesh, no batching.** `gatebil` (about 3,200 meshes, 7.4 million vertices) runs at the display's 60 fps on an M1 Max, so
  batching would only make picking and hiding harder.
- **LOD is off by default.** The local track has meshes that start at a distance above 0 and replace a detailed one, so drawing all of them
  would show both. Off means only meshes with `lodIn` 0, at any distance. As in game, an overview lacks most buildings and tents.
- **Meshes the game never draws are hidden by default**, with a switch. AC markers are always shown: the local track's `AC_TIME` nodes are
  inactive.
- **DXT is unpacked in software when WebGL refuses it.** That is when a side is not a multiple of 4 (about 35 diffuse textures in the local
  track), when there is only one mip level, and on devices without S3TC. The last ones get a version of at most 512 pixels.
- **The worker keeps positions and indices** of every parsed kn5, because the validator reads them. The viewer gets a copy of those, and takes
  over normals and UVs. Tangents and bone weights are dropped.
- **Pixels are freed after upload to the GPU.** If the browser resets the GPU, the track must be opened again.

**Measured** 16 December 2026 on the local track: Mac with M1 Max and 32 GB, Chromium 160 headless with Metal, 1440 × 900 at 2x, files in
the disk cache.

| | Main layout | `gatebil` |
| --- | --- | --- |
| Open folder until shown | 1.0 to 3.1 s (the first run was slowest) | 0.5 to 0.8 s more |
| Frame rate while turning, overview | 60 fps, worst frame 33 ms | 60 fps, worst frame 33 ms |
| Page buffers / worker buffers | 376 MB / 127 MB | 362 MB / 199 MB |
| Renderer process, peak while loading | about 1,050 MB | about 1,050 MB |
| Longest block of the page | 337 ms | 106 ms |

60 fps is the display's limit, so the real margin is unknown.

## Validation panel (step 4)

- **The worker reads the other layouts' files after the first layout is shown**, one at a time, so a layout picked meanwhile goes first. Each
  kn5 is still parsed once. Its geometry is sent to the page only when a layout with it is shown.
- **`validateTrack` takes a list of unreadable files.** Rules that need them are listed in `skipped`. Without that list it still throws, and the
  command line still stops.
- **R10 findings have `related`, the roof.** The finding is about the spawn, and the roof was only named in the message. This adds a field to the JSON
  of the command line too.
- **A jump reveals only its own objects**, until something else is selected. Turning on "Invisible in game" instead would show every collision wall.
- **Several loose kn5 files are checked one by one.** Nothing says that they belong together, so no layout rules run.
- **Surface patterns are fixed to the screen**, so they match the legend at any distance. They slide over the meshes when the camera moves.
- **Meshes without physics have gaps.** All share the same gaps, so only physics or the background can be seen through them. They are also pushed back
  slightly in depth, so physics at the same place is drawn in front.
- **Physical meshes are drawn from both sides in this mode.** So a road that faces down looks fine here, and no rule finds it except R10 under a spawn.
- **The pit lane is the `IS_PITLANE` flag**, and a key such as `PIT` without it is a custom surface.

**Measured** 16 December 2026 on the local track, same machine and browser as step 3:

| | Step 4 | Step 3 |
| --- | --- | --- |
| Shown on screen | 0.8 to 1.1 s | 1.0 to 3.1 s (a colder cache, so not a gain) |
| Other files read after that | 0.4 to 0.5 s | |
| Rules, every layout | 0.40 to 0.47 s, in the worker | |
| Longest block of the page, loading and checking | 106 to 162 ms | 337 ms |
| Page buffers / worker buffers, all files parsed | 376 MB / 252 MB | 376 MB / 127 MB (main only) |
| The same after every layout was shown | 310 MB / 176 MB | 362 MB / 199 MB (`gatebil`) |
| Renderer process, peak | 1,209 to 1,264 MB | about 1,050 MB |
| `gatebil` in the surface mode, turning | 60 fps, worst frame 17 ms | 60 fps, worst frame 33 ms (textured) |

One block of 725 ms was seen once while switching layouts in the surface mode, and not in five later runs. The cause is unknown.

## UI pass and dark mode (step 4b)

- **Every colour is a `light-dark()` pair in `style.css`**, also those of the 3D view. The viewer reads the current ones from there, so a new colour
  has one place and both themes. `test/theme.test.ts` checks the contrast of the same values.
- **A small script in `index.html` sets the theme before the first paint.** It repeats the storage key of `theme.ts`, because a module runs too late.
- **Textured mode keeps the textures and the light**, only the background changes. Wireframe lines are darker than the material colour on light
  and lighter on dark.
- **A surface has 3:1 against the background in its colour or in its pattern**, not always in both. SAND, GRASS and the pit lane are carried by the
  pattern on light. ROAD has no pattern, so its colour alone has 3:1.
- **"No physics" is a thin hatch, near black on light and near white on dark.** A grey one with enough contrast looked like ROAD.
- **Selected rows have a tint and a thin frame, in the tree and the findings.** No bar on the side. Findings you can click have their names in the
  link colour.
- **Rule titles name the problem**, not the requirement, since they head the list of what is wrong.
- **Nothing moves by itself.** Camera jumps are instant and there are no transitions, so `prefers-reduced-motion` has nothing to turn off.
- **Not taken from the ui-ux-pro-max review:** its landing page layout, web fonts, neon on black, 16 px text on desktop, icons in the navigation,
  bottom navigation, and animated transitions. They suit a shop or a phone app, not a dense tool.

Contrast against the 3D background, colour / second colour of the pattern:

| | Light | Dark |
| --- | --- | --- |
| ROAD | 3.8 | 5.0 |
| GRASS | 2.2 / 4.1 | 5.1 / 2.3 |
| KERB | 3.3 / 1.6 | 3.8 / 15.0 |
| SAND | 1.2 / 3.9 | 7.5 / 2.4 |
| WALL | 3.6 / 1.1 | 4.1 / 10.3 |
| Pit lane | 1.9 / 4.6 | 5.5 / 2.0 |
| Custom surface | 3.2 / 1.0 | 3.9 / 10.1 |
| No key, or several | 2.7 / 11.7 | 4.9 / 1.2 |
| No physics | 9.7 | 12.7 |

These are the colours as written. The light in the 3D view makes faces that turn away from it darker.

## Reload, surface filter and agent report (step 5)

**What can be read again**, measured in Chromium 160 by changing, adding and deleting files on disk after they were opened:

| Opened with | After a change on disk |
| --- | --- |
| `<input type="file">`, folder or files | `NotReadableError`, or `NotFoundError` when deleted. New files are not seen. No way to read again |
| Drop, `webkitGetAsEntry()` | Asking the entry again gives the new content and new files, as long as the page lives |
| Drop, `getAsFileSystemHandle()` | The same |
| A `File` from any of them, kept | Cannot be read |

- **So Reload asks the entries of a drop, or the handles of `showDirectoryPicker` and `showOpenFilePicker`, again.** The inputs stay as a fallback,
  and then the user must choose the folder once more. Tests use a folder in the storage of the page for the pickers, since their dialogs cannot be
  driven. Not tried by hand, and not in Firefox or Safari.
- **A folder with the same name is the same track**, so choosing or dropping it again also keeps the view. A page cannot see the path. Loose files must
  have the same names.
- **Nodes are kept as text**: file, path without the root node, and number among those with the same path. If that number changed, a name that is
  unique in the file will do. Otherwise the node is dropped and not guessed.
- **A file that could be read before and now cannot stops the reload.** The same size and time on the next try means that nobody is writing it, and then
  the rest is shown. An unfinished file that can still be parsed is not found out.
- **What an open track calls back is made outside `App`.** A function made inside keeps that render, with the track before it. Each reload of `gatebil`
  kept 289 MB, as did opening another track. `close()` also frees the arrays at once.
- **The surface filter applies in every mode**, with a note on the 3D view. Spawns and gates stay.
- **Names are escaped in every output**, not only in the agent report.
- **The agent report groups by the other object when there is one**, else by the message without the object's own name. More than 100 objects with the
  same problem are counted, not listed.
- **The root node is left out of paths in the report.** Exporters can put a local path in its name. The JSON still has it in `nodePath`.
- **Advice is part of each rule**, and says what to ask when the fix depends on what is meant. It is written from the same sources as the rules and is as
  untested in the game. The Blender steps have not been tried on a track.

**Measured** 16 December 2026 on the local track, layout `gatebil`, desktop:

| | Five reloads | Twelve, changing mode between |
| --- | --- | --- |
| Page buffers after each | 289 MB, as before the first | 290 MB |
| Renderer process after each | 797 to 864 MB | 785 to 898 MB, level from the fourth |
| Renderer process, peak | 1,545 to 1,603 MB | 1,410 to 1,936 MB |
| Shown / checked again | 2.0 to 2.2 s / 2.6 to 2.8 s | 2.1 to 2.3 s / 2.5 to 2.8 s |

**The higher peak in step 4b** has no cause in the code that was found. Sampled every 60 ms, the builds before and after it follow the same curve and peak at 1,216 to
1,276 MB and 1,216 to 1,298 MB, and hold the same 289 MB afterwards. Sampled every 100 ms they differed (1,016 to 1,208 and 1,326 to 1,343 MB), so
single peaks from different runs should not be compared.

## Fixes after the critique (step 7)

- **A report without findings is only a pass when every rule ran.** The tab says "incomplete" or "not checked" otherwise, also for a single kn5, where the
  rules about the folder never run.
- **The selection is a fill, weaker through what covers it, and an outline with a white edge.** No single colour stands out from every texture,
  material and surface. The box is left for groups with several meshes, and for meshes above 100,000 triangles, where finding the edges takes too long.
- **A group with one mesh is marked as that mesh**, since the Blender exporters make one for each object.
- **Findings are paired one to one after a reload**, by rule, file, object and the layouts that were checked both times. The closest match goes first, so
  with two objects of the same name and path the right one is left over. Without an object, the names in the message say what it is about.
- **The other object of a finding, such as the roof, does not make it another one.** A new roof over the same spawn is the same finding.
- **A rename is one fixed and one new.** Nothing in the file says that it is the same object.
- **A rule that was skipped for the file or layout of a finding says nothing about it**, so it is "could not be checked again". This reads the names in the
  reason of `skipped`. The next check is compared with the last one that was at least as complete.
- **Physical and Visual switch the surfaces of the legend**: No physics is Visual, and the rest is Physical. With one state they cannot disagree.
- **What the game does not draw is not in the note about what is hidden.** That is how a track starts, and it has a switch.
- **N, P and H, since W A S D Q E move the camera.** They do nothing in a field or a list.
- **The grouping is shared with the agent report** (`problems.ts`). The output of the command line is the same as before, byte for byte apart from the time.
- **Theme, LOD and the buttons to open a track are behind More**, so the toolbar is one row at 1440. They are seldom used: Reload and a drop do the same job as the buttons.
- **A step asked for while a layout is on its way in counts.** The last finding asked for is the one shown.
- **Low and wide windows get the panel at the side**: at 720 x 450, which is 1440 x 900 at 200% zoom, the findings are 323 px high and were 73.

**Measured** 16 December 2026 on the local track: `gatebil` turns at 60 fps with a mesh selected, textured and surfaces, both themes. Selecting the mesh
with most triangles (72,496) blocks the page for 53 to 112 ms. Page memory is 312 to 313 MB after each of five reloads.

### Camera

`OrbitControls` zooms, pans and turns by the distance to its target, which was the middle of the track. So the camera could never travel farther than that
distance: it stopped early over ground behind the target, and went through ground in front of it.

- **The target is as deep in the picture as what is under the cursor**, set before each zoom and pan. Then zooming slows down towards the surface and panning
  follows the cursor exactly. It is straight ahead, so setting it moves nothing.
- **Turning is our own (`orbit.ts`)**, around the point under the cursor when the button was pressed. The controls can only turn around the middle of the
  screen. Yaw is around world Y, so the horizon is level, and pitch stops just before straight up and down. A small ring shows the point.
- **A label or marker that is pressed is the point to turn around**, but zooming looks for surfaces only: a gate line hangs beside the ground it crosses.
- **Over the sky the last distance counts**, straight ahead. There is nothing better to go by.
- **Zooming stops 0.5 m from a surface and never goes through it.** Going through a roof with one more step would also go through the ground. Hide the roof
  or use W.
- **Gaps in a texture are not a surface**, so a kerb can be reached through a fence or between leaves. A mesh with a see-through texture is drawn alone in one
  pixel to find out. Selecting does not do this, and still picks the fence.
- **Zooming out ends at 10 km.**
- **`near` follows the height above what is below the camera**, and not only the distance looked at. Otherwise the ground at your feet is cut off when
  the cursor is on a hill.
- **One ray takes 8 to 21 ms on `gatebil`**, so there is one for each press and each scroll, not for each event, and at most five a second for the height.
  Turning, zooming and walking stay at 60 fps, with a frame of 33 to 50 ms at the first zoom after opening.
