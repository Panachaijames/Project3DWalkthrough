# Contract issues and notes: OI, the integration and the one full run of the door finder's second round (18 Nov 2026)

Written only by step OI (docs/doors/DESIGN.md DR-6.2). OI put the round's parts together, added the tests and figures
that are its own, ran the whole batch **once** (DRA-23), and wrote `docs/doors/GAPS.md` and the owner's section of
`docs/STATUS.md`. Nothing was committed, pushed or deployed. Every run set `WT_TMP`, `WALKTHROUGH_DATA_DIR` and
`WALKTHROUGH_CACHE_DIR` inside `%TEMP%\wt-oi`, on OI's ports 5775 (web, harness) and 8775 (API); the owner's 5710 / 8710,
`app/data`, `dist/` and the default cache were never touched. One run at a time on the machine; Edge one at a time
through `tools/edge-lock.mjs`. The scripts and logs are in `%TEMP%\wt-oi` (`phase-*.sh`, `e2e.sh`, `logs\summary.txt`,
`PROGRESS.md`).

**Drop 2 = drop 1.** OD's audit changed no rule (`detector/fix_round_17nov/README.md`), so drop 2 is the file O0
vendored: `detector/openings_v2.py` and `walkthrough_builder/vendor/openings_v2.py` both have sha1 `71f71477fed1`
(checked at OI's start), and `vendor/VENDOR.json` already names it. Nothing was copied.

## 1. What OI built or changed, file by file

| File | What | Why |
|---|---|---|
| `services/builder/tests/test_o_doors_golden.py` (new, marked `acceptance`, provisional until the sixth drawing) | The five drawings built with door finder 2 from `fixtures/upload/settings/*-doors.json` (the bank, the house, the old suite, the tower, the Revit suite with layer 0 declared), written by U4's writer with the moment fixed: the sha1 of `model.json`, `stages.json`, `topview.png`, the Max script and the furniture CSV, and per floor the rooms golden's row (rooms, named, plate0, holes and their m², climbable stairs) plus the round's columns (closings, door-symbol cards check / info, symbols listed, loose-furniture items, stair notes). Each build again in two child processes with different `PYTHONHASHSEED` values must give the same bytes and rows, and the pinned ones. `WT_RECORD_DOORS_GOLDEN=1` writes the figures to `<WT_TMP>/doors-golden.json`. The PINS note explains every file and row that moved against the rooms golden (GAPS.md 4.2) | DR-5 "Provisional goldens", DR-6.2 |
| `services/api/tests/test_o2_builder.py` (new) | `test_bank_new_draft_v2`: the bank's two DWGs as a new project through the API and the real worker. The draft's own options are `NEW_RULES` + `NEW_FINDER`; `bank.json` with them is exactly `bank-doors.json`; the result says `doorFinder: 'v2'`; the model is `BANK_NEW_RULE_SHA1`; the overlay has one stair note (L2, info) and no door-symbol card; the saved version keeps `openings: 'v2'` in its recipe. Marked `builder` and `rooms_worker` with the module's `RUN_WITHOUT_THE_FLAG = False`, so it runs only with `WT_INTEGRATION=1` (deselected otherwise: a plain run skips nothing) | DR-5 "The bank built with the draft's own options" |
| `tools/rooms/acceptance/upload-uf/cases/edit_a12.py`, `upload-ur/cases/edit_a12.py` (kept identical) | The edit also writes `openings: 'v1'` beside the old rules | DR-5's table (OI's row): a new draft now gets door finder 2, and "the earlier way" is `OLD_RULES` + `OLD_FINDER` (DR-3.1.3); only then do the two A-12 cases rebuild their 9 Nov stamps (DRA-4) |
| `tools/rooms/acceptance/rooms/ra13.py` | `reuploadFixesEqual` compares the API's fixes with the sent ones with the round's defaults filled in (`addedOpenings: []`, a room fix's `of: null`), as `test_upload_scaffold.py`'s `with_doors_defaults` does. And, during the run (fix 1, section 3), RA-13 builds its house with `house-doors.json` instead of `house-rooms.json` | O2.md 4.2: without the defaults the record read False although nothing was lost. Fix 1: section 3 |
| `tests/e2e/rooms.spec.ts`, point 3 (the set-up of "a project saved before this milestone") | The earlier-way build spreads `OLD_RULES` and `OLD_FINDER`; the recipe made to look older also loses `openings`; the next draft is checked for `NEW_RULES` and `NEW_FINDER` | O4.md 5's request, made because it keeps the test's words true at no risk: the reference building builds the same with both finders (O4's probe) and DR-3.1.2's row "a saved version with no rooms keys" is O2's `test_who_gets_v2` |
| `docs/doors/GAPS.md` (new) | Every count DRA-8 and DRA-18 name, the three suite role sets with both finders, the three known stress differences, what staff still fix by hand | DR-6.2 |
| `docs/STATUS.md` | "Added on 18 Nov: the door finder's second round", for the owner | the brief |
| this note | | |

No guard was edited: `test_r_old_rule.py`, `old-rule.sha1.json`, the walk-parity golden, `test_r_rooms_golden.py`,
`test_u3_detect.py` (the v1 oracle), `BANK_NEW_RULE_SHA1` in both files, `test_contracts.py`, `test_r_tracer.py`,
`test_r_fixtures.py`, `rooms-testids.test.ts`, `upload-contracts-copy.test.ts` and the reference checks are as they were.

## 2. The one full run (18 Nov 2026)

Before it started there was no stray `__pycache__` under `app/services` (outside the venvs). Each line is one command;
"min" is its wall time. Logs: `%TEMP%\wt-oi\logs\<part>.txt`.

### Phase A: versions, types, unit, builder (11:34 - 12:10)

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| versions | `npm run check:pins` | ok: every installed version equals the frozen list | 0 | 0.1 |
| types | `npm run typecheck` (the five tsconfigs) | 0 errors | 0 | 0.7 |
| unit | `npm run test:unit` (viewer and web) | **1281 passed** in 105 files (box-delete batch: 1190) | 0 | 1.1 |
| builder | `npm run test:builder` with `WT_ACCEPTANCE=1`, `WT_INTEGRATION=1`, `WT_RECORD_DOORS_GOLDEN=1` | **1186 passed, 16 failed**, nothing skipped or deselected. The 16 are all `test_o_doors_golden.py`'s pin checks, run before its pins existed: the pins test, the five outputs, the five floor rows, and the five two-process builds, which each failed only at their last line (the pins): the two child processes gave the same bytes and rows as each other and as this process. Every guard passed: the old-rule pins, the rooms golden with its two-process builds, RA-18, the v1 oracle, `test_vendor.py`, `test_contracts.py`, the tracer, `test_r_fixtures.py` | 1 | 21.9 |
| the doors golden, again | `test_o_doors_golden.py` with `WT_ACCEPTANCE=1`, `WT_INTEGRATION=1`, without the recorder, after the recorded figures were copied into PINS | **16 passed** | 0 | 3.8 |
| the counts for GAPS.md | `test_o1_drawings.py` and `test_o1_detect.py::test_door_symbol_flags_per_drawing` with `-s` | **8 passed**; their printed counts are GAPS.md's (equal to O1.md section 6) | 0 | 3.7 |
| the suite under three role sets | OI's probe `%TEMP%\wt-oi\gaps_probe.py` (six whole builds, the API's checks on every output) | ok, no problem in any build; GAPS.md section 4 | 0 | 1.4 |

### Phase B: the API, the client, the builds (12:10 - 12:22)

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| API | `npm run test:api` | **743 passed, 1 deselected** (`test_bank_new_draft_v2`, which runs only with `WT_INTEGRATION=1`) | 0 | 5.3 |
| API, real worker | `WT_INTEGRATION=1 npm run test:api` | **744 passed**; `test_bank_new_draft_v2` 29.6 s; `test_r5_builder.py`'s three (the house's four cases with `HOUSE_OLD_STAMP` through the earlier way that now writes the first finder, the bank's `BANK_NEW_RULE_SHA1`, the reference building) | 0 | 5.6 |
| API description | `npm run gen:api`, twice, each compared byte for byte with a copy of `apps/web/openapi.json` and `src/api/generated/**` taken before | no byte changed (openapi.json and 17 generated files), both times; `check-generated: ok (39 operations)` | 0, 0 | 0.2 |
| additive | `node tools/check-openapi-additive.mjs` | ok against `66b4c06`: 37 old operations and 69 old schemas unchanged, 9 gained optional properties; 722 symbols compared; both pairs of contract copies equal | 0 | 0.1 |
| additive | `... --base 8195ec1` | ok: 39 old operations and 75 old schemas unchanged, 5 gained optional properties (`BuildResultInfo`, `BuildSettings`, `BuilderOptions`, `Fixes`, `RoomFix`); 760 symbols compared | 0 | 0.1 |
| builds | `vite build` of the web app and of the offline template into `%TEMP%\wt-oi\build` (never `dist/`) | ok (the template 817,139 bytes) | 0, 0 | 0.1 |
| seed | `walkthrough_api.seed` into `%TEMP%\wt-oi\e2e\e2e-seed`, then its offline files with this run's template | the five stamps as before: `4b02dc17f286`, `c3a9408304a2`, `f1b95c53eb3d`, `e43270cc0c9b`, `6ab030750886` | 0 | 0.3 |

### Phase C: the acceptance runner (12:22 - 12:52; then two parts again, 12:52 - 13:01)

`node tools/rooms/acceptance/run.mjs --tmp %TEMP%\wt-oi\acc --api-port 8775 --web-port 5775`, with
`WT_OFFLINE_TEMPLATE` = this run's template and `WT_OFFLINE_DIR` = the fresh seed's offline files (stairs.spec's
old-versions check; the box-delete batch's lesson). Every step but three: `suites` and `e2e` are the same commands as
phases A, B and E, and `rooms-golden` the same tests as phase A's builder run with `WT_ACCEPTANCE=1` (the rooms golden
with its two-process builds, RA-18): run once there, not twice. Result `%TEMP%\wt-oi\acc\result.json`, figures
`rooms-result.json`.

| Step | Result | Exit | Min |
|---|---|---|---|
| `acceptance` (the upload milestone's eleven cases, a fresh seed, the real worker) | every saved model has its 9 Nov stamp: the bank both ways `c3a9408304a2`, the house `1c07bfeef580`, the old suite `205e9c2c46e8`, the outlines `2c85c67fe80f`, the tower `91414f408cb2`, `suite-v2` `467d3f8444c0` (an A-12 case: built with `OLD_RULES` and, through `edit_a12.py`, `openings: 'v1'`). A-9: the fixes come back equal, the new lists empty (`addedOpenings` among them), build 3's model is build 2's | 0 | 6.3 |
| `acceptance-a12` | `suite-revit` `1d90d91ef949`, its 9 Nov stamp (the old rules and the first finder written by `edit_a12.py`) | 0 | 0.3 |
| `checks` | A-1 on both bank cases: model `c3a9408304a2`, CSV `b528bb2320ef` (= v2's), top view `f084b556503c` (= v2's), stages equal, the 27 Oct Max script `615d50137bdb` = the prototype's, the openings 24 / 25 = the oracle | 0 | 0.1 |
| `bank-time` | the bank's prepare on a cold cache 69 s | 0 | 1.3 |
| `offline` | the eight saved versions' offline files (the 12 Nov template in `dist/`, read only) | 0 | 0.0 |
| `proto-tests` | first run: hotel 56, boxes, the three Max checks (137, 151, the hotel's) and the detector (54 of 54) pass; **viewers (74 of 75), bank, suite, house-openings and house-furniture failed to load three.js from cdn.jsdelivr.net** (`net::ERR_CACHE_READ_FAILURE`, from their Edge profiles' disk cache; the CDN itself answered 200). Run again alone (`node <acc>\scripts\upload-ur--proto-tests.mjs viewers bank suite house-openings house-furniture`, 6.4 min): **viewers 127, bank 49, suite 37, house-openings 13, house-furniture 29 passed**. So all eleven pass. (The runner's row says 0 whatever its tests say, as RI noted) | 0 | 9.7 + 6.4 |
| `rooms-builds` | the seven new-rule cases (the `-rooms` fixtures, no finder: the first finder) with their stamps as before: bank `a36e15351068` (= `BANK_NEW_RULE_SHA1`), house `8d6e1e32ad6a`, old suite `61be67c32cf0`, tower `2bddcd47e988`, Revit suite `424cc8cabd45`, tower set aside `3ae9ae50f4bd`, suite set aside `ed76d1441480`. RA-13: see fix 1 below (`model3EqualsModel2` false on this run, true after the fix) | 0 | 4.5 |
| `rooms-offline` | seven offline files with this run's template | 0 | 0.0 |
| `rooms-walks` | in Edge: `upload-walk.spec.ts` with RA-6's probes **49 passed**; `stairs.spec.ts` **57 passed** (the old versions' check read the fresh seed's offline files) | 0 | 6.9 |
| `rooms-node` | `climb.test.ts` on the real new-rule models: **9 passed** | 0 | 0.2 |
| `rooms-checks` | `rooms-result.json`; run again after fix 1 | 0 | 0.0 |
| `reference-checks` | `versions.sha1`: 49 unchanged, 0 moved (38 new files: the owner's use of the app, allowed). R0's copy of the 9 Nov store: 148 unchanged, 0 new. This run's acceptance store: 148 unchanged (87 new: its new projects). **`outside.txt`: 79 new files, which this check counts as differences (exit 1)**: they are exactly OD's committed drop (`git diff --diff-filter=A 8195ec1 HEAD` outside `app/` lists 81 files: these 79 and two `README.md`, which the check skips): `detector/fix_round_17nov/**` 61, `detector/output_v2/**` 16, `detector/openings_v2.py`, `detector/mappings/suite_revit.json`. No listed file changed or went away; `__pycache__` folders 2, as at the start. DR-5 names `git status` outside `app/` as this round's check instead (phase F); `outside.txt` is a guard and was not edited | 1 | 0.0 |

### Phase D: the eight old versions walked again (13:01 - 13:03)

The eight 9 Nov versions' offline files made with this run's template from this run's acceptance store, then
`upload-walk.spec.ts` on them (nothing served), then R7's comparison with `docs/rooms/reference/upload-walk-9nov/`:
**48 passed** (1.9 min); **8 of 8 the same as on 9 Nov** (`allSame: true`).

### Phase E: the browser (13:03 - 14:12)

Set up as the box-delete batch's `e2e.sh`, on OI's ports, with this run's template (`WALKTHROUGH_OFFLINE_TEMPLATE`, so the
API's offline download and doors.spec's real arm use it), the fresh seed and its offline files, the walk files of
phases C and D (`WT_UPLOAD_OFFLINE_DIR`: the eight old versions and the seven new-rule ones; `WT_ROOMS_OFFLINE_DIR`: the
seven) and the acceptance store (`WT_UPLOAD_DATA_DIR`). Logs `%TEMP%\wt-oi\e2e\logs\`.

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| the whole e2e run | `npm run test:e2e` (416 tests, the real API, the real worker) | **406 passed, 10 skipped, 0 failed**. The 10 skipped are the mock-only arms, run next: box-delete's fake viewer (2), doors.spec's mock arm (5), rr-web's layout checks (3). Among the 406: doors.spec's real arm (DRA-21: the fill drawing with door finder 2, the card, Add a door here, Rebuild, `L1-A01`, Save, the offline file's doorWalks; 30.7 s); `plan-canvas.spec.ts`'s box test at both pixel ratios (DR-5, O4's update); `rooms.spec.ts`'s three with the real worker, point 3 with OI's change among them; `upload.spec.ts`'s A-7 through every screen with the earlier way (10.1 min) and its hostile and grey-family drawings, now built with door finder 2; `upload-walk.spec.ts` on the fifteen walk files; `stairs.spec.ts` | 0 | 58.6 |
| the viewer harness | `--project=harness` | **76 passed** | 0 | 6.3 |
| box-delete, mock arm | `WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 ... tests/e2e/box-delete.spec.ts` | **2 passed** (4 skipped: the real arm, run above) | 0 | 0.3 |
| doors.spec, mock arm | `WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 ... tests/e2e/doors.spec.ts` (O4.md 6) | **5 passed** (DRA-11 the rules line and the fold; DRA-9 / DRA-10 the door-symbol card; DRA-15 the moved fix's card; DRA-13 the boxes and the bank's tooltip and click); 1 skipped: the real arm, run above | 0 | 2.6 |
| rr-web, mock checks | the same, `tests/e2e/rr-web.spec.ts` | **3 passed** | 0 | 0.8 |

So **every browser check passes: 416 of 416 e2e tests** (406 + 2 + 5 + 3) **and the harness's 76**. No timed check
failed, so none had to be run again.

### Phase F: the references and git (14:12)

| Check | Result |
|---|---|
| `node tools/rooms/reference.mjs versions --check` | ok: 49 listed files unchanged, 0 moved (38 new: allowed, the owner's use of the app) |
| `node tools/rooms/reference.mjs store %TEMP%\wt-r0\acc-9nov --check docs/rooms/reference/acc-9nov.versions.sha1` | ok: 148 unchanged, 0 moved, 0 new |
| `git status --porcelain -- . ":(exclude)app"` (from the project folder) | only `?? .claude/handoff/2026-11-17_1715_293ea9a8.md`, the owner's daily note (OD's files are committed) |
| `__pycache__` / `.pytest_cache` under `app/` outside the venvs and `node_modules` | none |
| `git status` of `app/` | only OI's files (section 1) |
| `dist/` | untouched (`dist/offline-template/viewer-template.html` still the 12 Nov build) |

## 3. What failed in the run, and what was done

1. **The doors golden's sixteen pin checks** in phase A's builder run: run before its pins existed, as the brief's order
   asks (record on the first run, then run again without the recorder). Not a fault: the figures were copied into PINS
   (each move explained in the PINS note) and the file passed alone, 16 of 16.
2. **Five prototype tests** in `proto-tests` could not load three.js from the CDN (`net::ERR_CACHE_READ_FAILURE` in their
   own Edge profiles' cache; the CDN answered 200). Not the round's: nothing they load changed. Run again alone, all
   five passed.
3. **Fix 1, RA-13 (`ra13.py`)**. On the first run `model3EqualsModel2` was false. Cause: RA-13 built its house with
   `house-rooms.json`, which names no finder, so builds 1 and 2 ran the first door finder; the re-upload's draft, made
   from build 2's build (new rules, no finder), gets door finder 2 by DR-3.1.2's table, so build 3 ran door finder 2.
   The two models differ by design, not because a fix was lost (the fixes and their rows were equal). The round's own
   change, so the smallest fix: RA-13 now builds with `house-doors.json`, the same settings with door finder 2, the
   finder a new draft gets, so all three builds use one finder and the re-upload's draft keeps it (DR-3.1.2 "kept").
   Run again alone, on a freshly seeded store of its own (`%TEMP%\wt-oi\acc\r13`): ok, the fixes carried, the fix rows
   equal, **build 3's model is build 2's byte for byte**, both refusals 422, the one fix put in no room unmatched as
   meant. `rooms-checks` was run again so that `rooms-result.json` holds it. The first run's record is kept as
   `out\ra13-first-run`. The figures RA-13 records moved with the finder: plate0 after build 1 is 507.2 / 447.2 m²
   (door finder 2's house; 507.7 / 450.9 before), and 524.1 / 438.9 m² with the fixes (524.7 / 443.1 before).
4. **`reference-checks` exit 1**: the `outside.txt` check counts OD's 79 committed detector files as new (phase C). Not a
   fault and not touched: DR-6.2 lets OD write exactly those files, and DR-5 makes `git status` outside `app/` the
   round's check (phase F).

Nothing else failed. No guard, golden, pin or reference was edited to make anything pass, and no product code was
changed: OI's one fix during the run is in an acceptance tool (`ra13.py`), for the round's own on-purpose change.

**DRA-23, one full run green:** typecheck 0 errors; unit 1281; builder 1201 (the 1185 other tests of the first run, which
also ran the recorder, and the doors golden's 16 once its pins were recorded); API 744 with the real worker; e2e 416 of
416; harness 76; `check:pins` ok.

## 4. The figures (development figures, never the gate)

`docs/doors/GAPS.md` has them all. In short:

* **The Revit suite**: 7 → 15 of its 16 keyed doorways with layer 0 as wall (extras 8 → 6, or 8 → 1 with layer 0
  declared); 16 of 16 once staff set aside SR-03's five joinery lines. The owner's roles (layer 0 other): 5 → 7.
* **Nothing older lost**: the four older drawings 139 of 143 and the tower 54 of 54 with both finders; three passages
  that were never there go (extras 8 → 7, 6 → 4).
* **In the app** (the doors golden): the bank's model is unchanged (`BANK_NEW_RULE_SHA1`) and gains the stair note; the
  old suite does not move; the house moves by FID-2 and rule (f) (the shower a space of its own, the upper slivers
  gone); the tower by rule (f); the Revit suite, declared, by everything (doors 14 → 20, passages 8 → 2, closings 7 → 3,
  single-line flags 42 → 22, 1,634 items read as loose furniture).
* **DRA-8's bars**: all met (GAPS.md 3). **DRA-18**: all met (GAPS.md 4.1).

## 5. What OI did not do, and what comes next

* **The plan row** (DR-6.2 lists it for OI): `walkthrough_app_plan.md` is outside `app/`, which no step writes
  (`app/CLAUDE.md`); DR-8.3 has the main session update the plan, STATUS and the product doc after the round. The
  figures for it: the round's estimate is about 157 h hands-on (142 h without adding doors by hand); agent working time
  is to be measured at the end.
* **OR, the one review** (DR-7.7), including DRA-24 (the Check step timed on the Revit suite and the house).
* **The sixth drawing** (DR-7.9).
* Not committed: the main session commits.

## 6. For OR

* The run's stores and logs stay in `%TEMP%\wt-oi` for the review: the acceptance store `acc\data` (the eight 9 Nov
  versions and the seven new-rule projects), RA-13's store `acc\r13\data`, the e2e seed `e2e\e2e-seed`, the builds'
  outputs `b\pytest\doors-golden0\<drawing>\written\out\` (door finder 2) beside `b\pytest\rooms-golden0\<drawing>\out\`
  (the first finder), and the suite probe `gaps-probe.json`.
* `test_o_doors_golden.py` is the reference to keep in step when a fix touches door finder 2 or the floors rules that
  read it: record with `WT_RECORD_DOORS_GOLDEN=1` (with `WT_ACCEPTANCE=1`) and explain every move in its PINS note, as
  the rooms golden does.
* O2's 3.6 note on the floor box's pad and units changes is still open for OR (old behaviour, not this round's).
