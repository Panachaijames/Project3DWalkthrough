# Opening detector (Phase 0, 26-28 Oct 2026)

Finds the **doors, windows and passages** (open gaps) in a CAD floor plan, with no one fixing anything by hand. It is the
first item of the Phase 0 gate in `../walkthrough_app_plan.md`: *at least 80 % of door and window openings right with no
manual fixing, and a second author's file needs only a layer-mapping change, across drawings from at least 3 authors.*

It is a prototype for deciding go / no-go, not the product. The product version will be written for the real service,
but the rules and the answer key here carry over.

## Result

Scored by `tools/score.py` against an answer key that was made separately from the detector (see "The answer key").
**RIGHT** = the opening was found, its width is within 10 % (at least 10 cm) and it has the right class (walkable: door or
passage; or window).

### What to expect on a new drawing: the held-out figures

Four drawings were run with the code frozen before their answer key existed. These are the only honest predictions:

| Drawing | Right | |
|---|---|---|
| Bank branch, Revit export (first run, `blind_run/`) | **39 of 41 (95 %)** | |
| **Tower floors L29 and L30**, Revit export (27 Oct, `blind_run_L29_L30/`) | **39 of 54 (72 %)** | **Below the 80 % gate.** 85 % of the openings were found, but the width was right on fewer, and 48 detections were not in the audited key (45 of the 49 extras were judged not to be openings by two blind auditors). The causes were general, see below |
| **Presidential suite, the 3D team's Revit export** (`presidential suite_layout.dwg`, 10 Nov, [`blind_run_suite_revit/README.md`](blind_run_suite_revit/README.md)) | **7 of 16 (44 %)** | **Below the 80 % gate**, with the detector as fixed on 28 Oct. 50 % of the openings were found: every hinged door whose swing is drawn whole, and none of the four pocket doors, the two doors cut by the view's crop, the bi-fold door or the wide doorless opening. Seven of the nine failures have one cause: the wall's lines are drawn on across the door opening, so no gap is found. 8 detections were not in the key (all 8 judged not to be openings by two blind auditors): furniture on the wall layer, two recess mouths, a cabinet niche. Nothing was fixed |
| **Presidential suite "Option 3"**, the 3D team's Revit export (`Pres-3.dwg`, 24 Nov, [`blind_run_pres3/README.md`](blind_run_pres3/README.md)) | **New layout: 13 of 13 (100 %) for both door finders** | **Meets the 80 % gate**, both finders frozen and run once. The drawing shares its shell with the fifth drawing (27 Revit elements give one shift), so only the 13 scored openings of the new interior are held out; that is the fair figure, and the sample is small (a finder right 80 % of the time would still get 13 of 13 about 1 time in 18). 0 extras in the new layout. Whole drawing: door finder 1 15 of 17 (88 %, 3 extras), door finder 2 17 of 17 (1 extra), but door finder 2 was developed on the shell's four openings. Two blind auditors agreed with the key on all 10 places and their sweep found nothing it lacks. Nothing was fixed |

### After the fix round (28 Oct): development-set figures, not held out

The general causes the tower test showed were fixed in the detector (rules in `openings.py`, listed below), checked by
independent reviewers, and every drawing was re-run. **These figures are not predictions.** The tower floors were used to
design the fixes, and each limit was swept on exactly these six floors. A fifth drawing has since shown what the fixed
detector does on a new one: the 3D team's Revit export of a presidential suite, run held out on 10 Nov, came out at 7 of 16
right (44 %), mostly because the wall's lines are drawn on across its door openings (`blind_run_suite_revit/README.md`). It is
the company's own export, so a drawing from another office would still be the stronger test. The held-out figures above are
the answer to "does it meet the gate".

