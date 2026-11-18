# Door finder 2: the development gate (step OD, 17 Nov 2026)

Every figure here is a **development figure**: the eight floors are the floors the rules were shaped on. None of it is
the held-out result; the held-out test is a sixth drawing (DR-7.9). "Checked" marks what I ran and read off the output;
"inferred" marks a reading I did not run.

## 1. Verdict

| Part of the gate (DR-7.3) | Result |
|---|---|
| Records: every change v1 → v2 at 1 mm, every field, every kind, on the written list | **PASS**: 30 changes, all 30 on DR-7.3's list (21 entries, all used) |
| Bounds (older, tower, suite under three role sets) | **PASS**: all five at the design's bound exactly |
| `extras()` rows as DR-2.8, pure, the no-gap search (C1-9) | **PASS** |
| Interface (DR-2.8), `ValueError` input checks, script mode, determinism | **PASS** |
| Speed: at most 1.5 × v1 per drawing | **PASS**: worst drawing 1.22 × (the suite, first-run mapping) |
| Synthetic gate set (DR-7.4) | **PASS**: 19 of 19 scenes |
| Stress (DR-7.5), per rule | **PASS**: no rule alone moves anything v1 does not, on any of the 13 variants |
| Stress (DR-7.5), merged | **FAIL**: 34 of 37 blocking variants pass; 3 fail, all on the suite with layer 0 declared (section 6) |
| Sweep of every rule constant (DR-7.5) | information, not pass or fail: section 8 |

**So the gate does not pass (`passed=false`).** With all six rules on and layer 0 declared, v2 moves two things that v1
does not move under the same variant. The optional bay window at (12.93, 11.82) jumps 0.29 m under two of the ten 1 mm
jitters. SR-02's pocket door is lost under one. Both causes are limits of v1's own code (a strip pairing test and a
bay-window section filter) that rule (e)'s designed change of the wall solid exposes on the declared suite. They cannot be
fixed in a rule's logic or a constant: the fix belongs in code v2 shares with v1, which DR-2.0 keeps as v1's. Section 6.3
says exactly what and why, and what would settle it. Everything else passes, including the per-rule stress.

## 2. What was tested, and how

- **v1**: `detector/openings.py`, sha1 `14a570251f6d` (unchanged).
- **v2**: `C:/Users/DWP2/AppData/Local/Temp/wt-od/v2/openings_v2.py`, sha1 **`71f71477fed1`** (the implementer's
  `8fcd535ef059` with my fixes, section 10), with byte copies of `geomkit.py` (`6d4f8178794e`) and `tools/prims.py`
  (`0e5566a0cf5b`) beside it. Every run below is of this file, all six rules on unless a line says otherwise.
- **Inputs**: `C:/Users/DWP2/AppData/Local/Temp/wt-od/data`, made by the tools' `prepare_data.py` (17 Nov 13:45): the
  six reference caches (checked against the reference manifest), the suite's cache, the six older mappings, the suite's
  first-run mapping, its declared copy (`"wallsWithFurniture": ["0"]`) and the owner's roles (layer 0 = other, derived
  with the app's `roles.py`), the three keys and `score.py` (unchanged). Every file's sha1 is in `gate.json` (`inputs`).
- **The written list**: `C:/Users/DWP2/AppData/Local/Temp/wt-od/tools/gate_exceptions.json`, 21 entries, exactly
  DR-7.3's list (section 10.3).
- **Commands** (from `C:/Users/DWP2/AppData/Local/Temp/wt-od`, `PYTHONIOENCODING=utf-8`, system Python 3.14 with `-B`;
  `P` = the project folder):
  1. `python -B tools/run_gate.py --v1 "$P/detector/openings.py" --v2 v2/openings_v2.py --data data --out gate --exceptions tools/gate_exceptions.json`
     (80.6 s; exit 0) -> `gate/gate.txt`, `gate/gate.json`, the records in `gate/v1/`, `gate/v2/`, the script-mode
     files in `gate/script/`.
  2. `python -B tools/synthetic.py --v1 "$P/detector/openings.py" --v2 v2/openings_v2.py --out gate/synthetic` (1.2 s;
     exit 0).
  3. `python -B tools/stress.py --v1 "$P/detector/openings.py" --v2 v2/openings_v2.py --data data --out gate/stress --workers 8 --budget-min 60`
     (12.1 min; exit 1, the three failures of section 6).
  4. `python -B tools/sweep.py --v2 v2/openings_v2.py --data data --out gate/sweep --workers 8 --budget-min 120`
     (23.5 min; exit 0).
