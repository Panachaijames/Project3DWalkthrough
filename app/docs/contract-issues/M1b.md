# Contract issues and notes: M1b, the route `getPlacements` (11 Dec 2026)

Written only by M1b (work order M1b of the first-version-rest batch; docs/fv/FV-DESIGN.md FV-2.4 and FV-2.7's `getPlacements`
bullet). Branch `first-version-rest` (b5d3359). It ran beside two other workers (the library routes and store; `fv_models.py` and
`packages/viewer/src/models/**`), whose files it did not touch. Nothing was committed, pushed, switched, stashed or deployed; no
install; `app/data`, `dist/` and the ports 5710 / 8710 were not touched. `WT_TMP=%TEMP%\wt-m1b`. Notes while working:
`PROJECT/.claude/scratch/fv/m1b/NOTES.md`. The contract is as FV0 froze it (decorator, `Placement`, `Placements`): nothing in
`models.py`, `openapi.json` or the generated client changed.

## 1. What was built

| File | What |
|---|---|
| `services/api/walkthrough_api/routes/versions.py` | the body of `get_placements` (decorator untouched; the module docstring says the body is M1b's) |
| `services/api/walkthrough_api/placements.py` (new) | the reader: `placements_of(bytes, shifts)`, `placement_of(piece, shift)`, `sheet_shifts(model_bytes)` |
| `services/api/tests/test_fv_placements.py` (new) | 36 tests (section 5) |
| `services/api/tests/test_fv0_scaffold.py` | the 501 pin: `getPlacements` now answers 404 `no_placements` for the seeded version the pin asks (section 4.6) |

**The route.** `GET /api/projects/{projectId}/versions/{version}/placements`:

1. `store.version_file_path(project, version, 'source/pieces.json')`: an unknown project or version is the store's usual 404
   (`project_not_found`, `version_not_found`) before anything else; a malformed path stays 422.
2. The file's bytes through `jsonio.read_bytes` (the way `views.carried_edits_of` reads `source/carried-edits.json`). A missing
   file (or a missing `source/` folder) is 404 `no_placements`, message `<project> v<n> has no block placements` (the five seeded
   versions, and any version built before 9 Nov).
3. The file is read as the contract's own record (`models_upload.FurniturePlacements`: strict JSON, `furniture-placements/1`, no
   unknown keys); anything else is a 500 `store_error` (a broken store file, as everywhere else).
4. The version's `model.json` is read for its floors' `sheetShift` (section 2); the answer is `{format: 'model-placements/1',
   pieces: {id: {x, y, turn, flip?, variant?}}}` with a member left out when it has no value (never a null).

**Per piece** (`placement_of`):

* `x`, `y` = `ins` minus the floor's `sheetShift` (zero in every built version seen so far), `round(v, 3)` (metres, to the mm).
* `turn` = the INSERT's `rot`, folded into [0, 360) and rounded to 0.01 (359.996 comes out 0.0, never 360.0; `-0.0` never).
  `rot` null (not expected with an INSERT) counts as 0.
