# WO-4 notes (F6 real turns)

## Step A: the pin of today's behaviour (OLD code, before any change)
Record on model `tiny` (cases file): L1-table-002 (drawn x 6, y 1, w 1.2, d 0.6, rot 90, offset (10,-5)) with
place {x:16,y:-4,rot:0,w:1.2,d:0.6} (what "Turn +90" stored: 180 folded to 0). Computer L1-computer-002 drawn x 6 y 1.2 w .5 d .2 rot 90.
Python effective() and TS derive() agree:
- L1-table-002: x 6, y 1, w 1.2, d 0.6, rot 0, placed true
- L1-computer-002: x 6.2, y 1.0, w 0.5, d 0.2, rot 0, on L1-table-002, follows L1-table-002
After the change: computer x/y/w/d identical, rot 0 (mod 180).
Files: scratch/fx/wo4/pin_py.py, pin_ts_out.txt

## Facts found
- Case file is packages/viewer/test/fixtures/furniture/effective.cases.json (not fixtures/boxes). Only model `tiny`.
- Model builder (vendor/furniture_kit.py:finish) already folds model rot to [0,180)/[0,90) at 0.01.
- Writers: only the derived writers (TS effectiveCsv, py derived_csv_text, max_edits.box_line) can see a place; plain writers (logic.ts furnitureCsv, furniture_csv.csv_text) take model pieces only.
- Fold in the writers only for pieces with placed/follows/added flags (unedited keep model rot byte for byte).
- Nothing validates rot >= 180 (models.py PiecePlace only has a description; step H).

## Progress log
- Step B done: scripts add_cases.py (applied; orig copy effective.cases.orig.json), 6 new cases + model `turned` (cases 56 -> 62). Before the change both languages fail the same 5 (pin case old-folded-record-derives-as-before passes both before/after): turn-plus-90-twice..., normalise-wraps..., place-equal-to-model-but-turned-180-is-kept, place-equal-modulo-360-..., square-box-keeps-its-turn. R3/R4/R10/about texts updated.
- Decision: derived writers fold only pieces with flags placed/follows/added; plain writers (logic.ts furnitureCsv ~144, furniture_csv.csv_text ~82) get NO fold (model pieces only; builder already folds; goldens safe).
- Existing cases that pin the fold (expect to change): place-normalised (plant square rot 100 -> 100 not 10), place-equal-to-model-is-none (seat 180, plant 90 now kept). Others by running.
- Step C+D code done (effective.ts, furniture_edits.py, mock-api/edits.ts equalPlaces, logic.ts effectiveCsv, furniture_csv derived, max_edits box_line). Old cases edited: place-normalised (plant 10->100), added-places-normalised (plant-901 10->100), place-equal-to-model-is-none (inputs 180->360.004 / 90->360, expectation unchanged).
- G: updated edit.test.ts (seat swap rot 0->180), select.test.ts (turn test 135->315; new card test Turn+90 twice), effective.test.ts (normalise/same/fold), test_be_effective.py (test_normalise rows, new same_place test). card.ts label 0-179 -> 0-359. furniture unit tests 293 pass.
- DONE 8 Dec: all checks green (py 8 files, viewer furniture 293, web 4 files 80, typecheck), FX.md WO-4 section written. Edges: follower place equal only mod 180; mini square rot 90; carried_by in max_send; fake-furniture.ts still folds (request).