- The gate (1) ran alone on the machine (nothing else running but the owner's API on 8710 and the MCP servers), so its
  times are fair; stress and sweep ran after it.

## 3. Figures per set, v1 beside v2 (checked: `gate/gate.txt`)

| Set | v1 right | v1 extras | v2 right | v2 extras | DR-7.3's bound |
|---|---|---|---|---|---|
| Older (Sukhumvit ground and upper, presidential, bank L1 and L2) | 139/143 | 8 | **139/143** | **7** | ≥ 139, ≤ 7 |
| Tower (L29, L30) | 54/54 | 6 | **54/54** | **4** | 54, ≤ 4 |
| Suite, first-run mapping (layer 0 = wall) | 7/16 | 8 | **15/16** | **6** | ≥ 15, ≤ 6 |
| Suite, layer 0 declared (wall with furniture) | 7/16 | 8 | **15/16** | **1** | ≥ 15, ≤ 1 |
| Suite, the owner's roles (layer 0 = other) | 5/16 | 2 | **7/16** | **2** | ≥ 7, ≤ 2 |

v1 reproduced its own baseline on every set (the inputs are right). Per floor, what moved:

- Sukhumvit ground: missed GE-17 and wrong GW-19 in both; extras 1 → 0 (ground-030 goes).
- Tower L29: extras 2 → 1; L30: extras 4 → 3 (L29-020 and L30-028 go).
- Suite, first-run: v1 misses SR-01, 02, 03, 04, 08, 11, 15, 16 and has SR-10 wrong; v2 misses SR-03 only.
- Suite, declared: the same, extras 8 → 1.
- Suite, the owner's roles: v1 misses SR-01, 02, 03, 04, 08, 11, 12, 15, 16, wrong SR-05, SR-07; v2 finds SR-15 and
  SR-16, the rest as v1 (the doors stand in no mapped wall, C1-3).

Also checked (`gatework/probes/p_sr03.py`), the staff fix of DR-2.7: with SR-03's five joinery lines set aside (handles
511B, 511C, 511D, 511F, 5120), v2 reads SR-03 as `folding (leaves drawn open)`, 2.225 m: suite **16/16** (extras 6
first-run, 1 declared); with rule (c) off 15/16; v1 7/16.

## 4. Every record change, with its rule (checked: `gate/gate.txt`, "changes")

Every record of the ten floor runs was compared v1 → v2 at 1 mm in every field (kind, subtype, both ends, width,
thickness, host, hinge, swing, confidence, glazing, sidelights, evidence). Identical records pair first; a changed id
alone is counted as renumbered, not as a change.

| Run | Floor | Records v1 → v2 | Same (of them renumbered) | Changed | Removed | Added |
|---|---|---|---|---|---|---|
| Sukhumvit | ground | 43 → 42 | 42 (13) | 0 | 1 | 0 |
| Sukhumvit | upper | 43 → 43 | 43 (0), identical | 0 | 0 | 0 |
| presidential | suite | 25 → 25 | 25 (0), identical | 0 | 0 | 0 |
| bank | L1 | 24 → 24 | 24 (0), identical | 0 | 0 | 0 |
| bank | L2 | 25 → 25 | 25 (0), identical | 0 | 0 | 0 |
| tower | L29 | 31 → 30 | 30 (11) | 0 | 1 | 0 |
| tower | L30 | 34 → 33 | 33 (6) | 0 | 1 | 0 |
| suite | first-run mapping | 37 → 42 | 33 (32) | 4 | 0 | 5 |
| suite | declared | 37 → 37 | 26 (11) | 6 | 5 | 5 |
| suite | the owner's roles | 25 → 27 | 25 (25) | 0 | 0 | 2 |

The 30 changes, each with its rule and the list entry that covers it:

| Run | Change | Record | Width (m) | Rule | Entry |
|---|---|---|---|---|---|
| Sukhumvit ground | removed | ground-030 passage at (14.898, 16.208) | 0.80 | f | f-ground-030 |
| tower L29 | removed | L29-020 passage at (2.451, -39.837) | 2.45 | f | f-L29-020 |
| tower L30 | removed | L30-028 passage at (2.370, -39.838) | 2.453 | f | f-L30-028 |
| suite, first-run | added | pocket door at (7.454, 2.784) (SR-01) | 1.10 | a | a-SR-01 |
| suite, first-run | added | pocket door at (7.449, 10.834) (SR-02) | 1.10 | a | a-SR-02 |
| suite, first-run | added | pocket door at (8.679, 5.156) (SR-04) | 1.10 | a | a-SR-04 |
| suite, first-run | added | pocket door at (20.512, 6.634) (SR-11) | 1.10 | a | a-SR-11 |
| suite, first-run | added | passage at (14.124, 5.136) (SR-08) | 1.975 | d | d-SR-08 |
| suite, first-run | changed | hinged door at (12.062, 3.264) (SR-06), read in the opened gap | 0.70 → 0.75 | a | a-SR-06 |
| suite, first-run | changed | hinged door at (20.512, 4.809) (SR-10), hinge and swing side too | 0.70 → 0.80 | a | a-SR-10 |
| suite, first-run | changed | passage 016 → hinged door (SR-15, the cut unit door) | 1.175 → 1.00 | a, b, f | ab-SR-15 |
| suite, first-run | changed | passage 017 → hinged door (SR-16) | 1.175 → 1.00 | a, b, f | ab-SR-16 |
| suite, declared | removed | passages 003, 005, 011, 012, 014 (rug, ottomans, facade lining) | 2.761, 0.699, 0.708, 1.071, 1.692 | e | e-extra-003 ... 014 |
| suite, declared | added | SR-01, SR-02, SR-04, SR-11 (pocket doors), SR-08 (passage) | as first-run | a, d | as first-run |
| suite, declared | changed | SR-06, SR-10, SR-15, SR-16 | as first-run | a, b, f | as first-run |
| suite, declared | changed | optional bay window at (12.934, 11.824): moves 4 cm, wall thickness 0.181 → 0.097 m | 0.807 | e | e-bay-window |
| suite, declared | changed | door at (9.517, 5.701) (optional SR-19): hinge b/right → a/left | 0.70 | e | e-hinge-SR-19 |
| suite, owner's roles | added | hinged doors at (19.677, 0.859) and (21.347, 0.859) (SR-15, SR-16) | 1.00 | a, b | ab-SR-15-owner, ab-SR-16-owner |

