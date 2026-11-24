# `Pres-3.dwg`: description for the labellers (held-out run, the sixth drawing)

The sixth drawing of the door finders' held-out test: a Revit export of a hotel presidential suite ("PRESIDENTIAL SUITE",
"Option 3"), uploaded by the owner on 24 Nov 2026, one plan per file. Written from the drawing only: the DXF (read with
ezdxf), the flattened cache `prims.pkl` (paths in `drawing.json`) and the first-run mapping with its notes
(`../../blind_run_pres3/mappings_first_run/`). No detector output was opened and no detector code was run on this drawing.
Pictures: `pictures/INDEX.md`. Layer roles as read here: `layer_roles_from_description.json`. The key's conventions, set
before anything was scored: `spec.json`. Scripts: `scripts/`.

All coordinates are **drawing metres** (DXF millimetres / 1000), the same as the cache and the detectors. Unlike the
fifth drawing's description, this one lists every place where a door, a window or a doorless opening might be (section 8,
24 places and 18 curtain-wall facets, each with a close-up) and the places looked at and set aside (section 9). The ends
given there were measured from the wall fills; labellers check them against the drawing and decide each place
themselves under `spec.json`.

## 1. File, extent, units, scale

- DWG 1,049,710 bytes (sha1 `6a99866a…`), AC1027, converted with LibreDWG 0.14 to DXF AC1027 (6,395,176 bytes). The step
  before this one compared the DXF with LibreDWG's own dump of the DWG: all 15,915 entities, every type, all 42 layers and
  all 111 type-and-layer pairs have the same count; matched by handle nothing is missing, extra or changed. ezdxf's
  recover reader reads it with no audit error (76 fixes, all on objects that draw nothing).
- Model space: 1,196 entities (117 inserts, 22 dimensions, 3 wipeouts); the one paper-space layout is empty. 42 layers,
  none frozen or off. 136 block definitions, 47 of them inserted in model space. Inserts nest up to four deep: one insert
  on layer `0`, the base-building link block `25-0314 MARRIOTT RIVERSIDE HOTEL_ARC_R24_rvt-1-GENERAL ARRANGEMENT PLAN`,
  holds the whole shell (facade walls, columns, curtain wall, corridor walls, risers, the shaft) and the corridor's door
  blocks; the suite's own walls, doors and furniture are at the top level.
- The cache: 26,054 items (1,171 top level, 24,883 unpacked from inserts), all tagged with the floor tag **`pres3`**
  (prims.py gives any drawing it has no special case for its cache name). The first-run mapping names the floor `pres3`
  too. Wipeouts and dimensions are not in the cache.
- **Extent of the plan: x 151.066 to 174.575, y -117.775 to -104.699** (23.51 x 13.08 m), leaving out the structural grid
  (`S-GRID`, `S-GRID-IDEN`, out to x 147.9-177.1, y -120.3 to -101.3), the 31.6 x 21.4 m sheet frame on layer `0`
  (x 146.53-178.12, y -121.70 to -100.35) and the title texts under it (`PRESIDENTIAL SUITE` at (147.48, -120.50),
  `Option 3` at (173.99, -120.50)). The east edge (x 174.575) and the south edge (y -117.775) are the **crop of the Revit
  view**: the corridor runs on east past it, two riser double doors lose their second leaf (hinged at x 175.248), two unit
  doors have their leaves and swings cut, and a stair and a stub of glass are cut south of the suite. The north edge
  (bays, y -104.699) and the west edge (west bay, x 151.066) are real building edges.
- **Units: millimetres.** The header says `$INSUNITS` = 4 (mm), `$MEASUREMENT` = 1 (metric), and the geometry agrees:
  columns `COLUMN_CONCRETE RECTANGLE_GEN - 500W 1000D` measure 500 x 1,000 units (e.g. x 152.258-152.758,
  y -117.574 to -116.574); `DOOR_SWING_1_SOLID - 800` has a 700-unit leaf in an 800-unit frame; the `D22 1800X2100MM`
  doors two leaves of 865 with hinges 1,730 apart; walls are 100-500 units thick. Drawing metres are real metres.
- **The same shell as the fifth drawing.** The walls' extent (23.510 x 13.076 m), the six curtain-wall bays (same panel
  and mullion blocks, same 0.707 / 1.417 / 0.707 m and 1.556 / 3.517 / 1.556 m panes), the six columns, the corridor with
  its risers, fire-hose cabinet and two unit doors are the fifth drawing's (`presidential suite_layout.dwg`), moved by
  (+149.497, -117.783) m. The interior layout is different, and this time **every partition is on `A-WALL`**, drawn
  filled. That the interior differs was seen from this drawing alone (rooms in section 5); the fifth drawing's key was
  not used to place anything here.

## 2. Layers: what is drawn on each, and the role read for the detectors

