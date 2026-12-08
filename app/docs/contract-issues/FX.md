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