Read in plain words: on the older floors and the tower, the only change is the three passages rule (f) removes; four
floors are identical in every field, and the later ids of the other three floors renumber (13, 11 and 6), as DR-2.8
says. On the suite, every change is a scored change of rules (a), (b), (d) and (f) or, when layer 0 is declared, rule
(e)'s five false passages, the bay window's 4 cm and the one hinge flip that DR-2.5 lists for the auditors. **No change
outside DR-7.3's list.** The evidence sentences are new values only (DR-2.8): three tower passages where rule (d) is
true keep v1's evidence (their frame is found first), so no entry for them is needed.

## 5. `extras()` (checked: `gate/gate.txt`)

| Run | Floor | Rows (door role) | By kind and role | Why | swingItems | furnitureItems |
|---|---|---|---|---|---|---|
| Sukhumvit | ground | 9 (0) | swing: glass 1, none 8 | glass-screen 1, unbounded 2, undecided 6 | 75 | 0 |
| Sukhumvit | upper | 6 (1) | swing: door 1, glass 1, window 4 | glass-screen 1, leaves-short 1, undecided 4 | 78 | 0 |
| presidential | suite | 0 | - | - | 60 | 0 |
| bank | L1 | 0 | - | - | 58 | 0 |
| bank | L2 | 0 | - | - | 100 | 0 |
| tower | L29 | 0 | - | - | 89 | 0 |
| tower | L30 | 0 | - | - | 86 | 0 |
| suite | first-run | 3 (3) | folded leaves: door 1; swing: door 2 | no-gap 1, undecided 2 | 52 | 0 |
| suite | declared | 3 (3) | folded leaves: door 1; swing: door 2 | no-gap 1, undecided 2 | 52 | 1,634 |
| suite | owner's roles | 8 (8) | swing: door 8 | unbounded 6, undecided 2 | 65 | 0 |

Every row has DR-2.8's fields and values (kinds, roles, `why` codes, null hinge/closed/open off swings, `across` empty
when `span` is null, `bbox` at least 1.5 m each way and holding `at`); `furnitureItems` is empty wherever nothing is
declared; a second `extras()` call and a second `finish()` give the same; the no-gap chain search (C1-9) lists SR-03 on
both suite runs that map layer 0 as wall and nothing on the other seven floors, so by DR-2.3's gate it stays. `extras()`
takes 0.02-0.14 s per drawing. Door-role rows: suite 3, Sukhumvit upper 1, the others 0 (DR-2.8 says suite 2: the third
is SR-03's folded leaves, which DR-2.3 requires; the implementer's deviation 1).

## 6. Stress (DR-7.5)

**What ran (checked: `gate/stress/stress.txt`).** 38 variants on the nine runs: item order (5 seeds), layer-role order
(3), moved 100 km and 5,000 km, turned 17°, 45°, 90° and 301°, mirrored, coincidence-preserving jitter of 1 nm, 1 µm and
1 mm (5 seeds each), independent 1 mm jitter (5 seeds), units m and cm, and every LINE cut in two (reported, not
blocking). v1 and v2 (all rules) ran on every variant; each rule alone (the others off) ran on the 13 variants of the
reduced set (order-1, layers-1, move-100km, move-5000km, turn-17, -45, -90, -301, mirror, cjit-1um-1, cjit-1mm-1,
ijit-1mm-1, units-cm). 342 tasks, nothing cut, nothing left unrun, 12.1 min with 8 workers. Each detector is compared with
its own untransformed run: an opening moves when no record of the variant has its kind and both ends within 1 cm (3 cm
under jitter and cut lines, as the 28 Oct fuzzing review counted), or its subtype, hinge end or swing side changes. A v2
move passes only when v1 moves on the same run and floor within 0.5 m under the same variant (DR-7.3).

