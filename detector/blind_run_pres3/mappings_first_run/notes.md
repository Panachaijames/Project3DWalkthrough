# Layer mapping, first run: Pres-3.dwg (24 Nov 2026)

`pres3.json` in this folder is the layer-role file for `Pres-3.dwg`, uploaded by the owner on 24 Nov 2026 (the app's store,
project `test2`, source `6a99866a724527b8c6c065fe99b0faa1e9f20172`; 1,049,710 bytes, DWG AC1027, sha1
`6a99866a724527b8c6c065fe99b0faa1e9f20172`). It is a Revit export (AIA layer names, Revit element ids in the entities'
extended data, block names ending in `-GENERAL ARRANGEMENT PLAN`) of a hotel presidential suite. The plan is titled
"PRESIDENTIAL SUITE" and "Option 3". The mapping was written from the layer list and from what is drawn on each layer,
before either door finder was run on this drawing. No detector output was seen, and no detector code was run on it.

- **Conversion.** LibreDWG 0.14 `dwg2dxf -y -o Pres-3.dxf Pres-3.dwg` (run in the work folder, as the app runs it): exit
  0, 1.1 s, DXF AC1027, 6,395,176 bytes, sha1 `291b13a9ab264edff81fbc0958ed8866fb6ca452`. It printed 146 "Skip HATCH
  common handles due to short handle stream", 89 "Unstable Class object" notices (dynamic-block data, materials, one table
  style), "Invalid HATCH.curve_type 0" once, and "AcDs _data_ / schdat segment yet unhandled" (the store where 3D solids
  keep their geometry; the drawing has no 3D solid, region or body).
  Checked against LibreDWG's own JSON dump of the DWG (`dwgread -O JSON`, exit 0, 1.7 s) with
  `../mapping_helpers/check_conversion.py`. **Nothing was lost.** All 15,915 entities (block starts and ends included)
  are in the DXF. Every entity type has the same count in the dump and in the DXF: ARC 621, CIRCLE 34, DIMENSION 22,
  ELLIPSE 80, HATCH 147, INSERT 271, LINE 13,821, LWPOLYLINE 312, MTEXT 43, POINT 66, SPLINE 195, TEXT 4, WIPEOUT 27, BLOCK
  and ENDBLK 136 each. Every one of the 42 layers has the same count on both sides, and so do all 111 pairs of type and
  layer. Matched by handle, no entity is missing, extra, or changed in type, layer or owner. The 147 hatches are on the
  same layers on both sides. ezdxf's recover reader (the reader `tools/prims.py` uses) reads all 15,915 entities with no
  audit error. Its 76 fixes are all on objects that draw nothing: dictionary entries, dynamic-block grips and XRECORDs.
  As for the fifth drawing, no second DWG reader was available. Output: `conversion_check.txt`.
- **Cache.** `OPENINGS_DATA=<work folder>/data python -B tools/prims.py pres3` (with the DXF copied to
  `<work folder>/data/pres3/plan.dxf`): exit 0, 8.7 s, 26,054 items. Every item is tagged `pres3`, because `prims.py` tags
  all items of a drawing name it does not know with that name (one plan per file, as for `l29`, `l30` and `suite_revit`).
  Cache sha1 `340a8559f5acf89afc8b40b6e2cde7b50411a85b`.
- **One plan per file.** The sheet holds one plan, framed by a 31.6 x 21.4 m rectangle on layer `0` (x 146.53-178.12 m,
  y -121.70 to -100.35 m), with the title texts at its foot. The 1st to 99th percentiles of the cache's point coordinates
  are x 152.13-174.24 m and y -116.26 to -105.00 m. The 5 m occupancy grid in `cache_census.txt` shows one cluster of
  drawn geometry; its other cells hold single points. The header's extents (x 65.7-198.5 m, y -121.7 to 6.4 m) are wider
  than anything drawn. 49 items have a point outside the plan (`probe_outside.txt`):
  - the grid's 24 lines, bubbles and labels;
  - the frame and the two title texts;
  - five furniture and fixture insertion points;
  - the insertion points and labels of 17 nested blocks inside mirrored inserts, at x -173 to -152 m: 12 mullions, a door
    block and 4 labels of the WC block's views. These are points only, never lines; prims.py stores such an insert's point
    in the block's own mirrored axes.
  No `areas` entry is needed.
- **Floor.** The mapping names the floor `pres3`, the same string as the cache tag. Every output record has
  `"floor": "pres3"`, so the answer key must use that floor name.
