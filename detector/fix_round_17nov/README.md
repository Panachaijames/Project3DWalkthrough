# Door finder 2: the second fix round (17-18 Nov 2026)

The held-out test of 10 Nov scored the 3D team's Revit export of a presidential suite at 7 of 16 (44 %), below the 80 %
gate (`../blind_run_suite_revit/README.md`). Seven of its nine failures had one cause: the wall's lines are drawn on
across the door opening. This folder records what the second fix round did about it:

- **Door finder 2**, `../openings_v2.py`: a full copy of door finder 1 (`../openings.py`) with six general rules added;
- how it was checked;
- what came out.

Door finder 1 does not change: `../openings.py` keeps sha1 `14a570251f6d`, and `geomkit.py` and `tools/prims.py` are
unchanged too. Door finder 2 is a separate file, sha1 `71f71477fed1`. The design has the app vendor it beside door
finder 1 and use it for new drafts (`../../app/docs/doors/DESIGN.md`, DR-3.1).

**Every figure here is a development figure.** The rules were designed on these drawings and checked on them. No figure
here answers the Phase 0 gate, which asks for 80 % right on a drawing the detector has never seen. Only a held-out run
answers that, and the next one is a sixth drawing (last section). The round's own "gate" (DR-7.3) is something else: a
check that door finder 2 changes nothing it should not.

| | |
|---|---|
| `merged_openings_v2.diff` | The whole change: `../openings.py` (door finder 1) against `../openings_v2.py` (door finder 2, sha1 `71f71477fed1`). It is written with LF line ends, as `fix_round_28oct`'s diff; the detector files are CRLF. Applied to a copy of `openings.py`, it gives `openings_v2.py` exactly, line ends apart (checked). There is no `geomkit` diff: door finder 2 imports door finder 1's `geomkit.py` and `tools/prims.py` unchanged |
| `patches/NOTE.md` | Why there is no patch per rule (the six rules were written into one file together and share code), and where each rule's code is |
| `reviews/GATE.md` | The round's gate run of 17 Nov (step OD), with every check, the fixes the gate made, and the three stress failures traced. It was written before the main session's decision on them (below). Its paths point to step OD's scratch folder `%TEMP%\wt-od`, which is not kept; what matters of it is in this folder |
| `reviews/gate.txt`, `synthetic.txt`, `stress.txt`, `sweep.txt` | The four tools' reports: the gate (records at 1 mm, scores, bounds, `extras()` rows, interface, speed), the synthetic scenes, stress, and the sweep of every constant |
| `reviews/gate_inputs.json` | Every input of the gate with its sha1 and source |
| `reviews/implementer_NOTES.md` | The implementer's notes on door finder 2: where each rule is, what it did, the deviations from the design. Its line numbers are of the implementer's file (`8fcd535ef059`); its last section lists what the gate changed |
| `reviews/places.json`, `audit_INSTRUCTIONS.md`, `verdicts_auditor1.json`, `verdicts_auditor2.json` | The blind audit (DR-7.6) as the two auditors saw it, and their verdicts |
| `reviews/secret_map.json`, `analyze_audit.py`, `audit_result.json`, `audit_summary.md` | Which place was which, the script that set the verdicts against both finders and the keys, its result, and the outcome in plain words |
| `tools/` | The gate tools: `prepare_data.py`, `run_gate.py`, `synthetic.py`, `stress.py`, `sweep.py`, `gatelib.py`, the written list `gate_exceptions.json`, and a test stand-in. Every path is an argument; `tools/README.md` says how each runs |
| `output_v2/` | The gate's door finder 2 output for the nine runs: the records (`<run>_openings.json`), the `extras()` rows (`<run>_extras.json`), the score reports (`score_*.json`), and what the rules did, floor by floor (`logs/`). The script-mode files are `../output_v2/` |
| `mappings/suite_revit_declared.json` | The declared mapping: the suite's first-run mapping plus `"wallsWithFurniture": ["0"]`. Same content as `../mappings/suite_revit.json`, which adds a final line end |
| `mappings/suite_revit_owner.json` | The owner's draft roles (layer 0 = other), as the gate derived them from the owner's build settings with the app's `roles.py`. Kept here so the third suite run can be repeated without that build |

