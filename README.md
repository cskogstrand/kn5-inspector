# kn5-inspector

Open and validate Assetto Corsa track files (`.kn5`) locally, without the game. See [initial-spec.md](initial-spec.md).

Working today: the parser, the validator and the command line tool. The 3D viewer is not built yet; see [docs/plan.md](docs/plan.md).

## Use

Needs Node 24 or newer and corepack.

```bash
corepack pnpm install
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
corepack pnpm build   # type check; Node runs the TypeScript directly
corepack pnpm lint
KN5_LOCAL_TRACK=/path/to/track corepack pnpm test --reporter=default   # also parses and checks your own track
```

- `packages/kn5-parser`: `parseKn5(buffer, { skipTextureData })`, no DOM or Node dependencies
- `packages/track-folder`: `readTrackFolder(files)`, layouts, surfaces and missing files; you supply the file access
- `packages/validator`: `validateTrack`, `validateFile`, `matchSurfaces`, `formatMarkdown`, `formatJson`. One exported constant per
  rule in `src/rules/`
- `packages/test-fixtures`: kn5 writer, scene builder and in-memory folder for tests
- `apps/cli`: `kn5-inspect`
- `fixtures/blender-sample.kn5`: made by an independent exporter with `fixtures/generate_blender_sample.py`
