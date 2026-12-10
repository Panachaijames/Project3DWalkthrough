# Handoff - 2026-12-08_1716 (antigravity)

## Resume
`cd c:\Users\DWP2\Desktop\Project walkthrough` — branch `first-version-rest`, working tree clean (only untracked: `.claude/`, the owner's `app/data/projects/test2/`, and the two real Send files in `cad_test/src/`). Nothing is running. Read first, in this order:
1. `app/docs/FOCUS-AND-RISKS.md` — the current plan: focus order, faults, risk spots, work orders.
2. Memory files `walkthrough-fable-plans-sonnet-codes.md`, `walkthrough-first-version-rest.md`, `walkthrough-batch-then-test.md`, `walkthrough-box-editing-round.md`.
3. `app/docs/fv/FV-DESIGN.md` (FV-14 = the owner's answers and decisions) when the next work starts.

**Do not start anything large.** Wait for the owner's go.

## Who and how (the owner's standing rules)
- Owner: panachai.t (they/them). Plain, short answers; a one-line status every 10–15 min while background work runs.
- **Never deploy, publish or release.** Never push (the owner pushes). Never write `app/data`. Never use ports 5710 / 8710 (the owner's running `npm run dev`). No installs without the owner's approval.
- **New on 8 Dec: the planner plans, Sonnet codes.** The session model writes the focus, the risks and small work orders (files, cause, fix, test, checks). Sonnet agents (`Agent`, `model: "sonnet"`) write the code, failing test first, quick targeted checks only. The planner reads each diff, then commits. **No big automatic workflow without the owner's go.**
- **Test once, review once, at the very end of a batch.** No second review of fixes, no critic panels. Keep the plan's order.
- Keep in sync: `walkthrough_app_plan.md` (CRLF: patch by script), the product doc (Claude Docs id `6fffa58f-dda3-433e-98ce-d6c3bf397385`, body node `188d8a0a-a75e`, rev 110), memory.
- Windows empties `%TEMP%` after some days: lasting notes go to `PROJECT/.claude/scratch/` (tools in `.claude/scratch/tools/`).

## Where things stand
- **`main` = 3e8ff3b** (box editing + 3ds Max round trip merged 8 Dec; not pushed).
- **`first-version-rest`** (from main), commits today:
  - 811fc7f the FV design + pypdf 6.14.2 pinned in the builder venv (owner approved; 20 pins, `check:pins` ok)
  - eaa045e / 06f89e1 plan updates (totals 1,237 / 1,442 / 1,872 h)
  - dc7b9bc `FOCUS-AND-RISKS.md`
  - 24642b5 WO-1..3: faults F1–F5 fixed (Max file reader, staff page line, box card)
  - 7e5e62c WO-4: F6 fixed (a place keeps its real turn in [0, 360); writers fold; 62 shared cases)
  - 6ac8785 the 3D team's pack folder now holds the final test list
  - b504eb0 the first real 3ds Max run recorded
- Record of the fixes: `app/docs/contract-issues/FX.md`. Only targeted checks were run; **no full run and no review yet** for this batch (they must also cover commit 695a4d1, the box editing review's fixes).
- The big build workflow `wf_093e6d81-04e` was **stopped by the owner** during its first step, before any change. Do not resume it.

## The first real 3ds Max run (8 Dec, ~14:15–14:30)
- The owner put two Send files in `cad_test/src/` (`bank-sampeng_v2_send_20261208-1414.json`, `...-1427.json`); copies in `.claude/scratch/bem/in/`. They are untracked; they are the owner's.
- 3ds Max 2025, valid JSON, 185 built / 184 rows, point and marks fine.
- The API's reader (test store, bank v2) reads both with no note: 6 moved, 2 sofas turned 30° / 40°, table 001 moved + turned 90°, chair L2-seat-018 deleted, phone 005 stays. It matches the raw numbers (`.claude/scratch/bem/delta.py`, `t/test_real.py`).
- **Asked the owner, not answered yet:** does that list match what was done in Max? If yes → a small Sonnet order turns the two files into `test_the_3d_teams_file` (step BEM; the test is skipped today and fails on purpose under `WT_INTEGRATION=1`).
- Not tried in Max yet: copies, new boxes, resize / Scale, a box to the other floor, reopen + Send, "Furniture boxes only", the Listener text.

## Open items
- **F7** (second Send after the point was remade: no warning): for BEM; the fix is in the frozen button file `max_send_block.py`. `test_h3_f7_...` is a strict xfail: remove the mark when fixed.
- Traps T5 / T6 in `FOCUS-AND-RISKS.md`: the place rule lives in five copies; the reader's `carried_by` may land a box half a turn off (check with real files); description texts still say [0, 180) (next scaffold step).
- BER's rule changes still to fold into `app/docs/boxes/BE-DESIGN.md` (documentation only).
- Optional and unanswered since 19 Nov: remove the bank north-stair info note.

## Waiting on the owner
1. Confirm the list of changes in the two Send files (above).
2. **Go / no go for the next work order**: the FV scaffold (the one contract change, FV-8), then real furniture models (FV-2), about 6–8 Sonnet jobs, in `FOCUS-AND-RISKS.md` Part 1's order (models → wall colours + saved views → sun + finishes → layered PDF → light fittings last). I promised to show the work order before starting.
3. Run `npm run build:offline:template` in `app/`, then restart the app (offline downloads answer 503 until then, on purpose).
4. The rest of the Max test list from the 3D team, if they have 20 minutes; later, 10–20 real furniture models (that note is not written yet).

## Suggested first step tomorrow
Ask the owner for items 1 and 2. If the list is confirmed, write the small BEM work order for Sonnet; if they say go, write the FV0 scaffold work order from `FV-DESIGN.md` FV-8 and show it first.