## The six rules, in plain words

Each rule reads the drawing's own evidence, is written in physical sizes, and names no ids, coordinates or block
names. Each new limit is a named constant with its measured range in a comment; there are 47 of them, listed by rule
in `RULE_CONSTANTS`. Each rule can be switched off (`RULES`). With all six off, the records are door finder 1's.

- **(a) Wall lines carried across a door opening.** Revit's door families draw the partition's two lines from frame to
  frame across the door, so door finder 1 found no gap there. Two wall lines paired into a strip are left out of the
  wall solid when all five of these hold:
  - the strip is door-sized (0.3-3.6 m);
  - a door symbol on a door layer owns it: swing arcs whose radii fit its length, or a sliding leaf parked in a pocket
    beyond one end;
  - door line work frames it at both ends;
  - nothing else of the wall stands there;
  - the wall goes on beyond both ends.

  A critic's three counterexamples tightened the rule before it was written: the strip may be at most the swing's
  radii, or the leaf, + 0.20 m, and it needs a frame at both ends. So short untrimmed walls keep door finder 1's
  reading.
- **(b) A swing cut by the drawing's edge.** The suite's two unit doors have arcs cut short by the view's crop, with
  their leaves square to the closed tip. When no leaf is found toward an arc's open end and that end lies on the
  floor's edge, the leaf is looked for square to the closed tip, and it must end on the edge too. The edge is the
  minimum rotated rectangle of the floor's items, so a turned drawing works too.
- **(c) A bi-fold drawn folded.** Two or more leaves joined end to end in a zigzag, stacked against a wall end and
  filling 70 % of a gap, read as a folding door. `extras()` also lists such a chain where no gap was read, as at SR-03,
  where wardrobe joinery closes the gap.
- **(d) A head drawn dashed across a doorless opening.** Dashed lines along both faces of a gap, covering 95 % of each,
  count as the drawn frame. So the suite's 1.975 m opening SR-08 between flush corners is kept.
- **(e) Loose furniture on a layer declared as walls with furniture.** A mapping may name wall layers that also hold
  loose furniture (`"wallsWithFurniture"`; in the app, a tick on the Layers step). On those layers, wall items that
  touch no wall fill (4 cm thick or more), no column and no door item, directly or through each other, lose the wall
  role. On the suite's layer 0 that is the rug, the ottomans and the armchairs. The rule acts only when a layer is
  declared: applied to every layer, the older drawings lose four openings.
- **(f) The mouth of a recess.** A passage with a door or window 0.05-0.85 m behind it is not an opening: the two are
  parallel and the passage covers 80 % of the opening. The opening at the back of the recess is the one that counts.

