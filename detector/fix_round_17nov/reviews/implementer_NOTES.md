# Door finder 2 (openings_v2.py): the implementer's notes, step OD, 17 Nov 2026

Every figure here is a development figure, measured on the eight floors the rules were shaped on. None is a held-out
result: the next held-out test is a sixth drawing (DR-7.9). "Ran" marks what I ran and read off its output; "inferred"
marks a reading I did not run.

## What is here

- `openings_v2.py`: door finder 2, a full copy of `detector/openings.py` (v1, sha1 `14a570251f6d`) with the six rules
  of DESIGN.md DR-2.1 to DR-2.6 and `extras()` of DR-2.8. CRLF line endings, as `detector/openings.py`.
- `geomkit.py` and `tools/prims.py`: byte copies of `detector/geomkit.py` (sha1 `6d4f8178794e`) and
  `detector/tools/prims.py` (`0e5566a0cf5b`), at the same relative places, so v2 runs from here as it will from
  `detector/`. v2 imports `geomkit` and `prims` by plain name (it puts its own folder and `tools/` on `sys.path`, as
  v1 does) and never imports `openings`.
- My runner and checks (not deliverables): `C:/Users/DWP2/AppData/Local/Temp/wt-od/impl/` (`run_floors.py`,
  `report.py`, `rules_check.py`, `syn_check.py`, `sweep.py`, `speed.py`, `score_cli.py`, probes), outputs in
  `impl/out/`, cache copies in `impl/data/` (the six `wt-u0/ref` caches and the suite's `wt-dr/m1` cache, sha1-checked).

Run as a script: `OPENINGS_DATA=<folder with <cache>/prims.pkl> python -B openings_v2.py <mapping.json> <out.json>`.
`render_openings.py` (for `--png`) is not beside this copy; it is beside `detector/openings_v2.py` once dropped.

## The interface (DR-2.8)

- v1's entry points, unchanged in name and meaning: `scaled`, `Floor(name, items, layer_lt, roles, 1.0)`,
  `detect_floor(fl, furniture_layers=())` (the new argument is optional), `finish(fl, ops, name)`, `SLOW_FLOOR` 60,
  `FRAME_ROWS_MAX` 3000, the frame-rows warning (the code of `frame_rows` is v1's, so the wording is too),
  `fl.T['total']`, `fl.swings`. Records keep v1's format; the only new values are the subtype
  `folding (leaves drawn open)` and four evidence sentences (constants `CARRIED_SENTENCE`, `CUT_SENTENCE`,
  `HEAD_SENTENCE`, and rule (c)'s `N folded leaves on <layer>, ...`).
- `RULES`: the set of rule letters that are on, `set('abcdef')`; every rule tests `'x' in RULES` when it runs. With the
  set empty the records are v1's (checked, below).
- `RULE_CONSTANTS`: rule letter -> the names of that rule's module-level constants (45 in all). Every new limit is one
  of them, read at call time (never a default argument), so a tool can set `op.NAME = value` before a run.
- `extras(fl, ops)` after `finish`: `{symbolsUnmatched, swingItems, furnitureItems}`, rows exactly as DR-2.8's table
  (`kind, keys, layer, role, hinge, closed, open, r, sweep, leaf, span, at, bbox, nearWall, nearOpening, across, why`).
  Keys are `p.d['k']` when the items carry one (checked with app-style keys), else the item's index in the floor's
  item list (`Floor.index`).
- Script mode (`run`): the mapping's optional `wallsWithFurniture` feeds `furniture_layers`; the output gets a
  `floors` block beside `openings`: per floor `symbolsUnmatched` (each row with `handles` beside its `keys`),
  `swingItems` / `swingHandles`, `furnitureItems` / `furnitureHandles`. `score.py` reads only `openings`.
- Input checks raise `ValueError`, never `SystemExit`: v2's `role_matcher` (geomkit's, with the role check done first;
  geomkit is not edited), `area_tagger`, unknown units, a missing `cache` / `floors` / `layers`, a declared furniture
  layer that is not wall-role (in `run` before loading and in `detect_floor`), and a string given instead of a list.
  Ran: the three bad mappings each stop with `ValueError: ...`.
- Also on the floor after detection: `fl.log` (what the rules did; `detect_floor` prints each line as
  `<floor>: rule (x): ...`, which the app's wrapper logs), `fl.carried` (rule a's strips), `fl.furniture` (rule e's
  items), `fl.why` (where each dropped arc was dropped).

## The rules: where, limits, what they did

Line numbers are in `openings_v2.py` as delivered. Each limit's measured range is in its comment (block at lines
179-258): each constant set alone, all rules on, every record of the eight floors and of the suite with layer 0
declared compared at 1 mm in every field, evidence included (rule c's also on the suite with SR-03's joinery set
aside). "Same at x0.5-1.5" means the same records at 0.5, 0.8, 1.2 and 1.5 times the value: four points, not a proof
for every value between.

**(a) Wall lines carried across a door opening (tightened, DR-2.1).** `build_walls` (313) calls `carried_across`
(493) with the line index and swings, which `detect_floor` now builds first; `owned_by_swings` (413),
`owned_by_leaf` (438), `framed_stretch` (481), `DoorSymbols` (386), `wall_union` (358); the evidence via
`carried_gap` (550) where the gap openings are made (1195). Constants `CARRIED_*`, `PARK_*`, `LEAF_*` (21). All five
tests of DR-2.1, with the size caps (stretch <= radii + 0.20 m, <= leaf + 0.20 m) and the frames at both ends.
Ran: 9 stretches left out, all on the suite (each line pair comes twice, 18 strip rows), none on the older floors or
the tower; the suite alone with (a): 7 -> 14 of 16. C1-1's three scenes (cubicles, closet, wall beyond a pocket) stay
as v1, also with `CARRIED_SLACK` up to 0.8; without the frames test the pocket scene changes (2 strips out), so
test 3 is the one that holds them.

**(b) A swing cut by the drawing's edge (DR-2.2).** `door_swings` (971) -> `cut_leaf` (1009), `floor_edge` (992,
the minimum rotated rectangle of the floor's kept items' points, made once per floor), `on_edge` (1003). Constant
`CROP_TOL`. The leaf found must end on the same edge too (C1-7). Ran: it fires on the two unit-door arcs of the suite
only; with (b) alone the suite turned 0, 17, 45, 90 and 301 degrees gives SR-15/16 as 0.93 m doors every time
(with no rule on, none). Merged it changes no record (the gaps come from (a)); the two doors get the cut sentence.