* `flip` = `'x'` when `sx < 0` only, `'y'` when `sy < 0` only. **Both negative is a half turn, not a flip**: diag(-1, -1) =
  R(180), so 180 is added to `turn` and no `flip` is given (FV0b's open question Q2 of `choices.cases.json`: settled this way;
  no built drawing has it yet, the suite's eight mirrored inserts are `sx 10, sy -10`). A missing or zero factor counts as
  positive. The size of the factors is not served.
* `variant` = `drawnVariant` when it is `mirrorX`, `mirrorY` or `turned180`; `same`, null and a family of one: no key.
  `turned180` is **not** folded into `turn` (FV-2.4's frame `R(turn)` adds the 180 itself from the variant, so folding it here
  would turn the piece twice).
* A piece with `ins` null (loose lines) is left out, whatever its other members.

**Cache.** There is no per-(project, version, mtime) answer cache: the pattern in the store (`LocalStore._cached`) is private to
`LocalStore` (the route sees the `Store` protocol), and the file is small (68,506 B and 21,685 B for the two fixture versions; a
request takes 6 - 20 ms in the test client, most of it the first import). The one thing kept is each floor's `sheetShift` per
**sha1 of the model.json bytes** (`placements._SHIFTS`, at most 32 entries, locked), so a model is parsed once and an edited
model.json is never answered from a stale entry. Read each time: the pieces file (a few ms).

## 2. What `ins` is: sheet metres, not always the drawing frame

FV-2.4 says "`ins` is in the drawing frame (model + `offset`), as `PiecePlace`". **Checked on the real data: that holds for both
fixture versions, and it holds only because neither has a sheet shift.**

* **On the data** (test-bank v2: 172 pieces with an INSERT, suite layout v1: 40): with the model's `offset` added to the box's
  model-frame centre, the INSERT's point lies on the box's outline grown by 5 cm (2 mm of slack for the mm rounding) for **175 of
  the 212** pieces (test-bank 146 of 172, suite 29 of 40); with the offset forgotten, for **none** (0 of 212). The model-frame
  reading puts the median piece 0.93 m (test-bank) and 14.8 m (suite) from its box; the drawing-frame reading puts it on it.
  So the frame is model + offset: the same as `PiecePlace`, the CSV's `x_m` / `y_m` (BE-DESIGN, `furniture/effective.ts`).
* **In the builder** (`build/__init__.py` 165-175, `build/furniture.py` `placements()`): an item's coordinates are shifted by the
  floor's alignment shift `s` before the boxes are made (`I.shift_items`, which also moves every INSERT's `ins`); model =
  shifted - offset, so shifted = model + offset. `placements()` then writes `ins = shifted - s`: **sheet metres**
  (`FurniturePlacements.ins`'s comment and U-11.7 say so: "sheet m"). The model's floor carries `sheetShift = -s` when it is not
  zero (`sheet = model + offset + sheetShift`, contracts.ts). So the drawing frame is `ins - sheetShift` of the piece's floor.
  Where `s` is zero (both fixtures; every other built version on disk: test-bank v1, test2) the two are the same; for a floor
  drawn beside another on one sheet or aligned to the first floor by its grid (the seeded house's upper floor has
  `sheetShift [74.021, 0]`; it has no pieces.json, so no data tests it) the plain `ins` would be off by `s`.
* **So the route subtracts the floor's `sheetShift`** (from model.json, the version's own file). Tested on a copy of test-bank
  v2 whose L2 is given a shift (`test_a_floors_sheet_shift_is_taken_off_ins`); the sign comes from the contract's formula and the
  builder code, not from data (no built version with a shift and pieces exists on disk). **Uncertain**: if the main session
  would rather serve the sheet frame as it is, it is one line (`shifts` empty) and the test; but then the viewer would need the
  shift, which it does not read ("provenance only").