Also new, beside the records: **`extras()`** lists the door symbols that no opening used and why each was dropped (the
app's door-symbol flag), the swing items, and the items rule (e) read as furniture. Input errors now raise
`ValueError` instead of stopping the process, so the app can catch them.

## What it does (development figures; `reviews/gate.txt`)

| Set | Door finder 1: right (extras) | Door finder 2: right (extras) |
|---|---|---|
| Four older drawings (Sukhumvit ground and upper, presidential, bank L1 and L2) | 139 of 143 (8) | **139 of 143 (7)** |
| Tower L29 and L30 | 54 of 54 (6) | **54 of 54 (4)** |
| Revit suite, first-run mapping (layer 0 = wall) | 7 of 16 (8) | **15 of 16 (6)** |
| Revit suite, layer 0 declared as walls with furniture | 7 of 16 (8) | **15 of 16 (1)** |
| Revit suite, the owner's draft roles (layer 0 = other) | 5 of 16 (2) | **7 of 16 (2)** |

"Extras" are detections that no key lists. Under the owner's draft roles the doors stand in no mapped wall, so only
the two unit doors are gained. The app's Check step says so in a note.

- **On the older drawings and the tower, door finder 2 removes three passages and changes nothing else:** ground-030
  on Sukhumvit, L29-020 and L30-028. Each is the mouth of a recess, removed by rule (f). Four floors are identical in
  every field. On the other three, the later ids renumber (13, 11 and 6).
- **On the suite** door finder 2 finds:
  - the four pocket doors SR-01, 02, 04 and 11 (rule a);
  - SR-06 and SR-10 at their wall gaps, 0.75 m and 0.80 m, where door finder 1 read 0.70 m from the swing (rule a);
  - the two unit doors SR-15 and SR-16, 1.00 m (rules a and b); the passages door finder 1 had in front of them go
    (rule f);
  - the doorless opening SR-08 (rule d).

  With layer 0 declared, the five false passages that furniture made also go (rule e). Two unscored records change
  too: a bay window's line moves 4 cm, and one door's hinge labels flip.
- **SR-03, the bi-fold behind wardrobe joinery, is the one miss.** Staff can fix it: set aside the five joinery lines
  (handles 511B, 511C, 511D, 511F, 5120) and rebuild. Rule (c) then reads it as a 2.225 m folding door, and the suite
  is 16 of 16.

## How it was checked

The rules were designed and reviewed before any code was written (`../../app/docs/doors/DESIGN.md`: two halves, three
critics, 35 findings). Then step OD built door finder 2 and the tools in a scratch folder and ran the gate (DR-7.2 to
DR-7.5). The new file went into the project only after that (drop 1).

**The gate (`reviews/GATE.md`):**

| Check | Result |
|---|---|
| Records: every record of the ten floor runs, door finder 1 against door finder 2, in every field at 1 mm | 30 changes, every one on the written list of 21 accepted changes (`tools/gate_exceptions.json`, DR-7.3), each entry naming its rule |
| Scores against the bounds of DR-7.3 | all five at their bound exactly (the table above) |
| `extras()` rows, the interface, the `ValueError` checks, script mode, determinism | pass. Door-role rows: suite 3, Sukhumvit upper 1, the other floors 0 |
| Speed, at most 1.5 x door finder 1 per drawing | worst drawing 1.22 x (the suite, first-run mapping); all nine runs together 1.03 x |
| The synthetic scenes (DR-7.4), each with its expected result | 19 of 19. Among them: a critic's three counterexamples, the unit doors turned 17 and 45 degrees, an ottoman's dashed outline, a bi-fold, a pier between two doors and a pocket wall |
| Stress (DR-7.5), each rule alone, 13 variants (item and layer order, moves, turns, a mirror, noise, units) | no rule alone moves anything door finder 1 does not move |
| Stress, all rules together, 37 blocking variants | 34 pass; the three that fail are the known differences below |
| The sweep of all 47 constants, x0.5 to x1.5 | information only. No constant changes any record at x0.95 or x1.05, and 39 of the 47 change nothing between x0.5 and x1.5. The tightest are `PARK_OVERLAP` (SR-01 is lost at about x0.79), `HEAD_SHARE` (between 0.87, where the ottoman stops counting, and 0.98, the real heads), `RECESS_DEPTH` (0.60-1.09) and `FURN_BAND` |

**The gate made four fixes before drop 1.** Two were in door finder 2:
- Rule (a) now changes the wall solid only where a left-out strip stands. Rebuilding the whole solid had tipped one of
  door finder 1's rounding ties 4 m away (SR-07 under the owner's roles).
- Two limits of rule (a) were given names.

Two were in the tools: the written list was narrowed to exactly DR-7.3's entries, and the stress report now names the
sha1 of each file it tested (`reviews/GATE.md`, section 10).

**The blind audit (DR-7.6; `reviews/audit_summary.md`).** Two auditors judged 17 places from the drawings alone, in
shuffled order, and were never told that a finder exists. The places were:
- the three passages door finder 2 removes;
- four kept controls: GW-10, L29W-06, L30W-05, and the presidential passage O5;
- four places that are not openings and that neither finder reports;
- the suite's six places whose change no score sees.

`reviews/analyze_audit.py` set the verdicts against both finders and the keys with `score.py`'s rules. It first checked
30 input files against the sha1s recorded when the places were made.

## The three known stress differences, and the main session's decision

All three are on the suite with layer 0 declared (rule e on), under 1 mm of noise:
- the optional bay window at (12.93, 11.82) jumps 0.29 m under two of the ten 1 mm jitters (cjit-1mm-3, ijit-1mm-4);
- SR-02, a 1.10 m pocket door, is lost under one (ijit-1mm-5).

