# FX: the fix-first block (8 Dec)

One section per work order of `app/docs/FOCUS-AND-RISKS.md` Part 4.

## WO-2: the box card follows what stands on the box (F3)

Done 8 Dec, branch `first-version-rest`, nothing committed.

**The fault.** Since R2-6 the card of the selection is drawn again only when `cardSig()` changes. The signature held the
selected boxes' own state but not what the one-box card says about other boxes. So with a desk selected, Ctrl+Z or a
record from elsewhere that changed what stands on it left "1 piece stands on it (...): it is deleted with it." stale.

**What changed.**
- `packages/viewer/src/furniture/card.ts:111-122`: new exported helper `boxAround(st, p)` returning `{ goes, stays, onText }`:
  the live pieces on the box that go with it, the ones placed or added on it that stay, and the "Stands on / Moves with"
  text (which carries the support's kind label and id). It is the code that was inline in `pieceLines`, moved as it was.
- `card.ts:129`: `pieceLines` calls `boxAround`, so the card and the signature cannot drift apart (the inline `goes`,
  `stays`, `on` and `onText` lines are gone).
- `packages/viewer/src/furniture/select.ts:32` (import), `:223-226` (`aroundSig`), `:227-229` (`cardSig`): for exactly
  one selected box the signature now also holds the ids and kind labels of `goes` and `stays`, and `onText`. For several
  boxes it is as before: `manyLines` shows nothing about other boxes (its kind counts come from the selection itself).
- R2-6 holds: a change from elsewhere that leaves all of that the same does not draw the card again.

**Tests added** (end of `packages/viewer/test/unit/furniture/select.test.ts`, describe "the stopped check's scenarios, 8
Dec: the card follows what stands on the box"; it uses that file's own helpers, `PC` and `ON` are local to the block):
1. Ctrl+Z brings the computer back onto the selected desk: the card says it is deleted with it (cascade.test.ts, 1).
2. A record from elsewhere moves the computer off the selected desk: the line goes (cascade.test.ts, 2).
3. Mine: the desk under a selected computer goes to another support kind (`setKind` to cabinet): "Stands on ..." and the
   "from 0.90 m" line follow. (A plain rename of a kind label already redrew the card, because the legend's labels are in
   the signature, so this test changes the kind instead.)
4. Mine, rule C for the new part: with the desk selected and a name half typed, naming the computer on it from elsewhere
   keeps the field, the text and the focus.

**Counts.** Before the fix tests 1, 2 and 3 failed (output in `PROJECT/.claude/scratch/fx/wo2/before.txt`; test 4 passes
before and after, it guards the over-redraw). After: `npx vitest run --project viewer packages/viewer/test/unit/furniture`
9 files, 286 tests, all pass; `npm run typecheck` clean (all five projects).

**Left or uncertain.** Nothing known. Not put in the signature on purpose: the selected box's underside ("from 0.75 m"),
which follows its support's height, because every height change already goes through the `furniture` bus event, which
draws the card. If a later change moves a support's height without that event, add `p.z0mm` for one box.

## WO-3: the line under the app bar follows Ctrl+Z, not a hand edit (F2)

**The fault.** After a 3ds Max file was applied and the line's own Undo was pressed, staff deleted by hand one box that
the file had deleted. `fileState` answered 'applied' because one entry the file changed (that box) held the file's value,
so the page took the file's heights again (saved, nobody asked) and offered the file's Undo again.

**What changed (whole records are compared, every key of `entriesOf`).**

- `apps/web/src/lib/maxSend.ts:155-174`: `fileState(before, proposed, now, atUndo = null)` keeps its name and place. New
  rule: null when `before` and `proposed` hold the same entries (heights only: nothing to follow, as before); 'undone'
  when `now` equals `before` entry for entry; 'applied' when `atUndo` is given and `now` equals it entry for entry; else
  'changed'. A small private helper `sameEntries` (line 156) compares two `entriesOf` maps. Header comment (line 11-13) and
  the doc comment say the new rule.
- `lastAdded` (T3): `entriesOf` (lines 143-152) lists pieceEdits, kindEdits, addedKinds, addedBoxes and maxScenes only, so
  the counter is already out of the comparison. Nothing needed to be excluded. A unit test pins it.
- `apps/web/src/pages/ProjectVersionPage.tsx`: `Applied` has a new member `atUndo: FurnitureEdits | null` (line 96).
  `undoMaxSend` (line 327-334) keeps the record on screen at the moment the line's Undo is pressed and stores it as
  `atUndo`. `applyMaxSend` sets `atUndo: null` (line 321). `followApplied` (lines 285-299) passes `a.atUndo` to
  `fileState` and sets `atUndo: null` when the line becomes undone through Ctrl+Z of the Apply (nothing brings that back,
  the viewer has no redo), so an old value cannot match later. Every other case: no change to heights or line.
- Behaviour kept (R2-4, R4-7): Ctrl+Z of an Apply puts the file's heights back and the line reads undone; Ctrl+Z of the
  line's own Undo brings the file, its heights and the line back. The existing test stays green, unchanged.

**Tests added.**

- `apps/web/test/MaxSendPanel.test.tsx:444-474`, describe "the stopped check's scenario, 8 Dec: the line follows Ctrl+Z,
  not a hand edit": the scenario of `ber-delta/vtweb/follow.test.tsx` on that file's own helpers (console.log lines
  removed; the two final expects kept; two more added: the file's Undo is not offered again, and the saved heights are
  the first ones). Before the fix it FAILED at the heights after the hand delete: `{}` (the file's seat 450, equal to the
  default) instead of `{ seat: 300 }`. After: passes.
- `apps/web/test/maxSend.test.ts:94-123` (3 tests, describe "which record the line follows (fileState)"): 'undone' only on
  the record before the Apply (a higher `lastAdded` does not matter; a hand edit of a box the file did not touch, or the
  hand delete of one it deleted, gives 'changed'); 'applied' only on the `atUndo` record (none given, or one entry short:
  'changed'); a file that changed no entry gives null.

**Tests changed on purpose.** None. `fileState` had no unit test before, so no old pin of the "any one entry" rule
existed in `maxSend.test.ts` to update; the three tests above are new and state the new rule.

**Checks (from app/).** `npx vitest run --project web apps/web/test/MaxSendPanel.test.tsx apps/web/test/maxSend.test.ts
apps/web/test/pages.test.tsx`: 3 files, 63 tests passed, 0 failed (before the fix the new scenario test failed, the rest
passed). `npm run typecheck`: clean (viewer, viewer tests, web, web tests, e2e). No other test file imports `fileState`
or `lib/maxSend` (only MaxSendPanel.tsx and the page, covered above); the other page tests were not run, by the order's
rule of named checks only.

**Left or uncertain.** The line follows only Ctrl+Z steps the viewer reports through `boxeschange`; if the viewer ever
gains a redo, redo of an Apply would need its own reference record (`after`), as the line's Undo has `atUndo`. A hand edit
that happens to rebuild exactly the record `atUndo` (or `before`) would be taken for Ctrl+Z; that is the rule asked for
(whole records) and cannot be told apart.

## WO-1: the 3ds Max file reader (F1, F4, F5)

Done 8 Dec, branch `first-version-rest`, nothing committed. Only `services/api/walkthrough_api/max_send.py` changed in the
code; `furniture_edits.py`, `piece_edits.py` and the matcher `fe._Matcher` are as they were.

**F1: a level corrected in a newer version no longer drops the boxes of that floor.**
- `max_send.py:534-562` (`map_ids`): `self.fmap` (read by `p_floor`, so by `place_of`, `why_not`, the base of a drawn box,
  the layer notes and new boxes) is now the first member of each pair of `furniture_edits.added_floor_map(model_F, model)`
  (the carry's rule for kept boxes). For the same model it is as before. `piece_edits.floor_map` stays only inside
  `fe._Matcher`, which matches drawn boxes (not touched, not loosened).
- When the pair's second member is a reason (the level moved), one note per floor is added after "This file is from vF,
  read on vP", e.g. "Level 2 was at 3.700 m in v2 and is at 3.900 m in v3: its boxes are read on the corrected floor."
  (the floor's name from F's model, both levels from the two models).
- Test: `test_be_review.py::test_h2_f1_...` (v3 = v2 with Level 2 raised 0.20 m, carried: the kept box moved in 3ds Max is a
  change, the new box is added, no not-applied row, exactly one level note).

**F4: a pre-button scene is refused only when it holds none of the version's boxes.**
- `max_send.py:900-922` (`decide`): the `no-boxes` refusal is now `built and not found` (the old `built` empty case is
  unchanged: no refusal). When the scene holds some but fewer than half, the note "This scene holds N of vP's M furniture
  boxes and does not say which were built: the other K are listed as deleted. If it was built without its furniture boxes,
  do not apply this file." is put first (`self.notes.insert(0, ...)`), before the "built before the button" note.
- Test: `test_h4_f4_...` (the bank's no-marks scene without Level 2: 88 of 185 boxes, read, note first, 97 deleted; an
  empty scene is still refused).
- Changed on purpose: `test_r3_1_a_scene_without_the_version_s_boxes_is_refused` pinned the half rule (80 rows were
  refused). Now: the empty scene is still refused, the 80-row scene is read and carries the note ("holds 80 of v2's 185 ...
  the other 105 ..."). `test_be_max_send.py::test_a_scene_built_before_the_button_read_as_another_version` (none of v3's
  boxes found) stays green unchanged, because none is found there.
- `docs/boxes/BE-GAPS.md` section 6: the one sentence about the `no-boxes` refusal now says "none" and gives the note.
  `docs/contract-issues/BER.md` row R3-1 still says "less than half": it is the review's record, not edited here (the
  planner may want to add "superseded on 8 Dec by F4").
- The mock API under `apps/web/test/mock-api` does not pin the half rule (no `no-boxes`, no "holds N of M" text there), so
  no request to the staff-app worker.

**F5: a box made in 3ds Max, applied and deleted in the app, is not new when the scene was not saved.**
- `max_send.py:826-865` (`identify`, step 7, the place fallback for `keynew_rows`): when no live box of this scene
  (`mine`) fits the row, the boxes of the scene that are gone from the record (`self.gone_keys`) are tried, in key order,
  at the scene's base (`scene_base(key)`), skipping any already claimed. A hit is handled as the existing
  `key in self.gone_keys` branch: that added box, `Box(ident=key, pid=id)`, so the later steps read it as "deleted in the
  app since: kept", or a conflict when 3ds Max changed it. Each gone box is claimed once.
- Test: `test_h1_f5_...` (fixture `not-saved-1/2`: Send 1 applied, the box deleted in the app, Send 2 gives it its key
  again: 0 added, one `kept` row "deleted in the app since").

**F7 kept as a documented expected failure.** `test_h3_f7_...` is `xfail(strict=True)` with the reason "needs the button to
remember that a Send made the point: step BEM (FOCUS-AND-RISKS F7)". When BEM fixes it, the strict xfail fails and the mark
must be removed.

**Tests added** (end of `test_be_review.py`, section "the stopped check's scenarios, 8 Dec"; helpers `box_row` and
`raised_l2` brought from the scratch file, `put`, `mark`, `rows` were already there; `import pytest` added): h1, h2, h3
(xfail), h4. Before the fix h1, h2 and h4 failed and h3 xfailed (`PROJECT/.claude/scratch/fx/wo1/before-fix.txt`: 3 failed,
1 xfailed).

**Counts after** (`node tools/run-py.mjs -m pytest <file> -q`, `WT_TMP=%TEMP%\wt-fx1`): `test_be_review.py` 23 passed, 1
xfailed; `test_be_max_send.py` 54 passed, 1 skipped (BEA-18, the 3D team's own files are not here yet: as before);
`test_be_carry.py` 10 passed; `test_be_put.py` 12 passed; `test_routes.py` 38 passed. Output in `after-fix.txt`. No other
file was run.

**Left or uncertain.**
- F5 relies on the Send giving the box the same key as the scene's gone key (the button's `nextKey` is not saved with the
  scene, so it hands out `-1` again). If a Send ever gave a different key to a box standing at a gone box's place, the
  later steps look the base up by the row's own key, not found, and the base would be missing (the existing live-box
  fallback has the same limit). Not changed: no case for it, and no behaviour beyond the order.
