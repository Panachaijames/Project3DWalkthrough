# Contract issues and notes: M6b, the staff app's light-fitting edits (14 Dec 2026)

Work order M6b of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-3.7, `docs/contract-issues/FV5.md` part 2 decisions 4, 5 and 6),
branch `first-version-rest`. Web part only: the saver carries the record's `lightKindEdits` (staff's colour, name and height of a kind of
light fitting, edited in the VIEWER's legend and sent in its `scenechange`), the Build and Save steps say how many fittings were read, and
the `light` layer role's help is true now. Nothing was committed, pushed, switched, stashed or deployed; no install; `app/data`,
`app/dist` and the ports 5710 / 8710 were not touched; no server was started (vitest over the mock API); `WT_TMP=%TEMP%\wt-fv4`.
**No contract change**: `apps/web/src/upload/contracts.ts`, `apps/web/src/api/generated/**`, `apps/web/openapi.json`,
`apps/web/src/build/testids.ts`, both `contracts.ts` copies and `packages/viewer/**` are as they were (only read). No edit UI for light
kinds was added (the viewer's legend is the UI); `setRules` and the Floors step are untouched.

## 1. What changed

| File | What |
|---|---|
| `apps/web/src/lib/sceneEdits.ts` | `lightKindEdits` is the 5th scene member: `SceneBody`, `sceneEditsOf` (lenient read through the viewer's `lightKindEditsOf`, present only when a kind keeps a member), `hasScene`, `overScene` (no viewer-only member is left), `sceneBody` (object, or `null` when the tab has none and the saved record has some), `mergeScene` (per kind key: new `mergeKinds`) |
| `apps/web/src/lib/useHeightsSaver.ts` | `SavedNow` carries `lightKindEdits`; the comments say five members; `changeScene` still ignores an event that repeats what the tab holds, but a light-fitting edit is a change now. Adopt, settled, the outbox entry (`scene` / `baseScene`) and `sendUnsent` already followed `sceneEditsOf`, so they keep it with no code change |
| `apps/web/src/lib/viewerProject.ts` | comment only: `project.lightKindEdits` comes through `sceneEditsOf` like looks / views / finishes / light |
| `apps/web/src/build/LightsLine.tsx` (new) | `lightsText(result)` and `<LightsLine>`: "Light fittings: N" when `BuildResultInfo.lights` is a number (0 too), nothing otherwise; ids `result-lights` and `save-lights` live here (testids.ts is frozen) |
| `apps/web/src/build/BuildStep.tsx`, `SaveStep.tsx` | the line under the counts of the result and of the summary |
| `apps/web/src/build/roles.ts` | the `light` role's help: "light fittings: read and shown in the walkthrough" |
| `apps/web/test/fake-viewer.ts` | re-exports `lightKindEditsOf`, `lightKindEditOf`, `lightLabel`, `LIGHT_LABEL_MAX`, `LIGHT_Z_MAX`, `FITTINGS_FORMAT` from the viewer's `scene/fittings`; the scene edits kept `lightKindEdits` already (start, get / set, the event) |
| `apps/web/test/mock-api/edits.ts`, `core.ts` | PUT / GET / 412 details / offline stand-in carry `lightKindEdits` (absent keeps, object replaces, null or `{}` removes); `lightKindEditsShape` (the request model's 422) and `checkLightKindEdits` (the rules, against the version model's `lightKinds`); `setModelFile(projectId, version, file \| null)` serves another model file for one version |
| `apps/web/test/mock-api/builds.ts` | a result has `lights: MOCK_LIGHT_FITTINGS` (12) when its run's settings have `options.lights === 'read'` |
| `apps/web/test/scene/light-fixtures.ts` (new) | the bank v2 model with five fittings and three kinds, written to a file in `WT_TMP` for `setModelFile` |
| `apps/web/test/scene/mock-api-light-kinds.test.ts` (new) | 10 tests of the mock's own rules |
| `apps/web/test/sceneEdits.test.ts`, `useHeightsSaver.test.tsx`, `viewerProject.test.ts`, `scene/version-scene.test.tsx`, `build/steps-build.test.tsx`, `build/logic.test.ts` | extended; the pins below changed on purpose |

## 2. The rules as built

* **Read** (`sceneEditsOf`): the viewer's own `lightKindEditsOf` (so the app and the viewer agree): kind key -> entry, each member kept only
  when good (`label` 1 - 40 characters trimmed with no control character, `colour` lower-case `#rrggbb` never `#ff2bd6`, `z` finite 0 - 5000,
  `model` `m` + 12 lower-case hex), an entry left empty dropped, the key present only when a kind keeps something. There is no model in the
  web lib, so no key check: the API checks the keys of what is sent.
* **Body** (`sceneBody`): the object when the tab has some, an explicit `null` when the tab has none and the saved record (the saver's base)
  has some ("As drawn" in the legend), else the key is left out, so a body without legend edits is byte for byte as before. Never `{}`.
* **412 merge** (`mergeScene` -> `mergeKinds`, three-way mine / base / theirs): per kind key; a kind this tab changed against the base
  (added, changed, removed) takes this tab's entry WHOLE (or the removal) over theirs'; every other kind is theirs'. Theirs' key order is kept,
  new keys go last. Canonical comparison (keys sorted, numbers to 1e-6).
* **Page**: nothing new. `ProjectVersionPage` already gave every `scenechange` to `saver.changeScene` and showed the saver's merged / adopted
  scene with `viewer.setSceneEdits(overScene(...))`; since `lightKindEdits` is a saver member now, a legend edit is saved with the same
  debounce and PUT, survives a reload through the outbox, and one saved from another tab reaches the viewer on the next read.

## 3. Decisions the order did not settle

1. **The mock's 422 code is `invalid_furniture_edits`** (not `bad_edits`, which FV5.md names in decision 5): the API's existing scene members
   use it with `{problems, count}` and M6a's code was not there to read; the staff app only shows the message, so a different code would not
   move a test here. The mock's sentence is "the light kind edits do not pass: ...".
2. **A kind's entry is merged whole** (the order said "the later wins within a kind"): tab A changes a colour and tab B a name of the same
   kind, B's 412 keeps B's entry only. A member-level merge would keep both, but the order and the finishes' room entries (also whole) say
   whole; the viewer's legend writes the kind's whole entry anyway.
3. **`mergeKeyed` was not used**: it works on lists with a key function; the kinds are already a map, so `mergeKinds` is five lines over the
   map. Same rule, same canonical comparison.
4. **`overScene` keeps its two-argument signature** (the page calls it in two places) and still carries a key it does not know through; its
   five known members now all come from `mine`. No call site changed.
5. **The mock gives new drafts no `options.lights`** (the API gives them `NEW_LIGHTS`): that would change the settings every existing draft
   test compares. A test sets `build.settings.options.lights = 'read'` on the record (Build step) or on the result's settings (Save step).
6. **`lights` in the mock is a fixed 12** when a run's settings read fittings: the mock's model for a build is the bank's and has none, so
   "the mock model has fittings" cannot be asked of it. The count is `MOCK_LIGHT_FITTINGS`, exported.
7. **`setModelFile` on the mock** (new, additive): no fixture model has `lightKinds`, and the mock's PUT must check the keys against the
   version's model (a version without fittings refuses any entry), so the tests serve the bank's model plus fittings from a file under
   `WT_TMP\wt-m6b`. The fixtures' own models are not touched; the override is per mock instance and also changes that version's stamp.
8. **The line shows for 0** ("Light fittings: 0": the option was on and nothing was read) and not for null / missing.
9. **`changeScene`'s early return stays** (an event that repeats what the tab holds, with nothing unsaved): it is the saver's own guard, not
   the old "leave the viewer's lightKindEdits alone" rule; only the comment changed.

## 4. Existing tests changed, and why

| Test | Change |
|---|---|
| `sceneEdits.test.ts` "each key present only when not empty ... the heights are not read" | `lightKindEdits` is read and counted by `hasScene` now (it was the member the saver ignored) |
| `sceneEdits.test.ts` "the canonical comparison ..." | `sameScene({lightKindEdits: {a: ...}}, {})` is false now (it was true: not this module's member); order of members and 1e-6 added |
| `sceneEdits.test.ts` "overScene ..." | all five members are replaced (or taken away); nothing of the viewer's stays but an unknown key |
| `useHeightsSaver.test.tsx` "a scene change that leaves the four members as they are ..." | renamed; it checks the repeat is ignored AND that a `lightKindEdits`-only change is saved now (it asserted the opposite) |
| `scene/version-scene.test.tsx` "a takeover keeps the viewer's other scene member (lightKindEdits)" | now a takeover brings `lightKindEdits` saved elsewhere to the viewer and takes them away when removed there (the saved record is the whole truth) |
| `build/logic.test.ts` roles | `roleHelp('light')` is the new sentence |

## 5. For the main session

* **Not run**: the full vitest suite, the e2e specs, the API tests, as the order says. `npm run typecheck` stops at the viewer's own
  `packages/viewer/test/unit/scene/fittings.test.ts` (three type errors at lines 195, 198 and 242, not mine and not touched, seen at the time
  of the run); the three web / e2e `tsc` projects that come after it in that script were run on their own and are clean.
* `docs/upload/DESIGN.md` line 528 and the Layers step's old help text ("kept for later, not built now") are in the design doc; not edited.
* The real viewer's legend (colour, name, height, "As drawn") and the real API (M6a) were not exercised: the fake viewer's `changeScene` is
  the staff edit, the mock API stands in for the PUT. A browser run over both is for FV7 / FVI.
* The one `npx eslint` I tried (to lint) found no eslint in the project and npx offered to fetch one; it stopped at "no config file"
  (nothing was added to the project; npx's own cache may hold the download).

## 6. What was checked

From `app/`, with `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-fv4`:

* `npx vitest run --project web apps/web/test/sceneEdits.test.ts` 61 passed; `.../useHeightsSaver.test.tsx` 59; `.../viewerProject.test.ts` 18;
  `.../scene/version-scene.test.tsx` 26; `.../scene/mock-api-light-kinds.test.ts` 10; `.../build/steps-build.test.tsx -t "Light fittings"` 3
  (and the file's 18); `.../build/logic.test.ts` (roles pin).
* The wider targeted run (the test files that import the modules touched, the mock API or the fake viewer: `DownloadsMenu`, `MaxSendPanel`,
  `ViewerHost`, `test/build`, `deletes`, `doors/rules-line`, `doors/finder`, `fake-viewer-be`, `be-mock`, `heightsSync`, `hosting`, `test/models`,
  `pages`, `test/scene`, `sceneEdits`, `useHeightsSaver`, `viewerProject`, `upload-contracts-copy`, `rooms/screens`, `rooms/rr-screens`,
  `test/library`): 38 files, **688 passed**, 0 failed.
* `npx tsc -p apps/web`, `npx tsc -p apps/web/tsconfig.test.json`, `npx tsc -p tests/e2e`: clean. (`npm run typecheck` stops earlier, at
  `packages/viewer/test/unit/scene/fittings.test.ts`, which is the main session's file: see section 5.)
* New tests: 50 (sceneEdits +15, useHeightsSaver +12, viewerProject +3, version-scene +7, steps-build +3, mock-api-light-kinds 10): the lenient
  read, the body (object, null, never `{}`, key order), the per-kind 412 merge (changed here, theirs', independent kinds, removed here, 1e-7), the
  saver (a legend edit alone is saved, "As drawn" sends null, the outbox across a reload, a 412 merge, adopt, the answer shown), the wire, a
  viewer `scenechange` with only `lightKindEdits` reaching the PUT body, the project given to the viewer, the Build / Save line, and the mock's
  own 422s and keys.
* A hang found and fixed on the way (test only): a hook test with an inline `retryDelaysMs` array re-ran the hook's effect on every render;
  the array must be a stable constant (as the M3c test does).
