# Contract issues and notes: OR, the one review of the door finder round and its fixes (19 Nov 2026)

Written by the fixer of step OR (docs/doors/DESIGN.md DR-6.2, DR-7.7). Six reviewers worked first: R1 the builder, R2 the
API and the staff app, R3 an adversary trying CAD drafting practice on door finder 2's rules, R4 an adversary on its
numbers, robustness and code, R5 the five drawings' plots (v1 beside v2), R6 the staff path walked and timed (DRA-24).
Their probes are in `%TEMP%\wt-or\{R1,r2,R3,R4,R5,R6}`. The fixer checked every finding against the code, re-ran the
reviewers' scripts where they gave one, and fixed what was accepted. Nothing was committed, pushed or deployed. Every
run set `WT_TMP=%TEMP%\wt-or\fix` with `WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` inside it; no server was
started (ports 5776 / 8776 / 4776 / 9776 were not needed); `app/data`, `dist/` and the default cache were not touched.
The contracts O0 changed stay frozen: no contract file, OpenAPI document or generated client was edited.

## 1. The review in plain words

* **What holds.** The builder side does what the design says: a first-finder build is byte for byte today's, every
  door finder 2 effect is gated on the finder, the severity rule follows DR-3.2.1 and the main session's two decisions,
  FID-2 leaves no twin behind, and the failure paths name the finder. The API is sound: who gets door finder 2,
  `_recipe`, `settings_check`, the rescale and `doorFinder` all match the design. The five drawings change, v1 against
  v2, exactly as the documents say. The staff path meets DRA-24 by RA-17's convention, and no screen crashed.
* **What was wrong.** Two problems were serious:
  * door finder 2's rule (a) still widened a framed door on a short front drawn in lines only between two side walls
    (a riser, a cupboard, a WC): a 0.8 m door was read 1.0 - 1.2 m, through both side walls, and cut that wide in 3D
    (R3-1, R4-1);
  * the card's "Set aside the N lines across it" could offer a whole partition drawn as two long lines or one outline,
    and the button then took the partition out of the model (R1-1, R4-2).
* The rest were smaller: rules (c) and (f) taking a servery or a corridor doorway the wrong way, false cards for pocket
  doors drawn open, limits compared with no margin, a slow pair loop, words that sent staff the wrong way, and a few
  places in the staff app where a fix was found by list index, refused by the API after a floor was renamed, or
  remembered the wrong room.
* **What OR did.** 30 of the 32 findings are fixed: 22 as the reviewers proposed, 8 adapted. None was rejected. Two
  are left, with reasons (section 7). Door finder 2 changed, so the whole development gate was run again on a copy: it
  passes as before, with the same three known stress differences and nothing else (section 4).

## 2. Every finding

Severity as the reviewer gave it. "Proved by" names the test or the scripted check that fails without the fix and
passes with it. Builder tests are under `services/builder/tests/`, web tests under `apps/web/test/doors/`.

