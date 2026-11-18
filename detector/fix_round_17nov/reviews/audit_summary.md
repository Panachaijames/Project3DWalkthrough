# The blind audit of door finder 2 (DR-7.6): the outcome

18 Nov 2026, step OD. Every figure here is a development figure: the places lie on the drawings the rules were shaped
on. None of it is the held-out result; the next held-out test is a sixth drawing (DR-7.9).

## In short

- **Nothing must change before drop 2. Drop 2 is drop 1:** `openings_v2.py` sha1 `71f71477fed1`
  (`71f71477fed110ee2be89ee94e5f164c49dae7f9`), the file already in `detector/`.
- **The three passages door finder 2 removes are not openings, say both auditors:** Sukhumvit ground-030 (P06),
  tower L29-020 (P16) and L30-028 (P14). DR-7.6's rule (a "real" verdict from both auditors on a removed passage
  changes the rule) does not fire. No auditor called any of the three real, and no verdict was split.
- **All 21 entries of the gate's written list are accepted** by two auditors each: 11 by this audit and 10 by the
  10 Nov blind audit of the same drawing.
- **The two auditors agree on all 17 places.** At the 10 places they call an opening, they give the same kind and the
  same ends to the centimetre. They call the other 7 not an opening. No verdict was "cannot tell".

## How it was done

Two auditors judged 17 places, P01 to P17, in shuffled order (seed 1118), from the drawings alone. Each place was a box
on one floor with one neutral question: is there a door, a window or a doorless opening running lengthwise through the
box? Five places also asked how the door is hinged. The auditors were not told that any finder exists. Which place is
which was kept in a secret map they could not open.

`analyze_audit.py` set each verdict beside the records of door finder 1 (v1) and door finder 2 (v2) at the place, and
beside the key's opening, using `score.py`'s matching rules. It does what the 10 Nov audit's script did. It first checked
30 files against the sha1s recorded when the places were made: both finders, the gate's 14 record files, the written
list, the three keys, the five drawing caches and the auditors' five copies. All 30 were unchanged.

## Place by place

