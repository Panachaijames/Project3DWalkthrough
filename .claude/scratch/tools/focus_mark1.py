p = r"C:\Users\DWP2\Desktop\Project walkthrough\app\docs\FOCUS-AND-RISKS.md"
t = open(p, encoding="utf-8").read()
old = "## Part 2. Faults in the code today (fix first)\n"
assert t.count(old) == 1
new = (old + "\n**State, 8 Dec, afternoon:** F1, F2, F3, F4 and F5 are **fixed** by Sonnet's work orders WO-1 to WO-3 "
       "(record: `docs/contract-issues/FX.md`; each scenario failed before its fix and passes after; the planner read "
       "each diff). F6 is WO-4. F7 waits for step BEM. One edge left on purpose in F1: when a floor was *removed* in the "
       "newer version, an old scene's box on it is read on the nearest floor, as the carry does with kept boxes; the "
       "note's words (\"corrected floor\") do not fit that case.\n")
t = t.replace(old, new)
open(p, "w", encoding="utf-8").write(t)
p = r"C:\Users\DWP2\Desktop\Project walkthrough\app\docs\contract-issues\BER.md"
t = open(p, encoding="utf-8").read()
t = t.rstrip("\n") + ("\n\n**R3-1's rule was changed on 8 Dec (F4 of `docs/FOCUS-AND-RISKS.md`):** a scene built before the "
                      "button is refused only when it holds none of the version's boxes; one that holds some but fewer than "
                      "half is read, with a note first. Rows R1-3, R1-4 and R2-6 above were completed the same day (F5, F1, "
                      "F3), and R2-4 / R4-7's rule now compares whole records (F2). Record: `FX.md`.\n")
open(p, "w", encoding="utf-8").write(t)
print("ok")
