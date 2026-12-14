# Contract issues and notes: FV7, the browser specs (14 Dec 2026)

Work order M7 (Sonnet 5.5; reviewed and committed by the main session). Step FV7 of `docs/fv/FV-DESIGN.md` (FV-7 item 3,
FV-8, FV-9.3, FV-10, FV-10.1). **Specs only**: nothing in `apps/web/src`, `packages/viewer/src` or `services/**` was
changed, nor `tests/e2e/lib/**`, the Playwright config, the global setup / teardown or `testids.ts`. Branch
`first-version-rest`; nothing committed, pushed or deployed; `app/data`, `app/dist`, ports 5710 / 8710 and the default cache
untouched. Row: web 5797, API 8797, `WT_TMP=%TEMP%\wt-fv7`. Notes of the run: `.claude/scratch/fv/m7/NOTES.md`.

## 1. What was written

| File | What |
|---|---|
| `tests/e2e/fv-models.spec.ts` (new, 3 tests) | the Library page's import and the models on a furnished version (FVA-8 page part, FVA-10) |
| `tests/e2e/fv-scene.spec.ts` (new, 6 tests + 1 `test.fixme`) | looks, finishes, light, views, Present, fit (FVA-13, 15, 16, 18, 19, 22) |
| `tests/e2e/fv-pdf.spec.ts` (new, 2 tests) | a layered PDF through the screens (FVA-20) |
| `tests/e2e/leak.spec.ts` (+1 case, +1 `test.fixme`) | models shown then unmounted: gpu 0 / 0; the Daylight leak (fault 1) |
| `tests/e2e/rooms.spec.ts` (2 reads) | RA-12 point 3's race (BE-GAPS 4.11) as `expect.poll` |

All three new specs are the real arm only (skipped with the mock API, the fake viewer or `E2E_TARGET=prototype`), untimed (no
frame rate read; every wait is for the state the check wants), raw `[data-wt=...]` / `[data-testid=...]` selectors, a
hostile text wherever staff type a name (a model, a view), `noDialogs` on those. The synthetic files are made at run time by
`tools/fv/make-test-glb.mjs` and `tools/run-builder-py.mjs tools/fv/make-test-pdf.py` into `WT_TMP` (nothing from the owner's
files). Each spec resets the record it touched (web-kit `RESET_BODY` plus `modelChoices {}`, `looks {}`, `views []`,
`finishes null`, `light null`, `lightKindEdits null`) before and after every test and leaves no model in the library.

### fv-models.spec.ts

1. **Library page**: `chair-12k.glb` through the page's file input: the size and the original's 12,000 triangles shown, the
   copies made in the page (each with its check), the model added with a hostile name (text, no element, no dialog), the
   key `m` + the first 12 hex of the original's sha1, the API's library holds it (kind, original, copies; the original's
   sha1 answers 404 on `/api/library/blobs`, each copy is a plain GLB), listed after a reload; the four refused files each
   say why and make no frame.
2. **Choose**: a small model (tiny.glb, hostile name) in the library; on bank v2 `L1-seat-004` chosen "This box", then
   "Its kind": the hook says `shown` with `from piece` / `from kind`, the other seat shows its box until the kind's choice,
   the record's `modelChoices` is exact, after a reload still shown, the card's line says so, the kind sent back to "Box".
3. **Offline**: the record set through the API (kind choice, a wall colour, one view), the version's offline file fetched from
   its download URL, opened from disk with every other request refused (and none made): the seats show the model, the walls
   have the colour, the view is listed read only with Present and no Save view.

### fv-scene.spec.ts

1. **looks** (FVA-13): walls and glass recoloured from the legend palette; the vertex colours of the merged meshes follow
   (read through `wtvLookRuns`), the legend row says edited, the glass keeps opacity 0.3 and `transparent`; saved; after a
   reload; "Back to the drawing's colour" restores the colour and takes the member out.
2. **finishes** (FVA-15): bank v2 has no rooms: the panel says so. Then TEST_BANK v2 (13 rooms): Finishes on, one room given
   a floor and a wall finish, the overlay meshes (`... floor grey-tile`, `... walls white-paint`, materials `finish:<key>`)
   appear, saved (`floorFinish` and `wallFinish` of one room), the panel's list fits and scrolls at 1366 x 768, after a
   reload still shown, Off takes the overlay and the record's member out.
3. **light** (FVA-16): As built, Daylight (north typed, hour moved: the sun's direction equals the formulas of FV-3.6 at
   15:00 and at 12:00), the shadows tick (the sun casts only while it is on), saved, after a reload as left; Night (dark
   sky 141a26, no sun, no image light, four lamps); As built back (every value as before).
4. **views** (FVA-18): saved in Orbit, in Walk (the Walk top bar's Save view) and in Orbit again; gone to (mode and eye come
   back); a rename cancelled by Esc, then renamed with a hostile name (text); one moved up; one deleted after Keep and then
   Delete; the record and the list after a reload.
5. **Present** (FVA-19): the panel hidden, Page Down / Page Up step and stop at each end, the bar's buttons step, Esc ends
   it, the close button ends it.
