# Contract issues and notes: BE0, the scaffold of box editing and the 3ds Max round trip (24 Nov 2026)

Written only by the scaffold BE0 (docs/boxes/BE-DESIGN.md BE-6, BE-10.2, BE-11.1, BE-12). It ran alone on the branch
`box-edit`, before BE1 - BE3, with ports 5780 / 8780 / 4780 / 9780 and `WT_TMP=%TEMP%\wt-be0` (`WALKTHROUGH_DATA_DIR` and
`WALKTHROUGH_CACHE_DIR` under it). Nothing was committed, pushed or deployed; `app/data` was only read (two read-only
checks of its stored scripts); nothing outside `app/` was written; nothing under `PROJECT/detector/` was touched. The
contracts are frozen again from the end of this step.

**For the main session at once:** the early script for the 3D team is ready (BE-16 item 5):
`%TEMP%\wt-be0\for-3d-team\Bangkok_Bank_Sampeng_v2_SEND_TEST.ms` (167,881 bytes, sha1 `ae6f56fad8be669d0da78c3dd5b3a0b0849d431c`)
and `%TEMP%\wt-be0\for-3d-team\FOR_3D_TEAM.md`, the same two files in `app/docs/boxes/for-3d-team/`. It is the bank's
stored v2 script with the Send to walkthrough additions for project `bank-sampeng`, version 2, model sha1
`c3a9408304a240b83c36f5c5c53db56b50a72c64`, stamp `c3a9408304a2`: exactly what the app's download of the bank's v2 will be
once BE2 serves it with no edits saved, and the owner's own `app/data` bank v2 has that identity (checked read-only).

## 1. What was built, file by file

