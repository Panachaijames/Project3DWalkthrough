p = r"C:\Users\DWP2\Desktop\Project walkthrough\app\docs\FOCUS-AND-RISKS.md"
t = open(p, encoding="utf-8").read()
old = "F6 is WO-4. F7 waits for step BEM."
assert t.count(old) == 1
new = ("F6 is **fixed** too (WO-4: a place keeps its real turn in [0, 360); the furniture list and the 3ds Max script fold "
       "it when they write a box, so every output of a record saved before stays byte for byte the same; 62 shared cases "
       "pass in both languages). F7 waits for step BEM.")
t = t.replace(old, new)
old2 = "- **T4. `%TEMP%` is emptied after some days.** Notes and logs that matter go to `PROJECT/.claude/scratch/`.\n"
assert t.count(old2) == 1
new2 = (old2 +
        "- **T5. The place rule exists five times.** `effective.ts` (viewer), `furniture_edits.py` (API), and three test\n"
        "  doubles: the mock API (`apps/web/test/mock-api/edits.ts`), the fake viewer (`apps/web/test/fake-furniture.ts`)\n"
        "  and the mock 3ds Max reader. A rule change must reach all five, and the shared case file first (WO-4 found the\n"
        "  fake viewer still on the old rule).\n"
        "- **T6. Left by WO-4 on purpose** (`docs/contract-issues/FX.md`): the description texts of the frozen contract\n"
        "  files still say a turn is in [0, 180) (`models.py:129,135`, `contracts.ts:372`, the generated client): a\n"
        "  documentation line for the next scaffold step. In the 3ds Max file reader, a box added in the app that stands on a\n"
        "  table 3ds Max turned is carried by the difference of a base stored before 8 Dec (folded) and a real turn: it could\n"
        "  land half a turn off. No real file exists yet; look at it with the 3D team's files (step BEM). A square box\n"
        "  turned by 90° is now an edit (it was nothing before): its turn matters once a model stands in its place.\n")
t = t.replace(old2, new2)
open(p, "w", encoding="utf-8").write(t)
print("ok")