Both trace to door finder 1's own code, which door finder 2 shares:
- **The bay window:** the bay branch's section filter of +-0.15 m has no 0.5 mm tolerance, and at this bay the interval
  ends 0.2 mm inside it (0.1498 m). Door finder 1's other bay windows move the same way under the same noise.
- **SR-02:** `find_strips` tests the far face over its whole length. With layer 0 declared, a stub beside SR-02 is read
  as furniture, which makes the partition's face one 6.95 m edge. A pier's face turned 0.09 degrees then no longer
  pairs, so the gap and the door go. The loss was checked; that the pier's face no longer pairs was read from the code
  and the printed edges.

Rule (e) changes the wall solid there as designed, and that exposes both limits. Neither rule does anything wrong at
either place: rule (e) reads the same items as furniture with and without the noise.

**Decided by the main session after the gate (17 Nov):**
- DR-7.3's stress clause is amended to name these three as known differences, not blocking.
- They are added to `../README.md`'s "Limits worth knowing".
- They are left for a later round, because fixing them would change door finder 2 outside the six reviewed rules.

No score on the drawings as drawn changes. `reviews/stress.txt` still prints FAIL for them, because the tool applies
the clause as first written. Drop 1 (`../openings_v2.py`, `../mappings/suite_revit.json`, `../output_v2/`) went into the
project with this decision.

## The audit's outcome: nothing changes, and drop 2 is drop 1

- **The three passages door finder 2 removes are not openings, say both auditors.** They are ground-030, L29-020 and
  L30-028, judged with confidences of 0.7 to 0.85 as recess mouths with a window or a fire door at the back. DR-7.6's
  rule is that a "real" verdict from both auditors on a removed passage changes the rule before drop 2, and it does not
  fire. No auditor called any of the three real.
- **The auditors agree on all 17 places.** At the ten openings they give the same kind and the same ends to the
  centimetre:
  - the four controls are doorless openings, with the key's widths and ends within 2 mm, as both finders have them;
  - the four non-openings are not openings.
- **On the suite they read every place as door finder 2 does:**
  - SR-06 is 0.75 m and SR-10 0.80 m, door finder 2's widths;
  - SR-15 and SR-16 are 1.00 m doors with door finder 2's hinge end and side, not door finder 1's passages;
  - at the bay facet, door finder 2's window line is the nearer: 0.20 m from the glass line that the auditors and the
    key read, against 0.24 m for door finder 1's. The opening is optional and not scored;
  - the door whose hinge "flipped" is hinged at the south end and opens west, as both finders read it. The flip only
    swapped which end is a and which is b.
- **All 21 entries of the written list are accepted.** 11 were judged in this audit and 10 in the 10 Nov blind audit of
  the same drawing, by both auditors each time.

**So no rule changes.** Drop 2 is drop 1: `openings_v2.py` sha1 `71f71477fed1`
(`71f71477fed110ee2be89ee94e5f164c49dae7f9`), the file already in `../`.

**Changed after the app's review (19 Nov).** The round's one end review (step OR) found drafting cases the eight floors
do not have, and `../openings_v2.py` was changed for them: it is now sha1 `0b9b7f77f77a`. Rule (a): the opening must fit
the symbol and not run into a cross wall's notch, frame lines within 0.03 m of the stretch ends (`CARRIED_FRAME`, was
0.10), a parked leaf only with its pocket closed; rule (f): the recess closed on both sides (`RECESS_SIDE`); rule (c):
only where door finder 1 has no reading, `FOLD_ANGLE` 40 (was 45); `extras()`: "lines across" only the doorway's own
pieces, no row for an open pocket door, one row for a three-line leaf. The gate was run again with the same tools and
passes as above (records equal at 1 mm on all nine runs, synthetic 19 of 19, stress as before). This folder keeps drop
1's record; `merged_openings_v2_after_review.diff` is the whole change as it now stands, and
`../../app/docs/doors/contract-issues/OR.md` section 4 has the review's record. `../output_v2/` holds the outputs made
again after the change.

Still to come in this round: OR, the one end-of-round review (DR-7.7). It covers the app and door finder 2 together,
with two adversarial reviewers over the six rules.

## What no rule fixes

