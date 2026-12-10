p = r"C:\Users\DWP2\Desktop\Project walkthrough\app\docs\FOCUS-AND-RISKS.md"
t = open(p, encoding="utf-8").read()
old = "   our own testing removes it. Their test pack is ready (`docs/boxes/for-3d-team/` and `docs/boxes/FOR_3D_TEAM.md`).\n"
assert t.count(old) == 1
new = (old +
       "   **First real run, 8 Dec (two files in `PROJECT/cad_test/src/`, copies in `PROJECT/.claude/scratch/bem/in/`):** the\n"
       "   button ran in 3ds Max 2025 and wrote valid files (185 boxes built and marked, the hidden point made, 184 rows);\n"
       "   the app's reader reads both without a note or a refusal and reports exactly what the raw numbers in the file\n"
       "   show: six boxes moved, two sofas turned 30 and 40 degrees, one table moved and turned 90 degrees, one chair\n"
       "   deleted, and the phone on the moved table kept where it stands. Still untried in 3ds Max: copies, new boxes,\n"
       "   resizing (Modify panel and the Scale tool), a box moved to the other floor, reopening the scene, \"Furniture\n"
       "   boxes only\". Step BEM: make these two files permanent tests once the owner confirms the list of changes.\n")
t = t.replace(old, new)
open(p, "w", encoding="utf-8").write(t)
print("ok")