| Drawing | Floor | Key | Right | Detections the key does not list |
|---|---|---|---|---|
| Sukhumvit house (`Test Sukhumvit Residence.dwg`) | ground | 41 | 39 | 1 passage. GE-17 (sliding vehicle gate) missed; GW-19 (sliding glass door) merged with the corner glass |
| | upper | 40 | 40 | 1 passage |
| Presidential suite (`layout presidential test.dwg`) | suite | 21 | 20 | 5 passages. D16 (movable glass partition on an overhead track) missed |
| Bank branch, Revit export (`I1201`, `I1202`) | Level 1 | 16 | 16 | 1 passage |
| | Level 2 | 25 | 24 | 0. B2-07 found at 0.875 m where the key says 1.00 m (the key's width is probably wrong: the cross wall is drawn straight through the frame) |
| **Four older drawings** | | **143** | **139 (97.2 %)** | **8** (all passages; 26 before the fix round) |
| Tower, Revit export (`L29.dwg`, `L30.dwg`; key `keys/tower/tower_audited.json`) | floor 29 | 28 | 28 | 2 passages |
| | floor 30 | 26 | 26 | 4 (3 passages, 1 window of 0.6 m) |
| **Tower floors** | | **54** | **54 (100 %)** | **6** (48 before the fix round) |

- Per kind: older drawings: doors 86 of 90, windows 33 of 33, passages 20 of 20; tower floors: doors 44 of 44, passages 10 of 10
  (optional key rows are not counted). The tower key has no scored window: its facade is a curtain wall.
- On the four older drawings **no door or window changed in kind or by more than 1 mm** from the 27 Oct run; 22 passages were removed (12
  Sukhumvit, 4 presidential, 3 + 3 bank) and one bank door is now read from its wall gap (its ends moved 0.05 m). The
  Sukhumvit house and the bank model were rebuilt from the new output (`../cad_test/OPENINGS_CHANGES.md`, `../bank_test/README.md`).
- The 14 detections the key does not list are passages except one 0.6 m window (L30-025). Passages are open floor anyway: they
  change nothing in 3D, but a product would show them to a reviewer.
- **Door width next to fixed glass is a convention.** The key measures a door in a glass partition by its leaf (0.9-1.0 m) and calls
  the glass beside it a glass wall; the detector now does the same. Measured from wall end to wall end instead, four L29 doors are
  1.2-1.4 m: with the detector's rule the tower is 54 of 54 under the leaf convention and 51 of 54 under the wall-end one; without
  the rule 50 of 54 and 53 of 54. Either way it is above 90 %, but which one the 3D team wants should be confirmed.
- Three drawing styles with different layer conventions: the Sukhumvit house (`WALL`, `WIN`, `DOOR`, and xref layers), the
  presidential suite (layers like `A-1.Netcat - tuong`) and Revit exports (AIA layers `A-WALL`, `A-DOOR`, ...; the bank and
  the tower). Each needs only its layer-role file in `mappings/`. A drawing in metres, centimetres, inches or feet gives the same
  result as one in millimetres (the mapping's `units`; checked on three drawings, 28 Oct).

### What the tower test showed, and what was changed

At the held-out run 15 of the 54 key openings were not right (12 for the causes in the table of `blind_run_L29_L30/README.md`,
and three lift doors measured at their clear width of 0.98 m where the key has 1.40 m between the shaft walls) and 48 detections
were not in the key. Each cause is a general one, and each rule below is written in physical sizes (no ids, coordinates or
block names). Rule numbers are those of the docstring at the top of `openings.py` (the short list under "What it reads"
merges some of them).

| Cause | Rule that changed |
|---|---|
| Sliding glass doors in 1-2 cm thin glass screens: the screen is no wall, so no gap was built | 6: a thin screen is no wall for the other rules; a gap at the free end of one is a sliding door when thin leaves on a door layer fill it |
| Lift doors between shaft walls with jamb piers; stair-hall entrances; Revit "Door-Opening" gaps | 2: a jamb return or pier (a stub up to 0.275 m on one face) does not move a wall end. 7: passages beside a stair outline, with a drawn frame, or between two stubs that belong to a wall |
| A cavity slider that cuts a pocket slot in the wall, and a 4.8 m face-mounted slider | 6: leaves drawn as two parallel lines 15-70 mm apart on a door layer, in or beside the wall |
| Doors with fixed glass beside them measured across the whole gap | 4: a door ends at its leaf where fixed glass (0.17 m or more) stands beside it; the glass is recorded in the door's `sidelights` and its evidence |
| Curtain-wall fins, caps and mullions read as windows (22 of the 49 extras) | 5: glass that runs on past a gap's wall ends by more than 0.7 m is the curtain wall's, not the gap's; a glass-only bay needs wall ends in line at both ends; glass beside an uncut wall is no bay |
| Gaps between a wall end and the side of another wall (a partition end across an aisle) read as passages (16 of the 49, and 22 passages on the older drawings) | 7: a passage interrupts a wall line: the wall's faces carry on past it, or a centred wall / pier / column does, or its frame is drawn, or it is a door-wide gap to a flush corner |

Not every cause was fixed the same way: where no geometry tells the cases apart, the rule is written to keep a passage and
leave the question open (see "Limits worth knowing").

### How the fixes were checked

- Six clusters of fixes were made in private copies, each against the six drawings, then merged into one detector.
- Independent reviewers read the merge and tried to break it: two adversarial reviewers on the passage rule and the sidelight rule,
  two blind auditors who judged the passages that the new rule removes (of the 22 passages the rule removes on the older
  drawings, 21 were judged not to be passages by both auditors and one split; of 14 kept passages used as controls, 7 were
  called real by both, 5 not real by both, 2 split), three general reviewers (counterexamples, code and performance,
  fuzzing) and, after their fixes, a last fresh reviewer of the changes made since (it found two regressions in the final
  tolerance edits, both fixed). Their findings are in `fix_round_28oct/reviews/`.
  What they changed: limits moved off the drawn sizes (0.20 m walls, 1.40 m openings, 0.25 m jamb returns) or given a 0.5 mm
  tolerance (a 0.55 m strip, the 0.05 m tip of an arc, the 0.1 m overlap of a leaf line) so that a result no longer depends on where
  the sheet sits, how it is turned, or on a nanometre of noise; a doorway between collinear walls of different thickness; free-standing thin piers;
  windows drawn slightly into a deep reveal; the double door that fell apart when its two arcs came in the other order
  (the openings no longer depend on the order of the items in the file: tested with eight orders of each tower floor and three
  of every drawing, the same openings to within 5 cm on one window's ends); the unit scale applied before de-duplication; two
  crashes (a small self-crossing outline, a failed union of near-degenerate wall pieces); a strip search 4 times faster on 800
  thin screens.
- `run_all.py` re-runs all six drawings from this folder and scores them (41 s with the marked plans). The 27 Oct results are kept
  in `output_original_detector_27oct/`; the new ones are in `output/`.

## Door finder 2 (`openings_v2.py`, the second fix round, 17-18 Nov 2026): development-set figures, not held out

The held-out test of 10 Nov on the 3D team's Revit suite (7 of 16) had one main cause: the wall's lines are drawn on
across the door opening. Door finder 2 answers it with six general rules. It is a separate file, a full copy of
`openings.py` with the rules added. `openings.py` (door finder 1, sha1 `14a570251f6d`), `geomkit.py` and
`tools/prims.py` do not change. The design (`../app/docs/doors/DESIGN.md`) has the app vendor door finder 2 beside door
finder 1 and use it for new drafts; saved versions do not change. The record of the round is `fix_round_17nov/`, which
holds the diff, the gate, the blind audit, the tools and the outputs.

**The six rules.** Each reads the drawing's own evidence in physical sizes, with no ids, coordinates or block names.
Each new limit is a named constant with its measured range, 47 in all (`RULE_CONSTANTS`). Each rule can be switched off
(`RULES`), and with all six off the records are door finder 1's.

| Rule | What it reads |
|---|---|
| a | **Wall lines carried across a door opening.** On the Revit suite the partition's two lines run from frame to frame across every pocket door, both unit doors and two hinged doors, so no gap was found there (the two hinged doors were read from their swings, at the leaf's width). Such a strip is left out of the wall solid when it is door-sized and owned by a door symbol on a door layer (swings that fit it, or a leaf parked in a pocket beyond one end), framed at both ends, alone there, and the wall goes on beyond both ends |
| b | **A swing cut by the drawing's edge.** When an arc's open end lies on the floor's edge (the view's crop), its leaf is looked for square to the closed tip |
| c | **A bi-fold drawn folded.** Two or more leaves in a zigzag, stacked against a wall end and filling 70 % of a gap, are a folding door |
| d | **A dashed head across a doorless opening.** Dashed lines along both faces, covering 95 % of each, count as the drawn frame |
| e | **Loose furniture on a layer declared as walls with furniture.** The mapping's `"wallsWithFurniture"`, a tick on the app's Layers step. On a declared layer, wall items that touch no wall fill, column or door lose the wall role. Never applied to an undeclared layer: applied to every layer, the older drawings lose four openings |
| f | **The mouth of a recess.** A passage with a door or window 0.05-0.85 m behind it, parallel, covering 80 % of it, is not an opening |

Beside the records, `extras()` lists the door symbols no opening used and why each was dropped (the app's door-symbol
flag), the swing items, and the items rule (e) read as furniture. As a script, door finder 2 writes them in a `floors`
block next to `openings`; `tools/score.py` reads only `openings`. Input errors raise `ValueError`.

**The figures (development set, `fix_round_17nov/reviews/gate.txt`):**

| Set | Door finder 1: right (extras) | Door finder 2: right (extras) |
|---|---|---|
| Four older drawings | 139 of 143 (8) | **139 of 143 (7)** |
| Tower L29, L30 | 54 of 54 (6) | **54 of 54 (4)** |
| Revit suite, layer 0 mapped as wall | 7 of 16 (8) | **15 of 16 (6)** |
| Revit suite, layer 0 also declared as holding furniture (`mappings/suite_revit.json`) | 7 of 16 (8) | **15 of 16 (1)** |
| Revit suite, the owner's draft roles (layer 0 = other) | 5 of 16 (2) | **7 of 16 (2)** |

- **On the older drawings and the tower only three passages change, and all three go.** They are recess mouths that
  were never openings: Sukhumvit ground-030, L29-020 and L30-028. Nothing else changes in any field; the ids after a
  removed passage renumber.
- **On the suite** door finder 2 finds the four pocket doors, the two doors cut by the crop and the 1.975 m doorless
  opening, and reads two hinged doors at their full opening.
- **SR-03, a bi-fold behind wardrobe joinery, is the one miss.** With its five joinery lines set aside (a staff fix),
  rule (c) reads it and the suite is 16 of 16.
- **Under the owner's draft roles** the doors stand in no mapped wall, so the gain is the two unit doors only.

**How it was checked (`fix_round_17nov/README.md`):**
- Every record of ten floor runs was compared with door finder 1's in every field at 1 mm: the 30 changes are all on
  a written list of 21 accepted changes, each naming its rule.
- Bounds were set equal to the figures above.
- 19 synthetic scenes passed, among them a critic's three counterexamples and the cut doors turned 17 and 45 degrees.
- Stress: each rule alone and all together, under item and layer order, moves, turns, a mirror, noise and units.
- A sweep of every constant: none changes a record at +-5 %.
- Speed: at most 1.22 x door finder 1 per drawing.
- Two blind auditors judged 17 places, shuffled and never told a finder exists. Both called the three removed passages
  not openings and accepted every entry of the list, so the rules stayed as they were.

Merged stress showed three known differences, all on the suite with layer 0 declared and under 1 mm of noise; they
are under "Limits worth knowing" below.

**Run it** like `openings.py`:

    python -B openings_v2.py mappings/suite_revit.json out.json [--png DIR]

Its outputs are in `output_v2/`: the six drawings, and the suite declared and with its first-run mapping.

**After the app's review (19 Nov).** The round's one review found ordinary drafting cases that the eight floors do not
have, and door finder 2 was changed for them; its sha1 is now `0b9b7f77f77a`. Rule (a) no longer widens a door on a
short front drawn in lines only (the opening must fit the symbol and must not run into the notch under a cross wall;
frame lines must stand within 0.03 m of the stretch ends, `CARRIED_FRAME`, was 0.10); a parked leaf counts only when
its pocket is closed past the leaf. Rule (f) drops a passage only when the recess behind it is closed on both sides,
so a doorway across a narrow corridor stays. Rule (c) reads a folded chain only where door finder 1 has no reading of
its own, and `FOLD_ANGLE` is 40, off the commonly drawn 45. `extras()` lists as "lines across" only the doorway's own
pieces, gives no row for a pocket door drawn open and one row for a leaf drawn with three lines. The gate was run again
with the same tools: every record of the nine runs equal at 1 mm, synthetic 19 of 19, stress as before (the same three
known differences). The record is `../app/docs/doors/contract-issues/OR.md`, section 4; `fix_round_17nov/` keeps drop
1's record and notes the change.

## What it reads

The drawing is flattened to a cache (`<name>/prims.pkl`, made by `tools/prims.py` from the DXF) with every block unpacked.
The only per-drawing input is the **layer-role file** in `mappings/<name>.json`: which layers are wall, column, glass,
window, screen (grilles and louvres: never glazing), door, stair, and which to ignore. Everything else is read from the
geometry on any layer: no block names, no coordinates, no handles. All lengths in the rules are physical sizes in metres.
The rules are written out at the top of `openings.py`; in short:

1. the wall solid is built from wall-layer fills, thin closed outlines and face lines paired 4-45 cm apart;
2. gaps are found along wall strips from the end of one strip to the next wall material;
3. door swings (arcs on any layer) are matched to gaps; a swing in no gap is a door from the symbol;
4. glazing (parallel lines on window / glass layers) glazes a gap, or makes a bay, a window in a drawn-through wall, or a
   glass wall (not an opening); a door ends at its leaf where fixed glass stands beside it;
5. other contents of a gap: sliding or pocket doors, lift doors, frame-only units, openings over low walls, screens;
6. an empty gap is a passage only when it looks like one, and a passage interrupts a wall line;
7. duplicates are fused (door over window over passage).

Output: `{"openings": [{id, floor, kind, subtype, a, b, width, wallThickness, host, hinge, swing, confidence, evidence,
eitherKind, glazing, sidelights (doors with fixed glass beside them only)}]}` with `a` and `b` on the wall centre line at the
faces of the wall ends, in drawing metres. `eitherKind` marks floor-to-ceiling sliding glazing that the plan cannot tell apart as
door or window (both become glass in 3D). `glazing` is where the glazing lines lie across the opening, so a 3D pane can stand
on the drawn glass. `sidelights` lists the fixed glass cut off beside the leaf (ends and layers): nothing builds it yet.

## Run it

Python with `ezdxf`, `shapely`, `numpy`, `matplotlib`. From this folder:

    # once per drawing: DWG -> DXF with LibreDWG 0.14 (see ../cad_test/src/README.md), then the flattened cache
    mkdir bank1
    dwg2dxf -y -o bank1/plan.dxf "../I1201 - LEVEL 1 GENERAL ARRANGEMENT.dwg"
    python -B tools/prims.py bank1             # sukhumvit | presidential | bank1 | bank2 | l29 | l30 -> bank1/prims.pkl

    python -B openings.py mappings/bank1.json out.json --png outdir      # one drawing, with marked top-view PNGs
    python -B run_all.py [OUT] [--png] [--only sukhumvit bank1 ...]      # all six drawings, merged and scored
    python -B tools/score.py keys/final/all.json last_run/all_older.json
    python -B tools/score.py keys/tower/tower_audited.json last_run/all_tower.json

`tools/prims.py` looks for `<name>/plan.dxf` and writes `<name>/prims.pkl` in this folder, or in the folder named by the
environment variable `OPENINGS_DATA` (use that to keep the large derived files out of the project: the presidential DXF
is 105 MB). The Sukhumvit cache also needs `sukhumvit/regions.json` (kept here; the same file as
`../cad_test/src/regions.json`). The DXFs and caches are not kept in the project. Any other drawing name tags its items with its
own name (one plan per file), which is how `l29` and `l30` work.

Run on all six drawings on 28 Oct 2026 from this folder: 41 s with the marked plans (about 20 s without), and the
output is the same as `output/`. A floor with thousands of walls takes much longer (the cost grows with the square of the
drawing; a reviewer measured 129 s of CPU for 10 copies of L30 side by side); the detector warns when a floor takes over 60 s.

To add a drawing from another office: convert it, write its `mappings/<name>.json` (copy the closest one and change the
layer lists; `mappings/bank1.json` is the shortest), add its area tag in `tools/prims.py` (or give the mapping an `areas`
entry, see below), run it and look at the PNGs. **Map window layers as `window`, and curtain walls and partitions as `glass`:**
glass-role glazing is held to the stricter curtain-wall tests, so a corner window drawn on a glass-role layer is lost.

## The answer key

`keys/final/all.json`: 143 scored openings and 27 optional ones. Optional openings (passage mouths, disputed items) are
not counted either way: finding one is reported, missing one is not a miss. Made independently of the detector:

- Sukhumvit and bank: two labellers worked separately from the drawing alone (each part of a floor, with overlaps), a
  program compared the two lists with the scorer's matching rules, and only the disagreements went to an adjudicator who
  looked at the drawing again. The Sukhumvit door and window heights come from the elevations
  (`keys/sukhumvit_heights.json`).
- Presidential suite: the 22 doors listed by hand when the suite model was built (19 Oct), each checked against the
  drawing and its ends read off the wall faces by a labeller; the passage mouths are optional. This key is the least
  independent of the three.
- Tower floors (`keys/tower/`): two independent labellers per half floor (one geometry first, one pictures first), a third
  geometry-only inventory, a comparison program and an adjudicator for the disagreements only; then a blind audit of the
  detector's extras with known-real openings mixed in as controls, which showed the key was complete (but for one passage, added in
  `tower_audited.json`).