- **Evidence.** In this folder:
  - `layer_census.txt`: entity types per layer at the top level and inside blocks, with sizes, extents and door-size arcs;
  - `cache_census.txt`: the layers as the cache holds them, with world extents and the occupancy grid;
  - `layer0_vs_wall_layers.txt` and `wall_vs_layer0.txt`: how much of each layer is drawn again on the other;
  - `door_lines.txt` and `door_lines_on_0.txt`: the layers with a line along a door leaf's closed or open position;
  - `probe_texts.txt`, `probe_outside.txt` and `probe_arcs.txt`.

  The scripts are in `../mapping_helpers/`. Each layer was also looked at in a picture, drawn alone in colour over the rest
  of the plan in grey, with close-ups of the foyer, the master bathroom, bedroom 2's bathroom, the partition at x 161 and
  the unit doors. The pictures were left in the work folder, not the project.

## Units: millimetres (the header and the geometry agree)

The header has `$INSUNITS` = 4 (millimetres), `$MEASUREMENT` 1 (metric) and `$LUNITS` 2. The geometry is in millimetres:

- The walls (A-WALL) cover 23,509 x 13,076 units: 23.5 m x 13.1 m, a suite.
- Door swings on A-DOOR have radii of 700-930 units: leaves of 0.70-0.93 m. The door blocks are named
  `D01_1000X2250MM`, `D22 1800X2100MM`, `850X2400MM_D06`, `DOOR_SWING_1_SOLID - 800` and `Shower door_700X2160MM`.
- The columns are drawn 500 x 1000 and their block is named `500W 1000D` (the solid fill is 500,000 units², 0.5 m²).
- The mullions are 100 x 50 (`Rectangular Mullion - 100X50`), and the partitions are 100-500 thick.

So `"units": "mm"`; prims.py divides by 1,000, and the cache is in metres.

**The same suite as the fifth drawing?** The walls' extent (23.509 x 13.076 m) is the fifth drawing's to the millimetre
(`../../blind_run_suite_revit/mappings_first_run/NOTES.md`: 23,510 x 13,076 units). This drawing also has the fifth's other
shell features:
- six curtain-wall bays with the same mullion and panel blocks;
- six 0.5 x 1.0 m columns;
- a corridor with service risers and the doors of two neighbouring units cut by the view's crop.

This looks like the same suite's shell in another layout ("Option 3"), from the same kind of Revit export. How much of the
interior layout is the same as the fifth's was not checked.

## Roles, layer by layer (all 42 layers of the layer table)

