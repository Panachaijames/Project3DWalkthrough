# Contract issues and notes: BE4, the browser specs of box editing and the 3ds Max round trip (25 Nov 2026)

Written only by the browser-spec step BE4 (docs/boxes/BE-DESIGN.md BE-11, BE-12's BE4 row and BE-12.1). It ran on the
branch `box-edit` after BE1 (viewer), BE2 (API) and BE3 (staff app) were in, with ports 5784 (web, harness) and 8784
(API) and `WT_TMP=%TEMP%\wt-be4` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it, the e2e config's freshly
seeded store in `<WT_TMP>\data`, the offline template built into `<WT_TMP>\offline-template`). Nothing was committed,
pushed or deployed. `app/data` was only read (web.spec.ts reads the seeded bank v2 script there, as before); `dist/` and
the default cache were not written; nothing outside `app/` was written but the temp folder; nothing under
`PROJECT/detector/` was touched; no install. **No source file of BE1 - BE3 was changed**: every check passed against their
code as it is. One helper of BE3's test kit was (`apps/web/test/e2e/web-kit.ts` `download()`, section 3.1), under this
step's allowance for small integration slips.

## 1. What was built, file by file

### 1.1 `tests/e2e/box-edit.spec.ts` (new; 6 tests: 5 on the real API and viewer, 1 on the fake viewer)

