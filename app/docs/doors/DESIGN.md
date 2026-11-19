# The door finder's second round: design (plan next action 16, with K and L; 17 Nov 2026, revised after review)

One design from two halves: D1 covers the detector and D2 covers the app. Three critics then reviewed it (rules, data, staff and tests: 35 findings). Every finding was checked against the code or the data. The measured ones were re-run in the reviser's scratch folder `C:/Users/DWP2/AppData/Local/Temp/wt-dr/rev`; see "Review notes" at the end. Nothing under the project was changed. The decisions below are final unless they appear in "For the owner".

Marks: **[ran]** run in this revision; **[read]** read in the code; **[D1] [D2] [M1-M4] [C1-C3]** taken from that half, map or critic and not re-run here; **[inferred]** a reading, not run. Every detector figure is a development figure, made with D1's what-if code (probes of the rules, not the implementation).

Paths are under `app/` unless they start with `detector/`. `B` = `app/services/builder/walkthrough_builder`, `A` = `app/services/api/walkthrough_api`, `W` = `app/apps/web/src`. `O` = `detector/openings.py` (v1, sha1 `14a570251f6d`, equal to `B/vendor/openings.py`). `V2` = `detector/openings_v2.py`. `G` = `detector/geomkit.py`.

---

## 1. In short (for the owner)

- **New drafts use door finder 2.** On the 3D team's Revit suite it gets 15 of the 16 doorways right instead of 7, once layer 0 is set to wall as STATUS asks. It gets 16 of 16 after staff set aside five wardrobe lines. On the four older drawings and the tower only three openings change, all three of which were never there: a 0.8 m passage in front of a house window, and one passage on each tower floor. These are development figures; the test that counts is a sixth drawing the finder has never seen (DR-7.9).
- **Saved versions and open drafts do not change.** A draft opened before the round keeps the first door finder until someone presses **Use door finder 2**, and a build without the new setting is byte for byte as today. "The earlier way" on the Floors step now also brings back the first door finder, so it gives the old model exactly.
- **Your own suite drafts map layer 0 as "other".** With those roles door finder 2 gets 7 of 16 and the first one 5, because the doors stand in no wall. The Check step now says so in one note: "6 door symbols stand in no wall: a wall layer may be set to other or ignore".
- **Walls with loose furniture (question 1).** The Layers step gets a tick beside each wall layer: "also holds loose furniture". Ticked on the suite's layer 0, door finder 2 reads the rug, ottomans and armchairs as furniture, so the five false passages go; the build makes no walls of those pieces, so the doorway closings between armchairs go and staff set aside fewer stray lines. A note lists what was read as furniture, with **Select**.
- **A flag where a door symbol got no opening.** It is raised only for a symbol on a door layer that stands in a wall with no opening found beside it, so cabinet doors, shower screens and window sashes raise none. The card offers **Not a door** (sets the symbol aside), **Set aside the N lines across it** (the 11 Nov workaround in one click) and **Add a door here** (question 2).
- **Adding a door by hand (question 2).** From that card, or with two clicks of Draw a line. The door is cut where a wall stands, so staff could also add the bank's north-stair door if the architect confirms one.
- **Picking on the plan.** Wall lines win over grid, floor and furniture lines; the line a click will take is outlined under the pointer; a flag takes a click only on its dot; a dragged box leaves door symbols out, so setting aside a doorway's lines no longer deletes its door.
- **Room fixes remember their room (L).** After a drawing is uploaded again, a fix that now lands in a different room is not applied and is flagged. "Different" means another area, other names or another place. The card offers **Keep it here**, **Move it to BEDROOM 2 (18.5 m²)** when that room is found by its names, or **Remove the fix**. Fixes on the same file are never checked, so staff's own edits raise nothing. Fixes saved before the round work as before.
- **A name written on a terrace stays the terrace's label (K).** It is not given to the nearest room and not flagged.
- **Door swings no longer make slivers of floor (FID-2).** The house's 3.2 m² of floor outside its north facade goes. Its ground-floor shower becomes a 1.8 m² space of its own, which you will see.
- **The bank's north stair.** The drawing has no door at its top: a scan found 23 items there, none on a door layer. The build now says so in a note instead of guessing a door.
- **Opening fixes are listed** under "Fixes on this floor" with **Remove**. So a "Not an opening" made for a passage the new finder no longer finds can be dropped.
- **The rules line shows which finder a build used.** If door finder 2 ever fails on a drawing, the error says so and offers **Build with the first door finder**.

**What it costs:** about **142 hands-on hours (98-209)**, or **157 h (108-231) with adding doors by hand**. Agent working time is forecast at about 12-20 h, from the 7-9 % the upload and rooms milestones measured. The plan holds no hours for this round yet (DR-8.3).

**What it does not do:**
- It runs no sixth drawing: that is the next held-out test, run when a drawing arrives (DR-7.9).
- SR-03's bi-fold behind the wardrobe joinery (set aside the five lines; the card points there) and the fire-hose niche ("Not an opening") stay staff fixes.
- It does not propose the furniture tick by itself, does not suggest layer 0 as wall, and leaves out the rounded floor in the suite's bay notches (FID-5a), a far "Floor here" (S11), curved stairs and phones.

---

## 2. The door finder's new rules

### DR-2.0 Common to every rule

- **The file.** `V2` is a new file, a full copy of `O` with the rules added; `O`, `G` and `detector/tools/prims.py` stay byte for byte. `V2` imports `geomkit` and `prims` by plain name as `O` does, and never imports `openings` (the vendored loader holds one module per name, `B/vendor/load.py:73-74`).
- **Limits.** Every new limit is a named constant at the top of `V2`, with its measured range in a comment; it carries `EPS` (`O:126`) in the direction meant and sits off common drawn sizes, as on 28 Oct. The record tools read these constants from `V2` itself (C1-5): D1's stress run used rule (f) at 0.6 m because its harness had its own default (`d1/stress_v2.py:7`, `d1/wi_v2.py:22`) [read].
- **Input checks raise `ValueError`.** Today's checks raise `SystemExit` (`G:83`, `O:1993-1994`, `O:2013`), and neither `B/build/detect.py:45-52` nor `B/step.py:209` catches it (both catch `Exception` only), so the step child would die without writing its result [read].
- **Per-drawing input** is the layer-role file, plus the optional list of declared walls-with-furniture layers (DR-2.5).

| Rule | Cause | Suite, first-run mapping (layer 0 = wall) | Older four and tower (every record, 1 mm) |
|---|---|---|---|
| a | wall lines carried across a door opening | 7 → 14/16 (SR-01, 02, 04, 10, 11, 15, 16) | no change |
| b | a swing cut by the drawing's edge | no score change while (a) opens the gap | none |
| c | a bi-fold drawn folded | SR-03, only after staff set aside 5 joinery lines | none |
| d | a dashed head across a doorless opening | +1 (SR-08) | none (true at 3 tower key passages already found) |
| e | loose furniture on a declared layer | extras −5 | none (nothing declared) |
| f | the mouth of a recess in front of a door or window | extras −2 | 3 extra passages go (ground-030, L29-020, L30-028) |
| **v2, all** | | **15/16, extras 6**; layer 0 declared: **15/16, extras 1**; 16/16 with the SR-03 set-aside | older **139/143, extras 8 → 7**; tower **54/54, extras 6 → 4** |
| v2, the owner's draft roles (layer 0 = other) | | v1 5/16 (extras 2) → v2 **7/16 (extras 2)** | |

The merged figures [ran] use the tightened rule (a) of DR-2.1. They equal D1's: the tightening changes nothing on the eight floors.

### DR-2.1 (a) Wall lines carried across a door opening

**Evidence [D1, M1 2a].** At the four pocket doors, SR-10, SR-15 and SR-16 (and SR-06), the partition's two wall-role lines run from frame to frame across the opening, 0.10-0.15 m apart. `pair_strips` (`G:193-227`, called at `O:173`) makes each pair a strip, and the 0.03 m closing (`O:180`) seals the 35-50 mm slots at the frames. So no gap is found, and no door.

**Rule.** A strip made from two wall-role lines is left out of the detector's wall solid when all five tests hold. Its stretch is the overlap of the two lines (`G:215-216`).
1. **Door-sized:** the stretch is 0.3-3.6 m (`O:342`, `O:1730`).
2. **A door symbol on a door-role layer owns it,** in one of two forms:
   - **Swings:** arcs of the swing range (`O:600`), hinged within 0.10 m of the stretch along it and within t/2 + 0.10 across it, with one end in the same box and the chord within 25° of the stretch (`O:671`). Both ends are tried. The radii, each capped at the stretch, add up to ≥ 55 % of it (`O:681`), **and the stretch is at most the sum of the radii + 0.20 m**.
   - **A sliding leaf parked beyond one end:** a door-role line pair 15-70 mm apart with ends level within 0.03 m (`O:1271-1272`), or a thin door-role rectangle (15-70 mm × ≥ 0.4 m).
     - Position: parallel within 3°, within t/2 + 0.05 of the centre line, overlapping the stretch by ≤ 0.15 m and running ≥ 0.4 m past one end.
     - Size: at least 70 % of the stretch, **and the stretch is at most the leaf + 0.20 m**.
     - Its part past the end is ≥ 80 % inside the wall solid (`O:1361`).
     - A swing's leaf (`fl.leaf_prims`, `O:649`) is no sliding leaf.
3. **Framed:** door-role straight line work (a frame, a jamb or a leaf) lies within 0.10 m of **both** stretch ends, within t/2 + 0.05 across.
4. **Alone:** the wall solid built without every strip that passes 1-3 covers ≤ 10 % of the stretch, on its centre line and on the lines 0.05 m outside each face.
5. **The wall goes on:** that solid has material on the centre line within 0.15 m beyond both ends. The result is the same for 0.05-0.40 m [D1].

Strips left out keep the wall role everywhere else (`O:1839`, `O:1922`, `singles`).

**Why tightened (C1-1) [ran].** As D1 wrote it, rule (a) tied the stretch to no symbol size. On hand-made floors run through D1's own what-if code it went wrong in three cases, all of which v1 reads correctly:
- in a row of 1.4 m cubicles whose front wall is drawn untrimmed through the doors, it turned a 0.90 m door into a 1.60 m door and a 0.85 m door into a 1.00 m door;
- on a 1.2 m closet front between two T junctions, it turned a 0.80 m door into 1.40 m, cutting both side walls' ends;
- on an unfilled wall whose lines break at a pocket's far end, it added a 1.2 m passage in a real wall.

The builder cuts every door across its whole a-b (`B/build/bank.py:523`, `:586-588`), so the 3D walls would get those holes. Test 2's size caps and test 3 keep all three cases as v1. On the eight floors they change nothing: the change lists are identical. With b, c, d and f merged (fdepth 0.85) the figures are: older 139/143 (7 extras), tower 54/54 (4), suite 15/16 (6), or 15/16 (1) with rule (e).

**On the floors [D1].** Nine strips pass on the suite, all real. On the older floors one candidate passes 1-2: bank L2 (-3.25, 9.66), a 1.48 m strip with a swing, which fails 4-5.

**What it could disturb.** Hidden windows (`O:985`) have no door symbol; piers between doors fail tests 4-5; a pocket wall holding its leaf fails test 2 (the leaf must lie beyond the stretch); bank1's 0.55 m pier (`O:243`) has no symbol; a door drawn with no frames is not taken (test 3) and stays as v1 reads it.

**Not covered:** a sliding leaf drawn shut inside carried-across lines, and doors on layers the mapping does not call door.

### DR-2.2 (b) A swing cut by the drawing's edge

**Evidence [D1, M1 2b].** The unit doors' arcs (sweep 59.9°, against 90.5° for the others) end on the crop at y 0.008, and their 0.80 m leaves stand at 90° to the closed tip. `find_leaf` (`O:560-578`) looks only toward the open end, and `O:807` drops a symbol door that has no leaf.

**Rule.** When no leaf is found toward an arc's open end, and that end lies within 0.02 m of the boundary of the **minimum rotated rectangle** of the floor's kept items, `find_leaf` is tried once more toward the closed tip turned 90° about the hinge, on the open side. The leaf found must end within 0.02 m of the same boundary.

