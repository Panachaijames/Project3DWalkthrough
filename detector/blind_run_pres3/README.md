# Held-out test on the sixth drawing: `Pres-3.dwg`, presidential suite "Option 3", Revit export (24 Nov 2026)

`Pres-3.dwg` (1,049,710 bytes, AC1027) was uploaded by the owner on 24 Nov 2026 (the app's store, project `test2`). It is
a Revit export (AIA layers, millimetres, one plan per file) of a hotel presidential suite, 23.5 x 13.1 m: the suite's
rooms, the corridor in front of it with its service risers and the doors of two neighbouring units, and six
curtain-wall bays. Every wall, the suite's partitions included, is on `A-WALL`, drawn filled. **It is the fifth drawing's
suite again in a new interior layout**: the same Revit model's shell, with the same elements at the same places (see
"The shared shell" below), and new rooms inside it. The DWG to DXF conversion lost nothing (all 15,915 entities, every
type, layer and handle the same as in LibreDWG's own dump of the DWG). Both door finders were frozen before the
drawing was converted: door finder 1 (`openings.py`, sha1 `14a570251f6d`) and door finder 2 (`openings_v2.py`, sha1
`0b9b7f77f77a`). Every figure below is a held-out figure: the finders ran once, and nothing was fixed after.

**Result: door finder 1 has 15 of the 17 scored openings right (88 %), door finder 2 all 17 (100 %), against the key as
made and against the audited key alike. Both meet the 80 % gate on this drawing. The fair held-out figure is the 13
scored openings of the new interior layout: 13 of 13 right for both finders (11 of 13 with the key's kind), and no
detection the key does not list.** The other 4 scored openings are in the shell the drawing shares with the fifth
drawing, on which door finder 2 was developed from 17 Nov: there door finder 1 misses the two unit doors again and door
finder 2 finds them, exactly as on the fifth drawing, and every extra of either finder lies there too. On the new
layout the two finders gave the same openings. `result_marked.png` shows the result on the plan.

| | Scored | Found (right place) | Right (width and class) | Right, by kind | Same kind as the key | Extras |
|---|---|---|---|---|---|---|
| Door finder 1, key as made | 17 | 15 (88 %) | 15 (88 %) | doors 14 of 16, passage 1 of 1 | 13 | 3 |
| **Door finder 1, audited key** | **17** | **15 (88 %)** | **15 (88 %)** | **doors 14 of 16, passage 1 of 1** | **13** | **3** |
| Door finder 2, key as made | 17 | 17 (100 %) | 17 (100 %) | doors 16 of 16, passage 1 of 1 | 15 | 1 |
| **Door finder 2, audited key** | **17** | **17 (100 %)** | **17 (100 %)** | **doors 16 of 16, passage 1 of 1** | **15** | **1** |

Split by where the opening lies (audited key; `diagnosis/shared_shell.py`):

| | In the shell shared with the fifth drawing: 4 scored (P3-14 to P3-17) | **In the new interior layout: 13 scored (P3-01 to P3-13): the fair held-out figure** |
|---|---|---|
| Door finder 1 | 2 of 4 right (the unit doors P3-16, P3-17 missed); 3 extras | **13 of 13 right (100 %)**, 11 of 13 with the key's kind; 0 extras |
| Door finder 2 | 4 of 4 right (development openings for this finder); 1 extra | **13 of 13 right (100 %)**, 11 of 13 with the key's kind; 0 extras |

- **Which figure is the fair one.** For door finder 2 the 4 shell openings and the 3 places of the extras are
  development openings: it was built on these same elements at these same places, and it reads them here exactly as it
  did on the fifth drawing. So door finder 2's whole figure, 17 of 17, is not a held-out figure; its held-out figure is
  13 of 13. Door finder 1 was frozen on 28 Oct, before either drawing existed, so all 17 are held out for it in the
  strict sense, but its shell part repeats the test of 10 Nov with the same result. The new evidence for both finders is
  the new layout's 13 of 13.
- **Small numbers.** 13 openings make a coarse figure: one opening is 8 points. A finder that is right 80 % of the time
  would still get all 13 right about one time in 18 (0.8^13 = 0.055). 13 of 13 is a clear pass, not a measured rate.
- **Kinds.** Both finders read the two pocket doors at the ends of the TV wall, P3-05 and P3-07, as doorless openings
  of the right width. The scorer counts that as right (both are walkable gaps; a door or not is a height setting), so
  it costs no RIGHT figure, only the count by kind: 11 of 13 on the new layout.
- **Optional entries** (25, not counted either way): both finders match the same 20 with the same records. They are the
  three glass-screen doors (0.70 m, right), the 15 facets of the five north bays (as windows of the right width, which
  the finders call sliding), and the two riser doors cut by the crop (half of each, 0.90 m of 1.80 m). Not found: the
  cupboard's folding door P3-18, the open side P3-24 and the three facets of the west bay. The causes are below.
- **Other readings of the key** (the ones its README names; `../keys/pres3/audit/score_variants.py`, printed in
  `score_variants_output.txt`; door finder 1, then door finder 2). Suite only, the four corridor doors optional: 13 of
  13 for both. Glass-screen doors scored: 18 of 20 and 20 of 20. The cupboard door scored, or the open side scored: 15 of
  18 (83 %) and 17 of 18 (94 %). Every facet scored as a window: 30 of 35 (86 %) and 32 of 35 (91 %). Only one reading
  takes a finder below the gate: the two cropped riser doors scored at their full 1.80 m give 15 of 19 (79 %) and 17 of
  19 (89 %), and the key's spec makes those two optional either way (O2).

## What was done, in this order

Times are local (+0700) on the owner's PC, from the run record and the file times.

1. **Frozen code** (10:32:38). `frozen_code/` holds both finders, `geomkit.py`, the cache tool and the PNG marker,
   copied before the DWG was copied or converted. The hashes were checked just before and just after the runs, and once
   more at the end of this test (15:41): the files in `detector/` are still the same, and no tracked file changed.
2. **The drawing** (10:33-10:35). Copied from the app's store, converted with LibreDWG 0.14 (1.1 s), checked against
   LibreDWG's own JSON dump (nothing lost), cached (8.7 s, 26,054 items, all tagged `pres3`). Drawing and DXF stay in the
   scratch folder.
3. **Layer mapping** (10:35-11:02, `mappings_first_run/`, with notes on all 42 layers), from the layer list and a picture
   of every layer. 39 layers have a role; three have none on purpose and are read as context: layer `0`, `A-DETL` and
   `I-DIMS`. The decision that matters, the other way round from the fifth drawing: layer `0` is not wall, because every
   partition is on `A-WALL`, drawn filled, and layer `0` only repeats them as outlines next to furniture, joinery and
   the sheet's frame. `A-DETL` keeps the dashed head of the doorless opening P3-04.
4. **One run of each finder** (11:03:22, 1.77 s; 11:03:24, 1.48 s), outputs kept untouched in `output_first_mapping/`
   and not looked at until the answer key existed. The session that ran this ended at about 11:05, and nothing was done
   until 13:36. Then the main session, which wrote no part of the key, printed the first 600 bytes of door finder 2's
   log by mistake; nothing from it was passed on, and the outputs themselves stayed unopened (`run_record.md`).
5. **Answer key** (13:38-14:34, `../keys/pres3/`), made without any detector output: one agent described the drawing
   (42 candidate places with their ends, 18 of them curtain-wall facets, and 7 places set aside; 63 pictures); three
   lists were made apart (geometry first, pictures first, a geometry-only march along every wall run); a program
   compared them with the scorer's matching: 42 places, 42 agreed, no dispute. Result: **17 scored openings** (16
   doors, 1 passage) and 25 optional ones. The lists agree so closely partly because all three read the description's
   list of places first, so their independence is weaker than on 10 Nov; the blind audit is the check of completeness.
6. **Score, then the audit set** (14:36-14:48): 10 anonymous places (the 3 places of the extras, the 4 key openings a
   finder missed or read as another kind, 3 controls found right by both), each with a close-up, shuffled.
7. **Blind audit** by two independent auditors (14:49-15:09), below.
8. **This step** (15:17-15:43): the audit applied to a copy of the key (`../keys/pres3/audit/analyze_audit.py`), both
   finders scored again, the check of the shared shell, the causes checked with the frozen code (`diagnosis/`), the
   picture, this README.

From freezing the code to the auditors' verdicts: 4 h 37 min by the clock, of which about 2 h 30 min was the pause
between steps 4 and 5; about 2 h 5 min of work. The table at the end has each part.

## The shared shell: which openings are really new

The prep step noted that this drawing might share its shell with the fifth (`presidential suite_layout.dwg`, keys and
run in `../keys/suite_revit/` and `../blind_run_suite_revit/`). Checked from both drawings' geometry and keys
(`diagnosis/shared_shell.py`, printed in `shared_shell_output.txt`, drawn in `shared_shell.png`):

- **The same Revit model.** Block names in a Revit export carry the element's id. 27 blocks appear once in each
  drawing with the same name, and all 27 give the same shift from the fifth drawing's coordinates to these, x +149.4969 m
  and y -117.7835 m, to 0.1 mm, with no turn and no mirror. With that shift, 86 of this drawing's 209 block inserts
  stand at the same point in the fifth drawing with the same name, turn and mirror: the six columns, 18 curtain-wall
  panels and 30 mullions, 24 blocks of curtains and fittings, the base building's wall block, the fire-hose cabinet,
  and all six door blocks of the fifth drawing (the two unit doors, the three riser double doors, the single riser
  door).
- **The same shell walls.** The fifth drawing's shell (its `A-WALL` and `S-COLS` fills, 8.36 m2; its suite partitions
  are on layer `0` there) lies inside this drawing's walls but for 0.0125 m2 (two small pieces near x 170.2).