- F1 adds the level note for every floor whose level moved, on every read of an earlier version's file, also when no box of
  that floor is in the file. The "nearest level" case of `added_floor_map` (a floor added or removed in the stack) is
  worded the same ("is read on the corrected floor").
- F4: a version with no live drawn box at all (`built` empty) is still not refused, as before.

## WO-4: a place keeps its real turn (F6)

Done 8 Dec, branch `first-version-rest`, nothing committed. A furniture box's edited place used to store its turn `rot`
folded into [0, 180) ([0, 90) for a square), so "Turn +90" on a desk drawn at 90 stored 0 (180 folded), and its followers
(computer, phone) turned by -90 (place minus model) instead of +90 and landed on the far side of the desk.

**The rule as built (the same in TypeScript, Python and the staff app's mock; the shared case file's header, R3, R4 and
R10, says it).**
1. normalise (R3): x, y, w, d to the mm; d > w swaps and rot gains 90 (as before); then rot is taken modulo 360 into
   [0, 360) (Python's `%`) and rounded to 0.01 degree, a result of 360.00 becomes 0. No fold, a square's turn included
   (135 stays 135, -10 becomes 350, 300 with w 0.4 d 0.6 becomes w 0.6 d 0.4 rot 30).
2. Equal places (R4): the same floor, x, y, w, d within 1 mm, rot within 0.01 degree modulo 360. A place equal to the
   model's but turned by 180 is kept; 390 for a model at 30 is dropped.
3. Followers turn by `place.rot - model.rot` as before; with real turns that is now the real change.
4. Folding stays only where a box is written out: the derived furniture list (TypeScript `effectiveCsv`, Python
   `derived_csv_text`) and the 3ds Max script rewriter (`max_edits.box_line`) fold the turn of a box that has a place of its
   own, follows its support or is an added box (the flags `placed`, `follows`, `added`) just before they format it, with the
   old fold (180, 90 for a square, to 0.01). An unedited box is written with the model's turn as it is (the builder already
   folded it). So every list and script made from a record saved before today is byte for byte what it was.