| Place | What it is (secret) | Both auditors say | Against v1, v2 and the key |
|---|---|---|---|
| P06 | ground-030, 0.80 m passage v2 removes (rule f) | not an opening (0.7, 0.7): the mouth of a planter recess, a window at its back | **v2 right** |
| P16 | L29-020, 2.45 m passage v2 removes (rule f) | not an opening (0.85, 0.8): a recess mouth in front of the double fire door | **v2 right** |
| P14 | L30-028, 2.45 m passage v2 removes (rule f) | not an opening (0.85, 0.8): the same on level 30 | **v2 right** |
| P02 | control GW-10, the gym's open side, 3.30 m (rule f keeps it, window 1.10 m behind) | doorless opening 3.30 m (0.5, 0.6) | as the key, v1 and v2 (ends within 2 mm) |
| P01 | control L29W-06, Door-Opening, 0.90 m (rule d true, no change) | doorless opening 0.90 m (0.9, 0.85) | as the key, v1 and v2 (1 mm) |
| P03 | control L30W-05, the same on level 30 | doorless opening 0.90 m (0.9, 0.85) | as the key, v1 and v2 (1 mm) |
| P05 | control O5, presidential, 1.10 m (door D4 1.20 m behind) | doorless opening 1.10 m (0.8, 0.8) | as the key, v1 and v2 (2 mm) |
| P17 | Sukhumvit R-06, facade gap in front of the spa glazing | not an opening (0.7, 0.7) | as the key; neither finder reports it |
| P13 | Sukhumvit upper U-P10, a wash-niche mouth | not an opening (0.6, 0.6) | as the key; neither finder reports it |
| P10 | presidential R5, an alcove mouth in front of door D4 | not an opening (0.75, 0.75) | as the key; neither finder reports it |
| P12 | tower printer notch in a wall | not an opening (0.85, 0.8) | as the key; neither finder reports it |
| P04 | SR-06 (v1 0.70 m, v2 0.75 m) | door 0.75 m, hinged at the west end, opens south (0.92, 0.95) | **v2's width** (ends 4 mm off; v1's 49 mm); hinge as both |
| P08 | SR-10 (v1 0.70 m, v2 0.80 m) | door 0.80 m, hinged at the north end, opens east (0.92, 0.95) | **v2's width** (2 mm off). v1's 0.70 m is the leaf: the scorer calls it not right, as the gate did. Hinge as both |
| P09 | SR-15, the cut unit door (v1: a 1.175 m passage in front of it) | door 1.00 m, hinged at the east end, opens south (0.93, 0.95) | **v2's door**, hinge end and side (4 mm) |
| P11 | SR-16, as SR-15 | door 1.00 m, hinged at the west end, opens south (0.93, 0.95) | **v2's door**, hinge end and side (4 mm) |
| P07 | the bay facet SR-34 (v2's line moves 4 cm, layer 0 declared) | window 0.71 m between the mullion faces, on the glass line (0.85, 0.85) | **v2's line is the nearer:** its ends lie 0.208 m off, v1's 0.249 m; wall 0.10 m (v2 0.097, v1 0.181) |
| P15 | SR-19, the glass door whose hinge "flips" (layer 0 declared) | door 0.70 m, hinged at the south end, opens west (0.85, 0.85) | **as v1 and v2 both:** the flip relabels a and b, the door is the same |

The numbers in brackets are the two auditors' confidences.

## The gate's written list (DR-7.3): 21 of 21 accepted

- **By this audit (11):**
  - f-ground-030, f-L29-020, f-L30-028 (both: not an opening);
  - a-SR-06, a-SR-10 (both: v2's width, hinge as v2 reads it);
  - ab-SR-15, ab-SR-16 (both: v2's door with v2's hinge end and side);
  - ab-SR-15-owner, ab-SR-16-owner (under the owner's roles v2's record is the same door, so the same verdicts hold);
  - e-bay-window (both: v2's line is the nearer);
  - e-hinge-SR-19 (both: the hinge end and side v2 reads, which v1 reads too).
- **By the 10 Nov blind audit of the same drawing (10).** Both 10 Nov auditors checked the same places, which the script
  matched by key id or detection id:
  - a-SR-01, 02, 04, 11 (door 1.10 m, the key's kind and width);
  - d-SR-08 (doorless opening 1.975 m);
  - e-extra-003, 005, 011, 012, 014 (not an opening).

  The 10 Nov verdicts on v1's passages 016 and 017 in front of the unit doors (both: not an opening) settle the other
  half of ab-SR-15 and ab-SR-16, the passages that rule (f) removes there.

## Noticed, nothing to change

- **The bay facet (P07).** Both finders put the window line about 0.2 m from the glass line that the auditors and the
  key read: v2's middle is 0.20 m off it and v1's 0.24 m. The opening is optional in the key and is not scored. The
  line comes from v1's bay branch, which reads it off the wall solid's section; rule (e) changes that solid as
  designed, and that change is the 4 cm. No rule of this round is at fault.
- **The auditors' independence.** Both say they opened nothing that the instructions forbid. Their session showed only
  the project's git status and the memory titles: file names and one-line notes, with no opening lists. Their ends
  agree to the centimetre because both read the same cache coordinates. Their wall thicknesses, confidences and reasons
  differ, so neither copied the other: at P04 the walls are 0.10 m and 0.14 m, at P15 0.10 m and 0.01 m.

## Files

Beside this summary, in step OD's audit folder (`%TEMP%\wt-od\audit`) and in the record's `reviews/`:

- **`audit_result.json`:** every place with both verdicts, set against v1, v2 and the key. It also holds the gate
  entries, the 10 Nov verdicts used, the 30 checks and the outcome.
- **`analyze_audit.py`:** the script that made `audit_result.json`. It reads only, and a second run gave the same file
  byte for byte. The command in step OD, from `wt-od`:
  `python -B audit/analyze_audit.py --v1 <project>/detector/openings.py --v2 v2/openings_v2.py --gate gate --data data --exceptions tools/gate_exceptions.json --ten-nov <project>/detector/keys/suite_revit/audit`.
- **What the auditors saw:** `places.json` and both verdict files. Also the instructions, `INSTRUCTIONS.md` in the audit
  folder or `audit_INSTRUCTIONS.md` in the record. The pictures `places/P01.png` to `P17.png` and the cache copies are
  only in the audit folder.
- **The secret map:** `secret_map.json`. In step OD it is in `wt-od\audit_secret`; in the record it is beside this file.