| Id | Sev. | Decision | What was done | Proved by |
|---|---|---|---|---|
| R1-1 | high | accept | `openings_v2.lines_across` offers only the doorway's own pieces: an open line or polyline whose every point lies within 0.15 m (`ACROSS_RUN`) of the span's ends and within the wall band; a line that runs on, or a closed outline, is the wall itself and is not offered. The card then offers **Add a door here**, which cuts only the doorway. Re-vendored | `test_or_fixes.py::test_lines_across_are_the_doorways_own_pieces` (two 7.6 m lines and one outline give no line; the three-piece partition keeps its two 0.9 m lines); `test_o1_drawings.py::test_lines_across_button` (DRA-10) still passes; R4's `app_detect.py untrimmed` gives `across []` |
| R1-2 | medium | accept | `doors.answered`: a sliding leaf's row (its span is the leaf, parked in its pocket) is answered also by an added opening along the same wall line (3°, both ends within 0.3 m of the span's line) that overlaps the span or ends within 0.3 m of one of its ends | `test_or_fixes.py::test_a_parked_leaf_is_answered_by_the_door_beside_it` (R1's pocket scene, built: card before, answered and gone after) |
| R1-3 | low | accept | as R4-4 (one fix) | as R4-4 |
| R1-4 | low | accept | `doors.added_records` keeps, for each built added opening, the segment as drawn beside the one as built (moved onto the wall's centre line); `answered` takes either | `test_or_fixes.py::test_add_a_door_here_answers_its_card_on_a_thick_wall` (R1's 0.45 m fill, hinge 0.08 m off its face: answered, no card after) |
| R2-1 | medium | adapt | `roomsFixes.panelMemory`: the room panel writes no new memory while the build is stale (the fix keeps the one it has), and never remembers the fix's own name as the room's (a staff name shows as the room's name in the overlay for a room with no drawn name). "It is outdoors" writes no memory while stale. Not taken: the reviewer's "keep the first memory of this file": a memory kept from the first write goes stale when staff's own closings split the room before the re-upload, and the builder then holds the fix back as moved | `review.test.tsx`, "the room-fix memory ..." (rename: no old staff name; stale: no new memory; outdoors while stale: none) |
| R2-2 | medium | adapt | In the staff app, not the API: a floor's new key takes the floor's added openings with it (`settingsEdit.updateFloor`, only when keys stay unique), and **Remove the floor** takes them out (`removeFloor`). The API's refusal of an added opening on no floor stays, as DR-6.2 asks; the web never sends one now. The older fix kinds on a floor that is gone are accepted by the API, as before | `review.test.tsx`, "a floor's key and its added openings" |
| R2-3 | medium | accept | `CheckStep`: a click on an added opening's mark remembers that fix (floor and ends, `addedPick`); the editor finds it again by those, never by the index, and closes when it is gone | `review.test.tsx`, "the added-opening editor keeps its fix" (the reviewer's A, B, C case through the Check step over the mock) |
| R2-4 | low | accept | `addedOpeningOf` takes only an opening whose id is `<floor>-A<nn>` | `review.test.tsx`, "opening fixes and cards" |
| R2-5 | low | accept | `movedCardState`: a fix at the flag's point with no memory left (Keep it here where it lands on no room) counts as kept | `review.test.tsx`, same block |
| R2-6 | low | accept | `doorCardState.canAdd` needs a span of 0.3 - 7.0 m (`addedLengthOk`) | `review.test.tsx`, same block |
| R3-1 | high | adapt | Rule (a), test 5 extended: the opening that leaving the strip out leaves (from where the wall solid stops before the stretch to where it starts after it) must fit the symbol as the stretch must (the radii, or the leaf, + 0.20 m: R3's patch E), **and** it must open into no cross wall's notch (`CARRIED_CROSS` 0.5: wall material outside the faces over the opening's parts beyond the stretch). Patch E alone still widened doors between 50 mm cross walls and in a bay as wide as the leaf (40 of 432 rows of an extended sweep). With R4-1's frame test, all 432 rows give door finder 1's door | the gate (section 4); R3's `check_fix.py` (riser, bays, closet: v1's door) and an extended sweep (`%TEMP%\wt-or\fix\R3\sweep_cand.py`: 432 rows, doors 0.8 / 0.9 m, cross walls 0.05 / 0.10 / 0.15 m, bays from the leaf to +0.30 m, 3 nibs, 4 frame and leaf forms: 0 differ from v1); `test_or_fixes.py::test_a_cupboard_door_keeps_its_width` (in the app) |
| R3-2 | medium | accept | Rule (f): a passage is a recess's mouth only when the space behind it is closed on both sides (wall material along both side lines over `RECESS_SIDE` 0.8 of the clear depth, no other opening on them): R3's patch B | R3's `check_fix.py` (corridor door and window, lobby window and door: v1's passage kept; the 0.60 and 0.84 m recessed entries still lose their mouths); the gate (the three passages (f) removes still go) |
| R3-3 | medium | accept | Rule (c) reads a folded chain only where door finder 1 has no reading of its own: not over a low wall, not with two frame pieces in the gap, not over a screen (R3's patch C plus `screened`) | R3's `check_fix.py` (servery: window over a low wall, as v1); synthetic `bifold` still folding |
| R3-4 | low | accept | (1) the store against a solid wall: removed by R3-1's tests; (2) facing pockets: a parked leaf owns a stretch only when its pocket is closed past the leaf's far end (`PARK_CLOSED` 0.10 m: R3's patch D) | R3's `check_fix.py` (store against the wall, facing pockets: v1's reading) |
| R3-5 | medium | accept | `leaf_rows`: a leaf with an end within 0.15 m (+ half the wall, `PARKED_REACH`) of an end of a found opening on its line, of any kind, is that opening's leaf: no row (R3's patch F) | the pocket door drawn open (line pair and panel) gives no row; half open, still the pocket door (`%TEMP%\wt-or\fix\R3`) |
| R4-1 | high | accept | `CARRIED_FRAME` 0.10 → 0.03 m: door line work at both stretch ends, as Revit's carried lines run frame to frame (the suite's nine strips: 0.00 - 0.01 m) | R4's `closet_widen.py` 8 of 8, `closet_ab.py`, `closet_variants.py` 5 of 5 (the "no notch" fronts too), `cubicles_framed.py`: v1's widths; the gate |
| R4-2 | medium | accept | as R1-1 (one fix) | as R1-1 |
| R4-3 | medium | accept | `detect._extras_of` with `twins`: in a symbol row's `keys` and `across` the keys of the copies geomkit's dedupe left out follow the kept item's, so "Not a door" and "Set aside the N lines across it" reach every copy. The swing and furniture lists keep the kept items (the builder's per-item reading is deduped the same way) | `test_or_fixes.py::test_a_symbol_drawn_twice_is_set_aside_whole` (keys and 4 lines across; Not a door clears the card in one rebuild; the lines across set aside: the door is found) |
| R4-4 | medium | accept | `detect.exact_names`: door finder 2's role table gets the exact layer names with `* ? [` made literal (`[[]`), so 'WALL[1]' is a wall layer and declaring it no longer fails the build. The first finder keeps today's reading (byte-identical, DRA-2) | `test_or_fixes.py::test_a_bracketed_wall_layer` |
| R4-5 | medium | accept | `FOLD_ANGLE` 45 → 40 | R4's `fold45.py`: found in all six placements (was three of six); the gate |
| R4-6 | low | accept | `LEAF_PAIR_MIN`, `LEAF_PAIR_MAX`, `LEAF_LEVEL` compared with `EPS` in door finder 2's own code (rule a's `DoorSymbols` and `owned_by_leaf`, `leaf_rows`); `line_leaves`, door finder 1's code, unchanged | R4's `leaf70.py`: the 70 mm leaf found in all six placements (was four of six) |
| R4-7 | low | adapt | `leaf_rows` pairs lines with one numpy test per line; the door and window lines for `nearOpening` are made once per `extras()` call; the builder's `slow` counts `extras()`' time (`detect.py`). The detector's own `fl.T` is left as it is (its SLOW_FLOOR warning names detection steps) | R4's `speed_leafrows.py`: 2,000 door-role lines 22.9 s → 0.1 - 0.2 s; the gate's speed (1.03 × v1) |
| R4-8 | low | adapt | `leaf_rows`: lines that pair with one another are one leaf (the outer faces give its line): one row with all its keys. Left: the `no-gap` reason on a sliding leaf, which DR-2.8 reserves for chains and `gatelib.check_extras` calls nonconforming (section 7) | R4's `leaf3.py`: one row, keys [4, 5, 6] |
| R5-1 | medium | accept | A door-role row whose span runs along one of the floor's single wall lines (`report.doors_report` → `atLine`, `doors.on_single_line`) stands at a wall: a card with **Add a door here**, its reason "it stands on a wall drawn as a single line" (`out/overlay.py`); an added opening finds such a wall (`added_records`: the wall solid with the single-line strips) and cuts the single-line item | `test_o1_drawings.py::test_house_door_on_a_single_line` (the house's upper door: a check card; added on its span: `upper-A01`, answered, no card, no single part left in the doorway); `test_o1_overlay.py::test_a_symbol_on_a_single_wall_line_gets_a_card` |
| R5-2 | low | adapt | The floor note says why its symbols raised no card (their reasons) and the three answers met on real drawings: set a wall's layer to wall; set a cabinet layer mapped as door to furniture; a symbol cut by the drawing's edge needs nothing; "it" for one symbol. Rows on a single line are cards now (R5-1). Its title is unchanged | `test_o1_overlay.py::test_the_floor_note` |
| R5-3 | low | accept | The stair note: "A stair's space has no door", and "In Orbit, double-click its floor to walk there." (true for a climbable stair and for one kept as lines; neutral at a stair's foot) | `test_o1_overlay.py::test_stair_room_note`, `test_o1_drawings.py::test_bank_stair_note`; `services/api/tests/test_o2_builder.py` updated |
| R5-4 | low | left | The house's open casement sashes are still built as full-height glass fins outside the facade, now over no floor. DR-3.6 left the glass reading untouched on purpose; taking swing items out of it changes the model and needs its own look at the glass doors in glass screens that are swing items too. Recorded in `GAPS.md` section 8 | - |
| R6-1 | medium | accept | Words: STATUS step 4 ("click the two sides of the doorway along the wall"), `addedLengthError` ("Draw it again along the wall, from one side of the doorway to the other"), a hint for Draw a line when it makes a door or a window (`DRAW_OPENING_HINT`), and the builder's "finds no wall" note ("Draw it along the wall ... the line is its width"). Not added: the reviewer's browser check drawing one door each way (the builder did not change; section 7) | `review.test.tsx` (the error, and the hint switching with "The line makes"); `test_o1_overlay.py::test_an_added_opening_that_finds_no_wall` |
| R6-2 | medium | adapt | SR-03's card: its reason now says that line work at the far end of the doorway may close it and what to do; its **Show** takes that far end in (the detector grows a `no-gap` chain's bbox to where the wall solid starts again along its face line, `far_end`: SR-03's joinery, 2.2 m away); its Select reads "Select the door symbol (8 items)". Not made: a button "Select the N lines at its far end", which needs a new `Flag.ref` member: a contract change, reported here, not made (section 7) | `test_o1_overlay.py::test_door_symbol_flags`; `review.test.tsx` (the Select words); SR-03's row bbox [8.165, -0.091, 11.165, 4.344] holds the five joinery lines (y 0.33 - 0.96) |
| R6-3 | low (pre-existing) | left | Check flags that cannot be closed (an opening card after its kind is confirmed, the units card after the units are confirmed, single-line and stair cards) and nothing marking cards seen in the last version. Old behaviour (U-12.2); the opening and units flags are in the old-rule pins, so changing them is a design question for a later round (section 7) | - |
| R6-4 | low | adapt | as R5-2 (one fix) | as R5-2 |
| R6-5 | low | accept | "finds no wall" on an added opening's row only from the last build's own flag for it (`isAddedOpeningUnmatched`, the builder's title, point and box); a door just drawn whose save is on its way shows no note | `review.test.tsx`; `fix-rows.test.ts` (updated on purpose: the note follows the flag) |

**Counts:** 32 findings: 22 accepted, 8 adapted, 0 rejected, 2 left (R5-4, R6-3). Four pairs were one fix each (R1-1 /
R4-2, R1-3 / R4-4, R5-2 / R6-4, and R3-1 / R4-1 together in rule a).

## 3. The staff path's times (DRA-24), as R6 measured them

R6 walked the Check step through the screens (headless Edge on 8776 / 5776), timed it scripted, and estimated a person's
time by RA-17's measure: 20 s per flag looked at, 3 s per click, the rebuild waits, and 60 s to find SR-03's lines. This
was before OR's fixes; none of them adds a flag (the house's upper note becomes a card, one for one).

| Drawing, finder, roles | Flags before (check / info) | Flags after | Check step: scripted / a person | Second version (re-looked) | DRA-24 |
|---|---|---|---|---|---|
| Revit suite, door finder 2, layer 0 wall and declared (suite-b) | 42 / 8 (opening 18, single-line 22, door-symbol 1 = SR-03, units 1) | 18 / 8 (opening 17, units 1); SR-03 found as a 2.225 m door; rooms 16 → 18 | 5.8 min / about 24.3 min (49 flags, 118 clicks, 2 rebuilds, 66 s) | 1.9 min scripted; about 9.0 min if every card is looked at again | met |
| Revit suite, the first finder (suite-c) | 69 / 9 (opening 26, single-line 42, units 1) | 21 (opening 20, units 1); SR-03 not found | 4.6 min / about 37.4 min (83 flags, 179 clicks; 28.7 min counting rooms flags only, as RA-17 did) | about 10.3 min | (comparison) |
| House, fixture roles set by hand (house-a) | 53 / 40 | 51; grey-furniture 27 → 11 | 3.8 min / about 24.3 min | 4.0 min scripted; 20.9 min if the 51 unchanged cards are looked at again | met |
| House, the Layers step's suggestion kept (house-s) | 54 / 38 (2 door-symbol cards on kitchen-cabinet arcs; notes of 6 and of 1) | 50; "Not a door" on both cards cleared them in one rebuild (DRA-9 on a real drawing) | 3.3 min / about 24.5 min | 2.6 min scripted; 21.0 min if re-looked | met |

* The round saves about 13 minutes of a person's time on the suite (24.3 against 37.4 min).
* With setup, a person's whole first version is about 29 - 31 min on the suite and 30 - 35 min on the house.
* Save says "18 flags left to check (of 26)" on the suite and 50 - 51 on the house: those flags have no closing answer
  (R6-3, left), so a second version shows them all again; re-looked, the house's second version takes about 21 min,
  over DRA-24's 15 min. By RA-17's convention (no re-looking) DRA-24 is met for both drawings and both versions.
* DRA-8's bars held through the screens; no crash, page error or dialog in any run.

## 4. Door finder 2: what changed, and the gate run again

`detector/openings_v2.py` changed only where a rule was wrong (R3-1, R3-2, R3-3, R3-4, R4-1, R4-5, R4-6) and in
`extras()` (R1-1, R3-5, R4-7, R4-8, R6-2). The new limits are named constants with their measured ranges: `CARRIED_CROSS`
0.5 and `PARK_CLOSED` 0.10 (rule a), `RECESS_SIDE` 0.8 (rule f), in `RULE_CONSTANTS` (50 now); `CARRIED_FRAME` 0.10 →
0.03 and `FOLD_ANGLE` 45 → 40; `ACROSS_RUN` 0.15 and `PARKED_REACH` 0.15 for `extras()`. The module text says what OR
changed. Measured on the development runs before landing:

* every record of the nine runs equal to drop 1's at 1 mm (all fields); the `extras()` rows equal but three, as meant:
  the house's upper row loses `across` [7378] (a 2.60 m single line, R1-1), and SR-03's row (suite, both mappings with
  layer 0 as wall) gets the bbox [8.165, -0.091, 11.165, 4.344] (R6-2);
* rule (a)'s new tests have room on all nine real strips: the opening is 0.10 - 0.15 m under its cap, the parts beyond
  the stretch (0.05 m frame slots) have no wall material outside the faces, and door line work stands 0.00 - 0.01 m from
  the stretch ends.

**The gate, with the tools of `%TEMP%\wt-od\tools` unchanged, on a copy** (`%TEMP%\wt-or\fix\det`; commands as GATE.md
section 2; records in `%TEMP%\wt-or\fix\gate`):

| Part | Result |
|---|---|
| `run_gate.py` with `tools/gate_exceptions.json` | **PASS**: 30 changes, all 30 on the list (21 entries, all used); bounds older 139/143 (7), tower 54/54 (4), suite first-run 15/16 (6), declared 15/16 (1), the owner's roles 7/16 (2); extras rows conform, pure, the no-gap search lists SR-03 and nothing else; script mode on 9 mappings; speed 1.03 × v1 over all runs (two noisy ratios timed again: 1.10 and 1.22) |
| `synthetic.py` | **19 of 19** |
| `stress.py` (8 workers, 16.8 min) | **as before**: 34 of 37 blocking variants pass; the three that fail are DR-7.3's three known differences (the declared suite's bay window under cjit-1mm-3 and ijit-1mm-4, SR-02 under ijit-1mm-5); each rule alone moves nothing v1 does not on its 13 variants; the table of moves per variant and the list of v2-only moves are identical to OD's gate run, line for line (ids aside) |

The stress run was of the file before its module text was brought up to date (sha1 `89eddbd10c8e`); the landed file
(`0b9b7f77f77a`, 203,866 bytes) differs from it only in that text (checked: the same code, its AST without the module
docstring; the undone text gives `89eddbd10c8e` again), and `run_gate.py` and `synthetic.py` were run again on it: PASS
and 19 of 19.

**Landed:** `detector/openings_v2.py` and `app/services/builder/walkthrough_builder/vendor/openings_v2.py`, byte for byte
(sha1 `0b9b7f77f77add1ec66ec8ab43f0345ce94f191d`); its `vendor/VENDOR.json` row (sha1, bytes). `detector/output_v2/` made
again in script mode on the eight mappings (from `detector/`, `OPENINGS_DATA` the gate's data folder): each output equals
the gate's own script-mode run of the same mapping in everything but the `mapping` field. What moved there: the three
extras rows above (`sukhumvit_openings.json`, `suite_revit_openings.json`, `suite_revit_first_run_openings.json`) and the
logs' timings. `tools/doors/make-door-dxf.py`'s `folded` row has the grown bbox (`[3.7039, 1.3, 6.7039, 6.3598]`), so its
manifest's measured figures hold again (O0's probe: 28 records, 3 rows field by field, 6 swing-item lists, 5 fixes,
no problem).

## 5. Files changed

| File | Change | For |
|---|---|---|
| `detector/openings_v2.py`, `B/vendor/openings_v2.py`, `B/vendor/VENDOR.json`, `detector/output_v2/**` | section 4 | R1-1, R3-1 .. R3-5, R4-1, R4-5 .. R4-8, R6-2 |
| `B/build/doors.py` | `answered` (as drawn and as built; parked leaves), `added_records` (single-line walls), `on_single_line`, `sheet_lines` | R1-2, R1-4, R5-1 |
| `B/build/report.py`, `B/build/__init__.py` | the rows' `atLine` from the floor's single wall lines | R5-1 |
| `B/build/detect.py` | `exact_names`, `twins`, `slow` with extras | R4-4, R4-3, R4-7 |
| `B/out/overlay.py` | `_at_wall` (cards for rows on a single line), the folded no-gap reason, the floor note's detail, the stair note, the added opening's "finds no wall" words | R5-1, R6-2, R5-2, R5-3, R6-1 |
| `W/build/roomsFixes.ts` | `panelMemory`, `outdoorsFix(.., stale)`, `addedOpeningOf` (`-A<nn>`), `isAddedOpeningUnmatched` and the row note, `canAdd` (length), `movedCardState` (kept with no memory) | R2-1, R2-4, R6-5, R2-6, R2-5 |
| `W/build/RoomsPanels.tsx`, `W/build/CheckStep.tsx`, `W/build/settingsEdit.ts`, `W/build/FlagList.tsx` | the panel's memory; the editor by fix and the hint and error words; floors take their added openings; the Select words | R2-1, R2-3, R6-1, R2-2, R6-2 |
| `docs/STATUS.md`, `docs/doors/GAPS.md` | the words staff read (steps 3 - 5), the house's card, the stair note, the fins left, DRA-24 | R6-1, R6-2, R5-1, R5-3, R5-4 |
| `tools/doors/make-door-dxf.py` | the folded row's bbox | R6-2 |
| New tests: `services/builder/tests/test_or_fixes.py` (6), `apps/web/test/doors/review.test.tsx` (10) | | |
| Tests updated on purpose (the round's own, not guards) | `test_o1_overlay.py` (the four changed sentences; one new test), `test_o1_drawings.py` (the stair note's words; the house with the door added on the single line, one new test), `services/api/tests/test_o2_builder.py` (the stair note's words), `apps/web/test/doors/fix-rows.test.ts` (the note follows the builder's flag), `test_o_doors_golden.py` (PINS: the house's upper row) | |

No guard was edited: the old-rule pins (`test_r_old_rule.py`, `old-rule.sha1.json`), the walk-parity golden, the rooms
golden, the v1 oracle (`test_u3_detect.py`), `test_vendor.py`, `test_contracts.py`, the reference checks.

## 6. Checks run (19 Nov 2026), with their counts

| Check | Result |
|---|---|
| The detector gate on the candidate and the landed file | section 4: PASS, 19 of 19, stress as before |
| The reviewers' scenes on the landed file (`%TEMP%\wt-or\fix\R3`, `R4`) | R3's `check_fix.py`: 34 scenes as expected, 0 differ (R3's 15 back to door finder 1 or keeping door finder 2's gains, the 19 synthetic ones as door finder 2); the extended closet sweep 432 of 432 rows door finder 1's door; R4's `closet_widen.py` 8 of 8, `closet_ab.py`, `closet_variants.py` 5 of 5 and `cubicles_framed.py` as door finder 1; `fold45.py` 12 of 12 found; `leaf70.py` 12 of 12 found; `leaf3.py` one row; `speed_leafrows.py` 0.0 / 0.1 / 0.2 s at 500 / 1,000 / 2,000 lines (was 0.5 / 2.9 / 22.9 s); `app_detect.py` (untrimmed, duplicate, bracket, closet) as fixed; R3's pocket door drawn open (line pair, panel): no row, half open still a pocket door |
| O0's door-drawing probe on `make-door-dxf.py all` | 28 records, 3 rows, 6 swing-item lists, 5 fixes: no problem |
| Builder: `test_vendor`, `test_o1_overlay`, `test_o1_added`, `test_o1_network` | 44 passed |
| Builder: `test_o1_detect` (DRA-6, the oracle on the re-made `output_v2`) and the v1 oracle `test_u3_detect` | 24 passed |
| Builder: `test_o1_drawings` (heavy) | 8 passed |
| Builder: `test_or_fixes` | 6 passed |
| Builder: `test_o1_settings` (DRA-2, heavy), `test_o1_rooms`, `test_r3_overlay`, `test_r3_outputs_unit`, `test_u4_overlay_diff`, `test_r_old_rule` (guard), `test_contracts`, `test_r_tracer`, `test_u3_outputs`, `test_r3_outputs` | 145 passed |
| The doors golden `test_o_doors_golden.py` (`WT_ACCEPTANCE=1`) | recorded with `WT_RECORD_DOORS_GOLDEN=1`: no file of the five builds moved (model, stages, top view, Max script, CSV); one row moved, the house's upper floor, door-symbol cards 0 / 1 → 1 / 0 (R5-1: its door on a one-line partition is a card now, not the floor note). PINS updated with the reason; run again: 16 passed (the two-process builds the same bytes and rows) |
| The rooms golden `test_r_rooms_golden.py` (guard, `WT_ACCEPTANCE=1`: the five first-finder builds pinned, each built again in two child processes) | 17 passed, unedited |
| The house built whole with the Layers step's suggested roles (R6's house-s; `%TEMP%\wt-or\fix\probe_house_suggested.py`) | API checks pass; door-symbol cards ground 2 / 1 (the two cabinet-arc cards and the note of six, as before), upper 1 / 0 (the door on the single line; 0 / 1 before): DRA-8's bars (at most 2 / at most 1 check) hold |
| API: `test_o2_builder.py` with the real worker (`WT_INTEGRATION=1`): the bank as a new draft, door finder 2 | 1 passed (the model `BANK_NEW_RULE_SHA1`; the stair note in OR's words) |
| `npm run typecheck` (five tsconfigs) | 0 errors |
| Web: `vitest --project web test/doors test/build test/rooms test/plan test/upload` | 42 files, 404 passed (the doors' 11 files 101, OR's `review.test.tsx` among them) |
| Hygiene | no `__pycache__` or `.pytest_cache` under `app/` (outside the venvs and `node_modules`); `git status` outside `app/` lists `detector/openings_v2.py`, `detector/output_v2/**` and the two `.claude/handoff` notes of before |

Not run, by the brief (not the whole suites): the browser specs, the acceptance runner and the full unit, builder and
API suites. No browser spec reads a word OR changed (checked by search), and the real-worker arm of `doors.spec.ts`
builds `make-door-dxf.py fill`, whose card and door are unchanged.

## 7. What is left

* **R5-4, the casement fins** (GAPS.md section 8): a model change of its own, for a later round.
* **R6-3, check flags with no closing answer** (pre-existing, U-12.2): an opening card stays after its kind is
  confirmed, the units card after the units are confirmed, and single-line, stair and room-open cards have no "checked"
  answer; a second version shows them all again. It needs a design (what "checked" is, and where it is kept), and the
  opening and units flags are in the old-rule pins. It is the reason a re-looked second version of the house takes about
  21 min against DRA-24's 15.
* **R6-2's button "Select the N lines at its far end"** would need a new `Flag.ref` member (the far end's lines): a
  contract change, so it is reported and not made. Staff use Show (which now takes those lines in) and the plan.
* **R4-8's `no-gap` on a sliding leaf**: DR-2.8 reserves `no-gap` for folded chains and the gate's own row check calls a
  sliding leaf's `no-gap` nonconforming; door finder 2 has written it since drop 1 (no development floor has such a row,
  so the gate never saw one). DR-2.8 and `gatelib.check_extras` should be settled together (the tools were not changed:
  OR re-ran the gate as it was).