5. Not changed, as ordered: `max_send.py` (`turn_diff`, `what_changed`, `same`, `carried_by`'s inputs), `piece_edits._same_place`
   (the carry's fingerprint), `max_send_block.py`, `piece_edits.py`, `models.py`, `contracts.ts`, `docs/contracts.ts`, the
   generated client, `openapi.json`, `fixtures/boxes/**` (the oracle, `max-cases.json` and `max-send/` stay byte for byte;
   `git diff` shows nothing under `fixtures/`), `app/data`, `dist/`.

**Step A, the pin of today's behaviour (taken with the OLD code, through Python `effective()` and TypeScript `derive()`,
which agree).** Model `tiny`, desk `L1-table-002` drawn at 90 (x 6, y 1, w 1.2, d 0.6), its computer `L1-computer-002` drawn
at (6, 1.2) rot 90, record: the desk's place = its model place with rot 0 (what the old "Turn +90" stored: place
`{x 16, y -4, rot 0, w 1.2, d 0.6}` in the drawing frame). Derived: desk x 6, y 1, w 1.2, d 0.6, rot 0, placed; computer
x 6.2, y 1.0, w 0.5, d 0.2, rot 0, on and follows the desk. After the change: the same x, y, w, d and rot (case
`old-folded-record-derives-as-before`, written from that pin, passed in both languages before and after the change).
A sweep of 2,400 random records whose places the old `normalise` produced (6 models: tiny, turned, bank-v2, hotel, house, mini;
`PROJECT/.claude/scratch/fx/wo4/sweep_old_vs_new.py`, HEAD's `furniture_edits`, `furniture_csv`, `max_edits` loaded as "old")
gave the same boxes (x, y, w, d, floor, kind, on, name, flags, the turn the same modulo the fold), the same furniture list and,
for `tiny`, the same 3ds Max script, byte for byte, except the two edges under "Left or uncertain". A second sweep of 600
random records with real turns (also turns above 360 and below 0) gave the same pieces and furniture list in TypeScript and
Python (`fuzz_py.py`, a temporary vitest file, deleted).

**Files changed (outside the tests).**
- `packages/viewer/src/furniture/effective.ts`: `turnOf` new (:79-82); `foldOf` and `foldRot` kept, now documented as the
  writers' fold (:84-90); `normalisePlace` uses `turnOf` (:99-105); `samePlace` modulo 360 (:109-114). `followPlace` and the
  drops are untouched (they already use the real change).
- `packages/viewer/src/furniture/logic.ts:9` (import `foldRot`), `:165-169` (`effectiveCsv` folds a placed, following or
  added box's turn). The plain `furnitureCsv` (:144) is NOT changed: it writes model pieces only, never a place, and its
  goldens (`mini-original.json` has a square at rot 90) would change.
- `packages/viewer/src/furniture/card.ts:133`: the direction field's label and title said "0 to 179" / "0 - 179"; now "0 to 359" /
  "0 - 359". `select.ts` needed no change: the field shows `e.rot`, Turn -90 / +90 and a typed direction go through
  `normalisePlace`, nothing there folds or clamps.
- `services/api/walkthrough_api/furniture_edits.py`: `turn_of` new (:115-119); `fold` kept (:121-127, the writers' fold);
  `normalise` uses `turn_of` (:129-139); `same_place` modulo 360 (:142-150). `follow_place` untouched.
- `services/api/walkthrough_api/furniture_csv.py:118` (lazy import of `furniture_edits`, as `record_csv_bytes` does),
  `:134-136` (the turn folded for a placed, following or added box), `:139` (`fixed(turn, 1)`). The plain `csv_text` (:82) is
  not changed, for the reason above.
- `services/api/walkthrough_api/max_edits.py:98-101` (`box_line`): the turn is folded for a placed, following or added piece
  before `math.radians`; the model piece the line is compared with has no flags, so it is as it was.
- `apps/web/test/mock-api/edits.ts`: `normalisePlace` modulo 360, no fold (:39-46); `equalPlaces` new (:48-54, modulo 360), now
  used by the PUT's "equal to the model's" test (:212); `samePlace` (:56) kept untouched, because the mock 3ds Max reader
  (`mock-api/maxSend.ts:88`) uses it for the reader's comparison, which stays modulo the fold, as `max_send.py`'s.
- Step H: nothing refuses a turn of 180 or more. `grep 180` in `services/api/walkthrough_api` and `apps/web/src/lib` finds only
  the fold helpers, `max_send.py`'s comparison (:342, :663, :677), `piece_edits.py`'s fingerprint, descriptions in `models.py`,
  and the model's own `built-model.schema.json` (:270, the model's pieces, not places). `PiecePlace.rot` has no range in
  `models.py`; the PUT's check refuses only non-finite numbers and sides outside 0.01 - 30 m. A turn in [0, 360) is accepted
  (new PUT test) and one outside it is wrapped.

**Cases added** to `packages/viewer/test/fixtures/furniture/effective.cases.json` (56 -> 62; each `why` names its rules; header
R3, R4 and R10 rewritten, R3 and R4 say "Changed 8 Dec 2026, WO-4 / F6", an `about` line added; new second model `turned`,
three pieces drawn at 30, :56). Their expected values were written by hand from the rule (the no-edit view as the base, the
changed pieces from my own arithmetic, the list rows rewritten from the base list), and all five that differ from the old
behaviour FAILED in both languages before the code change (Python 5 of 62, TypeScript 5 of 78 tests), then passed:
1. `turn-plus-90-twice-keeps-the-computer-on-its-side` (:2734): desk place rot 270; desk x 6, y 1, rot 270; computer x 6.0, y 0.8
   (its offset from the desk's middle turned by +180: from 0.2 m north to 0.2 m south), rot 270, follows. List: rotation_deg 90.0
   for both (folded).
2. `old-folded-record-derives-as-before` (:2776): the pin of step A (passes before and after).
3. `normalise-wraps-the-turn-into-0-360` (:2818): rot 359.996 gives 0; square plant -10 gives 350 (list shows 80.0); w 0.4,
   d 0.6, rot 300 gives w 0.6, d 0.4, rot 30.
4. `place-equal-to-model-but-turned-180-is-kept` (:2878): a seat and the sofa with the model's x, y, w, d turned by 180 are kept
   (placed, rot 180; the list shows 0.0).
5. `place-equal-modulo-360-is-dropped-turned-180-is-kept` (:2929, model `turned`): model seat at 30, place 390 dropped, place 210
   kept (list 30.0).
6. `square-box-keeps-its-turn` (:2968): plant place rot 135 kept as 135 (list 45.0).

**Existing cases changed on purpose (step E).** Only three of the 56 changed; none of the followers of a turned support changes
its derived `rot` (in `tiny` a follower's turn always equals its support's place turn, which is below 180 in every old case), so
there is no "by exactly 180" case.
- `place-normalised` (:578): the plant (a square, place rot 100): expected `rot` 10.0 -> 100.0 (no fold for a square). The list
  still says 10.0 (the writer folds). `why` reworded. The seat (120.0) and the sofa (370.004 -> 10.0) did not change.
- `added-places-normalised` (:2308): the added square plant (place rot 100): expected `rot` 10.0 -> 100.0, list still 10.0.
  `why` reworded. The added sofa (100.0) did not change.
- `place-equal-to-model-is-none` (:638): its INPUT changed, its expectation did not. It had a seat place turned 180 and a square
  plant place turned 90, "equal to the model's" only modulo the old fold; under R4 modulo 360 they are kept (new cases 4 and
  6 cover exactly that). The inputs are now 360.004 (seat) and 360 (plant), equal to the model's 0 modulo 360, so the case still
  pins "a place equal to the model's is no place" with the same expected output. `why` reworded.
No other case changed: the other 53 old cases give the same expected output in both languages. The cases `max-cases.json`
copies (`moved-table-computer-follows`, `computer-to-other-floor`, `added-boxes`, `added-kinds`, ...) were not touched, so its
`effectiveCase` check and the oracle pass with the fixtures byte for byte as they were.

**Tests changed on purpose (step G), each pinned the old fold.**
- `packages/viewer/test/unit/furniture/effective.test.ts:86-115` (`normalisePlace` and `samePlace`): square 100 gave 10, now 100;
  -90 gave 90, now 270; 179.996 gave 0, now 180; `samePlace` "modulo the fold" (179.995 equal, square 90 equal) is now modulo
  360 (359.995 equal, 179.995 not, square 90 not); added `foldRot` lines for the writers' fold.
- `packages/viewer/test/unit/furniture/edit.test.ts:191-192`: a box set with sides the wrong way round (+90 from 90) expected
  rot 0, now 180.
- `packages/viewer/test/unit/furniture/select.test.ts:943-944`: Turn +90, then Turn -90 twice from a table drawn at 45: expected
  135 ("45 - 90 folds to 135"), now 315 (135 - 180 = -45, its real turn), and the field reads '315'.
- `services/api/tests/test_be_effective.py:117-122` (`test_normalise`): -30 gave 150, now 330; a square at 95 gave 5, now 95;
  179.996 gave 0, now 180; new rows for 359.996 (0), -0.004 (0) and the swap with 300 (30).
- `services/api/tests/test_be_put.py:111-114`: the "written with its sides the other way round" place used rot 180 (swap, 270,
  folded to the model's 90); the model's drawn place with the sides swapped is rot 0 + 90 = 90 now, so the input is rot 0.
  (The brief mentioned a PUT that sent rot 190 and expected 10: no such test exists in the file; this one is the PUT test that
  pinned the fold.)
- `services/api/tests/test_be_max_send.py:367` (`test_geometry_from_object_transforms`): a mirrored object (row 1 = -1, 0) gives
  the place `rot` 180.0 (the reader's `normalise` no longer folds), was 0.0. `Geo.turn` was 180 already; the reader's
  comparisons are modulo the fold, unchanged.
**Tests added.**
- `select.test.ts:967`: Turn +90 twice on the level 2 desk of `mini`, changed in the test to be drawn at 90 with its computer
  0.4 m north of the middle: the field reads 90, 180, 270; the computer's place is (1.6, 2) at rot 180, then (2.0, 1.6) at rot
  270, `follows` the desk each time; a third and fourth +90 read 0 and 90; at 90 the desk has no place, the computer is as drawn,
  `edits()` is empty.
- `test_be_effective.py:131` `test_same_place_is_modulo_360` (R4: 390 equal 30, 359.995 equal 0, 210 not, a square at 90 not).
- `test_be_put.py:125` `test_a_place_keeps_its_real_turn` (a PUT keeps 270, 350.46 and 190; 450 for a model place at 90 is
  dropped; -10 is stored as 350).
- `test_be_max_edits.py:142` `test_the_writers_fold_a_real_turn`: the furniture list and the 3ds Max script of a version with a
  seat place of rot 270 and a square plant place of rot 135 are byte for byte those of the same places with rot 90 and 45
  (the view keeps 270 / 135 and 90 / 45); the list shows 90.0 and 45.0 and the unedited boxes as drawn.

**Counts after** (`node tools/run-py.mjs -m pytest <file> -q`, `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-fx4`):
`test_be_effective.py` 24 passed; `test_be_put.py` 13 passed; `test_be_max_edits.py` 17 passed; `test_be_max_send.py` 54
passed, 1 skipped (BEA-18, as before); `test_be_review.py` 23 passed, 1 xfailed (F7, as before); `test_be_carry.py` 10 passed;
`test_routes.py` 38 passed; `test_furniture_csv.py` 33 passed. `npx vitest run --project viewer packages/viewer/test/unit/furniture`
9 files, 293 passed (292 before + the card test; the 78 tests of `effective.test.ts` read all 62 cases). `npx vitest run
--project web` on `be-mock.test.ts`, `MaxSendPanel.test.tsx`, `furnitureEdits.test.ts`, `heightsSync.test.tsx`: 4 files, 80
passed. `npm run typecheck` clean. No `__pycache__` left, nothing under `fixtures/` changed.

**Requests (not done, as ordered).**
- The documentation-only change planned for the next scaffold step: the description texts that still say "[0, 180)" /
  "[0, 90) for a square": `services/api/walkthrough_api/models.py:129` and `:135` (`PiecePlace`), `packages/viewer/src/contracts.ts:372`
  (and its twin `docs/contracts.ts`), the generated client `apps/web/src/api/generated/types.gen.ts:2088` and `:2107`, and
  `openapi.json`. They should say: rot in degrees to 0.01 in [0, 360), the real turn (no fold); `PiecePlace` for a square too.
  `docs/boxes/BE-DESIGN.md:74` (the card's "0 - 179" text) and `BE-DESIGN.md` BE-3.2 / R3's wording are the planner's.
- ~~`apps/web/test/fake-furniture.ts` (the fake viewer's own `normalisePlace` and `samePlace`) still folds.~~ Done in the
  follow-up below (planner's request, 8 Dec).

**Left or uncertain.**
- Old records and R4's new modulo: two edges where an OLD place is no longer "equal", both found by the sweep and both about
  the same box (x, y, w, d the same, the turn the same modulo the fold) but a different flag. (a) A follower that holds its own
  place equal to where it follows to only modulo 180: the old code dropped it (the box follows its desk), the new code keeps it
  (the box "stays"). The sweep reached it only by writing such places on purpose from the old output; the app never saves one
  (a follower has no place unless it was moved elsewhere), and the Send reader decides "follows" itself. (b) A square model
  piece drawn at a turn of 90 or more with a stored place equal to it modulo 90: only the hand-made fixture `mini` has such a
  piece (`L1-seat-003`); the builder always gives squares a turn in [0, 90), so no model made by the builder is affected. Fixing
  either would mean a second kind of "equal" for old records, which the brief's rule 2 does not allow.
- `max_send.py`'s `carried_by` (a dependent of a support the team moved in 3ds Max) takes the support's turn change from the
  reader's places: the scene's or the record's base (old records: folded) and the Max place (`geometry()`, now unfolded, its
  `place['rot']` is the real turn of row 1). For an old folded base and a new unfolded Max place the change can come out
  180 off, which puts the dependent on the other side of the support, as F6 did in the app. Not changed (the brief forbids new
  behaviour in the reader before the 3D team's real files); no test of the fixtures sees it (all pass). To look at when real
  files come (step BEM): fold the old base's turn to the Max place's, or compare real turns on both sides.
- The writers fold only flagged pieces (placed, following, added), not every piece, so an unedited box can never change a byte
  (a model's square at 135 would have become 45). The brief said to fold "just before they format it"; for every box the
  builder made the two readings give the same bytes.
- The card: a square box's Turn +90 now stores a place (rot 90, "placed") where it used to store nothing (fold gave the
  model's own place). That is the rule (no fold for squares), and Back to the drawing removes it.
- The Python/TypeScript parity beyond the case file rests on the 600-record fuzz (not kept as a test).

**Follow-up, 8 Dec (planner's request): the fake viewer follows the rule.** `apps/web/test/fake-furniture.ts`: `normalisePlace`
(:32-43) takes the turn modulo 360 to 0.01, 360.00 is 0, the swap and the 0.01 - 30 m clamp as before, no fold; its private
`samePlace` (:44-50, used only to drop "a place equal to the model's", :120, never as a shape comparison) is modulo 360; the
head comment (:7) says so. No fold-based helper was kept, nothing else in the fake compares shapes. No test pinned the fake's
fold. Counts: `npx vitest run --project web` on the 24 test files that import `fake-furniture` or `fake-viewer`: 24 files, 302
passed; `npm run typecheck` clean.
