# Contract issues and notes: FV0, the scaffold of the rest of the first working version (10 Dec 2026)

Written only by the contract part of the scaffold FV0 ("FV0a"; docs/fv/FV-DESIGN.md FV-8, FV-9.3, FV-10, FV-14). It ran on the
branch `first-version-rest` (cf9333f) at the same time as FV0b (the test tools and fixtures: `tools/fv/**`, `fixtures/fv/**`,
`app/.gitignore`, `packages/viewer/test/unit/fv/**`; its own note is `FV0b.md`), with ports 5790 / 8790 / 4790 / 9790 and
`WT_TMP=%TEMP%\wt-fv0` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it). Nothing was committed, pushed or
deployed; `app/data`, `dist/` and `PROJECT/detector/` were not touched; nothing outside `app/` was written but the notes in
`PROJECT/.claude/scratch/fv/fv0a/`. The contracts are frozen again from the end of this step. Working notes:
`PROJECT/.claude/scratch/fv/fv0a/NOTES.md`.

## 1. What was built, file by file

| File | What | Design |
|---|---|---|
| `docs/contracts.ts` = `packages/viewer/src/contracts.ts` (byte-equal) | the TypeScript side of FV-8 (section 2) | FV-8 |
| `docs/built-model.schema.json` = `services/api/walkthrough_api/schema/built-model.schema.json` (byte-equal; `test_builtmodel.py` pins it) | top-level `lights`, `lightKinds` (optional) with `$defs` `lightFitting`, `lightKind`; the description names step FV | FV-3.7, FV-8 |
| `docs/upload/upload-contracts.ts` = `apps/web/src/upload/contracts.ts` (byte-equal) | `SourceKind`, `PdfSetting`, `PdfPage`, `BuilderOptions.lights`, `OLD_LIGHTS`, `NEW_LIGHTS`, `BuildResultInfo.lights` (section 2) | FV-8 |
| `services/api/walkthrough_api/models_upload.py` | the Python side of the same (section 2) | FV-8 |
| `services/builder/walkthrough_builder/contracts.py` | `OLD_LIGHTS`, `NEW_LIGHTS`; the `SourceContext.kind` comment | FV-8 |
| `services/api/walkthrough_api/models.py` | the record's six new members on `HeightOverrides` and `HeightsUpdate`, the library's models, `Placements`, `FinishSurfaces` (section 2) | FV-8 |
| `services/api/walkthrough_api/store/base.py` | the record's six keys on `HeightOverridesFile`; `LibraryIndexFile`, `LibraryRevisionConflict`, the `LibraryStore` protocol; `SourceRecord` gains `'pdf'` | FV-8 |
| `services/api/walkthrough_api/routes/library.py` (new) | the ten library operations, each answering 501 `not_implemented` | FV-2.7, FV-3.8, FV-8 |
| `services/api/walkthrough_api/routes/versions.py` | `getPlacements`, `getFinishSurfaces` (501) | FV-2.7, FV-3.3 |
| `services/api/walkthrough_api/main.py`, `bodyguard.py` | the router line; `PUT /api/library/blobs/<sha1>` takes 64 MiB (`LIBRARY_BLOB_MAX`), every other JSON body stays at 2 MiB | FV-2.7, FV-8 |
| `apps/web/openapi.json`, `apps/web/src/api/generated/{index, types.gen, sdk.gen, @tanstack/react-query.gen}.ts` | `npm run gen:api`: **52 operations** (40 + 12), 123 schemas (90 + 33) | FV-8 |
| `services/api/tests/{test_openapi, test_smoke, test_routes}.py` | the three frozen operation lists 40 -> 52 (`FV_OPERATION_IDS`; route modules 7 -> 8) | FV-8, FV-9.3 |
| `services/api/tests/test_fv0_scaffold.py` (new, 11 tests) | the twelve operations answer 501, malformed paths and bodies are still 422, the 64 MiB rule (and a 413 before the body is read), the record's new members left out when empty, the PUT's members, the version answers, the upload contracts' additions, the record file's keys, `max_fv`, the 3ds Max download unchanged | FV-10.1 |
| `tools/openapi-additive-rules.mjs` | the one widening (section 3) | FV-8, FV-14 item 4 |
| `packages/viewer/test/unit/scaffold/openapi-additive.test.ts` | two cases added for it (nothing existing edited) | FV-8 |
| `packages/viewer/test/unit/scaffold/fv0-tracers.test.ts` (new, 5 tests) | the stubs answer null; `projectOf` passes the new members only when present (key for key as before otherwise); the hook exposes both modules; `guardFurniture`'s budget | FV-8 Tracers |
| `packages/viewer/src/models/index.ts`, `src/scene/index.ts` (new) | `installModels`, `installScene`: stubs answering null (FV1's and FV2's folders from now on) | FV-8 Tracers |
| `packages/viewer/src/viewer.ts`, `src/offline/entry.ts`, `src/testhook/hook.ts` | the tracers (section 2) | FV-8 Tracers |
| `services/api/walkthrough_api/max_fv.py` (new), `routes/downloads.py` | the identity `rewrite` and `wants`, called after `max_edits.rewrite` (section 2) | FV-8 Tracers |
| `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` (new) | the note for the 3D team: the 10 - 20 models and how to export them, their model folder, a later run, the Revit layer request | FV-1, FV-7 item 4, FV-10 |
| `app/CLAUDE.md` | this batch's section | FV-10 |
| `docs/contract-issues/FV0.md` | this note | FV-8 |