**Measured.** With D1's axis-aligned box, rule (b) alone finds SR-15/16 (0.93 m) at 0° and 90°, and neither door at 17° or 45° [ran, C1-7]; the rotated rectangle is the cure, and the per-rule stress runs check it (DR-7.5). It fires on the two unit-door arcs only, on all eight floors [D1]. Merged, the output does not change: their gaps come from (a), and a leafless swing is taken in a gap (`O:662-664`).

**Value.** Robustness where (a) cannot open the gap, and a cut door is reported as cut (why `cut`) rather than "no leaf".

**Could disturb:** a furniture arc ending at the drawing's edge with a line at 90°. `find_leaf`'s own tests still apply.

### DR-2.3 (c) A bi-fold drawn folded

**Evidence [D1].** SR-03's four panels are thin quads on `A-DOOR`, in a W zigzag stacked against the far jamb, with no arc and no frame. With the joinery set aside, the gap exists (2.225 m), and `passage_ok` rejects it as stub to stub (`O:1724`; 0.296 < 0.3).

**Rule.** It runs in `gap_contents` (`O:1329`), after the sliding branch (`O:734-739`), and not when the gap has swings.
- **Leaf sides:** door-role lines 0.3-1.2 m long at 45-90° to the gap, with one end on the wall line inside the gap (−0.10 to w + 0.10). Lines 12-70 mm apart and parallel are one leaf.
- **A chain:** leaves sharing an end within 0.02 m, with mirror slants (opposite within 10°, each ≥ 3°) and lengths equal within 0.05 m.
- **The door:** a chain of ≥ 2 leaves, stacked against a wall end (within 0.15 m of a gap end), whose leaves add up to ≥ 70 % of the gap. It reads as door, subtype `folding (leaves drawn open)`, confidence 0.7.

**Measured [D1].** With the five joinery lines set aside, SR-03 reads as folding 2.225 m, so 16/16. Nothing else changes on the eight floors.

**Listed even with no gap (C1-9).** `extras()` also looks for chains along wall-face lines: a chain whose leaves end within t/2 + 0.05 of a wall face line. These are reported with why `no-gap`, so SR-03 gets a card before staff find the joinery. This search is gated: it must list SR-03 on the suite and nothing on the other seven floors. Otherwise it is dropped, and SR-03 stays a staff find (DR-2.7).

**Could disturb:** a single open leaf (two leaves are needed), frame rows (`O:1104`), D16's parallel stacked panels (still missed, as today).

### DR-2.4 (d) A head drawn dashed across a doorless opening

**Evidence [D1, M1 2d].** At SR-08 (1.975 m) both faces run on across the gap as dashed lines on layer `0` (`5F8F`, `5F91`, `- DASH SMALL`). Being dashed, they are not wall (`O:156`); being on no door layer, they are not a frame (`O:1558`). The gap fails at the flush corner: 1.975 > `DOORWAY` 1.45, and the run-on 0.55 < 0.6 (`O:1686-1691`).

**Rule.** A gap whose two faces both run on across it as non-continuous lines has its head drawn. The lines:
- are on any kept layer except stair;
- run along the gap within 3°;
- lie within `FACE_TOL` (0.035 m, `O:1609`) of each face;
- cover **≥ 95 %** of each face;
- run no more than 0.10 m past a gap end.

`passage_ok` (`O:1707`) then treats the gap as framed, both in the stub-to-stub test (`O:1724`) and in `interrupts_wall_line` (`O:1683`). The evidence sentence is "opening head drawn (dashed lines along both faces)".

**Measured [ran].** The rule is true at SR-08 and at three tower key passages already found (L29W-06, L29W-22, L30W-05), with no other change. Without rule (e), the app's case unless layer 0 is declared, the suite's ottoman (a `Hidden` outline) counts as a head up to a share of 0.85-0.87, whether pieces count together or one line must do it alone, and stops from 0.88. The four real heads still count at 0.98. So D1's 0.90 left a margin of about 0.03; **0.95** sits between the two.

**Could disturb:** a dashed beam over a niche. `passage_ok`'s other tests still apply, and the heads must stop at the gap's ends.

### DR-2.5 (e) Loose furniture on a layer declared as walls with furniture

**Evidence [D1, M4 c].** The suite's layer `0` holds the partitions (165 wall fills) together with loose furniture: the rug `62A9`-`62AC`, the ottomans, the armchairs and the joinery, none of it in a block. The five false passages are strips pairing a rug edge with an ottoman edge or with the facade lining.

**Why it must be declared [D1].** Applied blindly, the older score drops from 139 to 135. The share of line-pair walls under fill gives no threshold (house 0 %, presidential 64 %, bank 84-87 %, tower 84-86 %, layer 0 39 %), and connectivity alone splits the house's real walls into 42 and 180 groups.

