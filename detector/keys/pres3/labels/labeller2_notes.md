# Labeller 2: notes on `labeller2.json` (Pres-3.dwg, cache `pres3`)

Made on 24 Nov 2026, working alone, pictures first. The method: I read `description.md`, `spec.json`, `drawing.json`
and `pictures/INDEX.md`, then went over the two overviews, all 18 tiles, the five busy-area close-ups and the place
close-ups I needed. I noted every leaf, swing, slide arrow, folding panel, glass door, head, open wall end and break in a
wall fill. Then I confirmed each one in the drawing cache: the vertices of the `A-WALL` fill loops (`work_labeller2/loops.py`),
every item in a box (`../scripts/q.py`), and the curtain-wall facets with `work_labeller2/facets.py`. Last, I drew every
entry on the plan (`work_labeller2/marks_*.png`) to check that nothing is left unmarked.

I did not open any other labeller's file, any detector output or anything in `blind_run_pres3/output_first_mapping/`,
and I ran no detector. Floor tag `pres3`; coordinates in drawing metres; a and b follow `spec.json` M1 to M7.

## Counts

| | door | passage | window | total |
|---|---|---|---|---|
| **Scored** | **16** | **1** | 0 | **17** |
| Optional | 6 | 1 | 18 | 25 |
| All | 22 | 2 | 18 | 42 |

- **Scored doors (16):** 3 hinged blocks (PL-01 0.775, PL-02, PL-03), 2 exploded hinged doors (PL-07, PL-15, 0.935 each),
  the 1.80 m entrance double door (PL-09), 5 pocket doors (PL-06 1.00 and PL-08 0.95 at the ends of the 0.5 m TV wall,
  PL-10, PL-11 and PL-14 at 1.10), the bathroom entrance of bedroom 2 (PL-16, 0.899, read as a sliding door), and 4
  corridor doors outside the suite (PL-19 1.80, PL-20 0.85, PL-21 and PL-22 1.00).
- **Scored passage (1):** PL-05, the 2.0 m doorless opening with a dashed head between the foyer and the living area.
- **Optional (25):** the 3 glass doors (PL-12 WC compartment, PL-13 master shower, PL-17 bedroom 2 shower; 0.70 each), the
  2.0 m folding door of the 0.40 m foyer cupboard (PL-04), the 2 riser double doors cut by the crop (PL-23 and PL-24, 1.80
  nominal), the open side of the lobby of bedroom 2 (PL-18, 1.235) and 18 curtain-wall facets (0.807 / 1.417 / 0.807 m on
  the north bays, 1.656 / 3.517 / 1.656 m on the west bay).

My list has the same 42 places as the description's candidate list. I decided each place myself. I also checked three
things the pictures showed that the description does not list, and set them aside: a break in the facade lining at
x 157.28-157.43 (the facade wall's fill runs on), a 10 mm break in the east wall's inner lining line near y -113.21 (the
fill runs on), and a closed layer-0 box behind the master WC and shower (a duct or ledge). The layer-0 arrow drawn across
the powder room wall only points to the room from its off-room name.

## Where I was least sure

1. **PL-16 (L2-13), door or passage.** The only possible leaf is a 1.00 x 0.03 m panel on `I-DIMS`, with no swing, frame or
   arrow. I read it as a surface sliding door drawn half open, sliding north along the wardrobe niche, for four reasons:
   it is the size of a leaf, it is 0.10 m longer than the 0.899 m gap, it lies on the opening's line, and a short
   centre line and three small hidden lines were drawn with it (the next handles). It is scored either way (S3), and the
   ends are the same in both readings.
2. **PL-04 (L2-21), the cupboard's folding door.** It is optional under O5. It is two bi-fold pairs of 1.0 m that meet
   in the middle, and I listed it as one 2.0 m opening, because it is one wall gap.
3. **PL-18 (L2-24), the open side** of the lobby into bedroom 2. It could also be read as no opening at all.
4. **PL-05 (L2-12)'s line.** I put it at y -112.8994, the centre of the 0.20 m band the head covers (M7). The two walls
   that meet there have centre lines 0.05 m to either side.
5. **Widths at the limits.** PL-01 is 0.775 between the fills, and its frames' outer edges are 0.800 apart (M2). PL-23 and
   PL-24 keep the nominal 1.80 (M4), although only 1.092 m of each is drawn.
6. **PL-12, the WC compartment's glass door.** It is optional with the shower doors (O1). If glass-screen doors were
   scored, three more entries would count.

## Files

- `labeller2.json`: the list (openings, glass walls, uncertain points, rejected places, method).
- `work_labeller2/loops.py`, `facets.py`: the measurements.
- `work_labeller2/make_list.py`: builds the list.
- `work_labeller2/mark.py`: draws the check pictures `marks_overview.png`, `marks_west.png` and `marks_east.png`.

To rebuild (Git Bash, from `work_labeller2`, `OPENINGS_DATA` as in `../../drawing.json`): run `python -B make_list.py`,
then `python -B mark.py`.
