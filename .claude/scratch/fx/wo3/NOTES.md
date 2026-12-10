# WO-3 notes (F2: the line follows Ctrl+Z, not a hand edit)

- 8 Dec: read spec (FOCUS-AND-RISKS Part 2 F2, T3, Part 4), follow.test.tsx, maxSend.ts (fileState 160-166, entriesOf 143-152), ProjectVersionPage.tsx (Applied 86-95, followApplied 285-295, apply 305-319, undo 320-330).
- fileState has NO unit tests in maxSend.test.ts today (grep). entriesOf covers pieceEdits, kindEdits, addedKinds, addedBoxes, maxScenes; lastAdded is NOT included (good, T3 holds).
- Plan: A add test (must fail first) -> B fix -> C R2-4/R4-7 -> D checks.
- Step A done: test added at end of apps/web/test/MaxSendPanel.test.tsx (describe "the stopped check's scenario, 8 Dec ..."). FAILS before the fix at expect(heights).toEqual(h0) after the hand delete: got {} (the file's heights again, equal to the default) vs {seat:300}. Output saved: before-fix.txt.
- No redo in the viewer (grep), so 'applied again' = Ctrl+Z of the line's Undo only.
- Design: fileState(before, proposed, now, atUndo?) -> null if before==proposed entry for entry; 'undone' if now==before; 'applied' if atUndo && now==atUndo; else 'changed'. Page: Applied.atUndo set in undoMaxSend (record on screen at the press), null in applyMaxSend and when undone by Ctrl+Z.
- Step B done (source): maxSend.ts fileState now whole-record (sameEntries helper); ProjectVersionPage.tsx Applied.atUndo, followApplied passes a.atUndo, apply sets null, undo sets atUndo=viewerEdits(v) before inverse. Unit tests for fileState added (none existed) to maxSend.test.ts. NEXT: run checks D.
- Step D done: 63/63 tests pass (3 files), typecheck clean. FX.md section appended. Report next.
