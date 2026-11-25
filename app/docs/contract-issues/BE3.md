# Contract issues and notes: BE3, the staff app of box editing and the 3ds Max round trip (24 - 25 Nov 2026)

Written only by the staff-app step BE3 (docs/boxes/BE-DESIGN.md BE-8, BE-11, BE-12). It ran beside BE1 and BE2 on the
branch `box-edit`, against BE0's contracts, the mock API and the fake viewer, with ports 5783 / 8783 (mock) / 4783 / 9783
and `WT_TMP=%TEMP%\wt-be3` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it). A first BE3 agent built
everything on 24 Nov and was cut off near the end by the account's usage limit; a second agent finished it on 25 Nov
(the checks, BE2's and BE1's requests, one ordering fix, this record). Nothing was committed, pushed or deployed; `app/data`,
`dist/` and the default cache were not touched; nothing outside `app/` was written; nothing under `PROJECT/detector/` was
touched. No server was started (the tests use the in-process mock API and the fake viewer).

## 1. What was built, file by file

### 1.1 The staff app (`apps/web/src`)

| File | What | Design |
|---|---|---|
| `lib/furnitureEdits.ts` (new, pure) | The tab's furniture record, every member: the lenient read `furnitureEditsOf` (an odd entry or member dropped, never an error, each key only when not empty, always a deep copy); one canonical form `canonicalText` / `sameFurnitureEdits` (keys sorted at every depth, numbers to 1e-6); `deletionOnly` (BX's record); `moreBody` (the five keys as a PUT sends them, empty = none); `withRemoved` (BX's meaning of a deleted-boxes map: sets and clears `removed` only); `mergeFurnitureEdits` (the 412 merge, three-way per entry: `pieceEdits` per id, `kindEdits` and `addedKinds` per key, `addedBoxes` per id, `maxScenes` per scene, `lastAdded` the highest; an added id or custom key made in both tabs with different contents minted again for this tab, its references and the heights' keys rewritten); `remintRefused` and `heightsFor` (section 3.1 and 3.2); `countEdits` (deleted, changed, added); `applyEditTo` (the note's "Apply my edit to it") | BE-3, BE-7.1, BE-8.1, BE-4 |
| `lib/heightsOutbox.ts` | The outbox entry and the saved base carry the five keys (each only when not empty; the entry's only while its edits are unsaved, marked by `pieceEdits` as before); `editsOf`, `copyEdits`, `sameEdits` read and compare deep (BX's `editText` compared nested values in insertion order; `copyEdits` was one level deep); `recordOf`, `baseOf` | BE-8.1 |
| `lib/useHeightsSaver.ts` | One saver for the heights and every furniture edit: the tab's edits are a `FurnitureEdits`, one dirty flag, one 600 ms debounce. Body `{heights}` while clean; while dirty BX's `{heights, pieceEdits}` when the tab's edits and the saved ones hold deleted boxes only, else `{heights, pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes}` (every key, empty = none). An answer that means the same is not shown again (the viewer's undo stack stays); one that differs goes to `onRemoteFurniture` (plain `setFurnitureEdits`) and, when the piece edits changed, BX's `onRemoteEdits`. A viewer event without `edits` (BX's) sets and clears `removed` only. The 412 merge, the outbox, `adopt`, `settled()` (with the five keys), the hook's new `revision()`, `sendUnsent` with the same merge. Section 3 adds the re-mint before each PUT, the heights of removed added kinds, and the record shown before the heights | BE-8.1 |
| `lib/viewerProject.ts` | `buildViewerProject` takes a sixth argument `more`: the project carries the five keys of the unsent record when the outbox has one, else the saved record's | BE-8.2 |
| `lib/maxSend.ts` (new, pure) | The panel's pure part: `readSendText` (JSON, an object, at most 2 MiB), `sectionsOf`, `outlinesOf` (the boxes of the `maxScenes` entries the file adds or changes, drawing frame), `applyDecision` ('nothing' / 'reread' / 'apply'), `changeCount`, `inverse` (the Undo of an Apply: only what the file changed and still holds the file's value goes back, the scene's entry too; boxes changed since are kept and counted; `lastAdded` never goes back; taken heights go back per kind unless typed again) | BE-2.9, BE-8.3 |
| `lib/format.ts` | The texts: `boxesEditedText` ('· 5 changed · 2 added', nothing at 0) and its title; the carried-edits note (`notCarriedEditText`, `carriedEditsHead`, `isEditsNote`, `isKeptRow`, `APPLY_MY_EDIT`, `MY_EDIT_APPLIED`; a box added by hand that the new version kept reads as kept and is counted apart, section 3.5); `previewEditsText` (BX's sentence when the record holds deletions only); `carryTickLabel`; the panel's texts (`MAX_SEND_OPEN` "From 3ds Max…", the summary, the read-as line, a height row, waiting / reading / read again / nothing, the applied line and its Undo). The comment of BX's `EDITS_PENDING_TITLE` corrected (its text is pinned and unchanged) | BE-2.7, BE-2.9, BE-4, BE-8.2 |
| `api/client.ts` | `conflictOf` reads the five keys of a 412's details too (each only when not empty) | BE-8.1 |
| `components/ViewerHost.tsx` | `onPieceEditsChange(pieceEdits, edits?)`: the event's whole record as the second argument; BX's event (no `edits`) calls with the map alone (BX's pin `ViewerHost.test.tsx:156-173` holds) | BE-8.2 |
| `components/HeightsStatus.tsx` | `BoxesEdited` `[data-testid=boxes-edited]` beside BX's `boxes-deleted` | BE-2.7 |
| `components/DownloadsMenu.tsx` | The 3ds Max script waits for any unsaved furniture change, heights included (it carries the saved heights now), with BX's tooltips while furniture edits are unsaved and the heights' tooltips otherwise | BE-8.2, BE-11.3 |
| `components/MaxSendPanel.tsx` (new) | "From 3ds Max…": the panel at the left of the viewer area (480 px, under the app bar, the carried-edits note and the applied line; no overlay; Esc, × and Cancel close it). File input (over 2 MiB or not a JSON object refused in the browser); waits for `settled()` (a change on screen is flushed first); posts `readMaxSend`; summary, read-as line with a version select for a scene built before the button, the sections as tables (Conflicts with the "App's" tick, Changes with their follow rows, Heights with "take 3ds Max's", Kept from the app, Not applied, Notes); a tick or a version change posts again; `furniture.preview` outlines the 3ds Max places; a row click shows its floor and selects (frames) the box; Apply disabled when nothing would change; a save made meanwhile reads the file again by itself and says so; an answer worked against a newer revision makes the page take that revision over first; refusals show the API's sentence, a later version's file links to it. React text only | BE-2.9, BE-8.3 |
| `pages/ProjectVersionPage.tsx` | The viewer starts from the unsent record (else the saved one); `onRemoteFurniture` -> `viewer.setFurnitureEdits` (plain); the app bar counts deleted, changed and added from the viewer's record; "From 3ds Max…" `[data-testid=max-send-open]` between Downloads and the status (versions with furniture); Apply = one undoable `setFurnitureEdits(proposed, {undoable: true})`, the taken heights, `flush()`; the line `[data-testid=max-send-applied]` until the page is left, with Undo (`maxSend.inverse`, one undoable step) and "N boxes changed since: kept"; the carried-edits note names each box's edit, with "Apply my edit to it" `[data-testid=carried-edits-apply]` on a row with a candidate (an ordinary undoable, saved edit; then "applied"; never on a kept row); a viewer made again is brought to the saver's record, then its heights (section 3.3) | BE-8.2, BE-8.3, BE-4 |
| `build/SaveStep.tsx` | The carry tick's label (`carryTickLabel`) | BE-4 |
| `build/BuildStep.tsx` | The draft preview's line counts every edit (`useCarriedBoxes` with changed and added; BX's sentence with deletions only) | BE-8.2 |

### 1.2 Tests and doubles (`apps/web/test`)

| File | What |
|---|---|
| `fake-furniture.ts` (new) | The fake viewer's furniture record without 3D: one `FurnitureEdits` normalised as the contract says (model ids, BX's closure over the model's `on`, kinds known, names 1 - 60 without control characters, places to the mm and 0.01°, w ≥ d, dropped when the model's; kind edits, added kinds from the 22 built-in kinds or `custom-<n>`, added boxes above 900, `lastAdded` never down; every key absent when empty). No support rule (the real viewer's) |
| `fake-viewer.ts` | Every BE member of `Viewer` and `FurnitureApi`, an undo stack (`viewer.undo()`), `boxeschange` 'edited' with `edits`, plain `setFurnitureEdits` clearing the stack only when the edits change, `preview` outlines, `select`; controls for mock runs: `[data-wt=fake-edit-box]` (names the first live drawn box and moves it 1 m in x, one undo step), `[data-wt=fake-add-box]`, `[data-wt=fake-undo]`, `[data-wt=fake-outlines]` (`data-count`), `[data-wt=fake-selected]` (`data-ids`); BX's `[data-wt=fake-remove-box]` as before |
| `mock-api/edits.ts` (new) | The mock PUT's checks and normalisation over the version's model: FastAPI-like 422 for a malformed member; 422 `invalid_piece_edits`; 422 `invalid_furniture_edits {problems, count}` (kinds, added kinds' keys and colours, an added id or a custom key handed out before, floors, sizes, texts); the body rule of an older tab; places normalised; BX's closure; `lastAdded` the highest |
| `mock-api/maxSend.ts` (new) | A simple `readMaxSend` over `fixtures/boxes/max-send/` (ids on the page's model, geometry from `tm` and `wlh`, the base per scene, conflicts, copies and new boxes minted from `lastAdded`, heights per kind, the refusals with the API's reason codes); it writes nothing. Not the API's `max_send.py` |
| `mock-api/core.ts` | The PUT takes the five keys (checks of `edits.ts`; heights of added kinds; `invalid_heights` for a kind the record lacks); the 3ds Max download is B (the MAXScript template read from `services/api/walkthrough_api/max_send_block.py`) then BX's filter; any other edit or a saved height: 500 `mock_no_golden` (A and the derived CSV are the API's); the `furniture-max-send` route; `setSaved` takes a whole record |
| `e2e/web-kit.ts` | `RESET_BODY` (every key empty, BE-11.3), `resetHeights` sends it; `savedRecord(projectId, n)`; `sendFixture(name)` |
| `furnitureEdits.test.ts` (new) | 15 tests (section 5) |
| `maxSend.test.ts` (new) | 8 tests |
| `MaxSendPanel.test.tsx` (new) | 11 tests |
| `be-mock.test.ts` (new) | 9 tests: B byte for byte equal to the early script for the 3D team, B on every furnished version, the PUT's keeping, the body rule, the refusals (custom keys too), readMaxSend over the fixtures |
| `fake-viewer-be.test.ts` (new) | 3 tests of the fake viewer's BE members |
| `heightsSync.test.tsx`, `useHeightsSaver.test.tsx`, `pages.test.tsx`, `format.test.ts`, `ViewerHost.test.tsx`, `viewerProject.test.ts`, `DownloadsMenu.test.tsx` | BE tests appended (14, 2, 6, 5, 1, 1) and the pins of section 2 |

## 2. Pinned or guarded tests edited on purpose

Each named by BE-11.3 for this step:

* **Downloads wait for any furniture change** (BE-8.2): `DownloadsMenu.test.tsx:78-108` (the two tests: the Max script is
  now among the files that wait while heights save or failed; was "the Max script does not"); `pages.test.tsx:334-368`
  (opening the menu: the Max script waits too, and is a link once saved).
* **Doubles**: `mock-api/core.ts` (the PUT, B on the Max download), `fake-viewer.ts` (every BE member), `web-kit.ts`
  `resetHeights` (every new key sent empty, so no spec leaves names, places or added boxes behind).
* **Not edited**: BX's saver pins in `heightsSync.test.tsx` and `useHeightsSaver.test.tsx` (only appended to);
  `ViewerHost.test.tsx:156-173`; `DownloadsMenu.test.tsx:34-39` (the three items) and `:109-129` (BX's tooltips).
* One more change in the mock's double, not a pin: `mock-api/maxSend.ts` answered `reason: 'units'` for a scene not in
  metres; the API answers `'not-metres'` (`max_send.py:407`), so the mock does too (`be-mock.test.ts` follows).

## 3. How BE3 read the design where it is silent, and its departures

### 3.1 Ctrl+Z after a saved delete of a box added by hand (BE2's note, decision 2; BE-2.5 against BE-7.1)

BE-2.5 says Ctrl+Z brings a deleted added box back in the visit; BE-7.1 refuses an added id (or custom key) at or below
the saved counter that the saved record does not hold. Once the delete is saved, the viewer's undo re-sends the old id
and the API answers 422 `invalid_furniture_edits`, which is not sent again by itself: the tab would stay "Not saved".
**Built:** `remintRefused(saved, record, heights)` mints every such id or key again above every counter and rewrites its
references (pieceEdits' and addedBoxes' kinds, a box's `copyOf`, the scenes' `boxes`, `gone` and `keys`, the heights'
keys of a re-keyed kind). The saver runs it against its base before every PUT that carries edits (`remintNow`), shows the
viewer the record (plain `setFurnitureEdits`) and, when a kind's key moved, the heights; `mergeFurnitureEdits` runs it
against what is saved now after a 412 (a box of this tab that the other tab took out); `sendUnsent` does both. Within the
600 ms (the delete not saved yet) the box keeps its id. The same path mends the Undo of an Apply whose file deleted a box
made in 3ds Max, once the Apply is saved.
**The cost, accepted:** the viewer's plain set clears its undo stack whenever the record changes (BE-9.1), so after such
a re-mint the rest of the visit's undo steps are gone, and the box comes back with a new number. Rare (an undo of a saved
delete of a box added by hand); the data stays right. See the request to BE1 in section 4.

### 3.2 The height of an added kind that went away (BE2's note, decision 4)

The PUT refuses a height of a kind the record does not have (422 `invalid_heights`). When Ctrl+Z takes away a new kind
(or a built-in kind added from "Other kinds") whose height was typed or saved, the viewer's own heights no longer name
it, but the saver's map still did. **Built:** `heightsFor` leaves out the height of every key the tab has known as an
added kind (saved, sent, from the viewer or elsewhere; a `custom-<n>` key always) that the record no longer has; the
model's kinds are never touched (an added kind is a kind the model does not have). The saver tidies its map on every
edits change and before every PUT; `sendUnsent` before every PUT.

### 3.3 The record before the heights (a fix found in this step)

The viewer's `setHeights` sets only kinds it has (`furniture/index.ts:610-617`; the fake does the same), so a height of
an added kind that arrives with the record in the same takeover was dropped when the heights went first (the saver's
`adopt`, its 412 path, and the page's sync of a viewer made again all set the heights first, as BX did when the record
could not add kinds). **Changed:** each shows the record first, then the heights. `pages.test.tsx` "a kind added
elsewhere with its height…" pins it (it fails with the old order: `{}` instead of `{'custom-1': 1200}`).

### 3.4 Other readings

* **The Max script's tooltips** while furniture edits are unsaved stay BX's texts ("The deleted boxes on screen are not
  saved …: the script would still build them"), pinned by `DownloadsMenu.test.tsx:109-129` and `box-delete.spec.ts:590`,
  also when the unsaved edit is a rename or a move. Exact for deletions only; BE did not ask to change them (for BER).
* **The panel's row click** shows the box's floor (`viewer.showFloors(floor)`, as the floor buttons do) before
  `furniture.select([id])`, which frames it (BE1: the host's select frames), so a box under an upper plate is seen.
* **Outlines**: the boxes of the `maxScenes` entries the proposed record adds or changes (every box the scene changed
  from its build or made), drawn while an answer is shown and cleared when the panel closes.
* **The applied line** is kept in the page per project, version and stamp, until the page is left; a version change
  drops it, and the note's "applied" marks likewise.
* **The mock API** stays a mock: no If-Match on the furniture PUT (as before BE), the CSV and the Max script answer 500
  `mock_no_golden` for any edit beyond deletions or a saved height (A and the derived CSV are the API's), and its
  `readMaxSend` is a simple reader with its own sentences (the panel shows whatever sentence the API gives).

### 3.5 BE1's and BE2's requests to BE3 (their records, 25 Nov)

* **BE2.md section 4, (1): a box added by hand that the new version kept.** BE2 lists it as a `notCarried` row with
  `what: ['added']`, its `newId` and a reason starting `kept; ` (BE2.md section 3 item 4), and counts it in `notCarried`.
  The note read it as "the box added here did not carry (kept; …)". **Changed:** `isKeptRow` (what 'added' and a `newId`;
  BX's deleted-box rows with a `newId` are not kept rows) reads it "Other furniture · Level 2: the box added here is kept
  as L2-other-901 (its floor's level changed from 3.70 to 3.90 m: check it)"; the head counts kept rows apart ("The edits
  of 1 box of v1 did not carry over; 1 box added by hand is kept with a note", or "2 boxes added by hand in v2 are kept
  with a note" when every row is one); a kept row never offers "Apply my edit to it". Tests: `format.test.ts` and
  `pages.test.tsx` "a box added by hand that the new version kept…".
* **BE2, (2) `proposed` is the whole record** (a member left out is empty; `heights`, when there, the whole map): the page
  already reads it so (`setFurnitureEdits` with the whole record, `setHeights` with the whole map; `applyDecision` and
  `inverse` compare whole maps). Nothing to change.
* **BE2, (3) the reason codes**: the panel shows the API's sentence for every refusal and links the version of a
  `later-version` refusal (`details.version`); the mock now answers `not-metres` as the API does (section 2).
* **BE1.md section 7, BE3 (1) - (4)**: the heights pruned to the record's kinds before a PUT (section 3.2); `edits` read
  from `boxeschange` (`ViewerHost.tsx`); a plain `setFurnitureEdits` for records from elsewhere, `{undoable: true}` for
  Apply, its Undo and "Apply my edit to it"; `furniture.select([id])` on a row click and `furniture.preview(null)` when the
  panel closes. All as built.

## 4. Requests to other steps

* **BE2 (or BER): answer 412 before the furniture checks.** `routes/furniture.py:113-129` checks the record (422
  `invalid_heights`, `invalid_piece_edits`, `invalid_furniture_edits`) before `write_overrides` compares If-Match (412).
  A stale tab (another tab saved since) whose record is refused only because of what that other tab did never sees the
  412 its merge would mend: e.g. tab A adds L1-seat-901 and deletes it (saved: no box, counter 901), tab B, not yet
  refreshed, adds a box and mints L1-seat-901 from its counter 900: B's PUT is refused as "handed out before" (422,
  not sent again by itself; its outbox entry is refused at every visit) instead of a 412 whose merge would mint 902
  (`mergeFurnitureEdits` does, section 3.1). Likewise a height of an added kind another tab took away (422
  `invalid_heights`). Suggested: compare If-Match with the saved revision first and answer 412 when it differs (the store
  still checks under its lock). The single-tab cases are mended in the app (the saver checks against its base).
* **BE1 (or BER), optional:** a plain `setFurnitureEdits` that only renames ids (the saver's re-mint, section 3.1) clears
  the undo stack; rewriting the renamed ids in the stack's `before` records would keep it.
* **BER, a choice to make: who mends Ctrl+Z after a saved delete.** BE1.md section 7 suggests the other way: the API
  accepts a number at or below `lastAdded` that is not a model id and not another added box's id (a number the viewer
  never mints, so it can only come from a box the client had), so the box comes back with its own id: no lost undo
  steps, and `maxScenes.keys` and the 3ds Max object names (built from the id) stay right. Its cost: "never handed out
  twice" (BE-7.1) holds only together with the 412-first order of the first request (a stale tab reusing a number then
  meets a 412 and its merge mints a new one). BE3 built the design's rule as written (BE2 kept it too): the app re-mints
  and rewrites `maxScenes` (but a 3ds Max scene built before the re-mint holds the old id, and its next Send does not
  find that box by its id). If BER takes BE1's way, the app's part shrinks to removing the `remintNow()` call in `send()`
  and the `remintRefused` call in `sendUnsent` (`useHeightsSaver.ts`); the merge's call can stay (it only mints what the
  merged record would otherwise reuse).
* **BE4:**
  * `box-delete.spec.ts:575-581` (**not named by BE-11.3**): "a height alone refused: … the Max script stays a link (it
    carries no heights)" now fails on purpose (BE-8.2: the script carries the saved heights and waits for any unsaved
    furniture change). New expectation: `[data-download=maxScript]` has `data-disabled` and the title
    `The furniture changes on screen are not saved (overrides.json could not be written (test)): the file would not
    carry them`; once saved, a link again (line 603 holds).
  * Named by BE-11.3 and moved by this step's doubles: `web.spec.ts:161-162` (the Max download is the stored file plus B:
    the mock serves the early script's bytes for the bank's v2, `docs/boxes/for-3d-team/Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`),
    `web.spec.ts:447-475` (the Max script waits too), `upload.spec.ts:217` (mock arm: B on the upload's script).
  * `box-delete.spec.ts`'s PUT bodies hold: a record of deletions only goes BX's `{heights, pieceEdits}` (unchanged).

## 5. Checks (25 Nov 2026, `WT_TMP=%TEMP%\wt-be3`, BE-12.1's list for BE3)

| Command | Result |
|---|---|
| `npx vitest run --project web` (whole web project, at the start of the second session) | 57 files, **610 passed** |
| the same at the end | 57 files, **624 passed**, 0 failed (`dom-safety.test.ts` included: no HTML from strings in `apps/web/src`) |
| `npm run typecheck` (the five tsconfigs), at the start and at the end | **0 errors** both times (BE1's viewer complete) |
| the new behaviour of section 3.3 against the old order (temporarily restored, then put back) | the new page test fails with the old order, passes with the new |
| grep of the test tree for BE-11.3's pin patterns (`pieceEdits:`, `toEqual({ heights`, `furnAll`, `data-wt=box-kind`, `max-script` / `maxScript`) | updated in this step: section 2; for BE4: section 4 (`box-delete.spec.ts:575-581` is the one BE-11.3 does not name); the rest are BE1's, BE2's or unchanged by the staff app |
| `git status` outside `app/` | only the `.claude/handoff/` notes (none written by BE3) |

BE3's tests at the end (all passed): `furnitureEdits.test.ts` 15, `maxSend.test.ts` 8, `MaxSendPanel.test.tsx` 11,
`be-mock.test.ts` 9, `fake-viewer-be.test.ts` 3; appended: `heightsSync.test.tsx` 14 (of 42), `useHeightsSaver.test.tsx`
2 (of 19), `pages.test.tsx` 7 (of 38, plus the pinned Downloads test), `format.test.ts` 6 (of 21), `ViewerHost.test.tsx`
1 (of 10), `viewerProject.test.ts` 1 (of 11); `DownloadsMenu.test.tsx` 2 pinned tests changed. The second session added
14 of them: `furnitureEdits.test.ts` 5, `heightsSync.test.tsx` 5, `be-mock.test.ts` 1, `pages.test.tsx` 2,
`format.test.ts` 1.

Which test proves which criterion: BEA-4 (`MaxSendPanel.test.tsx` "texts from the file and the record are text"),
BEA-8 (`heightsSync.test.tsx` and `useHeightsSaver.test.tsx`, step BE: one PUT with every key, BX's body for deletion-only
records, the 412 merge with re-mint, the outbox, an answer that means the same keeps the undo stack, and what the PUT
would refuse is never sent), BEA-9 (`pages.test.tsx` "a new version whose earlier edits did not all carry", `format.test.ts`
the note), BEA-13 (`MaxSendPanel.test.tsx`: pick, list, conflict tick, height tick, Apply, a reload starts from it, Undo
keeping a delete made after the Apply, refusals, the viewer usable beside the panel), BEA-19 (`format.test.ts`,
`pages.test.tsx` the counts). BE-8.4: `furnitureEdits.test.ts` "the kinds" (`FURNITURE_KINDS`, left as it is, names the
22 built-in kinds of `builtin-kinds.json` in the same order). The full suites and the e2e run were not run (BEI's).

## 6. What BE3 could not do

* Nothing ran against the real API or the real viewer in a browser (BE4's specs and BEI's run): the page flow is proven
  against the mock API and the fake viewer, whose record follows the contract but has no support rule.
* The 3D team's file does not exist yet (BEA-18, BEM).
* The two-tab case of section 4's first request stays a 422 until the API answers 412 first.

## 7. For BE4 and BEI

* **Test ids** (all `data-testid`): `max-send-open` (app bar, versions with furniture; `aria-pressed`), `max-send-panel`
  (`data-phase` = pick, waiting, reading, answer, problem), `max-send-file` (the file input, for `setInputFiles`),
  `max-send-status`, `max-send-reread`, `max-send-error` (role alert), `max-send-open-version` (link of a later version's
  file), `max-send-summary`, `max-send-read-as`, `max-send-version` (the select, pre-button scenes only),
  `max-send-conflicts`, `max-send-changes`, `max-send-heights`, `max-send-kept`, `max-send-not-applied`,
  `max-send-notes` (sections), `max-send-row` (`data-key`, `data-group`, `data-id`), `max-send-detail`,
  `max-send-keep-app` (`data-key`), `max-send-take-height` (`data-kind`), `max-send-nothing`, `max-send-apply`,
  `max-send-cancel`, `max-send-close`; after Apply `max-send-applied` (`data-undone` after its Undo),
  `max-send-applied-text`, `max-send-undo`; the app bar `boxes-edited` beside `boxes-deleted`; the note
  `carried-edits-line`, `carried-edits-apply` (`data-candidate`), `carried-edits-applied`.
* **The mock's data**: the bank's v2 (`bank-sampeng`, 2) reads every file of `fixtures/boxes/max-send/` through
  `readMaxSend` (`web-kit.ts` `sendFixture(name)`): `moved.json` gives one change (L1-seat-004 moved), `deleted.json`,
  `copied-twice.json` (two copies, L1-seat-901 and -902), `height-changed.json` (a seat height row 480 against 450),
  `app-moved-max-deleted.json` (a conflict after `setSaved` of an app move), and the refusals `other-project.json`,
  `units-cm.json` (`not-metres`), `scene-moved.json`, `later-version.json` (the mock's bank has no v3: `no-version`),
  `not-a-send-file.json` (422 `invalid_max_send`). The mock's Max download of the bank's v2 with nothing saved is the
  early script byte for byte. `web-kit.ts`: `RESET_BODY`, `savedRecord`, `resetHeights` (every key empty).
* **The fake viewer's controls** (mock runs): `fake-edit-box`, `fake-add-box`, `fake-undo`, `fake-outlines`
  (`data-count`), `fake-selected` (`data-ids`), and BX's `fake-remove-box`.
* **BEI**: the web project is 57 files and 624 tests at the end of BE3 alone; BE1's and BE2's changes do not touch
  `apps/web`. Section 4's first request decides whether the two-tab case is mended before the review.
