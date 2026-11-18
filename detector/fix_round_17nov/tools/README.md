# The door finder's gate tools (second fix round, step OD)

The tools that measure door finder 2 (`openings_v2.py`, "v2") against the first door finder (`detector/openings.py`,
"v1"), as the round's design asks (`app/docs/doors/DESIGN.md`, DR-7.1 to DR-7.5). Every figure they print is a
**development figure**: the eight floors are the floors the rules were shaped on. Never report one as the held-out result
(DR-7.9).

They are written to be copied unchanged into `detector/fix_round_<date>/tools/`: every path is an argument (or
`OPENINGS_DATA`, which the tools set from `--data` for the detectors' cache reader); nothing names a scratch folder.

| File | What it is |
|---|---|
| `prepare_data.py` | makes the data folder: the eight floors' caches, the mappings (the suite's three role sets), the keys, the scorer copy, `gate_inputs.json` |
| `run_gate.py` | the gate (DR-7.2, DR-7.3): v1 against v2, records at 1 mm, scores and bounds, extras rows, speed, interface |
| `synthetic.py` | the synthetic gate set (DR-7.4): 19 hand-made floors, each with its expected result |
| `stress.py` | order / placement / noise stress (DR-7.5), merged and per rule, in worker processes, within a time budget |
| `sweep.py` | every constant in v2's `RULE_CONSTANTS` x 0.5, 0.8, 0.95, 1.05, 1.2, 1.5: the margins report |
| `gatelib.py` | the shared code (detector loading, the in-process run, the 1 mm compare, scoring, extras checks, transforms) |
| `gate_exceptions.json` | DR-7.3's written list of accepted changes, each with its rule(s) |
| `test_stub/` | a stand-in with v2's interface on top of v1, with deliberate breaks, to prove the tools (not a detector) |

## Running