* **The design text**: DR-2.1's tests 3 and 5, DR-2.3's 45°, DR-2.6, and DR-2.8's `across` and `bbox` now read as section
  4 says; DESIGN.md is the main session's and `detector/README.md`'s door finder 2 section is OD's: both still describe
  drop 1's rules in those places. Neither was edited here.
* **The reviewers' scenes** (R3's riser, closets, corridor, lobby, servery; R4's cupboard fronts, 45° bi-fold, 70 mm
  leaf, three-line leaf) are not in the gate's `synthetic.py`: the gate tools were run unchanged. Their scripts stay in
  `%TEMP%\wt-or\R3` and `R4`; two of the cases are app tests now (`test_or_fixes.py`).
* **A residual of rule (a)**: a front drawn in lines only whose door's jambs stand within 0.03 m of the side walls
  and whose side walls' lines run through the front (no notch) can still be read up to 0.06 m wide. No reviewer's scene
  reaches it.
* **R6-1's browser check** (one door drawn along a wall and one across it, real worker) was not added; the builder's
  reading did not change, only the words.
* **O2's note on the floor box's pad** (OI.md section 6): a units change can push a pad out of range and the next save is
  refused. Old behaviour, not this round's; left.

## 8. After the delta check (19 Nov)

A delta check of OR's fixes (`%TEMP%\wt-or\delta`) found three problems in them. All three are fixed; sections 1 - 7
stand as written. Every run set `WT_TMP=%TEMP%\wt-or\fix2` with `WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR`
inside it; no server was started; no contract, OpenAPI document, generated client or guard was edited; nothing was
committed.

