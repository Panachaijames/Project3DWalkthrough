# Pictures of `Pres-3.dwg` (cache `pres3`)

Drawn from the flattened drawing cache only (`prims.pkl` in the work folder of `../drawing.json`), with
`../scripts/draw_pictures.py` (overviews, tiles, busy-area close-ups) and `../scripts/draw_pictures.py --places` (the
place, bay and set-aside close-ups, from `../scripts/places.py`). No detector output was read or drawn.

- **Coordinates are drawing metres** (DXF millimetres / 1000), the same as the cache and the detectors. The overviews
  and tiles have a labelled 1 m grid with 0.5 m minor lines; the close-ups a labelled 0.5 m grid with 0.1 m minor lines.
- **Colour = layer** (legend on the right of every picture). Solid fills (SOLID hatches) are shaded in their layer's
  colour: every wall is a grey fill on `A-WALL` (black lines). Layer `0` is brown: an unfilled outline copy of the
  partitions, plus joinery, glass screens, the folding door, a shower door and loose items.
- **Dashed** = the entity's own linetype, or its layer's, is dashed or hidden (door swings, the head over PL-05, bay
  bulkheads, glass-door swings and handles, hidden casework).
- **Block names** are printed at the insert point of blocks drawn round it (doors, columns) and otherwise at the middle of
  each cluster of the block's geometry. `[mirrored]` marks a mirrored insert. The base-building link block, which holds
  the whole shell, is not labelled. Room names are the drawing's own texts (`A-ANNO-IDEN`); `POWDER ROOM` and `CL.`
  stand away from any room (description section 3).
- **Magenta crosses with an id** (`PL-nn`) mark the middle of each candidate place of description section 8, on
  `overview_structure.png`, the tiles and the close-ups. The ends are not drawn.
- The plan's geometry spans x 151.066 to 174.575, y -117.775 to -104.699. Its east edge (x 174.575) and south edge
  (y -117.775) are the Revit view's crop.

## Overall plans (box x 150.6 to 175.1, y -118.3 to -104.2)

| File | Shows |
|---|---|
| `overview_all.png` | the whole plan, every layer, room names, door and column block names; the 18 tile boxes dashed magenta |
| `overview_structure.png` | only the wall, column, glass, door and context layers (`A-WALL`, `A-WALL-PATT`, `S-COLS`, the glass layers, the door layers, `A-DETL-GENF`, layer `0`, `A-DETL`, `I-DIMS`, `A-FLOR`, the stair layers, the box-out ledge, `M-EQPM`); the candidate places marked |
| `overview_layer0.png` | layer `0` alone (brown) with `A-WALL` in light grey: what sits on layer `0` |

## Tiles (6 x 6 m, all layers)

Columns A to F run west to east, rows 1 to 3 south to north. Neighbouring tiles overlap by 2.2 m (east-west) and 2.0 m
(north-south), so anything up to 2 m wide lies whole in at least one tile.

| Tile | x from | x to | y from | y to | Mainly |
|---|---|---|---|---|---|
| `tile_A1.png` | 150.6 | 156.6 | -118.3 | -112.3 | bar (counters, stools), west bay (south facet), south-west column, south wall |
| `tile_B1.png` | 154.4 | 160.4 | -118.3 | -112.3 | bar, powder room and its door (PL-02), BOH and its door from the bar (PL-01), the folding-door cupboard (PL-04) |
| `tile_C1.png` | 158.2 | 164.2 | -118.3 | -112.3 | BOH and its corridor door (PL-03), foyer west end, PL-04, PL-05, PL-06, PL-07, the entrance PL-09, shaft, fire-hose cabinet, stair at the crop |
| `tile_D1.png` | 162.0 | 168.0 | -118.3 | -112.3 | foyer, entrance PL-09, riser doors PL-19 and PL-20, corridor, walk-in closet's pocket door PL-10 |
| `tile_E1.png` | 165.8 | 171.8 | -118.3 | -112.3 | corridor, alcove with the unit doors PL-21 and PL-22, foyer east end, PL-14, PL-15, walk-in closet |
| `tile_F1.png` | 169.6 | 175.6 | -118.3 | -112.3 | lobby of bedroom 2, its bathroom and shower (PL-16, PL-17), risers at the east crop (PL-23, PL-24) |
| `tile_A2.png` | 150.6 | 156.6 | -114.3 | -108.3 | dining area, west bay |
| `tile_B2.png` | 154.4 | 160.4 | -114.3 | -108.3 | dining and living area, sofa, powder room |
| `tile_C2.png` | 158.2 | 164.2 | -114.3 | -108.3 | living area, the 0.5 m TV wall and its south pocket door (PL-06), master bedroom, PL-05, PL-07 |
| `tile_D2.png` | 162.0 | 168.0 | -114.3 | -108.3 | master bedroom (bed), walk-in closet, PL-10, PL-11 |
| `tile_E2.png` | 165.8 | 171.8 | -114.3 | -108.3 | walk-in closet, master bathroom WC and shower (PL-12, PL-13), PL-11, PL-14, lobby of bedroom 2 |
| `tile_F2.png` | 169.6 | 175.6 | -114.3 | -108.3 | bedroom 2 (south part), its bathroom, the lobby's open side (PL-18), the wardrobe niche |
| `tile_A3.png` | 150.6 | 156.6 | -110.3 | -104.3 | working area, bay N1, north-west column, west bay (north facet) |
| `tile_B3.png` | 154.4 | 160.4 | -110.3 | -104.3 | living area, bays N1 and N2 |
| `tile_C3.png` | 158.2 | 164.2 | -110.3 | -104.3 | living area, TV wall's north pocket door (PL-08), north-middle column, bays N2 and N3, master bedroom |
| `tile_D3.png` | 162.0 | 168.0 | -110.3 | -104.3 | master bedroom, master bathroom, bays N3 and N4 |
| `tile_E3.png` | 165.8 | 171.8 | -110.3 | -104.3 | master bathroom (bath, basins, shower), bay N4, column, bedroom 2 |
| `tile_F3.png` | 169.6 | 175.6 | -110.3 | -104.3 | bedroom 2, bay N5, east wall |