System Python 3.14 with shapely, numpy and ezdxf (the detector's `tools/prims.py` imports ezdxf), always with `-B`, and
`PYTHONIOENCODING=utf-8`. Run from any folder outside the project. Each script has `--help`.

Each detector file is loaded **by path as its own module object**, with the `geomkit.py` and `tools/prims.py` beside it;
the plain names `geomkit` and `prims` are taken out of `sys.modules` again after each load, so v1 and v2 never share them
in one process. v2 never imports `openings`.

### 1. `prepare_data.py` (once; about 1 s, or about 10 s more when the suite's cache is rebuilt)

```
python -B prepare_data.py --out DATA --detector <project>/detector \
    --ref <shared reference>/proj/detector --ref-manifest <shared reference>/manifest.json \
    --suite-cache <a suite prims.pkl made earlier>          (or --suite-dxf <app reader plan.dxf> [--suite-dxf-sha1 47faf6f7])
    --owner-settings <project>/app/data/projects/presidential-suite-layout/builds/20261112T005702-ee1ed2/settings.json \
    --roles-py <project>/app/services/builder/walkthrough_builder/roles.py  [--declared <declared mapping>] [--force]
```

It reads only. It writes `DATA/<name>/prims.pkl` (sukhumvit, presidential, bank1, bank2, l29, l30 copied from the
reference and checked against its manifest; suite_revit copied or rebuilt with the detector's own `tools/prims.py`),
`DATA/mappings/` (the six older mappings; `suite_revit_first_run.json` as it is; `suite_revit_declared.json` = the
first-run mapping plus `"wallsWithFurniture": ["0"]`, the content OD drops as `detector/mappings/suite_revit.json`;
`suite_revit_owner.json` = the owner's build settings' layer roles turned into detector roles by the app's own
`roles.detector_layers`, so layer 0 is `other` and is read as context), the three keys, `score.py` (unchanged) and
`gate_inputs.json` (the nine runs, the five groups, every file's sha1 and source).

### 2. `run_gate.py` (about 1 min for v1 against v1, 1.3 min for a v2 with every check, on a quiet laptop; 2-4 min busy)

```
python -B run_gate.py --v1 <project>/detector/openings.py --v2 <...>/openings_v2.py --data DATA --out OUT
       [--rules abcdef] [--exceptions FILE] [--bounds design|baseline|off|FILE] [--repeat 3] [--retime 3] [--runs NAME,...]
       [--no-script-check] [--no-input-checks] [--no-interface]
```

Runs v1 and v2 in process on the nine runs (six older drawings = seven floors; the suite under its first-run mapping,
declared, and the owner's roles), as the detector's own `run()` does (area tags, units, dedupe, `Floor`,
`detect_floor(fl, furniture_layers=...)` when the detector takes it, `finish`, then `extras()`). Checks, each a line in
`gate.txt`:

- **interface**: DR-2.8's entry points; `SLOW_FLOOR` 60 and `FRAME_ROWS_MAX` 3000; the frame-rows warning, run on a tiny
  floor with the limit set to 0, must match the app's regex (`build/detect.py:25-26`) and v1's text; `RULES` defaults to
  `abcdef`; `RULE_CONSTANTS` names module-level numbers; `extras` exists; no import of `openings`; `geomkit.py` and
  `tools/prims.py` beside v2 are byte copies of v1's; input checks raise `ValueError`, not `SystemExit` (an unknown
  role, an area without a bbox, unknown units in `run()`, a declared layer that is not wall-role in `run()`).
- **records**: every record, v1 against v2, in every field at 1 mm (numbers within 0.001; text, true/false and null
  exactly). Identical records pair first (a changed id alone is reported as *renumbered*, apart from the changes);
  the rest pair by place as `score.py` matches (centre within max(0.30, 0.30 w), same wall direction); what is left is
  *removed* or *added*; a pair that differs in the evidence text only is *evidence only*. Every change must be covered by
  an accepted entry of the exceptions list whose rule is on.
- **scores** (`score.py` on each group: older, tower, suite x 3) and **bounds**: `design` = DR-7.3's table, applied when all six
  rules are on (older >= 139/143 with <= 7 extras; tower 54/54, <= 4; suite first-run >= 15/16, <= 6; declared >= 15/16,
  <= 1; owner >= 7/16, <= 2); `baseline` = v1's own figures exactly (to prove the tools). With any bounds on, v1 must
  reproduce its baseline (older 139/143 x 8, tower 54/54 x 6, suite 7/16 x 8, declared 7/16 x 8, owner 5/16 x 2), or
  the inputs are wrong.
- **extras**: rows per floor by kind and role and by `why`; every row checked against DR-2.8's table (fields, kinds,
  roles, `why` values, null hinge/closed/open for leaves and chains, span and `across`, bbox at least 1.5 m each way and
  holding `at`); `furnitureItems` is `[]` where nothing is declared; `extras()` is pure (a second call gives the same,
  and `finish()` after it the same records); the `no-gap` chain search lists SR-03 on the suite and nothing on the other
  floors (DR-2.3, C1-9), or is reported absent.
- **speed**: v2 at most 1.5 x v1 per drawing: the two detectors run back to back (`Floor` + `detect_floor` + `finish`,
  garbage collected before each, `extras()` timed apart), and the drawing's ratio is the median of the v2 / v1 ratios
  of those pairs: `--repeat` pairs, and `--retime` more for a drawing within 15 % of the bound or over it. On a busy
  machine a sub-second drawing's single times swing by half; the paired median stays within a few per cent (checked:
  the stand-in that sleeps as long as it detects reads 1.95-2.1 x, the stand-in without a break 0.86-1.07 x, both on
  two drawings while an 8-worker stress run was going). The
  fastest times per floor and drawing are listed too.
- **script mode**: v2's `run()` on each mapping writes the same openings as the in-process run, and a `floors` block
  with every floor (these files, in `OUT/script/`, are what OD drops as `detector/output_v2/`).
- **determinism**: the `--repeat` runs of each detector give the same records.

Writes `gate.json`, `gate.txt`, the records (`v1/`, `v2/`, with the score reports), v2's extras rows, logs. Exit 0 on
pass, 1 on fail.

**The exceptions list** (`gate_exceptions.json`): `{"exceptions": [{id, rule | rules, floor, run | runs, at: [x, y], tol,
change: [removed | added | changed | evidenceOnly], kind?, fields?, status?, note}]}`. An entry covers a change on its
floor (and run) of an allowed type, of an allowed kind, with a record centre within `tol` of `at`, changed fields within
`fields` (when given), and is active only while one of its rules is on (`--rules` turns the others off). `"status":
"pending"` lists an entry for the auditors (DR-7.6) without letting it cover anything. Today's list holds DR-7.3's
changes: rule (f)'s three passages (ground-030, L29-020, L30-028); the suite's scored changes under the first-run and
declared mappings (SR-01, 02, 04, 11 by (a); SR-06 and SR-10 widened by (a); SR-15, 16 by (a)/(b) with v1's recess
passages 016/017 in front of them by (f); SR-08 by (d)) and under the owner's roles (SR-15, 16); with (e) the five
furniture passages, the optional bay window (4 cm) and one hinge side (SR-19). The gate run of 17 Nov (step OD's gate,
`gate/GATE.md`) took out four entries the design does not name: rule (d)'s evidence-only entries at the three tower key
passages (DR-2.4: rule d is true there "with no other change"; no change used them) and the pending SR-07 entry (rule a
narrowed one leaf of SR-07 under the owner's roles; v2 no longer makes that change).

### 3. `synthetic.py` (a few seconds)

```
python -B synthetic.py --v1 <project>/detector/openings.py --v2 <...>/openings_v2.py --out OUT [--only NAME,...] [--show] [--list]
```

| Scene | Expected |
|---|---|
| `cubicles`, `closet`, `pocket-beyond`: C1's three scenes (C1-1) | as v1 (the pocket's wall beyond stays) |
| `wipeout`: a door block over an untrimmed wall 1.6 x the door long | as v1 |
| `fills-nonwall`: wall fills on a layer with no role | as v1 |
| `fills-nonwall-declared`: the same, the wall layer declared (door frames anchor it, DR-2.5) | as v1 |
| `unit-door-0`, `-17`, `-45`: SR-15 cropped, not turned / turned 17 and 45 degrees | found by (b) with (a) off |
| `ottoman`: a dashed outline over 85 % of a doorless gap | no head (as v1) |
| `ottoman-92`: the same over 92 % (between D1's 0.90 and the design's 0.95) | no head (as v1) |
| `dashed-head`: the same gap with both faces run on dashed (control) | passage (d) |
| `d16`: parallel stacked panels (as D16) | not read, as v1 |
| `bifold`: four panels in a W zigzag in a clean 2.0 m gap | folding |
| `pocket-core-lines`: SR-01 (core lines across, the leaf parked) | found (1.10 m pocket door) |
| `hinged-lines-across`: SR-10 (face lines across) | found at the opening's 0.80 m (v1 0.70 from the swing) |
| `pier`: a 0.30 m pier between two such doors | both found; the pier stays |
| `pocket-wall-leaf`: a pocket wall holding its leaf | stays (as v1) |
| `leaf-shut`: a sliding leaf drawn shut behind carried-across lines | as v1 (documented, DR-2.7) |

"As v1" means every record equal at 1 mm in every field. A `found` check also prints v1's reading beside v2's. Writes
`synthetic.json` / `synthetic.txt`; exit 0 only if every scene passes.

### 4. `stress.py` (the whole plan: 20.5 min for the stand-in on a busy laptop with 8 workers; budget 45 min)

```
python -B stress.py --v1 <project>/detector/openings.py --v2 <...>/openings_v2.py --data DATA --out OUT
       [--rules abcdef] [--budget-min 45] [--workers 8] [--runs NAME,...] [--per-rule-set reduced|full|none] [--only ID,...]
```

The variants (DR-7.5): item order (5 seeds); layer-role order (3); moved 100 km and 5,000 km; turned 17, 45, 90, 301
degrees; mirrored; coincidence-preserving jitter of 1 nm, 1 um, 1 mm (5 seeds each); independent 1 mm jitter (5 seeds);
units m and cm; every LINE cut in two (reported only, not blocking). Each variant transforms each drawing's cache (or its
mapping) once in a worker; both detectors run on it; records are mapped back into the drawing's frame and compared with
the same detector's untransformed run. An opening moves when no record of the variant has its kind and both ends within
1 cm (3 cm under jitter and cut lines, as the 28 Oct round counted), or its subtype, hinge end or swing side changes. **Pass**: everywhere v2 moves, v1 moves too
(same run and floor, within 0.5 m). v2 runs merged on every variant, and each rule alone (the others off) on the
reduced set (order-1, layers-1, move-100km, move-5000km, turn-17, -45, -90, -301, mirror, cjit-1um-1, cjit-1mm-1,
ijit-1mm-1, units-cm). The table also gives each variant's scores (records mapped back, so the keys apply).

