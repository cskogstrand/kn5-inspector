# kn5-inspector

Open and validate Assetto Corsa track files (`.kn5`) locally, without the game. See [initial-spec.md](initial-spec.md).

Working today: the parser and `dump`. Validation and the 3D viewer are not built yet; see [docs/plan.md](docs/plan.md).

## Use

Needs Node 24 or newer and corepack.

```bash
corepack pnpm install
corepack pnpm exec kn5-inspect dump path/to/track.kn5
```

`dump` prints the scene tree, materials and texture list as JSON, with vertex and triangle counts instead of raw arrays.
Exit code 1 means the file could not be read, 2 wrong usage.

## Develop

```bash
corepack pnpm test
corepack pnpm build   # type check; Node runs the TypeScript directly
corepack pnpm lint
KN5_LOCAL_TRACK=/path/to/track corepack pnpm test --reporter=default   # also parses your own track and prints totals
```

- `packages/kn5-parser`: `parseKn5(buffer, { skipTextureData })`, no DOM or Node dependencies
- `packages/test-fixtures`: kn5 writer and scene builder for tests
- `apps/cli`: `kn5-inspect`
- `fixtures/blender-sample.kn5`: made by an independent exporter with `fixtures/generate_blender_sample.py`