## Close-ups of busy areas (all layers)

| File | x from | x to | y from | y to | Shows |
|---|---|---|---|---|---|
| `detail_foyer_west.png` | 158.5 | 162 | -115.9 | -112.3 | west end of the foyer: folding-door cupboard, the 2.0 m opening with its dashed head (A-DETL), the south pocket door of the 0.5 m wall, the hinged door to the master bedroom, layer 0 repeating the A-WALL walls as outlines |
| `detail_tv_wall.png` | 160.3 | 162.8 | -113.3 | -106.8 | the 0.5 m wall between the living area and the master bedroom: two pockets with their leaves, slide arrows and frames at both ends |
| `detail_master_bath.png` | 166 | 170.3 | -110.6 | -106.2 | master bathroom: layer-0 glass screens (0.10 m outline, 12 mm pane) round the WC compartment and the shower, the two glass doors open 30 deg, the pocket door from the closet, bay N4 |
| `detail_bedroom2_lobby.png` | 169.7 | 172.7 | -115 | -110.6 | lobby of bedroom 2: pocket door from the foyer, hinged door from the corridor, the two thin walls with an 87 mm cavity, the I-DIMS panel, the wardrobe niche, the shower door |
| `detail_corridor.png` | 164.2 | 174.65 | -117.85 | -113.8 | the corridor outside the suite: service doors open 35 deg with frame lines across, riser crosses, the alcove with the two unit doors cut by the crop, the east crop |

## Close-ups of the candidate places (description section 8)

