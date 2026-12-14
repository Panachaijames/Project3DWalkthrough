# Contract issues and notes: FVI, the integration and the one full run of step FV (14 Dec 2026)

Written only by step FVI (docs/fv/FV-DESIGN.md FV-10, FV-10.2; the owner's way since 16 Nov: one batch, tested once, reviewed
once). FVI remade the shared references, ran the whole batch **once** (13:54 - 16:13 on 14 Dec), and wrote `docs/fv/GAPS.md`,
`docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` (final), the owner's section of `docs/STATUS.md` and this note. **No app code, no other
test and no guard was changed**, and nothing was committed, pushed, stashed or deployed (the owner deploys, always). Every run set
`WT_TMP`, `WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` inside `%TEMP%\wt-fvi` (its subfolders `e`, `acc`, `logs`), on FVI's
ports 5798 (web, harness) and 8798 (API) for every part (as BEI used its own ports; the e2e config's 5711 / 8711 were not needed);
the live site's 5710 / 8710 (served from this working tree), `app/data`, `app/dist` and the default cache were never written, and
nothing was started on them (the live API, process 33332, ran throughout). One run at a time on the machine, Edge one at a time
through `tools/edge-lock.mjs`. The scripts, logs and notes are in `PROJECT\.claude\scratch\fv\fvi\` (`NOTES.md`, `env.sh`,
`p4-setup.sh`, `p5-e2e.sh`, `p5b-rest.sh`, `p6-acceptance.sh`, `p6b-rooms.sh`, `compare-upload-walk.mjs`, `logs\`), adapted from BEI's phases.
Four slips of mine are recorded in section 3 items 9 - 12; none changed a tracked file or left one behind (one made a stray file in `app\`, deleted at once).

**In one line:** every part of step FV ran once; **everything passes but three old checks**: two stale pins (the furniture list is no longer last in the staff panel, `furniture.spec.ts:303`, a designed change; the harness's pre-R1-6 turn, `box-edit.spec.ts:182`) and one small real fault (a console 404 for the placements of a seeded version, `ProjectVersionPage.tsx:157`); the Max parts have not run in 3ds Max; the 9 Nov reference copy is gone (Windows) and its check cannot run.

## 1. What FVI wrote, file by file

| File | What | Why |
|---|---|---|
| `docs/contract-issues/FVI.md` | this note | FV-10 |
| `docs/fv/GAPS.md` (new) | what step FV leaves open: not built on purpose, the 3ds Max side function by function, values set by eye, the open points for the review (from FV0 - FV7 and M1a - M6b), what the run showed | FV-10's FVI row |
| `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` | made final: corrected against the built code (the import squares and centres a model by itself; the `.max` file is named after the `.glb`, plain ASCII, one per piece, already squared up; what each of the three Max parts does, its layers, materials and names; what to try and what to send back; what is not in the script) | FV-10, `app/CLAUDE.md` step FV |
| `docs/STATUS.md` | "Added on 14 Dec: the rest of the first working version (step FV)" at the top, for the owner (what you run, what staff can now do, how to try it, the 3D team's part, what is left, a caution, the checks); the title's date and its "Newest" line | the brief |

No guard, golden, pin or reference was edited: the diff of `git status` for `app/` before the documents was empty, and the only
changes at the end are these four files. No test file was changed, so no pin of FV-9.3 had to be touched.

## 2. The one full run (14 Dec 2026)

Each line is one command; "min" is wall time. Logs: `%TEMP%\wt-fvi\logs\` (copied to `.claude\scratch\fv\fvi\logs\`).

### Phase 0: the references remade (13:54 - 13:58)

Windows had emptied the shared references (`wt-u0\ref\proj\detector\l29` held no `prims.pkl`; the 9 Nov acceptance copy
`wt-r0\acc-9nov` holds no file).

| Part | Command | Result | Min |
|---|---|---|---|
| `WT_REF` | `npm run make:reference -- --out %TEMP%\wt-u0\ref` | first run **13 of 14 checks**: the one FAIL was "prototype folders unchanged ... changed: .claude/scratch/fv/fvi/logs/00-make-reference.txt", my own log file written inside the project while the check listed it (section 3 item 10). Run again with the log outside the project: **14 of 14 ok** (bank model `c3a9408304a2`, stages, CSV, top view and `.ms` = v2's; the DXFs = the 26 Oct conversions; each detector output = `detector/output/`; 1,331 files outside `app/` unchanged) | 1.2 + 1.4 |
| suite cache | `node tools/run-builder-py.mjs tools/rooms/make-suite-cache.py` | ok: `%TEMP%\wt-r0\ref\suite-revit` (dxf sha1 `47faf6f7c281`, 40,683 items); `wt-u0\ref\proj\detector\l29\prims.pkl` exists (3,469,111 bytes) | 0.3 |
| stray `__pycache__` | `find` outside `.venv` and `node_modules` | four, all git-ignored, none deleted: `app/services/api/walkthrough_api/__pycache__` and `.../library/__pycache__` (the steps' API runs, 11 - 14 Dec), `cad_test/src/__pycache__` (19 Oct) and `detector/tools/__pycache__` (27 Oct): the last two are the ones `outside.txt` records as "there" | - |

### Phase A: types, unit, API, builder (13:57 - 14:30)

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| types | `npm run typecheck` (the five tsconfigs) | 0 errors | 0 | 0.7 |
| unit | `npm run test:unit` (viewer and web) | **2214 passed** in 141 files, none skipped (BEI: 1498 in 114) | 0 | 1.2 |
| API | `WT_INTEGRATION=1 npm run test:api` (`WT_TMP` `wt-fvi`, `api-tests` made) | **1770 passed, 1 skipped, 1 xfailed** (BEI: 870 + 1 + 1). Skipped: `test_be_max_send_block.py::test_every_stored_script_takes_the_additions_read_only[acc-9nov]` ("`wt-r0\acc-9nov` has no furnished version here": the emptied copy; the `[app-data]` case ran). Xfailed (strict, designed): `test_be_review.py::test_h3_f7_second_send_after_the_point_was_remade` (waits for the 3ds Max button, step BEM). `test_the_3d_teams_file` (BEA-18) **passes** now: the team's first two real Send files became fixtures on 10 Dec (751ec62) | 0 | 5.8 |
| builder | `WT_INTEGRATION=1 WT_ACCEPTANCE=1 npm run test:builder` | **1254 passed**, 0 failed, none skipped or deselected (BEI: 1211): the old-rule pins, the rooms and doors goldens with their two-process builds, every door undone, the v1 oracle, `test_vendor.py`, `test_u4_maxscript.py`; the FV cases `test_fv_lights.py::test_the_reference_drawings_give_their_measured_fittings[suite-revit]` (L1 = 4 downlights + 2 ceiling lights) and `[tower]` (L29 = 6 floor lamps, L30 none) on the remade caches, and `test_fv_pdf.py::test_dh3_builds_both_floors` and `test_dh3_proposes_its_two_floor_layouts` (the DH3 PDF is on this PC) | 0 | 23.1 |

### Phase 4: the template, the seed, the offline files (14:30)

| Part | Command | Result | Min |
|---|---|---|---|
| template | `npx vite build -c packages/viewer/vite.offline.config.ts --outDir %WT_TMP%\offline-template` | ok, **1,029,920 bytes** (BEI's 872,898; the owner's `dist/` template of 11 Dec 875,237: +18 % with the model layer, scene, light and fittings) | 0.1 |
| seed | `node tools/run-py.mjs -m walkthrough_api.seed --prototypes .. --data %WT_TMP%\e\seed --force` | the five stamps as before: `4b02dc17f286`, `c3a9408304a2`, `f1b95c53eb3d`, `e43270cc0c9b`, `6ab030750886` | 0.1 |
| offline | `node packages/viewer/scripts/make-offline.mjs --data e\seed --template ... --out e\seed-off` | 5 files | 0.0 |

### Phase 6: the acceptance runner (14:31 - 15:09), run before the whole e2e as BEI's phase C (the e2e's `upload-walk` needs its files)

`node tools/rooms/acceptance/run.mjs --tmp %WT_TMP%\acc --api-port 8798 --web-port 5798 --only ...`, with `WT_OFFLINE_TEMPLATE` =
this run's template and `WT_OFFLINE_DIR` = the seed's offline files. `--list` first (15 steps). Every step but `suites`, `e2e`
(the same commands as phases A and 5) and `rooms-golden` (the same tests as the builder run). It ran in **two goes** because of
my slip (section 3 item 9): the first go (14:31 - 14:51) gave `acceptance`, `acceptance-a12`, `checks`, `bank-time`, `offline`
and `proto-tests` their results; its rooms steps failed on a wrong starting store and were run again in the second go
(14:52 - 15:09), which also ran `acceptance` and `acceptance-a12` once more (same results). The rooms steps start from a copy of
the 9 Nov acceptance store, `%TEMP%\wt-r0\acc-9nov`, which Windows had emptied, so `WT_ACC_STORE_FROM` pointed at this run's own
freshly built acceptance store (`%WT_TMP%\acc\acc\data`: the same eight versions). Logs `%WT_TMP%\acc\logs\` (copied to
`.claude\scratch\fv\fvi\logs\acc\`), results `acc\result.json` and `acc\rooms-result.json`.

| Step | Result | Exit | Min |
|---|---|---|---|
| `acceptance` (the upload milestone's cases, the real worker) | nine cases ok (bank re-upload, bank-v3, house, suite, suite-outlines, tower, xx-probe, suite-v2-prep, suite-v2), A-9 ok. The two Revit cases (`suite-revit-prep`: "there is no office 'dwp-revit'"; `suite-revit`: `KeyError 'uploads'`) stop here exactly as in BEI; they are `acceptance-a12`'s. Model stamps = 9 Nov: bank `c3a9408304a2`, house `1c07bfeef580`, old suite `205e9c2c46e8`, outlines `2c85c67fe80f`, tower `91414f408cb2`. **Two moved on purpose**: `suite-revit-v1` `567e213ba806` (9 Nov `1d90d91ef949`) and `presidential-suite-v2` `4cc3e363be1a` (9 Nov `467d3f8444c0`): new drafts now read the light fittings (`options.lights: 'read'`), so the Revit suite's model now has its 6 fittings (`lights`, `lightKinds`: downlight and ceiling light). Proof (`strip_lights.py`): remove those two keys, write with the builder's `jsonfile.dumps` and the bytes are exactly `1d90d91ef949` and `467d3f8444c0` | 0 | 6.8 (first go), 4.5 (second go) |
| `acceptance-a12` | `suite-revit-prep` and `suite-revit` ok (with the office mapping) | 0 | 0.3 |
| `checks` | A-1 on both bank cases: model `c3a9408304a2`; `versionMs.equalsGenerated` false with **471** differing lines = BEI's 471 (the download carries the Send additions B); A-3 / A-4: 8 DWGs and 23 runs validated | 0 | 0.0 |
| `bank-time` | the bank's prepare on a cold cache, 16.9 s (BEI 31 s) | 0 | 0.5 |
| `offline` | the eight saved versions' offline files | 0 | 0.0 |
| `proto-tests` | all eleven pass: viewers 127, bank 49, suite 37, house-openings (13), house-furniture 29, **hotel 56** (BEI's CDN cache failure did not recur), boxes, max-bank 137 checks, max-suite 151, max-hotel, detector 54 of 54 (recall 1.0, precision 0.9, gate 0.80); no FAIL line | 0 | 11.9 |
| `rooms-builds` | the seven new-rule cases, stamps as before: bank `a36e15351068` (= `BANK_NEW_RULE_SHA1`), house `8d6e1e32ad6a`, old suite `61be67c32cf0`, tower `2bddcd47e988`, Revit suite `424cc8cabd45`, tower set aside `3ae9ae50f4bd`, Revit suite set aside `ed76d1441480`; RA-13 ok | 0 | 5.8 |
| `rooms-offline` | seven offline files (this run's template) | 0 | 0.0 |
| `rooms-walks` | in Edge: `upload-walk.spec.ts` with RA-6's probes **49 passed** (94 s); `stairs.spec.ts` **57 passed** (300 s) | 0 | 6.6 |
| `rooms-node` | `climb.test.ts` on the real new-rule models: **9 passed** (the other 26 of the file are left out by the step's `-t "real new-rule"` filter) | 0 | 0.2 |
| `rooms-checks` | bank names 18 of 18, suite key 15 of 16 (as BEI); `rooms-result.json` written | 0 | 0.0 |
| `reference-checks` | exit 1: see phase 7 (the emptied 9 Nov copy, and 307 new files outside `app/`) | 1 | 0.0 |

The runner printed "12 step(s), 1 failed" for the second go (`reference-checks`).

### Phase 5: the browser (15:12 - 16:13)

Set up as BEI's phase E, on FVI's ports, with this run's template (`WALKTHROUGH_OFFLINE_TEMPLATE`), the fresh seed and its
offline files (`WT_OFFLINE_DIR`), the eight old versions' walk files made from the acceptance store with this run's template
(`WT_UPLOAD_OFFLINE_DIR`, `%WT_TMP%\e\walk-off`), the seven new-rule files of the runner (`WT_ROOMS_OFFLINE_DIR`) and the
acceptance store (`WT_UPLOAD_DATA_DIR`). Script `p5-e2e.sh` (modes `whole`, `stairs`, `mock`, `harness`, `proto`, `spec`); logs
`10-` to `16-` in `logs\`. No timed check failed, so none had to be run again for its frame rate.

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| the whole e2e run | `npm run test:e2e` (386 tests, the real API, the real worker) | **357 passed, 17 failed, 12 skipped**. The 12 skipped are the mock-only arms, run below (box-delete's fake viewer 2, box-edit's 1, max-send's 1, doors.spec's mock arm 5, rr-web's 3). Passed per file: furniture 64, modes 41, structure 52, upload-walk 48 (the eight old versions with this run's template, plus the new-rule ones), stairs 38, plan-canvas 18, web 18, replay 19, offline 11, leak 6 (the two FV cases among them: models shown, Daylight; gpu 0 / 0), `fv-scene.spec.ts` 7, `fv-models.spec.ts` 3 (Library import, a model chosen and shown, the offline file with no network), `fv-pdf.spec.ts` 2, box-edit 5, max-send 5, box-delete 4, hotel-stairs 4, rooms 3, upload 3, web-leak 3, deletes 2, doors 1. The 17 failures: **4** `furniture.spec.ts:266` (section 3 item 1), **1** `web.spec.ts:383` (item 2), **12** `stairs.spec.ts` on the three suites (item 11, my slip) | 1 | 41.2 |
| stairs, alone | `stairs.spec.ts` with `WT_ROOMS_NO_STAIRS` set as the runner's `walks.sh` sets it (the suites have no stair to climb) | **50 passed** (the 38 of the whole run and the 12 that had failed) | 0 | 3.2 |
| mock arm | `WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1`, box-delete, box-edit, max-send, doors, rr-web | **13 passed**, 14 skipped (their real-arm tests, run above) | 0 | 3.5 |
| the viewer harness | `--project=harness` (86 tests) | **85 passed, 1 failed**: `box-edit.spec.ts:134` (section 3 item 3). Run again alone: the same failure | 1 | 6.0 |
| furniture.spec.ts against the prototype (FVA-1) | `E2E_TARGET=prototype ... tests/e2e/furniture.spec.ts` | **64 passed** (BEI: 64) | 0 | 3.3 |
| the three failures run again, alone | `web.spec.ts -g "a clean console"`, `furniture.spec.ts -g "own ticks and floor buttons"`, the harness's box-edit test | each fails again, the same way (6 x 404; 4 x `fbLast`; `rot` 225 for 45): not flaky | 1, 1, 1 | 0.5 |

So of the browser's 386 + 86 tests, **all pass but 6 tests in 3 places** (items 1 - 3: three old checks), once the 12 stairs tests
have run with the right setting.

### Phase 7: the references and git

All three were read at the start of the second go (`reference-checks`) and again at the end of the run (16:13), with the same
result.

| Check | Result |
|---|---|
| `node tools/rooms/reference.mjs versions --check` | ok: **49 listed files unchanged**, 0 moved; **51 new** (BEI: 50; allowed: the owner's use of the app). New: whole versions of `presidential-suite-layout` v1 (11 Nov), `test-bank` v1 (12 Nov) and v2 (17 Nov), `test2` v1 (24 Nov), and `bank-sampeng/versions/2/overrides.json` (10 Dec 14:31: the places of the L2 computers, the owner applying the 3D team's Send file in the app; not a code change) |
| `node tools/rooms/reference.mjs outside --check` | exit 1 as in BEI: 589 listed files, **307 differences, all new, none changed or gone**: BEI's 305 under `detector/` (`keys/pres3` and its pictures 172, `fix_round_17nov` 62, `blind_run_pres3` 53, `output_v2` 16, `openings_v2.py`, `mappings/suite_revit.json`) and **2 more**: `cad_test/src/bank-sampeng_v2_send_20261208-1414.json` and `...-1427.json`, the 3D team's first two real Send files (committed in `cf9333f`, used as fixtures by `751ec62`). `__pycache__` folders 2 (2 at the start). `outside.txt` is a guard and was not edited |
| the 9 Nov store, R0's copy: `reference.mjs store %TEMP%\wt-r0\acc-9nov --check docs/rooms/reference/acc-9nov.versions.sha1` | exit 1: **148 gone**. The copy was emptied by Windows (as the shared references of phase 0); it cannot be made again, it was the 9 Nov build's own files. **Missing reference** (section 3 item 7) |
| the same check on this run's own acceptance store (`acc\acc\data`, the eight old versions built again) | 90 unchanged, 58 moved, 0 new. **Model data, stages, thumbnails, `pieces.json`, `flags.json` and `openings.json` are unchanged** in all 13 versions but two `model.json` (the Revit suite and `presidential-suite` v2: the fittings, on purpose). The 58: `version.json` 13, `inputs.json` 8, `build-report.json` 8, `conversion-*.json` 11, `project-data.json` 8, `.ms` 8, `model.json` 2: the dates, seconds and ids of a build made today, the new settings keys (`options`, `fixes`) and the 14 Dec date line of the script. BEI compared a copy of the 9 Nov files that had not been built again, hence its "148 unchanged" |
| the same on the rooms store (`acc\data`) | the same 90 / 58, and 87 new files (its seven new projects) |
| `git status --porcelain -- . ":(exclude)app"` (from the project folder) | see phase 8, 9 below |
| `__pycache__` / `.pytest_cache` outside the venvs and `node_modules` | the same four `__pycache__` as at the start (section 2, phase 0; all git-ignored; none deleted); no `.pytest_cache` |
| `dist/` and `app/data` | untouched: no file newer than 13:50 on 14 Dec; `dist/offline-template/viewer-template.html` still the 11 Dec build (875,237 bytes) |
| the eight old versions walked again | `compare-upload-walk.mjs` (mine: R7's script is gone) on `e2e\upload-walk` against `docs/rooms/reference/upload-walk-9nov/`: **4 of 8 identical** (bank re-upload, bank v3, suite-upload, suite-outlines); **every wall, door, glass and floor probe equal in all eight**. The other four differ in non-walk numbers only: the house and the tower, `start.detail.panel` bottom 771.0 to 804.8 px (+33.8: the client panel now has the Present row, `views.test.ts` "without views no title, Present stays"; the bank's panel is at its 828 px cap, so unchanged); the Revit suite and `presidential-suite` v2, the model stamp (the fittings, on purpose; the Revit suite's panel bottom 643.3 to 782.7, +139.4: the fittings legend and the Present row). Log `20-compare-upload-walk.txt` |

### Phase 8, 9: additive, pins, git

| Check | Result |
|---|---|
| `node tools/check-openapi-additive.mjs` | ok against `66b4c06`: 37 old operations and 69 old schemas unchanged (12 gained optional properties), 59 operations now; 722 symbols compared; both pairs of contract copies equal |
| `... --base 9eb2d58` | ok: 13 old operations and 18 old schemas unchanged (3 gained optional properties); 59 operations, 126 schemas now; 299 symbols |
| `... --base 8195ec1` | ok: 39 old operations and 75 old schemas unchanged (12 gained optional properties); 760 symbols |
| `... --base 3e8ff3b` | ok: 40 old operations and 90 old schemas unchanged (7 gained optional properties: `BuildResultInfo`, `BuildSourceInfo`, `BuilderOptions`, `HeightOverrides`, `HeightsUpdate`, `SourceFile`, `SourceSetting`); 803 symbols; the one recorded widening is the only rule added |
| `npm run check:pins` | ok: npm pins 28, python pins 28, builder pins 20 (pypdf 6.14.2 among them), LibreDWG files 64 |
| `npm run gen:api`, twice, each compared byte for byte with a copy of `apps/web/openapi.json` and `src/api/generated/**` taken before | no byte changed (openapi.json and 17 generated files), both times; `check-generated: ok (59 operations; sdk functions and query helpers present)` |
| `git status --porcelain -- . ":(exclude)app"` (from the project folder, at 16:13) | only `.claude/`: the owner's `handoff/LATEST.md` (modified) and `handoff/2026-12-10_1717_293ea9a8.md`, the step folders `.claude/scratch/fv/*` (this run's `fvi/` among them), `.claude/scratch/hosting/` and `.claude/scratch/tools/plan_11dec.py`, all untracked; **no detector, prototype or other file** (the held-out test's files are committed or ignored by git); the same as at the start but for `fvi/` |
| `git status --porcelain -- app` | only this run's four documents: ` M docs/STATUS.md`, ` M docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`, `?? docs/contract-issues/FVI.md`, `?? docs/fv/GAPS.md`. No code, test, fixture, guard or reference file was edited |

The API now has **59 operations**, not FVA-21's 52: the hosting work of 11 Dec (the sign-in and the client links, seven routes)
is in this tree and `test_openapi.py` pins 59 (it passed). The criterion's number is stale, not the code.

## 3. What failed in the run, and what was done

Rules kept: a timed check that failed would be run again alone once (none did); a pin FV-9.3 names could be updated, that line
only (none was needed); anything else was **not changed**: the test, the error, the file and line suspected, and a judgement.
No test file, fixture, guard or app file was edited. Items 1 - 3 are the real findings of the run; items 4 - 8 are what the run
reports and is not a fault; items 9 - 12 are mine.

1. **`tests/e2e/furniture.spec.ts:266`, "the page's own ticks and floor buttons leave the boxes alone; the legend is as it was;
   the furniture list is last in the panel", four times (bank-v2, suite, house, hotel).** `expect(own.fbLast).toBe(true)` at
   `furniture.spec.ts:303`: expected true, received false. The lines before it (counts with the ticks, floor buttons, a hidden
   kind) passed; those after it (`legendHasFurniture`, `legendText` against the presentation fixture, the ticks) were not
   reached. Suspected: `packages/viewer/src/ui/panel.ts:24-25` (commit `b6361a7`, FV2/FV5): the panel now always builds a
   `lights` slot after `furniture` (an empty div when the model has no fittings), so the furniture block is no longer the
   panel's last child; the comment at `panel.ts:2-6` says so ("lights, last") and `ui/panel.test.ts` was changed in the batch
   (7 lines), but this staff-app pin was not. Run again alone: 4 failed, the same. The same spec against the prototype passes
   (64). **Judgement: a stale pin of a designed change, not a fault of the app.** FV-9.3 does not name it, so it was left. The
   fix is one line in the spec (the furniture list is the last *non-empty* slot, or before `lights`), for the fixer; its
   unreached lines should then be read once.
2. **`tests/e2e/web.spec.ts:383`, "a clean console: an icon in the page (no /favicon.ico), no errors while switching
   versions".** `expect(errors).toEqual([])` at `web.spec.ts:399`: six console errors "Failed to load resource: the server
   responded with a status of 404 (Not Found)". The test's trace (`pw-results\web-a-clean-console...\trace.zip`) names the
   request: `GET /api/projects/bank-sampeng/versions/2/placements`, six times (once per version load). The seeded bank v2 has no
   `source/pieces.json`; `apps/web/src/pages/ProjectVersionPage.tsx:157-161` asks for the placements of every version with
   furniture and swallows the failure (`.catch(() => null)`: the boxes show), but the browser still logs each 404 to the
   console. The API answers 404 `no_placements` on purpose for a version without the file ("built before 9 Nov, or seeded":
   `services/api/walkthrough_api/routes/versions.py:139-160`, M1b `766dc72`). Run again alone: the same six. BEI: passed.
   **Judgement: a real, small fault (console noise on every load of a seeded or old version; nothing the user sees),
   caused by the design's choice of a 404 and not by the test.** Not in FV-9.3, left. Choices for the fixer or the main session:
   the page asks only when the version has placements (needs a flag in `getVersion`: an additive field), or the API answers 200
   with an empty `placements` (a change to a contract line the scaffold froze), or the pin ignores a 404 on `/placements`.
   Versions built after 9 Nov (the owner's own, `pieces.json` present) do not show it.
3. **`packages/viewer/test/harness/furniture/box-edit.spec.ts:134`, "Move mode with a real drag ...; turn, typed sides with the
   folding line, Back to the drawing (BEA-6)".** `expect(await pieceOf(page, T2)).toMatchObject({ w: 1.2, d: 0.6, rot: 45 })`
   at line 182: received `rot: 225`. After "turn right" the box stands at 135 and typing the sides 600 x 1200 folds the turn by
   90: the old rule folded it to 45 (225 - 180); since the review's R1-6 (WO-4, `7e5e62c`; `docs/contract-issues/FX.md`) a place
   keeps its real turn, 225. The lines after 182 (a typed turn 10, Back to the drawing, no page errors) were not reached. Run
   again alone: the same. **Judgement: a stale pin of the R1-6 change FV-9.3 does name** ("`effective.cases.json`'s turned cases
   and `select.test.ts`'s direction field"): the same behaviour, in a third place, the harness spec, which the batch did not
   update (the e2e `box-edit.spec.ts` was). Not edited because FV-9.3 names the other two files, not this one. The line should
   read `rot: 225`; the three lines after it should then be read once.
4. **API run: one skipped, one xfailed.** `test_be_max_send_block.py::test_every_stored_script_takes_the_additions_read_only[acc-9nov]`
   is skipped: its folder, `%TEMP%\wt-r0\acc-9nov`, is empty (the `[app-data]` case ran); **environment / missing reference**,
   the same as item 7. `test_be_review.py::test_h3_f7_second_send_after_the_point_was_remade` is the strict xfail waiting for
   the 3ds Max button (step BEM), as designed. `test_the_3d_teams_file` (BEA-18) passes now.
5. **`acceptance`: the two Revit cases stop** (`suite-revit-prep`: "there is no office 'dwp-revit'", `suite-revit`: `KeyError
   'uploads'`), exactly as in BEI and on 18 Nov: they need the office mapping that `acceptance-a12` adds and pass there.
   **Not a fault.**
6. **Moved on purpose, with proof:** the Revit suite (`suite-revit` v1 `567e213ba806`, `presidential-suite` v2
   `4cc3e363be1a`) in the acceptance store and the offline walk files, because new drafts read the light fittings (the batch's
   rule, `options.lights: 'read'`). Without the two keys `lights` and `lightKinds` the model is byte for byte the
   9 Nov one (`1d90d91ef949`, `467d3f8444c0`; the proof is `logs\strip_lights.py`). The walk results of those two
   differ only in the stamp and the panel's measured bottom edge (phase 7, last row).
7. **`reference-checks` exits 1.** (a) `outside.txt`: 307 new files (BEI: 305), all new, none changed: the 305 are BEI's; the two
   more are the 3D team's Send files in `cad_test/src/`, committed. (b) R0's copy of the 9 Nov store is empty: 148 files
   "gone". (c) This run's own store, built again, differs in 58 metadata files (dates, seconds, ids and the settings keys added
   since 9 Nov; model data, stages and thumbnails equal but the two fittings models). **Judgement: (a) as BEI, plus two
   committed fixtures; (b) environment (Windows empties `%TEMP%`): the check cannot run on this machine; (c) not a fault, it
   is the difference between a copy and a build.** `acc-9nov.versions.sha1` can no longer be checked here; a copy of that store
   kept outside `%TEMP%` would have to be made on a machine that still has it. `outside.txt` was not edited.
8. **The eight walk reports: 4 of 8 identical, 4 with non-walk differences** (phase 7, last row). Not a fault: the panel is
   taller by the Present row (and the fittings legend), the two stamps moved on purpose. No probe changed.
9. **My slip: the acceptance runner restarted `acceptance`.** `WT_ACC_STORE_FROM` was first `%WT_TMP%\acc\data` (the rooms
   store, empty then) instead of `%WT_TMP%\acc\acc\data` (the old acceptance store): `rooms-builds` exit 3 and the rooms steps
   cascaded (`rooms-offline` 0, `rooms-walks` 1, `rooms-node` 3, `rooms-checks` 1, `reference-checks` 1; log
   `31a-wrongly-restarted-runner.txt`). My corrected script still defaulted to all the steps, so the runner began again with
   `acceptance`, which wipes and builds the store; I stopped it at 14:51 (the task, then my own leftover processes by process
   id: two bash shells, the API on 8798 and its worker, `acc.py`; each command line named `wt-fvi` or port 8798; the live
   site's processes were not touched), fixed the default to the steps in order and ran `acceptance, acceptance-a12`
   and the rooms steps again (second go). Nothing outside `%WT_TMP%` was written; the cost was about 20 minutes.
10. **My slip: a log file inside the project.** The first `make:reference` wrote its log to
    `.claude\scratch\fv\fvi\logs\`, inside the project folder, and its check "prototype folders unchanged" listed that file as
    changed: 13 of 14 checks. Run again with the log in `%WT_TMP%\logs`: 14 of 14 (phase 0). The same slip made a stray
    `app\NOTES.md` (a notes heredoc run after `source env.sh`, which changes directory into `app\`); moved into the real notes
    and deleted at once, never staged or committed.
11. **My slip: the whole e2e run without `WT_ROOMS_NO_STAIRS`.** The runner's `walks.sh` tells `stairs.spec.ts` which three
    new-rule files (`suite-rooms-v1`, `suite-revit-rooms-v1`, `suite-revit-aside-v1`) have no stair to climb; my `p5-e2e.sh` did
    not, so those three files' four stair tests each (12) failed with "has no climbable stairway (WT_ROOMS_NO_STAIRS allows
    that)". Run again alone with the setting: **50 passed** (the 12 included). Not a fault of the code.
12. **Left behind:** `%TEMP%\wt-fvi` (1.8 GB: the run's stores, caches, Playwright results and traces) is kept for the review;
    delete it when the review is done. The four stray `__pycache__` folders (git-ignored) are the same as at the start; the two
    under `walkthrough_api` are written by every API run, this one included.

## 4. The acceptance criteria (FV-9.2) after the run

"Held" = the test FV-9.2 names (or the file that holds it today; see the notes) ran and passed. The review (FVR) judges the
criteria's wording; this table says only what ran and what has not.

| # | Result | The evidence, and what is missing |
|---|---|---|
| FVA-1 | **held in part**: failed in two old e2e pins | Held: `versions.sha1` 49 unchanged; `outside.txt` only new files (307: BEI's 305 + the 3D team's two Send files), none changed; no guard, golden, pin file or reference edited since `3e8ff3b` (git: `docs/rooms/reference`, `test_vendor.py`, `test_u4_maxscript.py`, `test_u3_detect.py`, the goldens, the CSV guards: no change); the old-rule pins, the rooms and doors goldens, `test_vendor.py`, `test_u4_maxscript.py`, `test_u3_detect.py` and `BANK_NEW_RULE_SHA1` in the builder run (1254 passed); `test_offline.py` and `test_furniture_csv.py` in the API run; `walk-parity` and `close-removed` in the unit run; `scene-before.test.ts` (today's scene before any FV change); `upload-walk.spec.ts` (every probe of the eight old versions as on 9 Nov, phase 7); the prototype's `furniture.spec.ts` 64. Failed: `furniture.spec.ts:303` (the furniture list is the panel's last element, 4 tests) and `web.spec.ts:399` (a clean console), section 3 items 1 and 2; the first is a designed change, the second a small real fault |
| FVA-2 | **held** | `test_be_review.py` (all but its designed strict xfail, waiting for step BEM), `select.test.ts`, `MaxSendPanel.test.tsx`, in the API and unit runs. Missing: FVR's first reader on `git show 695a4d1` (FVR's) |
| FVA-3 | **held** | `effective.test.ts`, `test_be_effective.py` (the shared `effective.cases.json`), `select.test.ts` pass. The harness `box-edit.spec.ts:182` still pins the pre-R1-6 turn (45) and fails on the new, right one (225): section 3 item 3 |
| FVA-4 | **held** | `models/import.test.ts` "acceptance: the real files" ran (not skipped; unit run 0 skipped): `Chair.glb` squared by 60, centred, base 0, 609 x 604 x 783 mm within 3, plain colour proposed, copies within 5,000 / 10,000 triangles or their factor, and the 3D team's eight files; `test_fv_library.py` (the original's sha1 is 404) |
| FVA-5 | **held** | `models/import.test.ts`, `glb-writer.test.ts`, `test_fv_library.py`, the Library import tests in `apps/web/test/library/`, and `fv-models.spec.ts`'s import test (the four refused files each say why: UI and API; textures at most 1,024 px; the FBX cube) |
| FVA-6 | **held in the unit tests; the named browser test does not exist** | `models/place.test.ts` on `choices.cases.json`, `models/layer.test.ts` (the INSERT point and turn, mirrored by the variant, a moved and turned box carries its model, no placement: on the box), `models/card.test.ts` (Mirror, Mirror like this one); `fv-models.spec.ts` shows the chosen model in the real viewer. FV-9.2 names a harness `models.spec.ts` (WebGL): **there is none** (the harness has 8 spec files, 86 tests), so the placement is not proven by a test in WebGL, only by formulas and the real viewer's state hook |
| FVA-7 | **held** | `models/resolve.test.ts`, `test_fv_choices.py` (the case file), `test_fv_carry.py`, `apps/web/test/library/library.test.tsx`, `models/layer.test.ts` ("the choices are furniture edits": box, family, kind, undo) |
| FVA-8 | **held in part; the browser walk is not proven** | `models/layer.test.ts` (the box stays unseen, a collider and pickable; the replay takes the models off and brings them back; a deleted box loses its model; dispose frees) and `leak.spec.ts`'s new case (models drawn, a seat selected, unmounted: gpu 0 / 0) passed. Missing: FV-9.2's harness `models.spec.ts` (`ray`, a replay played twice) does not exist: "Walk stops at a model's box" and the picks are proven by the unit tests (the box is the collider) and not in a browser |
| FVA-9 | **held** | `models/layer.test.ts` "the budget" (structure, plain boxes, the models' every-piece copies), `import.test.ts` (the kind budgets are the API's), `apps/web/test/models/version-models.test.tsx` (the amber and red line). FV-9.2's `models/budget.test.ts` and `fv/panels.test.tsx` do not exist under those names |
| FVA-10 | **held** | `test_fv_offline.py` (8) and `test_fv_offline_finishes.py` (7): today's bytes without models, only shown models and their placements, 40 MB drops the close-up copies, a name cannot close the data element, a template older than the models (and than the finishes) is refused; `fv-models.spec.ts`'s offline test: the file from disk, no network, models, looks and views shown. The live `dist/offline-template` (11 Dec) is older than FV: the owner builds it again (STATUS.md) |
| FVA-11 | **held** | `csv-models.test.ts`, `csv-guard.test.ts`, `logic.test.ts` (viewer), `test_fv_csv.py` (the case file; both copies byte-equal; no model: today's bytes) |
| FVA-12 | **held in the API's tests; 3ds Max itself not run** | `test_fv_max.py` (13: model properties, the Swap in models table, a moved and turned box, colours, case lines, anchors once, ASCII, CRLF, no FV data: today's download) and `test_fv_max_finishes.py` (9: Extrude rows, unique ASCII material names, anchors once in order, finishes off: as before); `test_be_max_send_block.py` over the seeded scripts and `app/data`. Missing: the same check over the 12 scripts of the emptied 9 Nov copy (skipped); no `.ms` was run in 3ds Max (FVA-23) |
| FVA-13 | **held; 3ds Max not run** | `scene/looks.test.ts`, `scene/views.test.ts` (the structure colours), `fv-scene.spec.ts` (walls and glass recoloured, glass keeps its opacity, saved, after a reload), `fv-models.spec.ts` (offline); `test_fv_max.py` (the groups' materials and case lines) |
| FVA-14 | **held** | `test_fv_surfaces.py` (5 passed: the hand-made model, a ring that starts inside a face, no rooms and the cache, the fixture versions, a version without rooms is 404) |
| FVA-15 | **held** | `scene/finishes-light.test.ts`, `finish-match.test.ts`, `test_fv_finish_match.py`, `test_fv_carry.py`, `test_fv_finishes_library.py`, `apps/web/test/library/finishes.test.tsx`, `scene/finishes-panel.test.tsx`; `fv-scene.spec.ts` (a version with no rooms says so; a version with rooms: a room's floor and wall finish, saved, after a reload) |
| FVA-16 | **held** | `scene/finishes-light.test.ts` (the sun's path, As built exactly, Daylight, shadows, Night with four lamps), `light-panel.test.tsx`, `fv-scene.spec.ts`'s light test, `leak.spec.ts`'s Daylight case |
| FVA-17 | **held** | `test_fv_lights.py` (7, with the acceptance cases: the Revit suite L1 = 4 downlights + 2 ceiling lights, the tower L29 = 6 floor lamps and L30 none), `test_fv_light_kinds.py`, `scene/fittings.test.ts` (16: the case file, the hanging heights, the kinds editable) |
| FVA-18 | **held** | `scene/views.test.ts` (save in each mode, go, rename, reorder, delete, a Walk view to a free point, the offline read-only list), `fv-scene.spec.ts`'s views test |
| FVA-19 | **held** | `scene/views.test.ts`'s Present tests (3; there is no `present.test.ts`), `fv-scene.spec.ts`'s Present test (Page Down / Up, Esc, the close button) |
| FVA-20 | **held** | `test_fv_pdf.py` (13, DH3 pages and layouts: `test_dh3_builds_both_floors`, `test_dh3_proposes_its_two_floor_layouts`), `test_fv_pdf_fixture.py`, `fv-pdf.spec.ts` (2: the page picker and a real build through the screens, then two pages with two floors) |
| FVA-21 | **held; the number is stale** | `check-openapi-additive.mjs` ok against the default base and `9eb2d58`, `8195ec1`, `3e8ff3b`; `gen:api` twice, no byte changed; `test_openapi.py` passes. The API has **59** operations, not 52 (the hosting routes of 11 Dec) |
| FVA-22 | **held** | the harness's 1366 x 768 fit checks (85 of 86 passed; the one failure is item 3, not a fit) and `fv-scene.spec.ts`'s two 1366 x 768 tests (the staff panel with its new sections, the app bar and the card with the Model row) |
| FVA-23 | **not proven** | The 3D team's run in 3ds Max 2025 (Swap in models, the finish objects, the group materials) has not been made; no `.max` model file exists here. The Max parts are not called done. FVM's note and their files as fixtures are the proof |

## 5. For the main session: the figures for the plan and the product doc

Run once, 14 Dec 2026, 13:54 - 16:13 (2 h 19 min elapsed; about 20 minutes of it lost to my slips, section 3 items 9 and 11):

| Part | Result | BEI (25 Nov) |
|---|---|---|
| types | 0 errors | 0 |
| unit (viewer and web) | **2214 passed** in 141 files, none skipped | 1498 in 114 |
| API (with the real builder) | **1770 passed**, 1 skipped (the emptied 9 Nov copy), 1 xfailed (designed, waits for BEM) | 870 + 1 + 1 |
| builder (with `WT_ACCEPTANCE=1`, its costliest runs) | **1254 passed**, none skipped (23.1 min) | 1211 |
| acceptance runner | 12 steps in the second go, 11 exit 0 (the twelfth, `reference-checks`, exit 1: the emptied 9 Nov copy and 307 new files outside `app/`); the first go's `acceptance`, `acceptance-a12`, `checks`, `bank-time`, `offline`, `proto-tests` (all eleven pass) ok | 12 steps, `reference-checks` exit 1 (305 files) |
| browser, whole run | 386 tests: **357 passed, 12 skipped** (their mock arm: 13 passed), **17 failed**: 12 pass when run again with the right setting (stairs, 50 of 50), **5 fail in 2 old checks** (the furniture list last in the panel x 4; a clean console x 1) | 429: 414 + 12 + 3 |
| viewer harness | 86 tests: **85 passed, 1 failed** (an old turn pin, R1-6) | 86 |
| prototype's furniture spec | **64 passed** | 64 |
| the eight old versions walked | every probe as on 9 Nov (4 of 8 files identical; 4 differ only in the panel's measured edge and the two moved stamps) | 8 of 8 same |
| additive API | ok against `66b4c06`, `9eb2d58`, `8195ec1`, `3e8ff3b`; **59 operations**; `gen:api` stable, twice; `check:pins` ok | 40 operations |
| saved versions (`versions.sha1`) | 49 unchanged, 0 moved (51 new: the owner's use) | 49 unchanged (50 new) |
| files outside `app/` | none changed or gone; 307 new (BEI's 305 and the 3D team's two Send files) | 305 new |

For the plan: the checks of step FV found **two old pins that the batch's designed changes made stale** and **one small real
fault** (a console 404), section 3 items 1 - 3, nothing that stops the work; the Max parts have not run in 3ds Max (FVA-23).

## 6. Requests and notes for other steps

* **For the fixer (after FVR), the three red checks** (section 3): `tests/e2e/furniture.spec.ts:303` (the furniture list is the last
  non-empty slot; `lights` is built last), the harness `box-edit.spec.ts:182` (`rot: 225`, and read its three following
  lines), and the 404 of `GET .../placements` on a version without `source/pieces.json` (`ProjectVersionPage.tsx:157-161`;
  three ways, item 2). Run `web.spec.ts`, `furniture.spec.ts` (staff app) and the harness's `box-edit.spec.ts` afterwards.
* **FV-9.2's wording** to correct: FVA-6 and FVA-8 name a harness `models.spec.ts` that does not exist (the proof is the unit
  tests, `fv-models.spec.ts` and `leak.spec.ts`; a browser test of "Walk stops at a model's box" and of a replay played
  twice with models is still to be written if the review wants it); FVA-19 names `scene/present.test.ts` (the tests are in
  `scene/views.test.ts`), FVA-9 `models/budget.test.ts` and `fv/panels.test.tsx` (`models/layer.test.ts`, `import.test.ts` and
  `apps/web/test/models/version-models.test.tsx`); FVA-21 says 52 operations (59); FVA-1 says 305 detector files (307).
* **`docs/rooms/reference/acc-9nov.versions.sha1` and `%TEMP%\wt-r0\acc-9nov`:** the copy is empty and cannot be made again,
  so `reference.sh`'s third command fails and `test_be_max_send_block.py[acc-9nov]` skips on this machine. The next full run
  should drop that command (or keep a copy outside `%TEMP%`); the main session decides, the guard was not edited. The
  default of the runner's `WT_ACC_STORE_FROM` has the same dependence: a run needs `WT_ACC_STORE_FROM` set to a store of the
  eight old versions, as in section 2, phase 6.
* **`%TEMP%` is emptied by Windows after some days** (the shared references `wt-u0\ref`, `wt-r0\ref` were gone and were
  made again in phase 0): a review that reads them later may have to run `npm run make:reference` again.
* **The offline template:** `dist/offline-template/viewer-template.html` (11 Dec, 875,237 bytes) is older than this batch (this
  run's, 1,029,920 bytes): the owner's `npm run build:offline:template` is needed before the live site can give a client a file
  with models, finishes, light or views (the API refuses the old template for such a file; `test_fv_offline.py`).
* **`%TEMP%\wt-fvi`** (1.8 GB) holds the run's stores and Playwright traces: delete it after the review.
* **Not run here:** the 3ds Max parts (Swap in models, Add finishes, the group materials): FVM, with the team's files;
  `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` is final and ready to send.

## 7. What FVI did not do

* The plan and the product doc (the main session's): their figures are in section 5.
* The 3D team's run in 3ds Max (FVA-23, step FVM): none of it could run here.
* No commit, push or deploy; the main session commits after FVI. The owner's merge, `npm run build:web`, `npm run
  build:offline:template` and the restart of the live server are the owner's (`docs/hosting/RUNBOOK.md` part k).
