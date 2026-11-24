# Answer key of `Pres-3.dwg` (cache `pres3`): held-out test, step 4 of 7

`pres3.json` is the answer key of the sixth drawing of the door finders' held-out test: a Revit export of a hotel
presidential suite ("PRESIDENTIAL SUITE", "Option 3"), uploaded by the owner on 24 Nov 2026, one plan per file. It was
made from the drawing and three independent lists only, without any detector output, in the format of
`../suite_revit/suite_revit.json`, for `../../tools/score.py`. Every entry carries the floor tag **`pres3`** (see
"Floor tag" below). Coordinates are drawing metres (DXF millimetres / 1000).

## Counts

| | door | passage | window | total |
|---|---|---|---|---|
| **Scored** | **16** | **1** | 0 | **17** |
| Optional (not counted either way) | 6 | 1 | 18 | 25 |
| All entries | 22 | 2 | 18 | 42 |

- **Scored doors (16):** 12 of the suite: 3 hinged door blocks of 0.775-0.80 m (P3-01 to P3-03; P3-03 is the suite's
  service door from the BOH to the corridor), 2 hinged doors drawn exploded, 0.935 m (P3-06, and P3-12, bedroom 2's
  door from the corridor), the 1.80 m double entrance door (P3-08), 5 pocket sliding doors (two drawn exploded at the
  ends of the 0.5 m TV wall, P3-05 1.00 m and P3-07 0.95 m; three blocks of 1.10 m, P3-09 to P3-11), and the 0.899 m way
  into bedroom 2's bathroom (P3-13, read as a sliding door). And 4 corridor doors outside the suite: the riser doors
  P3-14 (D22, 1.80 m) and P3-15 (D06, 0.85 m), the unit doors P3-16 and P3-17 (D01, 1.00 m).