Counts are items per effective layer as the cache holds them, top level / inside blocks (layer-0 entities inside a block
take the insert's layer), from `../../blind_run_pres3/mappings_first_run/layer_census.txt`.

| Layer | Items | What is drawn | Role |
|---|---|---|---|
| `A-WALL` | 201 / 271 | **Every wall**, as two face lines and a SOLID fill: the shell (south wall, west facade, north facade pieces and the bays' angled solid walls, inside the link block), all the suite's partitions (top level), the corridor walls, risers and shaft. 25 mm linings along the inside of the shell. No furniture (section 6 lists every wall run) | wall |
| `A-WALL-PATT` | 2 / 0 | Two 5 x 5 mm solid specks at x 170.283-170.288 | wall (too small to matter) |
| `S-COLS` | 0 / 36 | Six concrete columns 0.5 x 1.0 m, three on each long side (x 152.258, 161.008, 169.758; y -117.574 to -116.574 and -107.274 to -106.274) | column |
| `A-GLAZ-CURT` | 0 / 94 | Curtain-wall glass panels (`System Panel - GLAZED`): each pane two lines 10 mm apart; 18 panes in six bays, and a 0.10 m stub of glass at the south crop (x 161.10, y -117.775 to -117.674) | glass |
| `A-GLAZ-CWMG` | 0 / 189 | Curtain-wall mullions (`Rectangular Mullion - 100X50`): two lines 0.10 m apart along each pane, 50 x 100 boxes at the facet ends; two `200X100` mullions at the south crop beside the glass stub | glass |
| `XREF_PLAN_AR$0$I-GLAZ-FULL` | 1 / 0 | The fixed glass panel of bedroom 2's shower: one closed outline 10 mm thick, bent along the shower tray (x 172.193-172.448, y -114.459 to -113.504) | glass |
| `A-DOOR` | 28 / 101 | Door leaves (two lines 40 mm apart; glass leaves 10 mm), swing arcs (all **dashed**: `- DASH SMALL` on the arc), slide arrows of the pocket doors (0.6 m shaft, 0.14 m heads). In the blocks of 15 doors and loose (exploded) for four (section 7) | door |
| `A-DOOR-FRAM` | 53 / 142 | Door frames: 50 mm rebated returns at the jambs; three lines across the whole opening in the corridor's service-door blocks; the three pocket-door blocks `DOOR_SLIDING_CAVITY_1_SOLID - D13` are inserted on this layer | door |
| `A-DOOR-HDLN` | 2 / 2 | The two glass-door blocks `IN_SHOWER DOOR1` are inserted on it; their dashed 30-degree swings (r 0.70) are on it | door |
| `S-STRS`, `S-STRS-MBND` | 0 / 16, 0 / 1 | 16 tread lines of 0.20 m (half dashed) and a 0.22 m line at the south crop, x 162.24-163.78, y -117.775 to -117.574: the end of a stair outside the suite, south of the shaft, cut by the crop | stair |
| `0` | 327 / 24 | The interior designer's line work, **no fills**: an outline copy of the A-WALL partitions (it runs on across the openings of the two exploded hinged doors, PL-07 and PL-15); the master bathroom's two **glass screens** (a 0.10 m outline with a 12 mm pane); the foyer cupboard's **2.0 m folding door** (four 0.5 m panels); **bedroom 2's shower door** (block `XREF_PLAN_AR$0$D1-700-45-02`, open 45 degrees, arc r 0.625); joinery outlines (bar back counter, bar counter, vanity, wardrobes of the walk-in closet, the BOH counter); loose items (ottomans drawn `Hidden`, a throw, a chaise); the lobby wardrobe's dashed cabinet doors (two arcs r 0.446, 15.5 degrees); an arrow at y -114.034 (x 156.67-158.01); a cross in a riser; the sheet frame | none (context) |
| `A-DETL` | 20 / 6 | Dashed overhead lines: the bulkhead line 0.3-0.5 m inside each of the six bays; **a closed dashed rectangle 2.00 x 0.20 m over the gap at x 159.009-161.009, y -112.999 to -112.799 (PL-05's head)**; a dashed line at x 168.161 (y -112.299 to -110.949) across the walk-in closet. Crosses (`Centre`) in three risers | none (context) |
| `I-DIMS` | 7 / 0 | Not dimensions: the outline of the lobby's wardrobe niche (x 171.394-172.094, y -112.461 to -111.061), a counter along the east wall of bedroom 2's bathroom, a 0.6 x 1.0 m piece of furniture in bedroom 2 (x 170.11-170.71, y -110.38 to -109.38), two 7 cm marks, and **a 1.00 x 0.03 m panel at x 171.336-171.366, y -113.061 to -112.061, on the line of the entrance into bedroom 2's bathroom (PL-16)** | none (context) |
| `A-DETL-GENF` | 0 / 128 | Lever handles on the door leaves (lines up to 0.112 m, arcs r 3-5 mm). No swing, leaf or jamb | ignore |
| `A-GENM-HDLN` | 0 / 262 | Dashed pull handles of the two glass doors of the master bathroom | ignore |
| `A-GENM` | 0 / 139 | Bed throws and pillows on the three beds (16 arcs of door size: r 0.30-0.97 m, 20-50 degrees), the hatched tops of two units by the north columns | ignore |
| `A-FLOR` | 5 / 0 | Floor-finish lines: a threshold across the entrance double door (y -114.474, x 162.82-164.58), the two core lines of the x 170 partition along PL-14's pocket (x 169.934 and 170.084, y -112.999 to -111.009), two 5 mm stubs | ignore |
| `I-FURN`, `I-FURN-CHAR`, `I-FURN-FREE`, `ID-LOOSE`, `ID-LOOSE2` | 46/174, 20/116, 65/0, 36/0, 20/0 | Beds, rugs, tables, dining table and chairs, armchairs, the living area's sectional sofa, bar stools, side tables, a towel ladder. A few pillow arcs of door size (r 0.61, 20 degrees) | ignore |
| `P-SANR-FIXT` | 53 / 765 | Baths, basins, WCs, drains, mixers (the corners of bedroom 2's bath are four arcs r 0.32, 89 degrees) | ignore |
| `XREF_PLAN_AR$0$I-TOIL-NEWW` | 10 / 834 | The two WCs (powder room, bedroom 2's bathroom), each with its front, left and right views drawn beside the plan view (an export artefact: they lie across walls, e.g. x 158.3-159.7, y -115.5 to -114.2 and x 172.3-173.6, y -115.2 to -113.9) | ignore |
| `XREF_PLAN_AR$0$I-FLOR-LEVL`, `XREF_PLAN_AR$0$I-DETL-PATT` | 2/0, 0/2 | The edge of bedroom 2's shower tray; the glass hatch of its shower door | ignore |
| `XREF_PLAN_AR$0$A-WALL`, `XREF_PLAN_AR$0$I-WALL-PRHT` | 3/0, 1/0 | A low box-out ledge with a 0.60 m niche at the end of bedroom 2's bath, against the east wall (x 174.04-174.29, y -111.91 to -111.06) | ignore |
| `Q-CASE`, `Q-CASE-HDLN` | 53/20,178, 106/58 | Casework: headboard panels, a working desk, two units by the north columns, wood-grain fill (about 20,000 tiny lines); dashed minibars, hanging rails of the walk-in closet | ignore |
| `Q-SPCQ` | 29 / 858 | Curtains along the glazing, TVs on the 0.5 m wall, a lamp, hooks | ignore |
| `E-LITE-EQPM` | 37 / 422 | Lamps, wall lights, pendants, a 5.5 m dashed line across the living area (y -109.511), cove lines. **Also four dashed arcs r 0.418, 18 degrees, and a dashed line at x 160.009: the fold marks of the foyer cupboard's folding door** | ignore |
| `M-EQPM` | 0 / 5 | The fire-hose cabinet `FHC 02` in the corridor's south wall (x 163.38-164.18, y -116.92 to -116.57) | ignore |
| `G-IMPT` | 0 / 24 | A small fitting of the powder-room WC | ignore |
| `A-ANNO-IDEN`, `A-ANNO-NOTE`, `A-ANNO-DIMS`, `Defpoints`, `S-GRID`, `S-GRID-IDEN`, `XREF_PLAN_AR$0$WIPEOUT` | | Room names and the title; `FHC`; 22 dimensions (not in the cache) and three tick marks; definition points and the WC views' labels; grid; wipeouts | ignore |

Why these roles, in short (they are the first-run mapping's roles; this reading agrees on all 42 layers):

- **Layer `0` is not wall**: every partition is on `A-WALL` with its fill, and layer `0` only repeats them as outlines,
  which run across two door openings that `A-WALL` leaves open. As wall it would also bring in counters, wardrobes,
  the glass screens drawn through two doors, the folding door and the frame.
- **Layer `0`, `A-DETL` and `I-DIMS` are not ignored either**, because each holds the only drawing of something that
  bears on an opening: the folding door and bedroom 2's shower door (layer `0`), the head over PL-05 (`A-DETL`), the panel
  of PL-16 (`I-DIMS`). As context they are read but not built.
- The curtain wall (`A-GLAZ-CURT`, `A-GLAZ-CWMG`) and the shower panel are glass. There is **no window layer and no window
  family**: all facade glazing is curtain wall.
- Arcs of door size off the door layers are on `A-GENM`, `I-FURN` and `P-SANR-FIXT` (beds and a bath), and the one on
  layer `0` is a real door (bedroom 2's shower). The folding door's fold arcs on `E-LITE-EQPM` sweep 18 degrees only.

## 3. Things on unexpected layers (plainly)

- **Glass on layer `0`**: the master bathroom's two glass screens (outline x 168.304-168.404 and y -107.399 to -107.299,
  pane lines 12 mm apart), not on a glass layer; bedroom 2's fixed shower glass is on its own `I-GLAZ-FULL` layer.
- **A door on layer `0`**: the folding door of the foyer cupboard and bedroom 2's shower door are on no door layer.
- **A door's fold marks on a lighting layer** (`E-LITE-EQPM`).
- **A head over an opening on a detail layer** (`A-DETL`), and **a door leaf (probably) on a layer called `I-DIMS`**.
- **Pocket-door blocks inserted on `A-DOOR-FRAM`** and glass-door blocks on `A-DOOR-HDLN`; their leaves are on `A-DOOR`.
- **Door handles on `A-DETL-GENF` and `A-GENM-HDLN`**, as in the fifth drawing.
- **WC elevations drawn in the plan** (`I-TOIL-NEWW`), across walls.
- **Room names placed off their rooms**: `POWDER ROOM` stands at (155.43, -113.78) in the open dining area, 1.8 m west of
  the room that has the basin and the WC (x 157.36-158.91); `CL.` stands at (154.40, -109.45) in the open plan with no
  enclosure anywhere near it.

## 4. The plan as a whole

A hotel suite 23.5 m east-west by 13.1 m north-south on the north side of a hotel corridor
(`pictures/overview_all.png`, `overview_structure.png`). North is up (y grows to the north).

- **North facade**: five curtain-wall bays (N1 to N5, west to east, 4.375 m apart), each three glazed facets between a
  straight 0.10 m wall piece on its west side and an angled solid wall on its east side, with straight wall pieces and the
  two north columns between bays.
- **West facade**: one bay of three facets (W), x 151.07-152.36, y -114.86 to -108.99, between 0.10 m wall pieces and the
  two west columns.
- **South side**: a plain 0.10 m wall (y -117.574 to -117.474) along the bar and the BOH, with a column at each end;
  beyond it, outside the suite, a stair and a stub of curtain wall cut by the crop.
- **The suite, west to east**: one open-plan room for the bar, dining area, working area and living area (west half);
  the powder room and the BOH carved out of its south-east corner; a long foyer (x 159.0-169.9) entered from the corridor
  by a double door; the master bedroom north of the foyer, separated from the living area by a 0.5 m TV wall with a pocket
  door at each end; the walk-in closet and the master bathroom east of the master bedroom; bedroom 2 in the north-east
  with its own lobby (which has a second door from the corridor) and bathroom.
- **The corridor** (outside the suite): x 161.11 to the east crop, y -116.574 to -114.574, with the suite's entrance and
  the BOH's service door on it, four risers with service doors, a fire-hose cabinet, a closed shaft, and an alcove with
  the doors of two neighbouring units whose rooms are south of the crop.

## 5. Rooms (names from the drawing where it has them; boxes between wall faces, rough)

| Room | Label at | Box (x; y) | Notes |
|---|---|---|---|
| BAR, DINING AREA, WORKING AREA, LIVING AREA, "CL." (one open room) | (154.73, -116.02), (154.63, -111.85), (153.32, -107.84), (158.12, -107.84), (154.40, -109.45) | 152.38-161.01; -117.45 to -106.37, less the block x 157.26-161.01 south of y -112.80 (powder room, BOH, the foyer's west end and its cupboard) | plus the west bay (dining) and bays N1 (working) and N2 (living). Bar counter and back counter on layer `0` in the south-west, dining table for 10 by the west bay, sectional sofa, TV wall on the east. No walls inside it |
| POWDER ROOM | (155.43, -113.78), off the room | 157.36-158.91; -115.47 to -112.90 | basin, WC (with its export views across the east wall). Door PL-02 on the west |
| BOH. | (158.81, -116.02) | 157.36-161.01; -117.45 to -115.57, and a recess x 159.01-161.01 up to y -114.97 | pantry; the recess is closed by a layer-0 counter line at y -115.574 (X-5). Doors PL-01 (from the bar) and PL-03 (to the corridor) |
| FOYER | (163.13, -113.17) | 159.01-169.93; -114.47 to -113.00 | 11 m long, 1.5 m wide; narrowed to 1.0 m at x 164.53-166.63 by the box of a riser that opens to the corridor. Entrance PL-09 on the south; PL-05 (to the living area), PL-07 (master bedroom), PL-14 (lobby of bedroom 2), the cupboard PL-04 |
| (no name) foyer cupboard | | 159.01-161.01; -114.87 to -114.47 | 0.40 m deep, closed by the folding door PL-04 |
| MASTER BEDROOM | (162.18, -112.11) | 161.51-166.21; -112.90 to -106.40 | plus bay N3. King bed against the x 166.2 partition, sitting area, TV on the 0.5 m wall. Doors PL-06, PL-07, PL-08, PL-10 |
| WALK-IN CLOSET | (166.63, -111.42) | 166.36-169.91; -112.90 to -110.35 | wardrobes along the west wall and in two rows at x 168.16-169.30; a dashed overhead line at x 168.16 (X-4). Doors PL-10, PL-11 |
| MASTER BATHROOM | (166.55, -106.52) | 166.36-169.91; -110.20 to -106.40 | plus bay N4 (free-standing bath). Two basins on the west; along the east a WC compartment (x 168.40-169.70, y -110.20 to -108.80) and a shower (x 168.40-169.70, y -108.70 to -107.40), both behind the layer-0 glass screen with glass doors PL-12, PL-13 |
| (no name) lobby of bedroom 2 | | 170.11-171.21; -114.47 to -111.01 | doors PL-14 (foyer), PL-15 (corridor), PL-16 (bathroom); the wardrobe niche X-3 on its east; open to bedroom 2 on the north (PL-18) |
| (no name) bathroom of bedroom 2 | | 171.49-174.31; -114.47 to -111.06 (L-shaped round the niche) | bath along the north wall with a low box-out at its east end, basin and counter on the east, WC on the south, a shower in the south-west corner (x 171.49-172.45, y -114.46 to -113.51) with the layer-0 door PL-17 and the bent glass panel |
| BEDROOM 2 | (171.51, -108.47) | 170.11-174.31; -110.96 to -106.40 | plus bay N5. Two single beds, a desk against the west wall, a minibar unit |
| corridor (outside the suite) | | 161.11-174.58 (crop); -116.57 to -114.57 | plus an alcove x 168.58-171.43, y -116.87 to -116.57 with the south-east column in it |
| risers (outside the suite) | | R1 164.73-166.53; -114.47 to -114.12. R2 165.68-166.53; -117.02 to -116.67. R3 173.48-174.58; -117.02 to -116.67. R4 173.48-174.58; -114.47 to -114.12 | 0.35 m deep boxes, each with a service door (PL-19, PL-20, PL-23, PL-24) and a cross on `A-DETL` or layer `0` |
| shaft (outside the suite) | | 161.51-164.18; -117.37 to -116.77 | closed on all sides, 0.20 m walls; the fire-hose cabinet stands in its north wall |

## 6. Wall runs (all on `A-WALL`, drawn filled; thickness without linings)

Shell (inside the link block):

| Run | Where | Thickness | Openings in it |
|---|---|---|---|
| South wall | y -117.574 to -117.474, x 152.758-161.008 (lining to y -117.449) | 0.10 | none |
| West facade | x 152.258-152.358, y -116.574 to -114.924 and -108.924 to -107.274 (lining to x 152.383), with short slanted pieces where the west bay meets it | 0.10 | the west bay W between y -114.86 and -108.99 |
| North facade | straight pieces at y -106.374 to -106.274: x 152.758-153.393, 156.933-157.768, 161.508-162.143, 165.683-166.518, 170.258-170.893, 174.433-174.575 (crop); five angled solid walls 0.10 thick, each about 1.0 x 1.6 m in plan, from y -106.37 up to -104.70 (e.g. x 155.987-156.991); small corner pieces at the bays (block `Walls 13`) | 0.10 | bays N1 to N5 |
| Columns | six, 0.50 x 1.00 (`S-COLS`) | | |
| Corridor south wall | y -116.774 to -116.574 at x 161.508-163.383 and 164.183-165.583; y -116.674 to -116.574 at x 165.583-165.683, 166.533-168.483, 171.533-173.483 | 0.20 / 0.10 | FHC niche (X-2), PL-20, the alcove (X-1), PL-23 |
| Alcove | sides x 168.483-168.583 and 171.433-171.533 (y -116.974 to -116.574); back wall y -116.974 to -116.874 in pieces at x 168.583-168.673, 169.673-169.758, 170.258-170.343, 171.343-171.433; the south-east column in the middle | 0.10 | PL-21, PL-22 |
| Risers and shaft | R1 box x 164.533-166.633, y -114.474 to -113.999; R2 x 165.683-166.633, y -117.124 to -116.674; R3 x 173.383-174.575, y -117.124 to -116.674; R4 within the corridor's north wall run (below); shaft walls round x 161.508-164.383, y -117.574 to -116.574 | 0.10 / 0.20 | PL-19, PL-20, PL-23, PL-24 |
| Walls running out of the south crop | x 165.383-165.683 (y -117.775 to -116.574), x 169.908-170.108 under the column, x 174.333-174.433 (y -117.775 to -117.124) | 0.10-0.30 | |

The suite (top level):

| Run | Where | Thickness | Openings in it |
|---|---|---|---|
| Bar / BOH / powder room partition | x 157.258-157.358, y -117.449 to -112.799 | 0.10 | PL-01 (y -116.574 to -115.799), PL-02 (y -113.799 to -112.999) |
| Powder room | south y -115.574 to -115.474 (x 157.358-159.008); east x 158.908-159.008 (y -115.574 to -112.799); north y -112.899 to -112.799 (x 157.258-159.008) | 0.10 | none (PL-05 starts at its north-east corner) |
| Cupboard back wall and BOH end wall | y -114.974 to -114.874, x 159.008-161.108; x 161.008-161.108, y -115.774 to -114.474 | 0.10 | PL-03 below its south end |
| Corridor north wall (foyer south wall) | y -114.574 to -114.474: x 161.108-162.733, 164.533-164.733, 166.633-169.933, 169.933-170.171 (with the stub x 169.933-170.083 up to y -114.099), 171.106-171.493; then x 171.493-174.575 with the R4 box (y -114.574 to -114.024) | 0.10 | PL-09, PL-19, PL-15, PL-24; the cupboard front PL-04 is in line with its north face |
| Foyer north wall | y -112.999 to -112.899: x 161.008-161.624 and 162.559-169.908; stubs y -112.899 to -112.799 at x 161.008-161.183 and 161.333-161.508; stub y -112.899 to -112.849 at x 166.211-166.361 | 0.10 | PL-07; PL-05 west of it (between x 159.009 and 161.009, where the powder room's north wall is 0.10 m further north) |
| TV wall | x 161.008-161.508, y -111.799 to -108.374, with two pockets (slot x 161.224-161.294) at its ends; stub y -107.424 to -107.274 under the north-middle column | 0.50 | PL-06 (south end), PL-08 (north end) |
| Master bedroom / closet and bathroom partition | x 166.211-166.361, y -111.749 to -106.399 (pocket slot x 166.251-166.321, y -111.749 to -110.337) | 0.15 | PL-10 at its south end |
| Closet / bathroom wall | y -110.349 to -110.199, x 166.361-166.998 and 168.098-169.908 (pocket to x 169.061) | 0.15 | PL-11 |
| Shower / WC divider | y -108.799 to -108.699, x 168.304-169.904 | 0.10 | none |
| Bedroom 2 west partition | x 169.908-170.108, y -112.999 to -107.274 (pocket slot y -112.999 to -111.587); thickening x 170.108-170.208, y -109.277 to -107.274 behind the desk | 0.20 | PL-14 below its south end (stub x 169.933-170.083) |
| Lobby / bathroom double wall | two thin walls x 171.206-171.306 and 171.394-171.494, y -114.474 to -113.459, an 87 mm cavity between them (N6 of spec.json) | 0.10 + 0.10 | PL-16 north of their ends |
| Wardrobe niche and bathroom north wall | U-shaped wall round the niche, x 171.394-172.194, y -112.561 to -111.059; north wall y -111.059 to -110.959, x 171.343-174.293 | 0.10 | PL-16 south of the niche; PL-18 west of the north wall's end |
| East wall | x 174.308-174.458, y -114.024 to -106.274 | 0.15 | none |

Layer `0` repeats every one of the suite's partitions as an unfilled outline (with the pocket core lines), and closes
those outlines across PL-07 and PL-15.

## 7. How this drawing draws things

**Hinged doors.** Two ways, both with a dashed arc, frames and a lever handle:

- *Blocks* (the suite's): `DOOR_SWING_1_SOLID - 800` (PL-01, PL-02, PL-03): leaf 0.70 x 0.04 m drawn open 90 degrees,
  arc r 0.70, 50 mm frames at both jambs (0.80 m outside the frames). `DOOR_SWING_DOUBLE_TYPE 2 - L16_D07` (PL-09): two
  leaves of 0.865 m whose hinges are 1.73 m apart, both open 90 degrees into the foyer, a threshold on `A-FLOR` across.
  Each block's insert point is on the door.
- *Exploded* (no block): PL-07 and PL-15, leaf 0.865 x 0.04 m open 90 degrees, arc r 0.865, rebated frames. The layer-0
  outline of the wall runs across both openings (`pictures/place_PL-07.png`).
- *Corridor blocks* (inside the link block): `SERVICE_SWING_DOUBLE - D22 1800X2100MM` (PL-19, PL-23, PL-24) and
  `SERVICE_DOOR_SWING_1_SOLID - 850X2400MM_D06` (PL-20), leaves drawn **open 35 degrees**, three `A-DOOR-FRAM` lines
  across the whole opening, a shallow riser behind with a cross; `UNIT_DOOR_SWING_1_SOLID - D01_1000X2250MM` (PL-21,
  PL-22), swing r 0.93 pointing south, cut by the crop, with the wall's two `A-WALL` face lines running on across the
  opening (`pictures/detail_corridor.png`). Exactly as in the fifth drawing.

**Pocket sliding doors.** Five. Three are blocks `DOOR_SLIDING_CAVITY_1_SOLID - D13` (PL-10, PL-11, PL-14): the wall's fill
splits round a 70 mm pocket slot beside the opening, the 1.00 m leaf (two lines 40 mm apart) is drawn in the pocket,
reaching 0.11 m into the opening, frames at both ends, and a slide arrow on `A-DOOR` in the room beside the opening,
pointing towards the pocket. Two are exploded, at the ends of the 0.5 m TV wall (PL-06 leaf 1.20 m, PL-08 leaf 1.00 m),
drawn the same way (the leaf 0.06 m into the opening), the arrow inside the wall's thickness (`pictures/detail_tv_wall.png`). Unlike the fifth drawing,
**no wall line runs across any pocket-door opening**: the pocket's core lines (layer `0`, `A-FLOR`) stop at the frames.

**Glass doors.** The master bathroom's two (`IN_SHOWER DOOR1 - Shower door_700X2160MM`, PL-12 WC, PL-13 shower): glass
leaf 0.70 m drawn **open 30 degrees** into the bathroom, dashed swing on `A-DOOR-HDLN`, dashed pull handle on
`A-GENM-HDLN`, no frame. The screen they stand in is on layer `0`: a 0.10 m outline (x 168.304-168.404) with a 12 mm
pane (x 168.348 / 168.360), and **the screen's lines run on through both doors** (`pictures/detail_master_bath.png`).
Bedroom 2's shower door (PL-17) is a layer-0 block `D1-700-45-02`: a 0.625 m glass leaf open 45 degrees, arc r 0.625,
hinge pieces at the wall face; it closes the gap between the wall (x 171.494) and the end of the bent fixed glass
(x 172.193).

**Folding door.** PL-04, on layer `0`: four panels of 0.50 x 0.02 m in two folding pairs (x 159.009-160.009 and
160.009-161.009), drawn as a shallow zigzag between y -114.494 and -114.345, with fold arcs and a centre line on
`E-LITE-EQPM`. No frame, no track. It closes a 0.40 m deep cupboard (`pictures/place_PL-04.png`).

**A panel on `I-DIMS`.** PL-16: a 1.00 x 0.03 m rectangle on the line of a 0.90 m gap, covering the gap's north half and
running 0.50 m on along the face of the wardrobe niche. No swing, frame or arrow. It reads as a sliding leaf drawn half
open; the 87 mm cavity between the two thin walls south of the gap (1.015 m long) could be its pocket, but the panel is
drawn north of the gap, not in it (`pictures/place_PL-16.png`).

**Openings without a leaf.** (a) PL-05: the wall fills stop and a dashed rectangle on `A-DETL` covers the gap (a head);
nothing else is drawn across (`pictures/place_PL-05.png`). (b) PL-18: an open side, nothing drawn at all.

**What crosses the openings** (`scripts/across.py`):

| What runs across the opening | Where |
|---|---|
| nothing | PL-01, PL-02, PL-03, PL-10, PL-11, PL-14, PL-16, PL-18 |
| the layer-0 outline of the wall, both faces | PL-07, PL-15 |
| a threshold on `A-FLOR` | PL-09 |
| the dashed head on `A-DETL`, both faces | PL-05 |
| the slide arrow (inside the 0.5 m wall's thickness) | PL-06, PL-08 |
| three `A-DOOR-FRAM` lines | PL-19, PL-20, PL-23, PL-24 |
| the wall's two `A-WALL` face lines | PL-21, PL-22 |
| the layer-0 screen lines (0.10 m outline and 12 mm pane) | PL-12, PL-13 |
| the shower tray's edge (`I-FLOR-LEVL`) | PL-17 |
| the cupboard's layer-0 outline, along the front | PL-04 |

**Curtain-wall bays.** Six bays, all in blocks: five on the north facade (N1-N5), each three facets of 0.707, 1.417 and
0.707 m panes at 75, 30 and -15 degrees, and one on the west (W) of 1.556, 3.517 and 1.556 m panes at -45, 90 and 45
degrees. Each facet: the pane's two lines 10 mm apart (`A-GLAZ-CURT`), two mullion lines 0.10 m apart with the glass
midway (`A-GLAZ-CWMG`), 50 x 100 mullion boxes at its ends and small wall wedges (block `Walls 13`) where two facets meet.
A dashed bulkhead line on `A-DETL` runs inside each bay, and curtains (`Q-SPCQ`) hang in it
(`pictures/bay_N1.png` ... `bay_W.png`). The same blocks as the fifth drawing.

**Columns, stairs, lifts.** Six columns in the facade and corridor walls. No stair or lift in the suite; the only stair
lines are cut by the south crop outside it.

## 8. Candidate places: every place where a door, a window or a doorless opening might be

`a` and `b` are the ends along the line given (the constant coordinate is the wall's centre line), measured from where
the `A-WALL` fills stop unless the note says otherwise; width = b - a. Every place has a close-up
(`pictures/place_<id>.png`, 0.5 m labelled grid, 0.1 m minor grid; a small magenta cross marks the place's middle, the
ends are not drawn). `overview_structure.png` and the tiles carry the same marks. The place list is also in
`scripts/places.py`.

### The suite

| Id | Between | What is drawn | Line | a | b | Width |
|---|---|---|---|---|---|---|
| PL-01 | bar / BOH | hinged door block `DOOR_SWING_1_SOLID - 800`, leaf open 90 degrees into the BOH, hinge at the south jamb | x 157.3085 | y -116.5744 | y -115.7994 | 0.775 |
| PL-02 | bar / powder room | hinged door block `- 800` (mirrored), leaf open 90 degrees into the powder room, hinge at the north jamb | x 157.3085 | y -113.7994 | y -112.9994 | 0.800 |
| PL-03 | BOH / corridor | hinged door block `- 800` (mirrored), leaf open 90 degrees into the BOH; south end = the column's face | x 161.0585 | y -116.5744 | y -115.7744 | 0.800 |
| PL-04 | foyer / its cupboard | folding door on layer `0`, four 0.5 m panels; cupboard 0.40 m deep behind | y -114.4744 (front line) | x 159.0085 | x 161.0085 | 2.000 |
| PL-05 | foyer / living area | wall gap, dashed head on `A-DETL`; west end = the powder room's north-east corner, east end = the stub at x 161.009 | y -112.8994 | x 159.0085 | x 161.0085 | 2.000 |
| PL-06 | living area / master bedroom | pocket door (exploded) at the TV wall's south end; leaf 1.20 m in the pocket, arrow pointing north; south end = the stubs on the foyer wall | x 161.2585 | y -112.7994 | y -111.7994 | 1.000 |
| PL-07 | foyer / master bedroom | hinged door (exploded), leaf 0.865 m open 90 degrees into the bedroom, hinge at the west jamb; layer-0 outline across | y -112.9494 | x 161.6240 | x 162.5590 | 0.935 |
| PL-08 | living area / master bedroom | pocket door (exploded) at the TV wall's north end; leaf 1.00 m, arrow pointing south; north end = the stub under the column | x 161.2585 | y -108.3744 | y -107.4244 | 0.950 |
| PL-09 | corridor / foyer (suite entrance) | double door block `DOOR_SWING_DOUBLE_TYPE 2 - L16_D07`, hinges at x 162.768 and 164.498, leaves open into the foyer; threshold | y -114.5244 | x 162.7335 | x 164.5335 | 1.800 |
| PL-10 | master bedroom / walk-in closet | pocket door block D13, leaf in the pocket to the north, arrow in the bedroom; south end = the 0.05 m stub on the foyer wall | x 166.2863 | y -112.8494 | y -111.7494 | 1.100 |
| PL-11 | walk-in closet / master bathroom | pocket door block D13, leaf in the pocket to the east, arrow in the bathroom | y -110.2744 | x 166.9977 | x 168.0977 | 1.100 |
| PL-12 | master bathroom / WC compartment | glass door (`IN_SHOWER DOOR1`) open 30 degrees in the layer-0 screen; a = the hinge (168.360, -109.499), b = the leaf's closed tip; the screen's lines run through | x 168.3537 | y -109.4994 | y -108.7994 | 0.700 |
| PL-13 | master bathroom / shower | the same family; hinge at y -107.9994, closed tip at y -108.6994 | x 168.3537 | y -108.6994 | y -107.9994 | 0.700 |
| PL-14 | foyer / lobby of bedroom 2 | pocket door block D13, leaf in the pocket to the north, arrow in the foyer; south end = the stub on the corridor wall | x 170.0085 | y -114.0994 | y -112.9994 | 1.100 |
| PL-15 | corridor / lobby of bedroom 2 | hinged door (exploded), leaf 0.865 m open 90 degrees into the lobby, hinge at the east jamb; layer-0 outline across | y -114.5244 | x 170.1710 | x 171.1060 | 0.935 |
| PL-16 | lobby of bedroom 2 / its bathroom | gap between the ends of the two thin walls (y -113.4594) and the niche's south wall (y -112.5607); the I-DIMS panel x 171.336-171.366, y -113.061 to -112.061 on its line; nothing else | x 171.3498 (middle of the double wall) | y -113.4594 | y -112.5607 | 0.899 |
| PL-17 | bathroom of bedroom 2 / its shower | layer-0 glass door, open 45 degrees, hinge at (171.569, -113.509); a = the thin wall's face, b = the end of the fixed glass | y -113.5094 | x 171.4935 | x 172.1935 | 0.700 |
| PL-18 | lobby of bedroom 2 / bedroom 2 | open side: from the partition's face to the end of the bathroom's north wall; nothing drawn | y -111.0094 | x 170.1085 | x 171.3435 | 1.235 |

### The corridor, outside the suite

| Id | Between | What is drawn | Line | a | b | Width |
|---|---|---|---|---|---|---|
| PL-19 | corridor / riser R1 | double door block D22 (V24), hinges at x 164.768 and 166.498, leaves open 35 degrees into the corridor; three frame lines across | y -114.5244 | x 164.7335 | x 166.5335 | 1.800 |
| PL-20 | corridor / riser R2 | single door block D06, hinge at x 166.498, leaf 0.78 m open 35 degrees into the corridor; three frame lines across | y -116.6244 | x 165.6835 | x 166.5335 | 0.850 |
| PL-21 | corridor alcove / a neighbouring unit (west) | unit door block D01, hinge at x 169.638, swing r 0.93 to the south, cut by the crop at y -117.775; the wall's face lines run across | y -116.9244 | x 168.6735 | x 169.6735 | 1.000 |
| PL-22 | corridor alcove / a neighbouring unit (east) | unit door block D01 (rotated 180), hinge at x 170.378, cut by the crop; face lines across | y -116.9244 | x 170.3435 | x 171.3435 | 1.000 |
| PL-23 | corridor / riser R3 | double door block D22 (V25), hinges at x 173.518 and 175.248 (outside the drawing); the second leaf is not drawn; b here = the crop (nominal b 175.2835) | y -116.6244 | x 173.4835 | x 174.5754 | 1.092 drawn (1.80 nominal) |
| PL-24 | corridor / riser R4 | double door block D22 (-2804302), the same, cut by the crop | y -114.5244 | x 173.4835 | x 174.5754 | 1.092 drawn (1.80 nominal) |

### Curtain-wall facets (one pane line of each; the other is 10 mm away; ends are the pane's ends)

| Id | Bay, facet | Room | Pane from | Pane to | Pane length | Picture |
|---|---|---|---|---|---|---|
| PL-25 | W, south facet | dining area | (151.155, -113.757) | (152.255, -114.857) | 1.556 | `bay_W.png` |
| PL-26 | W, middle facet | dining area | (151.103, -113.683) | (151.103, -110.166) | 3.517 | `bay_W.png` |
| PL-27 | W, north facet | dining area | (151.155, -110.092) | (152.255, -108.992) | 1.556 | `bay_W.png` |
| PL-28 | N1, west facet | working area | (153.352, -106.238) | (153.535, -105.555) | 0.707 | `bay_N1.png` |
| PL-29 | N1, middle facet | working area | (153.574, -105.473) | (154.801, -104.764) | 1.417 | `bay_N1.png` |
| PL-30 | N1, east facet | working area | (154.889, -104.781) | (155.572, -104.964) | 0.707 | `bay_N1.png` |
| PL-31 to PL-33 | N2, the same three | living area | as N1 moved by +4.375 m in x | | 0.707, 1.417, 0.707 | `bay_N2.png` |
| PL-34 to PL-36 | N3 | master bedroom | as N1 + 8.750 m | | | `bay_N3.png` |
| PL-37 to PL-39 | N4 | master bathroom | as N1 + 13.125 m | | | `bay_N4.png` |
| PL-40 to PL-42 | N5 | bedroom 2 | as N1 + 17.500 m | | | `bay_N5.png` |

Every facet runs between solid wall material: the corner wedges of `Walls 13` where two facets meet, and at each bay's
ends the straight wall piece or the angled solid wall (north) or the west facade's wall pieces (west). Where a 50 x 100
mullion box stands at a pane's end the bounding wall face is 0.05 m beyond the pane's end (`spec.json` M5).

### Notes on single places

- **PL-01**: the fill stops at y -115.7994, but the door block's north frame reaches to y -115.7744 (25 mm into the fill),
  so the frames' outer edges are 0.800 m apart and the fills 0.775 m (`spec.json` M2).
- **PL-05**: two walls meet here with a 0.10 m step: the powder room's north wall (y -112.899 to -112.799) on the west
  and the foyer's north wall (y -112.999 to -112.899) on the east; the head covers both bands. Earlier keys scored the same
  kind of place (the fifth drawing's 1.975 m doorless opening with a dashed head).
- **PL-06 / PL-08**: the TV wall is free-standing between the living area and the master bedroom, so with both pocket
  doors open the two rooms are joined at both ends.
- **PL-12 / PL-13**: nothing stops in the glass screen at either door. The ends are the hinge and the leaf's closed tip.
- **PL-16**: the only way into bedroom 2's bathroom. The two thin walls end square at y -113.4594; the north side of the
  gap is the south face of the niche's U-shaped wall (from x 171.394 east). Its kind (sliding door or passage) is the most
  uncertain reading in the drawing (`spec.json` S3).
- **PL-17**: the shower tray's two edge lines (`I-FLOR-LEVL`, ignored) run across the door.
- **PL-21 / PL-22**: the leaves and arcs end at the crop; the wall gaps (x 168.6735-169.6735 and 170.3435-171.3435) are
  whole in the drawing.
- **PL-23 / PL-24**: only the first leaf, its arc and 1.09 m of the frame lines are in the drawing.

## 9. Places looked at and set aside (not openings; pictures `pictures/setaside_X-n.png`)

| Id | Place | Why it is not an opening |
|---|---|---|
| X-1 | The two mouths of the corridor alcove, x 168.5835-169.7585 and 170.2585-171.4335 on y -116.5744 (1.175 m each) | The corridor wall steps back 0.30 m in front of the unit doors, with the column between them; nothing is drawn across the mouths. The openings are the doors at the back (PL-21, PL-22). The fifth key rejected the same two mouths |
| X-2 | The fire-hose cabinet, a 0.80 m gap in the corridor's 0.20 m south wall at x 163.383-164.183 | An equipment niche: the cabinet block `FHC 02` (`M-EQPM`) stands in it, with the closed shaft behind |
| X-3 | The lobby's wardrobe niche, front x 171.394, y -112.461 to -111.061 (1.40 m) | A wardrobe: a 0.70 m deep niche with cabinet doors drawn dashed and open on layer `0` (two arcs r 0.446, 15.5 degrees), hanging lines, a safe box (`ID-LOOSE`) |
| X-4 | The dashed line across the walk-in closet at x 168.161 (`A-DETL`) | An overhead line (a soffit edge between the wardrobe rows); no wall on either side |
| X-5 | The BOH's recess x 159.009-161.009, y -115.574 to -114.974 | A counter or shelving recess of the BOH behind the foyer cupboard, closed by a layer-0 line at y -115.574 |
| X-6 | South crop: the stair treads (x 162.24-163.78), the glass stub and two 200 x 100 mullions at x 161.0-161.2, the void between the walls x 164.383 and 165.383 | Outside the suite beyond the south wall and the corridor's south wall, cut by the crop; no part of a room of the drawing |
| X-7 | East crop: the corridor's east end and risers R3, R4 at x 174.575 | The corridor runs on out of the drawing; only the doors PL-23 and PL-24 are candidate places there |

Also not openings, without a picture of their own: the open plan of the bar, dining, working and living area (no walls),
the mouths of the bays into their rooms, the foyer's narrowing at the riser box R1, the 87 mm cavity between the two thin
walls of PL-16, and the WC elevations drawn across walls (`I-TOIL-NEWW`).

## 10. What will make the openings hard to list

1. **Two door finders' worth of door families in one plan**: blocks for most doors, exploded lines for four (PL-06, PL-07,
   PL-08, PL-15), a door on layer `0` (PL-17), a folding door on layer `0` (PL-04), and a possible leaf on `I-DIMS`
   (PL-16).
2. **Lines across openings**: layer `0`'s outline across two hinged doors, the screen lines through two glass doors, the
   `A-WALL` face lines across the unit doors, frame lines across the service doors, a threshold across the entrance.
3. **A 0.5 m wall** with pocket doors at both ends, and pockets whose slot (70 mm) splits the wall fill.
4. **Leaves at odd angles**: glass doors at 30 and 45 degrees, service doors at 35, the folding door a shallow zigzag.
5. **Crop**: two unit doors' leaves and swings, and the second leaves of two riser doors, are cut.
6. **Doors outside the suite** (four risers, two unit doors).
7. **Curtain-wall bays** instead of windows: three facets per bay at 45-degree turns, with mullions on both sides of the
   glass and wedges between facets.
8. **A cupboard built of walls** (PL-04) beside a 2.0 m opening (PL-05) of the same width, 1.6 m apart.
9. **WC elevations in the plan**, across walls, and swing-sized arcs on bed and bath layers.

## 11. Uncertain points (said plainly)

- **PL-16** may be a sliding door (surface-mounted, sliding along the niche's face; or a pocket door whose pocket is the
  87 mm cavity) or a doorless opening with an unrelated panel. The panel is on `I-DIMS`, a layer that otherwise holds
  outlines; nothing else is drawn at the gap.
- **PL-04** is a cupboard door; whether a cupboard built of walls is casework or a room is a convention (`spec.json` O5).
- **The room names** `POWDER ROOM` and `CL.` are placed away from any room; the powder room is identified by its basin
  and WC. What `CL.` names is not known.
- **The BOH's recess** (X-5) is read as a counter from one layer-0 line; it could be open shelving.
- **PL-01's width** depends on whether the fill or the frame is taken (0.775 or 0.800 m).
- **That the shell is the fifth drawing's** rests on equal extents, equal bay and column positions and the same block
  names; the coordinates differ by a whole shift.
- The arcs on `E-LITE-EQPM` at the folding door are read as fold marks of that door, from their positions only.

## 12. Files and how they were made

| File | |
|---|---|
| `drawing.json` | extent, units, floor tag, work-folder paths of the DXF and the cache, header and counts |
| `layer_roles_from_description.json` | `{layer: role}` as read here, all 42 layers |
| `spec.json` | the key's part (one part, the whole plan, floor `pres3`) and its conventions, set before anything was scored |
| `pictures/` | 3 overall plans, 18 tiles of 6 x 6 m, 5 close-ups of busy areas, 24 place close-ups, 6 bay close-ups, 7 set-aside close-ups; list and boxes in `pictures/INDEX.md` |
| `scripts/draw_pictures.py` | all the pictures (with `--places`, the place, bay and set-aside close-ups) |
| `scripts/places.py` | the candidate places of section 8 and the set-aside places of section 9 |
| `scripts/q.py` | every cache item in a box (the measurements above) |
| `scripts/walls.py` | every solid-fill loop on `A-WALL` and `S-COLS` with its box and thickness (section 6) |
| `scripts/probe_doors.py` | door blocks and every arc of r 0.28-2.0 m on any layer, with sweep and ends |
| `scripts/glass.py` | the curtain-wall panes and the shower glass |
| `scripts/across.py` | the lines drawn across each candidate place (section 7) |

Commands (Git Bash, from `detector/keys/pres3/scripts`, with `OPENINGS_DATA` = the work folder's `data` as in
`drawing.json`): `python -B draw_pictures.py $OPENINGS_DATA/pres3/prims.pkl ../pictures` (about 30 s), then the same with
`--places` (about 16 s); `python -B q.py x0,y0,x1,y1 [--layers ...]`; `python -B walls.py $OPENINGS_DATA/pres3/prims.pkl`,
and likewise `probe_doors.py`, `glass.py`, `across.py`. The cache was made by `tools/prims.py pres3` in the step before
this one; no detector code was touched or run here.

## Independence

No detector output of this drawing was opened, listed or summarized, and no detector was run on it: nothing in
`../../blind_run_pres3/output_first_mapping/` was read. The files read were the DXF, the cache, the first-run mapping
and its notes and census files (`../../blind_run_pres3/mappings_first_run/`), and, as the pattern, the procedure in
`../../README.md`, the fifth drawing's run README and key folder (`../suite_revit/`), `tools/score.py` and
`tools/combine_keys.py` (to set the spec's format).
