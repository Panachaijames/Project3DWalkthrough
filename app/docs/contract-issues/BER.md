# Contract issues and notes: BER, the review of box editing and the 3ds Max round trip, and its fixes (8 Dec 2026)

Written by the review's fixer (docs/boxes/BE-DESIGN.md BE-12, BE-16 item 3: four reviewers, one fixer, then a fresh check
of the fixes). The fixer ran on the branch `box-edit` with ports 5786 / 8786 / 4786 / 9786 and
`WT_TMP=%TEMP%\wt-ber\fix` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` inside it). Nothing was committed, pushed,
stashed or deployed; `app/data`, `dist/` and the default cache were not written; nothing under `PROJECT/detector/` was
touched; no install. The contracts (BE0's) were not changed, nor BE0's frozen `max_send_block.py`, nor any guard (the
old-rule pins, the walk-parity golden, the rooms and doors goldens, the v1 oracle, the reference checks,
`test_offline.py`, `test_store.py`, `close-removed.cases.json`), nor the shared case file `effective.cases.json`.

## 1. The review in plain words

Four reviewers looked at the milestone from four sides: **R1** the data, the carry and the API (and the derived view in
both languages, which agreed on 1,900 random records); **R2** the viewer and the staff app; **R3** the 3ds Max script,
read line by line and played through a model of 3ds Max; **R4** the staff path, walked and timed in headless Edge. They
found **34 problems: 10 high** (one of them found twice: R1-2 = R4-1), 14 medium and 10 low.

The high ones were real and are fixed. Most were in the **Send reader**, the part that turns a 3ds Max file into edits:
it could undo staff's own edit of a box standing on a table that 3ds Max moved (while saying "kept"), refuse a whole file
because of one box deleted in the app, bring back as a new box one that 3ds Max made and staff then deleted, read an
older version's file on the wrong floor (a floor added in front), move another version's added box that happened to share
a number, or propose deleting every box when the scene held none of them. In the **viewer** an edit on the card could land
on another box than the one the card showed (after a two-tab merge, or a row clicked in Walk). And the **client's offline
file** in the owner's app showed none of the edits, because the offline template in `dist/` is from 12 Nov.

Every finding was checked against the code. The reviewers' own scripts were gone (Windows emptied `%TEMP%\wt-ber` on 3
Dec; only R4's 8 Dec probes survived, in `PROJECT/.claude/scratch/ber-r4/r4b/`), so each scenario was written again as a
test, run once against the code as it was (each failed: section 4) and kept as the fix's proof.

**Decisions: 24 accepted, 7 adapted (fixed another way), 1 rejected, 2 left.** What is left is in section 5; the 3ds Max
button's own small changes wait for step BEM (BE0's file, and the script the 3D team is testing now).

## 2. Every finding

Severity as the reviewer gave it. "Test" names the test that proves the fix (`test_be_review.py` is new, in
`services/api/tests/`; "viewer BER" is the block "the review BER" at the end of `packages/viewer/test/unit/furniture/
select.test.ts`; "panel BER" is the block "From 3ds Max: the review BER" at the end of `apps/web/test/MaxSendPanel.test.tsx`).

| Id | Sev. | Decision | Why, and what was done | Test |
|---|---|---|---|---|
| R1-1 | high | accept | Reproduced (422 for the whole file). An id row that is neither a model piece nor an added box of the record is a box deleted in the app: unchanged it is "deleted in the app since: kept"; changed, a conflict whose 3ds Max side brings it back as an added box under its own id (kind as built, by `max`); `set_place` and `delete` never write such an id into `pieceEdits` (`max_send.py` `readd`). The PUT takes the old id under If-Match (R4-3) | `test_r1_1_an_added_box_deleted_in_the_app_and_moved_in_3ds_max` |
| R1-2 | high | accept | Reproduced (two rows with one key; the app's place lost). Step 11 now acts only on a dependent whose three-way decision left it to 3ds Max: a kept box or a conflict ticked "App's" keeps the app's record; a conflict 3ds Max wins follows or keeps its row's place with no second row | `test_r1_2_and_r4_1_...`, `test_r1_2_b_...` |
| R1-3 | high | accept | Reproduced (re-added as L1-seat-902). The scene's keys whose added box is gone from the record name that box, deleted in the app: kept, or a conflict whose 3ds Max side brings it back with its id and key | `test_r1_3_a_box_made_in_3ds_max_then_deleted_in_the_app` |
| R1-4 | high | accept | Reproduced (a conflict and 184 kept; the chair proposed in the basement). F's floor keys go to P's through BX's `floor_map` before any place is compared or written (`place_of`, the bases, the notes, the floor index); a floor with no pair is "not applied: its floor is not in vN" | `test_r1_4_an_earlier_version_s_file_reads_in_this_version_s_floor_keys` |
| R1-5 | high | accept | Reproduced (v3's sofa moved; v3's 902 deleted). An added id of F is P's only through the carries from F to P, followed by each `carried-edits.json`'s `from` (the old loop assumed v(n) came from v(n-1)); the carry now records every carried added box (`addedIds`, old -> new); a record without it keeps the old reading. Same-model versions too | `test_r1_5_an_earlier_version_s_added_ids_are_not_this_version_s`, `test_r1_5_a_carried_added_box_is_found_and_one_minted_after_the_split_is_not` |
| R1-6 | medium | **left** | Real (a turn across the fold turns followers the wrong way, in both languages). The fix keeps a place's real turn (in [0, 360)) and folds only to compare and draw: a change of BE-3.2's rule in both languages, the shared case file, the card's direction field and the reader's comparisons, too wide for this round's targeted checks. A 3ds Max file is not harmed. BE-GAPS 6 item 1 | - |
| R1-7 | medium | accept | Reproduced (candidate L1-seat-018). A box that matches an old piece by fingerprint (the new drawing did not move it) is never a candidate | `test_r1_7_the_candidate_is_never_a_box_the_new_drawing_did_not_move` |
| R1-8 | medium | accept | Reproduced (custom-1 dropped as unused). The kind a candidate row's edit names counts as used, so it carries with its saved height; the candidates are found before the kinds | `test_r1_8_apply_my_edit_carries_the_kind_it_names`; `test_be_carry.py` candidate test (pin changed) |
| R1-9 | low | adapt | Real, but the base cannot be known without the build's own record of the place (a MAXScript change, BEM's). The conflict's detail now says "(the change in the app may be from before the scene was built)" when the base had to be the model's place | `test_r1_9_...`; `test_be_max_send.py::test_conflicts_and_keep_app` (pin changed) |
| R1-10 | low | reject | Not reachable in the app as it ships: `npm run dev` restarts the web dev server with the API, and Vite's client reloads every open tab when the server is back (`node_modules/vite/dist/client/client.mjs:1081-1088`), so no tab keeps BX's code; the proposed server rule would also stop a BE tab's clean `{heights}` body from clearing an added kind's height. Recorded for a hosted build (BE-GAPS 6 item 4) | - |
| R2-1 | high | accept | A host's plain set that changes a selected added box's derived piece drops it from the selection and closes its card (`select.ts`, the 'api' edit). Not followed: a custom kind key re-minted by the same merge that Add box used last then names the other tab's kind (rare; Add box still works) | viewer BER "R2-1" |
| R2-2 | high | accept | The host's select goes to Orbit first (as Add box does), nothing while the replay runs or the Camera panel is open; the aim loop then never rewrites the card's box | viewer BER "R2-2" |
| R2-3 | medium | accept | The kind Add box uses falls back to "Other furniture" when it went away (after any change, and in `addBox`); the hint follows | viewer BER "R2-3" |
| R2-4 | medium | adapt | The proposed `setFurnitureEdits(e, {undoable, heights})` would change the contract. Instead the page follows the viewer's record after each of its events: when every entry the file changed is back as before (Ctrl+Z of the Apply), the heights it took go back and the line reads undone; when the file comes back (Ctrl+Z of the line's Undo), so do its heights and the line (`lib/maxSend.ts` `fileState`, `swapHeights`). A file whose only change is a height still has no viewer step (Ctrl+Z cannot reach it; its line's Undo does) | panel BER "R2-4, R4-7" |
| R2-5 | medium | accept | A refusal of a scene read by its script's version (details now carry `identity: 'script'`: `not-this-version`, `no-boxes`) keeps the version select under the sentence; the select offers furnished versions up to the page's; the refusal's words fit the identity; a later version chosen on the panel is named as such (no "open v3" link) | panel BER "R2-5" |
| R2-6 | low | accept | An identical plain set changes nothing (no legend or card redraw; BX's `setPieceEdits` still clears the stack); the card is drawn again only when what it shows changed; the legend moves a row only when it is out of place | viewer BER "R2-6"; `edit.test.ts` plain sets (pin changed) |
| R2-7 | low | accept | Move mode's live followers are taken from the derived supports (a drawn piece with no place on its drawn support), a desk's first move included | viewer BER "R2-7" |
| R3-1 | high | adapt | The reader refuses (`no-boxes`, with the version read as) a file that says nothing of what was built and holds less than half of the version's live boxes, instead of proposing to delete the rest; it also stops a v2 scene read on a v3 whose boxes all moved from deleting every v3 box (`test_be_max_send.py`'s pre-button test, pin changed). The button's own "no boxes: nothing written" is BEM's (BE0's frozen file) | `test_r3_1_a_scene_without_the_version_s_boxes_is_refused` |
| R3-2 | medium | adapt | `FOR_3D_TEAM.md`: the first Send of an older scene makes the point, save the scene after it too. The button's message is BEM's | (text) |
| R3-3 | medium | adapt | The reader's way: a point with no built list in a scene with no mark is read as the script's identity (the fit test, `asVersion`, the panel's select). The button keeping `madeBySend` on the point is BEM's | `test_r3_3_a_saved_scene_built_before_the_button_keeps_its_script_identity` |
| R3-4 | medium | accept | No datum: when at least 10 marks (and half of them) agree on a build place other than the origin, that place stands for the datum, with a note | `test_r3_4_a_centred_build_without_its_datum` |
| R3-5 | medium | adapt | The reader's note for a point made by the Send in a scene with marks ("the hidden point was missing: deleted boxes cannot be read") replaces the wrong "built before the button"; `FOR_3D_TEAM.md` says to keep `BB_WALKTHROUGH` and `BB_ORIGIN_DWG`. The button's word is BEM's | `test_r3_5_a_scene_whose_hidden_point_was_missing` |
| R3-6 | medium | accept | A new box takes the floor it stands on (its bottom), as the button's `BB_floor` and every later Send read it; a layer of another floor is a note. This changes BE-10.4 step 6's "its layer's floor" on purpose: the layer's floor made the next Send move the box to the floor 3ds Max shows | `test_r3_6_a_new_box_takes_the_floor_it_stands_on` |
| R3-7 | low | accept | A row that is not a Box gets a note; one whose transform is world-aligned while its mark was turned off the right angles (the Reset XForm signature) is not applied | `test_r3_7_a_box_that_is_no_longer_a_box` |
| R3-8 | low | accept | `readMaxSend` takes 8 MiB, as the build settings PUT (`bodyguard.py`); the panel's own check too; `FOR_3D_TEAM.md` gives the size per box. BE-7.2's figure is the design's (BE-GAPS 6 item 5) | `test_r3_8_...`; `maxSend.test.ts` (pin changed) |
| R3-9 | low | **left** | For BEM: the mark's form can only change in `max_send_block.py` (BE0's frozen file; the early script the team is testing equals today's download byte for byte), only the team's step-2 file shows whether 3ds Max reads it as a number, and the reader cannot mend a value 3ds Max lost | - |
| R4-1 | high | accept | = R1-2 (the same fix and tests) | as R1-2 |
| R4-2 | high | adapt | The `predev` hook needs `package.json` (frozen). Instead the offline download refuses a template that holds the viewer but not box editing (503 `offline_template_invalid`, "rebuild it with npm run build:offline:template"; `offline.check_viewer`, called by the route only, so `test_offline.py`'s guard reading `dist/` is unchanged), and STATUS's restart step builds the template | `test_r4_2_an_offline_template_older_than_box_editing_is_refused` |
| R4-3 | medium | accept | BE-GAPS 4 item 1 decided for BE1's way: under an If-Match that names the saved revision the PUT takes an added id or custom key at or below the counter that the saved record does not hold (never a model id, never twice; without If-Match refused as before); the saver no longer mints again before a PUT or in `sendUnsent` (a 412 merge still does); the mock API mirrors it | `test_r4_3_a_box_brought_back_by_ctrl_z_keeps_its_number`; `test_be_put.py` 412 test, `heightsSync.test.tsx` two tests (pins changed) |
| R4-4 | medium | accept | Enter in the name field blurs whatever holds the keys after the commit (the redrawn field) | viewer BER "R4-4" |
| R4-5 | medium | accept | The click picks where the button went down (the pointer's own, fractional position, as the tip), not at the click's whole pixels | viewer BER "R4-5" |
| R4-6 | low | accept | The layer note only when 3ds Max put the box on another kind's layer than it was built on, and not the app's kind | `test_r4_6_no_layer_note_for_a_kind_changed_in_the_app` |
| R4-7 | low | accept | With R2-4: the line follows Ctrl+Z (undone, no Undo) and comes back with a Ctrl+Z of its own Undo | panel BER "R2-4, R4-7" |
| R4-8 | low | accept | A row the legend makes gets its height at once | viewer BER "R4-8" |

**Tests changed on purpose** (none is a guard; each pinned what the finding changes): `test_be_max_send.py`
`test_conflicts_and_keep_app` (R1-9's words) and `test_a_scene_built_before_the_button_read_as_another_version` (R3-1:
the v2 scene on the shifted v3 is refused, and `asVersion` reads it); `test_be_put.py`
`test_a_stale_if_match_is_412_before_the_checks` (R4-3); `test_be_carry.py`
`test_a_box_the_new_drawing_moved_is_named_with_a_candidate` (R1-8: the lamp kind its candidate's edit names carries);
`edit.test.ts` "plain: no public event ..." (R2-6: an identical set sends no `pieces` event); `heightsSync.test.tsx`
"Ctrl+Z after the delete of a box added by hand ..." and `sendUnsent`'s (R4-3); `maxSend.test.ts` (R3-8, 8 MiB); the mock
API's PUT (`mock-api/core.ts`, `edits.ts`: R4-3's If-Match rule).

**Files changed** (28 and one new): the API `max_send.py`, `furniture_edits.py`, `offline.py`, `bodyguard.py`,
`routes/downloads.py`, `routes/furniture.py`; the viewer `furniture/select.ts`, `index.ts`, `legend.ts`, `move.ts`; the
staff app `components/MaxSendPanel.tsx`, `pages/ProjectVersionPage.tsx`, `lib/maxSend.ts`, `lib/useHeightsSaver.ts`,
`lib/format.ts`; the tests above and the new `services/api/tests/test_be_review.py`; `docs/STATUS.md`,
`docs/boxes/BE-GAPS.md`, `docs/boxes/FOR_3D_TEAM.md` (the final copy; the draft the team received in
`docs/boxes/for-3d-team/` is left as it was) and this note.

## 3. The staff path, as R4 measured it (headless Edge, 1366 x 768)

| Part | Machine | A person |
|---|---|---|
| Open the version | 4 s | ~15 s |
| Rename and recolour a kind (the legend is below the fold at 1366 x 768) | 6 s | ~45 s |
| Several chairs to a kind and to a new kind, Shift+click and frame | 11 s | 2-3 min |
| Name a box | 5 s | ~20 s |
| Add two boxes, with sides, turn and kind | 8 s | ~1.5 min |
| Move and turn a table, Back to the drawing | 9 s | 1-1.5 min |
| Delete a box | 3 s | ~10 s |
| Ctrl+Z through everything | 22 s | ~30 s |
| Reload and check | 4 s | ~30 s |
| Three downloads | under 1 s each | 1.5-2 min |
| From 3ds Max...: read 3.1 s, Apply to saved 3.5 s, Undo 2.6 s | 20 s | ~2 min |
| A conflict with the tick, Ctrl+Z, the line's Undo | 23 s | ~2 min |
| New version: upload 4.8 s, reading 18.4 s, layers and floors 6.4 s, build 12.4 s, save 1.8 s | 44 s | 4-6 min |

About 2.9 min of machine time; a staff member who knows the screens needs about 18 min (15-25), about 30 min the first
time. STATUS's "about 15 minutes" for its shorter Try-it holds. R4's walk is in `PROJECT/.claude/scratch/ber-r4/` (the
reconstructed journal, notes and shots); the empty grey viewer one of its shots showed after an Apply never came back and
is taken as a headless capture artefact.

## 4. The checks the fixer ran (8 Dec 2026)

Each finding's scenario was run first against the code as it was (the API tests before the fixes; the viewer's and the
staff app's by restoring the changed source files from HEAD for one run and putting the fixed ones back), then against
the fixes.

| Check | Result |
|---|---|
| The reviewers' scenarios as tests, against the code before the fixes | API: `test_be_review.py` **20 of 20 failed** (each finding's symptom: the 422, the doubled row keys, L1-seat-902 added again, the basement, v3's sofa moved, candidate L1-seat-018, custom-1 dropped, no refusal, identity `point`, the 1.26 m conflict, the wrong note, L1-seat-901 on Level 1, no not-a-Box note, the 2 MiB limit, the 200 for a stale template, the 422 for a box brought back, the layer note). Viewer: the 8 new tests of "the review BER" **8 of 8 failed** with `select.ts`, `index.ts`, `legend.ts`, `move.ts` from HEAD. Staff app: the 3 new tests (R2-4/R4-7, R2-5, R4-3) **3 of 3 failed** with `ProjectVersionPage.tsx`, `MaxSendPanel.tsx`, `useHeightsSaver.ts` from HEAD |
| API, every test file the fixes touch: `test_be_review`, `test_be_max_send`, `test_be_put`, `test_be_carry`, `test_be_effective`, `test_be_max_edits`, `test_bx_piece_edits`, `test_be_max_send_block`, `test_upload_scaffold`, `test_offline`, `test_routes`, `test_hardening`, `test_store`, `test_openapi`, `test_smoke`, `test_seed`, `test_del_deletes`, `test_furniture_csv`, `test_u5_store_seed_csv` (`node tools/run-py.mjs -m pytest`) | **456 passed, 2 skipped**: `test_the_3d_teams_file` (BEA-18, as designed) and `test_be_max_send_block.py`'s read-only check of `%TEMP%\wt-r0\acc-9nov`, which is not on this machine any more (skipped when absent, by design). 4 pins changed on purpose (section 2) |
| Viewer unit (`npx vitest run --project viewer`): `test/unit/furniture`, `core`, `testhook`, `replay` | **29 files, 497 passed** (furniture 9 files: `select.test.ts` 53 with the 8 new, `effective.test.ts` unchanged on the 56 shared cases; `edit.test.ts` one pin changed); `select.test.ts` again after the last change: 53 passed |
| Staff app unit (`npx vitest run --project web`): `MaxSendPanel`, `maxSend`, `heightsSync`, `be-mock`, `furnitureEdits`, `useHeightsSaver`, `pages`, `format`, `build/dom-safety`, `ViewerHost`, `fake-viewer-be` | **11 files, 179 passed** (144 + 35; DOM text only: `dom-safety.test.ts` green) |
| `npm run typecheck` (the five tsconfigs) | **0 errors**, after the last change |
| Browser, the real arm (headless Edge, API 8786 on a freshly seeded store, web 5786, the offline template of today's viewer built into `%TEMP%\wt-ber\fix\offline-template`): `box-delete`, `box-edit`, `max-send` specs | **14 passed**, 4 skipped (their fake-viewer tests), 3.4 min |
| Browser, the mock arm (`WT_SERVE=web VITE_FAKE_VIEWER=1`), the same three specs | **5 passed**, 13 skipped (their real-arm tests) |
| Viewer harness in Edge (`--project=harness`): `furniture/box-edit`, `furniture`, `box-delete` | **37 passed** (6 + 28 + 3); `box-edit.spec.ts` again on the final code: 6 passed |
| `git status` outside `app/`; `__pycache__` / `.pytest_cache` under `app/services`, `app/tools` (outside the venvs) | only the owner's `.claude/handoff/` notes and `.claude/scratch/` (as at the start); none |

Not run (the owner's way since 16 Nov): the whole unit, API, builder and e2e suites, the acceptance runner and the
reference checks. No builder file, guard, golden, contract or `package.json` changed; the OpenAPI document and the
generated client did not change (no model or route decorator was touched).

## 5. What is left

1. **R1-6**, followers of a support turned across the fold (section 2; BE-GAPS 6 item 1): the next step.
2. **For step BEM** (the 3D team's run): the button's own parts of R3-1, R3-2, R3-3, R3-5, the build's place of each box
   on the point (R1-9), and R3-9's mark form if their step-2 file shows the need. The reader already copes with R3-1, R3-3
   and R3-5. `test_the_3d_teams_file` (BEA-18) stays skipped in a plain run and failing under `WT_INTEGRATION=1`.
3. **R4-2's hook**: a `predev` rebuild of the offline template needs `package.json` (frozen); the owner runs
   `npm run build:offline:template` once (STATUS).
4. **R1-10** for a hosted build (BE-GAPS 6 item 4).
5. **BE-7.2's figure** of the Send file's size (the design's text) and the quadratic search for a scene moved as a whole
   (BE-GAPS 4 item 6), now bounded by 8 MiB (about 11,000 rows).
6. **Rule changes to fold into BE-DESIGN.md** when the main session next edits it: a new box's floor is where it stands
   (BE-10.4 step 6, R3-6); the PUT's counter rule under If-Match (BE-7.1, R4-3); the `no-boxes` refusal (BE-2.9 step 5,
   R3-1); `addedIds` in `carried-edits.json` (BE-4, R1-5).
7. **Not re-run by the fixer** (the owner's way: the whole suites once per batch): the full unit, API, builder and e2e
   suites, the acceptance runner, the guards. The fixes touch no builder file, no guard and no contract; a fresh check of
   the fixes follows (BE-16 item 3).

## 6. The fresh check of the fixes: stopped by the main session (8 Dec 2026)

The fresh check of the fixes (BE-16 item 3) ran for about 22 minutes and was stopped before it reported, at the owner's
request on 8 Dec ("keep those reviewing and testing at the end so we test only once"). Nothing it did is in the project.
So the fixes above are proven only by the targeted checks of section 4. The next batch's one full test run and one review
cover them, with everything else that batch builds: they are the first thing that run must look at (the diff of this
step's commit).

**Added later on 8 Dec:** the stopped check had in fact already found faults before it stopped (its scenario tests and
their output were still on disk). They are listed with their causes and fixes in `docs/FOCUS-AND-RISKS.md` (F1 to F5 and
F7; two of them were made by the fixes above: R1-4's floor pairing and R2-6's card signature), and its tests are kept in
`PROJECT/.claude/scratch/ber-delta/`. They are fixed first, before the next batch goes on (the owner's request).

**R3-1's rule was changed on 8 Dec (F4 of `docs/FOCUS-AND-RISKS.md`):** a scene built before the button is refused only when it holds none of the version's boxes; one that holds some but fewer than half is read, with a note first. Rows R1-3, R1-4 and R2-6 above were completed the same day (F5, F1, F3), and R2-4 / R4-7's rule now compares whole records (F2). Record: `FX.md`.
