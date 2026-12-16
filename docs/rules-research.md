# Rule research (step 1b)

Researched 16 December 2026. Input for step 2. The spec is not edited; the changes below are proposals.

**Decided by Christer, 16 December 2026:** R13 and R14 are Warnings.

## Proposed spec changes

Confidence: **high** = two decompilation-based projects or a stock track agree, **medium** = one good source, **low** = inference.

| Rule | Change | Evidence | Confidence |
| --- | --- | --- | --- |
| Surface matching | Match `KEY` **anywhere** in the upper-cased mesh name, not right after the number. Exactly one key must match. Use one shared function for R10, R12, R13, R14, R24 and the viewer colours | [RA-surf], [AD-track] | High |
| Built-in keys | `ROAD`, `GRASS`, `KERB`, `SAND`, `WALL`. **`PIT` is not built in** | [Hagn-surf], [Guide], [RA-surf] | High |
| R14 | Keep, but redefine: more than one key matches, over all keys. The mesh silently gets a default surface | [RA-surf], [AD-track], [Guide] | High |
| R12 | Not `ROAD`. Require one physical mesh whose surface has `IS_VALID_TRACK=1` and is not `WALL` | Seven stock layouts have no `ROAD` mesh [RA-stock] | High |
| R10 | Drop the 0.5–3 m limit and the `ROAD`/`PIT` filter. Cast from 10 m above the spawn, 100 m down, against every physical mesh. No hit = Error. First hit is a surface above the spawn = Warning | The game moves each spawn onto that hit [RA-atlas] | Medium |
| R01 | Error only for missing `AC_PIT_0` or no timing set at all. Missing `AC_START_0` (circuit) or `AC_HOTLAP_START_0` = Warning. An A-to-B track needs `AC_PIT_0` too, but no start grid | Stock Touristenfahrten has 32 pits, no `AC_START_n` and no `AC_TIME_n` [RA-stock] | Medium |
| R02 | Info, not Warning | The five stock drag layouts have one gate [RA-stock] | High |
| R07 | Split: near miss of a known name = Error; unknown `AC_` name = Warning | No load stop for unknown names in the decompiled loader, against [Hagn-kn5] | Medium |
| R08 | Error only if the name exists **only** as a mesh. A dummy with a same-named mesh child is fine | [Guide] allows cubes; first match in the tree wins [RA-load] | Medium |
| R11 | Replace the `AC_TIME_0` to `AC_TIME_1` chord with the direction of the nearest gate, and use it to find swapped `_L`/`_R` | The chord is up to 119° off on correct layouts of the local track | Medium |
| R13 | Warning, not Error | No match gives grip 1.0 and a log line; loading goes on [RA-surf] | High |
| R17 | Warning, not Error | No source found for what AC does | Low |
| R20 | Replace with file checks (see R20): missing layout ini = Error, missing `FILE` = Error, no `models.ini` and no `<folder>.kn5` = Error | [RA-atlas], [RA-load] | High |
| R21 | Info. Allow `-` | Stock has `trento-bondone`, and two layout names of 16 characters [RA-stock] | High |
| R22 | Check per layout. `map.png` and the two `ui` images = Info; `ui_track.json` stays Warning | AC draws a missing `map.png` itself [RA-atlas] | Medium |
| R23 | Skip every `AC_` node | 6 of 7 hits on the local track are timing markers | High |