- **Scored passage (1):** P3-04, the 2.0 m doorless opening under a dashed head between the foyer and the living area.
- **Optional (25):** the 2.0 m folding door of the 0.40 m deep foyer cupboard (P3-18), the three glass-screen doors
  (P3-19 WC compartment and P3-20 shower of the master bathroom, P3-21 bedroom 2's shower), the two riser double doors
  cut by the view's crop (P3-22, P3-23, nominal 1.80 m), the open side between the lobby of bedroom 2 and bedroom 2
  (P3-24) and the 18 fixed curtain-wall facets of the six bays (P3-25 to P3-42).
- **No scored window:** as in the fifth drawing, all the facade glazing is curtain wall; there is no window layer and
  no window family.
- These are the counts of each of the three lists, and the counts the spec expected from the description (about 17
  scored and 25 optional, `spec.json` "expected_counts_note").

The scored openings (widths wall end to wall end, frames inside the opening included):

| Id | Place | Kind | Width | Line and ends | What |
|---|---|---|---|---|---|
| P3-01 | PL-01 | door | 0.775 | x 157.3085, y -116.5744 to -115.7994 | hinged (block, leaf 0.70), bar / BOH |
| P3-02 | PL-02 | door | 0.80 | x 157.3085, y -113.7994 to -112.9994 | hinged (block), bar / powder room |
| P3-03 | PL-03 | door | 0.80 | x 161.0585, y -116.5744 to -115.7744 | hinged (block), BOH / corridor, the suite's service door |
| P3-04 | PL-05 | passage | 2.00 | y -112.8994, x 159.0085 to 161.0085 | doorless under a dashed head (`A-DETL`), foyer / living area |
| P3-05 | PL-06 | door | 1.00 | x 161.2585, y -112.7994 to -111.7994 | pocket sliding (exploded, leaf 1.20), living area / master bedroom, south end of the TV wall |
| P3-06 | PL-07 | door | 0.935 | y -112.9494, x 161.6240 to 162.5590 | hinged (exploded, leaf 0.865), foyer / master bedroom |
| P3-07 | PL-08 | door | 0.95 | x 161.2585, y -108.3744 to -107.4244 | pocket sliding (exploded, leaf 1.00), living area / master bedroom, north end of the TV wall |
| P3-08 | PL-09 | door | 1.80 | y -114.5244, x 162.7335 to 164.5335 | double (block), corridor / foyer: the suite's entrance |
| P3-09 | PL-10 | door | 1.10 | x 166.2863, y -112.8494 to -111.7494 | pocket sliding (block D13), master bedroom / walk-in closet |
| P3-10 | PL-11 | door | 1.10 | y -110.2744, x 166.9977 to 168.0977 | pocket sliding (block D13), walk-in closet / master bathroom |
| P3-11 | PL-14 | door | 1.10 | x 170.0085, y -114.0994 to -112.9994 | pocket sliding (block D13), foyer / lobby of bedroom 2 |
| P3-12 | PL-15 | door | 0.935 | y -114.5244, x 170.1710 to 171.1060 | hinged (exploded, leaf 0.865), corridor / lobby of bedroom 2 |
| P3-13 | PL-16 | door | 0.899 | x 171.3498, y -113.4594 to -112.5607 | sliding (a 1.00 x 0.03 m panel on `I-DIMS` read as its leaf), lobby / bathroom of bedroom 2 |
| P3-14 | PL-19 | door | 1.80 | y -114.5244, x 164.7335 to 166.5335 | double service door D22, corridor / riser R1 |
| P3-15 | PL-20 | door | 0.85 | y -116.6244, x 165.6835 to 166.5335 | single service door D06, corridor / riser R2 |
| P3-16 | PL-21 | door | 1.00 | y -116.9244, x 168.6735 to 169.6735 | unit door D01 (leaf and swing cut by the crop), corridor alcove / a neighbouring unit |
| P3-17 | PL-22 | door | 1.00 | y -116.9244, x 170.3435 to 171.3435 | unit door D01, the same, east |

The optional entries:

| Id | Place | Kind | Width | Line and ends | Why optional |
|---|---|---|---|---|---|
| P3-18 | PL-04 | door | 2.00 | y -114.4744, x 159.0085 to 161.0085 | folding door of a cupboard 0.40 m deep (spec O5) |
| P3-19 | PL-12 | door | 0.70 | x 168.3537, y -109.4994 to -108.7994 | glass door of the WC compartment's screen, measured by the leaf (O1, M3) |
| P3-20 | PL-13 | door | 0.70 | x 168.3537, y -108.6994 to -107.9994 | glass door of the master shower's screen, by the leaf (O1, M3) |
| P3-21 | PL-17 | door | 0.70 | y -113.5094, x 171.4935 to 172.1935 | glass door of bedroom 2's shower (O1) |
| P3-22 | PL-23 | door | 1.80 | y -116.6244, x 173.4835 to 175.2835 | riser double door D22 cut by the crop at x 174.5754, nominal width (O2, M4) |
| P3-23 | PL-24 | door | 1.80 | y -114.5244, x 173.4835 to 175.2835 | the same (O2, M4) |
| P3-24 | PL-18 | passage | 1.235 | y -111.0094, x 170.1085 to 171.3435 | open side, lobby of bedroom 2 / bedroom 2 (O3) |
| P3-25 to P3-42 | PL-25 to PL-42 | window | 0.807 / 1.417 / 0.807 (north bays), 1.656 / 3.517 / 1.656 (west bay) | one per straight facet of the six bays | fixed curtain wall (O4, M5) |

`disputes/work/key_marked.png` shows every entry of the key on the plan (scored solid, optional dashed, rejected
places as crosses).

## How the key was made

1. **Inputs** (made in the steps before this one, read here and not changed): `description.md` (it lists 24 candidate
   places and 18 curtain-wall facets with their ends, and 7 places set aside), `drawing.json`, `pictures/`, the key's
   conventions in `spec.json` (set by the describer before the lists were made, before any output was opened and before
   anything was scored), and three lists in `labels/`, each made alone, without the others and without any detector
   output:
   - **labeller 1**, geometry first (a scan from every wall end, every door-size arc, every door-layer item): 42 entries;
   - **labeller 2**, pictures first, then measured from the vertices of the wall fills: 42 entries;
   - **labeller 3**, a geometry-only inventory made without opening any picture (a march along every wall run: 112 gaps
     and 90 open wall ends, each judged): 42 entries, in the format of `../suite_revit/labels/C.json` (its first
     element is a header).
2. **Comparison with the scorer's matching.** `scripts/compare.py` imports `match`, `centre`, `width` and `same_wall`
   from `tools/score.py`: two entries are the same opening when one's centre lies within max(0.30 m, 0.30 x its width)
   of the other's and both lie along the same wall (15 degrees), one to one, nearest first. The three pairings are
   joined into places, and every place is checked on presence in all three lists, one entry per list, kind, optional
   flag, ends (within 5 cm, the rule of `tools/three_way.py`), width (within the scorer's tolerance) and floor tag.
   Every place a list rejected is checked against the other lists' openings too. Result (`disputes/comparison.json`):
   **42 places, 42 agreed, 0 disputes**, and no rejected place lies within the scorer's centre tolerance of another
   list's opening. The agreed openings are in `disputes/agreed.json`; `disputes/disputes.json` holds the empty list of
   disputes. The tower key's tool, run as it is from `detector/`, gives the same:

       python -B tools/three_way.py pres3 keys/pres3/disputes/pres3.json keys/pres3/labels/labeller1.json keys/pres3/labels/labeller2.json --inv keys/pres3/labels/labeller3.json --floor pres3 --box 151.065,-117.776,174.576,-104.699

   with lists 1 and 2 as the two labellers and list 3 as the inventory (the box is the spec's part): **42 accepted, 0
   disputes** (`disputes/pres3.json`, named after the part as in `../suite_revit/disputes/`).
3. **Disputes: none, so nothing was decided** (next section). The notes the comparison printed are listed there.
4. **The key.** `disputes/build_key.py` writes `parts/pres3.json` (the part: openings, glass walls, uncertain points,
   rejected places, method, files, as `../suite_revit/parts/suite_revit.json`) and runs `tools/combine_keys.py
   spec.json pres3.json` as it is. It uses the describer's `spec.json` as written (one part covering the whole plan,
   box x 151.065 to 174.576, y -117.776 to -104.699, floor `pres3`); unlike the fifth key's builder it does not rewrite
   the spec, which also holds the conventions. Each opening keeps labeller 1's record, as `three_way.py` takes the
   first list's, with the key id **P3-nn = L1-nn**, the three lists' ids in `lists` and the description's place id in
   `place`. `agreement` is `all three` for every entry, and `decision` says what was agreed. Nothing was added that no
   list has, nothing was dropped, and no agreed opening was judged again.
5. **Self-check** with `tools/score.py`: the key read as a detection file scores 17 of 17 with 25 of 25 optional
   found; each of the three lists read the same way scores 17 of 17 with 25 of 25 optional found and no extra.
6. **A fourth check of the ends** (`disputes/work/check_ends.py`, printed in `check_ends_output.txt`), against the wall
   fills of the cache: all 17 scored openings have a wall-end face at both ends and wall material 2 cm beyond both,
   with no fill between the ends. 11 pass on their own line; the other 6 pass across the wall's band, because their
   line runs into a pocket slot (P3-05, P3-07, P3-09 to P3-11), a notch that holds a frame (the south end of P3-05,
   the north end of P3-07) or the cavity of the double wall (P3-13). Of the 25 optional entries, 20 pass; the other 5
   end where their conventions say (three glass-screen doors measured by the leaf, two doors cut by the crop). None of
   the 42 entries has fill between its ends. The same script ties every arc of radius 0.28-2.0 m on `A-DOOR`,
   `A-DOOR-HDLN` and layer `0` to the nearest key opening: all 19 door swings (16 on `A-DOOR`, 2 on `A-DOOR-HDLN`,
   bedroom 2's shower door on layer `0`) have their centre within 0.05 m of a key opening. The other two arcs are the
   dashed cabinet doors of the lobby's wardrobe (rejected place R-04); one of them lies 0.08 m from the open side P3-24
   only because the wardrobe stands at its end. The check changed nothing.

## The disputes and how they were decided

**There were none.** The three lists name the same 42 places with the same kinds and the same optional flags. 40 have
exactly the same ends in all three lists, the other two differ by 0.1 mm, and no width differs beyond the scorer's
tolerance. No place that one list rejected is an opening in another. So nothing had to be decided from the drawing,
and no close-up of a dispute was made. What the comparison noted, none of it a dispute:

- **P3-13 (PL-16), its kind.** Lists 1 and 2 wrote `door`; list 3 wrote `door?`, its own mark of doubt. Without the mark
  it is the same kind. That is the rule of `tools/three_way.py` (it strips a trailing `?`), and the fifth key's
  comparison did the same for 22 such marks. All three lists read the 1.00 x 0.03 m panel on `I-DIMS` on the gap's line
  as the leaf of a sliding door. Spec S3 makes the place a door when the labellers read the panel as its leaf and a
  passage when they do not, and scored either way. The scorer does not fail a door read as a passage or the reverse.
  All three named this place first among the ones they were least sure of; it is the first uncertain point below.
- **P3-25 and P3-27, the outer facets of the west bay.** List 3's ends differ from the other two by 0.1 mm (the same
  mullion-box corners, rounded otherwise). The key takes the ends that lists 1 and 2 share. (List 2 gave P3-25's ends
  in the other order; the matching reads them as the same.)
- **Places rejected by one or two lists only** (in the key's `rejected`, which merges the three lists' 41 rejections
  into 20 places). R-14 (a 10 mm break in the east wall's inner lining) and R-16 (a closed layer-0 box behind the
  master WC and shower) are list 2's. R-17 (the closed shaft) is list 1's. R-19 (the notch at the south end of P3-05)
  and R-20 (the mouth of P3-11's pocket slot) are list 3's. R-13 (a break in the north facade's lining) is lists 1 and
  2's, and so is R-18 (the WC elevations and the swing-sized arcs on furniture layers; list 3 says the same in its
  method). Every other rejected place is named by all three. None is an opening in any list, so these are not
  disputes.
- **Glass walls** (not scored). The key takes list 1's five entries. List 2 ends the master bathroom's screen 5 cm
  further north (y -107.3494, the line of the shower's north glass, against y -107.3994, the end of the screen's
  outline) and the bent shower glass 5 mm further west at its south end. List 3, an inventory of openings, lists no
  glass walls. Two of the five entries only mark the extent of the bays (as in the fifth key).

## Why the three lists agree so closely

The fifth drawing's three lists disagreed on 4 of 44 places; these agree on all 42. The reason is mostly how this
round was set up. This time the description listed every candidate place with its ends (PL-01 to PL-42) and the places
set aside (X-1 to X-7), and the spec named the places in its rules. All three labellers read both before they started.
Each still measured the ends itself and says so: list 1 found its places and ends with its own scan from every wall end
and used the candidate list only as a check at the end; list 3 marched every wall run and checked every entry against
the wall fills; list 2 confirmed each place in the vertices of the fills. The fourth check above finds every scored end
on a fill face. So the agreement on ends and widths is checked, not just copied. The weaker side is completeness. A
place the description had missed could have been found only by the lists' own searches (list 1's wall-end scan, list
3's 112 gaps and 90 open ends, list 2's pass over every tile). They found nothing outside the description's list, apart
from the rejected places above. The blind audit (step 6) is the check of completeness.

## Conventions (`spec.json`, set before the lists: the fifth key's, with four added for this drawing, M7, S3, O5 and N6)

- **Measure.** a and b lie on the centre line of the wall that holds the opening, at the faces of the wall ends that
  bound it. The wall ends are where the `A-WALL` fills stop, and the frames inside the opening are included (M1); where
  a door block's frame reaches into the fill, the fill decides (M2, P3-01). A door in a glass screen is measured by its
  leaf, hinge to closed tip (M3). A door cut by the crop keeps its family's width (M4). A curtain-wall facet runs to the
  wall material that bounds it, the 50 x 100 mullion boxes included (M5). An open side lies on the centre line of the
  wall whose end bounds it (M6). New here: a doorless opening under a head lies on the middle of the band the head
  covers (M7, P3-04).
- **Kinds.** door = an opening with a leaf of any kind; passage = a wall gap with no leaf; window = glazing in an
  outside wall, here only the curtain-wall facets (K1). A door drawn as a block and a door drawn exploded count the
  same (K2).
- **Scored.** Every door and doorless opening between the suite's rooms, the entrance and the BOH's service door (S1);
  the doors outside the suite that stand in walls of the drawing with their wall gap whole inside it, the four corridor
  doors (S2); and, new here, the way into bedroom 2's bathroom, whatever its leaf (S3).
- **Optional.** Doors of shower and WC glass screens (O1); doors cut by the crop (O2); open sides of rooms (O3); fixed
  curtain-wall facets (O4); and, new here, the door of a built-in cupboard too shallow to walk into (O5, P3-18).
- **Not openings.** Recesses in front of a door (N1), equipment niches (N2), casework, wardrobe and counter fronts
  (N3), open plan and lines with no wall (N4), things cut by the crop outside the suite (N5), the 87 mm cavity of the
  double wall (N6, new). Lines drawn across an opening do not close it: the opening is where the `A-WALL` fill stops
  (N7).

## Uncertain points (also in the key's `uncertain`)

- **P3-13 (PL-16)** is a door by all three lists, read from a panel on `I-DIMS` (a layer that otherwise holds outlines)
  with no swing, frame, track or arrow. If the panel is not a leaf, the place is a passage with the same ends. It is
  scored either way, and the RIGHT figure does not change; only the count by kind would (doors 15, passages 2).
- **P3-18 (PL-04)**, the cupboard's folding door, is optional. Scored as a room door it adds one (18 scored); read as
  casework it is not an opening at all.
- **The glass-screen doors** P3-19, P3-20 and P3-21 are optional. Scored whatever the room, they add three (20 scored);
  the WC compartment's door is the one most open to being called a room door.
- **Doors outside the suite** (P3-14 to P3-17) are scored, as the fifth key scored the same four doors. If the key is
  meant to cover the suite only, they become optional: 13 scored.
- **P3-22 and P3-23** keep the nominal 1.80 m of their family; only 1.092 m of each is drawn before the crop. Optional
  either way.
- **P3-24 (PL-18)**, the open side, is the only way into bedroom 2. It could be read as a scored passage (18 scored),
  or as no opening at all.
- **Widths at the scorer's limit.** For seven scored doors the clear width between the 50 mm frames is 0.10 m less than
  the key width, exactly the scorer's width tolerance (max(0.10 m, 10 %)): P3-02 and P3-03 (0.80, clear 0.70), P3-15
  (0.85, clear 0.75), P3-06 and P3-12 (0.935, clear 0.835), P3-16 and P3-17 (1.00, clear 0.90). A detection measured
  between the frames passes or fails there on rounding. P3-01 (clear 0.70 for 0.775) and the 1.80 m double doors
  (clear 1.70) pass with room, the 1.10 m pocket doors (clear 1.00, tolerance 0.11) by 1 cm. The frames of the two
  TV-wall pocket doors sit inside the wall ends, so their clear width is the key width.
- **P3-05's south end** is the north face of two stubs on the foyer wall. Between them, a 0.15 m notch holding the
  frame reaches down to the foyer wall. A finder that ends the opening there gets 1.10 m for the key's 1.00 m: at the
  limit.
- **The TV wall is 0.50 m thick.** P3-05 and P3-07 lie on its centre line; on a face line they would be 0.25 m off,
  inside the scorer's centre tolerance of 0.30 m.
- **P3-04's line.** The two walls that meet there are 0.10 m bands offset by 0.10 m. The key takes the middle of the
  head's band; the ends are the same 2.000 m on either wall's line.
- **P3-01** is 0.775 m between the fills and 0.800 m between the frame's outer edges; both pass.
- **The rejected alcove mouths** (R-01, R-02) lie in front of the unit doors P3-16 and P3-17. Their centres are
  0.30001 m from the doors' centres on the corridor wall's centre line (0.35 m on its face), just outside the scorer's
  centre tolerance of 0.30 m. A passage detected at a mouth counts as an extra, and does not stand in for the door
  behind it. (The fifth key had the same two mouths at the same distance.)
- **Curtain-wall bays** are listed per straight facet as optional windows. Other readings: one window per bay, or glass
  wall only (the tower key). None is scored either way.
- **The lists' independence** is weaker than in the fifth key (previous section); the blind audit checks completeness.
- **Floor tag** (next section).

## Floor tag

`tools/prims.py` tags every item of a drawing it has no special case for with the cache name, so all 26,054 items of
this cache carry the area `pres3` (`drawing.json`). `tools/score.py` pairs key and output per floor string, and every
key entry carries `pres3`. The describer read the first-run mapping and found the floor named `pres3` there too
(`drawing.json`, `spec.json`). This step did not open anything in `../../blind_run_pres3/`, the mapping included. If the
output names the floor otherwise, rename the floor in the key, or in the output, before scoring, or every key opening
counts as missed.

## Independence

No detector output of this drawing was opened, listed or summarized in making this key, and nothing in
`../../blind_run_pres3/` was opened at all, so nothing in `output_first_mapping/` either. No detector was run.
`openings.py`, `openings_v2.py`, `geomkit.py` and `tools/` were not changed. Their sha1 was taken at the end of this step
(`openings.py` starts `14a570251f6d`, `openings_v2.py` `0b9b7f77f77a`, as frozen), and git shows no change to any
tracked file. The tools this step used, `tools/score.py` (its matching imported, and run for the self-check),
`tools/three_way.py` and `tools/combine_keys.py`, were run as they are. The three labellers write that they opened no
detector output, ran no detector and did not open each other's files. A search of their scripts finds no reference to
the run's folder or to detector code, only those statements. The inputs here were the three lists, the description and
its pictures, `spec.json`, `drawing.json`, the drawing cache, and, as the pattern, `../suite_revit/`.

## Files

| | |
|---|---|
| `pres3.json` | **The answer key**: 42 openings (17 scored, 25 optional), glass walls, uncertain points, rejected places; made by `tools/combine_keys.py` from `spec.json` |
| `spec.json` | The key's part (one part covering the whole plan, floor `pres3`) and its conventions; written by the describer before the lists, read here and not changed |
| `parts/pres3.json` | The part with its method note (input of `combine_keys.py`) |
| `scripts/compare.py` | The comparison of the three lists with the scorer's matching (writes the three files below) |
| `disputes/comparison.json` | Every place across the three lists with its checks; every rejected place with the nearest opening of each list; the glass walls side by side |
| `disputes/agreed.json`, `disputes/disputes.json` | The 42 agreed openings (list 1's records with the three lists' ids); the disputes (none) |
| `disputes/pres3.json` | What `tools/three_way.py` found: 42 accepted openings, 0 disputes |
| `disputes/build_key.py` | Builds `parts/pres3.json` and the key from the lists and the comparison, and runs the self-check |
| `disputes/work/check_ends.py`, `check_ends_output.txt` | The fourth check of the ends against the wall fills, and the door-size arcs tied to the key |
| `disputes/work/key_marked.png`, `mark_key.py` | The key drawn on the plan |
| `labels/` | The three lists, their notes, and their labellers' scripts and pictures, as made in step 3 |
| `description.md`, `drawing.json`, `layer_roles_from_description.json`, `pictures/`, `scripts/` | The drawing's description, facts, layer roles, pictures and scripts from step 2 |

To rebuild (Git Bash, from `detector/`): `python -B keys/pres3/scripts/compare.py`, then the `three_way.py` command
above, then `python -B keys/pres3/disputes/build_key.py`. The check and the picture need
`OPENINGS_DATA=C:/Users/DWP2/AppData/Local/Temp/wt-h6/data` (the work folder of `drawing.json`):
`python -B keys/pres3/disputes/work/check_ends.py` and `python -B keys/pres3/disputes/work/mark_key.py`.

To score the run against it (step 5, from `detector/`; for each door finder's output file in the run's folder):
`python -B tools/score.py keys/pres3/pres3.json <output file>`.

## After the blind audit (step 7, 24 Nov 2026, 15:19)

The audit changed nothing in the key. Both auditors called the 3 controls and the 4 key openings a finder missed or
read as another kind real, with the key's kind, width and ends, and both rejected the 3 extras; no verdict was split.
In their sweep of the whole plan they listed 32 openings beside the places, all of them in this key. Every scored
opening was named by both. The run's README (`../../blind_run_pres3/README.md`) has the result and the audit in full.

| | |
|---|---|
| `pres3_audited.json` | The audited key: `pres3.json` with an `audit` record added; the same 42 openings |
| `audit/analyze_audit.py`, `audit/audit_result.json` | Applies the audit (the rule of `../suite_revit/audit/analyze_audit.py`) after checking the hashes of the key, both outputs, both finders' code and the cache against the secret map; every place with both verdicts, what the auditors listed beside the places, and the key changes (none) |
| `audit/score_variants.py`, `score_variants_output.txt` | Both finders scored under the other readings of the uncertain points above |
| `audit/INSTRUCTIONS.md`, `places.json`, `places/`, `draw_box.py`, `verdicts_auditor*.json`, `work_auditor*/` | The auditors' brief, the 10 places and their close-ups, the drawing helper, the two verdict files and the auditors' own scripts |
| `audit_secret/` | The script that made the places (seed 2411) and the secret map: where each place came from and what each finder said there |
| `.gitignore` | Keeps the 94 working pictures (about 26 MB) out of git, as `../suite_revit/.gitignore` does; the marked key is kept |

To score against the audited key: `python -B tools/score.py keys/pres3/pres3_audited.json <output file>`.