The staff app's box editing in headless Edge, at 1366 x 768. The viewer's own pointer recipes (Shift+click, the Alt frame,
every Ctrl+Z of BEA-3's table) stay the harness's (`packages/viewer/test/harness/furniture/box-edit.spec.ts`, BE1's); these
tests prove the page, the saver, the real API and the files together.

| Test | What it proves | Criteria |
|---|---|---|
| kind | A kind renamed by a real double-click in the legend and recoloured from its palette (a real click on a swatch): the legend, the boxes' material and the card follow; saved as `kindEdits` (every PUT of the visit carries all seven members, BE-8.1); not counted as a changed box; after a reload as saved; the CSV's `kind_label` of all 75 seats is the new name and every other byte as before; the 3ds Max script differs from the one before in exactly three lines (line 3 "-- Walkthrough furniture edits: ... 1 kind renamed, 1 kind recoloured", the seat material's colour, the seat spinner's caption); a rename in the next visit undone by Ctrl+Z and saved back | BEA-2 |
| card | One box picked by a real click: a hostile name (`" \ <img src=x onerror=alert(1)> =cmd\|' /C calc'!A0`) typed on the card stays text (no element made, no dialog); a re-kind to a kind that holds nothing asks first ("1 piece on it will stand on the floor", Change it) and the computer then stands on the floor; Move mode (the card's button) and a real drag on the box move it (one place); +90° folds 180 to 0; each edit saved at once (`pieceEdits` entry checked after each), "· 1 changed" in the app bar; then Ctrl+Z four times, each after the last save's answer came back: the turn, the move, the kind and the name go in order and each undo is saved (so an answer that means the same keeps the viewer's undo stack, BE-8.1, between TypeScript and Python); the name again, a reload: the card shows it, the CSV has the trailing `name` column (the hostile name RFC-quoted, every other row with an empty cell), the 3ds Max line of the box differs from the one before in its object name only, `BB_L1_Furn_table_005_<ASCII form>` without `"` or `\` | BEA-3, 4, 6, 8, 19 |
| add | Add box by a real click on a floor plate (600 x 600, "Other furniture", selected with its card, add mode ended); its kind (Sofa), its sides typed (1400 x 700) and +90° on the card; a second box by a real drag in add mode (the last kind used, larger than 600 mm); a click on a box in add mode selects it and adds nothing; both are colliders and a knee-high level ray meets each; saved as `addedBoxes` (by `app`, in the order added), "· 2 added"; the CSV has two more rows ("added by hand", the drawing's columns empty) and every other row as before; the 3ds Max script has a box line for each just before `BB_wtMarkAll()` (object name `BB_L1_Furn_<kind part>_<n>`) and every drawn line as before; then a kind's rename and colour, a name, a move and a delete (through the test hook) and the offline file: every edit in its payload, the added boxes hidden while its build replay runs and drawn at its end, the kind's label and colour, the name, the move and the delete shown, no edit control, and `furniture.csv()` byte-equal to the API's CSV; after a reload as saved | BEA-5, BEA-14 |
| fit | At 1366 x 768 with two added kinds, a deleted box, an added box and a named box: the side panel on screen with no sideways overflow, its title and its end (Add box, the deleted boxes' line, Reset heights) reachable, Add box on top, the added kinds' rows "Locker (0)", "Manager chair (0)", no kind label cut; the app bar's "· 1 box deleted", "· 1 changed · 1 added", the status and "From 3ds Max…" inside the window and on top, no sideways scroll | BEA-16 |
| two tabs | Two tabs on the bank's v2: A adds a chair (saved); B, opened before, adds one too and its counter gives the same number; B's PUT meets A's save (412) and the merge gives B's box the next number (BE-8.1's re-mint); B shows both boxes; B renames a kind: saved, both boxes kept; A looks again (focus) and shows B's box and rename; A's next edit (a name) keeps them | BEA-8 |
| the fake viewer | The fake edit and add controls: one PUT each with all seven members, "· 1 changed", "· 1 changed · 1 added"; the fake undo twice sends the record back to nothing | (mock arm) |

Helpers in the file: `window.__bee` (installed with `addInitScript`; not `__bxe`, which box-delete.spec.ts declares with
another type in the same typechecked folder), `fetchFile` (section 3.1), `recordPuts`, `noDialogs`, `furnBoxes`,
`csvField`, `csvRows`, `openOffline`.

### 1.2 `tests/e2e/max-send.spec.ts` (new; 6 tests: 4 on the real API and viewer, 1 on both, 1 on the fake viewer)

"From 3ds Max…" with BE0's modelled Send files of the bank's v2 (`fixtures/boxes/max-send/`, `web-kit.ts`
`sendFixture`) picked with `setInputFiles`. Nothing timed.

| Test | What it proves | Criteria |
|---|---|---|
| pick, Apply | `moved.json`: the summary "From 3ds Max, sent 25 Nov 09:02, scene bank_send_test.max, read as v2: 1 moved", one change row for L1-seat-004, its 3ds Max place outlined in the viewer (`furniture-preview` groups), reading writes nothing; the panel is 480 px and the canvas right of it is reachable (a real drag there turns the view); a row's click selects the box; Apply: one PUT with `If-Match` = the answer's revision, the file's place and the scene's `maxScenes` entry; the panel closes, the outlines go, the line "Applied the 3ds Max file of 25 Nov 09:02: 1 change", "· 1 changed", the box moved by (1.00, 0.50) m; **Ctrl+Z undoes the whole file in one step** (box and scene base) and saves it; Apply again; a reload shows it and the line is gone; the same file read again: "no changes", Apply off | BEA-13, BEA-3 |
| Undo on the line | `second-send-2.json` (two chairs moved) applied; then a plant deleted and the file's L1-seat-004 moved again in the app; Undo on the line: the other chair back to the drawing, the scene's base gone, the delete and the later move kept ("The 3ds Max file of 25 Nov 09:54 is undone · 1 box changed since: kept"); after a reload as left | BEA-13 |
| a conflict | The case's app record saved first (L1-seat-004 moved in the app); `app-moved-max-deleted.json`: "1 conflict", the row first with "App's" unticked; ticked, the file is read again with `keepApp` = the row's key; Apply keeps the app's place (not deleted) and saves the scene's base | BEA-13 |
| a height | `height-changed.json`: "Chair / stool: 480 mm in 3ds Max, 450 mm in the app"; "take 3ds Max's" ticked, Apply saves `{seat: 480}` and the legend shows 480; Undo on the line puts the height back (`{}`, 450) | BEA-13 |
| refused files (both arms) | `other-project.json`, `units-cm.json`, `later-version.json`, `not-a-send-file.json`: the panel shows the API's own sentence for each (posted beside it through the same proxy), Apply off, no summary; the later version's link "Open v3" to `/projects/bank-sampeng/v/3` (real API; the mock answers `no-version`); a file that is not JSON: "This is not a Send to walkthrough file" (the browser's own check); no PUT, the revision unchanged; Esc closes the panel | BEA-13 |
| the fake viewer | Pick `moved.json` (the mock's reader), the fake outlines, a row selects (`fake-selected`), Apply (one PUT with the place and the scene), the line, its Undo (one PUT, the record empty again) | (mock arm) |

### 1.3 `tests/e2e/leak.spec.ts` (one test added; BEA-17)

"a viewer that edits the boxes (step BE): boxes framed with Alt, one added, a re-kind on the card, outlines, the palette,
Move and add modes on, then unmounted, leaves nothing behind": twice on one page, a viewer mounted with `editBoxes`, Level
1 seen from above, a real Alt+drag frame (the frame element shown, boxes selected, the controls on again), a box added
(selected with its card), its kind changed on the card's select (Change it when asked), 12 outlines drawn, a kind's
palette open, Move mode on, add mode on; unmounted: gpu 0 / 0, no live viewer, and the page equal to its baseline (WebGL
contexts, listener registrations on window, document and the container, `.wtv` elements, style sheets, window hooks). It
runs where the file's other tests run: the core harness page (`WT_SERVE=harness`) or the bank v2's offline file.

### 1.4 Edited on purpose: `web.spec.ts`, `upload.spec.ts`, `box-delete.spec.ts` (section 2)

## 2. Pinned and guarded tests edited on purpose, and the pin grep

1. **`web.spec.ts:164-181`** (BE-11.3 names `web.spec.ts:161`, the Max download byte-equal to the stored file). The test's
   title (164) and its check (172-181): the download is `addSend(stored, prefix, 'bank-sampeng', 2, v2.modelSha1,
   v2.stamp)` byte for byte (`apps/web/test/mock-api/core.ts`, BE3's mirror of the API's `max_send_block.add_send`), every
   stored line is in it in the same order (`storedLinesKept`, a new helper at lines 58-65, BE-11.3's replacement check),
   and its `wtInfo` line names the version; the import of `addSend` (51) and the header comment (6-7) go with it. Why:
   BE-5.2 B, the download of a version with furniture always carries the Send additions now.
2. **`web.spec.ts:467-499`** (BE-11.3 names `:447-475`, "Downloads wait for any furniture change"): a comment and the title
   (467-469); the 3ds Max script now waits with the CSV and the offline file while a typed height is refused, with the same
   tooltip (486-489); once saved all three are links again (495-497, added). Why: BE-8.2, the script carries the saved
   heights.
3. **`upload.spec.ts:213-233`** (BE-11.3 names `:215-223`: `:217` the mock arm, `:222-223` the real arm) and one import
   line (`:35`, `addSend`): both arms compare the download with the stored script plus the Send additions for the saved
   version (`e2e-bank` v1's prefix, model sha1 and stamp from the API). Only the mock arm ran (BE-12.1); the real arm's
   expected bytes rest on the TypeScript mirror equalling the API's Python, which I checked on the three profile scripts
   of `fixtures/boxes/max-scripts/` (bank-27oct, hotel-2nov and upload, the real arm's profile): byte-equal (section 6).
4. **`box-delete.spec.ts:561-591`** and the header comment (21-23) — **not named by BE-11.3** (BE3.md section 4 asked for
   it): a comment and the title (561-563), and the mock arm's "a height alone refused: ... the Max script stays a link (it
   carries no heights)" now expects the Max script disabled with the heights' tooltip "The furniture changes on screen are
   not saved (overrides.json could not be written (test)): the file would not carry them" (578-585, 588). Why: the same
   BE-8.2 change as item 2; BE-11.3 named it in `web.spec.ts`, `DownloadsMenu.test.tsx` and `pages.test.tsx` and missed
   this line. The rest of the test (BX's own tooltip once a delete is refused too, a link again once saved) is unchanged
   and green.
5. **`apps/web/test/e2e/web-kit.ts` `download()`** (BE3's file; not a pin): opens the menu again when its list does not
   show (section 3.1).

**Not changed, and green unedited** (BE-11.3's "Not changed, on purpose"): `box-delete.spec.ts`'s PUT bodies (now lines
321, 404, 409, 414, 468, 476, 550, 555), the filtered and the restored Max script (348, 422), `box-kind` as text (302,
310). `leak.spec.ts`'s three older tests are unchanged.

**The grep** (BE-11.3's rule; `tests/e2e`, besides my two new files): `pieceEdits:` bodies and `toEqual({ heights`
(`box-delete.spec.ts` above; `web.spec.ts:215, 255` `{heights}` while clean: unchanged, green), Max byte compares
(`web.spec.ts:169-181` and `upload.spec.ts:218-233` changed; `box-delete.spec.ts:348, 422` unchanged: B is constant and A
for deletions only is BX's filter), `furnAll` (none), `data-wt=box-kind` (`box-delete.spec.ts:302, 310`, `leak.spec.ts:232`,
unchanged), `maxScript` downloads elsewhere (`rooms.spec.ts:380` reads `#tread` only: unaffected, not run).

## 3. What the specs found

1. **A flaky shared helper, not the app: a Downloads menu opened just after a download sometimes closes at once.**
   `apps/web/test/e2e/web-kit.ts` `download()` (builder F's, older than BE; BE3's file now) opens the menu for each file.
   A download right after another failed this way 4 times in my runs: box-edit's first run twice, then
   `box-delete.spec.ts:348` (real run A2) and `:422` (real run A3), BX's own lines, unchanged; it passed in real run A1.
   The traces: the trigger is clicked, the click completes, and the trigger is left `aria-expanded="false"` with no list.
   Each time headless Edge loaded its own downloads bubble at that very moment: its `edge://downloads-hub/...css` "preloaded
   but not used within a few seconds" warnings reach the page's console about 3 s after the failing click, and not near
   the pairs that passed in the same traces (the bubble loads now and then after a download, not after each). The bubble
   most likely takes the focus and the non-modal Radix menu closes on it; a scratch probe with tiny downloads from a plain
   page (`%TEMP%\wt-be4\scratch\focus-after-download.cjs`) never loaded the bubble and kept the focus, so this is the
   reading of the traces, not a reproduction. Not a fault of the app: a person whose menu closes clicks again. **Fixed in the test
   kit** (a small integration slip, this step's allowance for BE1 - BE3's code): `download()` opens the menu again when
   the list does not show within 3 s (at most three times; a list that did show is closed with Escape first); everything
   else in it is as it was. **My own specs** fetch their files from the version detail's download URLs (`fetchFile`: the
   same link the menu's `<a href download>` has, through the web origin's `/api` proxy) and never depended on it; the menu
   path stays covered by `web.spec.ts` and `box-delete.spec.ts`. The launch arguments that could keep the bubble away are
   in the frozen e2e config.
2. **Esc closes the From 3ds Max panel only while the keys are in the panel.** `MaxSendPanel.tsx` handles Escape on the
   `<aside>`; with the keys on the page's body (after `setInputFiles`, which moves no focus) Esc did not close it (real
   run 2). After a pick with the file chooser the file input has the keys, so Esc works there; by the code, after a row's
   click (table rows are not focusable) the keys are on the page and Esc goes to the viewer, which clears its selection.
   Not a fault by BE-8.3's words ("Esc closes"); noted for BER. The refusal test focuses the file input first, as a real
   pick leaves it.
3. **Nothing else.** Every check against the real API, the real viewer and the staff app passed as BE1 - BE3 built them:
   the derived view and the CSV in both languages agree on the page (the offline viewer's CSV equals the API's with every
   kind of edit), the saver keeps the undo stack across the API's answers, the 412 merge re-mints, the Send reader's rows,
   ticks and refusals reach the panel, the rewriter's lines are where the design puts them.

## 4. How BE4 read the design where it is silent, and its departures

1. **Files fetched, not clicked** (section 3.1): the content is the API's either way; the menu path is web.spec.ts's and
   box-delete.spec.ts's.
2. **BEA-14 "every edit"**: one of each edit (a kind's label and colour, a name, a move, a delete, added boxes) is in the
   offline file of the add test; the rename, name, move and delete are made through the test hook there (their real input
   is the kind and card tests' and the harness's).
3. **BEA-3 in the browser**: Ctrl+Z of a name, a kind, a move and a turn (card), a rename (kind) and a whole 3ds Max file
   (max-send); the full table of edit kinds is the harness's and `edit.test.ts`'s (BE1).
4. **The two-tab test** adds its boxes through the test hook (`addBox`); the real Add box is the add test's.
5. **BEA-16** also checks the app bar (counts, status, From 3ds Max…), which the harness cannot.
6. **The mock arm is small**: the fake viewer has no 3D and the mock reader is BE3's simple one, already covered by
   `MaxSendPanel.test.tsx` and `be-mock.test.ts`; one test per spec, plus the refusals on both arms.
7. **No test counts on an added box's number or a custom key**: `lastAdded` never goes down and the shared reset keeps it,
   so ids are read from the viewer or the record. The reset leaves `lastAdded` raised in the bank v2's record; it changes
   nothing that is shown (`deletions_only` and `has_edits` ignore it), which `web.spec.ts`'s byte checks prove by passing
   after my specs in the same run.

## 5. Requests to other steps

* **BE3 / BEI / BER**: `web-kit.ts` `download()` now retries opening the menu (section 3.1): BEI should see no more of the
  flake; if it still shows, the bubble can be kept away only by a launch argument in the frozen e2e config (the main
  session's call).
* **BER**: Esc on the panel (section 3.2).
* **BEI**: before the full e2e run, the offline template and the offline files must be the viewer of step BE (`npm run
  build` or at least `npm run build:offline`): the add test's offline checks and leak.spec.ts's new test fail on a viewer
  built before BE (it ignores added boxes and has no `addBox`). `upload.spec.ts`'s real arm (the A-7 build with the
  machine run lock) was not run by BE4: its new expectation rests on section 2 item 3.

## 6. Checks (25 Nov 2026, `WT_TMP=%TEMP%\wt-be4`, ports 5784 / 8784)

| Run | What | Result |
|---|---|---|
| be-real-1 (09:27) | real arm, `box-edit.spec.ts` (first version) | add, fit, two tabs passed; kind and card failed at a second menu download in a row (section 3.1): the specs fetch since |
| be-real-2 (09:31) | real arm, `box-edit.spec.ts` + `max-send.spec.ts` | 9 passed, 1 failed (the refusal test's Esc with the keys on the page: the test now focuses the file input, section 3.2) |
| mock-1 (09:33 - 09:36) | mock arm: `box-edit`, `max-send`, `box-delete`, `upload`, `web` | **23 passed**, 17 skipped (real-arm and @app-only tests), 2.4 min |
| real-A1 (09:36 - 09:43) | real arm: `box-delete`, `box-edit`, `max-send`, `web` | **33 passed**, 4 skipped (fake-viewer tests), 6.9 min |
| (09:43) | the add test extended (BEA-14: every edit in the offline file) | the count for box-edit's real arm starts again |
| leak-h1 (09:44) | `leak.spec.ts` on the core harness page (`WT_SERVE=harness`) | **4 passed**, 34 s |
| leak-o1 (09:45) | `leak.spec.ts` on offline files made from today's viewer (`make-e2e-offline.mjs` into `<WT_TMP>\offline`) | **4 passed**, 35 s |
| real-A2 (09:45 - 09:52) | real arm, the same four files | 32 passed, 1 failed: `box-delete.spec.ts:348`, the shared `download()` flake (section 3.1); box-edit and max-send green |
| real-A3 (09:55 - 10:02) | real arm, the same four files | 32 passed, 1 failed: `box-delete.spec.ts:422`, the same flake; box-edit and max-send green |
| (10:03) | `web-kit.ts` `download()` opens the menu again when its list does not show (section 3.1) | |
| **real-A4** (10:04 - 10:11) | real arm, the same four files, the final code | **33 passed**, 4 skipped, 7.0 min (box-delete's Orbit test 66 s against 49 s in A1: the retry most likely acted) |
| **mock-2** (10:11 - 10:14) | mock arm, the same five files | **23 passed**, 17 skipped, 2.8 min |
| **leak-h2** (10:14) | `leak.spec.ts`, harness page | **4 passed**, 36 s |
| **leak-o2** (10:15) | `leak.spec.ts`, offline files | **4 passed**, 34 s |
| **real-A5** (10:15 - 10:22) | real arm, the same four files | **33 passed**, 4 skipped, 6.4 min |
| **mock-3** (10:22 - 10:25) | mock arm, the same five files | **23 passed**, 17 skipped, 2.6 min |
| `npx tsc -p tests/e2e` and `npx tsc -p apps/web/tsconfig.test.json` (part of `npm run typecheck`) | after every change | 0 errors |
| the Send additions, TypeScript against Python | `addSend` (mock-api/core.ts, through `jiti`) and `max_send_block.add_send` (the API's venv) on `fixtures/boxes/max-scripts/{bank-27oct, hotel-2nov, upload}.ms` (`%TEMP%\wt-be4\cmp\`) | byte-equal, all three |
| `__pycache__` under `services/` (outside the venvs) | after the Python check | none |
| `git status` outside `app/` | at the end | only the `.claude/handoff/` notes (none written by BE4) |

**Each arm green twice in a row with the final code**: the real arm in A4 and A5, the mock arm in mock-2 and mock-3,
`leak.spec.ts` in h1 and h2 (harness) and o1 and o2 (offline files); `leak.spec.ts` did not change between them.

Per spec, the tests' own time in the last green runs (A5, mock-3, leak-h2 / o2; the e2e config's seed of the temp store
and the servers' start come on top, about 15 s a real run): `box-edit.spec.ts` real 5 tests 75 s, mock 1 test 5 s;
`max-send.spec.ts` real 5 (4 + the refusals) 47 s, mock 2 (1 + the refusals) 6 s; `box-delete.spec.ts` real 4 tests 81 s,
mock 2 tests 10 s; `upload.spec.ts` mock arm 2 tests 63 s (the grey-family test skips itself there); `web.spec.ts` real
19 tests 169 s, mock 16 tests 65 s; `leak.spec.ts` 4 tests about 31 s an arm.

## 7. For BEI: how to run each arm (Git Bash, from `app/`)

The real arm (the e2e config's real API on a freshly seeded store in `<WT_TMP>\data`, the real viewer); the offline
template of today's viewer, given to the API (or `dist/offline-template` rebuilt by `npm run build:offline:template`):

```
npx vite build -c packages/viewer/vite.offline.config.ts --outDir "$TEMP/wt-be4/offline-template"
WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SKIP_STORE_CHECK=1 \
WALKTHROUGH_DATA_DIR="$TEMP/wt-be4/data" WALKTHROUGH_CACHE_DIR="$TEMP/wt-be4/cache" \
WALKTHROUGH_OFFLINE_TEMPLATE="$TEMP/wt-be4/offline-template/viewer-template.html" \
  npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/box-delete.spec.ts \
  tests/e2e/box-edit.spec.ts tests/e2e/max-send.spec.ts tests/e2e/web.spec.ts
```

The mock arm (the specs start the mock API on `WT_API_PORT`; the fake viewer):

```
WT_WEB_PORT=5784 WT_API_PORT=8784 WT_TMP="$TEMP/wt-be4" WT_SERVE=web WT_SKIP_STORE_CHECK=1 VITE_FAKE_VIEWER=1 \
  npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/box-edit.spec.ts \
  tests/e2e/max-send.spec.ts tests/e2e/box-delete.spec.ts tests/e2e/upload.spec.ts tests/e2e/web.spec.ts
```

`leak.spec.ts`: on the harness page (`WT_SERVE=harness WT_WEB_PORT=5784 ...`), or on offline files of today's viewer
(`WT_TMP=... node packages/viewer/test/harness/core/make-e2e-offline.mjs`, then `WT_SERVE= E2E_TARGET=app
WT_SKIP_STORE_CHECK=1 WT_OFFLINE_DIR="$TEMP/wt-be4/offline"`). In the full `npm run test:e2e` they all run on the
integration ports with `dist/` (rebuilt first), and the fake-viewer tests skip themselves. My runner script is
`%TEMP%\wt-be4\run.sh <real|mock|harness|offline> <log name> <spec paths>`; its logs are in `%TEMP%\wt-be4\logs\`.