| File | What | Design |
|---|---|---|
| `docs/contracts.ts` = `packages/viewer/src/contracts.ts` (byte-equal) | the TypeScript side of BE-6 (section 2) | BE-6 |
| `services/api/walkthrough_api/models.py` | the Python side of BE-6 (section 2); its docstring says what step BE added | BE-6 |
| `services/api/walkthrough_api/store/base.py` | `HeightOverridesFile`: five record keys after `pieceEdits`, all in `OPTIONAL`; `Store.write_overrides(..., edits=None)` | BE-6 |
| `services/api/walkthrough_api/routes/furniture.py` | the decorator of `readMaxSend` (`POST /api/projects/{projectId}/versions/{version}/furniture-max-send`, tag furniture); its body answers 501 `not_implemented` until BE2 writes it; module docstring | BE-6, BE-7.2 |
| `apps/web/openapi.json`, `apps/web/src/api/generated/{index, types.gen, sdk.gen, @tanstack/react-query.gen}.ts` | `npm run gen:api`: 40 operations, 90 schemas (77 + 13 new) | BE-6 |
| `services/api/tests/{test_openapi, test_smoke, test_routes}.py` | the three frozen operation lists gain `readMaxSend` (39 -> 40); `BOX_EDIT_OPERATION_IDS` in test_openapi.py | BE-6, BE-11.3 |
| `packages/viewer/test/unit/core/viewer-events.test.ts`, `packages/viewer/test/unit/replay/replay.test.ts`, `apps/web/test/fake-viewer.ts` | the typed literals' stubs of the new `FurnitureApi` / `Viewer` members (the fake's carry the deleted boxes, as BX's stubs did; the rest change nothing) | BE-6 |
| `services/api/walkthrough_api/max_send_block.py` (new) | the Send to walkthrough additions B: the MAXScript (455 lines) and `add_send` (four insertions at anchors found exactly once; `ScriptMismatch` otherwise) | BE-5.2 B, BE-10.3 |
| `services/api/tests/test_be_max_send_block.py` (new, 15 tests) | anchors once (seeded BB v2, PS, HL; `max-scripts/<profile>.ms` x 3; `max-oracle/tiny.ms`; read only and skipped when absent: every furnished script of `app/data` (7) and of `%TEMP%\wt-r0\acc-9nov`), stored lines kept in order plus only the known additions, ASCII and CRLF, parentheses balanced and strings closed, each function defined once, the JSON templates parse and hold exactly `keys.json`'s keys, every `format` call's arguments = its `%` signs, the properties set = `keys.json`'s, refusals, every drawn box deleted (BX's filter in either order), the Send fixtures' keys | BEA-11, BEA-12 |
| `packages/viewer/test/fixtures/furniture/effective.cases.json` (new) | the derived view's case file: format, rules R0 - R10, the model `tiny` (2 floors, 7 kinds, 10 pieces), 25 cases with their expected kinds, pieces and CSV | BE-3.7, BE-11.1 |
| `fixtures/boxes/builtin-kinds.json` | the 22 built-in kinds from the vendored `furniture_kit.KINDS` | BE-8.4, BE-10.2 |
| `fixtures/boxes/max-cases.json` | 10 rewriter cases, each a case of `effective.cases.json` with its record and derived kinds and pieces copied out, the expected object names, piece ids, families and the four arrays | BE-10.2 |
| `fixtures/boxes/max-oracle/*.json`, `max-oracle/tiny.ms` | the vendored generator's lines per case; the cases' model script | BE-10.2 |
| `fixtures/boxes/max-scripts/{bank-27oct, hotel-2nov, upload}.ms` | the bank v2 model through today's generator, three profiles (`bank-27oct` is byte for byte the prototype's stored bank script) | BE-10.2 |
| `fixtures/boxes/max-send/keys.json` | every key the button writes, every property it sets, with what each holds | BE-10.3, BE-11.1 |
| `fixtures/boxes/max-send/*.json` (43 files), `max-send/cases.json` (41 cases) | Send files for the bank's v2 and their manifest (what was done, page, app record, expected counts or refusal) | BE-11.1 |
| `fixtures/boxes/README.md` | what the folder holds and which tool makes each file | - |
| `tools/boxes/make-builtin-kinds.py`, `make-max-oracle.py`, `make-send-script.py`, `make-send-files.py` | the fixture tools and the early drop (section 4.10: `make-send-files.py` is one more than BE-10.2 names) | BE-10.2 |
| `services/builder/tests/test_be_builtin_kinds.py` (new, 2 tests) | `KINDS` = `builtin-kinds.json`; the table's rules (keys, colours, ranges, one layer suffix per kind) | BE-10.2 |
| `docs/boxes/for-3d-team/{Bangkok_Bank_Sampeng_v2_SEND_TEST.ms, FOR_3D_TEAM.md}` | the early script and the draft instructions for the 3D team (BEI makes `docs/boxes/FOR_3D_TEAM.md` final) | BE-10.2, BE-16 item 5 |
| `app/CLAUDE.md` | this milestone's section | BE-12 |
| `docs/contract-issues/BE0.md` | this note | BE-6 |

## 2. The contract members as made

**TypeScript** (`contracts.ts`, both copies; every new member optional unless said):

* new `PiecePlace { x; y; rot; w; d; floor?: FloorKey }` (drawing frame); `PieceEdit { removed?: true; kind?: string; name?:
  string; place?: PiecePlace }`.
