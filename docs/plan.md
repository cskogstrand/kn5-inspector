# Implementation plan

Spec: [initial-spec.md](../initial-spec.md). The spec decides *what*; this file decides *order, ownership and working rules*.
One lead session orchestrates. Each step below runs in its own session.

## Steps

| Step | Owns | Depends on | Status |
| --- | --- | --- | --- |
| 1 Parser | Root config, `packages/kn5-parser`, `packages/test-fixtures`, `apps/cli` (`dump` only), `fixtures/`, `docs/decisions.md` | – | Done |
| 1b Rule research | `docs/rules-research.md` | – | Done |
| 2 Validator + CLI | `packages/track-folder`, `packages/validator`, `apps/cli` | 1, 1b | Done |
| 3 Viewer | `apps/web` | 2 | Done |
| 4 Validation panel | `apps/web` | 3 | Done |
| 4b UI pass and dark mode | `apps/web` | 4 | Done |
| 5 Reload, surface filter, agent report | `apps/web`, `apps/cli`, `packages/validator` | 4b | Done |
| 6 Final critique | Report only | 5 | Done |
| 7 Critique fixes | `apps/web`, `packages/validator` | 6 | Started |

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

- **R13 and R14 are Warnings** (confirmed by Christer). The track loads, but the mesh gets wrong physics.
- **R19 is a finding**, not a parse error.
- **R16** also reports indices outside the vertex list.
- The research's "Candidate new rules" are out of scope until Christer asks for them.
- Predictions about the game come from decompilation notes and are untested in AC. Finding messages must not claim more.
- rustyAC is GPL-3.0: use the facts, never copy code.

## Decisions for step 3

- Layouts are in scope: the user picks one, and the viewer shows its files as one scene with `placedRoot`.
- Never hold a whole kn5 longer than parsing needs. Textures are read on demand from the `File` with the stored offset and
  length. The CLI peaks at 1.5 GB on the local track, and a browser tab has less room.
- No axis or UV conversion; see [decisions.md](decisions.md).
- UI text is in English.
- Findings panel, colour by surface and export belong to step 4.

## Decisions for step 4

- The panel shows the same findings as the CLI for the same folder: all layouts, not only the one on screen.
- The chosen layout is shown first. Remaining files are loaded and validated in the background.
- Clicking a finding in another layout switches layout before it jumps.

## Decisions for step 5

- **Reload** the same folder after an export, keeping layout, camera, selection and view settings.
- **Surface filter:** hide or isolate a surface kind from the legend.
- **Agent report:** Markdown to paste into an agent that works on the track in Blender. One shared formatter for the web UI and the
  CLI. It must stand on its own: the agent sees neither this repo nor the app.
- The rest of the spec's phase 5 (material panel, texture list) and other ideas are out of scope.

## Decisions for steps 4b and 6

- **4b:** go through the whole web UI with the `ui-ux-pro-max:ui-ux-pro-max` skill. Dark mode follows the system and can be
  switched by hand; the choice is remembered. It covers the 3D view too: background, markers, labels, selection and surface colours.
- **6:** last of all, run `/impeccable critique` on the finished app in a fresh session that did not build it.

## Decisions for step 7

The critique scored the app 25/40 with no blockers. Christer chose to fix all P1 and P2 problems:

- **Findings panel** groups repeated findings into problems like the agent report, and shows how to fix each rule.
- **Jumps** keep the current view mode, but mark the mesh clearly in all of them.
- **After a reload** the app says what is fixed, new and unchanged. There is no way to mark a finding as accepted.
- **Camera:** zoom goes towards the surface under the cursor, and rotation turns around the point under the cursor when the button is
  pressed. Neither depends on the centre of the track. Found by Christer while testing.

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