### 6.1 Each rule alone: passes

| Variant | rule a | rule b | rule c | rule d | rule e | rule f |
|---|---|---|---|---|---|---|
| order-1, layers-1, move-100km, move-5000km, turn-17, turn-45, turn-90, turn-301, mirror, cjit-1um-1, cjit-1mm-1, ijit-1mm-1, units-cm | 0 | 0 | 0 | 0 | 0 | 0 |

(v2-only moves per rule; 0 on all 13 variants for all six rules.) Rule (b) alone keeps SR-15 and SR-16 under every turn
(the rotated rectangle of C1-7); rule (a) alone now moves SR-07 under the owner's roles exactly where v1 does (fix 1).

### 6.2 All rules together: 34 of the 37 blocking variants pass, 3 fail

| Variant | v1 moves | v2 moves | v2 only | | Variant | v1 moves | v2 moves | v2 only |
|---|---|---|---|---|---|---|---|---|
| order-1 | 2 | 2 | 0 | | cjit-1um-1 | 8 | 8 | 0 |
| order-2 | 3 | 3 | 0 | | cjit-1um-2 | 8 | 6 | 0 |
| order-3 | 1 | 1 | 0 | | cjit-1um-3 | 1 | 1 | 0 |
| order-4 | 3 | 3 | 0 | | cjit-1um-4 | 7 | 7 | 0 |
| order-5 | 2 | 2 | 0 | | cjit-1um-5 | 4 | 4 | 0 |
| layers-1, 2, 3 | 0 | 0 | 0 | | cjit-1mm-1 | 25 | 22 | 0 |
| move-100km | 15 | 15 | 0 | | cjit-1mm-2 | 22 | 20 | 0 |
| move-5000km | 16 | 16 | 0 | | **cjit-1mm-3** | 16 | 16 | **1** |
| turn-17 | 11 | 11 | 0 | | cjit-1mm-4 | 12 | 12 | 0 |
| turn-45 | 7 | 6 | 0 | | cjit-1mm-5 | 21 | 17 | 0 |
| turn-90 | 3 | 2 | 0 | | ijit-1mm-1 | 19 | 18 | 0 |
| turn-301 | 13 | 13 | 0 | | ijit-1mm-2 | 27 | 24 | 0 |
| mirror | 16 | 16 | 0 | | ijit-1mm-3 | 24 | 20 | 0 |
| cjit-1nm-1 | 7 | 7 | 0 | | **ijit-1mm-4** | 21 | 21 | **1** |
| cjit-1nm-2 | 7 | 5 | 0 | | **ijit-1mm-5** | 26 | 23 | **1** |
| cjit-1nm-3 | 0 | 0 | 0 | | units-m | 0 | 0 | 0 |
| cjit-1nm-4 | 7 | 7 | 0 | | units-cm | 3 | 3 | 0 |
| cjit-1nm-5 | 4 | 4 | 0 | | cut-lines (not blocking) | 38 | 57 | 22 |

The scores under each variant are in `stress.txt`. v2 keeps 15/16 on the suite (first-run and declared) under every
blocking variant but ijit-1mm-5 declared (14/16). Under the owner's roles v1 drops from 5 to 3 or 4 and v2 from 7 to 5 or
6 under turn-45, turn-301 and the five independent jitters, at the same places (no v2-only move there).

The three failures, all on the suite with layer 0 declared (rule e on), none under the first-run mapping or the owner's
roles:

| Variant | Opening | v2 | v1 there | v1 elsewhere under the same variant |
|---|---|---|---|---|
| cjit-1mm-3 (coincidence-preserving 1 mm, seed 3) | the optional bay window at (12.93, 11.82), 0.807 m | its line jumps 0.293 m across the facet | does not move | moves the bay windows at x 17.27 and 21.64 by 0.29 m |
| ijit-1mm-4 (independent 1 mm, seed 4) | the same bay window | 0.293 m | does not move | moves the bay windows at x 4.14, 8.50, 17.27, 21.64 by 0.22-0.29 m |
| ijit-1mm-5 (independent 1 mm, seed 5) | SR-02, pocket door 1.10 m at (7.45, 10.83) | lost | never found (v1 misses SR-02) | moves four bay windows; loses two passages |

Cut lines (not blocking, DR-7.5: "a known v1 weakness, reported"): with every LINE cut in two, rule (a) leaves no strip
out on the suite (checked: no rule (a) line in the log), so v2 falls back to v1's reading there: SR-01, 02, 04, 11, 15, 16
lost, SR-06 and SR-10 back to 0.70 m, the unit doors' mouths back as passages (the 22 v2-only events). Why: each half of
a cut line pair has a frame at one end only, so test 3 (framed at both ends) fails [inferred, not traced].

### 6.3 Why these three cannot pass without changing the design

Each was traced with probes (`C:/Users/DWP2/AppData/Local/Temp/wt-od/gatework/probes/`).

