# kn5-inspector

Open and validate Assetto Corsa track files (`.kn5`) locally, without the game. See [initial-spec.md](initial-spec.md).

A 3D viewer with a findings panel, and the same checks as a command line tool. What is planned: [docs/plan.md](docs/plan.md).

Needs Node 24 or newer and corepack.

```bash
corepack pnpm install
```

## Viewer

```bash
corepack pnpm dev     # then open the address it prints
```

Drop a track folder, or one or more `.kn5` files, or use the buttons. Nothing is uploaded. A folder gives a layout picker, with
all kn5 files of the layout in one scene; each file is parsed once. Missing files and read errors are listed at the
bottom, or in the middle when there is nothing to show.

| Action | How |
| --- | --- |
| Turn, zoom, pan | Drag, scroll, right drag. On a touch screen: one finger, pinch, two fingers |
| Move | W A S D, and Q / E for down / up. Shift is faster. Click the 3D view first |
| Look around from where you are | Choose Fly, then drag |
| Select | Click in the 3D view or the tree. A click in the tree also moves the camera there |
| See the whole track again | Whole track, or H |
| Next and previous finding | The buttons above the findings, or N and P |
| Clear the selection | Deselect, Esc, or a click on the background |
| Tree by keyboard | Arrow keys, Home, End, and Space to hide or show |

- **The camera follows what is under the cursor.** Zooming goes to it and stops half a metre away, turning goes around it, and panning keeps it under the
  cursor. Press a label to turn around its object. Zooming does not go through anything you can see, so to get past a roof, hide it or move
  with W.
- **Arrows** are spawns: the arrow is local +Z (driving direction), the green bar local +Y. **Red lines** are timing gates from
  `_L` to `_R`.
- **Invisible in game** shows meshes the game never draws, such as collision walls.
- **LOD as in game** shows each mesh only at the distances stored in the file. When off, the most detailed version is always shown.
- **Surfaces** colours each mesh by the surface its name gives it in this layout, with a pattern per kind and a legend. Meshes with
  physics are shown even when the game does not draw them. Meshes without physics are striped with gaps: physics behind them shows
  through, so stripes over empty background mean that nothing is there to drive on.
- **What is selected** is blue with a white edge in every mode, also through what covers it. A ring with the name shows where it is when it is too
  small to see.
- **Hide or isolate a surface** with the boxes and the Only buttons in the legend, or hide single objects in the tree. It applies in every mode. A
  note says everything that is hidden, and Show all brings it back. A finding you click is shown all the same.
- **Theme** is light, dark or the system's, and is remembered. It covers the 3D view too, but not the textures.
- On a narrow or low screen, and at 200% zoom, the facts about the selection are one line, and **View** has the camera, what to show, the theme and the buttons to open another track.
  On a wider screen, **More** has the theme, those buttons and LOD.
- Only diffuse textures are shown, with simple light. Detail textures and AC shaders are not, so blended ground looks blurred
  up close. A texture that cannot be shown is grey and listed as a problem.

### After a new export

Press **Reload**. The layout, camera, selection, hidden objects, surfaces and other view settings are kept. Objects are found again by file and
name or path; one that cannot be told from others is let go. Nothing is watched, so nothing reloads by itself.

- **What changed** is said above the tabs: how many findings are fixed, new and unchanged since the last check, or that the files are the same. New
  ones are marked, and fixed ones are listed. What could not be checked this time is counted apart. A renamed object that still has its problem counts
  as one fixed and one new.
- Reload works in one click for a dropped folder or files, and in Chromium for the buttons too. Otherwise the app asks you to choose the folder once
  more and keeps the view. Drop the folder if the browser refuses to open it with the button.
- If a file that could be read before is missing or cut short, the export is probably not done. The app says so and shows nothing instead of half a
  track. Press Reload again when it is done. If the same damaged file is still there, the rest of the track is shown.

### Findings

The track is checked by itself once it is on screen, every layout of it. The Findings tab lists what the command line would for the
same folder, by severity and rule. Findings with the same cause are one problem, as in the agent report. Info starts closed, as does a
problem with more than five objects. **How to fix** is under each rule.

The tab says "incomplete" when some rules did not run, and "not checked" when none did.

- **Click a finding** to select its object and move there, in another layout if needed. The object is shown even if it was hidden, until
  you select something else. Findings about a file or folder cannot be clicked.
- **Export JSON** and **Export Markdown** save exactly what `kn5-inspect` prints.
- **Report for an AI agent** is Markdown to paste into an agent that works on the track: what is wrong, the likely consequence, how to fix it in
  Blender, what to ask first and how to see that it is fixed, with positions in both coordinate systems. It needs no knowledge of this program.
  Copy or download it, with or without Info.
- A file that cannot be read does not stop the rest. The rules that needed it are listed under "Some rules did not run". The command line
  stops with exit code 2 instead.
- Several loose `.kn5` files are checked one by one, with the rules that work on a single file.

`corepack pnpm build` writes static files to `apps/web/dist`. Serve them with any web server; opening `index.html` from disk does not
work. Tested in Chromium only.

## Command line

```bash
corepack pnpm exec kn5-inspect path/to/track          # check a track folder, every layout
corepack pnpm exec kn5-inspect path/to/track --json   # the same, for scripts
corepack pnpm exec kn5-inspect path/to/track --agent  # a report to paste into an AI agent
corepack pnpm exec kn5-inspect path/to/track.kn5      # check one file
corepack pnpm exec kn5-inspect dump path/to/track.kn5 # print its content as JSON
```

**Give the track folder when you can.** Each layout is checked as one scene made of all its kn5 files. A single kn5 skips the
rules that need the folder or another file, and the output lists them.

Output is Markdown: errors, then warnings, then info, each with a rule ID, the source of the rule, the file and the layouts it
applies to. The main layout is called `(main)`, and `""` in JSON. `nodeIndex` in JSON is the node's place in the file, counted
from the root (0), since several nodes can have the same path. `related` is another node the message names, such as the roof over a
spawn (R10). `object` has the name, the parents and the position in the kn5. Backticks, line breaks and invisible characters in names are written as
escapes, such as `\u0060`.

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
- `packages/validator`: `validateTrack`, `validateFile`, `matchSurfaces`, `formatMarkdown`, `formatJson`, `formatAgent`. One exported constant per
  rule in `src/rules/`
- `packages/test-fixtures`: kn5 writer, scene builder and in-memory folder for tests
- `apps/cli`: `kn5-inspect`
- `apps/web`: the viewer. `worker.ts` and `load.ts` read and parse, `validate.ts` runs the rules,
  `rows.ts` is the tree and what is hidden, `findings.ts` groups findings and finds their nodes, `surfaces.ts` is the surface patterns,
  `view.ts` finds nodes again after a reload, `compare.ts` says what changed, `keys.ts` is the shortcuts, `orbit.ts` turns the camera,
  `theme.ts` is the theme choice, `viewer.ts` is three.js. All colours are in `style.css`, also those of the 3D view
- `fixtures/blender-sample.kn5`: made by an independent exporter with `fixtures/generate_blender_sample.py`