- `keys/disputes/` holds what the comparison program found (agreed openings and disputes) for each part,
  `keys/parts/` and `keys/provisional/` the first version of the key (before adjudication), `keys/final/` the adjudicated
  key (each `parts/*.json` there carries a note on how its disputes were decided). The labellers' own lists and the
  adjudicators' reports are in `history/`.

`tools/score.py` is the referee: one-to-one matching per floor (centre within 30 cm or 30 % of the width, same wall
direction), then width and class. `tools/three_way.py`, `combine_keys.py` and `compare_labels.py` made the key;
`tools/render.py` draws a drawing by category with a metre grid; `tools/analyze_any.py` lists layers, units and blocks of a
new DXF.

## Files

| | |
|---|---|
| `openings.py`, `geomkit.py`, `render_openings.py` | The detector (sha1 of `openings.py` starts `14a570251f6d`; the 27 Oct version, `730a29203309`, is in `blind_run_L29_L30/frozen_code/`), its geometry helpers and the PNG marker |
| `run_all.py` | Runs all six drawings, merges, scores (older four against `keys/final/all.json`, tower against `keys/tower/tower_audited.json`). Writes to `last_run/` unless you name another folder |
| `mappings/` | The layer-role file of each drawing (the only per-drawing input) |
| `mappings_with_areas/` | The same four with an `areas` entry (where each plan sits on the sheet). They give identical results and would remove the per-drawing code in `tools/prims.py`; kept apart because the Phase 0 rule is "layer roles only" (an open question) |
| `tools/` | `prims.py` (drawing reader), `score.py`, the key-making tools, `render.py`, `analyze_any.py` |
| `keys/` | The answer keys, how they were made, the elevation heights; `keys/tower/` is the key of L29 / L30 with the labellers' lists and the blind audit |
| `output/` | Results of 28 Oct 2026 (after the fix round): per drawing, merged, scores, marked PNGs |
| `output_original_detector_27oct/` | The results of the detector as it was on 27 Oct (four older drawings), for comparison |
| `blind_run/` | The frozen code and the output of the blind bank run (39 of 41) |
| `blind_run_L29_L30/` | The held-out test on the fourth drawing (tower floors L29, L30): frozen code, both mappings, outputs, scores, README |
| `blind_run_pres3/` | The held-out test of both door finders on the sixth drawing (`Pres-3.dwg`, 24 Nov): frozen code, the mapping and its helpers, the sealed outputs, scores as made and audited, the diagnosis, `result_marked.png`, README; its key is `keys/pres3/` |
| `fix_round_28oct/` | What the fix round changed and how it was reviewed: the diff of `openings.py` and `geomkit.py` against the frozen code, the six cluster patches, the reviewers' findings, the checks |
| `openings_v2.py` | Door finder 2 (sha1 starts `0b9b7f77f77a` since the app's review of 19 Nov; drop 1 was `71f71477fed1`): `openings.py` with the six rules of the second fix round and `extras()`; it imports the same `geomkit.py` and `tools/prims.py` |
| `output_v2/` | Door finder 2's output for the six drawings, the Revit suite declared (`suite_revit_openings.json`) and with its first-run mapping (`suite_revit_first_run_openings.json`), with the logs of what the rules did |
| `fix_round_17nov/` | The second fix round: the diff against `openings.py`, the gate (records at 1 mm, synthetic scenes, stress, sweep), the blind audit, the tools, door finder 2's outputs and score files, the declared mapping |
| `history/` | Reports of the agents that labelled, adjudicated, reviewed and fixed (JSON). Written while the work was in a temporary folder: the file paths in them (and in the method notes of `keys/final/parts/`) point there and no longer exist |
| `sukhumvit/regions.json` | Where the two Sukhumvit plans sit on the sheet (input of the cache step) |

## Running a new drawing held out (the procedure used for the bank and for L29 / L30)

To keep a figure honest, run a new drawing the way the bank branch and then the tower floors were run:

1. Convert the DWG to DXF and make its cache (see "Run it"). Write its `mappings/<name>.json` from its layer list only:
   which layers are wall, glass, window, door, screen, stair, ignore. Do not change `openings.py`.
   Read what is on the layers, not only their names: on L29 / L30 three layers called `A-DETL-*` held the door swing arcs, leaf
   outlines and jamb lines of the doors in the linked models, and ignoring them from their names cost two doors.
2. Run it and keep the output exactly as it comes out, unseen. That is the held-out figure.
3. Have its doors, windows and passages listed without looking at that output (two labellers working apart, a comparison
   program, an adjudicator for the disagreements only: how `keys/` was made), then score it with `tools/score.py`. Then audit
   the disagreements blind (anonymous candidate places with known-real openings mixed in as controls), which is how L29 / L30
   showed that the key was complete and that 45 of 49 extras were false.
4. Only then look at what was wrong and fix it with general rules (no ids, coordinates or per-drawing exceptions), and check
   that the six floors above still score as before and that no older drawing's detections change (run every drawing and compare
   with the previous outputs). From then on the new drawing is a development-set drawing.

