# Contract issues and notes: FV0b, the test tools and fixtures part of the scaffold of "the rest of the first working version" (10 Dec 2026)

Written only by FV0b, the second half of the scaffold step FV0 (docs/fv/FV-DESIGN.md FV-9.1 and FVA-1). It ran beside FV0a (contracts,
routes, tracers, the generated client, `app/CLAUDE.md`), whose files it did not touch. Branch `first-version-rest`; nothing was
committed, pushed, deployed, stashed or switched; `app/data` was only read; no port was opened; no install; nothing under `dist/` or
`PROJECT/detector/` was written. Notes while working: `PROJECT/.claude/scratch/fv/fv0b/NOTES.md` (with the two scratch reference scripts
that worked out the case files' expected outputs, `gen-choices.mjs` and `gen-finish.mjs`). `WT_TMP` was `%TEMP%\wt-fv0b`.

## 1. What was made, file by file

| File | What |
|---|---|
| `fixtures/fv/versions/test-bank-v2/{model.json, source/pieces.json, version.json, stages.json}`, `fixtures/fv/versions/presidential-suite-layout-v1/` (the same four) | byte-for-byte copies (checked with `cmp`) of the owner's test-bank v2 and presidential-suite-layout v1 from `app/data/projects/` (read only; both tracked in git, `git status data` clean before and after) |
| `fixtures/fv/versions/manifest.json` | sha1 and size of each of the 8 files, the counts read from each `pieces.json` (section 2), the model's floors, furniture, rooms |
| `tools/fv/copy-fv-versions.mjs` | makes the copies and the manifest (`--from <store>`); `--check` = the folder equals its manifest, no file more or less |
| `tools/fv/make-fv-store.mjs` | `--out <dir> [--force]`: a store of both versions plus an empty library (section 3); `--check` |
| `tools/fv/make-test-glb.mjs`, `make-test-fbx.mjs`, `make-test-pdf.py` | the generated test files (section 3); each `--out <dir>`, prints what it wrote, writes a `*-facts.json`, has `--check` |
| `tools/fv/lib.mjs` | shared: temp folders, tree comparison, stored-block zlib stream, palette PNG writer |
| `tools/fv/scene-summary.mjs` | prints / re-records the scene summary (section 5) |
| `packages/viewer/test/unit/fv/scene-summary.ts`, `scene-before.test.ts` | builds the summary headless; the unit test (5 tests) |
| `fixtures/fv/scene-before.json` | FVA-1: the scene of today's viewer for each fixture version (34,141 bytes), recorded before any FV change |
| `fixtures/fv/choices.cases.json` | model choice resolution and frames: 22 cases, 6 rules, 5 open questions (section 4) |
| `fixtures/fv/finish-match.cases.json` | room and face matching, name rules: 12 cases, 5 rules, 6 open questions (section 4) |
| `services/builder/tests/test_fv_pdf_fixture.py` | pypdf (the builder venv's pin) reads the generated PDF back: 7 tests |
| `fixtures/fv/README.md`, `tools/fv/README.md` | what each file is, who owns it, how to remake it |
| `app/.gitignore` | `fixtures/fv/made/`, `fixtures/fv/**/*.glb`, `*.fbx`, `*.pdf`, `data/library/blobs/` (tested with `git check-ignore`; `PROJECT/Chair.glb` and `furniture_test/` are not named: the root `.gitignore` already ignores `*.glb`, as before) |
| `docs/contract-issues/FV0b.md` | this note |

## 2. The fixture versions: the real numbers

All four files were in the store for both versions (nothing missing, nothing invented). FV-9.1's numbers hold exactly:

| | pieces | `drawnVariant` mirrorY | turned180 | `insertMirrored` | no INSERT (`ins` null) | variant null | variant same |
|---|---|---|---|---|---|---|---|
| test-bank v2 | 173 | 27 | 1 | 0 | 1 | 24 | 121 |
| presidential-suite-layout v1 | 74 | 12 | 1 | 8 | 34 | 40 | 21 |
| **between them** | 247 | **39** | **2** | **8** | **35** | 64 | 142 |

The eight mirrored inserts are all the suite's `Gruppo-19` tables with `sx 10, sy -10` (so `flip: 'y'`; no drawing has a negative `sx`).
Model facts (from the manifest): test-bank v2: floors L1 and L2, 173 furniture boxes in 13 kinds, 154 parts, 49 openings, 29 spaces
(13 named), offset (1.212, 0.352), model sha1 `0b36911854fa...` (= the version's `modelSha1`). Suite layout v1: floor L1, 74 boxes in 8 kinds,
35 parts, 25 openings, no spaces, offset (13.329, 6.575), model sha1 `9041e84fa2bb...`. Sizes: model.json 137,410 / 40,289 B;
`source/pieces.json` 68,506 / 21,685 B; version.json 2,450 / 1,959 B; stages.json 299,002 / 157,975 B. The repository stores every
file as it is (`* -text` in `.gitattributes`), so no line end changes on checkout.

## 3. The tools

**`make-fv-store.mjs`** (modelled on the e2e kit's seed, which runs `python -m walkthrough_api.seed` into `--data`: here the files come
from the fixtures, not the prototypes): `<out>/projects/<id>/meta.json` and `versions/<n>/{version.json, model.json, stages.json,
source/pieces.json}` for both versions, `<out>/library/blobs/` empty, and `<out>/.fv-store.json`. Opened with the API's own `LocalStore` (checked
ad hoc, read only): both projects and versions list, `model.json` and `stages.json` read, no overrides. It refuses `app/data` and anything inside
it, and a non-empty folder that is not an earlier store of the tool (`--force` replaces only such a folder). **The library** is the layout of FV-2.2
with no `index.json`: FV0a's `LibraryStore.read_library()` answers `None` for that and the route then serves the built-in defaults and writes
nothing on a GET (`store/base.py`); `if_revision` 0 means "no index file yet". So nothing in FV0a's contract was needed for more, and **no
TODO for FV3** except this one line: if a browser spec wants a library that already holds entries, FV3 or FV7 adds the entries through the
API (or an `--index` option here once `LibraryIndexFile` is written by `LocalStore`).

**`make-test-glb.mjs`** writes the GLB bytes itself (a 12-byte header, a JSON and a BIN chunk), not through three's `GLTFExporter`: that one needs
a browser's `FileReader` and a canvas for the image, and its bytes are not pinned by us. Coordinates are rounded to 6 decimals before they become
float32; the one 256 x 256 image is a palette PNG whose zlib stream holds stored blocks only, so the same bytes come out on every machine. Files:

| File | Bytes | Triangles | What |
|---|---|---|---|
| `chair-12k.glb` | 353,184 | 12,000 exactly (every instance counted) | seat and back (heavy grids, UVs, "Seat fabric" with the 256 px texture), legs, an armrest mesh used twice (the left one a node with scale (-1, 1, 1): a mirrored part), a metal frame; three materials; parts authored Z-up under a root node turned -90 degrees about X and moved by (2.5, 0, -1.2), the model itself centred at (1.8, 0.6): 620 x 540 x 800 mm (w x d x h), base on y = 0, footprint centre at (4.3, -1.82) m, so the import's origin rule takes `'centre'` |
| `tiny.glb` | 1,576 | 12 | one 0.3 m box at the origin, base on y = 0, one material |
| `refused-external-uri.glb` | 1,688 | 12 | an image with `uri: "https://example.invalid/wood.png"` |
| `refused-external-buffer.glb` | 1,620 | 12 | a second buffer with `uri: "tiny-extra.bin"` (one more than FV-9.1 names: FV-2.7 lists "no uri on buffers or images" as two checks) |
| `refused-draco.glb` | 1,804 | - | `extensionsRequired: ["KHR_draco_mesh_compression"]` and a primitive that needs it |
| `refused-not-a-glb.glb` | 46 | - | plain text under a `.glb` name |

`chair-12k.glb` and `tiny.glb` were loaded through three's `GLTFLoader` in Node (images stubbed): 12,000 and 12 triangles, three materials, a map of 256 px,
one mirrored mesh (negative determinant), the sizes above; the refused ones: Draco and "not a GLB" are refused by the loader too, the external URIs
are only named in the file (the loader tries them; the API's own check refuses them first, FV3). **`make-test-fbx.mjs`**: `cube-2mat.fbx`, an ASCII FBX 7.4
(`FBXHeaderExtension`, `FBXVersion: 7400`) with one mesh of six quads (12 triangles), two materials ("Red paint" on the four sides, "Blue paint" on top and
bottom), a cube of 40 file units (centimetres: `UnitScaleFactor 1`, so it reads as 40 m and the unit rule has to propose 0.01); loaded through
`FBXLoader` in Node: 12 triangles, two material groups, size 40, base on 0. **`make-test-pdf.py`** (standard library only; run it with `node
tools/run-builder-py.mjs`): PDF 1.7 with a cross-reference stream (PNG-up predictor) and one object stream holding 13 objects (catalogue, page tree, both
pages, the fonts, the five layers); layers named like the real plotted file's (`fvplan.dwg$0$A-WALL` ... `A-DOOR`, `S-COLS`, `A-AREA-IDEN`,
`A-ANNO-TTLB`); page 1: walls as an outer rectangle (`re`) and an inner closed path at 0.7 pt, 96 hatch lines at 0.18 pt on the same layer, a door (leaf and a
Bezier quarter arc, 0.35 pt), two uses of one form object (the column symbol), LIVING in a Type0 / Identity-H font through a ToUnicode map, the text 1:100
in Helvetica; page 2: a corridor under `0.5 0 0 0.5 0 0 cm` with doubled coordinates and widths (the widths are right only through the transform: 80 hatch
lines), a door, 1:100; page 1's content Flate-coded, page 2's plain. 7,570 bytes. `pdf-facts.json` records what is in it (counts per layer and effective width).
Opened in pypdf (the test) and, once by hand, in PyMuPDF: 2 pages, 5 layers.

## 4. The case files

Both follow `effective.cases.json`: `format`, `about`, `rules`, the data, `cases[]` with `name`, `why`, inputs and `expect`; plus an `open` list. The expected
outputs were worked out twice: by a small reference script that follows the rules text word for word (kept in the scratch folder, not in the repo) and by hand
for the frame and matching cases (the arithmetic is in each `why`). FV1 / FV2 / FV3 must each give every `expect`; a disagreement is theirs to settle.

**`choices.cases.json`** (owner after FV0: FV1; FV3 reads). Rules: R1 the ladder piece > family of this version > family of the library > kind > box (`'box'` is
a result and stops the search); R2 the family form (white space removed, lower case) on the piece's family, the `families` keys and the library's families, a piece
without a family has no family level; R3 a key the library lacks counts as box (no fall-through) and goes to `gone`; R4 removed pieces and unknown ids, `now`
(moved, turned, re-kinded boxes); R5 the frame `I = T(at) R(turn) diag(mx, my)` (insertion origin = the INSERT's point, centre origin = the box's drawn centre;
`turned180` adds 180; `flip` and `variant` reflections multiply; the staff flip is one more y -> -y; no placement = the box, `by: "box"`); R6 a moved or turned box
carries its model. 22 cases: the library by form, an empty library, the whole ladder, each level beating the next, box on a piece / family / kind, missing keys,
a re-kind, removed and unknown pieces, an added box; and 9 frame cases (insertion and centre origin, variants, a negative turn, the staff flip, no placement, a
moved box, a turned box, a moved box without placement, a turned box with centre origin). **Open questions** written in the header, with no case: Q1 two library models
holding one family form; Q2 an INSERT scaled negative on both axes; Q3 a flip and a variant on the same axis (the literal product cancels them; whether the
family's first piece's own flip is factored out is not settled); Q4 "Mirror like this one": its members for a piece with no `drawnVariant`, removed pieces and
other floors, and whether each member is toggled, set to true or set to the card's state; Q5 a missing key used only by a removed piece, an unknown id or a
kind no live piece has.

**`finish-match.cases.json`** (owner after FV0: FV2; FV3 reads). Rules: M1 a room entry belongs to the room of its floor that contains `at` (outline minus holes;
any point inside, not only the room's own key); M2 a face entry to the face whose own `at` is within 0.05 m and whose inward normal is within 5 degrees (the normal
decides across a thin wall); M3 an entry that matches nothing is not applied and is listed by index; M4 a room's finishes: its name rule row, the default row last,
each of floor / walls / ceiling from the room's own entry first, then the row, else null; M5 a feature wall beats the room's wall finish for its face only. 12 cases
(name rules, five room-matching cases incl. a hole and a floor mismatch, a version without rooms, five face / feature-wall / precedence cases). The test plan has
five rooms on two floors with a 2 cm party wall. The name rules in the file are **test data**: FV-3.1 gives the seed rows' words but the finishes of the first row
only. **Open questions** (header, no case): Q1 whole word or part of a word ("Bathroom" for "bath"), splitting, accents; Q2 a name with words of two rows; Q3 two
entries for one room or one face; Q4 a point on an edge, two faces within the limits; Q5 a finish key the library lacks; Q6 the seed's own rows.

**One path discrepancy for the main session:** FV-2.5's text and the comment on `ModelChoices` in `contracts.ts` (FV0a's file, so not touched here) still name
`packages/viewer/test/fixtures/fv/choices.cases.json`; FV-9.1 and the work order say `fixtures/fv/`. The file is in `fixtures/fv/`; FV1's viewer test reads it there.

## 5. scene-before.json (FVA-1)

Recorded on 10 Dec 2026 ~15:05, after `git status` showed `core/`, `furniture/`, `model/` and the shared test context unchanged (FV0a's changes were `contracts.ts`,
`viewer.ts`, `offline/entry.ts`, `testhook/hook.ts` and the new `models/`, `scene/` stubs). For each fixture version (the manifest's sha1 is recorded): **parts**, from the real
`buildScene`: per floor every group child by name, type, vertices, triangles and material (type, colour, opacity, transparent, side, roughness, metalness, polygon
offset) with a count (the merge groups `L1 solid:follow` ..., edges, plates, stairs, ceilings), colliders, walkables, surfaces, late and rise items, the ticks' lists, plinths,
the ground plane; **furniture boxes**, from the real `installFurniture` on the shared test context: per floor and kind the count and the face and edge colours, colliders,
late objects (test-bank v2: 81 + 92 boxes in 12 + 11 kinds; the suite: 74 in 8 kinds); **lights**: today's hemisphere light (`0xffffff`, `0xe4dfd6`, 1.6), the sun (`0xffffff`,
1.6, at (-20, 40, 15)) and the background `0xeef0f2`. **Limit, on purpose:** the real context needs a `WebGLRenderer`, which Node and happy-dom do not have, so the lights are
read from the SOURCE of `core/context.ts` by four regular expressions (the test fails with a plain sentence if a line moves: whoever moves it changes the reader). The live
lights are FV2's browser check (`scene/light.test.ts`, FVA-16). The test: 5 tests (the sha1s, the parts, the boxes, the lights, the whole file); `WT_FV_RECORD=<file>` records instead
of comparing, `node tools/fv/scene-summary.mjs --write` is the one way to re-record, and only on purpose. Recorded twice: identical.

## 6. The checks (from `app/`, `WT_TMP=%TEMP%\wt-fv0b`, `PYTHONIOENCODING=utf-8`)

| Check | Result |
|---|---|
| `node tools/fv/copy-fv-versions.mjs --check` | ok: 2 versions, 8 files; mirrorY 39, turned180 2, mirrored inserts 8, no INSERT 35 |
| `node tools/fv/make-fv-store.mjs --check` | ok: 11 files made twice, identical byte for byte |
| `node tools/fv/make-test-glb.mjs --check` | ok: 7 files made twice, identical |
| `node tools/fv/make-test-fbx.mjs --check` | ok: 2 files made twice, identical |
| `node tools/run-builder-py.mjs tools/fv/make-test-pdf.py --check` | ok: 2 files made twice, identical |
| `npx vitest run --project viewer packages/viewer/test/unit/fv` | 1 file, 5 tests passed |
| `node tools/run-builder-py.mjs -m pytest services/builder/tests/test_fv_pdf_fixture.py -q` | 7 passed |
| `npm run typecheck` | passed (all five tsconfigs; FV0a's files were already in the tree and typecheck cleanly with mine) |

No `__pycache__` was left under `services/` (outside the venvs) or `tools/`; the temp folders under `%TEMP%\wt-fv0b` hold only made files.

## 7. Departures and why (the simplest reading, recorded)

1. **Extra tools and files** beyond FV-9.1's list: `copy-fv-versions.mjs` (the copy is reproducible and checkable), `lib.mjs`, `scene-summary.mjs`, `*-facts.json` next to each generated file (the tests read
   what is in a file instead of counting it again), `refused-external-buffer.glb` (split from the URI case: two separate API checks), `--check` also on `make-fv-store.mjs` and `copy-fv-versions.mjs`.
2. **The GLB is written by hand**, not with `GLTFExporter` (needs `FileReader` and a canvas; its bytes are not ours): FV-9.1 allows it.
3. **`make-fv-store.mjs` writes `meta.json` itself** (from each `version.json`; the owner's lists test-bank's versions as [1, 2] and only v2 is copied), writes no thumbnails, 3ds Max scripts or project settings (FV-9.1 names four
   files), and a library with no `index.json`.
4. **The lights in `scene-before.json` are read from the source** of `core/context.ts` (section 5), not from a live context.
5. **The case files' expected outputs come from a scratch reference** that is not in the repo; the cases a rule does not settle have no case and an `open` entry instead (R5's reflections multiply: the one reading taken without
   an open question, because the design's formula `I = T(at) R(turn) S V F` is a product of diagonal reflections).
6. **The PDF test makes the file itself** in pytest's temp folder (and reads `WT_FV_MADE=<folder>` when given); when the tool cannot make it, it skips, and fails under `WT_INTEGRATION=1`, as the project's tests do for a missing input.
7. **`fixtures/README.md`** (the folder's top README, "scaffold: nobody edits") was not changed; it does not list `fv/`. Its one line is for the main session or FV0a.
8. **Not done, not asked:** `FOR_3D_TEAM_FV.md`, the `app/CLAUDE.md` section and the contract files are FV0a's.