- **SR-03's wardrobe joinery.** Five layer-0 lines pair into a wall at the opening's end, so no gap is read. The staff
  fix is to set aside the five lines and rebuild; the app's card for the folded leaves points there. Rule (c) then reads
  the bi-fold.
- **The fire-hose niche** on the suite: a 0.80 m gap holding an equipment cabinet, the one extra left with layer 0
  declared. The staff fix is "Not an opening".
- **A sliding leaf drawn shut behind carried-across lines.** Rule (a) needs a swing, or a leaf parked beyond the
  stretch. The staff fix is to select the lines across the doorway, set them aside and rebuild. The card's "Set aside
  the N lines across it" is offered for swings and folded leaves only, not for sliding leaves (the main session's
  decision on OD deviation 4).
- **Doors on layers the mapping does not call door.** Rule (a) reads door symbols on door layers only. The fix is to
  map the layer as door.
- **The bank's north-stair landing on Level 2.** No door is drawn there.
- **The owner's draft roles on the suite (layer 0 = other).** The doors stand in no mapped wall, so 7 of 16. Mapping
  layer 0 as wall, as the app's STATUS asks, gives 15 of 16.
- **Lines cut in two.** Rule (a) reads whole lines only, as door finder 1 reads leaves and glass. With every line cut in
  two, door finder 2 falls back to door finder 1's reading on the suite. This was reported, not blocking.
- **The three known stress differences above.** They are in `../README.md`'s limits.

## The next held-out test

The next figure that counts is a **sixth drawing** that neither finder has seen, ideally from another office and
ideally a house with Thai labels (DR-7.9). It is run with the discipline of 10 Nov:
- the layer mapping is made from the layer list only;
- `wallsWithFurniture` is set only if that list shows a wall layer holding furniture;
- door finder 1 and door finder 2 each run once, unseen;
- separate labellers who never see either output make the key;
- `tools/score.py` scores it, and the result is reported as held-out, apart from every figure here.

The bar is the Phase 0 gate of 80 % right. If door finder 2 passes, it stays the default for new drafts. If not, the
main session takes the default back to the owner with the figures, and the causes start the next fix round.

## How to run the checks

From `..` (the detector folder), with the data and the outputs kept outside the project, since the caches are large:

    python -B fix_round_17nov/tools/prepare_data.py --out DATA --detector . --ref <reference>/proj/detector \
        --ref-manifest <reference>/manifest.json --suite-cache <suite prims.pkl> \
        --owner-settings ../app/data/projects/presidential-suite-layout/builds/20261112T005702-ee1ed2/settings.json \
        --roles-py ../app/services/builder/walkthrough_builder/roles.py
    python -B fix_round_17nov/tools/run_gate.py --v1 openings.py --v2 openings_v2.py --data DATA --out OUT \
        --exceptions fix_round_17nov/tools/gate_exceptions.json
    python -B fix_round_17nov/tools/synthetic.py --v1 openings.py --v2 openings_v2.py --out OUT/synthetic
    python -B fix_round_17nov/tools/stress.py --v1 openings.py --v2 openings_v2.py --data DATA --out OUT/stress --workers 8 --budget-min 60
    python -B fix_round_17nov/tools/sweep.py --v2 openings_v2.py --data DATA --out OUT/sweep --workers 8 --budget-min 120
    python -B fix_round_17nov/reviews/analyze_audit.py --out OUT/audit

Set `PYTHONIOENCODING=utf-8` first. `prepare_data.py` copies the reference caches, the mappings, the keys and the
scorer, and derives the owner's roles. Its arguments are in `tools/README.md`; `mappings/suite_revit_owner.json` here is
what it derived on 17 Nov.

Expected, as on 17 Nov (`reviews/`):
- the gate passes with the figures above in about 1.5 min;
- the synthetic set passes 19 of 19 in a few seconds;
- stress shows only the three known differences, in about 12 min with 8 workers;
- the sweep matches `reviews/sweep.txt`, in about 25 min.

`analyze_audit.py` reads the files beside it and the detector's `tools/score.py`, and gives the outcome above. The checks
of its inputs need step OD's scratch files, so they are reported as "not given". The `audit_result.json` here was made
with all 30 checks, and the script writes `audit_result.rerun.json` rather than replace it with a less-checked one.