* new `KindEdit { label?; colour? }`, `AddedKind { key; label; colour; height; base; onTop; support; blocks }` (all
  required: an added kind's row), `AddedBox { id; floor; kind; x; y; rot; w; d; name?; family?; copyOf?; by: 'app' | 'max';
  maxKey? }`, `MaxScenePlace = [x, y, rot, w, d, floor]`, `MaxScene { sent; boxes: Record<string, MaxScenePlace>; gone:
  string[]; keys: Record<string, string> }`, `FurnitureEdits { pieceEdits?; kindEdits?; addedKinds?; addedBoxes?; lastAdded?:
  Record<string, number>; maxScenes?: Record<string, MaxScene> }`.
* `HeightOverridesFile`: `kindEdits?`, `addedKinds?`, `addedBoxes?`, `lastAdded?`, `maxScenes?`. `ViewerProject`: the same
  five, each `| null` (as BX's `pieceEdits`).
* `ViewerEvents.boxeschange` and `InternalEvents.pieces`: `edits?: FurnitureEdits`; `source` gains `'edited'`.
* `Viewer`: `getFurnitureEdits?(): FurnitureEdits`, `setFurnitureEdits?(e, o?: { undoable?: true }): void` (optional: 4.1).
* `FurnitureApi` (optional: 4.1): `edits?()`, `setEdits?(e, o?)`, `select?(ids): string[]`, `selected?(): string[]`,
  `setKind?(ids, key): string[]`, `addKind?(label, colour, like?): string | null`, `editKind?(key, {label?, colour?}):
  boolean`, `setName?(id, name): boolean`, `setPlace?(ids, place: PlaceChange | null): string[]`, `addBox?(box: NewBox):
  string | null`, `moveMode?(on?): boolean`, `preview?(places: readonly BoxOutline[] | null): void`; with the new types
  `PlaceChange = PiecePlace | { dx; dy }`, `NewBox { floor; x; y; kind?; rot?; w?; d?; name? }`, `BoxOutline { floor; x; y;
  rot; w; d }` (4.3).
* `FurniturePieceView`: `name?`, `added?: 'app' | 'max'`, `placed?: true`, `follows?: string`. `FurnitureKindView`: `added?:
  true`.
* `FurnitureCsv = (model, heights, removed?, edits?: FurnitureEdits) => string`.
* new `EffectiveKind` (FurnitureKind + `added?`), `EffectivePiece` (FurniturePiece + `removed?`, `name?`, `added?`, `placed?`,
  `follows?`, `copyOf?`), `EffectiveFurniture { kinds; pieces }`, `FurnitureRecord = FurnitureEdits & { heights? }`,
  `EffectiveFurnitureFn = (model, record) => EffectiveFurniture`.

**Python** (`models.py`): `PiecePlace` (x, y, rot, w, d `StrictFloat`: a JSON whole number is taken, a text or a boolean
refused, as `HeightsUpdate.heights` refuses "600"; `floor` left out when None), `KindEdit`, `AddedKind` (height and base
`StrictInt`, the three flags `StrictBool`), `AddedBox` (numbers `StrictFloat`; `copyOf`, `maxKey`, `name`, `family` left
out when None), `MaxScene` (`boxes: dict[str, list[float | str]]`), all `extra='forbid'` (the strict types change no byte
of the OpenAPI document); `PieceEdit` gains `kind`, `name`, `place`, and `removed` is left out when None (as every
optional member, `exclude_if`); `HeightOverrides` gains the five keys (left out when empty); `HeightsUpdate` gains them as
`None = keep` (`lastAdded` values `StrictInt`); `NotCarriedBox` gains `what: list['kind' | 'name' | 'place' | 'added']`,
`edit: dict`, `candidate: str` (left out when None, so BX's rows answer as before); the route's `MaxSendRequest {file,
keepApp?, takeHeights?, asVersion?}` (`extra='forbid'`), `MaxSendAnswer {revision, sent, readAs, counts, rows, heights,
notes, proposed}` with `MaxSendSent {at, scene, maxVersion}`, `MaxSendReadAs {version, identity: 'point' | 'script', why}`,
`MaxSendCounts {moved, turned, resized, deleted, added, copies, otherFloor, conflicts, kept, follows, notApplied,
heights}`, `MaxSendRow {key, id?, newId?, group, what: string[], kindLabel, family, name?, floorName, detail, keepApp?}`,
`MaxSendHeight {kind, label, maxMm, appMm, take}`, `MaxSendProposed {heights?, pieceEdits?, kindEdits?, addedKinds?,
addedBoxes?, lastAdded?, maxScenes?}` (each left out when empty). The docstrings and texts of the models that existed
before are unchanged: they are the OpenAPI document's texts.

**Store** (`store/base.py`): `HeightOverridesFile.kind_edits / added_kinds / added_boxes / last_added / max_scenes` (any JSON
inside, as `piece_edits`), `OPTIONAL` lists all six; `write_overrides(..., piece_edits=None, edits=None)`: `edits` None keeps
the five keys, a mapping of their JSON names replaces all five (a key missing or empty: absent).

**Route**: `readMaxSend`, `POST /api/projects/{projectId}/versions/{version}/furniture-max-send`, tag `furniture`, body
`MaxSendRequest`, answer `MaxSendAnswer`, 404 (`project_not_found, version_not_found, no_furniture`), 422 (ErrorResponse
`invalid_max_send` / `max_send_refused`, or FastAPI's HTTPValidationError), summary "Read a 3ds Max Send to walkthrough
file". It lives in `routes/furniture.py` (`test_routes.py` pins the seven route modules).

## 3. Guarded and frozen files edited on purpose

* **The frozen contracts** (both `contracts.ts`, `models.py`, `store/base.py`'s record and protocol, the route decorators,
  `openapi.json` and the generated client): BE-6's one contract change, BE0's by BE-12. Additive only: nothing renamed,
  made required or retyped; `check-openapi-additive.mjs` passes against all three bases (section 6).
* **`test_openapi.py`, `test_smoke.py`, `test_routes.py`**: the frozen operation lists 39 -> 40 (BE-6, BE-11.3 "the three
  frozen operation lists").
* **`viewer-events.test.ts` (BE1's), `replay.test.ts` (D's) and `fake-viewer.ts` (BE3's)**: the stubs BE-6 names ("typed
  literals that gain stubs").

Not edited: `contracts.test-d.ts`, `test/harness/context.ts`, `ResolvedOptions`, every `package.json` and config, the
schema, the upload contracts, `BuildSettings`, anything of the builder's code (`services/builder/walkthrough_builder/`).

## 4. How BE0 read the design where it is silent, and its departures

1. **The new `Viewer` and `FurnitureApi` methods are optional (`?`) in the contract.** BE-6 lists them as members and
   names three typed literals for stubs, but two more literals implement those types: `packages/viewer/src/furniture/
   index.ts:223` (`const api: FurnitureApi`) and `src/viewer.ts:143, 173` (`guardFurniture`, `makeViewer`), both BE1's.
   Required members would have broken `npm run typecheck` there until BE1 finished (BE3, side by side, runs the
   typecheck too), and BE0 may not write BE1's files. Optional members keep every check green and follow the project's
   own additive rule ("an interface may gain OPTIONAL members"). The cost: callers write `viewer.setFurnitureEdits?.(...)`
   or check once. The viewer of step BE implements every one (BE1). **Request to the main session**: once BE1 has them
   all, it may authorise making them required (a one-line change per member; then `guardFurniture` and the fakes must
   have them, which they will).
2. **`exclude_if` on the existing `removed` passes the additive check** (the reviser's open point, BE-6): the component
   schema of `PieceEdit` is unchanged by it (no `default` key is emitted either way; checked first with a standalone
   FastAPI app, then on the real document: `--base 8195ec1` reports `PieceEdit` as "gained optional properties" only).
   No other way was needed.
3. **Shapes BE-6 names without giving them**: `PlaceChange` (a whole place, which every box given takes, or a shift
   `{dx, dy}` of every box given: move mode's one `setPlace` on release), `NewBox`, `BoxOutline`; return values of the
   `FurnitureApi` writes (the ids changed, a new key or id or null, a boolean). `MaxSendSent`, `MaxSendReadAs` and
   `MaxSendProposed` are the parts of `MaxSendAnswer` BE-7.2 writes inline. `MaxSendRow.what` is a list of words (a box
   can be moved and turned); `detail` is its text. `MaxSendCounts` has twelve named counts (the summary line's and
   `kept`, `follows`, `heights`). `MaxSendProposed.heights` is there only when a 3ds Max height is taken.
4. **`NotCarriedBox.what` is a list** (`'kind' | 'name' | 'place' | 'added'`): one box can lose several edits at once;
   absent for a deleted box, as every BX row.
5. **`MaxScene.boxes`** is `dict[str, list[float | str]]` in Python (a 6-tuple in TypeScript, `MaxScenePlace`): a tuple
   type would reach the generated client as `prefixItems`, which the client generator was not tried with.
6. **`write_overrides(edits=...)`** replaces all five keys at once (the PUT's body rule sends all five or none, BE-7.1).
7. **The MAXScript (BE-10.3)**, choices recorded in `max_send_block.py`'s docstring: the button asks where to save and
   opens the file before it changes the scene (a cancel or a folder it cannot write leaves the scene as it was; BE-10.3
   lists the keys before the file); no `return` anywhere (each entry point is a `try ... catch` around its own function);
   names recorded as `n:<name>` and the point's identity as one property of four words (getUserProp turns a value that
   reads as a number into a number); a copy keeps `<PX>_wtCopyOf` so every later Send still says it is a copy (`keyNew`
   is true only on the keying Send); a box's floor is chosen by its lowest point + 0.05 m and its `<PX>_base` is its
   pivot above that level (what "Update levels and heights" adds back); `<PX>_wtBuilt` is 15 numbers (the 12 of
   `objectTransform` and width, length, height: BE-10.3's "16 numbers" counts a 4 x 4 matrix); `bbox` uses
   `nodeGetBoundingBox o o.objectTransform` (the tm's frame, where `nodeLocalBoundingBox` would be the node's); the file
   goes through `createFile ... encoding:#utf8 writeBOM:false` (plain `createFile` when that is refused); `sentAt` is
   `yyyy-mm-ddThh:mm:ss` from `getLocalTime` (3ds Max's `localTime` text without it); `<PX>_furnSceneLevels` is declared
   global before the block (it is defined after it). The block is 455 lines (BE-10.3 estimated about 260): the functions
   are short and one per job, and the comment block for the team is 21 lines.
8. **`keys.json`'s point**: the button always writes it (a scene built before the button gets it from the Send, with
   `madeBySend: true` and no ids built: identity `'script'`); null only in a file not written by the button. Rows are
   known by their key when they have one, else by their id (a copy carries its original's `<PX>_furnId`).
9. **The derived view's rules** (`effective.cases.json`, R0 - R10), where BE-3.7 leaves room: every member is read on its
   own (an odd one ignored, never an error); a place is normalised before use and dropped when equal to the model's, but
   a follower's own place is compared with where it follows to (a place equal to its drawn place while its support moved
   is kept: it stays); supports are found with every piece live, then the closure, then the builder's rule again among
   the live supports for placed and added pieces whose support went; a placed, following or added piece loses the
   approach sentence from its note (furniture_kit's "in the approach of ..."); an added box's note is `added by hand`,
   `added in 3ds Max` or `added in 3ds Max (copy of <id>)`, and the CSV's note is that note; a square is decided in whole
   mm. The expected outputs were computed with a private reference (`%TEMP%\wt-be0\ref_effective.py`, not shipped; BE2
   may read it) and the movements checked by hand (the follower: (2.2, 1.1) about (2.0, 1.0) turned 90 and moved to
   (3.0, 1.5) gives (2.9, 1.7); the computer moved onto the other desk, the box within 5 cm of the cabinet's edge on L2).
   The `no-edits` and `deleted-table` CSVs equal `furniture_csv.csv_text` of the model (with BX's removed set).
10. **`tools/boxes/make-send-files.py`** is one more tool than BE-10.2 names: 40 hand-written Send files of 185 rows each
    are not writable by hand. It models 3ds Max (the build from the stored script's own lines, single-precision numbers,
    moves, turns, scales, pivots, copies, levels) and fills the button's own JSON templates, so a change of the block
    changes the files when they are made again. The 43 files take 5.8 MB.
11. **`max-cases.json`'s arrays**: the rewritten script keeps the stored script's arrays as stored and appends the kinds
    it lacks, with their derived base and height (the oracle's arrays hold only the kinds still used, at their derived
    heights: compare per kind).
12. **`FOR_3D_TEAM.md`'s order**: BE-13's list has the team "move one to Level 2 then press Update levels and heights;
    Send". Pressed before a Send, "Update levels and heights" puts the box back on its old floor (it moves every object
    to `<PX>_floor`'s level + `<PX>_base`), so the draft asks for the Send first and checks that the box then stays.
13. **`fixtures/boxes/README.md`** describes the new folder; the top-level `fixtures/README.md` is not BE0's and was not
    edited.

## 5. A pin the change breaks that BE-11.3 does not name (request to BE2)

`services/api/tests/test_bx_piece_edits.py::test_invalid_piece_edits` (lines 166 - 172) pins `{'kind': 'seat'}` and
`{'removed': True, 'kind': 'seat'}` as FastAPI's own 422 ("a later step's client: refused, never silently dropped").
With BE-6's `PieceEdit.kind` both bodies are valid now: the PUT answers 200 and, until BE2 writes
`furniture_edits.canonical`, BX's `piece_edits.canonical` drops the kind (silently). It fails after BE0 (the only failure
of the targeted run, section 6). **BE2**: change those two bodies to an unknown field (for example `{'colour': 'red'}`)
and pin the new meaning (a `kind` that is not a kind of the version: 422 `invalid_furniture_edits`), and record it in
BE2's note as a pin changed on purpose.

## 6. Checks (24 Nov 2026, alone; `WT_TMP=%TEMP%\wt-be0`)

| Command | Result |
|---|---|
| `node tools/check-openapi-additive.mjs` | ok: 37 old operations and 69 old schemas unchanged (9 gained optional properties); 722 previously exported symbols of the client compared; copies equal |
| `node tools/check-openapi-additive.mjs --base 9eb2d58` | ok: 13 operations, 18 schemas unchanged (3 gained optional properties); 299 symbols |
| `node tools/check-openapi-additive.mjs --base 8195ec1` | ok: 39 operations, 75 schemas unchanged (9 gained optional properties, `PieceEdit` and `NotCarriedBox` among them); 760 symbols |
| `npm run gen:api`, then three times more | the first changed `openapi.json`, `index.ts`, `types.gen.ts`, `sdk.gen.ts`, `react-query.gen.ts`; the second, third and fourth (the last after the strict types of section 2) changed no byte (sha1 of `openapi.json` and the 17 generated files); `check-generated: ok (40 operations)` |
| `npm run typecheck` | 0 errors (the five tsconfigs: `contracts.test-d.ts` and the generated client's type tests included) |
| contract copies | `docs/contracts.ts` = `packages/viewer/src/contracts.ts` (byte compare and the additive tool) |
| `pytest test_openapi.py test_smoke.py test_be_max_send_block.py` | **22 passed** (5 + 2 + 15) |
| `pytest services/builder/tests/test_be_builtin_kinds.py` (builder Python) | **2 passed** |
| the early script's own checks (`make-send-script.py`) | every anchor once in the stored script, the heights' read line twice, every stored line kept in order, the 458 added lines exactly the known additions, ASCII, CRLF, the 27 functions defined once: passed |
| the tools' `--check` | `make-builtin-kinds` up to date; `make-max-oracle` 14 of 14; `make-send-files` 44 of 44 |
| targeted, the files BE0 touched: `pytest test_routes.py test_bx_piece_edits.py` | 72 passed, **1 failed**: `test_invalid_piece_edits` (section 5, BE2's) |
| all of the above again after the strict types (additive x3, the five pytest files, typecheck) | additive ok x3; 94 passed, the same 1 failed; typecheck 0 errors |
| `vitest --project viewer` viewer-events, replay, scaffold/events, scaffold/openapi-additive | 4 files, **40 passed** |
| `vitest --project web` ViewerHost, heightsSync, useHeightsSaver, pages, DownloadsMenu (the fake viewer's users) | 5 files, **92 passed** |
| `git status --porcelain -- . ":(exclude)app"` | only the `.claude/handoff/` notes (none written by BE0) |
| `__pycache__` under `services/`, `tools/` (outside the venvs) | none |

The full suites and the e2e run were not run (BEI's).

## 7. Rollback, and frozen texts that now under-describe

* **Rollback** (BE-13 risk 12, as BX-1.5): `HeightOverridesFile` is `extra='forbid'`: code from before step BE cannot
  read an `overrides.json` that holds any of the five new keys (500 `store_error` on that version's heights, detail, CSV,
  offline file and the seed's `project_meta`). Before rolling back, take the keys out of every such file (and the new
  members out of `pieceEdits` entries: BX's reader ignores them, but its PUT model refuses them).
* **Texts** (BE-7.3): `downloadMaxScript` "The version's .ms script byte for byte as seeded" (now with the Send additions
  whenever the version has furniture); `putFurnitureHeights` "Replaces the saved map. Every key must be a kind of the
  model" (added kinds' heights too) and its 422 text (now also `invalid_furniture_edits`); `getFurnitureHeights` "The
  kinds whose saved height differs"; `downloadFurnitureCsv` "equals the prototype CSV byte for byte" (and no edits);
  `HeightOverrides.pieceEdits` "today only {removed: true}". They cannot change additively.

## 8. What BE0 could not do

Nothing of the MAXScript has run in 3ds Max (BE-13 risk 1): the Send files are a model's, the 3D team's run decides
(BEA-18, BEM). The viewer's `furniture/builtin.ts` and `effective.ts`, the API's `furniture_edits.py`, `max_edits.py`,
`max_send.py` and the route body are the next steps'.

## 9. For the next steps

* **BE1**: implement every new `Viewer` / `FurnitureApi` member (they are optional in the type only) and make
  `guardFurniture` pass them (inert after dispose, as the others); `bridgeEvents` passes `'edited'` with `edits`; write
  `furniture/builtin.ts` from `fixtures/boxes/builtin-kinds.json` with a test against that file; `effective.ts` against
  `effective.cases.json` (its rules R0 - R10; the file is yours now: keep its format, grow it); the stubs in
  `viewer-events.test.ts` are inert.
* **BE2**: the `readMaxSend` body (501 until then); `LocalStore.write_overrides` today rebuilds the record from `heights`
  and `piece_edits` and writes each entry as exactly `{"removed": true}`: it must keep the five keys when `edits` is None
  and keep `kind`, `name`, `place` in `pieceEdits` entries; `furniture_edits.effective` against `effective.cases.json`;
  the rewriter against `max-cases.json` / `max-oracle/` (`tiny.ms` is the stored script), with a test that the cases'
  copied kinds and pieces still equal `effective` of their `effectiveCase`; B then A in `downloadMaxScript`
  (`max_send_block.add_send(script, model.maxPrefix, project, version, modelSha1, stamp)`; `ScriptMismatch` -> 500
  `store_error`); the Send reader against `fixtures/boxes/max-send/` (`cases.json`: BE0's expected counts are its reading of
  BE-10.4; correct any in your note; `scene-not-saved-other-box` is BE0's reading of a keyNew key colliding with a
  known one, for you to confirm); section 5's pin; BE-11.3's pins.
* **BE3**: the fake viewer's stubs carry the deleted boxes only; the generated client has `readMaxSend`
  (`readMaxSendMutation`) and the `MaxSend*` types; call the optional viewer members with `?.` (or check once).
* **BEI**: `docs/boxes/FOR_3D_TEAM.md` from the draft in `docs/boxes/for-3d-team/`; the early script's sha1 above.
* **The main session**: send `%TEMP%\wt-be0\for-3d-team\` (the script and `FOR_3D_TEAM.md`) to the owner for the 3D
  team (BE-16 item 5); section 4.1's request.