6. **fit** (FVA-22): at 1366 x 768 with looks and four views saved: every section of the staff panel scrolls into the
   panel, the last view row and the Save view button are reachable, the app bar's controls are inside the window and on top,
   the page does not scroll sideways, the Light panel and the Finishes panel are inside the window.
7. `test.fixme` **app bar with counts** (fault 2 below).

### fv-pdf.spec.ts

1. **pages**: the PDF through a new project (`e2e-pdf`): the Files step's card has the page picker and no units select, two
   pages with their scale text, the proposal (page 1, the one that names a room, 1:100, "Proposed"), Confirm pages, Layers
   (the wall's 0.7 pt outline is a wall, its 0.2 pt hatching is ignored, the room-name layer is a room name), a real build
   that finishes (1 floor, parts, 1 room), the 3D preview shows floor L1, saved, the version's viewer shows L1.
2. **two pages** (`e2e-pdf2`): page 2 ticked ("Read these pages", the floors note), the file read again, a floor added for the
   second page, a real build with 2 floors, saved, the viewer shows L1 and L2.
Both projects are deleted again at the end through the API (a failed run's leftover would break web.spec.ts's card
reads, as `BEI.md` item 6 showed), and first, if a run left them.

## 2. Decisions and deviations (each for the main session to confirm)

1. **Finishes on a version with rooms.** No seeded version has `spaces`, so the "a room given a finish" check cannot run on a
   seeded version. TEST_BANK v2 of the FV fixture store (`tools/fv/make-fv-store.mjs`) is copied into this run's store
   (`<WT_TMP>/data/projects/test-bank`) in `beforeAll` and removed in `afterAll`; the seeded bank v2 carries the no-rooms
   message check. (The store lists the projects from disk, so the copy needs no restart.)
2. **The second floor of the two-pages test is written through the API** (`putBuildSettings`, as `upload.spec.ts` writes its
   fixture settings), with the proposal's own rule (the page's box on the sheet, page on page aligned; the numbers worked
   out from `pdf-facts.json`). Drawing a floor box on the Floors step is not a browser check of this step. Ticking a page
   alone makes no floor (the spec asserts it, as `PdfPages`'s note says).
3. **Offline arm**: the looks, the view and the kind's model are set through the API first (the order allowed it), the model
   itself is added through the page.
4. **Refused GLBs**: the page's own reader words its refusals differently from the Python reader the tool's facts file quotes
   ("image 0 names a uri: ..." against "an image names an external uri (...): ..."). The spec holds a table of the page's
   words (`WHY`); it still needs the tool's `refused` list to know which files to expect (four).
5. **Viewport**: 1366 x 768 in every test of the three specs (the laptop the owner's rules name), where the fit checks live.
6. The `fv-scratch.config.ts` (the e2e config without its servers) and the scratch probes used for quick iterations against
   servers of my own are deleted; the recorded runs below use the normal config.

## 3. App faults found (specs written to catch them; nothing fixed)

1. **A viewer in Daylight leaves a texture on the GPU at dispose.** `[viewer] dispose left 0 geometries and 1 textures on the
   GPU` (the staff page after the light test, which went through Daylight with shadows, Night and As built, said 2); `gpu()` is 1 after the unmount in Daylight with or without the
   shadows tick, 0 in Night and As built. Suspected: `packages/viewer/src/scene/light.ts` `environment()` (line 128) keeps
   `pmrem.fromScene(room, 0.04).texture` only, so the render target is never disposed, and the module's disposer (line 298)
   calls `env.dispose()` on that texture. Case: `leak.spec.ts` `test.fixme('a viewer in Daylight ...')` (confirmed failing
   with the fixme taken off: textures 1; runs as it is once fixed). The warning also shows in the server log of
   `fv-scene.spec.ts`'s light test.
2. **At 1366 x 768 the app bar's counts of a changed version are off the right edge.** With the Finishes and Light buttons
   and the budget line in the app bar (`ProjectVersionPage.tsx` lines about 478 - 516, `VersionModels.tsx:193` the budget
   line, `xl:inline`), `boxes-deleted` sits at x 1290 - 1382, `boxes-edited` at 1390 - 1462 and `budget-line` at 1470 - 1739
   in a 1366 px window. Existing tests that fail on it, unchanged: `box-edit.spec.ts` BEA-16 fit test (line 731) and
   `box-delete.spec.ts` "Orbit: a box clicked and deleted ..." (line 332, `inside: false`). Case:
   `fv-scene.spec.ts` `test.fixme('at 1366 x 768 the app bar keeps every control and count of a changed version ...')`
   (confirmed failing with the fixme taken off, the three rects above).

## 4. A pin changed on purpose, not fixed here (for the main session)

`box-edit.spec.ts` "one box on its card: a hostile name stays text, a re-kind asks first, Move mode ... a turn" (BEA-3, line
388) fails at line 462: after the turn the saved `place.rot` is 180, the spec expects 0. This is R1-6 (FV-2, FVA-3: Turn +-90
keeps the real turn, no fold to [0, 180)), the pin `FV-9.3` names for `effective.cases.json` and `select.test.ts`; the
spec's comment "+90 degrees folds 180 to 0" is the old rule. A copy of the spec with exactly these three edits passed the whole
test (24.8 s: the Ctrl+Z steps, the CSV and the 3ds Max script included):

| line | now | should be |
|---|---|---|
| 460 (comment) | `// 4. a turn: +90 degrees folds 180 to 0 (the long side keeps its line)` | `// 4. a turn: +90 degrees keeps the real turn: 90 to 180 (R1-6)` |
| 462 | `.toBe(0);` | `.toBe(180);` |
| 464 | `.rot).toBe(0);` | `.rot).toBe(180);` |

Not applied: the work order limits this step to FV-9.3's kind-text lines, `web.spec.ts`'s count lines and `rooms.spec.ts`.

## 5. FV-9.3's lines: what the grep found

* The kind texts (".dwg or .dxf"): none in `tests/e2e` or `apps/web/test/e2e`. The page says "Drop .dwg, .dxf or .pdf files
  here" and "Only .dwg, .dxf and .pdf files can be uploaded: ..." (FV4), the mock says "Only DWG, DXF and PDF drawings can be
  uploaded"; `upload.spec.ts` has no kind text (header comments only). **Nothing changed in `upload.spec.ts`.**
* `web.spec.ts`'s count lines are `toHaveCount(4)` over the four seeded ids (`PROJECT_IDS`), not over every card; they did not
  move (the specs here delete their projects, and the saved e2e ones of `upload.spec.ts` are filtered out). **Nothing changed.**
* `rooms.spec.ts` RA-12 point 3 (BE-GAPS 4.11): the two reads of `window.__plan.stairs()` right after a rebuild (the second
  stair's place before "This is the bottom", and the stair to keep as lines) are now `expect.poll`s (30 s) until the list holds
  the stair; the second keeps its fallback to the stair by id. Only those two statements changed.

## 6. Runs (Git Bash, from `app/`; the commands of each spec's header; `WT_SKIP_STORE_CHECK=1`, ports 5797 / 8797,
`WT_TMP=%TEMP%\wt-fv7`; the offline template built into `WT_TMP` with `npx vite build -c packages/viewer/vite.offline.config.ts`)

| Run | Result |
|---|---|
| `fv-models.spec.ts` (real arm) | 3 passed (44 s) |
| `fv-scene.spec.ts` (real arm) | 6 passed, 1 fixme (1.9 min) |
| `fv-pdf.spec.ts` (real arm) | 2 passed (41 s) |
| `leak.spec.ts` (offline files from `make-e2e-offline.mjs` in `WT_TMP`: `WT_SERVE=none WT_OFFLINE_DIR=... WT_DATA_DIR=...`) | 5 passed, 1 fixme (34 s) |
| `box-edit.spec.ts` (real arm) | 3 passed, 2 failed (section 4 and fault 2), 1 skipped (the fake-viewer arm) |
| `box-delete.spec.ts` (real arm) | 3 passed, 1 failed (fault 2), 2 skipped |
| `upload.spec.ts` (mock arm: `WT_SERVE=web VITE_FAKE_VIEWER=1`) | 2 passed, 1 skipped (real builder only) |
| `rooms.spec.ts -g "RA-12 point 3"` (real arm) | passed (1.6 min); mock arm passed (58 s) |
| `npm run typecheck` | clean |

A Node line "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c" printed once at the end of a run that
had passed: runner exit noise, not a test.

## 7. The main session's follow-up (14 Dec 2026)

- **Fault 1 fixed** (`packages/viewer/src/scene/light.ts`): the image light keeps the whole render target of
  `pmrem.fromScene` and disposes it (three counts a render target's texture only through the target). The Daylight case of
  `leak.spec.ts` is a plain `test` now: 6 passed with offline files made from a template of the fixed viewer.
- **Fault 2 fixed** (`apps/web/src/components/AppBar.tsx`, `ProjectVersionPage.tsx`, `ClientLink.tsx`, `VersionModels.tsx`):
  below 2xl (1536 px) the app bar's Finishes, Light, From 3ds Max and Client link buttons show their icon only (the words stay
  in the DOM, `aria-label` and `title` keep the name); the bar's right group may shrink and the budget line (`min-w-0
  truncate`) gives way first, its full text in its title. The fit case of `fv-scene.spec.ts` is a plain `test` now.
- **Section 4's pin applied** (`box-edit.spec.ts` BEA-3: the turn keeps 180, R1-6, FV-9.3).
- Run (ports 5797 / 8797, `WT_TMP=%TEMP%\wt-fv7`, the template of the fixed viewer): `--grep "at 1366 x 768|one box on its
  card|Orbit: a box clicked"` over `fv-scene`, `box-edit`, `box-delete`: 5 passed (BEA-3, BEA-16 and box-delete's Orbit test
  included). Web unit (scene, fv, MaxSendPanel, hosting): 211 passed; viewer scene: 103 passed; `npm run typecheck` clean.
