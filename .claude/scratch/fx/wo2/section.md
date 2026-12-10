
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
- `packages/viewer/src/furniture/select.ts:32` (import), `:223-225` (`aroundSig`), `:227-229` (`cardSig`): for exactly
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