Where each plan sits on a sheet that holds several plans is still set in code (`tools/prims.py`) for the first three
drawings; a drawing with one plan per file, like the bank's, needs nothing. `mappings_with_areas/` shows the alternative (an
`areas` entry in the mapping). The owner had no answer on this (27 Oct), so mappings keep layer roles only.

## Limits worth knowing

- **Found by the sixth drawing's held-out run (24 Nov), not fixed** (`blind_run_pres3/README.md`): door finder 2's rule (b)
  (a swing cut by the view's crop) measures from the outer edge of everything drawn, so a sheet frame drawn on a kept layer
  (here on layer 0, 3.5 m outside the crop) stops it from firing; it was not needed there, but a door readable only from a
  cut swing would be lost on such a sheet. Pocket leaves drawn as loose lines and parked with only 0.06 m inside the
  opening are read as passages of the right width (both finders need 0.10 m); with the leaves moved 0.05 m further into the
  opening (a test on a copy), both read as sliding doors, but one pocket door is then reported twice, once on each half of a 0.5 m wall, and the two are not merged.
- **The fifth drawing was run held out on 10 Nov and came out below the gate: 7 of 16 right** (the 3D team's Revit export of
  a presidential suite, `blind_run_suite_revit/README.md`). What it showed, none of it fixed in door finder 1 (door finder 2 fixes most of it: see "Door finder 2" above): wall lines drawn on across a door
  opening (every pocket door, both unit doors, one hinged door) leave no gap, so the door is missed, or read from its swing at
  the width of its leaf; a door whose swing is cut by the view's crop is not read from its symbol; a bi-fold door is not a
  door the detector knows; a doorless opening of 1.975 m that ends at a flush corner is dropped (the limit under "Passages
  next to walls"); furniture on a layer that has to be mapped as wall makes false passages; the mouths of door recesses and
  an equipment niche are reported as passages. Every figure after the fix round is still a development-set figure, and that
  drawing is the company's own: a drawing from another office would still be the stronger test.
- The 14 detections the key does not list are passages (one window). They cost nothing in 3D (passages are left as they are), but a
  product would show them to a reviewer. Whether passages should be reported at all is a question for the owner: a passage adds no
  object in 3D.
- **Passages next to walls.** The rule that a passage interrupts a wall line drops: a doorway beside a cross wall thicker than 0.225 m
  with the wall carrying on beyond it (no geometry tells it from a corridor crossing), a flush-cornered gap wider than 1.45 m, and
  a far wall turned more than 2 degrees off the line (a kinked facade). It keeps thick-cornered, ragged-end and framed mouths. All
  of the limits are in the comments of `openings.py` with the case that fixed them and the range over which the six floors do not
  mind.
- **Layer roles matter.** Glass-role glazing is read with the curtain-wall tests: a window drawn on a glass-role layer that runs
  on past its wall ends by more than 0.7 m, or a corner window with a post-less glass corner, is dropped (Sukhumvit's two corner
  windows are lost when its window layer is mapped as glass: 137 of 143). Fixed glass beside a door is only recognised on window
  and glass layers, and only when drawn as lines of 8 cm or more (not hatch).
- Door and sliding-door evidence: two parallel lines on a door layer 15-70 mm apart that fill a gap read as a sliding leaf, so
  a threshold or track drawn the same way would too. A leaf longer than 2 m beside a thin glass screen is not read.
- Movable partitions on a track (D16) and site gates (GE-17) are not found; a sliding glass door that is drawn as one run with
  fixed glass beside it comes out as one wide window (GW-19).
- **Noise and placement** (stress tests of 28 Oct, `fix_round_28oct/reviews/round3_fuzzing.json` and the notes in
  `fix_round_28oct/README.md`). Moving every vertex at random by 1 nm to 1 micrometre changes 8 of the 2,260 openings read in ten
  runs of the six drawings (one Sukhumvit pocket door whose ends move by 5 cm); the 27 Oct detector changed 32-41. With 1 mm of
  noise 81 openings change (119 before), and noise of 1.5-10 mm never stopped a drawing (72 runs). Moving a drawing by 100 km, by
  1,000 km or to 5,000 km north changes at most that pocket door; rotating it by 17, 45, 135 (mirrored) or 301 degrees
  changes only the presidential suite's double door (1.60 m or 1.52 m). Both are doors read from a swing or leaf symbol
  on a rounding knife-edge that was not tracked down.
- **Fragile by design, found by the reviewers and left as they are:** a gap's direction is taken from one short wall-end face, so
  1-3 mm of noise on a 3.5-17 cm wall end tilts the gap by up to 2 degrees and the new squareness tests can fail (five tower
  passages, among them the Door-Opening L29W-06, are the first to fall out, with 1.5-5 mm of noise); the 3 cm strip floor sits 5 mm under two 3.5 cm reveals that two keys rest on;
  the facade-glass test needs the glass to stay one long band (7 of 16 runs at 3 mm add a false window on the tower); leaves, glass
  panes and screens are read from single line segments, so lines an exporter cuts in two cost the merged detector 4 tower and 4
  older openings in a reviewer's test that split every line at a random point; several limits (door-wide 1.45 m, jamb return, 3 cm strips) each rest on one or two drawings.
  A uniform 10 % resize of the drawing kept the tower at 54 of 54 in a reviewer's test of the 27 Oct merge, 20 % did not: the limits are
  physical sizes, so a drawing in the wrong units is not read.
- **A bay window's line rests on a 0.15 m limit with no tolerance** (both door finders). A bay facet in no gap takes
  its window line from the wall solid's section 5 cm beyond the facet's end: the first interval that comes within
  0.15 m of the glazing band. At one of the Revit suite's curtain-wall bays, the 0.807 m facet at (12.93, 11.82), that
  interval ends 0.2 mm inside the limit (0.1498 m). Under 1 mm of noise the next interval is taken, and the line jumps
  0.29 m. Door finder 1 moves the suite's other bay windows by 0.22-0.29 m under the same noise, and this one under
  other variants. Door finder 2, with layer 0 declared as holding furniture (rule e), changes the wall solid there as
  designed. That exposes this facet under the noise too: 2 of the 10 runs with 1 mm of noise, a known difference of
  the second fix round (`fix_round_17nov/README.md`). The opening is optional in the key, and no score changes on the
  drawing as drawn.
  Left for a later round: give the limit its 0.5 mm tolerance, or take the interval nearest the band line.
- **Two wall faces pair only if the far face is straight over its whole length** (both door finders). `find_strips`
  pairs opposite faces only when both ends of the far face lie within 1 cm of the near face's line, and the thinnest
  pairing wins. So a long face can stop a short one from pairing. On the Revit suite with layer 0 declared, rule (e)
  reads a 0.28 m stub as furniture, which leaves the partition's face one 6.95 m edge. A short pier's face turned
  0.09 degrees against it (11 mm over 6.95 m) then no longer makes its strip, and the gap and the door beside it are
  lost: SR-02, a 1.10 m pocket door, in 1 of 5 runs with independent 1 mm noise. That the pier's face no longer pairs
  was read from the code and the printed edges; the loss itself was checked. Door finder 1 never finds SR-02 (its wall
  lines run across), so only door finder 2 shows it. It belongs with "a gap's direction is taken from one short
  wall-end face" above, and is a known difference of the second fix round. Left for a later round: measure the far face
  over the overlap only.
- Scanned or PDF-only drawings are out of scope (no geometry to read).
- Windows: windows in the older drawings were all found, but the tower key has no scored window, so window recall on a curtain
  wall building has not been measured.