* **Not every INSERT point lies on its box**, so "inside every box" does not hold, and the test does not claim it. A block's base
  point is not always inside what was drawn (a sofa's back edge; a cabinet run's end; the suite's Gruppo-19, whose drawing sits
  about 6.4 m from its base point in the block's own scale-10 frame). Outside 5 cm: test-bank 26 pieces, suite 11. Farther than
  1 m: **13** - test-bank `L2-cabinet-006` (1.16 m), `L2-cabinet-009` (3.60), `L2-cabinet-010` (3.56); suite `L1-table-001`
  ... `-008` (6.39), `L1-cabinet-008` (2.06), `L1-cabinet-009` (2.15). Three more stand at 49.9 - 50.1 mm (`L2-sanitary-004`,
  `L1-sanitary-001`, `L2-sanitary-003`). The test pins these counts (`FRAME`, `GROWN` in the file). **For FV1** (FV-2.4's
  `origin: 'insertion'`): a library model whose origin is the block's base point stands where the INSERT was, which for these
  13 is far from the drawn box; the model's own frame (its authoring origin) decides whether that is right. A distance check
  against the box (placement farther than some metres: use the box) may be wanted in the viewer; not decided here.

## 3. The numbers (the fixture versions, from the route)

| | pieces | answered (have an INSERT) | left out (no INSERT) | `variant` mirrorY | turned180 | mirrorX | `flip` 'y' | `flip` 'x' | within 5 cm of the box (offset added) | without the offset |
|---|---|---|---|---|---|---|---|---|---|---|
| test-bank v2 | 173 | 172 | 1 (`L2-cabinet-007`) | 27 | 1 | 0 | 0 | 0 | 146 | 0 |
| suite layout v1 | 74 | 40 | 34 | 12 | 1 | 0 | 8 (Gruppo-19 tables) | 0 | 29 | 0 |
| **between them** | 247 | **212** | **35** | **39** | **2** | 0 | **8** | 0 | 175 | 0 |

FV0b's numbers (mirrorY 39, turned180 2, mirrored inserts 8, no INSERT 35) hold exactly; the manifest's per-version counts are
asserted too. The answered pieces' ids are exactly the ids with an `ins`, and every id of pieces.json is a furniture id of the
model (one row per box). Hand checks (against `pieces.json`): `L1-computer-001` (`ins [-1.4195, 4.7617]`, `rot -60.365` -> x -1.419,
y 4.762, turn 299.63, no flip or variant), `L2-printer-005` (`turned180`, `rot -90` -> turn 270, variant kept), `L1-seat-026`
(`mirrorY`), suite `L1-table-001` (`sx 10, sy -10`, `rot -89.653` -> flip 'y', turn 270.35), `L1-lamp-002` (`turned180`,
`rot -149.998` -> 210.0), `L1-curtain-002` (`mirrorY`, `rot -135` -> 225.0); every piece of both versions is also compared with its
row (position within 0.6 mm, turn within 0.006 degree circular, flip from the sign of `sy`, variant).

## 4. Readings and departures

1. **The frame is corrected by `sheetShift`** (section 2): FV-2.4's sentence "`ins` is in the drawing frame" is true only when the
   floor has no sheet shift. FV-DESIGN.md is the main session's to amend (one clause).
2. **Both scale factors negative = a 180 degree turn in `turn`, no flip** (the work order's rule; FV0b Q2).
3. **Rounding**: Python's `round` on the binary value (0.5 mm and 0.005 degree at worst; `-60.365` gives 299.63, not 299.64).
4. **No answer cache** (section 1); the floors' shifts are cached by model sha1.
5. **A bad `model.json`** (not strict JSON) is a 500 `store_error` here too; a floor missing from the model, or a `sheetShift`
   that is not two numbers, counts as no shift (the model is validated when it is saved; this is only defence).
6. **The 501 pin** in `test_fv0_scaffold.py::test_the_twelve_new_operations_answer_501_until_fv3` asked `getPlacements` for the
   seeded `bank-sampeng` v2 and wanted 501; it now wants 404 `no_placements` for that operation and `continue`s (three lines; the
   test's name and the other eleven operations untouched). **That test now fails for another reason**: the library worker's
   routes answer 200 instead of 501 (`listLibrary` first); whoever owns the library routes updates that pin for their
   operations. It passed (11) with this change alone, before their routes landed.
7. **Not done**: the viewer's `getPlacements` client call and the module that reads it (FV1's `src/models/**`), the OpenAPI text
   (frozen: the route's description does not mention the half-turn rule or the sheet shift; this note does).

## 5. Tests and checks (from `app/`, `WT_TMP=%TEMP%\wt-m1b`, `WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it, `PYTHONIOENCODING=utf-8`)

`test_fv_placements.py` makes a store of the two fixture versions with `node tools/fv/make-fv-store.mjs --out %WT_TMP%\api-tests\fv-store
--force` (never `app/data`), once per module, and starts the API on it in the test client (no port). 36 tests: the answered ids
and counts per version (and against the manifest); the mirror / flip counts and FV0b's totals; six pieces by hand and every piece
against its row; rounding and no nulls; the frame (with and without the offset; the pinned counts); the fixture models have no
sheet shift; a made-up shift on L2 is taken off and nothing else moves, and goes back without a stale answer; `sheet_shifts` on odd
shapes; the rules on made-up rows (one negative scale, two, a missing or zero factor, the fold into [0, 360) at the edges,
variants, a piece without an INSERT, mm rounding, a made-up file through the route); 404 `no_placements` for each of the five seeded
versions, for a fixture version whose file or whole `source/` folder is removed; the usual 404s and 422s; six kinds of broken file
= 500 `store_error`.

| Command | Result |
|---|---|
| `node tools/run-py.mjs -m pytest services/api/tests/test_fv_placements.py -q` | **36 passed** |
| `... test_fv0_scaffold.py -q` | **11 passed** with this change alone; **1 failed, 10 passed** at the end, the failure being the library routes (item 4.6) |
| `... test_openapi.py -q` | **5 passed** |
| `... test_routes.py -q` | **38 passed** |
| `node tools/check-openapi-additive.mjs` (default base 66b4c06) | ok (37 old operations and 69 old schemas unchanged, 12 gained optional properties; 722 client symbols; copies equal) |
| `node tools/check-openapi-additive.mjs --base f5a8207` | ok (52 old operations and 123 old schemas unchanged; 1025 symbols) |
| `__pycache__` under `services/`, `tools/`, `packages/` (outside the venvs) | none |
