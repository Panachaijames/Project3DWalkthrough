# Contract issues and notes: step PI, picture input (17 - 18 Dec 2026)

Written by the main session from the agents' notes (kept in `PROJECT/.claude/scratch/pi/`: `pi1/` the picture reader and
its wiring, `pi2/` the Files step, `pi3/` the plan picture, `pi4/` the scale from a known length, `pi5/` the browser walk
and its screenshots, `pi6/` the fix round, `full/` the one full run). The step ran on the branch `first-version-rest`,
ports 5800 / 8800 and `WT_TMP=%TEMP%\wt-pi\<part>`. Nothing was committed by an agent, pushed or deployed; `app/data`,
`dist/` and the default cache were not written; no install. **No contract changed**: both `contracts.ts` copies, the
schema, `models.py`, `models_upload.py`, `store/base.py`, the route decorators, `openapi.json`, the generated client and the
builder's `contracts.py` are as they were.

## 1. Why, and what it does

On 17 Dec the owner uploaded `test 01.pdf`, a bar and restaurant plan saved from Photoshop: one page, one picture of
1472 x 872 pixels, no lines, no text, no layers. The app refused it, and the owner asked for it to be read: "please
continue until it could do the one i upload then cus why on earth would i need to upload pdf from CAD when i just upload
the CAD file itself". Picture input was a late add-on in the plan (tier 3, with AI reading); it was moved up and built
without AI, by rules, with the libraries the builder already has (numpy, Pillow, shapely, contourpy, pypdf).

A PDF page that is one picture is now read into the same `plan.dxf` the layered PDF makes, so the Layers, Floors, Build,
Check and Save steps work as for any drawing:

* **solid dark shapes** are walls and columns;
* **each flat coloured area** is a floor (a room outline);
* **each white shape on or against a coloured floor** is a furniture piece (a box);
* the rest of the line-work (lettering, outlines, glazing, plants) is kept on a layer the builder ignores, so the plan
  canvas still shows the whole drawing;