**The bay window (cjit-1mm-3, ijit-1mm-4) [checked: `p_bay.py`, `p_furn.py`, `p_variant.py`].** A bay facet in no gap
gets its window line from v1's bay branch of `detect_floor` ("glazing bands in no gap"): the wall solid's section 5 cm
beyond the facet's end, of which it takes the first interval with `s[0] <= 0.15 and s[1] >= -0.15`. On the declared solid
that interval at this bay is -0.2464 .. -0.1498 m, ending 0.2 mm inside the 0.15 m limit. Under the jitter it ends at
-0.151, the next interval (-0.050 .. 0.239) is taken, and the thickness goes 0.097 → 0.288 m and the line moves 0.29 m.
Rule (e) reads the same items as furniture near the bay with and without the jitter (no item in the box flips), and rule
(e) alone reproduces the move. v1's own interval at this bay is -0.3306 .. -0.1498 (it keeps the piece rule (e) reads as
furniture), on the same 0.15 m edge, and v1 moves this bay under nine other blocking variants (and cut lines) and its
sibling bays under these two. So it is v1's rounding tie (a limit equal to a drawn size, no EPS), on the solid rule (e) changes as designed
(DR-2.5 lists this bay window's 4 cm move for the auditors).

**SR-02 (ijit-1mm-5) [checked: `p_gaps.py`, `p_ends.py`, `p_wedges.py`, `p_furn.py`].** SR-02's gap ends at a 0.164 m
pier. v1's `find_strips` pairs two opposite faces only when both ends of the far face lie within 1 cm of the near face's
line (`|ta - tb| < 0.01`, over the far face's whole length) and keeps only the thinnest pairing (within 3 mm). With
layer 0 declared, a 0.28 m layer-0 stub west of the partition (x 7.07-7.35, y 9.33-9.42) is furniture in every run, so the
partition's west face is one 6.95 m edge. Under this jitter no strip ends at the pier, so there is no gap and no door
(checked). Why, from the printed edges and `find_strips`' code [inferred]: the pier's 0.164 m east face is turned 0.09°
against the long face, 11 mm over 6.95 m, so the pier's own pairing fails; seen from the long face, the 0.190 m
partition beside it is thinner than the 0.197 m pier and wins. With rule (e) off (the first-run mapping) the stub
splits the face at y 9.42 and the 0.86 m edge pairs (1.8 mm). Rule (e)'s reading near SR-02 is the same with and without
the jitter (the 11 items it adds under the jitter are 2 m or more away). This is v1's documented limit "a gap's direction
is taken from one short wall-end face" (`detector/README.md`, "Fragile by design"), on the solid rule (e) changes as
designed.

**Why not fixed.** Both causes sit in code v2 shares with v1 (`find_strips` and the bay branch), not in a rule. DR-2.0
makes v2 "a full copy of O with the rules added", and this step may change only a rule's logic or a constant. Neither
rule (a) nor rule (e) does anything wrong at either place: rule (e) classifies the same items with and without the noise,
and rule (a) leaves out the same strip. I did not widen the tool's per-place test either: DR-7.5 lists "the suite's
curtain-wall bay windows" among the differences v1 has too, but DR-7.3's clause is per place and per variant, and at
SR-02 no reading of it passes (v1 never finds SR-02).

**What would settle it (for the main session).** (1) Amend DR-7.3's stress clause to name these v1 limits (the bay
windows of a curtain wall as one place, and openings that v1 never finds whose loss under 1 mm of independent noise traces
to a listed v1 limit), and record the three as known differences; or (2) fix the two v1 limits inside v2 (measure the
far face over the overlap only in `find_strips`; give the bay branch's ±0.15 m filter its EPS or take the interval
nearest the band line). Option 2 is beyond the six rules: both functions run on every floor, so it needs its own 1 mm
gate on all eight floors, and it makes v2 differ from v1 outside the rules. My reading [inferred]: neither failure
changes a score on the untransformed drawings, both appear only when staff tick "also holds loose furniture", and both
also show v1's own noise behaviour; option 1 fits the round better.

## 7. Synthetic gate set (DR-7.4; checked: `gate/synthetic/synthetic.txt`)

19 of 19 scenes pass. v2 runs with all six rules on, except the three cut unit-door scenes (rule a off, DR-7.4).

| Scene | Expected | v2 | v1 |
|---|---|---|---|
| C1's cubicles, closet, wall beyond a pocket (C1-1) | as v1 | as v1 (every field, 1 mm); the wall beyond the pocket stays | |
| a door block with a wipeout over an untrimmed wall | as v1 | as v1 | |
| wall fills on a non-wall layer; the same with the wall layer declared | as v1 | as v1 (the door frames anchor the walls' group) | |
| the cut unit door, not turned (control), turned 17° and 45°, rule (a) off | found by (b) | door 0.93 m at all three | nothing |
| an ottoman's dashed outline over 85 % and over 92 % of a gap | no head | as v1 | |
| a dashed head along both faces (control) | passage (d) | passage 1.975 m | nothing |
| parallel stacked panels (as D16) | not read | as v1 | |
| a zigzag bi-fold in a clean 2.0 m gap | folding | door `folding (leaves drawn open)` 2.0 m | passage 2.0 m |
| a pocket door with core lines across (SR-01) | found | pocket door 1.10 m | nothing |
| a hinged door with face lines across (SR-10) | found | door 0.80 m | door 0.70 m (from the swing) |
| a 0.30 m pier between two such doors | both found, the pier stays | both 0.80 m, nothing spans the pier | 0.70 m each |
| a pocket wall holding its leaf | stays, as v1 | as v1, nothing spans it | |
| a sliding leaf drawn shut behind carried-across lines | as v1 (DR-2.7) | as v1 | |

## 8. Margins of each constant (the sweep; information, not pass or fail)

Checked: `gate/sweep/sweep.txt`, 23.5 min, 8 workers, no errors, nothing left unrun. Each of the 47 names in v2's
`RULE_CONSTANTS` was set alone to ×0.5, 0.8, 0.95, 1.05, 1.2 and 1.5 of its value (in the source, so derived values
follow), all rules on, on all nine runs, and every record was compared with the unchanged run at 1 mm in every field. A
cell is the number of records that change; `*` means a score or extras count moves.

**±5 % (DR-7.5's "±5 % on every new literal"): no constant changes any record at ×0.95 or ×1.05.** 39 of the 47 change
nothing anywhere from ×0.5 to ×1.5 (all of rule (b)'s and (c)'s, and the rest of (a)'s, (d)'s, (e)'s and (f)'s). The
other eight:

| Rule | Constant | Value | ×0.5 | ×0.8 | ×0.95 | ×1.05 | ×1.2 | ×1.5 | What changes, and where the edge is |
|---|---|---|---|---|---|---|---|---|---|
| a | PARK_OVERLAP | 0.15 m | 2* | = | = | = | = | = | at 0.075 SR-01 is lost (its leaf overlaps its stretch by 0.118 m: the edge is at ×0.79) |
| a | PARK_SHARE | 0.7 | = | = | = | = | = | 9* | at 1.05 the four pocket doors are lost (SR-01's leaf is 94.5 % of its stretch: edge ×1.35) |
| a | PARK_POCKET | 0.8 | = | = | = | = | = | 9* | at 1.2 (more than all) the four pocket doors are lost |
| a | LEAF_PAIR_MAX | 0.07 m | 9* | = | = | = | = | = | at 0.035 the pocket leaves (lines 0.04 m apart) are lost |
| d | HEAD_SHARE | 0.95 | 1 | 1 | = | = | 2* | 2* | at 0.76 or less the ottoman's outline counts as a head at false passage 005 (evidence and confidence only; C1-8's 0.85-0.87); above 1.0 SR-08 is lost |
| e | FURN_BAND | 0.04 m | 3* | = | = | = | = | = | at 0.02 a 0.03 m furniture fill anchors the rug: passage 003 comes back, the hinge and bay window go back to v1's |
| f | RECESS_DEPTH | 0.85 m | 2* | = | = | = | = | 1* | at 0.425 ground-030 and L29-020 come back; at 1.275 ground-021 (GW-10's passage) is lost |
| f | RECESS_COVER | 0.8 | = | = | = | = | = | 7* | at 1.2 (more than all) the five mouths come back |

Every quiet range the comments in `openings_v2.py` give was compared with these cells (`gatework/check_comments.py`):
none is contradicted. The tightest margins are PARK_OVERLAP (about ×0.8 to SR-01's loss), HEAD_SHARE (between 0.87,
where the ottoman stops counting, and 0.98, the real heads), RECESS_DEPTH (0.60 to 1.09, as D1 measured) and FURN_BAND.
All of them rest on the suite's single drawing or on one or two older passages, as the design says of its constants.
No constant is within 5 % of an edge. Rule (b)'s and (c)'s constants are flat at every factor ((c) acts only once SR-03's
joinery is set aside, which the sweep does not do). ground-021 is the record that scores key GW-10 (checked:
`gate/v2/score_older.json`).

## 9. Speed (checked: `gate/gate.txt`)

Each drawing timed back to back, v1 and v2 in turn, three pairs (Floor + `detect_floor` + `finish`; `extras()` apart);
the ratio is the median of the pairs. Bound 1.5 ×.

| Drawing | v1 (s) | v2 (s) | v2 / v1 | v2's `extras()` (s) |
|---|---|---|---|---|
| Sukhumvit (2 floors) | 1.38 | 1.65 | 1.20 | 0.07 |
| presidential | 0.37 | 0.44 | 1.16 | 0.04 |
| bank L1 | 0.27 | 0.28 | 1.03 | 0.02 |
| bank L2 | 0.40 | 0.48 | 1.15 | 0.03 |
| tower L29 | 1.08 | 1.06 | 1.03 | 0.03 |
| tower L30 | 1.20 | 1.26 | 1.08 | 0.04 |
| suite, first-run | 1.89 | 2.26 | 1.22 | 0.14 |
| suite, declared | 1.90 | 1.32 | 0.70 | 0.06 |
| suite, owner's roles | 0.23 | 0.28 | 1.20 | 0.03 |
| all nine runs | 8.7 | 9.0 | 1.03 | |

The ratios move by about ±0.1 from run to run on this laptop (the suite's first-run drawing read 1.18, 1.15 and 1.22 in
my three gate runs; single pairs ranged 0.43-2.12 in one of them), so the median of pairs is the figure to read. Fix 1
makes rule (a) build the wall solid twice on a floor where it leaves strips out (only the suite): measured apart, CPU time
interleaved, 7 and 9 pairs, the implementer's file against the final one, it costs 3 % on the suite's first-run drawing and
5 % under the owner's roles (`gatework/probes/p_cost.py`, run while the sweep loaded the machine).

## 10. The fixes I made, with the reasons

The implementer's `openings_v2.py` (sha1 `8fcd535ef059`) failed the gate on one record change (my baseline run,
`gatework/baseline/`: otherwise every check passed, and the synthetic set 19 of 19). Its stress failures were SR-07's
(below) plus the three of section 6.3 (the tools person's run of the same file, `tools_runs/final/stress_v2wip`, with its
independent-jitter variants re-run at the final 3 cm tolerance). Two fixes in v2 and two in the tools; nothing else was
changed.

### 10.1 v2, rule (a): the wall solid changes only where a left-out strip stands (fix 1)

- **What failed [checked].** The records check: one change not on the list, SR-07 under the owner's roles, 0.98 m
  ("ends: wall end", host wall) → 0.865 m ("ends from the swing", host none). The tools' list had it as "pending", which
  covers nothing, and DR-7.3 does not name it. The merged stress failed at SR-07 in 12 variants (order-5, move-5000km,
  turn-90, cjit-1nm-1 to 5, cjit-1um-1, 3, 4, 5), and so did rule (a) alone in 3 (move-5000km, turn-90, cjit-1um-1).
- **Cause [checked: `p_sr07.py`, `p_sr07_wd.py`].** Under the owner's roles, the only strips rule (a) leaves out are
  SR-15's and SR-16's, 4 m from SR-07. Building the wall solid's union from another set of pieces rounds every coordinate
  of the result a little differently (about 1e-12 m) and starts its rings elsewhere. SR-07 is read from its swing
  (`symbol_door`), and `wall_direction` turns the chord onto a wall face only when the faces that way add up to 0.2 m.
  Beside SR-07 the only wall in reach is a 0.10 × 0.45 m stub whose two 0.10 m ends make exactly 0.2 m (checked: the
  same four edges in both, coordinates apart by about 1e-12 m). In v1 no turn, so the wall end is found and the door is
  0.98 m; in the implementer's v2 the chord turned 0.5°, no wall end, so 0.865 m (checked). That the sum falls a hair
  under 0.2 in one and over in the other follows from the code: nothing else differs [inferred]. v1 flips SR-07 the same way under item order 2 and 4, the moves,
  turns and several jitters: this is v1's own tie, and rule (a) tipped it from 4 m away.
- **Fix.** `build_walls` builds door finder 1's solid, every strip in it, with `wall_solid` (v1's steps word for word,
  moved into a function). When rule (a) leaves strips out, `carried_solid` replaces only the parts of that solid that
  hold a left-out strip, each in its place, by the parts of the solid rebuilt without them. Every other part stays as v1
  builds it, bit for bit: coordinates, ring starts and order. DR-2.1's rule is unchanged: the same strips go, and the solid
  where they stood is the same.
- **Effect [checked].** On all nine runs every record equals the implementer's at 1 mm in every field, except SR-07
  under the owner's roles, which is v1's again. The suite's ids renumber against the implementer's (13 first-run, 6
  declared) because the solid's parts keep v1's order. Gate: 30 changes, all on the list. Stress: every SR-07 failure is
  gone, and SR-07 moves in exactly the 18 variants where v1 moves it (cut lines included; merged, and rule (a) alone
  where it ran). Synthetic: 19 of 19. Cost: about 3-5 % of CPU on the suite (section 9).

### 10.2 v2: two limits of rule (a) named (fix 2)

`owned_by_leaf` tested a parked leaf against the literals 3° (parallel) and 0.01 m (each line straight end to end),
copied from v1's `line_leaves`. The implementer named the other `line_leaves` copies (`LEAF_PAIR_MIN`, `LEAF_PAIR_MAX`,
`LEAF_LEVEL`, `LEAF_MIN`) but not these. DR-2.0 wants every new limit named, and the sweep reads only named constants.
They are now `LEAF_PARALLEL = 3.0` and `LEAF_STRAIGHT = 0.01` in `RULE_CONSTANTS['a']` (47 constants), compared exactly
as before (without EPS, as `line_leaves` does), with their measured range in the comment. Checked: every record and every
`extras()` row of the nine runs is identical before and after, and the sweep finds both flat from ×0.5 to ×1.5. The other
bare numbers in the rules' code are search-box margins, the 3° of rule (a)'s evidence match (`carried_gap`, evidence text
only), and `extras()` values fixed by DR-2.8's table or copied from v1 (`symbol_verdict` repeats v1's size test).

