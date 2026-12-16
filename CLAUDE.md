# kn5-inspector

- What to build: [initial-spec.md](initial-spec.md). Order, ownership and working rules: [docs/plan.md](docs/plan.md).
- Axes, V direction and other settled questions: [docs/decisions.md](docs/decisions.md). Add new answers there.
- Commands: `corepack pnpm test`, `corepack pnpm build` (type check and web build), `corepack pnpm lint`, `corepack pnpm dev` (viewer), `corepack pnpm test:e2e`
  (Playwright). pnpm is not on PATH.
- pnpm is pinned to 10: the installed corepack 0.17 cannot start pnpm 11 or newer. TypeScript is pinned to 6.0 for typescript-eslint.
- Packages export TypeScript source with no emit step. Use `.ts` in imports and only erasable syntax (no enums or parameter properties).
- Never commit `.kn5` files except `fixtures/blender-sample.kn5`.
- `apps/web` has its own tsconfig (DOM, JSX) and uses Preact 11, which does not add `px` to numbers in `style`.
- In `apps/web` logic goes in files without DOM or three.js, tested with Vitest. Check the rest in a browser with the GPU in use: headless
  Chromium needs `channel: 'chromium'` and `--use-angle=metal`, or it draws in software.