## 2. The contract members as made

**TypeScript** (`contracts.ts`, both copies; every new member optional):

* new `ModelChoices { pieces?, families?, kinds?: Record<string, string>; flips?: Record<string, true> }`;
  `FurnitureEdits.modelChoices?`. `LookGroup` (the seven groups), `Looks = Partial<Record<LookGroup, string>>`.
  `RoomFinish { floor; at: Vec2; floorFinish?; wallFinish?; ceilingFinish? }`, `FaceFinish { floor; at; n; finish }`,
  `Finishes { on: true; rooms?; faces? }`. `LightSetting { mode: 'day' | 'night'; north; hour; shadows?: true }`,
  `LightKindEdit { label?; colour?; z?; model? }`. `SavedView` (FV-5's members) and `ViewPose = Omit<SavedView, 'id' | 'name'>`.
  `SceneEdits { looks?; finishes?; light?; lightKindEdits?; views? }`.
* `HeightOverridesFile`: `modelChoices?`, `looks?`, `finishes?`, `light?`, `lightKindEdits?`, `views?`. `ViewerProject`: the
  same six, each `| null`, and `library?`, `placements?`, `surfaces?` (each `| null`).
* new `ViewerLibrary { models; materials; nameRules }`, `LibraryModelView { key; name; kind; families; origin; size;
  copies: { piece; close? }; review?; notes? }`, `LibraryCopyView { url; triangles; bytes? }`, `LibraryMaterialView { key; name;
  colour; roughness; texture?: { url; width; height } }`, `NameRule { words; floor?; walls?; ceiling? }`, `Placement { x; y;
  turn; flip?; variant? }`, `FinishSurfaces { format: 'finish-surfaces/1'; rooms: FinishRoom[] }` with `FinishRoom` and
  `FinishFace`.
* `BuiltModel.lights?: LightFitting[]`, `lightKinds?: LightKind[]` (new `LightFitting`, `LightKind`).
* `Viewer`: `getSceneEdits?`, `setSceneEdits?`, `getView?`, `goToView?`, `present?`, `presenting?`, `setLibrary?` (optional: 4.2).
  `ViewerEvents`: `scenechange { edits }`, `roompick { floor; at; face? }`, `presentchange { on }`.
* `FurnitureApi.budget?(): FurnitureBudget { structure; furniture; limit; heaviest }` (optional). `PanelSlot` + `'views'`,
  `'lights'`. New `ModelsApi { setLibrary; shown }`, `SceneApi { edits; setEdits; view; goToView; present; presenting }`,
  `InstallModels`, `InstallScene`, `ViewerContext.models?`, `ViewerContext.scenery?`, `TestHookHost.models?`, `.scenery?`.
  `OfflinePayload.library?`, `.placements?`, `.surfaces?`.
* Doc only: `PiecePlace.rot` in [0, 360) (the rule built on 8 Dec, WO-4; old records hold [0, 180) and derive the same
  places; the list and the 3ds Max script fold the turn), `ViewerOptions.editBoxes` (the staff switch for every edit, no
  second flag), `ViewerProject`'s new members.

**Tracers**: `viewer.ts` calls `installModels` then `installScene` right after the furniture (inside the `'furniture'` init step:
`testFailAt`'s union is unchanged) and stores them in `ctx.models` / `ctx.scenery`; `makeViewer` has `getSceneEdits`,
`setSceneEdits`, `getView`, `goToView`, `present`, `presenting`, `setLibrary` delegating to them (reads answer `{}` / null /
false, writes do nothing, while a module is null or the viewer is disposed); `guardFurniture` passes `budget` (zeros at
2,000,000 until FV1). `offline/entry.ts` passes `modelChoices`, `looks`, `finishes`, `light`, `lightKindEdits`, `views` from
the overrides and `library`, `placements`, `surfaces` from the payload, each only when present and not null. `testhook/hook.ts`
adds `__host.models` and `__host.scenery` (live getters, null). `max_fv.py`: `wants(saved)` (whether the saved overrides file
holds a member the script reads: `model_choices`, `finishes`, `looks`) and `rewrite(script, model, record, saved=None, *,
store=None, project_id='', version=0)`, the identity. In `routes/downloads.py` it is called after `max_edits.rewrite` on a version
with furniture, and on a version without furniture only when `wants(saved)` (then the stored script's bytes go through it and
come out the same); with no FV member in a record the response is the same code path as before.

**Upload contracts** (`upload-contracts.ts`, `models_upload.py`, `contracts.py`): `SourceKind = 'dwg' | 'dxf' | 'pdf'` (a new
alias in the TypeScript file; the seven inline `'dwg' | 'dxf'` unions use it; `SourceRecord.file` gains `'original.pdf'`);
`SourceSetting.pdf?: PdfSetting | null` with `PdfSetting { pages: number[]; scale: number }`; `ConversionReport.pdf?: { pages:
PdfPage[] }`, `PdfPage { n; title; size: [number, number]; paths; layers; scaleText: string | null }`;
`BuilderOptions.lights?: 'read' | null`; `BuildResultInfo.lights?: number | null`; `OLD_LIGHTS = { lights: null }`,
`NEW_LIGHTS = { lights: 'read' }` in all four places (new drafts get `NEW_LIGHTS` from step FV5; the other sets stay as pinned).

**Python** (`models.py`): `ModelChoices` (`flips: dict[str, Literal[True]]`), `Looks` (seven optional members), `RoomFinish`,
`FaceFinish`, `Finishes` (`on: Literal[True]`), `LightSetting`, `LightKindEdit`, `SavedView`, all `extra='forbid'`, numbers
`StrictFloat`, every optional member `exclude_if`, so an answer carries no null and no empty key it did not carry before.
`HeightOverrides` gains the six as left-out-when-empty members; `HeightsUpdate` gains them as `None = keep` (BE-7.1's rule).
The library: `LibraryOriginal`, `LibraryCopy`, `LibraryCopies`, `LibraryCheck`, `LibraryChecks`, `LibraryModel` (FV-2.2's members),
`LibraryModelCreate`, `LibraryModelUpdate` (each member `None` = keep), `LibraryTexture`, `LibraryMaterial`,
`LibraryMaterialBody` (create and put), `NameRule`, `NameRulesBody`, `KnownFamily`, `LibraryIndex` (the answer of
`listLibrary`, with `knownFamilies`), the answers `LibraryModelAnswer`, `LibraryMaterialAnswer`, `LibraryRevision`,
`LibraryBlobAnswer`; `Placement`, `Placements` (`model-placements/1`), `FinishFace`, `FinishRoom`, `FinishSurfaces`
(`finish-surfaces/1`). `models_upload.py`: `PdfSetting`, `PdfPage`, `ConversionPdf`; `SourceKind` gains `'pdf'`;
`SourceSetting.pdf`, `ConversionReport.pdf`, `BuilderOptions.lights`, `BuildResultInfo.lights` (each `exclude_if` None, so the
frozen round trip of every settings fixture is unchanged); `OLD_LIGHTS`, `NEW_LIGHTS`.

**Store** (`store/base.py`): `HeightOverridesFile.model_choices / looks / finishes / light / light_kind_edits / views` (any JSON
inside, as `piece_edits`), `OPTIONAL` lists all twelve JSON names; `write_overrides`'s signature is unchanged (FV3 extends
what `edits` may hold). `LibraryIndexFile` (`walkthrough-library/1`: `revision`, `updated_at`, `models`, `materials`,
`name_rules`, entries as JSON), `LibraryRevisionConflict`, and `LibraryStore`: `read_library`, `write_library(models, materials,
name_rules, if_revision)`, `put_library_blob`, `library_blob` (a `BlobRef`), `library_blob_bytes`, `has_library_blob`.

**Routes** (all tag `library` except the last two; every body `raise not_implemented('<operationId>')`; each takes `store:
Store = Depends(get_store)` because `test_routes.py` pins it for every route):

| operationId | Method and path | Body / answer |
|---|---|---|
| `listLibrary` | GET `/api/library` | `LibraryIndex` |
| `putLibraryBlob` | PUT `/api/library/blobs/{sha1}` | raw `application/octet-stream` / `LibraryBlobAnswer` |
| `getLibraryBlob` | GET `/api/library/blobs/{sha1}` | the file (`model/gltf-binary`, `image/jpeg`, `image/png`); 304, 404 |
| `createLibraryModel` | POST `/api/library/models` (201) | `LibraryModelCreate` / `LibraryModelAnswer`; 409, 412, 422 |
| `putLibraryModel` | PUT `/api/library/models/{key}` | `LibraryModelUpdate` / `LibraryModelAnswer`; 404, 409, 412, 422 |
| `deleteLibraryModel` | DELETE `/api/library/models/{key}` | / `LibraryRevision`; 404, 412 |
| `createLibraryMaterial` | POST `/api/library/materials` (201) | `LibraryMaterialBody` / `LibraryMaterialAnswer` |
| `putLibraryMaterial` | PUT `/api/library/materials/{key}` | `LibraryMaterialBody` / `LibraryMaterialAnswer` |
| `deleteLibraryMaterial` | DELETE `/api/library/materials/{key}` | / `LibraryRevision` |
| `putNameRules` | PUT `/api/library/name-rules` | `NameRulesBody` / `LibraryRevision` |
| `getPlacements` | GET `/api/projects/{projectId}/versions/{version}/placements` (tag versions) | `Placements`; 404 `no_placements` |
| `getFinishSurfaces` | GET `/api/projects/{projectId}/versions/{version}/finish-surfaces` (tag versions) | `FinishSurfaces`; 404 `no_rooms` |

Every write of the index takes `If-Match: "<revision>"` (read from the request, as `putFurnitureHeights`: not a declared
parameter) and answers 412 `revision_conflict` when stale; every answer carries the library's new `revision`. Model keys are
`m` + 12 hex, finish keys a slug, blobs 40 lower-case hex.

## 3. The one widening of the additive rule (FV-14 item 4)

`SourceFile.kind` and its likes are OpenAPI enums `["dwg", "dxf"]` (three occurrences in `types.gen.ts`: `SourceFile`,
`BuildSourceInfo`, `SourceSetting`) and the check wants every old schema deep-equal. `tools/openapi-additive-rules.mjs` now
accepts, and only accepts:

* `schemaChange`: a PROPERTY of an object schema whose `enum` gained values (every old value stays; every other key of that
  property, nested ones included, deep-equal: `sameOrEnumGrown`);
* `symbolChange`: a MEMBER of an interface or object type whose type is a union of string literals that gained literals (the
  member's name, optionality, text before and after the type, and every non-literal union member identical: `literalsGrown`).

A top-level enum schema and a union type alias of its own are still `'changed'`: the two existing pins
(`schemaChange({type:'string',enum:['a']}, ...)` and `symbolChange("export type Units = 'mm' | 'm'", ...)`) stay unedited and
green. The two new cases are the two `it` blocks of `describe("the step FV widening ...")` in `openapi-additive.test.ts`
(lost value, changed type, changed title, dropped enum, a lost literal, a non-literal member, optionality, a changed other
member, and the old top-level pins).

## 4. Departures and readings where the design is silent

1. **`ViewerContext.scenery`, not `.scene`.** FV-8 names `ViewerContext.models` and `.scene`; `ViewerContext.scene` is three's
   `Scene` already. The scene module's seam is `ctx.scenery` (and `TestHookHost.scenery`). Both new fields are optional so the
   scaffold's `makeTestContext` and the other typed contexts compile untouched.
2. **New members of `Viewer`, `FurnitureApi`, `ViewerContext`, `TestHookHost` are optional** (BE0 4.1's reading): required ones
   would break the typed literals of other steps (`apps/web/test/fake-viewer.ts`, `viewer-events.test.ts`, `replay.test.ts`,
   `test/harness/context.ts`, `record-walk-parity.ts`) until FV1 / FV2 / FV4 finished, and FV0 may not write their files.
   `viewer.ts` has every `Viewer` member. **Request to the main session**: once FV1 / FV2 have the real modules it may authorise
   making them required.
3. **`TestHookHost.models` / `.scenery`** are not in FV-8's table but "testhook/hook.ts exposes both modules" needs them.
4. **`PiecePlace.rot`'s description in `models.py` stays [0, 180)** (the doc-only line is in `contracts.ts`, where it moved).
   A description is an OpenAPI text: changing the `PiecePlace` docstring or the property's description makes
   `check-openapi-additive.mjs --base 3e8ff3b` fail ("component schema PiecePlace: property rot changed"; checked on a copy of
   the document), and a description rule is not the one widening FV-14 authorises. Left as BE0 left its under-describing texts;
   `models.py`'s docstring says so. If the main session wants the text fixed, it is one more rule (a `description` key may
   change) and one line in `models.py`; the generated client's JSDoc is not compared, so only the OpenAPI document matters.
5. **`SourceSetting.pdf` and `BuildResultInfo.lights` are `| null` in TypeScript** (FV-8 writes them without): the API models
   are `X | None`, and `upload-generated-types.test-d.ts` needs the hand-written and the generated types mutually assignable
   (`BuildSettings`, `BuildDetail`). `ConversionReport.pdf` is as FV-8 writes it (a worker file, no generated twin).
   `OLD_LIGHTS` is `{ lights: null }` (FV-8: missing or null = today); the API leaves a null `lights` out of its answers.
6. **`exclude_if` on every new optional member** of `models.py` and `models_upload.py` (BE0's pattern), so the frozen round trip
   of every settings fixture (`test_upload_scaffold.py::test_settings_fixtures_validate`, `with_doors_defaults`) and every
   existing answer stay byte for byte; `check-openapi-additive` sees the new members as "gained optional properties" only.
7. **`ConversionReport.converter`** is null for a PDF (no LibreDWG run; the pages are read by pypdf): the doc line says so. FV5
   may refine `dxf` (the DXF made from the chosen pages) when it writes the conversion.
8. **`SourceRecord`** in `store/base.py` (the store's `source.json`) gains `'pdf'` / `'original.pdf'` too: it mirrors the
   contract's `SourceRecord`, and FV3's PDF intake could not store a source otherwise.
9. **The library routes' shapes** (FV-8 lists the ten operations, not their paths, bodies or answers): paths and bodies as in
   section 2. Choices: creates answer 201; every library answer carries the new `revision`; `putLibraryModel` takes only
   what staff edit (name, kind, families, review, review note) with `None = keep`; `putLibraryMaterial` replaces the whole
   finish; `putNameRules` replaces the whole list; deletes answer 200 with the revision, not 204; a blob PUT is a raw
   `bytes` body (the same declaration as `putUploadPart`), so FV3 reads it from memory (64 MiB) unless it chooses
   to stream, which would not move the document if it declares the same request body.
10. **`knownFamilies`** is on `LibraryIndex` (FV-2.7 says `listLibrary` answers it): `[{family, kind, count}]`.
11. **The case file path.** FV-2.5 and the doc line of `ModelChoices` cite `packages/viewer/test/fixtures/fv/choices.cases.json`;
    FV-9.1 and FV0b put it at `fixtures/fv/choices.cases.json`. The contract's comment names `fixtures/fv/choices.cases.json`.
    (FV-2.5's text still says the other path: the main session may correct it.)
12. **`max_fv.rewrite`'s signature** carries what FV6 will need without touching the route again: the live `record`, the saved
    `HeightOverridesFile` (the live record does not hold the FV members until FV3 extends `furniture_edits.RECORD_KEYS`) and the
    store with the project and version. A version without furniture whose saved record holds `looks`, `finishes` or
    `modelChoices` also goes through it (FV-4's group materials do not need boxes); with none of them its response is exactly the
    old `attachment_blob` one.
13. **Where the library's index is stored** is `LibraryStore`'s, not `Store`'s: a separate protocol (cloud later, decision H);
    `LocalStore` serves both from FV3. The route bodies' dependency is still `get_store` (`test_routes.py`).
14. **Stubs live in FV1's and FV2's folders** (`src/models/index.ts`, `src/scene/index.ts`): FV-10 gives `src/models/**` and
    `src/scene/**` to FV1 and FV2, who replace the stub bodies; the exported names and the contract types stay.

## 5. Guarded and frozen files edited on purpose

* **The frozen contracts** (both `contracts.ts`, the schema and its API copy, the four upload-contract copies, `models.py`,
  `models_upload.py`, `store/base.py`'s records and protocols, the route decorators of the new routes, `openapi.json` and the
  generated client): FV-8's one contract change, FV0's by FV-10. Additive only (section 3 is the only widening): nothing renamed,
  made required or retyped; `check-openapi-additive.mjs` passes against all four bases (section 7).
* **`test_openapi.py`, `test_smoke.py`, `test_routes.py`**: the frozen operation lists 40 -> 52 and the route modules 7 -> 8
  (FV-9.3 "the three operation lists (FV0)"). Nothing else in them moved.
* **`tools/openapi-additive-rules.mjs`** (frozen since R0): the widening, authorised by FV-14 item 4; its test gained two `it`
  blocks, no existing assertion edited.
* **Not edited**: `contracts.test-d.ts`, `test/harness/context.ts`, `ResolvedOptions`, every `package.json` and config, the
  fakes and mocks (`fake-viewer.ts`, `mock-api/**`), `ui/panel.ts`, `core/context.ts`, any guard test, any golden, anything of
  the builder's code but `contracts.py`'s two sets and one comment, `furniture_edits.py`, `views.py`, `local.py`, the seed,
  the upload routes' decorators.

## 6. Frozen texts that now under-describe

* `PiecePlace.rot` (OpenAPI): "[0, 180); [0, 90) for a square box" (section 4.4). The generated client's JSDoc says the same.
* The upload routes' decorator texts say "DWG or DXF" (`routes/uploads.py:39-48`: `createUpload`'s description and its 422
  "the name must end in .dwg or .dxf", `completeUpload`'s "not a DWG or DXF"), because the additive check compares every old
  operation's texts; the kind texts of the screens and mocks change in FV4 and FV7 (FV-9.3).
* `putFurnitureHeights`: "Replaces the saved map. Every key must be a kind of the model" and its 422 text do not mention
  the new keys; `getFurnitureHeights`, `downloadMaxScript` ("byte for byte as seeded"), `downloadFurnitureCsv`,
  `HeightOverrides.pieceEdits` ("today only {removed: true}"): as BE0 section 7 recorded them.
* **Rollback**: `HeightOverridesFile` is `extra='forbid'`: code from before step FV cannot read an `overrides.json` that holds
  any of the six new keys (500 `store_error`), as BE0 section 7 said for its five. The new `BuilderOptions.lights` and
  `SourceSetting.pdf` are refused by the old API's `extra='forbid'` the same way.

## 7. Checks (10 Dec 2026, `WT_TMP=%TEMP%\wt-fv0`, with FV0b's work in progress in its own folders)

| Command | Result |
|---|---|
| `node tools/check-openapi-additive.mjs` (default base 66b4c06) | ok: 37 old operations and 69 old schemas unchanged (12 gained optional properties: BuildResultInfo, BuildSettings, BuildSourceInfo, BuilderOptions, Fixes, FloorSetup, HeightOverrides, HeightsUpdate, SetAside, SourceFile, SourceSetting, VersionDetail); 52 operations, 123 schemas; 722 client symbols compared; copies equal |
| `... --base 9eb2d58` | ok: 13 operations, 18 schemas unchanged (3 gained optional properties); 299 symbols |
| `... --base 8195ec1` | ok: 39 operations, 75 schemas unchanged (12 gained optional properties); 760 symbols |
| `... --base 3e8ff3b` | ok: 40 operations, 90 schemas unchanged (7 gained optional properties: BuildResultInfo, BuildSourceInfo, BuilderOptions, HeightOverrides, HeightsUpdate, SourceFile, SourceSetting); 803 symbols |
| `npm run gen:api`, then again | the first changed `openapi.json` and the generated files; the second changed no byte (sha1 of `openapi.json` and the 17 generated files); `check-generated: ok (52 operations)` |
| contract copies | `docs/contracts.ts` = `packages/viewer/src/contracts.ts`, `docs/upload/upload-contracts.ts` = `apps/web/src/upload/contracts.ts`, the schema = its API copy (byte compare, the additive tool, `upload-contracts-copy.test.ts` 1 passed, `test_builtmodel.py` 55 passed) |
| `npm run typecheck` | 0 errors (the five tsconfigs: `contracts.test-d.ts`, the generated client's two type tests and the new test included) |
| `pytest test_openapi.py` / `test_routes.py` / `test_smoke.py` / `test_upload_scaffold.py` | **5 / 38 / 2 / 83 passed** |
| `pytest test_be_max_edits.py` / `test_offline.py` (the downloads unchanged with the tracers) | **17 / 21 passed** |
| `pytest test_fv0_scaffold.py` (new) | **11 passed** |
| builder `test_contracts.py` (builder Python) | **44 passed** |
| `vitest --project viewer` `test/unit/scaffold` (the additive rule's test: 10 tests, 2 new; the tracers: 5; the rest of the folder) | 10 files, **91 passed** |
| `vitest --project viewer` `testhook` and `core` (before the tracer test existed) | 14 files with the additive test, **145 passed** |
| harness `core/viewer.spec.ts` (Edge, port 5790: `createViewer` with the stubs, `testFailAt` at every step, dispose) | **12 passed** |
| extra, neighbours of the files touched: `pytest test_hardening.py` / `test_store.py` / `test_be_put.py` / `test_bx_piece_edits.py` / `test_be_carry.py` / `test_u5_settings.py` / `test_o2_settings.py` | **27 / 13 / 13 / 35 / 10 / 9 / 74 passed** |
| extra: `vitest --project web` ViewerHost, pages, DownloadsMenu, heightsSync, build/UploadPage (the fake viewer's users) | 5 files, **102 passed** |
| extra: `vitest --project viewer` `furniture`, `replay` (the typed literals of the contract) | 16 files, **373 passed** |
| `git status`, `__pycache__` under `services/`, `tools/`, `packages/`, `apps/` (outside the venvs) | only the files named above; no `__pycache__` |

FV-10.1's "each fixture tool's `--check`" is FV0b's (its note). The full suites and the e2e run were not run (FVI's).

## 8. Requests to other steps

* **FV1**: replace `src/models/index.ts` (keep `installModels`' type); `FurnitureApi.budget` (the viewer's `guardFurniture`
  already passes it); `ModelsApi.shown`; the case file is `fixtures/fv/choices.cases.json`.
* **FV2**: replace `src/scene/index.ts`; give the `'views'` and `'lights'` slots their place in `ui/panel.ts` (`slot('views')`
  returns undefined until then); emit `scenechange`, `roompick`, `presentchange` on `ctx.events`; `model/parse.ts` reads `lights`
  and `lightKinds`; `Viewer.getView` / `goToView` come from `SceneApi`.
* **FV3**: fill the twelve bodies; `furniture_edits.RECORD_KEYS` / `empty_record` / `live`, `views.record_json`, `live_record`,
  `overrides_of` must carry the six new keys (today `HeightOverrides`'s new members are never filled and the PUT ignores them),
  and `LocalStore.write_overrides` (which rebuilds the record from `heights`, `pieceEdits` and `_FIVE` only) must keep them,
  or a heights save would drop them; `LocalStore` implements `LibraryStore`; `max_fv.wants` reads the saved file's attributes
  (`model_choices`, `finishes`, `looks`); the library route modules may add `Depends` helpers but the decorators are frozen;
  `models.py`'s `LibraryIndex.known_families` is computed on request.
* **FV4**: the generated client has 12 more operations and the `Library*`, `Placement(s)`, `FinishSurfaces`, `Looks`,
  `Finishes`, `LightSetting`, `SavedView`, `ModelChoices` types; `kind` is `'dwg' | 'dxf' | 'pdf'` (the kind texts and the
  mock API, FV-9.3); `SourceSetting.pdf` and `PdfSetting` for the Files step; call the new `Viewer` members with `?.` (or check
  once); the fakes' typed literals need no stubs (optional members).
* **FV5**: `BuilderOptions.lights` with `OLD_LIGHTS` / `NEW_LIGHTS`; `proposal` and the API's adopt write `NEW_LIGHTS` for new
  drafts (`test_o2_builder.py`'s `DRAFT_KEYS` is FV3's / FV5's to extend); `BuildResultInfo.lights`; `ConversionReport.pdf` and
  `PdfPage` (the API's `check_file` kind `conversion` already uses `ConversionReport`); `SourceContext.kind` may be 'pdf'.
* **FV6**: `max_fv.py` is yours; the call sites in `routes/downloads.py` pass `store`, `project_id` and `version`; add
  keyword-only parameters there if you need more.
* **FV7 / FVI**: the "DWG or DXF" texts above; `fixtures/fv/scene-before.json` is FV0b's.
* **The main session**: section 4.2 (making the optional members required later) and 4.4 (the `PiecePlace.rot` text needs one
  more rule); FV-2.5's case-file path (4.11); the untracked `docs/hosting/` folder in `app/` is not FV0's.

## 9. What FV0a could not do

Nothing of the new MAXScript exists yet (`max_fv.py` is the identity); the FV3 route bodies, the library store, the surfaces,
the placements reader and every viewer module are their steps'. The test fixtures, the case files and the sha1 manifests are
FV0b's.