Item counts are effective layers as prims.py reads them, top level / inside blocks (layer 0 inside a block takes the
INSERT's layer), as `layer_census.txt` lists them. Coordinates are drawing metres. "No role" means the layer is listed under
no role in `pres3.json`. The detector then reads it as context (the app's role `other`: "not built, but still read when
finding doors and windows"). It is not wall and not ignored.

| Layer | Items | What is on it | Role |
|---|---|---|---|
| `0` | 327 / 24 | The interior designer's linework, with no fills. Mostly an outline copy of the interior partitions already on A-WALL (62 % of its line length lies within 2 cm of a wall or column line). That outline runs on across the openings of two hinged doors that A-WALL leaves open: 0.87 m at x 161.66-162.53 (y -112.9, master bedroom to foyer) and 0.87 m at x 170.21-171.07 (y -114.5). It is also the only drawing of the master shower and WC glass screens (x 168.30-168.40 and y -107.30 to -107.40: a 0.10 m frame outline with a 12 mm pane), which run through both glass doors' closed positions. It also holds:<br>- joinery: the vanity, the walk-in closet's wardrobes, the bar's back counter (8.2 x 0.6 m along the south wall), the bar counter, and the outline of the foyer cupboards on both sides of A-WALL's wall at y -114.92;<br>- the cupboard's **2.0 m folding door** (four 0.5 m panels in a zigzag at y -114.35 to -114.47, x 159.0-161.0, drawn on no other layer);<br>- loose furniture: two ottomans drawn `Hidden`, a throw on an armchair, an armchair's edge, and a chaise in bay 4;<br>- in bedroom 2's bathroom: a basin, a mixer, a towel rail drawn `HIDDEN2`, a pair of cabinet doors drawn open in dashed lines (two arcs of r 0.446 m, sweeps of 15.5°) and **the shower door** (a 0.7 m door block drawn 45° open: its leaf and swing, r 0.625 m, the only door-size arc on the layer);<br>- an arrow, a cross in a riser and a centre line;<br>- the 31.6 x 21.4 m frame around the plan | **no role** (context) |
| `A-WALL` | 201 / 271 | Every wall of the plan, drawn filled (122 solid fills). It holds:<br>- the shell: the facade bays, the west facade, and the south and east walls;<br>- all interior partitions of the suite: the 0.5 m wall at x 161 with its two pockets, the partitions at x 166.3 and x 170.0, the wall at y -113, the master bathroom's divider and pocket-door wall, the powder room, the foyer cupboard's back wall at y -114.92, and bedroom 2's bathroom;<br>- the corridor walls and the riser boxes.<br>No furniture. Its fill stops at the openings of the two unit doors at the south edge (x 168.71-169.64 and 170.38-171.31), but its two face lines (y -116.87 and -116.97) run on across both openings | wall |
| `A-WALL-PATT` | 2 / 0 | Two 5 x 5 mm solid fills at x 170.28 | wall (as bank1, L29, suite_revit; too small to matter) |
| `S-COLS` | 0 / 36 (6 inserts) | Six concrete columns 0.5 x 1.0 m (`500W 1000D`), three on each long side | column |
| `A-GLAZ-CURT` | 0 / 94 | The glass panels (`System Panel - GLAZED`) of the curtain walls: the facets of the five north bays and of the west bay; one 0.2 m piece at the south crop edge (x 161.1) | glass |
| `A-GLAZ-CWMG` | 0 / 189 | The curtain-wall mullions (`Rectangular Mullion - 100X50`): the 0.1 m frame along each glazed facet and the corner mullions | glass (as bank1, suite_revit) |
| `XREF_PLAN_AR$0$I-GLAZ-FULL` | 1 / 0 | The fixed full-height glass panel of the shower in bedroom 2's bathroom: one closed outline 10 mm thick, 0.96 m long, bent along the shower tray (x 172.19-172.45, y -114.46 to -113.50). A glass partition | glass |
| `A-DOOR` | 28 / 101 | Door leaves and swings. It holds:<br>- 16 door-size swings (r 0.70-0.93 m): five hinged single doors, the double entrance door, the service doors of four risers on the corridor (three double, one single of 0.78 m), and the two unit doors at the south edge, whose leaves and arcs are cut by the view's crop at y -117.78. The second leaves of the two east double doors are hinged outside the crop (x 175.25);<br>- the leaves of five pocket sliding doors drawn in their pockets, with an arrow each;<br>- the leaves of the master shower and WC glass doors (0.70 m, drawn 30° open) | door |
| `A-DOOR-FRAM` | 53 / 142 | Jamb frames at the door ends, and pairs of frame lines across the riser doors' closed positions | door |
| `A-DOOR-HDLN` | 2 / 2 | The dashed swings (r 0.70 m, drawn 30° open) of the master shower and WC glass doors, their only swings | door |
| `S-STRS`, `S-STRS-MBND` | 0 / 16, 0 / 1 | 16 tread lines of 0.20 m (half of them dashed) and one of 0.22 m at the south crop edge (x 162.2-163.8, y -117.78 to -117.57): the end of a stair outside the suite, cut by the crop | stair |
| `A-DETL` | 20 / 6 | Dashed overhead lines (`- DASH SMALL`):<br>- bulkhead edges 0.3-0.5 m inside the glazing of all six bays;<br>- **a closed dashed rectangle 2.00 x 0.20 m on the wall band between x 159.01 and 161.01 (y -113.00 to -112.80): the head over the doorless opening between the living area and the foyer.** No other layer draws anything across that opening;<br>- a dashed line at x 168.16 (y -110.95 to -112.30) along the open west side of the walk-in closet, between its wardrobes.<br>It also holds crosses (`Centre`) in the three riser boxes behind the double service doors | **no role** (context) |
| `I-DIMS` | 7 / 0 | Despite the name, outlines, not dimensions:<br>- the wardrobe niche of bedroom 2's lobby (0.70 x 1.40 m);<br>- a counter outline along the east wall of bedroom 2's bathroom;<br>- a 0.6 x 1.0 m piece of furniture in bedroom 2;<br>- two 7 cm marks;<br>- **a 1.00 x 0.03 m panel beside the 0.96 m entrance from bedroom 2's lobby into its bathroom (x 171.34-171.37, y -113.06 to -112.06). It reads as the leaf of a surface sliding door, drawn part-open. No other layer draws a door there** | **no role** (context) |
| `A-DETL-GENF` | 0 / 128 | Lever handles drawn on door leaves (lines up to 0.112 m, arcs of r 3-5 mm). No swing, leaf or jamb | ignore (as bank1, L29, suite_revit) |
| `A-GENM-HDLN` | 0 / 262, dashed | Hidden-line pull handles (U-bars on stand-offs, with knobs) on the leaves of the two glass doors. No arcs | ignore (as suite_revit) |
| `A-GENM` | 0 / 139 | Bed throws and pillows on the three beds (16 door-size arcs: r 0.30-0.97 m, sweeps 20-50°), and the hatching of two units beside the north columns | ignore |
| `A-FLOR` | 5 / 0 | Floor-finish lines: a 1.77 m threshold across the entrance double door (y -114.47), the two core lines (0.15 m apart, 1.99 m) of the x 170 partition along its pocket, and two 5 mm stubs. Every opening they touch has its own door symbol | ignore (as L29) |
| `I-FURN` | 46 / 174 | Beds, rugs, tables, sideboards, the dining table and benches (4 door-size arcs: pillows) | ignore |
| `I-FURN-CHAR` | 20 / 116 | Dining chairs and armchairs | ignore |
| `I-FURN-FREE` | 65 / 0 | The sectional sofa of the living area | ignore |
| `ID-LOOSE`, `ID-LOOSE2` | 36 / 0, 20 / 0 | Loose furniture: a chaise in bay 3, the four bar stools (drawn on both layers), round side tables, and a towel ladder in bedroom 2's bathroom | ignore |
| `P-SANR-FIXT` | 53 / 765 | Baths, basins, WCs, shower drains and mixers (4 door-size arcs: the corners of a bath) | ignore |
| `XREF_PLAN_AR$0$I-TOIL-NEWW` | 10 / 834 | The two WCs (powder room and bedroom 2's bathroom), each with its front, left and right views drawn beside the plan view (an export artefact), and two shower fittings | ignore |
| `XREF_PLAN_AR$0$I-FLOR-LEVL` | 2 / 0 | The edge of the shower tray in bedroom 2's bathroom | ignore |
| `XREF_PLAN_AR$0$I-DETL-PATT` | 0 / 2 | The glass hatch and outline of bedroom 2's shower door leaf (the leaf and swing are on layer `0`) | ignore |
| `XREF_PLAN_AR$0$A-WALL` | 3 / 0 | Three open polylines of a box-out at the bath's end in bedroom 2's bathroom: 0.25 m deep with a 0.60 m niche (x 174.04-174.29, y -111.91 to -111.06). A partial-height ledge against the east wall, not a wall of a room | ignore |
| `XREF_PLAN_AR$0$I-WALL-PRHT` | 1 / 0 | The 0.60 m face line of the same ledge (a partial-height wall) | ignore |
| `XREF_PLAN_AR$0$WIPEOUT` | 0 / 18 | Wipeouts only (the cache skips them) | ignore |
| `Q-CASE` | 53 / 20,178 | Casework: two units beside the north columns (a working desk among them), the headboard panels of the master bed and of bedroom 2, and about 20,000 tiny lines of wood-grain fill | ignore |
| `Q-CASE-HDLN` | 106 / 58, dashed | Hidden casework: the two minibars (blocks `MINI BAR`), dashed lines in two bays, and the hanging rails of the walk-in closet | ignore |
| `Q-SPCQ` | 29 / 858 | Curtains along the glazing, TVs, a lamp and hooks (arcs of r 15-100 mm only) | ignore |
| `E-LITE-EQPM` | 37 / 422 | Lamps, wall lights, pendants over the dining table, a 5.5 m line across the living area (a light track or cove) and dashed cove lines. No door-size arc | ignore |
| `M-EQPM` | 0 / 5 | The fire-hose cabinet (`FHC 02`) in the corridor's south wall | ignore (as suite_revit) |
| `G-IMPT` | 0 / 24 | A small fitting in the WC (0.25 x 0.37 m) | ignore |
| `A-ANNO-IDEN` | 14 / 0 | Room names (MASTER BATHROOM, LIVING AREA, WORKING AREA, BEDROOM 2, CL., WALK-IN CLOSET, DINING AREA, MASTER BEDROOM, FOYER, POWDER ROOM, BAR, BOH.) and the title (PRESIDENTIAL SUITE, Option 3) | ignore |
| `A-ANNO-NOTE` | 0 / 1 | The label "FHC" | ignore |
| `A-ANNO-DIMS` | 25 / 0 | 22 dimensions (not in the cache) and three tick lines of 5-11 cm in bedroom 2's lobby | ignore |
| `Defpoints` | 0 / 35 | Definition points, and the labels C-1702-P/F/L/R of the WC block's views | ignore |
| `S-GRID`, `S-GRID-IDEN` | 18 / 0, 12 / 6 | Grid lines, bubbles and labels (02', 03', 04', A', B', C') | ignore |

No layer is frozen or off in this file. 39 layers have a role and three have none on purpose (`0`, `A-DETL`, `I-DIMS`).

## The decisions that matter

**1. Walls are on A-WALL, so layer `0` is not wall.** The fifth drawing mapped layer `0` as wall because every interior
partition was drawn on it and on no other layer. Here every interior partition is on A-WALL, drawn filled. Layer `0`
repeats them as unfilled outlines (62 % of its line length lies on wall or column lines; `layer0_vs_wall_layers.txt`). It
adds no wall that A-WALL lacks, apart from the master shower and WC glass screens. As wall, layer `0` would bring in a
lot that is not wall:
- its outline across two door openings that A-WALL leaves open;
- the two glass doors' screens drawn through their closed positions;
- the foyer cupboard's folding door, as wall pieces;
- the bar counters, wardrobes and vanity;
- the loose furniture and the frame.

**2. Layer `0` is not ignored either, because it holds door symbols that no other layer draws:** the foyer cupboard's
2.0 m folding door and bedroom 2's shower door with its swing. The detector README's lesson from L29 / L30 applies: do not
drop a layer that draws doors. It is not door-role either, because most of what is on it is not door. So it has no role:
it is read as context, the app's `other` and the default for layer `0` in the app. For the same reason, two small layers
also have no role:
- `A-DETL` holds the only drawing of the head of the 2.0 m doorless opening between the living area and the foyer;
- `I-DIMS` holds what reads as the leaf of the sliding door into bedroom 2's bathroom.

Both are otherwise overhead lines or joinery outlines. This differs from the fifth drawing, where `A-DETL` held only riser
crosses and was ignored.

**3. No `wallsWithFurniture`.** It is declared only for a wall-role layer that also holds loose furniture drawn as lines.
The wall-role layers here are A-WALL (walls only) and A-WALL-PATT (two tiny fills). The furniture on layer `0` does not
need it, because layer `0` is not wall-role.

**4. Glazing.** The facade is curtain wall: panels on A-GLAZ-CURT, mullions and frames on A-GLAZ-CWMG. Following the
README ("curtain walls and partitions as glass") and the bank and suite mappings, both are glass. There is no window layer
and no window. Inside the suite there are two kinds of glass screen:
- the full-height shower panel of bedroom 2's bathroom has its own layer (`XREF_PLAN_AR$0$I-GLAZ-FULL`), a glass
  partition, so it is glass;
- the master shower and WC screens are on layer `0` with everything else, so they are context, not glass.

**5. Door layers.** A-DOOR, A-DOOR-FRAM and A-DOOR-HDLN are door, as for the bank, the tower and the fifth drawing.
A-DOOR-HDLN holds the only swings of the two glass doors. The two hardware layers were looked at, not judged from their
names (the L29 lesson): A-DETL-GENF holds lever handles and A-GENM-HDLN pull handles, with no swing, leaf or jamb, so both
are ignored.

**6. Arcs off the door layers.** Arcs are read as door swings on every layer that is not ignored. The door-size arcs
(r 0.28-2 m, sweep 20-125°) off the door layers are:
- 16 on A-GENM and 4 on I-FURN: bed throws and pillows;
- 4 on P-SANR-FIXT: the corners of a bath;
- 1 on layer `0`: bedroom 2's shower door.

The three furniture and fixture layers are ignored (`probe_arcs.txt`).

**7. Lines across door openings, as drawn** (`door_lines.txt`, `layer0_vs_wall_layers.txt`, and the close-ups). These
are facts of the drawing, written down before any run:
- A-WALL's two face lines run on across both unit doors at the south edge, as on the fifth drawing.
- Layer `0`'s outline runs across two hinged doors' openings, and its screen lines across the two glass doors' closed
  positions.
- A-FLOR's threshold crosses the entrance double door.
- A-DOOR-FRAM's pairs of frame lines cross the riser doors.
