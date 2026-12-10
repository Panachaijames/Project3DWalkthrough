# WO-2 notes (F3: the box card follows what stands on the box)

Started 8 Dec. Files I may edit: viewer/src/furniture/select.ts, card.ts (helper), viewer/test/unit/furniture/select.test.ts,
app/docs/contract-issues/FX.md, this folder.

## Reading
- select.ts cardSig (~221) = [shown, sel.map(e, kind.key/label/height, removed), legendKinds, confirm, live, newKind, fold, moving]
- card.ts pieceLines (112-146): goes/stays/kinds computed inline (st.items filter on q.e.on === e.id); onText from e.follows / e.on via pieceName(st,id)
- manyLines shows nothing about other boxes (kinds counted from sel itself) -> signature for many stays as is
- z0 ("from x m") = p.z0mm, derived from the support's height; not in sig either (own number, derived from other box)

## Plan
A. add 2 tests (+ my own 3rd for the support text) in new describe, see them FAIL, save output to before.txt
B. card.ts: export helper `onTopOf(st, p)` -> {goes, stays}; pieceLines uses it; cardSig adds for one box: goes/stays ids+labels, support (pieceName of follows/on), z0mm
C. R2-6 test stays green
D. run: npx vitest run --project viewer packages/viewer/test/unit/furniture ; npm run typecheck

## Log
- Tests added (end of select.test.ts, new describe "the stopped check's scenarios, 8 Dec: ..."): the 2 of cascade.test.ts + my own 3rd
  (the desk's kind -> cabinet while the computer is selected: "Stands on" and "from 0.90 m" lines). Output before the fix: before.txt
  -> all 3 FAIL (box-cascade null instead of ON; box-cascade ON instead of null; "Stands on Table / desk" not "Cabinet / casework").
  Note: a plain RENAME of the support's kind label already redraws (legendKinds labels are in the sig), so the 3rd test uses a kind change.
- Next: helper boxAround(st, p) in card.ts used by pieceLines and cardSig (+ z0mm for one box only: many-card must not redraw for it, a
  redraw would wipe the New-kind form's typed name).
- fix done (card.ts boxAround, select.ts aroundSig in cardSig; z0mm dropped: heights always redraw via bus 'furniture'); 4 tests pass. Now final checks D.
- record written to app/docs/contract-issues/FX.md; checks: furniture 9 files 286 tests pass, typecheck exit 0. DONE.