**(c) A bi-fold drawn folded (DR-2.3).** In `gap_contents` (1904): `folded_leaves` (1973), `fold_sides` (1910),
`fold_chains` (1934); read as a door just after the sliding branch (1216), not with swings, confidence 0.7. Constants
`FOLD_*` (14). Ran: no record changes on the eight floors (SR-03's wardrobe joinery closes its gap). With the five
joinery lines set aside (handles `511B 511C 511D 511F 5120`): SR-03 reads as `folding (leaves drawn open)` 2.225 m,
4 leaves, 2.25 m of leaf; suite 16/16 (extras 6; with layer 0 declared, extras 1); with (c) off 15/16.
The search outside gaps (C1-9): `wall_end_chains` (2838), used by `extras()`: chains whose leaves' near ends lie
within `FOLD_REACH` of the line of a wall face edge, stacked against that edge's end. Ran: it lists SR-03 on the suite
(both mappings) and nothing on the other seven floors, so by DR-2.3's gate it is kept.

**(d) A head drawn dashed across a doorless opening (DR-2.4).** `head_drawn` (2163), looked for once per gap; used
in `passage_ok` (2339) as the drawn frame, and for the passage's evidence and confidence (1266). Constants
`HEAD_SHARE` 0.95, `HEAD_ANGLE`, `HEAD_RUN`. Ran: SR-08 becomes a 1.975 m passage (confidence 0.6, "opening head
drawn (dashed lines along both faces)"). True also at the three tower key passages, which keep their records: their
frame is found first, so their evidence stays v1's. Sweep: the same records from 0.86 to 1.0; at 0.85 the suite's
ottoman outline counts as a head at its false passage (layer 0 not declared).

**(e) Loose furniture on a declared layer (DR-2.5).** `loose_furniture` (1054), the first thing `detect_floor` does
(1110), so every later reading sees the new roles. Constants `FURN_TOUCH`, `FURN_BAND`. Ran: on the declared suite
1,634 items of layer 0 lose the wall role; extras 6 -> 1 (003, 005, 011, 012, 014 go); the optional bay window moves
4 cm and the door at (9.52, 5.70) flips its hinge (b/right -> a/left), as DR-2.5 lists. Nothing declared: no change.

**(f) The mouth of a recess (DR-2.6).** `recess_mouths` (2407), after `fuse` (1351); its evidence goes to `fl.log`.
Constants `RECESS_*`, depth 0.85. Ran: it removes ground-030 (0.599 m clear, a 0.75 m window behind), L29-020 (0.46),
L30-028 (0.30) and the suite's two mouths (0.20, in front of the unit doors (a) finds). Sweep: the same records from
0.60 to 1.09 (as D1); 0.59 keeps ground-030, 1.10 loses GW-10.

**extras() (DR-2.8),** lines 2643-2918: `swing_rows` (2746), `leaf_rows` (2787), `chain_rows` (2871), `extras`
(2890); `symbol_row` (2716) makes every row; `lines_across` (2694) with `wall_band` (2676) gives `across`. To know
which leaves an opening used, `gap_contents`, `line_leaves`, `pocket_doors` and `screen_doors` now keep the items they
read (`Gap.leaf_items`, the openings' internal `leaves`; no record field). Where each arc was dropped is kept in
`fl.why` at the places DR-2.8 names (the 55 % test, `pick_swing`, the size test, `symbol_door`'s four returns, which
take an optional `why` list).

## Figures my runner printed (run 17 Nov, `impl/out/final_report.txt`, scorer `detector/tools/score.py` unchanged)

| Set | v1 right (extras) | v2 right (extras) | Bound |
|---|---|---|---|
| Older (Sukhumvit ground, upper; presidential; bank L1, L2) | 139/143 (8) | **139/143 (7)** | >= 139, <= 7 |
| Tower L29, L30 | 54/54 (6) | **54/54 (4)** | 54, <= 4 |
| Suite, first-run mapping (layer 0 = wall) | 7/16 (8) | **15/16 (6)** | >= 15, <= 6 |
| Suite, layer 0 declared | 7/16 (8) | **15/16 (1)** | >= 15, <= 1 |
| Suite, the owner's roles (layer 0 = other, derived by roles.py) | 5/16 (2) | **7/16 (2)** | >= 7, <= 2 |
| Suite, joinery set aside (staff fix) | | 16/16 (6); declared 16/16 (1) | |

`score.py` run as a program on the merged files printed the same totals (`impl/out/final_score_cli.txt`).

**1 mm compare, every field (kind, subtype, both ends, width, thickness, host, hinge, swing, confidence,
eitherKind, glazing, sidelights; evidence compared separately), ids apart:** bank L1, bank L2, presidential and
Sukhumvit upper identical, evidence included; Sukhumvit ground, L29 and L30 identical but for the passage (f) removes
on each (ground-030, L29-020, L30-028), with 13 / 11 / 6 later ids renumbered (as DR-2.8 says). Suite: the scored
changes (8 doors and SR-08 added, the two 0.70 m doors replaced by 0.75 / 0.80 m ones, the two mouths removed); with
layer 0 declared also the five furniture passages, the bay window (4 cm) and the hinge flip.

**Against the reviser's what-if output** (`wt-dr/rev/c1run/out/v2_a_b_c_d_f_frames_tight*.json`, without and with e):
every record of the eight floors equal at 1 mm in every field; the only differences are the new evidence sentences (9
suite records each).

**extras() rows (door-role | all roles):** Sukhumvit ground 0 | 9 (8 cabinet arcs on `XR_L44$0$Layer7`, 1 shower
door on `WALL-GL`); Sukhumvit upper 1 | 6 (the `A-DOOR` arc at (83.08, 14.66), why leaves-short; 4 casement sashes on
`WIN`, undecided; 1 shower door); presidential, bank L1, bank L2, L29, L30 0 | 0; suite 3 | 3 (the riser double
doors' two second leaves, undecided, and SR-03's folded leaves, no-gap); suite declared the same 3 | 3; the owner's
roles 8 | 8 (6 unbounded with leaves, 2 undecided: the doors stand in no mapped wall). swingItems: 75, 78, 60, 58, 100,
89, 86, 52 (declared 52, owner's 65); furnitureItems 1,634 on the declared suite, 0 elsewhere. extras() takes
0.02-0.15 s a floor.

**Speed** (`impl/speed.py 5`: v1 and v2 interleaved in one process, best of five, detect_floor only): v2/v1 per
floor 1.07, 1.17, 1.15, 1.10, 1.16, 1.05, 1.06, 1.10 on the eight floors, 0.66 on the declared suite (fewer walls),
1.20 with the owner's roles; the eight floors together 1.09. Within 1.5x. (Absolute times vary with the machine's
load; another person's runs were going at the same time.)

**RULES switching (`impl/rules_check.py`):** with no rule on, v2 equals v1 in every field, evidence included, on all
ten runs. Each rule alone changes only its own records: (a) the suite's 8 doors and the two 0.70 m replacements
(10 per suite run, 4 with the owner's roles); (b) SR-15/16 as 0.93 m doors (2 per suite run); (c) none; (d) SR-08;
(e) the declared suite's 5 passages and the bay window; (f) ground-030, L29-020, L30-028. Turning each rule off
returns its records to v1's; the suite's mouths need (a) and (f) together, the hinge flip (a) and (e).

## Deviations from the design, and why

1. **Door-role rows on the suite are 3, not D1's 2.** D1 counted swing rows only. The two riser swing rows are as D1
   counted (suite 2, Sukhumvit upper 1, the rest 0); the third row is SR-03's folded leaves, which DR-2.3 requires the
   search outside gaps to list (its gate: SR-03 on the suite and nothing on the other seven floors, which holds).
2. **SR-03's chain row has `nearWall` 0.364 m** (the table's rule: from the span's middle, which lies in the opening).
   Under DR-3.2's severity rule (check needs `nearWall` <= 0.10) it would land in the floor note "stand in no wall",
   not on a card, although DR-2.3 says it should get a card; DRA-8 expects 0 check cards on the suite. I kept the
   table's definition; O1 / OR should decide (for instance measuring a chain from its stacked end, which touches the
   wall).
3. **Sliding-leaf rows need the leaf inside the wall solid** (80 % of its centre line, `PARK_POCKET`), not "in or along
   a wall". Along the faces, the eight floors' door-role line pairs are all jamb linings and frames (the house's
   `D-JAMB` pairs, the suite's `A-DOOR-FRAM` pairs, two 0.90 m pairs on L30, three 1.40 m pairs on the bank), which
   would have added door-role rows the design's counts do not have. Ran: no sliding-leaf row on the eight floors; with
   rule (a) off the suite's four pocket leaves are listed (why no-gap). A leaf on a track outside the face is not listed.
4. **`across` of a sliding leaf parked in its pocket lists the pocket wall's lines** (its span is the leaf, as the
   table says), so "Set aside the N lines across it" would be wrong for such a row; it is right for a leaf drawn shut
   across a doorway (DR-2.7). No such row on the eight floors with (a) on. For O1 / O3 to review.
5. **Rule (a) test 4's solid leaves out the strips that pass tests 1-3** (DR-2.1); the what-ifs left out those passing
   1-2. Same records on the eight floors.
6. **Rule (c): each leaf's slant >= 3 deg** (DR-2.3) where the what-if tested one of the two; **confidence 0.7**
   (DR-2.3) where the what-if's emulation through 'closed leaf' gave 0.75. No record changes: (c) makes no door on the
   eight floors.
7. **Rule (d)'s evidence:** the what-if wrote the frame sentence at SR-08; v2 writes the head sentence and keeps the
   frame sentence where a frame is found (the three tower passages keep v1's evidence). Confidence 0.6 as the what-if.
8. **The why codes of arcs no opening used but that detect_floor never dropped** (they stood in a gap whose opening
   `fuse` merged into another): the symbol reading's verdict (`symbol_verdict`): the four casement sashes on the upper
   floor are 'undecided', as D1 reported. If such an arc would read as a door on its own it gets no row (none on the
   eight floors).
9. **A chain's keys are its leaves' long sides** (SR-03: 8 lines of 0.564 m); the 0.05 m end lines of each panel are
   not listed. The riser arcs end 0.035 m off the floor's edge, so they are 'undecided', not 'cut' (`CROP_TOL` 0.02).
10. Rule (a) keeps the what-if's `ov >= -0.10` (a parked leaf starts at most 0.10 m beyond the stretch's end) as the
    named constant `PARK_APART`; DR-2.1 does not mention it.
11. Rule (e) groups items with STRtree's `dwithin` query (the what-if buffered each item and tested the distance:
    the same pairs); the touch distance carries EPS (5.5 mm): the same 1,634 items.

## What I did not do, or could not

- The gate tools of DR-7.2 to DR-7.5 (the synthetic set beyond C1-1's three scenes, stress per rule and merged, the
  per-rule sweeps) are the other person's in `wt-od/tools`; my sweep set each constant alone with all rules on, at four
  points each (plus a few edge points), not per rule and not the +-5 % literal sweep.
- No PNGs, no blind auditors, no drops into `detector/`, no record folder (later steps).
- Nothing under the project was changed; no installs; no git command that changes anything.

## Changed by the gate (step OD's gate run, 17 Nov; `C:/Users/DWP2/AppData/Local/Temp/wt-od/gate/GATE.md`)

The notes above describe the implementer's file (sha1 `8fcd535ef059`); line numbers are of that file. The gate changed
`openings_v2.py` twice; the file is now sha1 `71f71477fed1`:

1. Rule (a)'s wall solid: `build_walls` builds door finder 1's solid with every strip in it (`wall_solid`, v1's steps
   unchanged) and `carried_solid` replaces only the parts that hold a left-out strip by the parts of the solid rebuilt
   without them. Rebuilding the whole union from another set of pieces had tipped a v1 rounding tie 4 m away (SR-07 under
   the owner's roles, 0.98 m -> 0.865 m, and unstable under the stress variants). Every other record is unchanged.
2. Two limits of `owned_by_leaf` named: `LEAF_PARALLEL` (3 deg) and `LEAF_STRAIGHT` (0.01 m), in `RULE_CONSTANTS['a']`
   (47 constants now); no record changes.
