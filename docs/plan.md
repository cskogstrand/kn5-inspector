# Implementation plan

Spec: [initial-spec.md](../initial-spec.md). The spec decides *what*; this file decides *order, ownership and working rules*.
One lead session orchestrates. Each step below runs in its own session.

## Steps

| Step | Owns | Depends on | Status |
| --- | --- | --- | --- |
| 1 Parser | Root config, `packages/kn5-parser`, `packages/test-fixtures`, `apps/cli` (`dump` only), `fixtures/`, `docs/decisions.md` | – | Done |
| 1b Rule research | `docs/rules-research.md` | – | Done |
| 2 Validator + CLI | `packages/track-folder`, `packages/validator`, `apps/cli` | 1, 1b | Started |
| 3 Viewer | `apps/web` | 2 | Waiting |
| 4 Validation panel | `apps/web` | 3 | Waiting |
| 5 Polish (optional) | `apps/web` | 4 | Christer decides |

Steps 1 and 1b run in parallel because they share no files. The rest run in order, as the spec requires.
A step is done when the spec's acceptance criteria for that phase are met and the lead has checked the result.

## Findings from the local track (Rudskogen)

The track at `~/privateprojects/ac-track-rudskogen-gatebil/Rudskogen` changes the priorities in the spec:

- **Layouts are core, not polish.** It has `models.ini` plus six `models_<layout>.ini`. Spawns live in a separate
  `spawn_*.kn5` per layout, so validating a single file would report false R01 errors. Phase 2 validates each layout as one
  merged scene.
- **`models*.ini` format:** `[MODEL_n]` sections with `FILE`, `POSITION=x,y,z` and `ROTATION=x,y,z`. All inspected
  values are zero. See rules-research.md for rotation order and units.
- **Layout data** is in `<layout>/data/surfaces.ini` and `ui/<layout>/ui_track.json`.
- **Size:** the main file is 674 MB, above the spec's 300 MB target and 500 MB UI example. Measure against this file.
- **R20** must accept several kn5 files: the main file is not named after the folder here.

## Decisions for step 2

[rules-research.md](rules-research.md) corrects many rules in the spec. Where they differ, **its proposed changes win over
the spec's rule table**. In addition:

- **R13 and R14 are Warnings** (lead's default, Christer may change them). The track loads, but the mesh gets wrong physics.
- **R19 is a finding**, not a parse error.
- **R16** also reports indices outside the vertex list.
- The research's "Candidate new rules" are out of scope until Christer asks for them.
- Predictions about the game come from decompilation notes and are untested in AC. Finding messages must not claim more.
- rustyAC is GPL-3.0: use the facts, never copy code.

## Toolchain

- pnpm through `corepack pnpm` (pnpm is not on PATH), pinned in `packageManager`.
- TypeScript 6.0.x: `typescript-eslint` 8.76 requires `<6.1.0`, so TypeScript 7 is out for now.

## Working rules for every session

- Work directly on `main` in the shared checkout. No branches, no push.
- Touch only the files your step owns. Commit with explicit paths, since the git index is shared.
- The Rudskogen folder is another repo with uncommitted work: read only. Never copy its files here.
- Use Blender headless (`--background --factory-startup`), never the user's open Blender.
- Test first. Every rule has its ID and a source URL in a comment.
- actools is Ms-PL: read for layout, never copy code.
- If the spec is wrong, stop that part, describe the evidence and propose a change to the lead. Do not diverge silently.
- End with tests, build and `pnpm lint` green, a commit, and a report: what works, what is left, what is not verified.
- Update your step's status in this file only when the lead asks.