**Rule.** On a layer named in `detect_floor(fl, furniture_layers=...)` (from the settings' `wallsWithFurniture`, DR-3.7), wall-role items are joined into groups by touch (5 mm). A group that touches no anchor loses the wall role for the whole detection; it becomes context, as an `other` layer is. An anchor is a wall-role fill of mean width ≥ 0.04 m (`G:42`), a column-role item or a door-role item. A named layer that is not wall-role raises `ValueError`.

**Measured [ran].** 1,634 layer-0 items are reclassified. Suite extras drop 6 → 1 (003, 005, 011, 012 and 014 go), with no scored or optional opening lost. Two unscored records change and are listed for the auditors (DR-7.6): the optional bay window at (12.93, 11.82) moves 4 cm, and the door at (9.52, 5.70) flips its hinge side (b/right → a/left).

**Rejected variants [D1]:** without the door anchor SR-22 moves; with every fill as an anchor a 0.03 m fill keeps the rug's group; the stricter form moves SR-19-21.

### DR-2.6 (f) The mouth of a recess in front of a door or window

**Rule.** A passage whose mouth stands in front of a door or window found 0.05-**0.85** m behind it is the mouth of a recess, not an opening. The depth is clear, face to face; the two are parallel within 5°; and the passage's span covers ≥ 80 % of that opening. The rule runs after `fuse` (`O:1754`) and extends `closed_by_glass` (`O:1577`) to found openings. Its evidence goes into the log.

**Measured clear depths [D1]:** suite 016/017 0.20 m; L30-028 0.30 m; L29-020 0.46 m; ground-030 0.599 m (a 0.75 m window behind). The nearest key passages: GW-10 at 1.10 m, a presidential passage at 1.20 m (cover 0.66). Any limit from 0.60 to 1.09 gives the same result.

**Could disturb:** a doorless vestibule shallower than 0.85 m in front of a door. There is none in the keys.

### DR-2.7 What no rule fixes

- **SR-03's wardrobe joinery.** Five layer-0 lines (`511B`, `511C`, `511D`, `511F`, `5120`) pair into wall at the opening's south end: they lie at y 0.334-0.959, and the opening runs y 0.959-3.184 at x 9.462, so they stand beyond the opening, not across it [ran]. Staff fix: select the five lines, **Set aside**, **Rebuild**; rule (c) then reads the bi-fold (16/16) [D1]. The card of DR-3.2 points there.
- **The fire-hose niche (008).** The cabinet is on `M-EQPM` (mapped ignore) in a 0.80 m gap. Staff fix: **Not an opening**.
- **A sliding leaf drawn shut behind carried-across lines.** Staff fix: **Set aside the N lines across it**.
- **The bank's north-stair landing on Level 2.** No door is drawn there: 23 entities, none on a door layer, no arc and no insert [M4]. This is DR-3.8.

### DR-2.8 What v2 returns: the interface both sides build to

**The entry points are `O`'s:** `scaled`, `Floor(name, items, layer_lt, roles, 1.0)`, `detect_floor(fl, furniture_layers=())`, and `finish(fl, ops, name)`, whose records are as `O:1959-1984` with only new values (subtype `folding (leaves drawn open)`, the evidence sentences of a, b and d); also `SLOW_FLOOR` (60), `FRAME_ROWS_MAX` (3000), the frame-rows warning wording (`B/build/detect.py:25-26`), `fl.T['total']` and `fl.swings`.

**Ids** are `<floor>-NNN` by order, so a removed opening renumbers the later ones of its floor: 13 on Sukhumvit ground, 11 on L29 and 6 on L30 [D1]. Opening fixes match by geometry (`B/build/fixes.py:301-334`) and are unaffected. An overlay `openingId` does not carry across a v1 → v2 rebuild.

**New: `extras(fl, ops) -> dict`.** It is pure and runs after `finish`.
- **`symbolsUnmatched`:** one row per door symbol that no opening used; a double door is one row. What counts:
  - an arc of the swing range (`O:600`) on a door-role layer, or on any layer with a leaf found in either reading;
  - a door-role sliding leaf (a pair or thin rectangle ≥ 0.4 m, not a swing's leaf) in or along a wall;
  - a folded-leaf chain (in a gap, or along a wall face, DR-2.3).
- **`swingItems`:** the keys of every arc read as a door or casement swing (used by an opening, or with a leaf found in either reading), and of its leaf lines.
- **`furnitureItems`:** the keys of the wall-role items rule (e) reclassified; `[]` when nothing is declared.
- D1's `carriedAcross` is dropped: nothing reads it (C1-2), and rule (a)'s strips are in `V2`'s log.

Keys are `p.d['k']` (the app reader's item keys). The prototype caches have none, so `V2` run as a script writes item indices and handles in a `floors` block beside `openings`; `score.py` reads only `openings`. Everything is in sheet metres, before any shift, as the records are.

| Row field | Meaning |
|---|---|
| `kind` | `swing`, `sliding leaf` or `folded leaves` |
| `keys` | the arc(s) and leaf lines (both lines of a pair) |
| `layer`, `role` | the arc's or leaf's layer, and its detector role: `door`, `window`, `glass` or `none` (door first) |
| `hinge`, `closed`, `open` | for a swing: the arc centre, plus the closed tip and the open tip when the reading is decided (else null); null for other kinds |
| `r`, `sweep`, `leaf` | the radius (swing) or leaf length; the sweep in degrees or null; whether a leaf was found in either reading |
| `span` | the opening the symbol stands for, on the wall line: for a decided swing, hinge → closed tip; for a sliding leaf, its ends; for a chain, its extent; else null |
| `at` | the marker point: for a swing, the arc's middle (off the wall line, so never on a doorway's crossing lines); for a sliding leaf, its middle moved t/2 + 0.25 m off the wall line, to the side with no wall material; for a chain, its middle |
| `bbox` | the symbol's items, grown to at least 1.5 m each way about `at` (C3-1) |
| `nearWall` | distance from the hinge (for others, the span's middle) to the wall solid or a column |
| `nearOpening` | distance from the same point to the nearest door or window record of the floor (its a-b) |
| `across` | keys of wall-role lines running along the wall across `span`: parallel within 3°, within t/2 + 0.05 of its line, covering ≥ 50 % of it; `[]` when `span` is null |
| `why` | where the symbol was dropped: `undecided` (`O:591`), `no-leaf` (`O:807`), `size` (`O:808`), `leaves-short` (`O:681`), `unbounded` (`O:1916-1919`), `glass-screen` (`O:1912-1913`), `pair-alone` (`O:1914-1915`), `one-line-screen` (`O:1922`), `cut` (DR-2.2), `no-gap` (DR-2.3) |

**Door-role rows [D1].** Suite 2 (the riser double doors' second leaves, cut by the crop), Sukhumvit upper 1, all other floors 0. Counting every role, Sukhumvit has 9 rows on its ground floor and 6 on its upper floor: cabinet doors, shower doors and casement sashes. That is why the app flags only door-role rows (DR-3.2).

**Speed [D1].** 13.5-13.8 s for the eight floors, against 10.4-11.8 s for v1: within 1.5×. Rule (a) builds the line index and the swings before the wall solid.

---

## 3. The app

### DR-3.1 The option

1. **`options.openings`.**
   - `'v2'`: `V2` and the door-symbol flags (with either slabs value). With slabs `'network'` it also brings the floors rules that read `V2`'s outputs: FID-2 (DR-3.6), loose furniture (DR-3.7), K (DR-3.4) and the stair note (DR-3.8).
   - `'v1'`, missing or null: `O` and today's floors rules, byte for byte.
   - L (DR-3.5) runs with either finder, for fixes that carry `of`, which only this round's web writes.
   - It is one option, not a sibling: FID-2 and the furniture rule read `V2`'s own outputs, and K and the stair note trigger on no drawing that v1 builds today.
2. **Who gets v2.** This is decided by `create_build` on the raw stored file, as for the rooms keys (`A/drafts/builds.py:395-434`, `A/drafts/adopt.py:113-128`):

   | Draft made from | Rooms keys in the raw file | `openings` in the raw file | Revision 0 gets |
   |---|---|---|---|
   | nothing (a new or seeded project): proposal, then `adopt` | n/a | n/a | `NEW_RULES` + `NEW_FINDER` |
   | a saved version or another build | none (written before 10 Nov) | n/a | `NEW_RULES` + `NEW_FINDER` |
   | | slabs `'network'` | absent or null | `NEW_FINDER` |
   | | slabs `'closed-rooms'` (put back to the earlier way) | absent or null | `OLD_FINDER`: `'v1'` written (C2-2) |
   | | any | `'v1'` or `'v2'` | kept |

   An open draft is never rewritten. With no key it builds v1, and its rules line offers door finder 2. The field defaults to null, so the next save writes null, and a version saved from that draft hands v2 to its next draft when its slabs are `'network'`.
3. **The earlier way is the earlier way (C2-2).**
   - `setRules('earlier')` writes `OLD_RULES` + `OLD_FINDER`, and `setRules('new')` writes `NEW_RULES` + `NEW_FINDER`, each in one saved change. Today `W/build/settingsEdit.ts:361-366` writes the three rooms keys only.
   - Without this, the house test `services/api/tests/test_r5_builder.py:151-157` and both `edit_a12.py` cases would build closed rooms with v2 and miss their 9 Nov stamps [read].
   - A second select mixes them, and any combination is legal (`settings_issues` refuses none).
4. **What staff see.**
   - **Floors step, fold "Earlier build rules"** (`W/build/FloorsStep.tsx:257-284`): the existing select "Floor plates, ceilings and stairs" now sets the finder too, and a second select, **"Doors and floors"**, offers "door finder 2 (this round)" or "the first door finder (28 Oct)". When the first is chosen, one line under it says what that leaves out: "Leaves out door finder 2, swings left out of floors, loose furniture read as furniture, terrace names as labels and the note on a stair with no door" (C3-13).
   - **Rules line on Build and Check** (`W/build/RulesLine.tsx`): a second sentence about the last build, from `BuildResultInfo.doorFinder` (the run's spec): "Doors and windows: door finder 2." or "… the first door finder (28 Oct)."; "The next build uses …" when the settings ask for the other; and **Use door finder 2**, only when the draft is on the new rules but the first finder (one saved change; Rebuild to see it). A draft on the earlier way keeps today's amber line, whose button now sets both. Before any build the line reads from the settings.
5. **When door finder 2 fails (C2-4).**
   - The wrapper's `detect_failed` message names it: "door finder 2 failed on <floor>: <error>" (`B/build/detect.py:45-52`). For `detect_failed` on a v2 run, the web's advice (`W/build/steps.ts:152-155` today points only at the Layers step) adds "or build with the first door finder", with a button **Build with the first door finder** that saves `openings: 'v1'` and runs again.
   - `extras()` runs in its own `try`. On an error the run goes on with no symbol rows, FID-2 falls back to M4's swing test (DR-3.6), declared layers stay walls in the builder, and one info flag (kind `detector-skipped`), "Door symbols not listed on <floor>", says why.
   - A bad declared layer cannot reach `V2`: `settings_check` refuses it at save (DR-3.7).

### DR-3.2 The door-symbol flag, and what staff can do about it

**1. The builder (v2 only).** Each `symbolsUnmatched` row goes into `report.floors[k].doorSymbols`. Q2 adds an `answered` mark when an added opening covers the row's span (both span ends within 0.3 m of its segment). `B/out/overlay.py` then raises flags after `floor_flags`. v1 reports and overlays keep their exact keys and flags (the old-rule pins).

| Severity | When (C3-1, C1-4) |
|---|---|
| **check**, one card per symbol | all of: role `door`; a swing with a leaf, a sliding leaf or a folded chain; `nearWall` ≤ 0.10; `nearOpening` > 0.15 (it belongs to no found opening) |
| **info**, one card | the same tests, but a swing without a leaf |
| **info, one per floor** (no marker; Show fits their bbox; Select takes all their keys) | door-role rows more than 0.10 m from any wall (C1-3): "6 door symbols stand in no wall: if they are doors, a wall layer may be set to other or ignore on the Layers step" |
| none | arcs on window, glass or other layers, and every other row: report only |

**Expected per floor [ran: C1's and C3's probes; inferred for the merged rule]:** bank 0/0, tower 0/0, old suite 0; house ≤ 2 / ≤ 1 check, with the fixture mapping or the Layers step's suggestion; Revit suite 0 check and ≤ 2 info; the owner's suite roles 0 check plus the floor note (6 symbols, all in no mapped wall).

D2's rule (a card for any arc with a leaf) would have raised 6 check cards on the house's upper floor: 4 casement sashes 0.10 m from windows that were found, a shower door and one door. On its ground floor it would have raised 9, with the cabinet layer left as other [ran].

**2. The card.**
- **Kind text:** "Door symbol with no opening".
- **Title by kind:** "A door symbol got no opening", "A sliding door got no opening" or "A folded door got no opening".
- **Detail:** the radius or length, the layer (DOM text only), with or without a leaf, and the reason in plain words. It names only buttons the card has. The reasons:

  | Code | Plain words |
  |---|---|
  | `undecided` | which way it closes cannot be told |
  | `no-leaf` | no leaf is drawn with the arc |
  | `size` | too small or too large for a door |
  | `leaves-short` | its arcs cover less than half the gap |
  | `unbounded` | no wall or frame stands near it |
  | `glass-screen` | a glass door in a glass screen |
  | `pair-alone` | two arcs with nothing round them |
  | `one-line-screen` | it closes against a single wall line |
  | `cut` | cut by the drawing's edge |
  | `no-gap` | the wall is drawn on across it; lines at its ends may close the doorway |

- **Marker, Show and ref.**
  - The marker is at `at`, and Show fits `bbox`.
  - `ref` is `{keys: the symbol's items, a, b: the span's ends (a swing's only when decided), across}`.
  - Id: `door-symbol:<floor>:<12 hex of kind, keys and at>`.

**3. The buttons.**
- **Show** and **Select N items**: existing.
- **Not a door: set it aside:** one `SetAside` per ref key, with `floorPast: true`, in one saved change. The card shows "waiting for Rebuild". After Rebuild the finder no longer sees the symbol, the flag is gone and the opening count is the same.
- **Set aside the N lines across it**, when `ref.across` is not empty: one `SetAside` per line (`floorPast` false, as the Set aside button does), in one change. It does not fix SR-03, whose lines stand beyond the opening (DR-2.7); that card's reason words point there.
- **Add a door here** (question 2): for a swing with a decided span only (C3-8, C2-5).
- A click on the marker selects the symbol (existing, `W/build/CheckStep.tsx:423`).

**4. The counts.** The Build step's flag counts and the Save step's "N flags left to check" include these flags (existing).

**5. Opening fixes are listed (C3-4).**
- v2 removes passages staff may already have answered "Not an opening": the suite's 016/017, ground-030, L29-020 and L30-028.
- Such a fix then raises "An opening fix matches no opening … kept in the settings until you drop it". Its ref is `{fix}` only (`B/out/overlay.py:650-656`), and nothing in the web removes it; `fixRows` lists closings, room fixes and stair fixes only (`W/build/roomsFixes.ts:138-158`) [read].
- So "Fixes on this floor" now lists every opening fix of the floor ("Not an opening at (x, y)", "Door, head 2.40 m"), with **Show** and **Remove**. Remove calls `setOpeningFix` with kind, head and sill null, which drops the fix.
- The row says "matches no opening" when no overlay opening lies within 5 mm of both its ends and the build is not stale.

**6. Adding a door by hand (question 2; +15 h).**
- **Where:** from the card, or with **Draw a line**, which gains a select "The line makes: a closing line / a door / a window" (shown with that tool only; two clicks, snapped as today, `W/plan/controller.ts:350-366`). Before Rebuild: a dashed mark in the door colour and a row in "Fixes on this floor" (Show, Remove).
- **In the builder:** a and b move onto the centre line of the wall they cross (the wall solid's section through the segment's middle, perpendicular, up to 0.6 m deep, found within 0.3 m); the thickness comes from that section; the opening is cut as a door or window with the fix's head and sill (else the floor's or project's), id `<floor>-A<nn>`, overlay `fixed: true`. With no wall within 0.3 m it is not built and raises `fix-unmatched` "An added opening finds no wall"; SR-03 is such a place (the wall solid covers 0 % of its line [ran]).
- **Editing:** a click on it opens the opening editor on the fix itself (kind, head, sill, Remove). Door and window only: passages are not cut (`B/build/bank.py:587`).
- **Settings:** `coerce` keeps `addedOpenings`; today it rebuilds `fixes` from six named lists and would drop it without a word (`B/build/settings.py:132-135`, C2-10). The key is written only when the list is not empty.

### DR-3.3 Picking on the plan

**The rules.** All are in the private files `W/plan/{controller,hit,draw,colours}.ts`, with no frozen signature changed (`W/plan/index.ts`).
1. **Wall lines first.** Within 6 px, a Select click (any pick mode) and the hover take a structure line (wall, column, glass, window, screen, railing), unless a line of another drawn role is more than 1 px nearer. The other drawn roles are door, stair, stair-above, furniture, room-name, room-outline, level and light. Grid, other and ignore lines are taken only when nothing else is in reach. The radius stays 6 px.
2. **The outline.** The line a click would take is outlined (2 px, the selection blue at half strength) while the pointer rests.
3. **Flag markers** take a click within 5 px of their centre (the dot). They take a click anywhere in their 13 px ring only when no line is in reach. Alt+click never takes a marker or an opening.
4. **Boxes.** A One-item box (inside, or touching with Alt) leaves out door-role items unless the box holds nothing else. A click still takes a door item; "A layer in a box" and Block are unchanged.
5. **The hint line:** "Click: the nearest line, wall lines first (outlined under the pointer) · Alt+click: the line under a flag or an opening · a box leaves door symbols out".

**Measured.**
- **D2's role measure** [D2], on the bank1 fixture at fit, 800 × 560: wall lines picked as wall 85.2 → 97.0 %; door lines 87.4 → 88.0; furniture 91.2 → 89.0.
- **The aimed line itself** [C3, C3-6], at the real 769 × 560 canvas on a 1366 px laptop:
  - bank L1: 37 → 48 % exact (62 % counting coincident duplicates). The rest is mostly the wall's other face, which the outline lets staff see before clicking.
  - the suite's 15 crossing lines, at its 28 px/m opening zoom: 88.6 → 94.1 %.

**Not built:** a pair pick (Alt+Shift). Shift already adds to the selection, and the card's "lines across" button takes a doorway's crossing lines in one click.

### DR-3.4 K: a name written on a terrace stays its label

- **What counts as a terrace,** from what `plate_of` knows:
  1. a fenced face: a face of the network plus railings and parapets, outside the ring, with standing room, door or not (`B/build/network.py:578-613`);
  2. an unfloored area that staff answered "It is outdoors" (a room fix with slab `'none'` matched to it, `network.py:821-823`).
- **What does not:** plate in no room inside the ring (a sala or a balcony may be indoors), and "Floor here" areas.
- **The rule** (v2, slabs `'network'`): a drawn name whose point is in no room and inside a terrace is the terrace's label.
  - It is not given to a room by written area (rule 2) or by distance (rule 4), and it is not homeless, so it raises no `room-open` flag.
  - It stays in the model's rooms without a `space`, as a name in no room does today (`B/build/model.py:187-197`), so the plan and the viewer show it where it is written.
- **v1:** as today.

### DR-3.5 L: a room fix remembers its room

1. **Writing.** Every room fix the Check step writes from now on carries `of = {area, names, c, source}`: for a room (the room panel's name, "No floor here", "No ceiling") the room's area and names from the overlay space; for an unfloored area ("Floor here", "It is outdoors") its area, with `names: []`; `c`, the centre of that room's or area's polygon (`o` less `h`), in sheet metres like `at` (C2-3); `source`, the floor's source sha1 (C3-5). Names pass through the one names rule (item 6). No `of` is written for plate in no room, a point with nothing, or "It is floor" on an X hole; editing a fix that has no `of` writes one.
2. **Checking at build** (slabs `'network'`, any finder). The target is found as today. A fix with `of` is checked **only when `of.source` differs from the floor's current source**, which means a re-upload; within one file, staff's own merges, set-asides and closings never flag it (C3-5). It is **moved** when any of these holds:
   - the area is off by more than max(15 %, 0.5 m²) (`rooms.FIT`);
   - the names, by the names rule, are not the same set (names that room fixes give are left out on both sides);
   - the target's centre is more than max(0.5 m, 0.25 √area) from `c`;
   - `of` names a room but the point now lands on a fenced face or on plate in no room (C2-3).
3. **A moved fix is held back,** not applied, and raises `room-fix-moved` (check) at the fix's point.
   - Its ref is `{room: the space it lands in now, a: a point in the room it was made for}`. `a` is given only when exactly one room on the floor has the same non-empty name set and a fitting area.
   - Its report row gains `moved: {area: [was, now], names: [was, now], to: point | null}`.
   - A fix without `of` is applied as today, unchecked.
4. **Why the centre:** with area and names alone, 235 of 4,098 ordered pairs of different rooms on one floor cannot be told apart (5.7 %): house 6.5-7.1 %, tower 5.7-6.1 %, Revit suite 11.0 %. With the centre, 0 [ran: C2's probe on the RI acceptance store, read only].
5. **The card,** "A room fix lands in a different room":
   - "Made for a room of 18.5 m² named BEDROOM 2; here it lands in a room of 12.1 m² named STORE (has the drawing moved?). It is not applied until you keep it, move it or remove it."
   - For an unnamed room it gives the area and how far the centre moved.
   - **Buttons:**
     - **Show**;
     - **Move it to BEDROOM 2 (18.5 m²)**, when `ref.a` is set: writes `at = ref.a` and `of` from that room;
     - **Keep it here**: rewrites `of` from the room it lands in now, with the current source;
     - **Remove the fix**.
   - The buttons find their fix by floor and the flag's `at` (1 mm), as `removeRoomFix` does (`W/build/settingsEdit.ts:443-447`), never by `ref.fix`. That is an index into the build's list, which goes stale once fixes are added or removed (`B/out/overlay.py:626-632`, C2-11). The buttons are disabled when no fix of that floor and point is in the current settings.
6. **One names rule (C2-6).** Today the builder collapses spaces only (`B/build/rooms.py:196`), the API refuses names over 200 characters, with control characters, or more than 50 names (`A/settings_check.py:45-47`, `:248-254`), and the web turns control characters into spaces and cuts at 200 (`W/build/settingsEdit.ts:399-404`). One rule, written once in the web and once in the builder against a shared case file: control characters become spaces, whitespace is collapsed and trimmed, the name is cut at 200 characters, only the first 50 names are kept (reading order), and comparisons fold case. What the web stores always passes the API's rule.
7. **Carrying and units.** A units change scales `of.area` by the ratio squared and `of.c` by the ratio (`A/drafts/adopt.py` `rescale`). Carrying into a new version keeps `of`, since fixes are copied whole (`adopt.py:121-142`).
8. **Held back rather than applied and flagged.** A moved re-upload moves every fix at once; applied, each would name or unfloor the wrong room until answered. This changes neither scope nor cost, so it is not asked. Switching to applied-and-flagged is one branch.

### DR-3.6 FID-2: door swings do not close floors

**The rule** (v2, slabs `'network'`). The network's drawn strips (`B/build/network.py:493`) leave out the items in `swingItems`, by key. Walls, glass and the detector are untouched.

**Two fallbacks.** Set-aside lines are never seen by the finder (`B/build/__init__.py:115-116`, `:196`); among them M4's swing test decides in `network.py`: an arc of r 0.28-2.0 m and sweep 20-125°, with a straight line or thin rectangle from its centre (within 6 cm) to one of its ends (within 10 cm), whose length is within max(8 cm, 12 %) of r. M4's test also decides for every item when `extras()` failed.

**Expected [M4].** House upper floor: the 8 pieces of plate outside the north facade (3.18 m²) go, plate0 goes from 450.9 to about 447.5 m², and four swing sectors return to their rooms. House ground floor: the shower (1.8 m²) becomes a space of its own. Bank, tower and both suites: byte-identical under M4's test.

### DR-3.7 Loose furniture on a wall layer, and the closings between furniture (D-4)

**Asked as question 1; built if there is no answer.**

**1. The Layers step** (`W/build/LayersStep.tsx`): each wall-role layer gets a tick, **"Also holds loose furniture"**, with help text: "Tick when furniture is drawn as loose lines on this wall layer (rugs, armchairs). Door finder 2 then reads the pieces that touch no wall fill, column or door as furniture. Only for a layer whose walls are drawn filled." It is never ticked by itself (DR-3.9) and saves `BuildSettings.wallsWithFurniture: string[]`.

**2. The API.** `settings_check` refuses, with a 422, a name that is not a `layers` key with role `wall`, a repeated name, or more than 50 names. `recipe_settings` carries the names that are still wall-role layers of the new draft. `_recipe` drops an empty list, so a run made before the round is not stale.

**3. The builder** (v2) passes the names to `detect_floor`. Right after detection, before `read_floor` (`B/build/__init__.py:252`), the items whose key is in `furnitureItems` lose the wall role in `F['items']` and `F['src']` for the rest of that build; items carry their roles per item (`B/build/items.py:255`) [read]. This is D1's "one classification" (C3-2). Those pieces are then not in the wall solid (not built in 3D), not singles (no "single line" flag) and not network strips (no wall ends, so the doorway closings and bridges between them go). One info flag per floor (new kind `loose-furniture`) lists them: "Door finder 2 read 1,634 items of layer 0 as loose furniture, not walls", with **Select** (`ref.keys`).

**Expected on the suite.** Detector: 15/16, extras 1 [ran]. Builder [M4, a near-identical rule run in the real builder]: closings drop from 7 to 4 (closings 3-5 between armchairs and the 0.56 m bridge go; closings 1-2 are furniture touching partitions, anchored, and stay); spaces go from 17 to 15 and the plate from 274.2 to 272.2 m²; one new 0.29 m closing appears inside the walk-in wardrobe, not traced. OI lists every closing and the single-line flag count before and after. A misread partition would show as two rooms merging, and in the flag's selection.

**4. If the owner says no:** rule (e) is left out of `V2`, with no tick and no field; the five passages stay "Not an opening" answers; and the armchair closings get R1's rule instead (`app/docs/rooms/contract-issues/R1.md:160-184`): an end on a detached piece of the network under 12 m² with no span on it is no wall end, measured by OI on the five drawings before it runs in every v2 build (C2-1).

### DR-3.8 The bank's north stair, its top on Level 2

**The evidence [M4 a].** The landing (0.91 × 0.85 m) lies against a continuous facade wall. A full DXF scan of its box finds 23 entities: no arc, no insert and nothing on a door layer. The audited key has no door there. The finder has nothing to read.

**A note, by a general rule** (v2, slabs `'network'`). A stair's room has no door span, passage span or doorway closing within 5 cm. (A stair's room is the place `plate_of` floors because it is mostly stair, `B/build/network.py:766-786`.) It raises `room-open` (info, why `stair room`):
- title: "A stair lands in a space with no door";
- detail: "The 4.5 m² at this stair has no door or passage onto it: the drawing may be missing one. In Walk it is reached by double-clicking the stair."

**Expected.** The bank with v2 gets one note on L2's north strip; with the owner's railing role, also one on L1.

With question 2 answered yes, staff can add the door if the architect confirms one.

### DR-3.9 Not in this round

- **FID-5(a)**, the rounded plate in the suite's bay notches: builder only, cause untraced (`RR.md:36`).
- **Renaming the flag-kind and ref workarounds:** it would move every new-rule overlay.
- **S11**, a far "Floor here".
- **Proposing the furniture tick, or layer 0 = wall, by itself.** Layer 0 never gets a role from its contents (`B/suggest.py:173-175`, a rule of the upload milestone that covers every upload). The floor note and STATUS tell staff instead.
- **A pair pick, remembering the declaration per office, and phones.**

---

## 4. The contract change (step O0, once; then frozen again)

Every member is optional, so old settings, fixtures and outputs stay valid. It is recorded in `app/docs/doors/contract-issues/O0.md`. Rows marked Q1 or Q2 are built on a yes or on no answer, and are dropped on a no.

| Member | `docs/upload/upload-contracts.ts` and its byte copy `W/upload/contracts.ts` | `A/models_upload.py` | `B/contracts.py` | OpenAPI and generated client |
|---|---|---|---|---|
| `BuilderOptions.openings?` | `'v1' \| 'v2' \| null`: "The door finder. 'v2': detector/openings_v2.py with the floors rules that read it. Missing or null: 'v1', the 28 Oct finder." (`:142`) | `openings: Literal['v1', 'v2'] \| None = Field(default=None, …)` (`:189-203`) | none: settings are dicts, coerced in `build/settings.py` | `BuilderOptions` gains one optional property |
| `OLD_FINDER`, `NEW_FINDER` | `export const OLD_FINDER = { openings: 'v1' } as const;` and the same for `NEW_FINDER` with `'v2'` (the form `test_contracts.py`'s regexes read) | `OLD_FINDER: dict[str, str] = {'openings': 'v1'}` and `NEW_FINDER`, beside `:68-70` | the same, beside `:210-212` | none |
| `BuildSettings.wallsWithFurniture?` (Q1) | `string[]`: "wall-role layers that also hold loose furniture (door finder 2)" (`:232`) | `walls_with_furniture: list[str] = Field(default_factory=list, alias='wallsWithFurniture')` | none | `BuildSettings` gains a property |
| `RoomFixMemory`, `RoomFix.of?` | `{ area: number; names: string[]; c: Vec2; source: string }`; `of?: RoomFixMemory \| null`: "what the fix was made for: m², the room's names (none for an unfloored area), its centre (sheet m) and the floor's source file; missing or null: not checked" (`:214`) | `class RoomFixMemory(StrictModel)`; `RoomFix.of: RoomFixMemory \| None = None` (`:248-255`) | none | new schema `RoomFixMemory`; `RoomFix` gains a property |
| `AddedOpening`, `Fixes.addedOpenings?` (Q2) | `{ floor: FloorKey; a: Vec2; b: Vec2; kind: 'door' \| 'window'; head: number \| null; sill: number \| null }` in sheet m, counted in the 5,000 other fixes (`:220`) | `class AddedOpening(StrictModel)`; `added_openings: list[AddedOpening] = Field(default_factory=list, alias='addedOpenings')` (`:267-274`) | `class FixesReportDoors(FixesReportRooms, total=False): addedOpenings: list` | new schema; `Fixes` gains a property |
| `FlagKind` | `+ 'door-symbol' \| 'room-fix-moved' \| 'loose-furniture'` (`:681-685`) | the `Literal` (`:58-62`) | none | none (the overlay is a worker file) |
| `Flag.ref.across?` | `string[]`: "wall lines across a door symbol's opening" (`:699-705`) | `FlagRef.across: list[str]` (`:819-830`) | none | none |
| `BuildResultInfo.doorFinder?` | `'v1' \| 'v2' \| null`: "the door finder the run used (its spec); null before a run" (`:854`) | `door_finder: Literal['v1', 'v2'] \| None = Field(default=None, alias='doorFinder')` (`:1112-1123`) | none | `BuildResultInfo` gains a property |
| report types | none | none | `class FloorReportDoors(FloorUploadReportRooms, total=False): doorSymbols: list; looseFurniture: dict`: new classes only, so the frozen `test_contracts.py` walk of the rooms block does not change | none |
| header | the round's line under the rooms milestone's | | | |

**Why the finder is a pair of its own.** `OLD_RULES` and `NEW_RULES` are pinned exactly by the frozen `services/builder/tests/test_contracts.py:157-169`, and `carries_rules` gates on any of the three keys (`A/drafts/adopt.py:54`, `:113-118`). The finder has its own carry rule (DR-3.1.2), and `setRules` writes both pairs together (DR-3.1.3).

**Also in O0:**
- placeholder texts for the three kinds in `FLAG_KIND_TEXT` (`W/build/FlagList.tsx:17`, the only `Record<FlagKind, …>` [read]);
- `with_doors_defaults` in `services/api/tests/test_upload_scaffold.py:204-225`. Its 14 fixture round trips would otherwise fail on `openings: null`, `wallsWithFurniture: []`, `of: null` and `addedOpenings: []` (C2-7);
- `fixtures/upload/settings/*-doors.json`: the `-rooms` ones plus `'v2'`; `suite-revit-doors.json` also declares `["0"]`;
- `tools/doors/make-door-dxf.py`, with its variants: a wall with a found door; a door in a wall drawn through as a solid fill; a door symbol whose wall lines run on across it and that neither finder reads (the manifest says why); a casement swing on the window layer outside a facade; a fenced terrace with a name; a folded chain behind a joinery end;
- `fixtures/doors/room-names.cases.json`;
- vendoring drop 1 (DR-6.2);
- O0.md, and the `app/CLAUDE.md` section.

**Checks after O0:** `node tools/check-openapi-additive.mjs` with the default base and with `--base 8195ec1`; `upload-contracts-copy.test.ts`, `upload-generated-types.test-d.ts` and `upload-fixtures.test-d.ts`; `test_contracts.py` and `test_r_fixtures.py` green and unedited (the latter pins only the rooms milestone's eight kinds, `test_r_fixtures.py:152-156` [read], so three new kinds do not trip it).

---

## 5. Tests and acceptance criteria

**New tests.** Each package runs only its own, quickly; the whole batch runs once in OI.
- Builder `services/builder/tests/test_o1_*.py` (settings, detect (heavy), network, rooms, names, overlay, drawings (heavy) and, with Q2, added); API `services/api/tests/test_o2_{finder,settings,rooms}.py`; web `apps/web/test/doors/*`; browser `tests/e2e/doors.spec.ts`, with a mock arm and one real-worker arm.
- **Provisional goldens:** `test_o_doors_golden.py` (marked acceptance), recorded by OI from the `-doors` settings for bank, house, old suite, tower and the Revit suite (declared). They are marked provisional until the sixth drawing.
- **The bank built with the draft's own options:** OI adds `test_o2_builder.py::test_bank_new_draft_v2`, which builds the bank through the API with v2 and the real worker. Its model is expected to equal `BANK_NEW_RULE_SHA1`, because no bank record changes and M4 found no FID-2 change on the bank [inferred]; its overlay gains the stair note.

**Updated on purpose,** each with its reason in the step's note:

| File | Change | Step |
|---|---|---|
| `services/builder/tests/test_vendor.py` (frozen) | `EXPECTED` gains `openings_v2.py` with prefix `None`, as `merge_cad.py` has (`:23`); the fresh-process test (`:61-91`) loads both detectors and checks that both report `SLOW_FLOOR` 60 and `FRAME_ROWS_MAX` 3000 | O0 |
| `services/api/tests/test_upload_scaffold.py:204-225` | `with_doors_defaults` | O0 |
| `services/api/tests/test_r5_rules.py:113` | `kept` gains `'openings'` | O2 |
| `services/api/tests/test_r5_builder.py:151-157` | the earlier way writes `{**OLD_RULES, **OLD_FINDER}`; `HOUSE_OLD_STAMP` stays the guard | O2 |
| `services/api/tests/test_r5_builder.py:45-51` | the comment now says the bank test pins v1: its settings are replaced (`:186-188`), so `openings` is null; `BANK_NEW_RULE_SHA1` is unchanged (C2-7; D2's planned `BANK_V2_SHA1` is dropped) | O2 |
| `tools/rooms/acceptance/upload-uf/cases/edit_a12.py` and `upload-ur/cases/edit_a12.py` (`:24-26`) | also write `openings: 'v1'` | OI |
| `apps/web/test/rooms/settings.test.ts:42-50` | `setRules`' expected options include the finder pair | O3 |
| `apps/web/test/rooms/{settings,fixes}.test.ts` | room fixes carry `of` | O3 |
| `apps/web/test/plan/{hit,canvas}.test.ts(x)` | the `nearest` / click-order pins the new rules move, each named in O3's note | O3 |
| `tests/e2e/plan-canvas.spec.ts:257-296` | the One-item box over bank block `BA/6E0` (17 door-role items wholly inside) now leaves the door items out. Expected: the non-door items, plus a case where the box holds only door items (C3-11) | O4 |
| the acceptance tools' new-draft figures (`tools/rooms/acceptance`) | re-recorded with reasons | OI |

**Guards: green and unedited.**
- `services/builder/tests/test_r_old_rule.py` with `fixtures/rooms/old-rule.sha1.json`; `packages/viewer/test/unit/modes/walk-parity.test.ts`; `test_r_rooms_golden.py` (its `-rooms` settings name no finder, so they build v1); `test_u3_detect.py` (the v1 oracle: 24/25/86/25/31/34); `BANK_NEW_RULE_SHA1` in both files; `test_contracts.py`, `test_r_tracer.py`, `test_r_fixtures.py`, `rooms-testids.test.ts` and `upload-contracts-copy.test.ts`;
- `node tools/rooms/reference.mjs versions --check`, and `store %TEMP%\wt-r0\acc-9nov --check docs/rooms/reference/acc-9nov.versions.sha1`;
- `git status --porcelain -- . ":(exclude)app"` lists only OD's detector files.

| # | Criterion | Proved by |
|---|---|---|
| DRA-1 | Nothing old moves: every guard above | the guards, in OI's one run |
| DRA-2 | `openings` missing, null or `'v1'` give byte-identical outputs (model, overlay, report, stages, top view, Max script, CSV) | `test_o1_settings.py::test_missing_null_v1_same_outputs` (heavy, bank-rooms) |
| DRA-3 | Every row of DR-3.1.2's table; old settings come back with `openings: null`, not `'v1'` | `test_o2_finder.py::test_who_gets_v2` (parametrised), `::test_old_settings_come_back_null` |
| DRA-4 | The earlier way is the earlier way: `setRules` writes both pairs; the house's earlier-way build gives `HOUSE_OLD_STAMP`; both A-12 cases give the 9 Nov stamps | `settings.test.ts`; `test_r5_builder.py` (updated); the acceptance run (OI) |
| DRA-5 | A run made before the round is not stale after a save that changes nothing | `test_o2_finder.py::test_run_before_round_not_stale` |
| DRA-6 | v2 in the app equals the detector: its records equal `detector/output_v2/<name>_openings.json` on the six caches and on the suite with both mappings; its symbol rows carry keys with the app's reader cache | `test_o1_detect.py` (heavy; the one name for the oracle test) |
| DRA-7 | The detector's development gate passes (DR-7.3), with the synthetic set as expected | `detector/fix_round_<date>/tools/run_gate.py` output, read by OR |
| DRA-8 | Door-symbol flags only in v2. Check flags per floor, with the fixture and the suggested mappings: bank 0/0, tower 0/0, old suite 0, house ≤ 2 / ≤ 1, Revit suite 0 (info ≤ 2). The owner's suite roles: 0 check plus one floor note. `ref`, `at` and `bbox` by kind | `test_o1_overlay.py::test_door_symbol_flags`; `test_o1_drawings.py::test_door_symbol_counts` (heavy) |
| DRA-9 | "Not a door" writes one `SetAside` per key with `floorPast: true`, in one change; after Rebuild the flag is gone and the opening count is the same | `apps/web/test/doors/cards.test.tsx`; `test_o1_drawings.py::test_not_a_door_clears_the_flag`; `doors.spec.ts` |
| DRA-10 | "Set aside the N lines across it", on `make-door-dxf.py`'s lines-across variant, sets aside exactly those lines; after Rebuild the door is found | `test_o1_drawings.py::test_lines_across_button` (heavy); `cards.test.tsx` |
| DRA-11 | The rules line names the last build's finder and says when the next differs; **Use door finder 2** shows on the mix only; the fold's two selects and their line | `apps/web/test/doors/rules-line.test.tsx`; `doors.spec.ts` mock arm |
| DRA-12 | A v2 detector error names the finder, and the web offers the first finder; an `extras()` error leaves the run green with one info flag | `test_o1_detect.py::test_v2_error_names_the_finder`, `::test_extras_error_is_one_info_flag`; `apps/web/test/doors/run-error.test.tsx` |
| DRA-13 | Picking at 769 × 560 at the opening zoom, aims within 2 px. The exact entry (or a coincident duplicate) on the suite's 15 crossing lines ≥ 94 %; bank reported against today's 37 %; structure-line share on the bank ≥ 96 %; door and furniture within 3 points of today. A click 6-13 px from a marker centre with a line in reach takes the line, within 5 px the marker. A box over a doorway returns no door item; a box of door items only returns them. The hover stroke follows the expected entry (FakeCtx). In Edge, the tooltip `[data-plan-tip]` names the line and the next click selects that key (C3-10) | `apps/web/test/doors/pick.test.ts`; `canvas.test.tsx`; `doors.spec.ts` |
| DRA-14 | K: a fenced terrace's name 1.0 m from a room, and a name in an area answered outdoors, are labels with no space, no flag and no room; v1 as today | `test_o1_rooms.py::test_terrace_name_is_its_label` |
| DRA-15 | L: the same source is not checked; a re-upload moved 5 m is held back and flagged; an unnamed twin room is caught by the centre; different names count as moved; staff names are ignored; no `of` behaves as today; Move-to only for a unique named room; units scale `of`; the card's buttons find their fix after another fix was removed | `test_o1_rooms.py::{test_same_source_not_checked, test_moved_reupload_held_back, test_unnamed_twin_by_centre, test_names_differ, test_staff_names_ignored, test_no_memory_as_today, test_move_to_unique_named_room}`; `test_o2_rooms.py::test_units_scale_memory`; `apps/web/test/doors/room-fix.test.ts` |
| DRA-16 | One names rule: web and builder give the same keys on `fixtures/doors/room-names.cases.json` (a 250-character name, `\x9f`, tabs, 60 names); the API takes what the web writes | `test_o1_names.py`; `apps/web/test/doors/names.test.ts`; `test_o2_settings.py` |
| DRA-17 | FID-2: house v2 has no piece of plate0 north of the upper facade over 0.05 m² (today 8, 3.18 m²); the shower space is reported; v1 is unchanged | `test_o1_drawings.py::test_house_swings` (heavy) |
| DRA-18 | (Q1) Suite declared: 15/16 with ≤ 1 extra; closings 3-5 and the 0.56 m bridge gone; no single-line flag on a furniture item; one `loose-furniture` flag; closings 1-2 and any new closing listed. A non-wall name is refused with a 422; the recipe carries wall-role names | `test_o1_drawings.py::test_suite_declared` (heavy); `test_o2_settings.py` |
| DRA-19 | The north stair: bank v2 has one `room-open` info at L2's north strip; v1 none | `test_o1_network.py::test_stair_room_note`; `test_o1_drawings.py::test_bank_stair_note` |
| DRA-20 | Opening fixes are listed with Remove; "matches no opening" when unmatched; a v1 draft with a `'none'` fix on suite passage 016, switched to v2, shows the row, and after Remove the next build has no such flag | `apps/web/test/doors/fix-rows.test.ts`; `test_o1_drawings.py::test_unmatched_opening_fix_after_v2` |
| DRA-21 | (Q2) The synthetic door added through a drawn-through wall is cut as `L1-A01` on the centre line, its row matched and its symbol answered; off any wall it gives `fix-unmatched`; `coerce` keeps the list; Walk passes it in the offline file | `test_o1_added.py`; `doors.spec.ts` real arm |
| DRA-22 | The API change is additive against the default base and `8195ec1`; the two TS copies are equal | `node tools/check-openapi-additive.mjs` (both) |
| DRA-23 | One full run green: typecheck, unit, builder (with `WT_ACCEPTANCE=1`, `WT_INTEGRATION=1`), API with the real worker, e2e, harness, `check:pins` | OI's summary |
| DRA-24 | (should, as RA-17) The whole Check step, timed by OR's staff-path reviewer on the Revit suite (layer 0 wall, declared) and the house: first version ≤ 30 min, second with fixes carried ≤ 15 min; check flags per kind before and after, and the same with v1 (C3-3; today 28.4 min on the suite for rooms flags alone, with 26 opening cards never timed) | OR's note, `docs/doors/GAPS.md`, STATUS |

---

## 6. Work packages and their order

### DR-6.1 Set-up (the main session)

- **The branch** is `doors-round`, made by the main session. No step commits, switches branches or stashes.
- **The owner's running app (C2-9).** `npm run dev` serves this working tree. Its API does not reload code (`app/CLAUDE.md:119`, `:281-283`) and checks worker files with the old models; the web hot-reloads. From O1 on, a new upload's reading would fail (`propose.py` writes `options.openings`, which the running API refuses: `A/drafts/validate.py`, `extra='forbid'`); from O3 on, saving a room fix would fail on `of`. Builds of existing drafts, saved versions and the viewer keep working. The main session either runs the round in a separate `git worktree`, but only if `node_modules`, both `.venv` folders and the extracted LibreDWG (none of them in git) can be linked in without an install, or tells the owner before O0 not to upload or use the Check step until the merge. Either way the hand-over and STATUS say "restart `npm run dev` after the merge".
- **Every run** sets `WT_TMP`, `WALKTHROUGH_DATA_DIR=<WT_TMP>\data` and `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache`. Never 5710 or 8710, `app/data`, `dist/` or the default cache. One headless Edge at a time (`tools/edge-lock.mjs`), and the machine run lock for heavy tests.
- **Each package runs quick targeted checks only.** The whole batch is tested once (OI) and reviewed once (OR).

### DR-6.2 The steps

The ports block 5770-5776, 8770-8776, 4770-4776 and 9770-9776 is free in every table of `app/CLAUDE.md` and in the docs [read].

| Step | Web / API / preview / CDP | `WT_TMP` | Owns (writes only these) | After |
|---|---|---|---|---|
| **OD** detector | none | `%TEMP%\wt-od` | private work in `wt-od`. In the project only at the drops: `detector/openings_v2.py`, `detector/output_v2/**`, `detector/mappings/suite_revit.json` (the declared copy), `detector/fix_round_<date>/**`, the detector README's section | starts with O0 |
| **O0** scaffold | 5770 / 8770 / 4770 / 9770 | `%TEMP%\wt-o0` | DR-4's table in the four copies and the generated client; `B/vendor/**` (drop 1) and `test_vendor.py`; the `FLAG_KIND_TEXT` placeholders; `test_upload_scaffold.py`'s helper; `fixtures/upload/settings/*-doors.json`, `fixtures/doors/**`, `tools/doors/make-door-dxf.py`; `docs/doors/contract-issues/O0.md`; the CLAUDE.md section | the answers to Q1 and Q2 (or the defaults); OD's drop 1 |
| **O1** builder | 5771 / 8771 / 4771 / 9771 | `%TEMP%\wt-o1` | `B/build/{detect, settings, doors (new), report, network, rooms, bank, __init__}.py`, `B/propose.py`, `B/out/overlay.py`; `services/builder/tests/test_o1_*.py` | O0 |
| **O2** API | 5772 / 8772 / 4772 / 9772 | `%TEMP%\wt-o2` | `A/drafts/{adopt, builds}.py`, `A/settings_check.py`; `services/api/tests/test_o2_*.py` and the lines updated on purpose | O0 (parallel with O1 and O3) |
| **O3** staff app | 5773 / 8773 (mock) / 4773 / 9773 | `%TEMP%\wt-o3` | `W/build/**`, `W/plan/{controller, hit, draw, colours, marks}.ts`; `apps/web/test/doors/**`; the mock API; the rooms tests' updates | O0 (parallel) |
| **O4** browser specs | 5774 / 8774 / 4774 / 9774 | `%TEMP%\wt-o4` | `tests/e2e/doors.spec.ts`; `plan-canvas.spec.ts`'s box test; checks of `rooms.spec.ts` and `upload.spec.ts` | mock arm after O3; real arm after O1 |
| **OI** integration | 5775; e2e 5711 / 8711; API 8775 / 4775 / 9775 | `%TEMP%\wt-oi` | vendoring drop 2 (`VENDOR.json` and the copy only); `test_o_doors_golden.py` (provisional); `test_o2_builder.py::test_bank_new_draft_v2`; the acceptance tools' updates and figures; **the one full run**; `docs/doors/GAPS.md`, the STATUS section, the plan row | O1-O4; OD's drop 2 |
| **OR** review and fix | 5776 / 8776 / 4776 / 9776 | `%TEMP%\wt-or` | **the one review** (DR-7.7), its fixes, the affected tests again; a re-vendor if a fix touches `V2` | OI |

**The drops (C1-10, C2-8, C3-7).** Each file has one owner, and the landing is counted once (O0, O1, OI). OD works in a private copy, as on 28 Oct, and writes `detector/openings_v2.py` only at a drop.
- **Drop 1**, by the end of O0: the full interface of DR-2.8, with the rules ported from the what-ifs. O0 vendors it, with `EXPECTED`'s prefix `None`.
- **Drop 2**, measured and audited: OD writes it into `detector/` at the start of OI, and OI copies it in at once. So `test_copy_equals_prototype` (`test_vendor.py:45-51`) never runs red, and `test_vendor.py` is not edited again.
- Drop 2 changes rule internals only, never the interface.

**What each package changes:**
- **O1 builder:**
  - `build/settings.py`: `OPTIONS` gets `OLD_FINDER`; `RULE_VALUES['openings']` is `('v1', 'v2')`; `None` becomes `'v1'`; `coerce` keeps `wallsWithFurniture`, `of` (area as a float, names as text, `c` through `_vec`, source as text) and, with Q2, `addedOpenings`. `propose.py`: `OPTIONS` gets `NEW_FINDER`.
  - `build/detect.py`: `detect(..., finder='v1', furniture_layers=())` loads `'openings'` or `'openings_v2'`; the result gains `doorSymbols`, `swingItems`, `furnitureItems` and `extrasError`; `swingsUnmatched` is kept for both finders.
  - `build/__init__.py` `prepare_floors`: passes the finder and the declared layers (`:197`); drops the wall role of furniture items before `read_floor` (`:252`); `floor_info` gains `swingItems`; with Q2, the added records.
  - `build/doors.py` (new): `v2(X)`, the symbol rows, M4's swing test, `added_records`, `answered`. `build/report.py`: `doorSymbols` and `looseFurniture`, v2 only.
  - `build/network.py`: `boundary_paths(items, skip)`; the v2 skips; in `plate_of`, K's outside list, the stair rooms and L's checks. `build/rooms.py`: `name_rooms(..., outside=None)`, `space_names`, `room_name_key`. `build/bank.py`: `outside` into `name_rooms` (`:1090`) and the stair-room rows.
  - `out/overlay.py`: the three new kinds, the floor note, the stair note, the `extras()` error flag, with Q2 the added openings, and the header table.
- **O2 API:**
  - `adopt.py`: `OPTIONS` gets `NEW_FINDER`; `finder_for(raw)` per DR-3.1.2; `recipe_settings(..., finder)`; the declared names kept or dropped; `rescale` for `of` and, with Q2, the added openings.
  - `builds.py`: `create_build` uses `finder_for` (`:403-405`, `:414`, `:434`); `_result` gives `door_finder`; `_recipe` drops a null `openings`, an empty `wallsWithFurniture`, null `of` and empty `addedOpenings`, on both sides.
  - `settings_check.py`: the declared names; `of` (area finite, 0 < area ≤ 100,000; names by the rule; `c` finite; source text ≤ 64); with Q2, the added openings (floor exists, a ≠ b, 0.3-7.0 m, head and sill as an `OpeningFix`'s, counted in `MAX_OTHER_FIXES`).
  - No route, decorator or path changes.
- **O3 staff app:**
  - `settingsEdit.ts`: `setRules` writes both pairs; `finderOf`, `setFinder`; the declared layers; `memoryOf`; the names rule; `setRoomFix` keeps `of` (today it rebuilds the fix from five fields, `:432-442`); `keepHereFix`, `moveFix`; with Q2, the added-opening edits.
  - `LayersStep.tsx` (the tick), `FloorsStep.tsx`, `RulesLine.tsx`, and the run-error advice in `steps.ts` with its button.
  - `FlagList.tsx`: the kinds' texts and the buttons `flag-not-door`, `flag-lines-across`, `flag-keep-here`, `flag-move-fix`, `flag-remove-fix` and, with Q2, `flag-add-door`; test ids are declared where used, since `testids.ts` is frozen (as `FlagList.tsx:45-47` does).
  - `roomsFixes.ts` (the opening rows; `flagFix` for the new kinds; `outdoorsFix` writes `of`), `RoomsPanels.tsx` (`RoomPanel.write` passes `of`), `CheckStep.tsx` (the handlers and `CANVAS_HINT`; with Q2, the "The line makes" select and the opening editor for an added opening), and the `plan/` files of DR-3.3.
  - The mock API: new drafts `'v2'`, `doorFinder`, one flag of each new kind. PC first: the new controls sit in the desktop layout; drawing text (layer names, room names in `of`) stays DOM text only.
- **O4 browser specs:**
  - `doors.spec.ts` mock arm: the rules line; the door-symbol card (marker click selects; Not a door; lines across); the moved card; the tooltip and the next click at the bank's opening zoom; a box over a doorway.
  - The real arm (heavy): `make-door-dxf.py` built with v2 shows the flag; with Q2, Add → Rebuild → `L1-A01` → Save → the offline file's doorWalks pass.
- **OI:** as in the table; it also writes `docs/doors/GAPS.md` with every count DRA-8 and DRA-18 name, under all three suite role sets.
- **OR:** DR-7.7.

---

## 7. The measurement and review protocol for the door finder

### DR-7.1 Inputs, fixed for before and after

- **Caches:** the six `prims.pkl` of `wt-u0/ref/proj/detector/<name>` (manifest `wt-u0/ref/manifest.json`), and the suite's cache made by `detector/tools/prims.py suite_revit` from `wt-r0/ref/suite-revit/9e84e27f…/libredwg-0.14/plan.dxf` (sha1 `47faf6f7…`); all copied into `wt-od`.
- **Mappings:** `detector/mappings/<name>.json` (six); the suite's first-run mapping `blind_run_suite_revit/mappings_first_run/suite_revit.json`, kept as it is; its declared copy `detector/mappings/suite_revit.json` (`"wallsWithFurniture": ["0"]`); and the owner's draft roles (layer 0 = other), read only from `app/data/projects/presidential-suite-layout/builds/20261112T005702-ee1ed2/settings.json` and derived as `B/roles.py` does (C1-3).
- **Keys:** `keys/final/all.json` (143 scored), `keys/tower/tower_audited.json` (54), `keys/suite_revit/suite_revit_audited.json` (16 scored, 26 optional). **The scorer** `tools/score.py`, unchanged.

### DR-7.2 Runs

- v1 and v2 on the eight floors, plus the suite under all three role sets. Older, tower and suite are reported apart.
- Every record compared at 1 mm, all fields and all kinds.
- The `extras()` counts per floor, and the time per floor.

### DR-7.3 The gate (development figures; never reported as the held-out result)

- **No record of any kind** (door, window or passage) is added, removed or changed beyond 1 mm on any of the eight floors, except those in a written list. Each entry in the list names its rule and is accepted by the auditors. The list today:
  - the three passages (f) removes (ground-030, L29-020, L30-028);
  - the suite's scored changes;
  - with (e), the optional bay window (4 cm) and one hinge side.

  This replaces D1's doors-and-windows-only clause (C1-5). On the older floors and the tower it costs nothing today: only the three passages differ [ran].
- **Bounds equal to the measured values:**

  | Set | Right | Extras |
  |---|---|---|
  | Older | ≥ 139/143 | ≤ 7 |
  | Tower | 54/54 | ≤ 4 |
  | Suite, first-run mapping | ≥ 15/16 | ≤ 6 |
  | Suite, declared | ≥ 15/16 | ≤ 1 |
  | Suite, the owner's roles | ≥ 7/16 | ≤ 2 |

- **The bound, explained.** 14/16 is (a)'s alone. SR-08 needs (d), which gives 15. SR-03 needs (c) and the staff set-aside, which gives 16. The niche stays a staff fix.
- **The synthetic gate set** (DR-7.4): all as expected.
- **Stress** (DR-7.5): under every variant, v2 differs only where v1 differs under the same variant. This is run per rule (the others off) and merged.
- **Speed:** ≤ 1.5× v1 per drawing.

### DR-7.4 The synthetic gate set

It lives in `detector/fix_round_<date>/tools/synthetic.py`, each scene with its expected result.

| Scene | Expected |
|---|---|
| C1's cubicles, closet, and wall beyond a pocket (C1-1) | as v1 |
| a door block with a wipeout over an untrimmed wall | as v1 |
| wall fills on a non-wall layer | as v1 |
| the unit doors cropped and turned 17° and 45° | found by (b) with (a) off |
| an ottoman-like dashed outline across a gap | no head |
| a folding partition of parallel stacked panels (as D16) | not read, as v1 |
| a zigzag bi-fold in a clean gap | folding |
| a pocket door with core lines across | found |
| a hinged door with face lines across | found |
| a pier between two such doors | stays |
| a pocket wall holding its leaf | stays |
| a sliding leaf drawn shut behind carried-across lines | as v1, documented |

### DR-7.5 Stress

The 28 Oct set is re-created, because its scripts are gone [M1 6]: item order (5 seeds) and layer-role order (3); moved 100 km and 5,000 km; turned 17°, 45°, 90° and 301°, and mirrored; coincidence-preserving jitter of 1 nm, 1 µm and 1 mm (5 seeds each), and independent 1 mm jitter; units in m and cm; every LINE cut in two (a known v1 weakness, reported, not blocking); a sweep of each new constant ×0.5, 0.8, 1.2 and 1.5, and ±5 % on every new literal. The constants are read from `V2`. Differences v1 has too [D1]: the suite's curtain-wall bay windows, a Sukhumvit ground window (2.90 → 2.85 m under order seed 1), a Sukhumvit upper door under the move, the presidential double door under the turn, and a few under jitter.

### DR-7.6 Two blind auditors (in OD, before drop 2)

Shuffled, and never told which detector made what, they judge:
- every opening the rules add or remove on the older drawings and the tower;
- at least three kept controls (GW-10, L29W-06, a presidential passage);
- the suite's unscored changes.

A "real" verdict on a removed passage changes the rule before drop 2.

### DR-7.7 The one end-of-round review (OR; C3-9)

The review covers the app and the detector together, as the owner's rule asks (one review at the end):
1. **Code:** the app's code and the detector diff (counterexamples, code and speed, fuzzing).
2. **Two adversarial reviewers** over the six rules together. They get the rule text, the diff, the eight caches and the synthetic set, and try to break the rules on real-looking scenes.
3. **The five drawings' plots,** v1 against v2.
4. **The staff path,** walked as staff would, and timed (DRA-24).
5. **A delta check** of OR's own fixes.

This replaces D1's five per-rule adversarial reviewers, three general reviewers and separate delta review, about 5 h less. The 28 Oct round used two adversarial reviewers.

### DR-7.8 The record

`detector/fix_round_<date>/`, laid out as `fix_round_28oct/`: `README.md`, `merged_openings_v2.diff`, `patches/rule_<a..f>.diff`, `reviews/*.json`, `tools/` (the gate run with the 1 mm compare, the synthetic set, stress and sweep; paths and `OPENINGS_DATA` as arguments, never scratch paths), `output_v2/`, the score files and the declared mapping.

### DR-7.9 The sixth drawing: the next held-out test (after this round)

- **The drawing:** from another office, which the detector has never seen (the plan's item 3 wants one, ideally a house with Thai labels).
- **The discipline,** as on 10 Nov (`detector/README.md:200-215`): the layer mapping from the layer list only; `wallsWithFurniture` only if the layer list shows a wall layer holding furniture; v1 and v2 each run once, unseen; the key made by separate labellers who never see either output; scored with `tools/score.py`; reported as held-out, apart from every development figure. The gate is 80 % right.
- **If v2 passes,** the default stays. **If not,** the main session puts the default for new drafts back to the owner with the figures, and the causes start the next fix round. **Cost when it comes:** about 6-10 h for the key and the run, not in this round.

---

## 8. Risks and hours

### DR-8.1 Risks

| # | Risk | Mitigation |
|---|---|---|
| 1 | The rules are shaped on one family of exports (Revit's pocket-door lines, dashed heads, folded symbols); another office may draw otherwise | Each rule needs the drawing's own evidence, so the likely failure is no gain; the tightened (a) keeps untrimmed short walls as v1; the sixth drawing decides |
| 2 | v2 is the default for new drafts before any held-out figure (C1-6) | The synthetic gate set and the all-kinds 1 mm gate before the merge; the per-draft select; the fallback button on a failure |
| 3 | The furniture tick on a layer whose walls are partly unfilled drops real walls (applied blindly, the older drawings lose 4 openings) | Staff's explicit choice, never pre-ticked; wall-role layers only; the `loose-furniture` flag with Select; merged rooms show it |
| 4 | (f) drops a real doorless vestibule shallower than 0.85 m | None in the keys; the nearest key passage is 1.10 m |
| 5 | (d) keeps a non-opening with dashed lines on both faces (a beam over a niche) | `passage_ok`'s other tests; the heads must stop at the gap's ends; share 0.95 |
| 6 | Ids shift in v2 builds | Opening fixes match by geometry; an overlay `openingId` is per build |
| 7 | Door-symbol cards are noise on a new drawing | Door role, near a wall, no found opening; DRA-8's bars; the floor note for unbounded symbols |
| 8 | L flags a room really changed in a re-upload (> 15 %) | The card says why; Keep it here; same-file fixes are never checked |
| 9 | Holding back surprises staff (a name vanishes until kept) | Check severity, counted on Save; applied-and-flagged is one branch |
| 10 | Wall-first picking takes a wall line when another was meant | The outline under the pointer; measured cost: door +0.6, furniture −2.2 points |
| 11 | The owner's running app refuses uploads and room-fix saves mid-round | A worktree, or the owner is told (DR-6.1); restart after the merge |
| 12 | OD's drop 2 is late | O1-O4 build and test on drop 1, which has the same interface; OI waits |
| 13 | FID-2 and the furniture rule match items by key across two dedupes | Rare; a duplicate keeps its strip; M4's test catches swings |
| 14 | Detection is about 25 % slower | Within 1.5×; the gate measures it |
| 15 | The 28 Oct stress tools are gone | Re-made in OD; counted below |

### DR-8.2 Hours (hands-on developer, the plan's measure)

| Item | Likely | Range |
|---|---|---|
| OD: rules a-f in `openings_v2.py` (the tightened (a), (b) on the rotated rectangle, (d) at 0.95, `ValueError` checks, named constants) | 18 | 13-27 |
| OD: `extras()` (rows by kind with span, at, bbox, nearWall, nearOpening, across; the chain search outside gaps; swing and furniture items) | 8 | 5-12 |
| OD: harness (eight floors, the 1 mm compare of every kind, the synthetic gate set, stress per rule and merged, sweeps) | 9 | 6-14 |
| OD: measurement runs (three suite role sets), the record folder, the detector README | 6 | 4-9 |
| OD: two blind auditors and their outcome; drops 1 and 2 | 4 | 3-7 |
| O0: the contract change (four copies, the generated client), vendoring drop 1, `test_vendor.py`, the fixtures, `make-door-dxf.py`, the names case file, O0.md, the CLAUDE.md section | 10 | 7-14 |
| The option: settings, propose, wrapper, the earlier way tied to the first finder, adopt / create_build / `_recipe` / doorFinder, the rules line and fold, the failure path, tests | 16 | 11-22 |
| The door-symbol flag: rows, the severity rule, the floor note, Not a door, lines across, opening-fix rows | 11 | 8-15 |
| Picking | 6.5 | 4-9 |
| K | 3 | 2-5 |
| L: the memory with centre and source, the names rule, Move it to, the fix found by its point | 13 | 9-18 |
| FID-2 | 3 | 2-5 |
| Loose furniture (Q1): the Layers-step tick, `settings_check`, carry, the wall role dropped in v2 builds, the flag, tests | 7 | 5-10 |
| The stair note | 2.5 | 2-4 |
| OI: integration, the provisional pins, **the one full run**, the notes | 11 | 8-16 |
| OR: **the one review** (app, detector with two adversarial reviewers, the drawings' plots, the staff path timed) and its fixes | 14 | 9-22 |
| **Total** | **~142** | **98-209** |
| Adding a door by hand (Q2: contract 1, builder 5, API 1.5, web 6, browser 1.5) | 15 | 10-22 |
| **Total with it** | **~157** | **108-231** |

Against the two halves: D1 had 54 h, which included a 7 h landing that D2's packages also counted. D2 had 76 h, or 91 h with the option. The critics added about +11 to +17 h of work neither half had: the declaration, the opening rows, the per-kind rows, the timing, the tightening and the synthetic set. Folding the reviews into OR saves about 5 h.

### DR-8.3 What it means for the plan, and agent time

- **The plan.** It holds no hours for this round: the note under its rooms row says the second fix round "has no estimate yet and is not in these figures". Recording about 157 h (142 h without adding doors) moves the first working version from about 818 h to about 975 h, the full internal tool from about 1,023 h to about 1,180 h, and everything from about 1,453 h to about 1,610 h. The main session updates the plan, STATUS and the product doc after the round.
- **Agent working time.** The forecast is about 12-20 h: the 7-9 % that the upload milestone (about 15 h against about 205 h) and the rooms milestone (about 21 h against about 237 h) measured, plus the detector's measurement runs. The measured time is recorded at the end, as for the rooms milestone.

---

## For the owner

**Answered 17 Nov 2026: yes to both** (the owner: "for both q , yes add it"). The furniture tick (DR-3.7) and adding a door by hand (DR-3.2.6) are built; the round is ~157 h hands-on.

Only the questions whose answer changes scope or cost. Both are needed before O0, because the contract changes only once.

1. **The "also holds loose furniture" tick on the Layers step** (DR-3.7). About +7 h in the app, plus about 4 h for rule (e) in the detector.
   - **Yes:** on the Revit suite, five false passages, the armchair doorway closings and the 0.56 m bridge go by rule, and those pieces are no longer built as walls.
   - **No:** rule (e) is left out (about −11 h). The passages stay "Not an opening" answers, and the armchair closings get R1's detached-piece rule instead (+2 h, measured first).
   - **Recommended: yes.** If you do not answer, it is built.
2. **Adding a door by hand** (DR-3.2.6): "Add a door here" on the new flag, and Draw a line → "a door / a window". About +15 h.
   - **Yes:** a missed door can be fixed where no line can be set aside (a wall drawn as a fill), and the bank's north-stair door can be added if the architect confirms one.
   - **No:** the new flag offers only Not a door and Set aside the lines across it. Adding it later needs another contract step, about 3-4 h more.
   - **Recommended: yes.** If you do not answer, it is built.

### Decided by the main session

- **v1 stays byte-identical:** `detector/openings.py` and its vendored copy do not change, and a build with `openings` missing, null or `'v1'` gives today's outputs byte for byte.
- **v2 is a new prototype file,** `detector/openings_v2.py`, vendored beside v1 as `B/vendor/openings_v2.py`.
- **A missing key means v1.**
- **New drafts get v2** (DR-3.1.2). A project put back to the earlier way stays on the first finder (C2-2).
- **Development and held-out figures are kept apart.** Every figure here is a development figure.
- **A sixth drawing the detector has not seen is the next held-out test** (DR-7.9).

**Settled in this revision without asking (no change of scope or cost):** room fixes that moved are held back, not applied; the earlier way includes the first finder; the tick is never proposed by itself; picking gets no pair pick; the round's reviews are folded into the one end review.

**Added by the main session after reading the revision (17 Nov 2026):**
- **The owner's running app (DR-6.1, C2-9): no worktree.** The owner chose on 11 Nov to use the app from this folder between batches, and a worktree would need the two `.venv` folders and LibreDWG linked in, with a risk of testing the main tree's code. OD writes nothing under `app/`, so the app is untouched while OD works. The owner is told before O0 starts that uploads and the Check step may refuse saves until the merge, and to restart `npm run dev` after it.
- **Drop 1 is gate-checked.** OD builds `openings_v2.py` and the gate tools (DR-7.2 to DR-7.5) side by side in `%TEMP%\wt-od`, runs the gate, and only then writes drop 1 into `detector/`. The two blind auditors (DR-7.6) and the record folder (DR-7.8) follow while O0 to O4 build, and drop 2 is copied in at OI's start.
- **Git.** The owner pushed `main` to GitHub on 17 Nov (8195ec1). The round stays on the local branch `doors-round`; nothing is pushed by the agents.

**Decided by the main session after step OD's gate (17 Nov 2026; record: `%TEMP%\wt-od\gate\GATE.md`):**
- **Drop 1 is in `detector/`:** `openings_v2.py` sha1 `71f71477fed1` (gate PASS; synthetic 19 of 19; per-rule stress clean; speed at most 1.22 × v1), `mappings/suite_revit.json` (the first-run mapping plus `"wallsWithFurniture": ["0"]`) and `output_v2/` (the six older floors, `suite_revit_openings.json` declared and `suite_revit_first_run_openings.json`), each equal to the gate's own script-mode run.
- **DR-7.3's stress clause, amended: three known differences, not blocking.** Merged stress passes 34 of 37 blocking variants. The three that fail are all on the suite with layer 0 declared (rule e on), under 1 mm of noise: the optional bay window at (12.93, 11.82) jumps 0.29 m (cjit-1mm-3, ijit-1mm-4) and SR-02 is lost (ijit-1mm-5). Both trace to v1's own code that v2 shares, on the wall solid rule (e) changes as designed: the bay branch's ±0.15 m section filter (a rounding tie at 0.1498 m, no EPS; v1's other bay windows move the same way under the same noise) and `find_strips`' far-face test over a whole long face (README "Fragile by design": a gap's direction from one short wall-end face). Fixing them would change v2 outside the six reviewed rules, so they are recorded as known differences, added to `detector/README.md`'s limits, and left for a later round. No score on the drawings as drawn changes.
- **SR-03 gets a card (OD deviation 2).** Its folded-chain row measures `nearWall` 0.364 m from the span's middle, which DR-3.2's table sends to the floor note. In the builder's severity rule a `folded leaves` row with why `no-gap` is a **check** card whatever its `nearWall` (the chain search already requires its leaves to end on a wall face line). DRA-8's bar for the Revit suite becomes **1 check (SR-03) and ≤ 2 info**.
- **No "lines across" button for a sliding leaf (OD deviation 4).** For a leaf parked in its pocket, `across` lists the pocket wall's lines, so the builder offers `ref.across` only on swing and folded-chain rows, never on `sliding leaf` rows.
- **Door-role rows** are suite 3 (the riser double doors' two second leaves and SR-03's chain), Sukhumvit upper 1, the rest 0 (OD deviation 1: as DR-2.3 requires).

**After the round's one review (19 Nov 2026; record `contract-issues/OR.md`):** six reviewers found 32 problems the tests did not catch; 30 were fixed (22 as proposed, 8 adapted), 2 are left (the house's open casement sashes still built as glass fins outside the facade; older check flags with no "checked" answer). Door finder 2 changed where a rule was wrong (rule a: the opening must fit the symbol and not run into a cross wall's notch, `CARRIED_FRAME` 0.03; rule f: the recess closed on both sides; rule c: only where door finder 1 has no reading, `FOLD_ANGLE` 40; `extras()`: "lines across" only the doorway's own pieces) and is now sha1 `0b9b7f77f77a`; the gate was run again and passes as before. The rule texts of section 2 describe drop 1; OR.md section 4 has the changes. A fresh check of the fixes found three more in the staff app (D-1 a floor key clash, D-2 the room-fix memory while the build is stale, D-3 a card's words), fixed after it. The staff path (DRA-24): the Revit suite's Check step about 24 min for a person with door finder 2 (37 min with the first finder), the house about 24 min.

---

## Review notes

Every finding was checked against the code or the data. The measured ones were re-run in `wt-dr/rev` where marked [ran]. Of the 35 findings: 28 accepted (one of them extended), 7 adapted, none rejected outright. Parts of C1-3 and C3-6 were rejected; see their rows.

| Finding | Decision | Why (one line) |
|---|---|---|
| C1-1 (a) widens doors on short untrimmed walls | **Accepted** | [ran] the three scenes reproduce (0.90 → 1.60 m, 0.85 → 1.00 m, closet 0.80 → 1.40 m, a false 1.2 m passage); the tightened tests keep them as v1 and keep the eight floors' figures (DR-2.1); the scenes join the gate set |
| C1-2 the app never passes the declaration; `SystemExit`; interface mismatch | **Accepted** | [read] D2 has no such field; `G:83`, `O:1993-1994` and `:2013` raise `SystemExit`, and `detect.py:45-52` and `step.py:209` catch `Exception` only; DR-3.7, DR-2.0, DR-2.8 |
| C1-3 the suite gain needs layer 0 = wall | **Adapted** | [ran] owner roles v1 5/16 → v2 7/16, with 6 check cards all unbounded; both role sets reported, plus the floor note (DR-3.2). Its Layers-step proposal of layer 0 = wall is rejected: it changes the upload milestone's rule for every upload (`B/suggest.py:173-175`) |
| C1-4 severity floods non-door symbols | **Accepted** | [ran] D2's rule gives 6 check cards on the house's upper floor (4 window sashes); merged with C3-1 |
| C1-5 the pass bar gates too little | **Accepted** | [ran] the 1 mm all-kind compare shows only the three passages on older floors and the tower, so the strict gate costs nothing; bounds equal to the measured values; synthetic set; per-rule stress; constants from `V2` [read: `stress_v2.py:7`, `wi_v2.py:22`] |
| C1-6 v2 is the default with no held-out figure | **Adapted** | The default for new drafts is the main session's decision and stays; the merge is gated on the synthetic set and the 1 mm gate, a failure offers the first finder, and the sixth drawing decides whether the default stays (DR-7.9) |
| C1-7 (b) only on axis-parallel crops | **Accepted** | [ran] fires at 0° and 90°, not at 17° or 45°; the rotated rectangle, plus per-rule stress |
| C1-8 (d)'s margin is small without (e) | **Adapted** | [ran] the ottoman counts up to 0.85 and stops at 0.88; the single-line form does not help (one ottoman line covers 0.85-0.87), so the share is raised to 0.95 (the real heads count at 0.98) |
| C1-9 the folded reader needs a gap | **Accepted** | The chain search along wall faces (why `no-gap`) is gated on listing SR-03 and nothing else, else dropped (DR-2.3) |
| C1-10 the landing is counted twice; drops | **Accepted** | One owner per file, D1's 7 h landing dropped, the drop plan of DR-6.2 [read: `test_vendor.py:45-51`] |
| C2-1 no field for the declaration | **Accepted** | Same as C1-2; "absent or empty" is settled: no fallback in the yes branch, and R1's rule only on a no, measured first |
| C2-2 the earlier way builds v2 | **Accepted** | [read] `settingsEdit.ts:361-366`, `test_r5_builder.py:151-157`, `edit_a12.py:24-26`, `adopt.py:113-128`; `setRules` writes the finder pair, and a closed-rooms recipe gets `'v1'` (DR-3.1.2-3) |
| C2-3 area and names cannot tell unnamed twins apart | **Accepted** | [ran] 235 of 4,098 pairs (5.7 %), 0 with a centre; `c` added, combined with C3-5's source |
| C2-4 the v2 failure path | **Accepted** | [read] `detect.py:39-52`, `steps.ts:152-155`; the finder is named, a fallback button, `extras()` in its own `try` (DR-3.1.5) |
| C2-5 the two interfaces differ | **Accepted** | One table in DR-2.8, with leaf, open, sweep, span, at, bbox, nearWall, nearOpening and across; a null span gives no "Add a door here" |
| C2-6 four name rules | **Accepted** | [read] `rooms.py:196`, `settings_check.py:45-47`, `settingsEdit.ts:399-404`; one rule with a shared case file (DR-3.5.6) |
| C2-7 the fixture round trip; the bank pin | **Accepted** | [read] `test_upload_scaffold.py:204-225`, `test_r5_builder.py:186-188`; `with_doors_defaults`; the bank test stays and pins v1; a separate v2 real-worker test in OI |
| C2-8 drop 1 turns a frozen test red | **Accepted** | Drop 1 vendored with prefix `None`, as `merge_cad.py` (`test_vendor.py:23`); OD works privately; drop 2 is copied at OI's start |
| C2-9 the owner's app serves this tree | **Adapted** | [read] `app/CLAUDE.md:119`, `:281-283`; a worktree only if the dependencies can be linked without an install, else the owner is told; a restart after the merge (DR-6.1) |
| C2-10 `coerce` drops `addedOpenings` | **Accepted** | [read] `B/build/settings.py:132-135`; kept, written only when not empty |
| C2-11 the card finds its fix by index | **Accepted** | [read] `overlay.py:626-632`, `settingsEdit.ts:443-447`; by floor and point (DR-3.5.5) |
| C3-1 the severity rule is noise | **Accepted** | [ran] its counts reproduce; the merged rule (door role, near a wall, no found opening) and DRA-8's bars |
| C3-2 no input for rule (e) | **Accepted, extended** | With C1-2; the builder also drops the furniture's wall role (D1's "one classification"), which settles D-4 and D2's question 2 without a wall-end hook (DR-3.7) |
| C3-3 no timing criterion | **Accepted** | DRA-24 (should), as RA-17 |
| C3-4 an unmatched opening fix cannot be dropped | **Accepted** | [read] `overlay.py:650-656` (ref `{fix}` only), `roomsFixes.ts:138-158`; opening rows with Remove (DR-3.2.5) |
| C3-5 L flags staff's own edits; no re-aim | **Adapted** | `of.source` limits checks to re-uploads; "Move it to …" only for a unique named room (unnamed rooms: Keep or Remove); held back is kept and not asked (no cost change) |
| C3-6 AC-9 counts the role, not the line | **Adapted** | The exact-entry measure at 769 × 560 is accepted (DRA-13). The pair pick is rejected: Alt+Shift would break Shift-to-add, and the lines-across button covers doorways |
| C3-7 two owners for the landing files | **Accepted** | With C1-10 and C2-8 (DR-6.2) |
| C3-8 kinds other than swings; SR-03 unreachable | **Adapted** | Per-kind rows and swings-only Add a door are accepted, and "Set aside the N lines across it" is built. It does not fix SR-03 [ran: its five lines stand beyond the opening, y 0.334-0.959, not across it]; the card's words point there |
| C3-9 more reviews than 28 Oct | **Accepted** | Two adversarial reviewers and two blind auditors; general reviewers and the delta folded into OR (DR-7.7) |
| C3-10 the outline cannot be observed in Edge | **Accepted** | [read] `W/plan/index.ts:93-101` has toPage, spaces and stairs only; outline in `canvas.test.tsx`, behaviour in Edge |
| C3-11 the box spec moves | **Accepted** | [read] `plan-canvas.spec.ts:257-296`; updated on purpose in O4 |
| C3-12 criteria without tests or bars | **Accepted** | Every DRA names its test; one oracle name, `test_o1_detect.py` |
| C3-13 the select hides what it switches | **Accepted** | "Doors and floors", with a line of what the first finder leaves out (DR-3.1.4) |
| C3-14 hours: hands-on only, overlap | **Accepted** | ~142 / 157 h hands-on, counted once; agent time forecast 12-20 h (DR-8.3) |
