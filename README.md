# kn5-inspector

Open and validate Assetto Corsa track files (`.kn5`) locally, without the game. See [initial-spec.md](initial-spec.md).

Working today: the 3D viewer, and the validator as a command line tool. The viewer does not show findings yet; see
[docs/plan.md](docs/plan.md).

Needs Node 24 or newer and corepack.

```bash
corepack pnpm install
```

## Viewer

```bash
corepack pnpm dev     # then open the address it prints
```

Drop a track folder, or one or more `.kn5` files, or use the buttons. Nothing is uploaded. A folder gives a layout picker, with
all kn5 files of the layout in one scene; each file is parsed once. Missing files and read errors are listed at the bottom.

| Action | How |
| --- | --- |
| Turn, zoom, pan | Drag, scroll, right drag. On a touch screen: one finger, pinch, two fingers |
| Move | W A S D, and Q / E for down / up. Shift is faster. Click the 3D view first |
| Look around from where you are | Choose Fly, then drag |
| Select | Click in the 3D view or the tree. A click in the tree also moves the camera there |
| Tree by keyboard | Arrow keys, Home, End, and Space to hide or show |

- **Arrows** are spawns: the arrow is local +Z (driving direction), the green bar local +Y. **Red lines** are timing gates from
  `_L` to `_R`.
- **Invisible in game** shows meshes the game never draws, such as collision walls.
- **LOD as in game** shows each mesh only at the distances stored in the file. When off, the most detailed version is always shown.
- Only diffuse textures are shown, with simple light. Detail textures and AC shaders are not, so blended ground looks blurred
  up close. A texture that cannot be shown is grey and listed as a problem.

`corepack pnpm build` writes static files to `apps/web/dist`. Serve them with any web server; opening `index.html` from disk does not
work. Tested in Chromium only.

## Command line

```bash
corepack pnpm exec kn5-inspect path/to/track          # check a track folder, every layout
corepack pnpm exec kn5-inspect path/to/track --json   # the same, for scripts
corepack pnpm exec kn5-inspect path/to/track.kn5      # check one file
corepack pnpm exec kn5-inspect dump path/to/track.kn5 # print its content as JSON
```

**Give the track folder when you can.** Each layout is checked as one scene made of all its kn5 files. A single kn5 skips the
rules that need the folder or another file, and the output lists them.

Output is Markdown: errors, then warnings, then info, each with a rule ID, the source of the rule, the file and the layouts it
applies to. The main layout is called `(main)`, and `""` in JSON. `nodeIndex` in JSON is the node's place in the file, counted
from the root (0), since several nodes can have the same path.

| Exit code | Meaning |
| --- | --- |
| 0 | No errors. There may be warnings |
| 1 | At least one Error finding |
| 2 | Wrong usage, or a file that could not be read |

The rules come from community guides and notes on the decompiled game, not from Kunos, and **have not been tested in the game**.
See [docs/rules-research.md](docs/rules-research.md). Custom Shaders Patch can behave differently.

`dump` prints the scene tree, materials and texture list, with vertex and triangle counts instead of raw arrays.

## Develop

```bash
corepack pnpm test
corepack pnpm build      # type check, and the viewer as static files
corepack pnpm test:e2e   # browser test; first: corepack pnpm --filter @kn5-inspector/web exec playwright install chromium
corepack pnpm lint
KN5_LOCAL_TRACK=/path/to/track corepack pnpm test --reporter=default   # also parses and checks your own track
```

- `packages/kn5-parser`: `parseKn5(buffer, { skipTextureData })`, no DOM or Node dependencies
- `packages/track-folder`: `readTrackFolder(files)`, layouts, surfaces and missing files; you supply the file access
- `packages/validator`: `validateTrack`, `validateFile`, `matchSurfaces`, `formatMarkdown`, `formatJson`. One exported constant per
  rule in `src/rules/`
- `packages/test-fixtures`: kn5 writer, scene builder and in-memory folder for tests
- `apps/cli`: `kn5-inspect`
- `apps/web`: the viewer. `worker.ts` and `load.ts` read and parse, `rows.ts` is the tree and what is hidden, `viewer.ts` is three.js
- `fixtures/blender-sample.kn5`: made by an independent exporter with `fixtures/generate_blender_sample.py`