**Time.** The untransformed runs go first and give each drawing's cost and the parallelism reached; the plan is cut in a
fixed order until the estimate fits 92 % of `--budget-min`, and is re-estimated as tasks finish (the measured rate),
cutting further if needed; tasks a cut would remove run last. `stress.txt` and `stress.json` name both detector files
with their sha1. The cuts, in order: coincidence-preserving jitter 5 -> 3
seeds; independent jitter 5 -> 3 seeds; item order 5 -> 3 seeds; per-rule set without move-5000km, turn-90, units-cm;
coincidence-preserving jitter 3 -> 2 seeds; layer-role order 3 -> 2 seeds; per-rule set without cjit-1um-1, mirror.
`stress.txt` lists every cut made and any task not run. Exit 0 when every blocking variant passes, merged and per rule.

### 5. `sweep.py` (2.7 min for the stand-in's 3 constants; v2's 45 constants x 6 factors = 271 runs of the nine mappings, estimated 25-35 min here)

```
python -B sweep.py --v2 <...>/openings_v2.py --data DATA --out OUT [--factors 0.5,0.8,0.95,1.05,1.2,1.5]
       [--rules abcdef] [--only NAME,...] [--runs NAME,...] [--workers 8] [--budget-min 45]
```

Reads the names from v2's `RULE_CONSTANTS`. For each constant and factor, v2's source with that one module-level
assignment replaced (so constants derived from it at import follow) is loaded by path and run on all nine runs; its
records are compared with v2's unchanged run at 1 mm and the groups are scored. `sweep.txt` gives, per constant, the
records that change at each factor (`*` when a score or extras count moves) and the quiet range (the factors next to 1
with no change). Information, not pass or fail; exit 2 only when some run could not be made.