New rules worth adding, all cheap: see [Candidate new rules](#candidate-new-rules).

## How good the sources are

Kunos documentation: **not found**. Three kinds of sources, strongest first:

1. **Decompiled game.** Two projects reimplement `acs.exe` 1.16 from decompilation and cite function addresses: rustyAC
   (GPL-3.0) and acdecomp. Both read the same binary, so they can share a misreading. I read their notes and code, not the
   binary. Read for facts only; **never copy code** from them.
2. **Stock tracks.** rustyAC lists surfaces, spawns and gates for the Kunos layouts it loads. A rule that fires on those is wrong.
3. **Community guides and forum posts.** Old, partly contradictory. Page 1 and page 65 of the 102-page guide thread were read.

Nothing here was tested in AC. Custom Shaders Patch (CSP) hooks the same surface and spawn code, so a CSP install can behave
differently. Known CSP fixes: `FIX_SPAWN_POINTS` creates missing spawns and `FIX_SURFACE_TYPES` changes when a mesh counts as a wall
[RA-csp].

## Rules

"Source" is what the source says. "Inference" is mine. Severity names follow the spec.

### R01 Required objects

- **Source:** [Guide] lists the circuit minimum and the A-to-B set. A-to-B uses the same pit and hotlap names and has no start grid.
  It does not say what happens when one is missing.
- **Source:** Missing spawns are a suggested cause of "CANNOT HAVE 0 CARS IN RACE.INI" ([Guide] troubleshooting). One user reports
  that CSP crashes without `AC_PIT_0` ([Guide-65], unconfirmed).
- **Source:** The game finds these by name and builds an A-to-B track only when all four `AC_AB_` nodes exist [RA-timing].
- **Change:** as in the table. A partial `AC_AB_` set is an Error through R06 or here.
- **Inference:** the severities. No source ties `AC_HOTLAP_START_0` to anything but hotlap mode.

### R02 Recommended minimum

- **Source:** [Guide] gives this minimum, and adds that one start and one pit might work but was not tested.
- **Against:** five stock drag layouts have one gate and two spawns. Stock Trento-Bondone has one `AC_TIME` gate.
- **Change:** Info, and only for tracks without `AC_AB_`.

### R03 Numbering

- **Source:** supported. [Hagn-kn5] starts at 0. [Guide] says `AC_PIT_01` is wrong. The game looks up `AC_PIT_0`, `AC_PIT_1` … and stops at the
  first missing number, so later ones are ignored [RA-timing], [AD-lap].
- **Conflict:** the [FAQ] quotes a source that starts pits at 1. The loader contradicts it. One user said `AC_PIT_01` "worked"; not confirmed.
- **Change:** none, Error stays: the objects after a gap are certainly dead. Apply to `AC_START`, `AC_PIT`, `AC_HOTLAP_START`,
  `AC_TIME_ATTACK` and `AC_TIME` only. `AC_POBJECT`, `AC_AUDIO` and `AC_CREW` may have gaps.

### R04 Pit count against `pitboxes`

- **Source:** [Hagn-ui]: `pitboxes` sets the limit for AI selection. [CM-pits] counts `AC_PIT_n` from 0 until one is missing, summed over every
  file in the models ini.
- **Not found:** what happens when a session has more cars than pits.
- **Change:** keep Error. Count over the merged layout, up to the first gap. The value is a JSON **string** (`"25"`). Missing or not a
  number: Warning, no comparison.

### R05 Start count against pit count

- **Source:** [Hagn-kn5]: every car needs its own `AC_START_X`.
- **Against:** stock `drift` has 18 pits and 2 starts; Touristenfahrten has 32 and 0. Both exist for sessions without a grid (inference).
- **Change:** keep Warning, skip A-to-B tracks.

### R06 Gate pairs

- **Source:** supported. [Hagn-kn5]: each checkpoint needs both. The game stops at the first incomplete pair, so every later gate is lost
  too [RA-timing].
- **Change:** none. Include `AC_OPEN_FINISH`. One forum post writes `AC_TIME_L_0` ([Overview]); the game looks up `AC_TIME_0_L`, so that form is a
  near miss in R07.
- **Number of gates:** no limit in the loader. [Guide] says two intermediates; [Overview] says more work but the split app does not
  show them. Stock tracks have at most three gates. The spec's Info for more than three is right.

### R07 Unknown `AC_` names

- **Source:** [Hagn-kn5] says unrecognised logical objects seem to stop loading.
- **Against:** in the decompiled loader every `AC_` node is just hidden, and each feature looks up its own names. I found no check for
  unknown names [RA-surf], [RA-load]. Not tested.
- **Source for near misses:** capitals matter ([Min-surf]). `AC_PIT_0.001`, a Blender duplicate suffix, was the confirmed cause in one thread
  ([Zero-cars]).
- **Source:** a mesh named `AC_OBJECT_00` became invisible in game ([POBJ-hidden]), which fits the hiding rule. That makes an unknown `AC_` name worth a
  Warning.
- **Change:** Error when a name matches a known pattern after ignoring case, a `.001` suffix, leading zeros or `_L`/`_R` order, but not exactly.
  Also test names starting with `ac_` in lower case; the spec's text misses those. Otherwise Warning. Do not report a leading zero in
  both R03 and R07.

### R08 Spawns are dummies

- **Source:** [Guide] allows plain cubes as well as empties. [Hagn-kn5] recommends an empty.
- **Source:** a mesh node has no matrix of its own in kn5, and the game reads position and direction from the node itself [RA-load].
- **Inference:** a spawn that is only a mesh lands at the origin. A cube exported as dummy plus mesh works.
- **Change:** as in the table. Duplicates across files: the first in load order wins; a second **base node** with the same name = Warning.

### R09 Spawn Y axis

- **Source:** [Guide]: pivot Y up, Z forward. Nothing gives an angle.
- **Source:** the reimplementation places the car from the node's position and Z row only [RA-timing].
- **Inference:** what matters is that Z is near level. An unrotated Blender or 3ds Max pivot fails by 90°, so any limit finds it.
- **Change:** Error above 45°, Warning from 15° to 45°. Measured on the node's own matrix. Local track: 5.2° at most.

### R10 Spawn height

- **Source:** [Guide]: 1–2 m above the surface; closer "might create problems". [FAQ]: 1 m or more.
- **Source:** the game casts a ray from 10 m above the node, 100 m down, and moves the node to the hit. No hit leaves it in place
  [RA-timing]. Rays ignore faces seen from behind and hit every physical mesh, walls included [RA-surf].
- **Source:** stock Brands Hatch has a pit spawn 1.9 m up [Open-AC]. The local track's originals were 2.6–4.6 m up
  (`ac-track-rudskogen-gatebil/CLAUDE.md`, section B0).
- **Inference:** height hardly matters. A physical roof less than 10 m above the spawn does: the car is put on the roof.
- **Change:** as in the table. Count only faces that point up. Optional Info when the node is under 0.5 m or below the surface.

### R11 Spawn direction

- **Source:** Z is forward ([Guide]). No source for comparing with the next gate.
- **Local track:** the chord differs from a correct `AC_START_0` by 23° on the main layout and 29–119° on the free-roam layouts.
- **Source:** gates only count when crossed in one direction [RA-atlas], and `_L` is on the driver's left ([Guide]).
- **Change:** on a circuit, compare `AC_START_0` with the normal of gate 0 (driver's left = `_L`). More than 90° apart = Warning "start or gate 0 is
  reversed". Skip when they are far apart; 300 m is my starting value. If a spawn set differs inside itself, say nothing: kart grids do.

### R12 A road mesh exists

- **Source:** not supported as written. No `ROAD` mesh on stock `ks_monza66` junior and road, `ks_silverstone` gp, international and national,
  `ks_zandvoort` and `trento-bondone` [RA-stock].
- **Change:** as in the table, still Error.

### R13 Surface key exists

- **Source:** supported by the game log text `ERROR: SURFACE NOT FOUND FOR OBJECT` [RA-surf], also seen by a user in [Zero-cars].
- **Source:** the mesh then gets grip 1.0, counts as valid track, and the car's body does not collide with it. A shipped setting,
  `WARNINGS_AS_ERRORS=0`, is what keeps it from crashing [RA-surf].
- **Change:** Warning. Say what happens in the message: wheels stand on it, the body passes through.

### R14 Two keys in a name

- **Source:** strongly supported. [Guide] warns against it. The game collects every key found in the name; more than one gives the same default
  surface as no match, plus `ERROR: Mesh … CAN BE: …` [RA-surf], [AD-track].
- **Consequence:** `1GRAVEL_x_sand_01` drives like asphalt. Material names in mesh names are a typical cause.
- **Change:** as in the table. Warning stays. Keys can also clash with each other: `OUT` and `CONCOUT` in one file make every `CONCOUT` mesh
  ambiguous.

### R15 Mesh with children

- **Source:** supported. [Hagn-kn5] and [Hagn-kn5f]: engine crash. The moppius exporter refuses to write it [Moppius].
- **Not confirmed** in the decompilation projects. Forum advice to parent a visible mesh to an `AC_POBJECT_` mesh is about the editor; in kn5 the
  object is a dummy with a mesh as **first** child [RA-atlas].
- **Change:** none.

### R16 Vertex limit

- **Source:** 65,536 vertices ([FAQ], [RA-surf]), because indices are 16 bit. The spec says 65,535, which is the highest **index**; actools refuses more
  than 65,535 [CM-mesh].
- **Not found:** any source for 60,000. A mesh at 63,122 vertices ships in the local track.
- **Change:** Info from 60,000. Error above 65,536, and Error for an index outside the vertex list (the game reads past the mesh,
  [RA-load]).

### R17 Missing texture

- **Not found:** any source on what AC does. Textures can also be replaced from `skins/` folders at load [RA-atlas].
- **Change:** Warning. Ignore empty texture names. Look in the same kn5 only; whether textures are shared between a track's files was not
  found.

### R18 Unused textures or materials

- **Source:** none needed; own housekeeping rule. **Change:** none. Report one finding per file with a list, not one per item.

### R19 `materialId` out of range

- **Not found.** Own sanity check; nothing valid can produce it. **Change:** none.

### R20 Main file name

- **Source:** [Hagn-tracks], [Guide] and [Layouts] say the main kn5 must be named like the folder, or AC will not start.
- **Against:** the game reads `models.ini` first and only falls back to `<folder>.kn5` without one [RA-atlas], [AD-track], [CM-track]. Stock
  multi-layout tracks load numbered files. The local track has another name and is released to users.
- **Change:** replace with:
  - no layout, no `models.ini` and no `<folder>.kn5`: Error
  - `ui/<layout>/ui_track.json` without `models_<layout>.ini`: Error (fatal in game)
  - `FILE=` points to a missing file: Error (the game loads an empty node and goes on, so it fails silently)
  - a kn5 that no ini uses: Info
- Compare file names without case. Windows does, and so does a default Mac disk; a Linux server may not (inference).

### R21 Folder names

- **Source:** [Guide] gives 32 and 15 characters, lower case letters, digits and `_`, and credits "x4fab and/or shared memory definitions".
- **Against:** stock `trento-bondone` has a hyphen. Stock layouts `touristenfahrten` and `extended_circuit` have 16 characters [RA-stock].
- **Change:** Info. Keep 32 as the length limit for the folder; not contradicted, not confirmed. For layouts, drop the limit or use 32.

### R22 Missing files

- **Source:** paths under [Layout files](#where-layout-files-live). AC draws and saves `map.png` if it is missing [RA-atlas]. The game itself does
  not seem to read `ui/`; launchers do [RA-atlas].
- **Change:** as in the table. A missing `data/surfaces.ini` is Info: AC prints a warning and uses the system file.

### R23 Hidden mesh without physics

- **Source:** none; own rule. **Source for the exception:** [Guide] tells people to make spawn and gate objects invisible.
- **Change:** skip `AC_` nodes and everything below them. Also test `renderable=false`, the documented way to hide a wall ([Hagn-json]).

### R24 Pit lane surface

- **Source:** supported. `IS_PITLANE=1` turns on the limiter ([Hagn-surf]). A `PIT` mesh name alone is not enough ([Guide]).
- **Change:** none. Look at the matched surface's flag, never at the word `PIT`. An A-to-B track has no need for it (inference): skip.

## Candidate new rules

| Suggestion | Severity | Evidence |
| --- | --- | --- |
| `[MODEL_n]` or `[SURFACE_n]` has a gap: everything after it is ignored | Error | [RA-surf], [RA-load] |
| `KEY` has a lower-case letter: it can never match | Warning | [RA-surf]. Stock Nordschleife has `3dMISC`, so not an Error |
| `KEY=WALL` in `surfaces.ini`: walls become normal ground | Warning | [RA-surf] |
| `AC_` spawn or gate below a parent with its own transform: the game uses the node's own matrix, not the world matrix | Warning | [RA-load] |
| Physical mesh below a node with a transform, or in a model with non-zero `POSITION`/`ROTATION`: drawn moved, collides unmoved | Warning | [RA-load]. One project only |
| `WAV_PITCH=extended-N`: needs CSP, plain AC stops while reading the file | Info | [RA-port] |

The last two need care: they come from one project and were not tested in game.

## Known object names for R07

Names are case sensitive. `n` is a number from 0 without leading zeros.

| Pattern | Meaning | Source |
| --- | --- | --- |
| `AC_START_n` | Grid | [Guide], [RA-atlas] |
| `AC_PIT_n` | Pit box | [Guide], [RA-atlas] |
| `AC_HOTLAP_START_n` | Hotlap start. 0 is the only one documented | [Guide], [Moppius-names] |
| `AC_TIME_ATTACK_n` | Time attack start. On stock Monza | [RA-atlas], [RA-stock] |
| `AC_TIME_n_L`, `AC_TIME_n_R` | Gate. 0 is start and finish | [Hagn-kn5], [RA-atlas] |
| `AC_AB_START_L/R`, `AC_AB_FINISH_L/R` | A-to-B start and finish | [Guide], [RA-atlas] |
| `AC_OPEN_FINISH_L/R` | Finish on drag strips | [RA-atlas], [FAQ] |
| `AC_OPEN_START_L/R` | Same family. The FAQ calls both "not completely functional"; not found in the loader | [FAQ], [Moppius-names] |
| `AC_POBJECT*` | Movable object. Prefix match, no `_` needed | [Guide], [RA-atlas] |
| `AC_AUDIO_*` | Sound source. Prefix match | [Guide], [RA-audio] |
| `AC_REVERB_*` | Reverb zone, named by `NODE=` in `audio_sources.ini` | [Guide-65], [Reverb] |
| `AC_CREW_n*` | Pit crew. Suffixes occur: `AC_CREW_0_LODB5`, `AC_CREW_??_SUB0` | [RA-atlas], [Crew], [CSP-magione], [CSP-vir] |

- **Also accept** any name used as `NODE=` in the layout's `data/audio_sources.ini`, and mesh children below a known `AC_` node (`AC_POBJECT_24_SUB0`).
- **Any set name works:** the game builds `AC_<SET>_n` from `SPAWN_SET` in `race.ini` [RA-atlas]. Custom modes can therefore have other names. One more
  reason for Warning.
- **CSP-only names:** none found. The [CSP docs](https://cup.acstuff.club/docs/csp/tracks/general-options) page on track options has no `AC_` names. CSP's
  rally mode reads the normal `AC_AB_` and `AC_TIME_` gates [CSP-rally]. The CSP docs were not read in full.
- **Outside `AC_`**, for information: `KS_START_LIGHT_n` [RA-atlas] and `KSTREE_GROUP_*` [FAQ].

## Physical mesh names

One line: `<number other than 0><anything that contains exactly one surface key>`.

| Question | Answer | Source |
| --- | --- | --- |
| Who is physical | A mesh node (class 2) whose name starts with a number other than 0. Skinned meshes never are | [RA-surf], [RA-load] |
| Number | Leading zeros are fine (`01ROAD`). `0ROAD` is visual only. Need not be unique. Groups meshes; does not affect the surface | [RA-surf], [Hagn-kn5], [Guide] |
| Key position | Anywhere in the name. `12_main_ROAD` works. Docs describe `<ID><KEY><suffix>`, which is the safe way to write it | [RA-surf], [AD-track] |
| Case, mesh name | Does not matter: the name is upper-cased first | [RA-surf], [AD-track] |
| Case, `KEY=` | Matters: it is not upper-cased | [RA-surf] |
| Separator | None needed. Keys may contain `-` and `_` (`TRM-TN-A`, `TARMSIL_A_` in stock tracks) | [RA-stock] |
| `WALL` without a number | **Conflict.** [Guide] and [FAQ] say it collides. The loader requires the number. Treat as visual only; 113 such meshes in the local track | [RA-surf] |

**Which keys exist**, in this order, later ones replacing the whole entry with the same `KEY`:

1. `WALL`, built into the program
2. `system/data/surfaces.ini`: `ROAD`, `GRASS`, `KERB`, `SAND`
3. the layout's own `data/surfaces.ini`

The tool has no AC install, so it must hard-code 1 and 2. A track may rely on `ROAD` without defining it. Values in a
[public copy][Sys-surf] of the system file, with `IS_PITLANE=0` on all four:

| Key | `FRICTION` | `IS_VALID_TRACK` |
| --- | --- | --- |
| `ROAD` | 1 | 1 |
| `GRASS` | 0.6 | 0 |
| `KERB` | 0.92 | 1 |
| `SAND` | 0.8 | 0 |

**`IS_PITLANE`** is a per-key flag, 1 or 0, default 0. No built-in key sets it, so a track without its own key has no limiter zone.
Stock tracks use `PITS`, `PITLANE`, `PIT-SILV`, `PITSPA` and others. Nothing depends on the word.

**`surfaces.ini` sections** are `[SURFACE_0]` upwards, and reading stops at the first gap [RA-surf]. Other sections (`[_SCRIPTING_PHYSICS]`) and
`_EXT_` keys belong to CSP and must be ignored, not reported ([CSP-surf]).

## `models.ini`

```ini
[MODEL_0]
FILE=track.kn5
POSITION=0,0,0
ROTATION=0,0,0
```

| Question | Answer | Source |
| --- | --- | --- |
| Format | `[MODEL_n]` from 0 to the first gap. `FILE` is relative to the **track** folder, also for layouts | [RA-load], [AD-track], [Layouts] |
| `POSITION` | `x,y,z`. Metres, as the kn5 itself (inference). **Replaces** the root node's translation; it is not added | [RA-load] |
| `ROTATION` | **Degrees**: heading (about Y), pitch (about X), roll (about Z). Multiplied onto the root node's matrix | [RA-load] |
| Missing `FILE` | Empty node, loading goes on | [RA-load] |
| Other sections | `[DYNAMIC_OBJECT_n]`: moving scenery with its own `FILE`. Count these files as used | [RA-atlas] |

**Rotation in three.js:** `new Euler(-pitch, -heading, -roll, 'YXZ')` with the angles in radians. I derived this from rustyAC's matrix code
and checked it numerically against that code for one set of angles, not against the game.
**Conflict:** [CM-map] reads the same order but passes the values without converting from degrees, and rotates the position too. I trust
the decompilation. Stock tracks use `ROTATION` on a few models without physics [RA-port].

**For the merged scene:** load order is file order, and the first node with a name wins. Give each model's root the matrix above.

### Which file is loaded

| Case | File | If missing |
| --- | --- | --- |
| No layout chosen | `models.ini` | `<folder>.kn5` |
| Layout `x` | `models_x.ini` | Fatal error. No fallback to `models.ini` |

Source: [RA-atlas]; the same paths in [CM-base] and [AD-track]. `models.ini` and layouts can coexist: Content Manager treats `ui/ui_track.json` as the main layout
when it exists [CM-track]. That is the local track's setup.

**How to list layouts:** every folder in `ui/` that has a `ui_track.json`, plus the main one if `ui/ui_track.json` exists. This is Content Manager's rule
[CM-track]. Do not list by `models_*.ini` alone, or a missing one is never found.

### Where layout files live

| File | No layout | Layout `x` |
| --- | --- | --- |
| `surfaces.ini` | `data/` | `x/data/` |
| `map.png` | track folder | `x/` |
| `ui_track.json`, `preview.png`, `outline.png` | `ui/` | `ui/x/` |
| AI lines | `ai/` | `x/ai/` |

Sources: [CM-base], [CM-track], [CM-layout], [RA-atlas]. No fallback from `x/data/surfaces.ini` to `data/surfaces.ini` was found: the system file is used instead.
**Conflict:** [Hagn-tracks] shows `map.png` under `ui/` (as summarised by a fetch tool; I did not see the page itself). Content Manager, the decompilation and the
local track all have it outside `ui/`.

## Reality check: Rudskogen

Read only, 16 December 2026, version 1.34.0. Node names and matrices were read with that repo's own `kn5read.py`. Seven layouts: the main one (`models.ini`),
`gatebil` and five `fri_*`. "Merged" means one layout as one scene.

**Folder layout:** matches the tables above. Every layout has its models ini, `data/surfaces.ini`, `map.png`, `ui_track.json`, `preview.png` and `outline.png`. All seven
`surfaces.ini` are identical. No gaps in any numbering. All `POSITION` and `ROTATION` are zero. All kn5 parent matrices above physical meshes are identity.

| Rule as written in the spec | Result | Verdict |
| --- | --- | --- |
| R01, R12, one file at a time | Errors: spawns, gates and roads are in different files | **False.** Merged: none |
| R04, R05 | 25 pits, 50 starts, `pitboxes` 25; `fri_*` 12, 12, 12 | Pass |
| R09 | 5.2° at most | Pass |
| R10 | All 201 spawns in the six spawn files are 1.00 m up. The 25 `fri_rally` spawns stand on a `RALLY` mesh. 25 pits stand on `PITS`, which passes only because it starts with `PIT` | **False errors** on 25 in `fri_rally` |
| R11 | `fri_*`: 29–119° off the chord | **False** |
| R14 | 18 meshes match two keys | **Real**, see below |
| R16 | `1KERB_OBJ1`, 63,122 vertices | Noise, works |
| R18 | 15 unused materials in the main file | True, harmless |
| R20 | All seven layouts: no file is called `rudskogen.kn5` | **False** |
| R21 | `Rudskogen` has a capital letter | Only style, so Info |
| R23 | 7 meshes, 6 of them timing markers | **6 false**, `OBJ32` may be real |
| R02, R03, R06, R07, R08, R13, R15, R17, R19, R22, R24 | Nothing | Pass |

Each timing gate is a dummy with a mesh child of the same name. A duplicate check must compare base nodes only.

### Probably real problems in that track

Predictions from the decompilation, **not tested in AC**:

1. **18 ambiguous meshes** in `rudskogen_motorsenter.kn5`: 14 `1GRAVEL_…_sand_mat_01` (`GRAVEL` + `SAND`), 2 `1RALLY_RUD7M_runoff_…_sand_mat_01`, `1RALLY_RUD7G_pad_gravel` and
   `1SAND_ROAD_18`. They would get grip 1.0 instead of 0.7 to 0.9, count as valid track and have no damping. `CLAUDE.md` there calls RALLY and gravel
   grip "untested in AC", which fits.
2. **`fri_garasje`:** all 25 spawns are under `1WALL_RUDP_shell_membrane`, a physical roof about 3.7 m above them. The game's ray starts 10 m up, so cars would
   start on the roof.
3. **`WAV_PITCH=extended-0`** in every layout: the track needs CSP. Probably on purpose, since the same file has `[_SCRIPTING_PHYSICS]`.

## Not found or not verified

- Any official Kunos document.
- What AC does with: a missing texture, more cars than pits, a bad `materialId`.
- Whether unknown `AC_` names ever stop loading. Hagn and the decompilation disagree.
- Whether `WALL` without a number collides, with or without CSP.
- How CSP changes R13 and R14. It hooks the matching function; what the hook does was not found.
- The [overtake.gg thread](https://www.overtake.gg/threads/help-request-error-cannot-have-0-cars-in-race-ini-after-adding-extra-pits-and-starter-spots-to-track.252702/) on the "0 cars"
  error (HTTP 403), and 100 of the guide's 102 pages.
- Forum and Hagn pages were read through a fetch tool that summarises. Check the page before quoting one.

A short AC session could settle the most important ones: one test track with a two-key mesh, a roofed spawn and an empty dummy called `AC_FOO_0`, with and
without CSP.

## Sources

GitHub links are pinned to the commit that was read, except where the link says `HEAD` or `master`.

- [RA-surf]
- [RA-atlas]
- [RA-load]
- [RA-timing]
- [RA-stock]
- [RA-port]
- [RA-csp]
- [RA-audio]
- [AD-track]
- [AD-lap]
- [CM-base]
- [CM-track]
- [CM-pits]
- [CM-layout]
- [CM-map]
- [CM-mesh]
- [Open-AC]
- [Sys-surf]
- [Moppius]
- [Moppius-names]
- [CSP-magione]
- [CSP-vir]
- [CSP-rally]
- [CSP-surf]
- [Hagn-kn5]
- [Hagn-kn5f]
- [Hagn-tracks]
- [Hagn-surf]
- [Hagn-ui]
- [Hagn-json]
- [Guide]
- [Guide-65]
- [FAQ]
- [Overview]
- [Min-surf]
- [Layouts]
- [Zero-cars]
- [POBJ-hidden]
- [Reverb]
- [Crew]


[RA-surf]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/map/track_surface.md
[RA-atlas]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/atlas/track.md
[RA-load]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/loader.rs
[RA-timing]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-physics/src/track/timing.rs
[RA-stock]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/port/tracks.md
[RA-port]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/port/tracks.md
[RA-csp]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/docs/csp/physics_config_and_api.md
[RA-audio]: https://github.com/thesupersupersigma/rustyAC/blob/226a8cc7df5b/crates/rustyac-audio/src/track.rs
[AD-track]: https://github.com/taskbar198/acdecomp/blob/6c20e998ee8e/acphys/track.py
[AD-lap]: https://github.com/taskbar198/acdecomp/blob/6c20e998ee8e/acgfx/laptiming.py
[CM-base]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager.Tools/Objects/TrackObjectBase.cs
[CM-track]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager.Tools/Objects/TrackObject.cs
[CM-pits]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager/Pages/Selected/SelectedTrackPage.xaml.cs
[CM-layout]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcManager.Tools/Objects/TrackExtraConfigurationObject.cs
[CM-map]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcTools.Render/Kn5SpecificSpecial/TrackMapRenderer.cs
[CM-mesh]: https://github.com/gro-ove/actools/blob/e5e5c94b8dee/AcTools.ExtraKn5Utils/Kn5Utils/Kn5MeshBuilder.cs
[Open-AC]: https://github.com/rhythmerc/open-ac/blob/164a22bb86b5/docs/formats/assetto_corsa.md
[Sys-surf]: https://github.com/Ilcoups/RedLine-Souls-Assetto-Corsa-Server/blob/HEAD/system/data/surfaces.ini
[Moppius]: https://github.com/moppius/blender-assetto-corsa-tools/blob/5f0c163cd75f/exporter/node_writer.py
[Moppius-names]: https://github.com/moppius/blender-assetto-corsa-tools/blob/5f0c163cd75f/utils/constants.py
[CSP-magione]: https://github.com/ac-custom-shaders-patch/acc-extension-config/blob/master/config/tracks/magione.ini
[CSP-vir]: https://github.com/ac-custom-shaders-patch/acc-extension-config/blob/master/config/tracks/vir.ini
[CSP-rally]: https://github.com/ac-custom-shaders-patch/acc-lua-internal/blob/HEAD/included-new-modes/rally/mode.lua
[CSP-surf]: https://cup.acstuff.club/docs/csp/tracks/surface-tweaks
[Hagn-kn5]: https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/track-kn5
[Hagn-kn5f]: https://sites.google.com/site/hagn99/assettocorsa/modding/kn5-files
[Hagn-tracks]: https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks
[Hagn-surf]: https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/data/surfaces-ini
[Hagn-ui]: https://www.sites.google.com/site/hagn99/assettocorsa/modding/tracks/ui/ui_track-json
[Hagn-json]: https://sites.google.com/site/hagn99/assettocorsa/blender-kn5-exporter/settings-json
[Guide]: https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/
[Guide-65]: https://assettocorsamods.net/threads/build-your-first-track-basic-guide.12/page-65
[FAQ]: https://www.assettocorsamods.net/goto/post?id=1899
[Overview]: https://assettocorsamods.net/threads/overview-elements-ac_xxxxx.2471
[Min-surf]: https://www.assettocorsamods.net/threads/minimum-amount-of-surface-objects.363
[Layouts]: https://assettocorsamods.net/posts/2037/
[Zero-cars]: https://assettocorsamods.net/goto/post?id=20391
[POBJ-hidden]: https://assettocorsamods.net/threads/ac_pobjects-disappear-in-game.2776/
[Reverb]: https://assettocorsamods.net/threads/sound-in-tunnel.3251/
[Crew]: https://assettocorsamods.net/threads/hide-ac_crew-objects.2110/
