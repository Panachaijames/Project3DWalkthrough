p = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\memory\walkthrough-box-editing-round.md"
t = open(p, encoding="utf-8").read()
anchor = "**Why:** the owner moves between chats"
add = ("- **FIRST REAL 3ds MAX RUN, 8 Dec ~14:15-14:30:** the owner put two Send files in `cad_test/src/`\n"
       "  (`bank-sampeng_v2_send_20261208-1414.json`, `...-1427.json`; copies in `.claude/scratch/bem/in/`). 3ds Max 2025\n"
       "  (maxVersion 27000), valid JSON, 185 built / 184 rows, point + marks OK (the mark comes back as a string: R3-9 not\n"
       "  needed). The reader (test store, bank v2, same model sha1) reads both: 7 moved, 3 turned, 1 deleted (L2-seat-018),\n"
       "  1 follows (L2-phone-005 stays), no notes; it matches the raw numbers (script `.claude/scratch/bem/delta.py`).\n"
       "  Untried: copies/keys, new boxes, resize/scale, other floor, reopen, boxes-only, Listener text. NEXT for BEM: the\n"
       "  owner confirms the changes made, then a small Sonnet order turns the two files into `test_the_3d_teams_file`.\n\n")
assert anchor in t
t = t.replace(anchor, add + anchor)
open(p, "w", encoding="utf-8").write(t)
print("ok")