## Proving the tools (17 Nov; a 10-core laptop, partly shared with the v2 implementer's runs)

Development figures only. The stand-in needs `GATE_STUB_V1=<project>/detector/openings.py` in the environment (it loads
v1 by path); its breaks are switched on with `GATE_STUB_BREAK`.

| Run | What it printed | Time |
|---|---|---|
| `run_gate.py` v1 against v1, `--bounds baseline --no-interface --no-script-check` | PASS. All ten floor runs identical (no change, no renumbering). v1 = "v2": older 139/143 x 8, tower 54/54 x 6, suite first-run 7/16 x 8, declared 7/16 x 8 (v1 ignores the declaration), owner 5/16 x 2 | 58 s |
| `run_gate.py` v1 against `test_stub` (no break), `--bounds baseline` | PASS, every interface and input check included | 76 s |
| `run_gate.py` v1 against `test_stub`, `GATE_STUB_BREAK=records,rows,slow` | FAIL (6 checks): 24 changes not on the list; older 135/143, tower 52/54, owner extras 1; 99 row problems; 1.7-2.1 x slower | 235 s |
| `synthetic.py` v1 against v1, and against `test_stub` | 11 of 19 (the 'as v1' scenes pass; the 8 that need a rule fail, as they must) | 1 s |
| `stress.py` v1 against `test_stub` (no break), whole plan, budget 45 | PASS, no cut | 20.5 min (busy machine) |
| `stress.py` v1 against `test_stub`, whole plan, `--budget-min 8` | PASS; all seven cuts made up front (24 variants, per-rule set 8), nothing left unrun | 7.6 min |
| `stress.py` v1 against `test_stub`, `GATE_STUB_BREAK=unstable`, 7 variants | FAIL: v2 merged and rule b alone lose a door on every floor moved 100 km / 5,000 km, where v1 does not; rules a, c-f clean | 4.7 min |
| `sweep.py` on `test_stub` | `STUB_UNUSED`, `STUB_FAR` flat; `STUB_MIN_PASSAGE` quiet x0.5-x1.05, 5 records change at x1.2, 12 at x1.5 | 2.7 min |

Positive controls (scratch, not in this folder): the design run's what-if rules wrapped in the same interface give
the gate's design bounds exactly (older 139/143 x 7, tower 54/54 x 4, suite 15/16 x 6, declared 15/16 x 1, owner 7/16 x 2)
with every change on the list but SR-07's (pending); 16 of 19 scenes (it fails `unit-door-17`, `unit-door-45`: its rule b
uses the axis box, C1-7; and `ottoman-92`: its head share is D1's 0.90); per-rule stress fails rule b alone at 17 and 45
degrees while the merged run hides it, as C1-7 says.

The implementer's v2 of 17 Nov (work in progress, sha1 8fcd535ef059), for information: `run_gate.py` meets every bound
and check but one change not on the list (SR-07's leaf under the owner's roles, rule a, pending audit), 76 s;
`synthetic.py` 19 of 19; `stress.py` whole plan 11.9 min, no cut, FAIL: v2 moves where v1 does not at SR-07's leaf
(owner's roles: item order seed 5, 5,000 km, 90 degrees, 1 nm and 1 um jitter), at the optional bay window (declared,
1 mm jitter: 0.29 m) and loses SR-02 (declared, independent 1 mm jitter, seed 5); `sweep.py --only
HEAD_SHARE,RECESS_DEPTH,CROP_TOL` 1.3 min (HEAD_SHARE quiet x0.95-x1.05, RECESS_DEPTH quiet x0.8-x1.2, CROP_TOL flat).