| File | x from | x to | y from | y to | Place |
|---|---|---|---|---|---|
| `place_PL-01.png` | 156.6 | 158.4 | -117 | -115.3 | PL-01: bar to BOH, hinged door block 800 |
| `place_PL-02.png` | 156.6 | 158.4 | -114.2 | -112.5 | PL-02: bar to powder room, hinged door block 800 |
| `place_PL-03.png` | 160.2 | 161.9 | -117 | -115.3 | PL-03: BOH to corridor, hinged door block 800 |
| `place_PL-04.png` | 158.7 | 161.4 | -115.2 | -114 | PL-04: foyer cupboard, 2.0 m folding door on layer 0 |
| `place_PL-05.png` | 158.6 | 161.5 | -113.5 | -112.2 | PL-05: foyer to living area, 2.0 m gap with a dashed head |
| `place_PL-06.png` | 160.6 | 161.9 | -113.2 | -110.4 | PL-06: living area to master bedroom, pocket door, south end of the 0.5 m wall |
| `place_PL-07.png` | 161.3 | 162.9 | -113.4 | -111.9 | PL-07: foyer to master bedroom, hinged door (exploded) |
| `place_PL-08.png` | 160.6 | 161.9 | -109.8 | -106.9 | PL-08: living area to master bedroom, pocket door, north end of the 0.5 m wall |
| `place_PL-09.png` | 162.4 | 164.9 | -115 | -113.4 | PL-09: corridor to foyer, the suite entrance double door |
| `place_PL-10.png` | 165.7 | 166.9 | -113.2 | -110.4 | PL-10: master bedroom to walk-in closet, pocket door D13 |
| `place_PL-11.png` | 166.6 | 169.2 | -110.8 | -109.7 | PL-11: walk-in closet to master bathroom, pocket door D13 |
| `place_PL-12.png` | 167.8 | 169 | -109.9 | -108.4 | PL-12: master bathroom WC compartment, glass door in a glass screen |
| `place_PL-13.png` | 167.8 | 169 | -109.1 | -107.1 | PL-13: master shower, glass door in a glass screen |
| `place_PL-14.png` | 169.4 | 170.6 | -114.6 | -111.4 | PL-14: foyer to lobby of bedroom 2, pocket door D13 |
| `place_PL-15.png` | 169.8 | 171.5 | -115 | -113.4 | PL-15: corridor to lobby of bedroom 2, hinged door (exploded) |
| `place_PL-16.png` | 170.8 | 172 | -113.9 | -111.9 | PL-16: lobby of bedroom 2 to its bathroom, a thin panel on I-DIMS |
| `place_PL-17.png` | 171.2 | 172.7 | -114.6 | -112.9 | PL-17: bedroom 2 shower, glass door on layer 0 |
| `place_PL-18.png` | 169.7 | 171.8 | -111.6 | -110.4 | PL-18: lobby of bedroom 2 into bedroom 2, open side |
| `place_PL-19.png` | 164.4 | 166.9 | -115.3 | -113.8 | PL-19: corridor to riser, service double door D22 |
| `place_PL-20.png` | 165.3 | 166.9 | -117.3 | -116 | PL-20: corridor to riser, service single door D06 |
| `place_PL-21.png` | 168.3 | 170.1 | -117.85 | -116.4 | PL-21: unit door D01 at the back of the corridor alcove (west) |
| `place_PL-22.png` | 169.9 | 171.7 | -117.85 | -116.4 | PL-22: unit door D01 at the back of the corridor alcove (east) |
| `place_PL-23.png` | 173.1 | 174.65 | -117.3 | -115.9 | PL-23: corridor to riser, double door D22 cut by the crop (south-east) |
| `place_PL-24.png` | 173.1 | 174.65 | -115.2 | -113.9 | PL-24: corridor to riser, double door D22 cut by the crop (north-east) |
| `bay_W.png` | 150.7 | 153 | -115.3 | -108.5 | PL-25 to PL-27: the west bay's three facets (dining area) |
| `bay_N1.png` | 152.9 | 156.4 | -106.8 | -104.5 | PL-28 to PL-30: bay N1 (working area) |
| `bay_N2.png` | 157.275 | 160.775 | -106.8 | -104.5 | PL-31 to PL-33: bay N2 (living area) |
| `bay_N3.png` | 161.65 | 165.15 | -106.8 | -104.5 | PL-34 to PL-36: bay N3 (master bedroom) |
| `bay_N4.png` | 166.025 | 169.525 | -106.8 | -104.5 | PL-37 to PL-39: bay N4 (master bathroom) |
| `bay_N5.png` | 170.4 | 173.9 | -106.8 | -104.5 | PL-40 to PL-42: bay N5 (bedroom 2) |

## Close-ups of the places set aside (description section 9)

| File | x from | x to | y from | y to | Place |
|---|---|---|---|---|---|
| `setaside_X-1.png` | 168.2 | 171.8 | -117.3 | -116.2 | X-1: mouths of the corridor alcove in front of the unit doors |
| `setaside_X-2.png` | 162.9 | 164.7 | -117.5 | -116.1 | X-2: fire-hose cabinet niche in the corridor wall |
| `setaside_X-3.png` | 170.8 | 172.4 | -112.8 | -110.8 | X-3: wardrobe niche of the lobby of bedroom 2 |
| `setaside_X-4.png` | 166.2 | 170.1 | -113.1 | -110.1 | X-4: walk-in closet: dashed overhead line at x 168.16, no wall |
| `setaside_X-5.png` | 158.6 | 161.4 | -116 | -114.3 | X-5: BOH: counter recess behind the foyer cupboard |
| `setaside_X-6.png` | 160.6 | 166 | -118 | -116.3 | X-6: south crop: glass stub, stair treads, void beyond the corridor wall |
| `setaside_X-7.png` | 172.6 | 174.8 | -117.9 | -113.6 | X-7: east crop: corridor and risers cut at x 174.575 |

To redraw everything (Git Bash, from `detector/keys/pres3/scripts`, `OPENINGS_DATA` as in `../drawing.json`):
`python -B draw_pictures.py $OPENINGS_DATA/pres3/prims.pkl ../pictures` (about 30 s), then the same command with
`--places` (about 16 s).