### 10.3 Tools: the written list is DR-7.3's list (fix 3)

`gate_exceptions.json` held four entries DR-7.3 does not name. Three were evidence-only entries for rule (d) at L29W-06,
L29W-22 and L30W-05: DR-2.4 says rule (d) is true there "with no other change", and no change used them. The fourth was
the pending SR-07 entry, whose change is gone. I removed all four. 21 entries remain, all used. This narrows the list and
widens nothing. The tools' README says so.

### 10.4 Tools: the stress report names the files it tested (fix 4)

`stress.txt` and `stress.json` gave the detectors' paths only; they now give each file's sha1 as well, so a report ties
to one version (the README says so). I found nothing else wrong in the tools: I read `run_gate.py`, `gatelib.py`,
`stress.py`, `synthetic.py` and `sweep.py` in full. Their 3 cm noise tolerance has the 28 Oct precedent: the fuzzing
review counted end moves over 3 cm (`fix_round_28oct/reviews/round3_fuzzing.json`).

## 11. Left open (for the main session, O1/O3 and OR)

1. **The stress clause (section 6.3).** Three merged failures on the declared suite, caused by two v1 limits that rule
   (e) exposes. They need a decision (amend DR-7.3's clause, or fix the two v1 limits inside v2 as a change beyond the six
   rules) before drop 1 can be called gate-checked.
