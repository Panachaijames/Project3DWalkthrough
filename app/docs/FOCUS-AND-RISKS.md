# What to focus on, and where the code can go wrong (8 Dec 2026)

Written by the planner (the Fable model) at the owner's request of 8 Dec: *"use fable model to plan and written what
should we focus on and what code in which part could go wrong or has bugs and let the sonnet model to code implement
this first be4 continue"*. Part 1 is for the owner, in plain words. Parts 2 to 4 are for the model that writes the code
(Sonnet): exact files, causes, fixes and tests. Branch `first-version-rest` (eaa045e); nothing in the code was changed to
write this.

---

## Part 1. For the owner: what to focus on

1. **Fix what is known to be wrong first (small: six faults, Part 2).** The check of the review's fixes that was
   stopped this morning had already caught five real faults before it stopped; its evidence is saved. Two of them were
   *made* by the review's own fixes. With the one fault the review left on purpose, that is six to fix, plus one that
   waits for the 3D team.
2. **Ask the 3D team for one hour in 3ds Max.** Nothing of ours that makes or reads furniture boxes has ever run in real
   3ds Max: not the boxes, not the Send to walkthrough button. It is the biggest unknown in the project, and no amount of
   our own testing removes it. Their test pack is ready (`docs/boxes/for-3d-team/` and `docs/boxes/FOR_3D_TEAM.md`).
   **First real run, 8 Dec (two files in `PROJECT/cad_test/src/`, copies in `PROJECT/.claude/scratch/bem/in/`):** the
   button ran in 3ds Max 2025 and wrote valid files (185 boxes built and marked, the hidden point made, 184 rows);
   the app's reader reads both without a note or a refusal and reports exactly what the raw numbers in the file
   show: six boxes moved, two sofas turned 30 and 40 degrees, one table moved and turned 90 degrees, one chair
   deleted, and the phone on the moved table kept where it stands. Still untried in 3ds Max: copies, new boxes,
   resizing (Modify panel and the Scale tool), a box moved to the other floor, reopening the scene, "Furniture
   boxes only". **10 Dec:** the two files are permanent tests (`fixtures/boxes/max-send/3d-team/`, BEA-18 passes,
   also under `WT_INTEGRATION=1`); the rest of the team's list is still wanted.
3. **Then build the rest of the first working version in this order, most useful and most certain first:**
   1. real furniture models in place of the boxes, with the company library (the nine models the team sent are on disk);
   2. a colour per kind of structure, saved views and presentation mode (small, and seen at once);
   3. the sun, day and night; then finishes per room;
   4. layered PDF as input (one test PDF exists);
   5. light fittings read from the drawing, last: only one of our drawings has a lighting layer and it holds no blocks,
      so this reader is the most guesswork for the least proof.
4. **How the work is done from now on (your rule of 8 Dec).** The planner (Fable) writes each work order: what to build,
   in which files, what can go wrong there, how to check it. Sonnet writes the code and runs only the quick checks of
   what it touched. The planner reads Sonnet's result before the next order goes out. One full test run and one review
   come at the very end of the batch, as you asked. No large automatic run starts without your go.
5. **Yours to do:** run `npm run build:offline:template` in `app/` once, then restart (clients' offline files are
   refused until then, on purpose); pass the 3D team their test pack.
6. Picture input and a whole `.max` file as input stay where the plan has them. Nothing here blocks them.

---

## Part 2. Faults in the code today (fix first)

**State, 8 Dec, afternoon:** F1, F2, F3, F4 and F5 are **fixed** by Sonnet's work orders WO-1 to WO-3 (record: `docs/contract-issues/FX.md`; each scenario failed before its fix and passes after; the planner read each diff). F6 is **fixed** too (WO-4: a place keeps its real turn in [0, 360); the furniture list and the 3ds Max script fold it when they write a box, so every output of a record saved before stays byte for byte the same; 62 shared cases pass in both languages). F7 waits for step BEM. One edge left on purpose in F1: when a floor was *removed* in the newer version, an old scene's box on it is read on the nearest floor, as the carry does with kept boxes; the note's words ("corrected floor") do not fit that case.

"Stopped check" = the fresh check of the review's fixes (commit 695a4d1), stopped on 8 Dec after 22 minutes. Its
scenario tests are kept in `PROJECT/.claude/scratch/ber-delta/` (`t/test_delta.py`, `vt/cascade.test.ts`,
`vtweb/follow.test.tsx`): each fails today for the reason given, and each becomes a permanent test with its fix.