* **D-1 (medium; R2-2's fix).** `updateFloor` took a key another floor had (a typo, or two keys swapped) and left the
  floor's added openings where they were; put right, the key moved and they stayed on a key no floor had, so the API
  refused every later save and no screen listed them.
  * Done: `settingsEdit.updateFloor` refuses a key another floor has (the settings come back unchanged, so nothing is
    sent), and the Floors step's Key field says which floor has it: "L1 is used by Floor 1 (Ground): this floor keeps the
    key L10" (`keyUsedText`). So the move always applies. Settings of before with two floors on one key: a new key for
    one leaves the added openings on the key the other keeps.
  * The safety net: `doorsIssues` names an added opening on a key no floor has ("a door added by hand at (x, y) – (x, y)
    is on L10, which no floor has: remove it, or give its floor the key L10 again") with its Remove (`Issue.remove`), and
    the Floors step lists it among its issues with a Remove button.
  * Tests: `review.test.tsx`, "a key another floor has (D-1)": the clash then put right (the probe's typo), the swap
    through a clash (refused; by way of a free key each floor keeps its doors), two floors on one key, the issue and its
    Remove, and the Floors step over the mock (the Key field's words, nothing sent; the refused saves go through after
    Remove). R2-2's pin changed on purpose: the clash is refused now. The delta reviewer's `floors.probe.ts` on the fixed
    code: its typo case leaves no orphan (it pinned `['L10']`), and the swap keeps every door on its own floor.
* **D-2 (medium; R2-1's fix).** No new room-fix memory while the build was stale: any saved fix makes it stale, a room
  named a moment ago too, so nearly every room fix and "It is outdoors" was written with no `of`, and L was off.
  * Done: `roomsFixes.roomsMayMove`: while the settings differ from the last build's, a change of this floor that the
    last build does not show yet and that can move its rooms: a closing line drawn or a closing taken out, an item set
    aside or put back, an outline edge accepted as a wall or glass, a door or window added by hand, changed or removed.
    A fix the last build reported unmatched does not count, nor do room and stair fixes. `panelMemory` and `outdoorsFix`
    skip the memory only then (the fix keeps the one it has); the Check step works it out once, from the floor's flags,
    for the room panel and the card. The settings differ from the last build's when it is stale, and also while a
    change is not saved yet: in the second before a closing's save comes back, `stale` is still false (found while
    fixing; the same gap was in R2-1's rule). Not seen, as the last build shows neither: "the floor runs past it" ticked
    on an item set aside before, and a closing taken out whose fix was then removed. Keep it here and Move it to are
    unchanged.
  * Tests: `review.test.tsx`, "a change that can move the floor's rooms (D-2)": each kind (drawn, shown by the last
    build, reported unmatched, removed or put back since; made on another file; only while stale; another floor's), and
    the Check step over the mock: KITCHEN then LIVING named before a Rebuild and "It is outdoors" on the garage all carry
    `of`; after a closing line, the garage's fix made again has none and the kitchen renamed keeps its own; a room named
    while the closing's save is held (the build not stale yet) has none. The pin `panelMemory(null, ground, shown, true)`
    changed on purpose: its `true` meant "stale" and is now roomsMayMove's answer (stale with only a room fix saved: the
    room's memory; with a closing waiting: none).
* **D-3 (low; R2-6's fix).** The card's words named "add a door here" for spans the web does not offer it on.
  * Done: `out/overlay.py` names it only for 0.3 - 7.0 m between the span's ends, with the API's half-millimetre slack
    (`ADDED_MIN`, `ADDED_MAX`, `ADDED_TOL`, as `settings_check`'s MIN_ADDED, MAX_ADDED, ADDED_TOL). The card, its `ref`
    and its other words are as before.
  * Tests: `test_o1_overlay.py::test_door_symbol_flags`: a 0.28 m row (a card, its words without "add a door here"; with
    lines across, only those), and spans of 0.2994, 0.2996, 0.3, 7.0, 7.0004, 7.0006 and 7.2 m.

Each new test was seen failing with the old rule put back for a moment (D-1: three tests; D-2: the Check step test,
where LIVING and the garage got no `of`, and, with `stale` alone, the held save, where the room got the last build's
memory; D-3: the 0.28 m row); each file was then restored byte for byte.

**Files:** `W/build/settingsEdit.ts`, `W/build/FloorsStep.tsx` (D-1); `W/build/roomsFixes.ts`, `W/build/RoomsPanels.tsx`,
`W/build/CheckStep.tsx` (D-2); `B/out/overlay.py` (D-3); tests `apps/web/test/doors/review.test.tsx` (10 tests → 22) and
`services/builder/tests/test_o1_overlay.py`.

| Check (19 Nov) | Result |
|---|---|
| `npm run typecheck` (five tsconfigs) | 0 errors |
| Web: `vitest --project web test/doors test/build test/rooms test/plan test/upload` | 42 files, 416 passed (the doors' 11 files 113, `review.test.tsx` 22) |
| Builder: `test_o1_overlay`, `test_or_fixes`, `test_o1_added` | 24 passed |
| Builder: `test_o1_drawings` (heavy) | 8 passed |
| The doors golden `test_o_doors_golden.py` (`WT_ACCEPTANCE=1`) | 16 passed; not recorded again: no pinned output moved (D-3 changes only a card's words, which the golden does not pin) |
| Hygiene | no `__pycache__` or `.pytest_cache` under `app/` (outside the venvs and `node_modules`); the main session's documents untouched |