2. **The auditors (DR-7.6)** still have to accept the 21 entries of the written list. They include the two changes
   DR-2.5 lists for them (the bay window's 4 cm and the SR-19 hinge flip) and the three passages rule (f) removes.
3. **The implementer's deviations, for O1, O3 and OR** (from `v2/NOTES.md`, not re-decided here):
   - door-role rows on the suite are 3, not 2 (SR-03's folded chain, which DR-2.3 requires);
   - SR-03's row has `nearWall` 0.364 m (measured from the span's middle), so under DR-3.2's severity rule it would go to
     the floor note rather than a card, while DR-2.3 wants a card and DRA-8 expects no check card on the suite;
   - sliding-leaf rows need the leaf inside the wall solid (the eight floors' door-role pairs along faces are jambs and
     frames);
   - for a leaf parked in its pocket, `across` lists the pocket wall's lines, so "Set aside the N lines across it" would
     be wrong for such a row (none on the eight floors with rule (a) on).
4. **Lines cut in two** (not blocking): rule (a) reads only whole wall lines, as v1 reads leaves and glass (section 6.2).
5. **Rule (e) under noise:** with 1 mm of jitter it reads 9-12 more layer-0 items as furniture elsewhere on the suite
   (items 4-6 mm apart around its 5 mm touch), checked with `p_furn.py`. In the stress none of them moved an opening that
   v1 did not (the three failures trace to other causes, section 6.3).
6. **Later steps, not done here:** the blind auditors, drops 1 and 2 into `detector/`, the record folder (DR-7.8), PNGs.
   Nothing under the project was changed (`git status` clean).
7. Every figure here is a development figure; the held-out test is the sixth drawing (DR-7.9).

## 12. Files

All under `C:/Users/DWP2/AppData/Local/Temp/wt-od/`:

- `v2/openings_v2.py`: the final door finder 2, sha1 `71f71477fed1` (`geomkit.py`, `tools/prims.py` beside it, byte
  copies of v1's).
- `gate/gate.txt`, `gate/gate.json`: the gate (section 1); `gate/v1/`, `gate/v2/`: both finders' records and score
  reports per run, v2's `extras()` rows; `gate/script/`: v2 run as a script (the `floors` block); `gate/logs/`.
- `gate/synthetic/synthetic.txt`, `.json`; `gate/stress/stress.txt`, `.json`; `gate/sweep/sweep.txt`, `.json`.
- Changed tools: `tools/gate_exceptions.json`, `tools/stress.py`, `tools/README.md` (sections 10.3, 10.4).
- My working files: `gatework/probes/*.py` (the probes named above), `gatework/baseline/` (the gate and synthetic set on
  the implementer's file), `gatework/fix1/` (gate, synthetic and stress after fix 1), `gatework/cmp_orig_fix1/` (the
  implementer's v2 against fix 1, every field), `gatework/sweep_leaf2/` (the two named limits), `gatework/orig_v2/` (the
  implementer's file), `gatework/versions/<sha1>/` (each v2 I tested), `gatework/summarize.py`,
  `gatework/check_comments.py`.
