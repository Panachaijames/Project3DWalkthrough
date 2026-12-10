p = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\memory\walkthrough-first-version-rest.md"
t = open(p, encoding="utf-8").read()
anchor = "**Why:** the owner moves between sessions"
add = ("- **Fix-first block DONE 8 Dec** (commits 24642b5 WO-1..3 and 7e5e62c WO-4 on `first-version-rest`; plan note\n"
       "  committed after): F1-F6 fixed by four Sonnet agents (~690k tokens in all, 4-20 min each), each diff read by the\n"
       "  planner; F7 waits for BEM. Only targeted checks were run (the one full run + one review stay at the batch's end).\n"
       "  NEXT (needs the owner's go, promised to show it first): the next work order = the FV scaffold (the one contract\n"
       "  change, FV-8, incl. the doc line PiecePlace.rot [0, 360)) and then real furniture models (FV-2), in\n"
       "  FOCUS-AND-RISKS Part 1's order. Traps T5/T6 in that file (five copies of the place rule; reader `carried_by`).\n\n")
assert anchor in t
t = t.replace(anchor, add + anchor)
open(p, "w", encoding="utf-8").write(t)
print("ok")
