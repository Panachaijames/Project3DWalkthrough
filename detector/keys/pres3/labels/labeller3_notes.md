# Labeller 3 of 3: notes (Pres-3.dwg, cache `pres3`, 24 Nov 2026)

`labeller3.json` is the third list of the sixth drawing's held-out test. I made it as a **geometry-only inventory**:
I walked every wall run end to end, listed every gap and every door or window symbol along it, then decided which are
openings under `../spec.json`. Its format is that of `../../suite_revit/labels/C.json`: a list whose first element
is a header (method, conventions, uncertain places, rejected places, files). Every other element is one opening with
floor `pres3`, ids `L3-01` to `L3-42`. Extra fields: `wall`, `rooms`, `confidence` (0-1), `rule` (the spec item
applied) and `place` (the description's PL-nn, for cross-reference only).

## Counts

| | door | passage | window | total |
|---|---|---|---|---|
| **Scored** | **16** (one marked `door?`) | **1** | 0 | **17** |
| Optional | 6 | 1 | 18 | 25 |
| All | 22 | 2 | 18 | 42 |

- **Scored doors (16):** 11 in the suite: hinged PL-01, PL-02, PL-03 (0.775 / 0.80 / 0.80), PL-07, PL-15 (0.935);
  pocket PL-06 (1.00), PL-08 (0.95), PL-10, PL-11, PL-14 (1.10); the 1.80 entrance PL-09; plus PL-16 (0.899, `door?`).
  4 corridor doors outside the suite (S2): PL-19 (1.80), PL-20 (0.85), PL-21 and PL-22 (1.00).
- **Scored passage (1):** PL-05, 2.00 m under the dashed head, foyer / living area, on y -112.8994 (M7).
- **Optional (25):** the folding cupboard door PL-04 (O5); the glass-screen doors PL-12, PL-13, PL-17 (O1); the open
  side PL-18 (O3); the two riser doors cut by the crop PL-23, PL-24 at their family width 1.80 (O2); 18 curtain-wall
  facets (O4).

## How (scripts in `work_labeller3/`, all on `prims.pkl`; outputs beside them)

1. `l3_01`: every insert and every arc of door size. Door swings are only on the door layers and two on layer 0
   (the bedroom-2 shower door; the wardrobe's cabinet doors). The rest are beds and furniture.
2. `l3_02`: the wall solid is the union of the 180 solid-fill loops on `A-WALL`, `A-WALL-PATT` and `S-COLS`. From each
   end of every loop at least 40 mm thick, the script marches along the wall's axis to the next material. That gave 112
   gaps and 90 open ends. I judged every one: the openings were kept, and room crossings, pocket-slot mouths, frame
   notches, slivers and bay-wedge artefacts were rejected (header `rejected`).
3. `l3_03`: every door-layer item, clustered by place. All 23 clusters sit at a kept gap or at the glass screen.
4. `l3_04`: every line on layer 0, `I-DIMS`, `A-DETL`, `A-FLOR`, `A-WALL` (lines) and the shower glass that is not on
   the fill boundary. Every wall has its fill; nothing is drawn as a wall without one. This step found the glass
   screen, the folding door, the shower door, the panel at PL-16, the head over PL-05 and the lines across openings.
5. `l3_05`: the 18 curtain-wall panes, each marched along its glass line to the wall at both ends. The outer facets
   are 0.807 / 1.656 m, which takes in the 50 mm mullion boxes. The middle facets are 1.417 / 3.517 m, ending where the
   corner wedges start.
6. `l3_06`: a check of every entry. No fill lies between any a and b, and wall material lies just beyond each end
   where it should.

No picture was opened, and nothing was rendered. I opened no detector output and nothing in
`blind_run_pres3/output_first_mapping/` (THE SEAL), and I ran no detector. I opened no other labeller's file.

## Where I was least sure

1. **PL-16 (L3-13), its kind.** The gap is plain (0.899 m), but the only possible leaf is a 1.00 x 0.03 m panel on
   `I-DIMS`. It lies in the plane of the 87 mm cavity, drawn half across the gap. Beside it is a 0.54 m centre line
   with a small hook, drawn together with the panel (consecutive handles). There is no swing, frame or arrow. I read
   it as a sliding door, kind `door?`. It is scored either way (S3). The line is x 171.3498, the double wall's centre
   and the panel's line. The east thin wall's centre, x 171.4435, gives the same ends.
2. **PL-04 (L3-18).** A real leaf in a gap between `A-WALL` walls, but it closes a cupboard only 0.40 m deep, so it is
   optional by O5. The line is the cupboard front, y -114.4744, which is also the corridor wall's north face.
3. **PL-18 (L3-22)**, the open side that is the only way into bedroom 2 (1.235 m), is optional by O3. As a room
   opening it would be scored.
4. **PL-12 / PL-13.** The screen's lines run on through both doors, so there is no gap in the glass. They are
   measured by the leaf, hinge to closed tip (M3). The WC-compartment door could be argued to be a room door.
5. **PL-05's line.** The walls on either side have centre lines 0.10 m apart. I took the middle of the head (M7). The
   ends are 2.000 m on any of the three lines.
6. **PL-06's south end.** The stubs at y -112.7994 leave a 0.15 m frame notch, so a finder that measures to the foyer
   wall (y -112.8994) gets 1.10 m, not 1.00 m. That is at the edge of the width tolerance.
7. **PL-21 / PL-22.** My march missed them, because their jamb pieces are nearly square. I added them from the fills
   and the door blocks, and the gaps are whole inside the drawing.
8. **PL-01's width.** 0.775 m between the fills, or 0.800 m between the frame's outer edges (M2 takes the fill).

## Against the description

My ends and widths agree with the description's section 8 on all 24 places. The facets are given on the glass line,
with the ends at the wall faces. I found two small things the description does not say:

- The layer-0 arrow at y -114.034 points from the off-room label `POWDER ROOM` into the powder room.
- The open cabinet door of the wardrobe niche reaches 0.12 m into PL-18.

Neither changes a decision.
