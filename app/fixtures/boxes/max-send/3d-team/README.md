# The 3D team's own Send files (BEA-18, step BEM)

Files written by the Send to walkthrough button in real 3ds Max 2025 (maxVersion 27000), byte for byte as the team sent
them, each with a `.expect.json` of the counts the reader gives. `services/api/tests/test_be_max_send.py::
test_the_3d_teams_file` reads every one on bank-sampeng v2 and checks those counts.

| File | When | What it covers |
|---|---|---|
| `2026-12-08-1414-built-then-changed.json` | 8 Dec 14:14 | Build, then moves, turns and one delete on Level 2 (no copies, new boxes, resizes or floor moves yet) |
| `2026-12-08-1427-after-saving.json` | 8 Dec 14:28 | The same scene saved as `test sampeng.max` and sent again: the same rows |

Still to come from the team (docs/boxes/FOR_3D_TEAM.md steps 3-7): copies, new boxes, resizing with the Modify panel and
the Scale tool, a box moved to the other floor, reopening the scene, "Furniture boxes only".
