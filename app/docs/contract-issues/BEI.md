# Contract issues and notes: BEI, the integration and the one full run of box editing and the 3ds Max round trip (25 Nov 2026)

Written only by step BEI (docs/boxes/BE-DESIGN.md BE-12, BE-12.1; the owner's way since 16 Nov: one batch, tested once,
reviewed once). BEI put BE0 - BE4 together, ran the whole batch **once** (10:31 - 12:52), fixed what the run found that
was the milestone's own, and wrote `docs/boxes/BE-GAPS.md`, `docs/boxes/FOR_3D_TEAM.md` (final) and the owner's section
of `docs/STATUS.md`. Nothing was committed, pushed or deployed. Every run set `WT_TMP`, `WALKTHROUGH_DATA_DIR` and
`WALKTHROUGH_CACHE_DIR` inside `%TEMP%\wt-bei`, on BEI's ports 5785 (web, harness) and 8785 (API) for every part (as the
doors round's OI used its own ports for its e2e run; the e2e config's 5711 / 8711 were not needed); the owner's 5710 /
8710, `app/data`, `dist/` and the default cache were never written. One run at a time on the machine; Edge one at a time
through `tools/edge-lock.mjs`. The scripts and logs are in `%TEMP%\wt-bei` (`phase-*.sh`, `e2e.sh`, `logs\summary.txt`,
`PROGRESS.md`, `NOTES.md`), adapted from the doors round's `%TEMP%\wt-oi`. Nothing under `PROJECT/detector/` was touched
(the held-out test's folders). One slip of mine is recorded in section 3 item 7: a shell quoting mistake made npm
download a package into its cache outside the project.

**In one line:** everything passed once, but the one failure the design asks for (BEA-18: the 3D team's own Send files
have not come, so `test_the_3d_teams_file` fails under `WT_INTEGRATION=1`); one test BE had to change and no step had
changed was fixed (`web-leak.spec.ts`); two browser tests that failed for reasons outside BE passed when run again alone.

## 1. What BEI built or changed, file by file

| File | What | Why |
|---|---|---|
| `docs/boxes/BE-GAPS.md` (new) | What is not built (on purpose), what is not proven (the 3ds Max side, function by function, with the 3D team's step that checks it), the open points for the review, and what the one run showed | BE-12's BEI row |
| `docs/boxes/FOR_3D_TEAM.md` (new, final) | The 3D team's list of BE-13 risk 1 in plain words for 3ds Max users: which script, what the button does, the test step by step, what to send back, daily use, what the developers want to learn. From BE0's draft (`docs/boxes/for-3d-team/FOR_3D_TEAM.md`, left as it was: the copy the team received with the script) | BE-12, BE-13 risk 1, BE0.md section 9 |
| `docs/STATUS.md` | "Added on 25 Nov: box editing and the 3ds Max round trip" at the top, for the owner (what staff can now do, how to try it, the 3D team's part, what is left, the owner's three answers of 24 Nov, a caution, the checks); the title's date and its "Newest" line; the old "Newest (17-19 Nov)" paragraph now opens a heading "Before 25 Nov" | the brief |
| `docs/contract-issues/BEI.md` | this note | |
| `tests/e2e/web-leak.spec.ts` (lines 226 - 231) | **Fix 1**, during the run: the version-switch test's list of the box modules' window registrations gains the nine of step BE's add, frame and move modules (section 3 item 4) | the milestone's own slip: BE-11.3 did not name the spec and no step ran it |

No guard was edited: `test_r_old_rule.py`, `old-rule.sha1.json`, the walk-parity golden and its test, `test_r_rooms_golden.py`,
`test_o_doors_golden.py`, `test_u3_detect.py` (the v1 oracle), `test_vendor.py`, `test_u4_maxscript.py`,
`test_furniture_csv.py`, `test_store.py`, `test_offline.py`, `close-removed.cases.json`, `docs/rooms/reference/**` and
`reference.mjs` are as at `main` ce5837b (`git diff --stat ce5837b HEAD` over them: no line), and so are the builder's code,
the e2e lib and config and `package.json`. No product code was changed by BEI. The acceptance tools (the upload
milestone's scripts of 9 Nov) were not edited either: A-1's figure that moved on purpose is checked apart (section 2,
phase C).

## 2. The one full run (25 Nov 2026)

Before it started there was no stray `__pycache__` or `.pytest_cache` under `app/services` or `app/tools` (outside the
venvs). Each line is one command; "min" is its wall time. Logs: `%TEMP%\wt-bei\logs\<part>.txt`.

### Phase A: versions, types, unit, builder (10:31 - 10:53)

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| versions | `npm run check:pins` | ok: every installed version equals the frozen list | 0 | 0.1 |
| types | `npm run typecheck` (the five tsconfigs) | 0 errors | 0 | 0.6 |
| unit | `npm run test:unit` (viewer and web) | **1498 passed** in 114 files (the doors round: 1281 in 105) | 0 | 1.4 |
| builder | `npm run test:builder` with `WT_ACCEPTANCE=1`, `WT_INTEGRATION=1` | **1211 passed**, 0 failed, nothing skipped or deselected: the old-rule pins (`test_r_old_rule.py`), the rooms golden and the doors golden with their two-process builds, RA-18 (every door undone), the v1 oracle, `test_vendor.py`, `test_u4_maxscript.py`, BE0's `test_be_builtin_kinds.py` (2) | 0 | 19.2 |

### Phase B: the API, the client, the builds (10:58 - 11:09)

The API runs used `WT_TMP` = `%TEMP%\wt-bei` itself (short paths: with `WT_INTEGRATION=1` the tests' project paths come
near 260 characters under a deeper folder).

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| API | `npm run test:api` | **870 passed, 1 skipped, 1 deselected**. Skipped: `test_be_max_send.py::test_the_3d_teams_file` (BEA-18, "the 3D team's own Send files are not here yet", until BEM). Deselected: `test_o2_builder.py::test_bank_new_draft_v2` (runs only with `WT_INTEGRATION=1`) | 0 | 4.8 |
| API, real worker | `WT_INTEGRATION=1 npm run test:api` | **871 passed, 1 failed**: `test_the_3d_teams_file`, **on purpose** (BEA-18 fails under `WT_INTEGRATION=1` until the team's files are in; its message is the skip's reason). `test_bank_new_draft_v2` passed (32 s) | 1 | 4.8 |
| API description | `npm run gen:api`, twice, each compared byte for byte with a copy of `apps/web/openapi.json` and `src/api/generated/**` taken before | no byte changed (openapi.json and 17 generated files), both times; `check-generated: ok (40 operations)` | 0, 0 | 0.2 |
| additive | `node tools/check-openapi-additive.mjs` | ok against `66b4c06`: 37 old operations and 69 old schemas unchanged, 9 gained optional properties; 722 symbols compared; both pairs of contract copies equal | 0 | 0.1 |
| additive | `... --base 9eb2d58` | ok: 13 old operations and 18 old schemas unchanged (3 gained optional properties); 40 operations, 90 schemas now; 299 symbols | 0 | 0.0 |
| additive | `... --base 8195ec1` | ok: 39 old operations and 75 old schemas unchanged (9 gained optional properties, `PieceEdit` and `NotCarriedBox` among them); 760 symbols | 0 | 0.1 |
| builds | `vite build` of the web app and of the offline template into `%TEMP%\wt-bei\bld` (never `dist/`) | ok (the template 872,898 bytes) | 0, 0 | 0.1 |
| seed | `walkthrough_api.seed` into `%TEMP%\wt-bei\e\seed`, then its offline files with this run's template | the five stamps as before: `4b02dc17f286`, `c3a9408304a2`, `f1b95c53eb3d`, `e43270cc0c9b`, `6ab030750886` | 0 | 0.1 |
| the 3D team's script | BEI's `%TEMP%\wt-bei\early_script_check.py`: the real API (in-process, GET only) over a copy of that seed, `downloadMaxScript` of the bank's v2 | **byte for byte the early script** the 3D team has (`docs/boxes/for-3d-team/Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`, sha1 `ae6f56fa...`, 167,881 bytes) | 0 | 0.1 |

### Phase C: the acceptance runner (11:09 - 11:35; then two checks, 11:35 - 11:38)

`node tools/rooms/acceptance/run.mjs --tmp %TEMP%\wt-bei\acc --api-port 8785 --web-port 5785`, with
`WT_OFFLINE_TEMPLATE` = this run's template and `WT_OFFLINE_DIR` = the fresh seed's offline files (stairs.spec's
old-versions check). Every step but three, as on 18 Nov: `suites` and `e2e` are the same commands as phases A, B and E,
and `rooms-golden` the same tests as phase A's builder run with `WT_ACCEPTANCE=1`. Result `%TEMP%\wt-bei\acc\result.json`,
figures `rooms-result.json`.

| Step | Result | Exit | Min |
|---|---|---|---|
| `acceptance` (the upload milestone's eleven cases, a fresh seed, the real worker) | every saved model has its 9 Nov stamp: the bank both ways `c3a9408304a2`, the house `1c07bfeef580`, the old suite `205e9c2c46e8`, the outlines `2c85c67fe80f`, the tower `91414f408cb2`, `suite-v2` `467d3f8444c0`. The two Revit cases need the office mapping and stop here as on 18 Nov ("there is no office 'dwp-revit'"); they are the next step's. A-9: the fixes come back equal | 0 | 4.4 |
| `acceptance-a12` | `suite-revit` `1d90d91ef949`, its 9 Nov stamp | 0 | 0.3 |
| `checks` | A-1 on both bank cases: model `c3a9408304a2`, CSV `b528bb2320ef` (= v2's), top view `f084b556503c` (= v2's), stages equal, the 27 Oct Max script `615d50137bdb` = the prototype's, the openings 24 / 25 = the oracle. **One figure moved on purpose**: `versionMs.equalsGenerated` (the API's download of the version's .ms against the generator's upload profile) reads false and 471 lines differ from the bank profile instead of 13, because the download of a version with furniture now carries B, the Send to walkthrough additions (BE-5.2 B; `check_a1.py` prints it and exits 0 either way). BEI's companion check below proves what A-1 means with B | 0 | 0.1 |
| `bank-time` | the bank's prepare on a cold cache, 31 s | 0 | 0.5 |
| `offline` | the eight saved versions' offline files (the 12 Nov template in `dist/`, read only) | 0 | 0.0 |
| `proto-tests` | viewers 127, bank 49, suite 37, house-openings, house-furniture 29, boxes, the three Max checks and the detector (54 of 54) pass; **the hotel's own test could not load three.js from cdn.jsdelivr.net** (`net::ERR_CACHE_READ_FAILURE` from its Edge profile's disk cache under `%TEMP%\hotel-test`: the failure five of these tests had on 18 Nov). Run again alone with `TEMP` / `TMP` = a fresh folder (`%TEMP%\wt-bei\pt`) and `WT_EDGE_LOCK_FILE` = the machine's Edge lock: **56 passed, 0 failed** (76 s). So all eleven pass. (The runner's row says 0 whatever its tests say, as RI noted) | 0 | 11.0 + 1.3 |
| `rooms-builds` | the seven new-rule cases with their stamps as before: bank `a36e15351068` (= `BANK_NEW_RULE_SHA1`), house `8d6e1e32ad6a`, old suite `61be67c32cf0`, tower `2bddcd47e988`, Revit suite `424cc8cabd45`, tower set aside `3ae9ae50f4bd`, suite set aside `ed76d1441480`. RA-13 ok: the fixes carried, `model3EqualsModel2` true, both refusals | 0 | 3.2 |
| `rooms-offline` | seven offline files with this run's template | 0 | 0.0 |
| `rooms-walks` | in Edge: `upload-walk.spec.ts` with RA-6's probes **49 passed**; `stairs.spec.ts` **57 passed** | 0 | 6.6 |
| `rooms-node` | `climb.test.ts` on the real new-rule models: **9 passed** | 0 | 0.2 |
| `rooms-checks` | `rooms-result.json` | 0 | 0.0 |
| `reference-checks` | `versions.sha1`: 49 unchanged, 0 moved (50 new files: the owner's use of the app, allowed). R0's copy of the 9 Nov store: 148 unchanged, 0 new. This run's acceptance store: 148 unchanged (87 new: its new projects). **`outside.txt`: 305 new files, which this check counts as differences (exit 1)**, all under `detector/`, none changed or gone: 211 committed since the doors round began (`git diff --diff-filter=A 8195ec1 HEAD` outside `app/` lists 215: these and four `README.md`, which the check skips): OD's drop and OR's re-vendor (`detector/fix_round_17nov/**` 62, `detector/output_v2/**` 16, `detector/openings_v2.py`, `detector/mappings/suite_revit.json`) and the held-out test of 24 Nov (`detector/blind_run_pres3/**` 53, `detector/keys/pres3/**` 78); the other 94 are that test's pictures under `detector/keys/pres3/`, ignored by its `.gitignore`. `__pycache__` folders 2, as at the start. `outside.txt` is a guard and was not edited | 1 | 0.0 |
| A-1 with B (BEI's `%TEMP%\wt-bei\a1_send_check.py`, read only) | both bank cases: the stored version .ms in the acceptance store is the generator's upload-profile script byte for byte (as before), and the API's download is exactly `max_send_block.add_send` of it (458 lines added; ASCII; CRLF) | 0 | 0.0 |

### Phase D: the eight old versions walked again (11:38 - 11:40)

The eight 9 Nov versions' offline files made with this run's template from this run's acceptance store, then
`upload-walk.spec.ts` on them (nothing served), then R7's comparison with `docs/rooms/reference/upload-walk-9nov/`:
**48 passed** (1.9 min); **8 of 8 the same as on 9 Nov** (`allSame: true`).

### Phase E: the browser (11:40 - 12:43; then the parts run again, 12:43 - 12:52)

Set up as the doors round's `e2e.sh`, on BEI's ports, with this run's template (`WALKTHROUGH_OFFLINE_TEMPLATE`: the API's
offline file, box-edit.spec's offline checks, doors.spec's real arm), the fresh seed and its offline files
(`WT_OFFLINE_DIR`: structure, offline, furniture, leak), the walk files of phases C and D (`WT_UPLOAD_OFFLINE_DIR`: the
eight old versions and the seven new-rule ones; `WT_ROOMS_OFFLINE_DIR`: the seven) and the acceptance store
(`WT_UPLOAD_DATA_DIR`). Logs `%TEMP%\wt-bei\e\logs\`.

| Part | Command | Result | Exit | Min |
|---|---|---|---|---|
| the whole e2e run | `npm run test:e2e` (429 tests, the real API, the real worker) | **414 passed, 3 failed, 12 skipped**. The 12 skipped are the mock-only arms, run next: box-delete's fake viewer (2), box-edit's (1), max-send's (1), doors.spec's mock arm (5), rr-web's layout checks (3). Among the 414: `box-edit.spec.ts` 5 (kind, card, add with the offline file, fit at 1366 x 768, two tabs), `max-send.spec.ts` 5 (pick and Apply with Ctrl+Z, Undo on the line, a conflict, a height, the refusals), `leak.spec.ts` 4 (step BE's case included), `box-delete.spec.ts` 4, `upload.spec.ts`'s A-7 through every screen with the Send additions on the saved version's script (its real arm, which BE4 had not run), doors.spec's real arm, the rooms and stairs specs, `upload-walk.spec.ts` on the fifteen walk files, `web.spec.ts` 18 of 19. The three failures: section 3 items 4 - 6 | 1 | 45.3 |
| the viewer harness | `--project=harness` | **86 passed** (box-edit 6, furniture 28, box-delete 3 among them) | 0 | 6.7 |
| BE4's mock arm | `WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 ...` box-edit, max-send, box-delete, upload, web | **23 passed**, 17 skipped (their real-arm tests, run above) | 0 | 3.0 |
| doors.spec, mock arm | the same, `tests/e2e/doors.spec.ts` | **5 passed** (1 skipped: the real arm) | 0 | 2.5 |
| rr-web, mock checks | the same, `tests/e2e/rr-web.spec.ts` | **3 passed** | 0 | 0.8 |
| furniture.spec.ts against the prototype (BEA-1) | `E2E_TARGET=prototype ... tests/e2e/furniture.spec.ts` | **64 passed** | 0 | 4.2 |
| the e2e folder's types after fix 1 | `npx tsc -p tests/e2e` | 0 errors | 0 | 0.2 |
| rooms.spec.ts again, alone | the same set-up, `tests/e2e/rooms.spec.ts` (a fresh seed) | **3 passed**, RA-12 point 3 among them | 0 | 4.6 |
| web-leak.spec.ts (with fix 1) and web.spec.ts again, alone | the same, the two files | **22 passed** (3 + 19): the ten version switches and the project list among them | 0 | 4.2 |

So **every one of the 429 e2e tests passed** with the final code: 414 in the whole run, 12 in their mock arms, and the 3
of section 3 when run again; and **the harness's 86**. No timed check failed, so none had to be run again for its frame
rate.

### Phase F: the references and git (12:52)

| Check | Result |
|---|---|
| `node tools/rooms/reference.mjs versions --check` | ok: 49 listed files unchanged, 0 moved (50 new: allowed, the owner's use of the app) |
| `node tools/rooms/reference.mjs outside --check` | exit 1: the same 305 new files under `detector/` as in phase C (none changed or gone) |
| `node tools/rooms/reference.mjs store %TEMP%\wt-r0\acc-9nov --check docs/rooms/reference/acc-9nov.versions.sha1` | ok: 148 unchanged, 0 moved, 0 new |
| `git status --porcelain -- . ":(exclude)app"` (from the project folder) | only the owner's three `.claude/handoff/` notes (the held-out test's files are committed or ignored by git) |
| `__pycache__` / `.pytest_cache` under `app/` outside the venvs and `node_modules` | none |
| `git status` of `app/` | BEI's files (section 1) and the owner's `app/data/projects/test2/`, as at the start |
| `dist/` | untouched (no file newer than the run's start; `dist/offline-template/viewer-template.html` still the 12 Nov build) |

## 3. What failed in the run, and what was done

1. **BEA-18, on purpose.** `test_the_3d_teams_file` is skipped in the plain API run and fails under `WT_INTEGRATION=1`
   because the 3D team's own Send files are not in `fixtures/boxes/max-send/3d-team/` yet. The design asks for exactly this
   (BE-11.2: the round trip is not called done before the team's run). Not a fault; step BEM ends it.
2. **A-1's `versionMs.equalsGenerated` false, on purpose** (phase C `checks`): the API's download of a version with
   furniture carries B since step BE. The companion check proves the stored file is still the generated one and the
   download is exactly it plus B. The upload milestone's acceptance scripts were not edited.
3. **The hotel's prototype test** could not load three.js from the CDN (its Edge profile's stale disk cache). Not BE's:
   nothing the prototypes load changed. Run again alone with a fresh profile: 56 of 56.
4. **Fix 1, `tests/e2e/web-leak.spec.ts`**, "10 version switches on one page keep one viewer and one context, and leave
   nothing behind": failed at switch 1 (version 1). The test checks that a live viewer's listener registrations on
   `window`, `document` and the container are the same after every switch, version 1 (no furniture, so no furniture
   module) with exactly BX's two box-selection listeners fewer than version 2. Step BE's viewer (BE1) adds three more
   modules where a version has boxes and the page edits them, each with window `pointermove`, `pointerup` and
   `pointercancel` for its drag (`furniture/add.ts` Add box, `frame.ts` the Alt frame, `move.ts` Move mode), all through
   the viewer's disposer. The run's diff was exactly those nine. **The milestone's own slip**: BE-11.3 does not name the
   spec, and no step ran it (BE4's list did not include it; the box-delete batch hit the same test the same way on 16 Nov,
   BX.md section 4). **The smallest fix**: the test's list of the box modules' registrations gains the nine, with a dated
   comment; the test stays exact (version 2 as opened, version 1 exactly those eleven fewer, checked after every switch;
   back on the list the page equals its baseline). Run again alone with web.spec.ts: passed. Not a leak: the listeners go
   with the viewer (the same test's baseline and gpu checks, and `leak.spec.ts`'s new case, pass).
5. **`tests/e2e/rooms.spec.ts` RA-12 point 3** (the fixes on the reference building, the real worker) failed at line 247:
   `TypeError: Cannot read properties of undefined (reading 'at')`. The trace shows both reads of `window.__plan.stairs()`
   right after `rebuild()` returning `[]`, while the server's overlay had the stair as climbable and the model had two
   stairways, and the page's counts read "2 to climb" a moment later: the plan canvas was still taking the new overlay.
   The spec's `hookStairs` reads the plan without waiting (its `clickPlan` waits for `window.__plan`). **Not BE's**: step
   BE changed nothing of the plan or the Check step (in `apps/web/src/build` only the draft preview's line and the Save
   step's tick label); the test passed on 18 and 19 Nov. Run again alone: **3 of 3 passed**. A race in R6's spec, left
   as it is (not this milestone's file); a one-line `expect.poll` until the list holds the stair would harden it (BE-GAPS
   section 4).
6. **`tests/e2e/web.spec.ts`, "the project list: four cards ..."** failed only because item 5 stopped mid-test and left its
   project `e2e-rooms-fixes` in the store as a draft without a version (its card is the "Continue" card, with no floors
   line, which the test's loop over every listed project expects). Run again alone (a fresh store): passed.
7. **A slip of mine, outside the project.** While assembling this note I ran a `node -e "..."` whose Markdown text held
   backticks inside double quotes: Git Bash took them as command substitutions and ran, in `%TEMP%\wt-bei`, `npx tsc -p
   tests/e2e` (npm read the registry's page of the package "tsc" and stopped, nothing installed) and `npx playwright test
   ... tests/e2e/rooms.spec.ts`, for which **npm downloaded playwright 1.65.1 and playwright-core 1.65.1** into its cache
   (`%LOCALAPPDATA%\npm-cache\_npx\e41f203b7505f1fb`, made 12:53:26) and ran it there: no config and no tests, exit 1;
   no browser started, no port opened, nothing in the project or the run touched (npm's logs
   `_logs\2026-11-25T05_53_24_051Z-debug-0.log` and `05_53_25_744Z`). That is an install the rules forbid. I removed
   that `_npx` folder at once; the two public tarballs stay in npm's content cache (`_cacache`, a cache only). From then
   on every text with backticks went through the Write tool.

Nothing else failed. No guard, golden, pin or reference was edited to make anything pass, and no product code was changed.

## 4. The acceptance criteria (BE-11.2) after the run

| # | Criterion (short) | Proven in this run by | Result |
|---|---|---|---|
| BEA-1 | Nothing old moves | the builder run (old-rule pins, `test_vendor.py`, `test_u4_maxscript.py`, the rooms and doors goldens), the unit run (`walk-parity.test.ts`, the 15 `close-removed` cases), the API run (`test_furniture_csv.py`, `test_store.py`, `test_offline.py`), the e2e run (`web.spec.ts`'s `{heights}` body), the acceptance `offline` step, phase D (8 of 8 as on 9 Nov), the prototype run of `furniture.spec.ts` (64), phase F (versions, the 9 Nov store, outside: only new detector files), every guard unedited | met |
| BEA-2 | Rename and recolour a kind | e2e `box-edit.spec.ts` "kind"; `test_be_max_edits.py` | met |
| BEA-3 | Shift+click, Alt frame, the many-box card, Ctrl+Z of each edit | harness `box-edit.spec.ts` (6); `select.test.ts`, `edit.test.ts`; e2e `max-send.spec.ts` (Ctrl+Z of a whole file) | met |
| BEA-4 | Names: card, tip, CSV, Max; hostile, 61 characters, Thai | `select.test.ts`, `test_be_effective.py`, `test_be_max_edits.py`, `MaxSendPanel.test.tsx`; e2e "card" | met |
| BEA-5 | Add a box (click, drag, typed size), stops Walk, replay, CSV, Max, offline | e2e "add"; the oracle test in `test_be_max_edits.py` | met |
| BEA-6 | Move mode, turn, sizes, Back; followers | harness drag; unit cases | met |
| BEA-7 | Supports and closure agree in TS and Python | `effective.test.ts` and `test_be_effective.py` on the 56 shared cases | met |
| BEA-8 | Saving: one PUT, BX's body, 412 merge with re-mint, older tab, outbox, undo kept, no nulls | `useHeightsSaver.test.tsx`, `heightsSync.test.tsx`, `test_be_put.py`; e2e "two tabs" | met |
| BEA-9 | A new version carries every edit | `test_be_carry.py`, the seed test, `pages.test.tsx`, `format.test.ts` | met |
| BEA-10 | The CSV: both copies byte-equal; today's bytes without edits | `logic.test.ts`, `test_be_effective.py`; A-1's CSV `b528bb2320ef` = v2's | met |
| BEA-11 | Max lines = the generator's; anchors once everywhere | `test_be_max_edits.py`, `test_be_max_send_block.py` (the seeded scripts, `max-scripts/`, and read only `app/data` and `%TEMP%\wt-r0\acc-9nov`); A-1 with B on two uploaded versions | met |
| BEA-12 | The Send reader on every fixture; `keys.json` | `test_be_max_send.py`, `test_be_max_send_block.py` | met |
| BEA-13 | From 3ds Max... | e2e `max-send.spec.ts` (5 real, 2 mock); `MaxSendPanel.test.tsx`, `pages.test.tsx` | met |
| BEA-14 | The offline file shows every edit; its CSV = the API's | e2e "add" (the offline part) | met |
| BEA-15 | Additive against three bases, `gen:api` stable, 40 operations | phase B; `test_openapi.py` | met |
| BEA-16 | 1366 x 768 fit | harness `furniture.spec.ts`; e2e "fit" | met |
| BEA-17 | No leak | e2e `leak.spec.ts`'s new case; `web-leak.spec.ts` with fix 1 | met |
| BEA-18 | **The 3D team's run passes** | `test_the_3d_teams_file`: skipped, and failing under `WT_INTEGRATION=1` by design | **not met: waits for the 3D team and BEM** |
| BEA-19 | The counts and the card's support warnings | `format.test.ts`, `pages.test.tsx`, `select.test.ts`; e2e "card", "fit" | met |

## 5. For the main session: the figures for the plan and the product doc (BE-16 item 4)

* **Where it stands (25 Nov):** box editing in the app is built (BE0 - BE4) and tested once, all green but the designed
  BEA-18; the review (BER) is next. The 3ds Max round trip is built and tested on modelled Send files; it is **not done
  until the 3D team's run** (BEA-18, step BEM). The early script for the team equals the app's own download of the bank's
  v2 byte for byte; `docs/boxes/FOR_3D_TEAM.md` is the final version to send with it.
* **The suites after step BE** (before it, the doors round of 18 Nov): unit **1498** (1281); builder **1211** (1201 counted
  then, with the doors golden); API **870 + 1 skipped + 1 deselected**, and with the real worker **871 + the 1 designed
  failure** (744); browser **429 e2e tests** (416) and the harness **86** (76); the prototype run of `furniture.spec.ts`
  64; the acceptance steps and the eight old versions as on 9 Nov.
* **Hours**: BE-14's estimate stands, about **122 hands-on hours** (95 - 165; 81 for the editing in the app, 41 for the
  Max round trip; +90 h on the plan's rows, already recorded on 24 Nov). The agents' working time is the main session's
  to measure from the workflow (the forecast was 13 h, 11 - 17 h). BEI's own part: reading and set-up from about 10:27,
  the run 10:31 - 12:52, the documents until about 13:00, so **about 2 h 35 min**.
* **A line for the product doc**, if wanted: "Box editing (rename, recolour, move boxes between kinds, name, add, move,
  turn, resize, undo) is built and checked; the 3ds Max round trip (Send to walkthrough) is built and waits for the 3D
  team's test in 3ds Max 2025."

## 6. Requests and notes for other steps

* **BER (the review)**: the open points of `docs/boxes/BE-GAPS.md` section 4, gathered from the steps' records: Ctrl+Z
  after a saved delete of an added box (re-mint in the app or accept in the API); a `kindEdits` entry equal to the
  drawing's kept by the viewer; Esc on the From 3ds Max panel; the Max script's tooltip text for edits other than deletes;
  the costs of `live()` with 2,000 added boxes and of the scene-moved search; R6's kept places. And from this run: item
  5's race in `rooms.spec.ts` (not BE's; a one-line hardening if the owner wants it).
* **BEM**: `test_the_3d_teams_file`'s message names the draft `docs/boxes/for-3d-team/FOR_3D_TEAM.md`; the final list is
  `docs/boxes/FOR_3D_TEAM.md` (the steps are the same). The team's files go to `fixtures/boxes/max-send/3d-team/`.
* **The main session**: send the final `FOR_3D_TEAM.md` to the 3D team with the script (or tell the owner to); BE0.md 4.1's
  request (the new `Viewer` / `FurnitureApi` members may now be made required: the viewer and the fake viewer have them
  all); the plan's and product doc's figures (section 5).

## 7. What BEI did not do

* The plan and the product doc (the main session's, BE-16 item 4): their figures are in section 5.
* The 3D team's file as a fixture: none has come.
* No commit, push or deploy; the main session commits after BEI.