- **A new interior.** 58 % of this drawing's wall area beyond that shell is in no wall of the fifth drawing, and 59 %
  of the fifth drawing's suite partitions are in no wall of this one. The suite's own doors are new elements: three
  800 mm door blocks, the entrance double door (now a block, 0.05 m further west than the fifth drawing's), three D13
  pocket-door blocks, three glass shower doors, and doors drawn as lines.
- **The split of the key.** A key opening is counted in the shared shell when the fifth drawing's key has the same
  opening (same kind, both ends within 1 cm) and the same element draws it. That holds for **4 scored openings**, the
  corridor doors P3-14 (riser double door), P3-15 (riser door) and the unit doors P3-16 and P3-17, and for 20 optional
  ones (the two cropped riser doors and the 18 facets). The other **13 scored openings** and 5 optional ones are in
  the new layout: none of them is the same opening in the fifth drawing's key. The nearest are the entrance P3-08,
  which stands where the fifth drawing's entrance stood but 0.05 m off and drawn by another block, and P3-12, which
  replaces a 0.80 m door 0.10 m further north with a 0.935 m one.
- **The extras are all in the shell.** The fire-hose cabinet gap and the two recess mouths stand on the fifth
  drawing's shell walls, and each finder reported the same detection there on the fifth drawing.
- **The same geometry, the same reading.** Where the surroundings are the same too (P3-15, P3-16, P3-17, and the walls
  at the three extras), both finders read this drawing exactly as they read the fifth (`shared_shell_output.txt`,
  section 5). The comparison is with door finder 1's held-out output of 10 Nov and with door finder 2's output for the
  same first-run mapping in `../output_v2/`. Both outputs were reproduced exactly by running the frozen finders again on
  the fifth drawing's cache (24 Nov, in the scratch folder). P3-14 stands beside a corridor wall that the new layout
  changed: both finders read it from its wall gap here and from its two swings, 0.24 m off its wall line, on the fifth
  drawing. It is right on both.

## What goes wrong

| Cause | Finder | Openings | What happens |
|---|---|---|---|
| **Wall lines drawn on across a door opening, and a swing cut by the view's crop** (the shell) | door finder 1 | **P3-16, P3-17** (missed) | The cause of 10 Nov, on the same two doors. `A-WALL`'s two face lines run on across each unit door between its frames (0.10 m apart, 0.90-0.93 m long). The finder pairs two wall-layer lines 4-45 cm apart into wall, so the wall solid covers 100 % of each opening and no gap is found. The swing could still make a door from its symbol, but the view's crop at y -117.775 cuts each arc (r 0.93 m, 60 of 90 degrees drawn) and its leaf, so no leaf is found and no door is read. Door finder 2 finds both at 1.000 m: its rule (a) leaves the two strips out of the wall solid ("owned by a swing"), and the swing goes to the gap, as on the fifth drawing |
| **A pocket leaf drawn parked all the way into its pocket** (new layout) | both | **P3-05, P3-07** (read as passages of the right width, so RIGHT) | The two pocket doors at the ends of the 0.5 m TV wall are drawn as loose lines, not blocks. Each leaf is four `A-DOOR` lines, 0.04 m thick and 1.20 m or 1.00 m long, parked fully open: only 0.06 m of it stands in the opening. Both finders read a sliding or pocket leaf only when at least 0.10 m of it lies inside the gap. Their other rule for a leaf half out of a pocket reads closed outlines only, not four loose lines. The slide arrow drawn in each opening is not read by either finder. With nothing read in it, the gap passes the passage rule: a doorless opening of the right width. The pocket also splits the TV wall into two strips of 0.175-0.215 m, and the gap is found on the west one, so the passage lies 0.14-0.16 m off the key's line (inside the scorer's 0.30 m). The three D13 pocket-door blocks, whose leaves reach 0.11 m into the opening (the description's measure), are read as pocket doors by both |

**The causes were checked with the frozen code** (`diagnosis/whatif.py`, on copies of the drawing's items; printed in
`whatif_output.txt`). With the four `A-WALL` lines across the two unit doors left out, door finder 1 reads both unit
doors at 1.000 m from their wall gaps: 17 of 17. With the two TV-wall leaves drawn 0.05 m further out of their pockets
(0.11 m in the opening), both finders read P3-05 and P3-07 as sliding doors of the right width. That check also shows
a second weakness that the drawing as drawn hides: P3-05's opening is then found on both strips of the TV wall as well,
0.325 m apart. Duplicates are merged only within half the wall's thickness plus 0.2 m, here 0.29 m, so a second door of
1.00 m appears beside it. These are checks of the causes, not results. Nothing was fixed, and the held-out figures are
15 and 17 of 17.

The diagnosis (`diagnosis/diagnose.py`, printed in `diagnose_output.txt`) also compares the two finders record by
record. Door finder 2 changed four records on this drawing, all in the shell: the two unit doors added (rule a) and
the two recess mouths removed (rule f). It also added the evidence "opening head drawn" to the passage P3-04 (rule d),
whose confidence went from 0.5 to 0.6; door finder 1 had found it already. All other records are the same: kind,
ends (to 1 mm), width, thickness, confidence and evidence. Rules (b), (c) and (e) did nothing here. Rule (b), the swing
cut by the drawing's edge, could not have fired on this drawing. It takes the floor's edge from the smallest rectangle
around every kept item, and layer `0` (read as context) holds the sheet's 31.6 x 21.4 m frame. So the "edge" is the
frame, 3.5 m outside the view's crop. Rule (b) was not needed for the unit doors, because rule (a) and the swings in
their gaps need no leaf. A door whose only reading is a swing cut by the crop would be lost on any sheet that keeps its
frame on a layer the finders read (a limit, not fixed).

**Optional entries**, not counted either way:
- **P3-22, P3-23**, the riser double doors cut by the crop (1.80 m each): both finders read the leaf hinged inside the
  drawing as a single 0.90 m door from its swing. The second leaf is hinged outside the crop, and which end of its arc
  is the closed leaf stays undecided. The same doors came out at 0.90 m and 0.865 m on the fifth drawing.
- **P3-18**, the 2.0 m folding door of the 0.40 m deep foyer cupboard: its leaves are on layer `0`, which has no role
  here, so they are no door leaves to either finder (door finder 2's rule (c) reads door-layer leaves only). The gap is
  found, but as an empty gap from an L-corner it fails the passage rule: the wall does not carry on 0.2 m past its far
  end.
- **P3-24**, the open side into bedroom 2: the gap is found, and judged a mouth, a wall end facing the side of another
  wall.
- **P3-25 to P3-27**, the facets of the west bay: as on the fifth drawing, the bay rule needs a wall end in the
  glazing's own line at both ends of a facet, and each facet has one at most.

## The detections the key does not list

All are passages, and both auditors judged each one not an opening. The key had rejected all three places before any
output was seen (R-01 to R-03). No door or window was reported that is not there.

| Cause | Detections | What the auditors said |
|---|---|---|
| **An equipment niche** (the shell) | both finders: `pres3-010` (door finder 1), `pres3-012` (door finder 2), 0.80 m, the same ends | A fire-hose cabinet stands in a 0.80 m gap of the corridor's 0.20 m south wall, with a closed shaft behind it. The cabinet is on `M-EQPM`, mapped ignore as on the fifth drawing, so the gap looks empty between two wall ends of one wall line, and the passage rule keeps it. Both auditors: a fire-hose cabinet set into the corridor wall (0.9). The same detection as on the fifth drawing, for both finders |
| **Mouths of door recesses** (the shell) | door finder 1: `pres3-016`, `pres3-017` (1.175 m each) | The corridor wall steps back 0.30 m in front of each unit door, between a side wall and a column, and the gap from the side wall to the column is reported as a passage. Door finder 2's rule (f) drops both: a door stands 0.20 m behind each. Both auditors: the mouth of a door recess, the door at its back is the opening (0.85). The same detections as on the fifth drawing |

## The blind audit (`../keys/pres3/audit/`)

10 anonymous places were judged by two independent auditors, who were told nothing of door finders or of where the
places came from. Shuffled with seed 2411, they were the 3 places of the extras (the cabinet gap is one place,
because both finders reported it with the same ends), the 4 key openings a finder missed or read as another kind
(P3-16, P3-17, P3-05, P3-07) and 3 controls found right by both finders (P3-04, P3-02, P3-12).

- **Controls:** both auditors called all 3 real, with the key's kind, width and ends (to 1 mm).
- **Key openings a finder missed or read as another kind:** both called all 4 real doors, with the key's kind, width
  and ends (to 1 mm). P3-05 and P3-07 are pocket sliding doors, as the key says: the misreadings are the finders'.
- **Extras:** both rejected all 3. No verdict was split.
- **Is the key complete?** Each auditor also swept the whole plan for openings that no place describes, leaving out the
  curtain-wall facets: 16 each, all 32 in the key already. Between the places and that sweep, every one of the 17 scored
  key openings was named by both auditors, with the key's kind and width. Of the optional entries, auditor 1 left out
  the cupboard's folding door (its notes call it a cupboard front, and give it as a 2.000 m folding door if counted),
  and auditor 2 left out the open side into bedroom 2 (the floor carries on). The key has both as optional, so that
  changes nothing.

So no key opening was called not an opening by both auditors, and no extra was accepted by both. **The audited key has
the same openings as the key as made** (`../keys/pres3/pres3_audited.json`: a copy with a record of the audit added),
and the scores against it are the same files as before (`score_first_mapping_v1_audited.txt`, `_v2_audited.txt`).
`analyze_audit.py` makes it after checking the hashes of the key, both outputs, both finders' code and the drawing
cache against the secret map, and `audit/audit_result.json` holds every place with both verdicts.

Ways this audit differs from the one of 10 Nov:
1. The script that made the places, with its seed and choice, is in `audit_secret/`, out of the auditors' folder.
   `audit/draw_box.py` let them draw any box of the drawing in the close-ups' style.
2. The auditors could not open the description, `spec.json`, the tiles or the place pictures, which mark the
   describer's candidate places, the source of the key. Seven unmarked pictures were allowed. On 10 Nov the auditors
   could read the description.
3. The tick at each end of a place is yellow outlined in black, so it cannot be taken for part of the drawing.
4. Each auditor swept the whole plan once for openings no place describes.

## How long each part took

The clock times of the steps above; no step logged its own time except the measured ones.

| Part | Clock | About |
|---|---|---|
| Freeze the code, DWG to DXF (1.1 s), conversion check, drawing cache (8.7 s) | 10:32-10:35 | 3 min |
| Layer census, a picture of every layer, the mapping and its notes | 10:35-11:02 | 27 min |
| The two runs and their record (the detection itself: 0.5 s per finder) | 11:03-11:05 | 2 min |
| (pause: no work) | 11:05-13:36 | |
| Description of the drawing, 63 pictures, the spec | 13:38-14:03 | 25 min |
| Three independent lists (at the same time) | 14:04-14:18 | 14 min |
| Comparison, the key, its checks | 14:18-14:34 | 16 min |
| Score and the audit set | 14:36-14:48 | 12 min |
| Two blind auditors (at the same time) | 14:49-15:09 | 20 min |
| Audit result, re-score, the shared-shell check, cause checks, the picture, this README | 15:17-15:43 | 26 min |

## What this drawing tests, and what it does not

- **Both frozen finders on a new interior layout.** 13 scored openings in rooms the finders had never seen: hinged
  doors as blocks and as loose lines, D13 pocket-door blocks, two pocket doors drawn as loose lines, a sliding door read
  from a thin panel, a double entrance door and a doorless opening under a dashed head. Both finders got all 13 right,
  and neither reported anything the key does not list there. Two of the 13 came out as passages, not doors: a new way
  of drawing a pocket door (the leaf parked all the way in), not one the fifth drawing had.
- **Partitions drawn the plain Revit way.** Here every partition is on `A-WALL`, its fill stopping at each opening, and
  no wall line runs on across an interior opening. On the fifth drawing the partitions were on layer `0` with their
  core lines carried across the doors, the cause of most of door finder 1's failures. That is why door finder 1 does so
  much better here: the interior does not have that problem.
- **The layer mapping, made from the layers alone.** Layer `0` was left without a role, the other way round from the
  fifth drawing, and that held: the furniture on it made no false passage (on the fifth drawing it made five).
- **Door finder 2 on a drawing it was not developed on.** On the new layout it changed nothing against door finder 1
  but an evidence line on P3-04. Its gains here, the two unit doors and the two dropped mouths, are all in the shell it
  was developed on. So on this new layout door finder 2 did no harm. But the drawing is no held-out evidence that its
  rules work: rules (a) and (f) acted only on elements it had already seen, and rule (d) only added a line of evidence
  to a passage that door finder 1 found anyway. Rules (b), (c) and (e) were not used at all, and rule (b) could not have
  fired here (the sheet's frame, above).
- **The shell again.** The four corridor doors, the cabinet gap, the recess mouths, the cropped riser doors and the
  curtain-wall bays are the fifth drawing's elements at the same places. They test reproducibility: both finders read
  them as they did on the fifth drawing, but for the two whose neighbouring walls the new layout changed. P3-14 is read
  from its wall gap, not its swings, and is right either way. The cropped riser door P3-23 comes out at 0.90 m, not
  0.865 m, and is optional.

What it does not test:

- **Another office's drawing habits.** This is the company's own 3D team, Revit's own export and the same building's
  model again: the fourth Revit export among the six drawings, the second of this suite. A drawing from another office
  (other layer names, another CAD program, other door symbols) is still the stronger test. Above all, the half of the
  gate that says a second author's file needs only a layer-mapping change is not tested here.
- **Many openings.** 13 new openings make a small sample (above).
- **Windows** (no scored window: the facade is curtain wall only, as on the tower and the fifth drawing), **stairs and
  lifts** (only a stair cut by the crop outside the suite), several plans in one file.

## Files

| | |
|---|---|
| `frozen_code/`, `frozen_code_hashes.txt` | Both door finders as they were run |
| `mappings_first_run/`, `mapping_helpers/` | The layer-role file, its notes on all 42 layers, the layer census, the conversion check, and the scripts behind them |
| `run_record.md` | The runs: commands, times, exit codes, the hashes before and after, and the slip at 13:36 |
| `output_first_mapping/v1/`, `v2/` | The two runs, untouched: the detections (`pres3.json`) and the logs |
| `score_first_mapping_v1.txt`, `.json`, `score_first_mapping_v2.txt`, `.json` | The scores against the key as made (step 6) |
| `score_first_mapping_v1_audited.txt`, `.json`, `score_first_mapping_v2_audited.txt`, `.json` | The scores against the audited key (step 8): the same figures |
| `result_marked.png` | The result on the plan, one panel per finder: scored openings green (right; "read as passage" where a door came out doorless), orange (found, width not right: none) and red (missed), the extras purple, optional entries thin blue (found) or grey dashed (not found); "(shell)" marks what lies in the shared shell |
| `diagnosis/` | `diagnose.py`: what both frozen finders' own intermediate results say at every miss, other kind, extra and unfound optional entry, and what door finder 2 changed against door finder 1 (`diagnose_output.txt`). `whatif.py`: the checks of the causes on copies of the drawing's items (`whatif_output.txt`). `shared_shell.py`: the comparison with the fifth drawing and the split (`shared_shell_output.txt`, `shared_shell.json`, `shared_shell.png`). `mark_result.py`: the picture. They change nothing, and they need the drawing caches, which are not kept in the project (`pres3`, and for `shared_shell.py` also `suite_revit`, made from `presidential suite_layout.dwg` as in "Run it" of `../README.md`) |
| `../keys/pres3/` | The answer key (`pres3.json` as made, `pres3_audited.json`), its README (how it was made, the conventions, the uncertain points), the description and pictures, the three lists, the comparison, and the audit (`audit/`: the instructions, the places, both auditors' verdicts, `analyze_audit.py`, `audit_result.json`, `score_variants.py`; `audit_secret/`: the script that made the places and the secret map) |

To score it again, from `detector/`:

    python -B tools/score.py keys/pres3/pres3_audited.json blind_run_pres3/output_first_mapping/v1/pres3.json
    python -B tools/score.py keys/pres3/pres3_audited.json blind_run_pres3/output_first_mapping/v2/pres3.json

The other scripts run from `detector/` in Git Bash, with `OPENINGS_DATA` set to the folder that holds the caches:
`python -B keys/pres3/audit/analyze_audit.py`, `python -B keys/pres3/audit/score_variants.py`, and
`python -B blind_run_pres3/diagnosis/shared_shell.py`, then `diagnose.py`, `whatif.py` and `mark_result.py` in the same
folder.
