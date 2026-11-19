# Gaps: door finder 2 against the first door finder, drawing by drawing (18 Nov 2026)

Written by the integration step OI (docs/doors/DESIGN.md DR-6.2; the counts DRA-8 and DRA-18 name). **Every figure
here is a development figure**: door finder 2's rules were shaped on these drawings and checked on them. None of them
answers the 80 % gate; the next held-out test is a sixth drawing the finder has never seen (DR-7.9).

Where the figures come from:

* **The finder itself** (keyed doorways right, extras): step OD's gate, `detector/fix_round_17nov/reviews/gate.txt`,
  both finders on the eight floors and on the Revit suite under the three role sets, scored by `detector/tools/score.py`.
* **The builds in the app**, OI's one full run of 18 Nov (`%TEMP%\wt-oi`):
  * `services/builder/tests/test_o_doors_golden.py`: the five drawings built whole with the `-doors` settings;
  * O1's `test_o1_drawings.py` and `test_o1_detect.py::test_door_symbol_flags_per_drawing`, run with `-s` (they print
    their counts; `%TEMP%\wt-oi\logs\o1-counts.txt`);
  * OI's probe of the Revit suite under the three role sets with both finders: the same builds, writer and API checks
    as `test_o1_drawings.py` (`%TEMP%\wt-oi\gaps_probe.py`, result `gaps-probe.json`; every build passed the API's checks).

The Revit suite's three role sets:

* **first-run mapping**: the mapping of the 10 Nov held-out run, layer 0 = wall (`fixtures/upload/settings/
  suite-revit-doors.json` without its declaration);
* **layer 0 declared**: the same, with layer 0 ticked "Also holds loose furniture" (`suite-revit-doors.json`);
* **the owner's roles**: the Layers step's suggestion, layer 0 = other, as in the owner's draft of 12 Nov.

## 1. In short

* **The Revit suite: 7 → 15 of its 16 keyed doorways**, with layer 0 set to wall (first-run mapping or declared). Extras
  8 → 6, or 8 → 1 with layer 0 declared. Under the owner's roles (layer 0 = other) 5 → 7 of 16: the doors stand in no
  mapped wall, and the Check step says so in one note.
* **Nothing older is lost.** The four older drawings stay at 139 of 143 and the tower at 54 of 54. Their only change is
  three passages that were never there (extras 8 → 7 and 6 → 4).
* **Door-symbol cards** come only with door finder 2 and stay within DRA-8's bars: none on the bank, the tower or the old
  suite; the house's upper floor one note; the Revit suite one check card (SR-03) and one note.
* **Layer 0 declared** (DRA-18): 1,634 items of layer 0 are read as loose furniture. The closings between the armchairs
  and the 0.56 m bridge go (7 → 3), single-line flags 42 → 22 (none on a furniture item), opening cards 26 → 18.
* **Staff still fix two things by hand** on the suite: SR-03 (set aside five joinery lines) and the fire-hose niche
  ("Not an opening"). Section 5.

## 2. The finder itself (detector; keyed doorways right, extras in brackets)

| Set | First door finder | Door finder 2 |
|---|---|---|
| Four older drawings (Sukhumvit ground and upper, presidential, bank L1 and L2) | 139 of 143 (8) | **139 of 143 (7)** |
| Tower L29 and L30 | 54 of 54 (6) | **54 of 54 (4)** |
| Revit suite, first-run mapping | 7 of 16 (8) | **15 of 16 (6)** |
| Revit suite, layer 0 declared | 7 of 16 (8) | **15 of 16 (1)** |
| Revit suite, the owner's roles | 5 of 16 (2) | **7 of 16 (2)** |

* **The suite, layer 0 = wall** (first-run or declared): the first finder misses SR-01, 02, 03, 04, 08, 11, 15 and 16 and
  has SR-10 wrong; door finder 2 misses SR-03 only. Declared, the five false passages the rug, ottomans and armchairs
  made go too; the one extra left is the fire-hose niche.
* **The owner's roles**: door finder 2 gains the two unit doors SR-15 and SR-16 and misses SR-01, 02, 03, 04, 08, 11
  and 12; SR-05 and SR-07 are wrong under both finders.
* **The older drawings and the tower**: the three passages rule (f) removes are ground-030 (Sukhumvit), L29-020 and
  L30-028, each the mouth of a recess with a window or a fire door behind it; two blind auditors judged all three "not
  an opening" (`detector/fix_round_17nov/reviews/audit_summary.md`).

## 3. Door-symbol cards (DRA-8)

The first door finder lists no door symbols, so it raises no door-symbol card on any floor (every first-finder count
below is 0 / 0). Door finder 2, the whole builds with the fixture mappings (the doors golden):

| Drawing, floor | Check / info | Symbols listed (any role) | What the cards are |
|---|---|---|---|
| Bank L1 | 0 / 0 | 0 | |
| Bank L2 | 0 / 0 | 0 | (the north stair's note is a room note, section 4.3) |
| House ground | 0 / 0 | 1 | none: the one row is a glass door in a glass screen (`WALL-GL`, glass role) |
| House upper | 1 / 0 (OR, 19 Nov; 0 / 1 before) | 6 | check: "A door symbol got no opening", a door-role swing on `XR_L44 Plan$0$A-DOOR` standing on a partition drawn as one wall line (0.30 m from the wall solid, which holds no single line): **Add a door here** cuts it through that line (OR.md, R5-1); before the review it was the floor note "1 door symbol stands in no wall". The other five rows raise nothing: a glass door in a glass screen and four casement sashes on `WIN` (window role) at windows that were found |
| Old suite | 0 / 0 | 0 | |
| Tower L29, L30 | 0 / 0 each | 0 | |
| Revit suite, layer 0 declared | 1 / 1 | 3 | check: "A folded door got no opening" (SR-03's folded leaves, 0.56 m on A-DOOR, at (9.665, 2.844)); info: the note "2 door symbols stand in no wall" (the riser's double doors' two second leaves, cut by the crop, 0.81 m from any wall) |

With the **Layers step's suggested mapping** (at the detector, `test_o1_detect.py`): the house's ground floor 2 / 1 (the
suggestion maps the cabinet layer `XR_L44$0$Layer7` as door, so its two cabinet arcs at a wall become check cards and
the rest join the note) and upper floor 0 / 1; the bank's L1 0 / 0.

**The Revit suite under the three role sets:**

| Role set | First door finder | Door finder 2 |
|---|---|---|
| First-run mapping | 0 / 0 | 1 / 1 (SR-03's card, the note of 2) |
| Layer 0 declared | 0 / 0 | 1 / 1 (SR-03's card, the note of 2) |
| The owner's roles | 0 / 0 | 0 / 1: the note "8 door symbols stand in no wall" |

**DRA-8's bars, all met:** bank 0 / 0; tower 0 / 0; old suite 0; house at most 2 / at most 1 check (0 and 0 with the
fixture, 2 and 0 with the suggestion; in whole builds since OR's review 0 and 1 with the fixture: the upper door on a
one-line partition is a card); the Revit suite 1 check (SR-03, the main session's decision after OD's gate) and
at most 2 info (1); the owner's roles 0 check and one floor note. That note counts 8 symbols, not DR-3.2's 6: the
riser's two second leaves stand in no wall too (O1.md 3.5). The note now says why and how to answer it: set the layer of
a wall to wall, a cabinet layer mapped as door to furniture; a symbol cut by the drawing's edge needs nothing (OR.md).

## 4. The Revit suite under the three role sets, both finders (DRA-18)

The whole builds (OI's probe). Plate0 is the floor plate before its holes (m²).

| Role set | Finder | Doors / windows / passages | Cards | Closings | Single-line flags | Loose furniture | Opening cards | Rooms | Plate0 |
|---|---|---|---|---|---|---|---|---|---|
| First-run mapping | first | 14 / 15 / 8 | 0 / 0 | 7 | 42 | 0 | 26 | 17 | 274.2 |
| First-run mapping | 2 | 20 / 15 / 7 | 1 / 1 | 7 | 42 | 0 | 23 | 18 | 274.3 |
| Layer 0 declared | first | the same as first-run: the declaration is door finder 2's and does nothing with the first finder | | | | | | | |
| Layer 0 declared | 2 | 20 / 15 / 2 | 1 / 1 | 3 | 22, none on a furniture item | 1,634 | 18 | 16 | 272.2 |
| The owner's roles | first | 9 / 15 / 1 | 0 / 0 | 1 | 0 | 0 | 21 | 1 | 31.6 |
| The owner's roles | 2 | 11 / 15 / 1 | 0 / 1 | 1 | 0 | 0 | 21 | 1 | 31.6 |

Under the owner's roles the suite has almost no floor (31.6 m²) with either finder: its partitions are on layer 0,
which those roles leave out. Set layer 0 to wall (STATUS, "What to do now").

### 4.1 Layer 0 declared, point by point (DRA-18)

* **15 of 16, one extra** (the fire-hose niche). The app's records equal door finder 2's own output
  (`detector/output_v2/suite_revit_openings.json`): `test_o1_drawings.py::test_suite_declared`, passed.
* **The closings**, first finder → declared:

  | # | First finder | Declared | Why |
  |---|---|---|---|
  | 1 | doorway 0.15 m at (10.919, 12.674) | kept | furniture touching a partition: anchored, so not furniture |
  | 2 | doorway 0.15 m at (7.699, 4.772) | kept | the same |
  | 3 | doorway 0.20 m at (12.012, 11.197) | **gone** | between armchairs, read as furniture |
  | 4 | doorway 0.776 m at (4.978, 11.368) | **gone** | the same |
  | 5 | doorway 0.209 m at (19.245, 11.676) | **gone** | the same |
  | 6 | doorway 1.99 m at (17.087, 1.219) | kept | a real doorway |
  | 7 | bridge 0.555 m at (18.399, 11.165) | **gone** | its end was a furniture piece |

  No new closing: the 0.29 m one M4 expected inside the walk-in wardrobe does not appear.
* **Single-line flags** 42 → 22, and none of the 22 names a furniture item.
* **One loose-furniture flag**: "Door finder 2 read 1,634 items of layer 0 as loose furniture, not walls", with Select
  (its ref holds the 1,634 keys).
* **Rooms** 17 → 16 (M4 expected 15) and **plate0** 274.2 → 272.2 m² (as M4).
* **The API**: a declared name that is not a wall-role layer of the settings is refused with a 422
  (`test_o2_settings.py::test_declared_layers`, `::test_a_declared_layer_that_is_no_wall_layer_answers_422`); a new draft
  carries the names that are still wall-role layers and drops the others (`test_o2_rooms.py::test_the_carry_keeps_of`,
  `::test_the_carry_drops_declared_layers_that_are_no_wall_layers`). Passed in the run's API suites.

### 4.2 The other drawings with door finder 2 (the doors golden against the rooms golden)

| Drawing | What moved, first finder → door finder 2 | Why |
|---|---|---|
| Bank | nothing in the model, stages, top view, Max script or CSV; the model is `BANK_NEW_RULE_SHA1` | no bank record changes; the one new thing is the stair note (4.3), an overlay flag |
| House | ground: rooms 22 → 23, plate0 507.7 → 507.2; upper: rooms 24 → 23, plate0 450.9 → 447.2; the CSV did not move | rule (f) drops the 0.8 m passage ground-030 in front of a window, so the reveal it closed is no longer floored; FID-2 makes the ground floor's shower a space of its own (7.8 m² → 1.8 + 6.0) and, upstairs, removes the slivers the swings closed north of the east facade, gives four rooms their swing sectors back and drops a 1.1 m² space |
| Old suite | nothing | no record changes and no symbol listed |
| Tower | L29 rooms 32 → 31; the CSV did not move | rule (f) drops L29-020 (2.45 m) and L30-028; the 1.1 m² recess behind L29-020 joins the room in front of it (28.9 → 30.4 m²) |
| Revit suite (declared) | everything, the CSV included | section 4; the CSV only in four pieces' notes ("in the approach of" the first finder's false passages L1-003 and L1-014) |

### 4.3 The bank's north stair (DRA-19)

One info note on Level 2, "A stair's space has no door" (OR's words; "A stair lands in a space with no door" before),
at (-1.966, 12.231) on the north strip. None with the first finder. With the owner's railing role for `A-FLOR-HRAL-MBND`, one on each floor, as DR-3.8 expects. The drawing
has no door there (DR-3.8: 23 items, none on a door layer); staff can add one by hand if the architect confirms it.

## 5. What staff still fix by hand

* **SR-03, the bi-fold behind the wardrobe joinery** (the suite). Five layer-0 lines (`511B`, `511C`, `511D`, `511F`,
  `5120`) pair into a wall at the opening's south end, so no gap is read. Its check card "A folded door got no opening"
  says that line work at the far end of the doorway may close it, and its **Show** takes those lines in (OR.md, R6-2).
  Fix: select the five lines (not the card's "Select the door symbol"), **Set aside**, **Rebuild**. Rule (c) then reads
  a 2.225 m folding door, and the suite is 16 of 16 (OD's measure).
* **A door on a partition drawn as one wall line** (the house's upper floor): its card offers **Add a door here**, which
  is cut through the single line (OR.md, R5-1).
* **The fire-hose niche** (the suite's one extra with layer 0 declared): a 0.80 m gap holding an equipment cabinet on
  `M-EQPM` (mapped ignore). Fix: **Not an opening**.
* **The owner's roles on the suite** (layer 0 = other): set layer 0 to **wall** on the Layers step; then tick "Also holds
  loose furniture" beside it.
* **A sliding leaf drawn shut behind lines carried across it**: select those lines, **Set aside**, **Rebuild**. The card's
  "Set aside the N lines across it" is offered for swings and folded leaves only (the main session's decision).
* **Doors on a layer the mapping does not call door**: map the layer as door.
* **The bank's north stair**: no door is drawn; **Add a door here** / Draw a line as a door, if the architect confirms one.

## 6. The three known stress differences (decided by the main session, 17 Nov)

All three are on the Revit suite with layer 0 declared, under 1 mm of noise (OD's stress run):

* the optional bay window at (12.93, 11.82) jumps 0.29 m under two of the ten 1 mm jitters (cjit-1mm-3, ijit-1mm-4);
* SR-02, a 1.10 m pocket door, is lost under one (ijit-1mm-5).

Both trace to the first finder's own code, which door finder 2 shares: the bay branch's ±0.15 m section filter (a
rounding tie at 0.1498 m), and `find_strips`' far-face test over a whole long face (with layer 0 declared a stub beside
SR-02 is furniture, so the partition's face becomes one 6.95 m edge). DR-7.3's stress clause names them as known
differences, not blocking; they are in `detector/README.md`'s limits and left for a later round. No score on the
drawings as drawn changes.

## 7. Not measured here

* **The sixth drawing** (DR-7.9): the next held-out figure, when a drawing arrives.

DRA-24 (the whole Check step timed by a staff-path reviewer on the Revit suite and the house) was measured by OR's
staff-path reviewer: `contract-issues/OR.md`, section 3.

## 8. Known artefacts left after the review (OR.md)

* **The house's open casement sashes** (upper floor, north facade): door finder 2 lists them as swing leaves and FID-2
  leaves their slivers of floor out, but the builder still builds each sash, drawn as a thin rectangle on `WIN`, as a
  full-height glass part: eight 0.40 - 0.78 m glass fins stand outside the facade, now over no floor (one keeps a
  0.06 m2 strip of plate round it). DR-3.6 left the glass reading untouched on purpose; taking swing items out of it is a
  model change of its own, left for a later round (R5-4).
