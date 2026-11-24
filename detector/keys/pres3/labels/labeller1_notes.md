# Labeller 1, `Pres-3.dwg` (cache `pres3`): notes

List: `labeller1.json` (format of `../../suite_revit/labels/A.json`; floor `pres3`; ids `L1-01` to `L1-42`, each note
names the description's place, PL-nn). Made on 24 Nov 2026, alone, geometry first, under `../spec.json` as written.

## How

From the cache `prims.pkl` only, with my own scripts in `work_labeller1/`:

1. Every solid fill on `A-WALL` / `S-COLS` (181 loops, `fills.py`).
2. Their union, and a ray from every wall-end cap to the next wall or glass (`endscan.py`): every gap between facing wall
   ends, and every wall end facing the side of a cross wall or open space.
3. Every arc of door size on any layer, fitted (`arcs.py`): 19 door swings (16 `A-DOOR`, 2 `A-DOOR-HDLN`, 1 layer `0`).
4. Every door-layer line and every door, glass and mullion insert (`doorlines.py`), tied to a gap.
5. Cache queries round each gap with no door-layer item (`../scripts/q.py`), the curtain-wall panes and mullions
   (`bays.py`), what crosses each listed opening (`across_mine.py`), and my own marked plans (`mark.py`,
   `marked_all.png`, `marked_west.png`, `marked_east.png`).

The description and the spec were read first for the conventions. The description's candidate list (PL-01 to PL-42) was
used only at the end, as a check: my list finds the same 24 places, with the same ends (PL-23 and PL-24 carried to their
nominal 1.80 m end beyond the crop, as M4 says), and the same 18 facets, and no other opening. I did not open the
description's pictures, any detector output or code, or the other labellers' files.

## Counts

| | door | passage | window | total |
|---|---|---|---|---|
| Scored | 16 | 1 | 0 | 17 |
| Optional | 6 | 1 | 18 | 25 |
| All | 22 | 2 | 18 | 42 |

- **Scored doors (16):** 13 in the suite: 3 hinged 0.80 (blocks, PL-01 to PL-03; PL-01 is 0.775 between the fills), 2
  hinged 0.935 drawn exploded (PL-07, PL-15), the 1.80 double entrance (PL-09), 3 pocket D13 of 1.10 (PL-10, PL-11, PL-14),
  2 exploded pocket doors in the 0.5 m TV wall (PL-06 1.00, PL-08 0.95), and the 0.90 bathroom entrance PL-16. 4 corridor
  doors outside the suite: riser D22 1.80 (PL-19), riser D06 0.85 (PL-20), unit doors D01 1.00 (PL-21, PL-22).
- **Scored passage (1):** PL-05, the 2.0 m opening under the dashed `A-DETL` head between the foyer and the living area.
- **Optional (25):** the foyer cupboard's 2.0 m folding door (PL-04, spec O5); the glass doors PL-12, PL-13, PL-17 (O1);
  the two riser doors cut by the crop PL-23, PL-24 at their nominal 1.80 (O2, M4); the open side PL-18 (O3); 18
  curtain-wall facets PL-25 to PL-42 (O4, M5).
- **Rejected (13 entries):** the two alcove mouths, the fire-hose niche, the lobby's wardrobe niche, the BOH recess, the
  overhead line in the walk-in closet, the foyer's narrowing and the open plan, the 87 mm cavity, the crop, a lining break,
  the shaft, WC elevations and furniture arcs, and a layer-0 arrow that crosses the bar / powder room partition where the
  wall is whole (R-13, not in the description).

## Where I am least sure

1. **PL-16 (L1-13), the way into bedroom 2's bathroom.** The gap is certain (0.899 m, thin walls' ends to the niche's
   face). I call it a sliding door because of the 1.00 x 0.03 m rectangle on `I-DIMS` on the gap's line (1.00 m like every
   other sliding leaf here) and the 1.015 m cavity behind the south jamb that would take it. But nothing else marks a door,
   and the layer holds outlines. If it is not a leaf, the place is a passage with the same ends; scored either way (S3).
2. **PL-04 (L1-18), the cupboard's folding door:** optional by O5; it could equally be read as a room door or as casework.
3. **PL-18 (L1-24), the lobby's open side into bedroom 2:** optional; it could also be no opening at all.
4. **Widths at the scorer's limit:** doors are measured wall end to wall end with the frames inside; clear widths are
   0.10 m less (0.80 -> 0.70, 0.85 -> 0.75, 1.00 -> 0.90, 1.80 -> 1.70, 0.935 -> 0.835). PL-01 is 0.775 by the fill and
   0.800 by the frame.
5. **PL-05's line:** the two walls either side are offset 0.10 m; I put it on the middle of the head's band, y -112.8994
   (M7).
6. **The TV-wall pocket doors (PL-06, PL-08):** drawn without blocks; PL-06's leaf is 1.20 m for a 1.00 m opening. The
   reading is clear, the drawing is just unusual.
