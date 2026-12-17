# Contract issues and notes: FVR, the review of step FV and its fixes (14 - 17 Dec 2026)

Written by the main session from the readers' findings, the checkers' verdicts and the three fixers' notes (all kept in
`PROJECT/.claude/scratch/fv/fvr/`: `findings.json`, `findings-table.txt`, `fixA/NOTES.md`, `fixB/NOTES.md`, `fixC/NOTES.md`). The review ran on
the branch `first-version-rest` after FVI (`51769fd`), ports 5799 / 8799 / 4799 / 9799 and `WT_TMP=%TEMP%\wt-fvr\<who>`.
Nothing was committed by an agent, pushed, stashed or deployed; `app/data`, `dist/` and the default cache were not written; no
install. The contracts (FV0's), the schema, `models.py`, `store/base.py`, the route decorators, `openapi.json` and the generated
client were not changed; no guard was edited (the old-rule pins, the walk-parity golden, the goldens, `test_u4_maxscript.py`,
`close-removed.cases.json`, the reference checks).

## 1. The review in plain words

Six readers looked at the batch from six sides (one workflow, `wf_1b526e55-043`, the owner's go of 14 Dec): **R1** the API's
record, carry and Send reader; **R2** the viewer; **R3** the staff app; **R4** the 3ds Max text and the PDF reader; **R5** the
staff path walked and timed in headless Edge (1366 x 768); **R6** the hosting, the live site's routes and the design of the
store in Supabase. A checker per side then tried to refute each finding. They found **40**: one refuted (R4-9), two found twice
(R4-1 = R1-1, R5-1 = R2-1), so **37 real: 4 high, 11 medium, 22 low**.

The four high ones:
* **R1-1** Reading a file back from 3ds Max turned a box with a real half turn (270) back by 180 when the team had only moved it:
  the Max script writes turns folded to [0, 180), and the reader took that folded turn as the new place.
* **R3-1** Applying a 3ds Max file wiped every saved model choice of the version (and the Max line's Undo did too): the proposed
  record has no `modelChoices`, and the page replaced the whole furniture record with it.
* **R3-4 / R1-3** (one fault seen from both ends) Deleting a finish from the library blocked every later save of each version
  that had chosen it, box edits and heights included: the page sends the saved finishes again, and the API refused a key the
  library no longer has.
* **R6-1** On the Supabase design (not built then): a pull stopped part way would leave a partial folder that the next start
  pushed as the master copy, deleting rows.

R6 also probed the live site (all 65 routes, 23 path escapes): **no hole**. R5's timed walk of the staff path took about 25
minutes of machine time; a person needs about 25 - 30 minutes for the whole of it.

## 2. Every finding and where it stands

| Finding | Severity | Where | Outcome |
|---|---|---|---|
| R1-1 (= R4-1) Max's folded turn overwrites the app's real turn | high | `max_send.py` | **fixed** (main session, section 3) |
| R1-2 carry drops finish entries and views on a floor whose level was corrected | medium | `fv_scene.py` | **fixed** (fixer B) |
| R1-3 a deleted finish blocks the scene saves | medium | `routes/furniture.py` | **fixed** (fixer B) |
| R1-4 a new finish takes the key of a deleted one | low | `library/finishes.py` | **fixed** (fixer B) |
| R2-1 (= R5-1) `guardFurniture` drops `modelFiles`, `chooseModel`, `flipModels` | medium | `viewer.ts` | **fixed** (fixer A) |
| R2-2 Present does not stop box editing | medium | `furniture/select.ts` | **fixed** (fixer A) |
| R2-3 a hidden model is described as "Loading its model..." | low | `models/index.ts`, `card-model.ts` | **fixed** (fixer A) |
| R2-4 typed text on the card lost when a model file arrives | low | `furniture/select.ts` | **fixed** (fixer A) |
| R3-1 applying a Max file wipes the model choices | high | `lib/maxSend.ts`, `ProjectVersionPage.tsx` | **fixed** (fixer A) |
| R3-2 an undone scene change sends `{"heights":{}}` | medium | `useHeightsSaver.ts` | **fixed** (fixer A) |
| R3-3 a version without furniture never shows its save state | medium | `ProjectVersionPage.tsx` | **fixed** (fixer A) |
| R3-4 a deleted finish blocks every save (the page's side of R1-3) | high | `sceneEdits.ts` | **fixed** by R1-3's API change (the page is unchanged; the mock API follows, fixer A) |
| R3-5 "Use this model in every project?" comes back each visit | low | `VersionModels.tsx` | **fixed** (fixer A) |
| R3-6 the fake viewer drops the project's model choices | low | `test/fake-viewer.ts`, `test/mock-api/maxSend.ts` | **fixed** (fixer A) |
| R4-2 a half turn made in 3ds Max is not seen | medium | `max_send.py` | **left** for the 3D team's run (FVM, section 5) |
| R4-3 "Add finishes" pressed again drops a V-Ray / Corona material | medium | `max_fv.py` | **fixed** (fixer B; text only, never run in Max) |
| R4-4 a lone surrogate in a PDF text crashes the PDF step | low | `pdf/read.py` | **fixed** (fixer B) |
| R4-5 a finish's material name can equal the generator's own | low | `max_fv.py` | **fixed** (fixer B) |
| R4-6 nested forms make the PDF reader's work grow without bound | low | `pdf/read.py` | **fixed** (fixer B) |
| R4-7 two models' file names can clash in the Max folder | low | `max_fv.py` | **fixed** (fixer B) |
| R4-8 a zero-page PDF is refused with a garbled sentence | low | `pdf/convert.py` | **fixed** (fixer B) |
| R4-9 `wtModelMarks` not in a try | low | `max_fv.py` | **refuted** by its checker |
| R4-10 the header says press "Add finishes" after a height change | low | `max_fv.py` | **fixed** (fixer B: the words) |
| R4-11 the finishes handler sets `PX_levels` / `PX_shift` | low | `max_fv.py` | **left** (only the stair fit reads them; the stated harm was refuted) |
| R5-2 the project name squeezed in the app bar at 1366 px | low | `AppBar.tsx`, `VersionModels.tsx` | **fixed** (fixer A's floor broke BEA-16; designed again, built by fixer C: section 4) |
| R5-3 the Light panel leaves a sliver of the viewer's panel | low | `LightPanel.tsx` | **fixed** (fixer A) |
| R5-4 the PDF note says "no furniture, no doors" | low | `pdf/convert.py`, `PdfPages.tsx` | **fixed** (fixer B the builder and docs; fixer A the screen) |
| R6-1 a partial pull pushed as the master copy | high | Supabase design | **handled** in the store as built (branch `supabase-store`, `SB.md` 8) |
| R6-2 client link codes would go to git | medium | `app/.gitignore` | **fixed** (main session, section 3) |
| R6-3 "one request, one transaction" cannot be done | low | Supabase design | **corrected** in the design |
| R6-4 bytes hashed in the scan, read again to upload | medium | Supabase design | **handled** (the upload checks the sha1 of what it sends) |
| R6-5 parts checked by which name | low | Supabase design | **handled** (each part by its own name and size) |
| R6-6 the delete guard stops the whole push | medium | Supabase design | **kept on purpose** (section 3) |
| R6-7 the 30-day undo needs the path -> sha1 link | low | Supabase store | **fixed** (main session, `cf216ca`) |
| R6-8 a row's path written as given | low | Supabase design | **handled** (`safe_rel`, containment) |
| R6-9 run-hosted refuses a missing data folder | low | `run-hosted.mjs` | the runbook says to make an empty `app\data` first |
| R6-10 only a manual gc; a 402 only logged | low | Supabase design | **left** (with the Cloud Run batch) |
| R6-11 a quiet server lets the Free project pause | low | Supabase design | **handled** (the 5-minute full push reads the rows) |

The three old checks FVI left red (`GAPS.md` 5):
1. `tests/e2e/furniture.spec.ts:303` (the furniture list is last in the panel): a stale pin. The check now skips the app's
   last slot `lights` (fixer C).
2. `tests/e2e/web.spec.ts:399` (a clean console): the small real fault. The page no longer asks a version made before 9 Nov
   2026 for its block placements (fixer A, section 4).
3. The harness `box-edit.spec.ts:182`: a stale pin; a typed side swap keeps the real turn 225 since R1-6 (fixer C).

## 3. The main session's own fixes and decisions

* **R1-1** (`max_send.py`): `real_turn(app, mx)` gives the turn a place read from 3ds Max should keep. When Max's turn equals
  the app's modulo the box's period (180, or 90 for a square box) the app's real turn stays; otherwise the difference is taken
  the short way round that period and added to the app's turn (`turn_of`, [0, 360)). `_Result.set_place` applies it to every
  proposed place against the app's place of that box. A half turn made in Max is still not seen (R4-2, left). Tests:
  `services/api/tests/test_fvr_max_turn.py` (11: moved at 270 stays 270, turned in Max from 270 to 100 gives 280, no app edit,
  the parametrised `real_turn` cases).
* **R6-2** (`app/.gitignore`): `data/projects/*/versions/*/share.json` (a client link's code opens the version's offline file for
  anyone who has it) and `data/.sync/` (the Supabase store's log and a pull's staging) never go to git.
* **R6-6** kept: the guard refuses the whole push, adds included. Letting the adds through was tried and reverted: a wrong or
  empty data folder would then upload its own files into the master copy (`test_a_wrong_or_empty_data_folder_never_empties_supabase`
  shows it). The store's own deletes are announced and not counted, so deleting in the app never trips it.
* **R6-7** (branch `supabase-store`, `cf216ca`): each push's log line keeps `previous`, the sha1 every removed or changed path
  had; the runbook (part l) says how to get a file back within the 30 days.
* **R4-2** left for the 3D team's run: a turn of exactly half the period cannot be told from no turn in the folded numbers the
  script writes; the fix belongs with the script's own change (write the real turn), decided when the team's files come.
* `docs/fv/GAPS.md` 4 item 4 brought up to date for R1-2.

## 4. The fixers' work

**Fixer B** (the API, the builder's PDF reader, the 3ds Max text; a test first for each finding, run once on the old code where
it failed, then the fix):
* R1-3: `fv_scene.finish_keys_of` and `canonical_finishes(..., kept_keys=())`: a finish key the version's saved finishes already
  name is taken again; a key neither the library nor this version's record has is refused as before (422, that entry only).
  `test_fv_finishes_record.py`'s "sending it again is refused" became "a key the record never had is refused".
* R1-4: `library/finishes.material_key`: a name with no ASCII letter or digit (Thai, CJK, punctuation) gets `finish-` and the
  first 8 hex of the sha1 of its UTF-8 name, then the usual `-2`. `test_fv_finishes_library.py`'s two rows follow
  (`日本` -> `finish-44da6bbc`, `!!!` -> `finish-9a7b006d`).
* R1-2: `fv_scene.scene_floor_map` (the added boxes' pairing, `furniture_edits.added_floor_map`, without its note) carries the
  finish entries and the views. A view's heights are above its floor's level, so nothing is shifted. Still dropped: a floor
  with no floor of its stack left. `test_fv_scene.py`'s "no pair" case now removes the stack.
* R4-3, R4-5, R4-7, R4-10 (`max_fv.py`): the old finish objects' materials and `sceneMaterials` are collected before
  `delete old`; finish material names avoid every `name:"<PX> ..."` of the script (`BB Glass_2`); `model_files(library)` gives
  unique file names over the whole library (a clash takes 6 hex of its key); the header and `FOR_3D_TEAM_FV.md` say levels are
  re-read but wall and ceiling heights are baked (download the script again after a height change).
* R4-4, R4-6, R4-8, R5-4 (`pdf/read.py`, `pdf/convert.py`): lone surrogates dropped from texts and layer names; a per-page work
  budget (4 M operators, 1 M paths and texts, 10,000 forms run: ten times the show house's two plan pages, measured), past it
  a sentence naming the page; a zero-page PDF refused with a plain sentence; the note "A PDF has lines and texts only, no
  blocks: furniture and doors are read from their lines, as in a DWG without blocks" in the builder, the mock and the docs.
* New tests: `test_fvr_finishes.py` (12), `test_fvr_carry.py` (6), `test_fvr_max.py` (7), builder `test_fvr_pdf.py` (12, one of
  them `acceptance`).

**Fixer A** (the viewer and the staff app; a test first for each finding). It was cut off when the session ended on 14 Dec,
with its notes written for the first four items only; the main session read the rest of its work from the diff on 17 Dec and
found every item done with its tests, but for the two stale pins of FVI (fixer C's).
* R2-1 (`viewer.ts`): `guardFurniture` passes `chooseModel`, `flipModels` (writes: inert after dispose) and `modelFiles` (a
  read). They were the only members of `FurnitureApi` it dropped; the Downloads line "With N models" shows on the real page.
* R2-2 (`furniture/select.ts`): while presenting (the root's `data-present` flag) no click selects, nothing aims, Delete, M
  and Ctrl+Z leave the boxes alone, and the host's `select` answers nothing; a presentation starting clears the selection, its
  markers, the card, Move and Add mode, as the replay does. The selection is not put back when it ends; editing is.
* R2-3 (`models/index.ts`, `furniture/card-model.ts`): with the legend's Models tick off (or the replay running) a box's model
  is state `'box'`, not `'loading'`, and the card says "Models are hidden (the legend's Models tick): the box shows." (the
  contract is frozen: no new state).
* R2-4 (`furniture/select.ts`): the Model row's facts are kept out of the card's signature. A model file arriving, the Models
  tick or the library changing make only the row again (its focus kept); what is being typed in the card stays.
* R3-1 (`lib/maxSend.ts`, the page): `appliedEdits(answer, current)` is the proposed record with the version's own model
  choices (the API's `MaxSendProposed` is frozen and never has them); Apply sets that, `applyDecision` compares with it, and
  the Undo (`inverse`) keeps the choices on screen.
* R3-2 (`useHeightsSaver.ts`): `nothingToSend`: no dirty furniture edits, the scene equal to the saved one, the heights the
  saved ones: no PUT, the outbox entry removed, the state back to saved (in `send` and in `sendUnsent`). One older pin
  (`useHeightsSaver.test.tsx`, the light-kind edits: "a scene body with no key") expected the empty PUT and follows.
* R3-3 (the page): the Downloads menu gets the saver's state on every version; the save status shows on a version without
  furniture only while a scene save goes or has failed.
* R3-5 (`VersionModels.tsx`): the per-version reset is a layout effect, so it runs before the child effect that makes the
  viewer and no longer wipes what that effect recorded.
* R3-6 and the forwarded test doubles: the fake viewer keeps the project's `modelChoices` at start; the mock's `proposed` has
  only the API's members (this is why R3-1 did not show in the tests); the mock's finish key rule and its strict finishes
  check follow R1-4 and R1-3 (`mock-api/library.ts`, `edits.ts`).
* R5-2 (`AppBar.tsx`, `VersionModels.tsx`): fixer A gave the title a floor of 10rem; the checks of 17 Dec showed that floor
  pushed the edited boxes' count 31 px out of a 1366 px window (BEA-16), so the main session designed it again and fixer C
  built it: the title has its own width (what the name needs) and may shrink; the wrapper around the page's controls has no
  box of its own (`display: contents`), so the controls are items of the bar itself; a quiet budget line (level ok) has
  flex-shrink 100000 against the title's 1 (`BUDGET_SHRINK`), so it gives all its width first, then the name gives way, and
  the buttons and counts never leave the window. An amber or red budget line keeps the default shrink: a warning and the
  name give way together. Measured on the bank's v2 at 1366 x 768: with no edits the name 206 px (whole), the budget line
  144 px (cut); with a deleted and a renamed box the name 170 px (cut), the budget line 0 px, every count inside the window.
  At 1920 px both are whole. `fv-scene.spec.ts`'s FVA-22 check now takes a quiet budget line of no width as on screen.
* R5-3 (`LightPanel.tsx`): 380 px wide (the viewer's own left panel ends at 372 px; the test reads that number from the
  viewer's CSS).
* R5-4: the Files step's words (`PdfPages.tsx`) and its test.
* FVI's item 2, the 404 in the console (`ProjectVersionPage.tsx`): `placementsPossible(createdAt)`: a version made before 9 Nov
  2026 (the day the builder began to write `source/pieces.json`, commit `d946f56`) is not asked for placements. **A
  work-around**: `VersionDetail` has no flag for it and the contract is frozen. Checked against the owner's store (read only):
  every version with a `pieces.json` was made on 11 Nov or later, every one without on 2 Nov or earlier. A flag in the
  version detail is the clean answer, at the next contract change.
* New tests: `apps/web/test/fvr-staff.test.tsx` (the page: R3-1, R3-2, R3-3, R3-5, the placements, R5-2), and cases in
  `maxSend.test.ts`, `useHeightsSaver.test.tsx`, `heightsSync.test.tsx`, `be-mock.test.ts`, `fake-viewer-be.test.ts`,
  `library/finishes.test.tsx`, `scene/mock-api-finishes.test.ts`, `scene/light-panel.test.tsx`; the viewer's
  `viewer-events.test.ts`, `select.test.ts`, `models/card.test.ts`.

**Fixer C** (Sonnet, 17 Dec): the two stale pins above; the app bar of R5-2 as designed again (above) with its check in
`tests/e2e/box-edit.spec.ts` (BEA-16: the name is cut only when the budget line has no width left) and FVA-22's update; six
type errors in the earlier fixers' test files (types only: `heightsSync.test.tsx`, `fvr-staff.test.tsx`,
`scene/light-panel.test.tsx`); and the checks of section 5.

## 5. Checks run after the fixes (14 and 17 Dec)

As the owner's way says, no fresh check of the fixes and no full run: each fixer ran the tests of what it touched, and the main
session ran its own spot checks.
* Fixer B: API 890 passed (its 3 new files and the 23 modules of the areas touched); builder 44 passed, 3 deselected, the DH3
  acceptance scan alone passed; `node tools/check-openapi-additive.mjs` ok.
* Main session: `test_fvr_max_turn`, `test_be_max_send`, `test_be_max_send_block`, `test_be_review`, `test_be_carry`,
  `test_be_put`: 126 passed, 1 skipped, 1 xfailed (the designed one). Fixer B's area again: `test_fvr_finishes`, `test_fvr_carry`,
  `test_fvr_max`, `test_fvr_max_turn`, `test_fv_max`, `test_fv_max_finishes`, `test_fv_scene`, `test_fv_finishes_record`,
  `test_fv_finishes_library`: 465 passed; builder `test_fvr_pdf`, `test_fv_pdf`, `test_fv_pdf_fixture`, `test_u4_maxscript`: 44
  passed, 3 deselected.
* Fixer C (17 Dec), the viewer's and the staff app's side, each once: the typecheck 0 errors; unit 2244 in 142 files (viewer
  1212 in 72, web 1032 in 70), none failing (one web test, the name rules' 30 rows, timed out once in a full run under load
  and passed alone and in the run after); the browser on a store seeded and an offline template built from the day's code:
  `web.spec.ts` 19, `furniture.spec.ts` 68, `box-edit.spec.ts` 5 (+1 skipped), `box-delete.spec.ts` 4 (+2 skipped),
  `max-send.spec.ts` 5 (+1 skipped), `fv-models.spec.ts` 3, `fv-scene.spec.ts` 7, `fv-pdf.spec.ts` 2, `furniture.spec.ts`
  against the prototype 64, the viewer harness 86 of 86; the skipped ones are the fake-viewer arms. **The three checks FVI
  left red are green.** Two failures on the way, both from R5-2 and both settled: BEA-16 (the 10rem floor, a real fault: the
  design above) and FVA-22 (a pin of the budget line's width: updated). Not run again: the API's and the builder's whole
  suites, `upload-walk`, `stairs`, `rooms`, `doors`, the acceptance runner (no file of theirs changed).

## 6. What is left

* **The 3ds Max side has never run** (FVA-23): everything of `max_fv.py` and the Send reader waits for the 3D team (step FVM),
  with R4-2 (a half turn made in Max) and R4-11, and BER's two left-overs with `test_be_review.py`'s strict xfail.
* **R6-10**: a warning near the Free plan's 1 GB, and an automatic gc, with the Cloud Run batch.
* **Words on a version without furniture**: while a scene save goes, the Downloads menu's tooltip still says "Waiting for the
  furniture changes (heights, deleted boxes) to be saved" (R3-3 reuses the furniture texts; they are pinned).
* **The placements' date rule** (section 4): a flag in `VersionDetail` at the next contract change.
* **The budget line at 1366 px**: a quiet one (level ok) is not on screen once a count of edits shows in the bar; it comes
  back on a wider window, and an amber or red one always shows. The owner's look decides whether that is right.

## 7. After the owner's first look (17 Dec): a picture saved as PDF

The owner uploaded `test 01.pdf`: saved from Adobe Photoshop, one page holding one JPEG (1472 x 872 px), no lines, no texts,
no layers. The reader refused it (`convert_failed` at `convert:0`), which is right: a picture is the later tier 3 (flat PDF or
scan), not the layered PDF. Four things on the Files step were wrong or stale; coded by a Sonnet agent from the main session's
work order, the diff read and the checks run again by the main session:

* **The builder's message** (`pdf/convert.py`): the head is unchanged; when no other page of the file has paths, the tail no
  longer says "tick other pages" but "the file is a picture (a scan, or an image saved as PDF) or blank, not a drawing plotted
  from CAD. Upload the DWG or DXF, or a PDF plotted from AutoCAD or Revit." With another page that has paths, the old tail stays.
* **The run's advice** (`build/steps.ts` `errorAdvice`, `failedSourceKind`; `RunPanel`'s `source`): a PDF no longer gets "The
  converter could not read this DWG: export a DXF from AutoCAD"; it has two sentences of its own (the converting and the
  reading codes). A DWG's and a DXF's advice is word for word as before.
* **The bottom alert** (`FilesStep.tsx`, test id `files-failed-alert`): for a PDF, "Start again with other files: the DWG or
  DXF, or a PDF plotted from AutoCAD or Revit."
* **The PDF's card** (`PdfPages.tsx`): after a reading that failed, was cancelled or was interrupted, "The pages were not
  listed: the reading stopped (see the message above)." (test id `pdf-pages-stopped`) in place of "Reading the pages..." for
  ever, and no "Reading the drawings..." beside the button.

Checks (17 Dec, each once): the owner's file through the changed reader gives the new message (its source read only, the
output in a temp folder); builder `test_fv_pdf` and `test_fvr_pdf`: 24 passed, 3 deselected (two new tests;
`test_fv_pdf.py:207` unedited); the typecheck 0 errors; web, eight files of the Files step and the run panel: 127 passed (new
cases in `ur-logic.test.ts` and `pdf-files.test.tsx`; no existing test edited). No browser run. The live site shows the
screen's new words only after the owner's rebuild; the builder's message is the new one from the next reading on.