* the picture itself lies under the saved 3D model (the viewer's "Plan picture" tick).

A picture has no scale, so the first reading guesses one from the commonest seat-sized furniture and staff correct it: by
typing the real width of the whole picture or a scale on the Files step, or by clicking two points a known distance apart
on the Floors step.

**Not read from a picture:** doors and glass (a gap between wall ends becomes a passage by the builder's own rules; staff
can add doors on the Check step), room names, what a furniture piece is (every box is "Other furniture"), walls drawn as
two thin lines. There is one test picture, so the reader is not called general.

## 2. The parts, in the order they were built

| Part | Commit | What |
|---|---|---|
| Before PI | `585c985` | A picture saved as PDF was refused in words that fit a PDF (17 Dec, after the owner's first look) |
| PI-2 | `b333dd1` | The Files step for a picture page; the owner's decision in the plan |
| PI-1 stage A | `99bd915` | The picture reader, standing alone (`pdf/picture.py`, `pdf/picture_kit.py`, `tools/pi/`) |
| PI-4 | `1d5d54d` | The scale of a PDF from a length known on the plan (Floors step) |
| PI-1 stage B | `2e4c23a` | The reader wired into the PDF path: a picture page reads and builds through the worker |
| PI-3 | `927c5ec` | The plan picture under the saved model; the browser walk `tests/e2e/pi-picture.spec.ts` |
| Fix round | `3feb6af` | Two Files-step sentences, the "close to walls" chip, a note for a PDF with no layers |
| Full run | `44791e0` | The scale button's "not saved yet" test no longer races the saver (section 8) |

## 3. How a picture page travels (the facts another step needs)

* **The page list's marker** (no contract change): the scan lists a picture page as `title: 'Picture <W> x <H> px'` (the
  cross is U+00D7), `paths: 0`, `layers: 0`, `scaleText: ''`. The builder reads it with `pdf/propose.is_picture`, the staff
  app with `PdfPages.tsx` `pictureOf`. A page is a picture when it has no painted path, no text and one image covering
  half of the page or more (`pdf/read.py` `picture_image`). `SCAN_FORMAT` is `pdf-scan/3`.
* **The scale** stays `PdfSetting.scale`: a whole N in 20 - 1000, 1:N of the page's points. A first reading of picture
  pages proposes N from the furniture (1:100 without a guess).
* **The layers in `plan.dxf`** (`pdf/layers.py`, the same names on every page; roles proposed by name, after the office
  memory): `PICTURE-WALL` (one solid HATCH per wall, holes as inner loops) wall; `PICTURE-AREA` (a closed polyline per
  floor) room-outline; `PICTURE-FURNITURE` (a closed polyline per piece) furniture; `PICTURE-LINES` ignore.
* **The floor outlines are smoothed by 8 cm** before they are written (`picture_page.AREA_SMOOTH_MM`): the builder closes
  cracks with a 5 cm mitred closing, which cut a stepped picture outline wherever it had a notch under about 12 cm, and
  the two bars of the owner's plan then had no floor. No builder rule changed.
* **The sidecar**: `convert_pdf` writes `picture-<n>.jpg|png` (the PDF's own JPEG bytes when it can; at most 4096 px on
  the long side) and `pictures.json` = `{format: 'picture-pages/1', scale, pages: [{n, file, size, mmPerPx, topLeftMm}]}`
  beside `plan.dxf`. The cache keeps them in the conversion entry (`cache.CONVERSION_EXTRA_RE`; `job.PDF_FOLDER` is now
  `pdf-2`, so older entries are simply not hit), and the worker copies them to `<build tmp>/pictures/<source sha1>/`,
  where the build finds them through the context's existing `tmpDir`. No key was added to the context.
* **The model**: `out/planpicture.py` writes `model.pictureFrame[floor]` and `plan-<i>.jpg|png` (i = the floor's place),
  only for a floor built from a picture page; every other build's outputs are byte for byte as before. With `t = toSheet`,
  `(X, Y) = topLeftMm`, `(sx, sy) = mmPerPx`: `kx = 1000 / sx`, `ky = 1000 / sy`, `ox = (1000 t_x - X) / sx - kx offset_x`,
  `oy = (Y - 1000 t_y) / sy + ky offset_y`. Proved against the built walls (under 2 mm on the synthetic picture).
* **Save** (`drafts/save.py` `plan_picture_assets`): one plan-picture asset per frame whose file is a plain
  `plan-<i>.jpg|png` lying directly in the run's `out` folder and holding a raster picture; anything else is left out.
  A draft's preview does not show the picture (that needs a new API route); it shows after Save.
* **The upload profile's 3ds Max script** does not read `pictureFrame` (only its model-data stamp moves).

## 4. The owner's file

`test 01.pdf` (sha1 `d281540e...`, kept outside git in `PROJECT/.claude/scratch/pi/owner/`), read at 1:220 (the lettering
gives the boundary line as 38.95 m; the guess from the furniture is 1:244, 11 % off):

| | |
|---|---|
| Walls and columns | 15 (70 small dark marks left out: plants, lettering, equipment) |
| Floors | 8 areas in 3 colours; built as 12 spaces: indoor bar 215 m2, outdoor bar 160 m2, the kitchen in four parts, the lower reception, four slivers at the left edge; one floor plate of 481 m2 |
| Furniture | 232 white shapes read, 227 boxes built |
| Flags | 4: two "a closed area with no door" (no doors are read), one doorway, one note that the boxes have no kind |
| Time | the first reading about 5 s, the build about 9 s |

In a browser (headless Edge, `pi-picture.spec.ts`): uploaded, scale typed, built, saved and opened, and the plan picture
lies under the model with the walls on the picture's black walls (`pi5/shots/`, `pi3/build-220/check.png`).

**Still wrong on this file, by eye:** one floor plate covers the indoor and the outdoor bar (the glass front between them
is drawn as thin lines, not solid); a few dark kitchen equipment marks are walls; the kitchen's white equipment is not
read; the planters at the left edge come out as floor slivers; the stage is one piece; thin sofa backs are dropped.

## 5. The fix round (18 Dec)

Found when the owner's file was walked through the screens:

* The Files step said "Proposed: the pages that name rooms." for a picture and that "a PDF has lines and texts only";
  both now fit a picture.
* The Layers step showed the amber "close to walls" chip on `PICTURE-LINES`, where it is always true and means nothing.
* **A vector PDF with no layers** now says so in its notes. The owner's second upload of 17 Dec, `Pres-3 Model (2).pdf`
  (the suite, printed through a PostScript printer: 15,979 paths, no layers, no text), came out as six pen-width layers
  with nothing proposed, and its build failed with "its area holds nothing on a wall or column layer". The note tells
  staff to upload the DWG or DXF, or to give the wall pens the role Walls. Reading such a file by itself is not built
  (section 7).

## 6. Checks

Each part was checked by its agent with targeted tests, and read by the main session as a diff. The one full run of the
batch is in section 8.

## 7. Left for later

* A JPG or PNG uploaded as it is (the upload contract takes DWG, DXF and PDF only).
* Doors and glass from a picture; room names; what a furniture piece is.
* The plan picture in a draft's preview (a new API route).
* A picture page with a few painted paths or a text on it (a page border, a caption, a scan with a hidden text layer) is
  not taken as a picture yet.
* A PDF printed from CAD without layers. A first look at the owner's `Pres-3 Model (2).pdf`: its walls are solid fills
  (35 parts, 16.5 m2 after merging, 0.10 - 0.33 m wide) among 4,200 small fills (letters, arrowheads), and its doors and
  glazing are thin lines, so the walls could be read as the picture's are, but the floors need the rooms closed across
  the glazing. Its DWG builds today.
* More pictures: the reader's rules were set on one picture.

## 8. The one full run (18 Dec)

Run once, at `3feb6af`, by two agents side by side: half a (the references, types, unit, API, builder, contracts; no
port) and half b (the acceptance runner and the whole browser suite; web 5800, API 8800). Notes and logs:
`.claude/scratch/pi/full/a/` and `full/b/`. "Before" is the FV batch's run of 14 Dec (`FVI.md`).

| Check | Result | Before |
|---|---|---|
| References remade (`npm run make:reference`) | 14 of 14 on the second run (the first: 13 of 14, see below) | 14 of 14 |
| `npm run typecheck` | exit 0 | exit 0 |
| Unit (`npm run test:unit`) | 2303 tests in 142 files: 2302 passed, 1 failed (below) | 2214 (2244 on 17 Dec) |
| API (`WT_INTEGRATION=1 npm run test:api`) | 1955 passed, 2 skipped, 1 xfailed | 1770 / 1 / 1 |
| Builder (`WT_INTEGRATION=1 WT_ACCEPTANCE=1 npm run test:builder`) | 1326 passed, none skipped | 1254 |
| Contracts | additive against all four bases (59 operations, 126 schemas now); a fresh OpenAPI export equals `apps/web/openapi.json` byte for byte; `check:pins` ok | the same |
| Acceptance runner | `12 step(s), 1 failed`: the known `reference-checks` (FVI.md section 3, item 7); the two Revit cases fail as expected; every stamp as on 14 Dec | the same |
| Prototype tests (inside the runner) | all pass but one hotel check (55 of 56), which passed alone (56 of 56) | 56 of 56 |
| Whole browser suite (`npm run test:e2e`) | 388 tests: 376 passed, 12 skipped, 0 failed (47.7 min) | 386: 357 passed, 17 failed, 12 skipped |

What it found:

* **One unit test failed, and the fault was the test's.** `test/build/steps-prepare.test.tsx`, "the button waits for a
  change that is not saved yet" (new with PI-4), looked at the scale button right after typing a floor name. The tests'
  quiet time before a save is 20 ms and the mock API answers at once, while the typing took 400 - 800 ms on the busy
  machine: the change was already saved and the button rightly enabled. The saver has no state in which a change is
  unsaved and its status says saved (`upload/settingsSaver.ts`). The test now holds both unsaved states open itself: a
  quiet time no clock reaches, then a PUT held at a gate (`44791e0`). The file then ran five times in a row on the busy
  machine (24 passed each time) and its folder once (182 passed); the whole unit suite was not run again.
* **A flake in a prototype.** The hotel viewer's "Ghost goes through a wall that stops Walk" is a 0.16 s timed check; it
  failed once while the other half's tests ran and passed alone. This step changes no prototype.
* **The first `make:reference` run** counted the other agent's notes, written under `.claude/scratch/` while it ran, as
  a changed prototype folder (the check scans every file outside `app/` and `.git/`). FVI's slip again: next time the
  second half writes nothing inside the project folder until the marker is there.
* The skips and the xfail are by design: `test_be_max_send_block.py ... [acc-9nov]` (the 9 Nov copy that Windows
  emptied), `test_supabase_store.py::test_live_round_trip_under_its_own_prefix` (needs `WT_SUPABASE_LIVE=1` and the
  owner's own project; new since FVI), the strict xfail that waits for step BEM, and the browser suite's 12 mock-only
  arms.
* The 17 browser failures of 14 Dec are gone (furniture 68 passed, web 19, the stairs with `WT_ROOMS_NO_STAIRS` set).
  `pi-picture.spec.ts` passed both tests: the synthetic picture in 31 s, the owner's file in 1.1 min.
* The old versions walk as before: `compare-upload-walk.mjs` gives the same split and the same values as on 14 Dec (4
  of 8 identical; the others differ only in the panel height the Present row added and in the two stamps FV moved on
  purpose). No wall, door or glass probe differs.
* Seen and left alone: 217 git-ignored files in `PROJECT/node_modules/.vitest-cache/` from the 14 Dec review's runs (a
  cache that belongs in `%TEMP%`), and this step's temp in `%TEMP%/wt-pi/` (the full run's half b alone 0.9 GB).

Not run: `npm run gen:api` (it rewrites tracked files; the export it starts from was compared instead), the viewer
harness, and the prototype and mock arms of the browser suite (nothing of theirs changed).

**Agent working time: about 5.1 hours** for the whole step: building it and the fix round 2.2 h, the racy test 0.2 h,
the full run 1.1 h and 1.6 h for its two halves. The part of stage A lost when the session was cut on 17 Dec is not
counted. The step was not estimated in hours.