| # | Sev. | Where | What goes wrong | Cause | Fix |
|---|---|---|---|---|---|
| F1 | high | `services/api/walkthrough_api/max_send.py:541` (`map_ids`), `:593` (`p_floor`), `:713-718` | A 3ds Max file made from an earlier version is read on a newer version in which a floor's level was corrected (more than 10 mm): every box on that floor is "not applied: its floor is not in v3", also the hand-added box the carry kept there and any new box. Before the review's fix (R1-4) they were applied. **Made by the fix.** | `self.fmap` is `piece_edits.floor_map` (the same stack, levels within 10 mm), which is the rule for matching *drawn* boxes. Where a box *stands* must follow the carry's rule for kept boxes, `furniture_edits.added_floor_map` (`furniture_edits.py:1012`: the pair by `floor_map`, else the same position in the stack, else the nearest level). | Keep `floor_map` for the drawn-box matcher only. For `p_floor` (used by `place_of`, `why_not`, new boxes) use `added_floor_map(model_F, model)` (first member of each pair); when its second member is a reason (the level moved), add one note per floor ("Level 2 was at 3.700 m in v2 and is at 3.900 m in v3: its boxes are read on the corrected floor"). Test: `test_delta.py::test_h2_...` |
| F2 | medium | `apps/web/src/lib/maxSend.ts:160-166` (`fileState`), `apps/web/src/pages/ProjectVersionPage.tsx:285-295` (`followApplied`) | After the line's own Undo of a 3ds Max file, staff delete by hand one box that the file had deleted: the page decides "the file is applied again", takes the file's heights again (saved, nobody asked) and offers the file's Undo again. | `fileState` says 'applied' when **any one** entry the file changed holds the file's value (`keys.some`). A hand edit can make that true. Made by the review's fix (R2-4 / R4-7), which meant to follow Ctrl+Z only. | Compare **whole records** (every entry of `entriesOf`, which leaves counters such as `lastAdded` out; check that it does): 'undone' only when the record on screen equals the record before the Apply; 'applied again' only when it equals the record that was on screen when the line's Undo was pressed (keep it in `Applied`, e.g. `atUndo`). Anything else: no change to heights or to the line. Test: `follow.test.tsx` |
| F3 | medium | `packages/viewer/src/furniture/select.ts:221` (`cardSig`), `:286` (`prune`); the lines come from `card.ts:112-146` (`pieceLines`) | A desk is selected. Ctrl+Z, or a record from elsewhere, changes what stands on it: the card's line "1 piece stands on it ...: it is deleted with it" is not redrawn (it stays, or stays away). **Made by the fix** (R2-6), which redraws the card only when its signature changes. | The signature lists the selected boxes' own state but nothing the card says about *other* boxes: what stands on the box (`goes`, `stays`) and what it stands on (`onText`). | Add to the signature, for a single selected box, the ids and kind labels of what `pieceLines` lists as going with it and staying, and its support. Text being typed on the card must still survive a change that leaves all of that the same (R2-6's test stays green). Test: `cascade.test.ts` (2 tests) |
| F4 | medium | `max_send.py:872-887` (`decide`, the `no-boxes` refusal) | A scene built before the button existed (the 3D team's existing scenes are such), in which the team deleted one floor's furniture to lay it out again (88 of 185 boxes left), is refused: "holds 88 of v2's 185 furniture boxes ... build it again". Its changes cannot be read at all. | The review's fix (R3-1) refuses a pre-button scene holding fewer than half of the version's boxes, to stop an empty scene from deleting everything. | Refuse only when the scene holds **none** of the version's boxes. When it holds some but fewer than half, read it and put one note first: "This scene holds N of vP's M furniture boxes and does not say which were built: the other K are listed as deleted. If it was built without its furniture boxes, do not apply this file." Update the fixer's test that pins the half rule (on purpose) and BE-GAPS section 6's sentence. Test: `test_delta.py::test_h4_...` |
| F5 | medium | `max_send.py:781-836` (step 7; the place fallback for `keynew_rows`), `:739-747` (`gone_keys`), `:789-795` | A box made in 3ds Max and applied, then deleted in the app, comes back as a new box at the next Send when the team did not save their scene after the first Send (the button then gives the box its key again, `keyNew`). The review's rule (R1-3) says such a box is "deleted in the app since: kept", never new. | The fallback by place looks only at `mine`: boxes of this scene **still in the record** (`by_key`). A box whose key is in `gone_keys` is not tried. | In the fallback, also try the gone boxes of this scene (their place is the scene's base, `scene_base`): a hit is handled exactly like the branch at `:789` (the box is that added box, deleted in the app). Test: `test_delta.py::test_h1_...` |
| F6 | medium | `services/api/walkthrough_api/furniture_edits.py:115-136`, `packages/viewer/src/furniture/effective.ts:78-104`, the card's direction field, the Send reader's comparisons, `fixtures/boxes/effective.cases.json` | "Turn +90°" on a desk drawn at 90° stores 0°, and its computer and phone end up on the far side of the desk. Left by the review on purpose (R1-6). | A place's turn is stored folded into [0, 180). | The rule of `docs/fv/FV-DESIGN.md` FV-7 item 1: `place.rot` kept in [0, 360) to 0.01°; a place equal to the model's modulo 360 is dropped; followers turn by the real change; fold only to compare (the reader's "unchanged") and to draw. Saved records stay valid. Both languages agree on every case of the shared file. Test: FVA-3's cases |
| F7 | low | `max_send.py:437-447` (`identity`) | Second Send from a scene whose hidden point was remade by an earlier Send: a box deleted in 3ds Max since the build is dropped without a note. | Only the button can remember that a Send made the point. | **Not now**: it is on step BEM's list (the button's file is frozen while the 3D team tests it). `test_delta.py::test_h3_...` documents it. |

**Traps that are not bugs in the code, but bite:**

- **T1. The offline template is rebuilt by hand** (`dist/offline-template/`, last built 12 Nov on the owner's laptop).
  The API now refuses a stale one. A `predev` step in `package.json` would rebuild it at every start; that file is
  frozen, so it needs the owner's yes.
- **T2. Guards that skip quietly.** Some guard tests read reference folders under `%TEMP%` (`wt-u0\ref`, the 9 Nov
  acceptance copy). Windows emptied them on 3 Dec, and those tests then *skip* instead of failing (the fixer saw "2
  skipped"). The one full run must remake the references first and treat a skipped guard as a failure.
- **T3. Counters never go down.** `lastAdded` only rises (also on undo). Any code that compares two records must leave
  it out or it will see a difference that is not one (it matters for F2).
- **T4. `%TEMP%` is emptied after some days.** Notes and logs that matter go to `PROJECT/.claude/scratch/`.
- **T5. The place rule exists five times.** `effective.ts` (viewer), `furniture_edits.py` (API), and three test
  doubles: the mock API (`apps/web/test/mock-api/edits.ts`), the fake viewer (`apps/web/test/fake-furniture.ts`)
  and the mock 3ds Max reader. A rule change must reach all five, and the shared case file first (WO-4 found the
  fake viewer still on the old rule).
- **T6. Left by WO-4 on purpose** (`docs/contract-issues/FX.md`): the description texts of the frozen contract
  files still say a turn is in [0, 180) (`models.py:129,135`, `contracts.ts:372`, the generated client): a
  documentation line for the next scaffold step. In the 3ds Max file reader, a box added in the app that stands on a
  table 3ds Max turned is carried by the difference of a base stored before 8 Dec (folded) and a real turn: it could
  land half a turn off. No real file exists yet; look at it with the 3D team's files (step BEM). A square box
  turned by 90° is now an edit (it was nothing before): its turn matters once a model stands in its place.

---

## Part 3. Where the code is most likely to go wrong next

Ranked by how often it already went wrong and how hard it is to see.

1. **The 3ds Max file reader, `max_send.py` (1,545 lines).** 15 of the review's 34 findings and 4 of the stopped
   check's 6 are here. One class decides the scene's identity, the version, the floors, the keys and a three-way merge;
   each fix so far moved a neighbouring rule. And its input has never come from real 3ds Max. **Rule:** no new
   behaviour here until the 3D team's real files arrive; a fix only with a failing test written first, built from the
   fixture Send files (`fixtures/boxes/max-send/`).
2. **Rules written twice, in TypeScript and Python** (`effective.ts` and `furniture_edits.py` today; the model choices
   next). They must give the same answer case by case. **Rule:** every change starts as a case in the shared case file,
   then both languages.
3. **The staff app's saver and page state** (`lib/useHeightsSaver.ts`, `lib/furnitureEdits.ts`, `lib/maxSend.ts`,
   `pages/ProjectVersionPage.tsx`): merges after a 412, undo, and "what the page thinks happened". **Rule:** decide from
   whole records in the one canonical form, never from one entry; never infer the user's intent from a value that a
   hand edit can also produce.
4. **The viewer's box card and selection** (`furniture/select.ts`, `card.ts`, `index.ts`): since R2-6 the card is
   redrawn only when a signature changes. **Rule:** whatever the card shows must be in the signature (F3).
5. **Carrying edits into a new version** (`furniture_edits.carry`, `piece_edits.py`): two floor pairings of different
   strictness exist on purpose, `floor_map` (drawn boxes: the same level within 10 mm) and `added_floor_map` (kept
   boxes: also a corrected level). **Rule:** say which one a new use needs (F1 took the wrong one).
6. **The tests' own ground** (T2, T4): references in `%TEMP%`, paths over 259 characters, one headless Edge at a time,
   timed checks that fail under 12 fps.
7. **In the next batch** (`docs/fv/FV-DESIGN.md`, FV-11): Walk collides only with *visible* meshes
   (`modes/walk.ts:100`), so a box hidden behind its model must stay visible with an invisible material; models that
   load late or after the viewer is gone (leaks); the offline file's size once models carry textures; finish surfaces on
   rooms with curves, columns or open sides; the fittings reader (one sample, no blocks); the PDF reader (one sample);
   every new line of MAXScript (never run).

---

## Part 4. Work orders for Sonnet (the fix-first block)

Common rules for every order: branch `first-version-rest`; never commit, push, switch branches or stash; write only the
files named; never `app/data`, `dist/`, ports 5710 / 8710, `PROJECT/detector`; no installs; contracts and guards stay
as they are; the test for a fault is added first and seen to fail, then the fix; run only the checks named (no full
suites, no full browser run: the batch is tested once at its end); notes as you go in
`PROJECT/.claude/scratch/fx/<order>/NOTES.md`; a short record in `app/docs/contract-issues/FX.md` (one section per
order: what was changed, the tests, the counts).

| Order | Faults | Files | Tests to add (from the saved scenarios) | Checks |
|---|---|---|---|---|
| **WO-1** API reader | F1, F4, F5 | `services/api/walkthrough_api/max_send.py`; `services/api/tests/test_be_review.py` (add), the test that pins R3-1's half rule (update on purpose); `docs/boxes/BE-GAPS.md` section 6 (the `no-boxes` sentence) | `test_h1`, `test_h2`, `test_h4` of `ber-delta/t/test_delta.py` (and `test_h3` kept as a documented expected failure, `xfail`, for BEM) | `test_be_max_send.py`, `test_be_review.py`, `test_be_carry.py`, `test_be_put.py`, `test_routes.py` |
| **WO-2** viewer card | F3 | `packages/viewer/src/furniture/select.ts` (and `card.ts` only if a helper is needed); `packages/viewer/test/unit/furniture/select.test.ts` (add) | the two tests of `ber-delta/vt/cascade.test.ts` | `npx vitest run --project viewer` on `furniture`; typecheck |
| **WO-3** staff page | F2 | `apps/web/src/lib/maxSend.ts`, `apps/web/src/pages/ProjectVersionPage.tsx`; `apps/web/test/MaxSendPanel.test.tsx` and `maxSend.test.ts` (add) | `ber-delta/vtweb/follow.test.tsx` | `npx vitest run --project web` on the files touched and their tests; typecheck |
| **WO-4** real turns (after WO-1 to WO-3) | F6 | `services/api/walkthrough_api/furniture_edits.py`, `max_send.py` (comparisons only), `packages/viewer/src/furniture/{effective,card,select}.ts`, `fixtures/boxes/effective.cases.json`, their tests | new cases in the shared file (Turn +90 twice on a desk drawn at 90° gives 270 and its computer stays on its side; an old folded record derives the same places) | `test_be_effective.py`, `test_be_put.py`, `test_be_max_send.py`; viewer `furniture` unit tests; typecheck |

After the four orders the planner reads the diff and the check output, and commits. Then the batch continues in Part
1's order, one work order at a time, in the same way.
