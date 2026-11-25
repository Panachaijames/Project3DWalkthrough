# Contract issues and notes: BE1, the viewer of box editing (24 - 25 Nov 2026)

Written only by the viewer step BE1 (docs/boxes/BE-DESIGN.md BE-9, the viewer side of BE-2, BE-3.6's derived view in
TypeScript, BE-5.3, the test hook; BE-12's BE1 row). Two agents did the step on the branch `box-edit`: the first on 24 Nov
(about 15:50 - 17:00), cut off by the account's usage limit with everything built and its tests green; the second on
25 Nov (08:37 - about 09:30), which took BE2's request on rule R6 (section 5), made "Back to the drawing" ask first when it
would delete a box (section 4.2), ran BE-12.1's BE1 checks once more (section 8), grepped the pins (section 3) and wrote
this note. Ports 5781 / - / 4781 / 9781, `WT_TMP=%TEMP%\wt-be1` (`WALKTHROUGH_DATA_DIR`, `WALKTHROUGH_CACHE_DIR` under it).
Nothing was committed, pushed or deployed; `app/data`, `dist/` and the default cache were not written; nothing outside
`app/` but the temp folder; nothing under `PROJECT/detector/`. No contract, config or `package.json` was touched.

## 1. What was built, file by file

**Source** (`packages/viewer/src`):

| File | What | Design |
|---|---|---|
| `furniture/effective.ts` (new) | The derived view in TypeScript, rule by rule of the case file's R0 - R10 (with Python's rounding, `str.strip()` and string order, so both languages give the same digits): `effectiveFurniture` (the contract's `EffectiveFurnitureFn`), `derive` (the same with what the viewer needs: each piece's own place after the dropping rules, the accepted rows), `effectiveOn`, `closeRemovedPlaced` (the closure with the placed exception), `canonicalEdits` (the live record: what the viewer holds, sends and compares), `normalisePlace`, `samePlace`, `nextAddedId`, `nextCustomKey`, `idNumber`, `sameEdits` / `sameDeep` (BE-8.1's one canonical compare: keys in any order, numbers within 1e-6), `copyEdits`, `maxCounters` (lastAdded never goes down), the text and colour checks. Since 25 Nov also R6's kept places (section 5). | BE-3.7, BE-9.4 |
| `furniture/builtin.ts` (new) | The 22 built-in kinds, a copy of `fixtures/boxes/builtin-kinds.json`; `builtinKind(key)`; `DEFAULT_ADD_KIND` = `other`. | BE-8.4 |
| `furniture/index.ts` | The state is the derived view of the model and the project's record. ONE change function, `change(next, source, o)`: the record is read as the live record, derived, and only what changed is put on the boxes (kind and its materials, place, floor and its group / `late` list / colliders, support and underside, deleted or back, an added box made or dropped, a kind's label and colour); then the legend, the doorways tick, bus `pieces` with `pieceEdits` (BX's deleted map) and `edits` (the whole record), and the module's listeners. Sources `removed`, `restored`, `edited`, `api`. One undo entry per step, holding the record before it. The twelve new `FurnitureApi` members (section 2), `plan` (a write as a record, not applied) and `dryRun` (what a record would do to what stands on what). The CSV: BX's text while the record holds deletions only, else the derived list. | BE-9.1 |
| `furniture/types.ts` | `ItemState` gains `e` (the derived piece now; `d` stays the model piece, or the added box as a piece), `edit`, `follows`, `added`; `KindState` gains `onTop`, `support`, `modelLabel`, `modelColour`, `added`, `used`; `FurnitureState` gains the selection's API, `edits`, `lastKind`, `onEdit`, `undoTop`; `LegendActions` the edit actions; `DryRun`, `EditEvent`, `UndoEntry`. | BE-9.1 |
| `furniture/boxes.ts` | Every box placed from its derived piece; one unit geometry and outline for every box (the module's box kit), so a box added in the visit allocates nothing on the GPU; `setKindOf` (the new kind's two materials), `setFloorOf` (group, `late` list, colliders), `dropBox` (an added box that goes leaves every list), `paintKind` (a colour change recolours the kind's materials in place), `makeKindLook`. | BE-9.1 |
| `furniture/select.ts` | The selection is an ordered list: click, Shift+click (add / take out), the Alt frame (frame.ts); one marker per box (the first in BX's group `furniture-selection`, the others in `furniture-selection-more`, at most 400); the card of one box and of several (card.ts); the re-kind's and (since 25 Nov) Back's question first (Change it / Cancel); Delete takes every selected box in one step; Ctrl+Z undoes any step; Esc ends add mode, then move mode, then the selection; M toggles Move mode; never while typing. The host's `select(ids)` frames the boxes from above (BE-2.9's row click). After a plain `setFurnitureEdits` the selection keeps the boxes that still exist. | BE-2.2, BE-2.6, BE-9.2 |
| `furniture/card.ts` (new) | The card's lines, every text through `el()` (textContent): one box (`box-title` with `box-kind` (the label, text) and `box-kind-select`; `box-name` (placeholder: the family) and the Thai note `box-name-note`; `box-family`; `box-size` "long × short × h m · floor"; `box-note`; `box-id`; `box-on` (stands on / moves with); BX's `box-cascade`; `box-stays` (placed pieces that stay when it is deleted); `box-support` (+ `box-support-text`, `box-support-ok` "Change it", `box-support-cancel`); `box-place` [`box-move` "Move (M)" / "Moving… (M)", `box-turn-left`, `box-turn-right`, `box-rot` 0 - 179°, `box-back` "Back to the drawing" (placed drawn boxes only)]; `box-dims` [`box-long`, `box-short` in mm]; `box-fold`; `box-buttons` [`box-delete`]; `box-close`); several boxes (`box-many` "7 boxes · Chair / stool 5, Table / desk 2", the kind select, Move, "Delete 7 boxes (Del)"); the kind select (the version's kinds in legend order, an optgroup "Other kinds" of the built-in kinds the version does not use, "New kind…" with a small form `box-newkind-*`); `supportText`. | BE-2.2 - 2.6, BE-9.3 |
| `furniture/frame.ts` (new) | Alt+drag: `controls.enabled` false from the press (capture phase) to the release; a 1 px dashed `box-frame` (root, z 7, no pointer events); on release every showing box whose centre projects inside is selected (with Shift: added). Below 4 px no frame. | BE-2.2, BE-9.2 |
| `furniture/move.ts` (new) | Move mode (the card's Move or M; Orbit with a selection): a drag that starts on a selected box slides the selection and its followers live on the floor's level plane, the card's line says what the drop would stand on, the release writes ONE `setPlace` by the shift `{dx, dy}` (one step; followers get no place). Every other drag turns the view. | BE-2.6, BE-9.2 |
| `furniture/add.ts` (new) | Add box (`furniture-add`): the hint `box-add-hint` names the kind; crosshair; a press whose first hit is a box selects it; on a floor plate a click places 600 × 600 mm turned 0, a drag draws the size (100 mm - 30 m, a dashed outline following); the new box selected with its card; one box unless Shift was held; Esc, the button, leaving Orbit or the replay end it. | BE-2.5, BE-9.3 |
| `furniture/preview.ts` (new) | `FurnitureApi.preview(places)`: dashed magenta outlines (drawing frame, 0.9 m high) on their floors, one group per floor in no `late` list, at most 2,000; null clears; the geometry and material are made on first use and disposed with the viewer. | BE-2.9, BE-9.2 |
| `furniture/legend.ts` | Staff only: a double-click on a kind's name renames it in place (`kind-rename`; Enter or leaving keeps, Esc cancels, '' = the drawing's name, 1 - 40 characters); a click on its swatch opens the palette `kind-palette` (30 `palette-swatch`, the browser's picker `palette-input`, magenta refused with `palette-note`); titles, pointer cursor, pencil mark; added kinds' rows after the model's (`furniture-row[data-added]`); a kind with no box keeps its row at 0; "Add box" in `furniture-add-line` just above the deleted boxes' line; the hint `furniture-edit-hint` = `EDIT_HINT`. Without `editBoxes` none of it exists. | BE-2.1, BE-2.3, BE-9.3 |
| `furniture/hover.ts` | The tip shows the box's name first (bold, `furniture-tip-name`), reads the derived piece; crosshair in add mode. | BE-2.4, BE-9.3 |
| `furniture/pick.ts` | `hitAt` (the first thing under a point: a box, a floor plate with the point, a wall), `screenOf`, `rayAt`. | BE-9.2 |
| `furniture/logic.ts` | `furnitureCsv(model, heights, removed?, edits?)`: with `edits` the derived list (`effectiveCsv`: rule R10, a trailing `name` column only when a live box has a name, the formula guard on it too). | BE-5.1 |
| `furniture/restore.ts` | The Restore list's row shows the box's name when it has one. | BE-2.4 |
| `furniture/css.ts` | The styles of the new elements. | BE-9.3 |
| `viewer.ts` | `bridgeEvents` passes `'edited'` to `boxeschange` with a deep copy of `edits`; `guardFurniture` passes the twelve new members (writes inert after dispose, answering [] / null / false; `edits` and `selected` the last state); `getFurnitureEdits` / `setFurnitureEdits`. | BE-6, BE-9.1 |
| `offline/entry.ts` | `projectOf` passes `kindEdits`, `addedKinds`, `addedBoxes`, `lastAdded` only when the file carries them (a file without them makes the same project, key for key); `maxScenes` is not passed. | BE-5.3 |
| `testhook/hook.ts` | Not changed: `window.__host.furniture` is the module's API object itself, so every new member is there (`hook.test.ts` checks it). | BE-9.4 |

**Tests and the case file** (`packages/viewer/test`):

| File | What |
|---|---|
| `fixtures/furniture/effective.cases.json` | BE1's after BE0. Grown from BE0's 25 cases to 50 (24 Nov: re-kinds between kinds that hold things and kinds that do not, followers across floors and turns, the builder's rule at ties and at the 0.10 m edge, added boxes on added desks, odd records, one case with everything) and to 56 (25 Nov: R6's kept places, section 5). R0 and R1 were made exact (Python's trimming, what a whole number is), R2 and R6 gained the kept places, the `about` lines say what was added. Format and layout BE0's. |
| `unit/furniture/effective.test.ts` (new, 72) | Every case: kinds, pieces and CSV; `canonicalEdits` a fixed point; `effectiveOn` and `closeRemovedPlaced` against the expected `on` and removed set; normalisation, ids and counters, the canonical compare, odd inputs. |
| `unit/furniture/builtin.test.ts` (new, 3) | `builtin.ts` = `fixtures/boxes/builtin-kinds.json`. |
| `unit/furniture/edit.test.ts` (new, 25) | The record (kinds, names, places, followers, added boxes), the undo table of BEA-3 (add, move, turn, size, name, kind, new kind, rename, recolour, a 3ds Max file, each undone in order), the host's plain and undoable sets, the replay, the CSV, the preview, the client's file (no control). |
| `unit/furniture/select.test.ts` (30 -> 45) | Step BE blocks at the end: several boxes and the frame, the card's controls and support warnings, Move mode, Add box, the legend's rename and palette, the tip's name; since 25 Nov Back's question (section 4.2). |
| `unit/furniture/remove.test.ts`, `install.test.ts` | Pins changed on purpose (section 3); no test added or dropped (30, 32). |
| `unit/core/viewer-events.test.ts` (4 -> 6) | `'edited'` passes with a deep copy of `edits`, `'api'` never; every new member passes through `guardFurniture` and is inert after dispose. |
| `unit/testhook/hook.test.ts` (7 -> 8) | `__host.furniture` has the new members. |
| `harness/furniture/box-edit.spec.ts` (new, 6) | In Edge with real pointer events: Shift+click and the Alt frame, the many-box card to a kind and a new kind; Move mode by a real drag (a plain drag turns the view), turn, typed sides with the folding line, Back to the drawing; Add box by a real click and a real drag (selected, stops Walk, Shift keeps adding, Esc ends); an added box in its floor's `late` list during the replay; the legend's real double-click rename and the palette; the card of one box and of several at 1366 × 768. It found two faults, fixed: the two side fields were kept one at a time (now Enter, or the focus leaving both), and Chrome's `focusout` of a redrawn field kept stale sizes (a redraw guard). |
| `harness/furniture/furniture.spec.ts` (24 -> 28) | BEA-16: at 1366 × 768 the staff panel fits with the Add box line, two added kinds and the deleted boxes' line (bank, suite, house, hotel). The old tests and their numbers untouched. |
| `harness/furniture/box-delete.spec.ts` | Not edited; runs green as a check. |

## 2. The viewer's API and events as made (BE3 and BE4 build on these)

**`Viewer`** (`viewer.ts`):

* `getFurnitureEdits(): FurnitureEdits`: a deep copy of the live record: `pieceEdits` (`removed` for the closed deleted set, as BX; `kind`, `name`, `place`), `kindEdits`, `addedKinds`, `addedBoxes`, `lastAdded`, `maxScenes` (passed through as given), each key absent when empty; `{}` without furniture.
* `setFurnitureEdits(e, o?)`: the record is read leniently (an odd member dropped) and `lastAdded` never goes below the current one. Plain: no public event (bus source `'api'`); the undo stack is cleared only when the edits really differ (lastAdded aside); the selection keeps the boxes that still exist. `{undoable: true}`: one undo step and a `boxeschange` `'edited'` (Apply, its Undo, "Apply my edit to it"). Nothing after dispose.
* BX's `getPieceEdits` / `setPieceEdits` keep their meaning: the deleted set only. `setPieceEdits` keeps every other edit and, as BX pins, always clears the undo stack.
* `boxeschange { pieceEdits, edits, source }`: `source` `'removed'` (a delete, or the undo of a restore), `'restored'` (a restore, or the undo of a delete), `'edited'` (any other edit made in the viewer, its undo, an undoable `setFurnitureEdits`); never for a plain set. `pieceEdits` is BX's deleted map (removed only, as before); `edits` the whole live record (a deep copy), always sent by the viewer of step BE.

**`FurnitureApi`** (`viewer.furniture`, and `window.__host.furniture` under the test hook; every write is inert after dispose):

| Member | As made |
|---|---|
| `edits()` / `setEdits(e, o?)` | As `getFurnitureEdits` / `setFurnitureEdits`. |
| `select(ids)` | Selects the boxes that exist, are live and whose kind is ticked, in the order given; in Orbit it frames them from above (showing the box's floor first when it is hidden or under a shown floor). Returns the ids selected. `[]` without `editBoxes` (no selection module). |
| `selected()` | The selected ids, in order. |
| `setKind(ids, key)` | `key` a kind of the version (model or added) or a built-in kind (then an `addedKinds` row is made from the built-in table). Deleted boxes ignored. One undo step; returns the ids whose kind changed. The API never asks (the card asks first when what stands on what would change). |
| `addKind(label, colour, like?)` | A new kind `custom-<n>` (n from `lastAdded.custom`): label 1 - 40, colour `#rrggbb` not magenta; height, base and flags copied from `like`, else the first selected box's kind, else "Other furniture". One step; the key or null. (The card's "New kind…" makes the kind AND moves the selection to it in one step.) |
| `editKind(key, {label?, colour?})` | Rename / recolour; label `''` = back to the drawing's name (a model kind only; an added kind has none). One step; true / false. |
| `setName(id, name)` | 0 - 60 characters after trimming, no control characters; `''` clears. One step; true / false. |
| `setPlace(ids, place)` | `place` a whole place (drawing frame; `floor` optional) for every id, or a shift `{dx, dy}` of each, or `null` = Back to the drawing (drawn boxes only). Normalised (mm, 0.01°, long side first). What stands on a moved table follows with no place of its own. One step; returns the ids that moved. |
| `addBox({floor, x, y, kind?, rot?, w?, d?, name?})` | Drawing frame; kind = the given, else the last kind used in the visit, else "Other furniture"; 0.6 × 0.6 m turned 0 by default; id `<floor>-<kind>-<n>`, n above 900 and above `lastAdded`; selected with its card. One step; the id or null. |
| `moveMode(on?)` | On, off or toggled; on only in Orbit with a selection. Returns the state; false without `editBoxes`. |
| `preview(places \| null)` | The outlines of 3ds Max places (BE-2.9); null clears. Works with or without `editBoxes`. |
| `pieces()`, `kinds()` | Pieces gain `name`, `added` (`'app'` / `'max'`), `placed`, `follows`, each only when set; kinds gain `added`. |
| `csv()` | BX's text while the record holds deletions only (byte for byte as before), else the derived list. |

**Keys** (staff, Orbit unless said): Delete (every selected box, one step; Walk and Ghost: the aimed box, as BX), Ctrl+Z (any step),
Esc (add mode, then move mode, then the selection), M (Move mode). Never while typing in a field.

## 3. Pinned and guarded files edited on purpose, and the pin grep

* `test/unit/furniture/select.test.ts:218-219` (was `:214`; BE-11.3 names `select.test.ts:207-260`): the card's children
  gain `box-title` (holding `box-kind`, still the label as text, and `box-kind-select`), `box-name`, `box-on`,
  `box-place`, `box-dims`; every pinned text of BX unchanged.
* `test/unit/furniture/remove.test.ts:355` (was `:346`; BE-11.3 names `remove.test.ts:338-348`): the hint is BE-2.1's
  text.
* `test/unit/furniture/install.test.ts:608-623` (BE-11.3 names `:595-613`): the staff legend is the plain legend plus the
  hint and, since BE, the Add box line and the rename and recolour cues (asserted both ways: present in the staff legend,
  absent from the plain one); the plain look and every other member unchanged.
* `test/unit/furniture/remove.test.ts` lines 99, 103, 301, 320, 491: **not named by BE-11.3.** BE-6 adds `edits` to every
  `pieces` and `boxeschange` event (always sent by BE code), so BX's exact `toEqual({ pieceEdits, source })` of a whole
  event fails. A helper `bxEvent` compares BX's two members exactly as before and checks that `edits.pieceEdits`' deleted
  set equals the event's `pieceEdits`: nothing BX checked is weaker.
* `test/unit/core/viewer-events.test.ts`, `test/unit/testhook/hook.test.ts`, `test/harness/furniture/furniture.spec.ts`:
  tests added only; no old line changed.

**The grep** (BE-11.3's rule, the whole test tree: `packages/viewer/test`, `apps/web/test`, `tests/e2e`):

* `boxeschange` payloads: only the viewer's own tests compare them (above); the harness `box-delete.spec.ts` maps each
  event to `[source, count]` (unaffected, green unedited); `apps/web/test`'s fake viewer (BE3's) sends `edits` too.
* `furniture-edit-hint`: its text is pinned only in `remove.test.ts:355` (changed) and `select.test.ts` (`EDIT_HINT`);
  `tests/e2e/box-delete.spec.ts:375` and the harness `box-delete.spec.ts:247` only list it among the controls a client file
  or a photo must not have (unaffected). BX's old text appears nowhere else.
* `data-wt=box-kind`: `tests/e2e/box-delete.spec.ts:301` and `:309`, `tests/e2e/leak.spec.ts:232`,
  `remove.test.ts:532, 551, 565`, the harness `box-edit.spec.ts:207`: `box-kind` stays the label as text (and the deleted
  card's text): all hold.
* `pieceEdits:` bodies and `toEqual({ heights`: the staff app's saver and the e2e specs (BE3, BE4); the viewer still emits
  BX's `pieceEdits` map, so it does not reach them.
* `maxScript` byte compares and `furnAll`: the API's and the e2e's (BE2, BE4); the viewer does not touch the Max script.
* Not edited and green: `close-removed.cases.json` (BX's 15 cases), `walk-parity.test.ts`, `logic.test.ts`,
  `csv-guard.test.ts`, `storage.test.ts`, the harness `box-delete.spec.ts`.

## 4. How BE1 read the design where it is silent, and its departures

1. **R6's kept places** (BE2's reading, made general): section 5.
2. **"Back to the drawing" asks first when it would delete a box** (25 Nov). A computer kept while its desk is deleted (a
   3ds Max file's kept dependent, or a computer moved off its desk before the desk was deleted) goes with the desk again
   when its place is taken away (R7): the box vanished at one click. The card now says "It will be deleted with Table /
   desk L1-table-005, which is deleted" with Change it / Cancel, as a re-kind that changes what stands on what does
   (BE-2.2). When nothing would be deleted Back acts at once, as before. (`DryRun.goesWith`, `card.ts` `supportText`,
   `select.ts` `backToDrawing`; a unit test.)
3. **What asks first.** BE-2.2: "a re-kind or move that changes what stands on what says so first". A re-kind asks
   (Change it / Cancel); a Move drag says it live on the card; Back asks only when it would delete (above). A turn or a
   typed size does not ask, even when a placed piece then stands elsewhere: they are single undoable steps, and a question
   on every ±90° click would be a dialog per click. The API never asks.
4. **BX's deleted map stays BX's.** `pieceEdits()`, `setPieceEdits()`, `getPieceEdits()` and the events' `pieceEdits` carry
   the deleted set only (`{removed: true}` entries), so every BX host and pin reads what it read; the rest is in `edits`.
5. **Undo.** One entry per step holding the whole record before it; Ctrl+Z puts it back, a delete's undo emits
   `'restored'` and a restore's `'removed'`, any other `'edited'`. `lastAdded` never goes down (an undo and a plain set take
   the maximum), so no id or custom key is handed out twice in the visit. The card's Undo button is BX's, on the card shown
   after a delete; BE-2.2's card of one box lists none, so the other steps undo by Ctrl+Z.
6. **Viewer-only leniency** (not in the shared case file: the API validates its models): a piece of a kind or floor the
   model does not list is left out; a model `on` naming no piece counts as no support (the piece stays as drawn, BX's
   "stands on its kind's base").
7. **Markers.** BX's group `furniture-selection` holds the first selected box's marker (BX's pins read it); the others are
   in a sibling group `furniture-selection-more`, at most 400 (BE-2.2).
8. **`maxScenes`** is passed through untouched (copied) and never edited by the viewer; the offline file does not get it.
9. **The CSV** keeps BX's own text while the record holds deletions only; the derived list otherwise. Both give the same
   bytes for deletions only (the case file's CSVs, and BE2's `test_no_edits_and_deletions_only_are_todays_list`).
10. **`box-back`** names two things, as BX left it: BX's "Back on Level 1" line (a `div` on the card of a restored box
    that is not showing) and the new "Back to the drawing" button. They never show at once; a spec that clicks the button
    should use `button[data-wt=box-back]`.

## 5. BE2's request on R6: right, and made general (25 Nov)

**The request** (`%TEMP%\wt-be2\NOTES.md`, 24 Nov): BE2 read R6 so that "a follower of a removed, unplaced support keeps its
own place, even when it equals its model place", and asked BE1 for the case and for `effective.ts` to agree.

**Why it is right.** BE-10.4 step 11: "one kept in 3ds Max whose support 3ds Max deleted gets its row's place (the placed
exception keeps it)". A computer the 3D team did not move has its drawn place to the mm. By R2 and R6 as written, that
place is "no place", and R7 deletes the computer with its desk: the reader's own proposal undoes itself, and BE-11.1's
fixture "a table deleted and its computer kept" cannot be met. The viewer had the same fault: turn a computer +90° (it is
placed), delete its desk (it stays), turn it −90° (its place is its drawn place again): it vanished on a turn.

**Why it had to go further.** BE2's first reading kept the place only when the deleted desk had no place of its own. Two
more cases have the same fault: (a) the desk was moved in the app before the scene was built, so the computer was built
where it followed the desk to; 3ds Max deletes the desk and keeps the computer: its place equals where it follows to, and
was dropped; (b) rule 2c: the computer's drawn desk was re-kinded into a kind that holds nothing, so it stands by the
builder's rule on another desk; deleting that desk and keeping the computer: its place equals its drawn place, dropped.

**The rule** (R6's new last sentences; R2 points to it): *a place that R2 or the follower sentence drops (as equal to where
the piece stands without it) is kept after all when the support the piece stands on without it, worked out with every
piece live (2a: its drawn support, placed or not; 2c: the builder's rule at its drawn place), is a piece with `removed`
true: without the place the piece would go with that support (R7), which a place of its own says it does not. The piece
then takes rule 3 at that place (placed, not following).* In short: dropping a place never deletes a box. With BX's
records (deletions only) there is no place to keep, so nothing old moves; the 50 earlier cases' expectations are unchanged.

**Made in both languages.** `effective.ts` `derive()` keeps a dropped place aside, works out pass 1, and takes the place
back for a piece whose `on` is a removed piece. BE2 (running at the same time) read it and changed
`furniture_edits.py` the same way at 08:47 on 25 Nov ("made general by the viewer step BE1 ... and followed here").

**Six new cases** (`effective.cases.json`, 50 -> 56): `follower-place-equal-to-drawn-is-none` (the desk standing: no
place); `kept-place-follower-of-deleted-desk` (BE2's own case, their Python-only test until now); `kept-place-follower-of-
deleted-moved-desk` (a); `kept-place-on-a-builder-rule-support` (b); `kept-place-stands-on-the-desk-under-it` (pass 2 finds
an added desk under it); `kept-place-deleted-with-its-desk` (both deleted: the computer's place kept with its deletion).
Their expectations were computed by `effective.ts` and by BE0's Python reference patched in `%TEMP%\wt-be1\cases\` with the
rule written the other way round (decide before dropping, not drop and take back): all 56 agree, and the 50 old ones equal
the file. BE2's `furniture_edits.effective` gives all 56 with BE2's own comparison (members in order). No disagreement is
left for BEI.

## 6. What BE1 could not do or did not do

* Nothing of the browser specs of the staff app (`tests/e2e/box-edit.spec.ts`, `max-send.spec.ts`, `leak.spec.ts`: BE4's)
  and nothing of the 3ds Max side (BEM). The viewer was tested in Node and in the harness pages in Edge only.
* BE-2.7's "Ctrl+Z undoes ... a whole 3ds Max file" is the viewer's undoable `setFurnitureEdits` (one step, tested in
  `edit.test.ts`); the panel's own Undo (the inverse patch) is BE3's.
* Not run, as the owner's way of working says: the full suites and the full e2e run (BEI's).

## 7. Requests to other steps, and open points

* **The main session** (BE0.md 4.1): the viewer implements every new `Viewer` and `FurnitureApi` member, and
  `guardFurniture` passes them all. They can be made required in the contract once BE3's fake viewer has them all too.
* **BE2 / BER, open: the undo of a saved delete of an added box is refused.** BE2's decision 2 (`%TEMP%\wt-be2\NOTES.md`):
  BE-7.1 refuses an added id at or below `lastAdded` that is not in the saved record; BE-2.5 says Ctrl+Z brings a deleted
  added box back in the visit, and the viewer brings it back as it was, id included (the record before the step). The
  saver sends a delete within a second (600 ms debounce), so "delete an added
  box, then Ctrl+Z" will usually end in 422 `invalid_furniture_edits`. The same happens after a 412 merge that keeps this
  tab's added box which the other tab deleted. The viewer cannot tell what is saved. BE1's suggestion for BER: since every
  PUT is If-Match'ed and ids are only minted above `lastAdded`, a number at or below it can only come from a box the client
  had (undo, merge); accept it when it is not a model id and not another added box's id (and keep `lastAdded` the maximum),
  rather than re-minting in the viewer (a new id would break `maxScenes.keys` and the 3ds Max names).
* **BE3**: (1) an added kind that goes (the undo of "New kind…") leaves the host's heights map holding its height; the PUT
  refuses heights of unknown kinds (BE2's note 4): prune the heights to the kinds of the record before a PUT (the viewer's
  `heights()` no longer lists it). (2) Read `edits` from `boxeschange` (always there from the real viewer); `pieceEdits` is
  BX's deleted map. (3) A plain `setFurnitureEdits` sends no event; `{undoable: true}` sends one `'edited'`. (4)
  `furniture.select(ids)` frames the boxes (the panel's row click); `furniture.preview(null)` when the panel closes.
* **BE4**: use the DOM hooks of section 1 (`card.ts`, `legend.ts`, `add.ts`, `frame.ts`) and `window.__host.furniture`;
  `harness/furniture/box-edit.spec.ts` shows the real-pointer recipes (M then a drag on the selected box; Alt held for the
  frame; a drag on a floor plate in add mode; a double-click on `kind-label`). Back to the drawing now asks first when it
  would delete a box (`box-support-ok`). For BEA-17 (no leak): every geometry and material the new modules make (the box
  kit, the add-mode outline, the preview) is tracked by the viewer's disposer.
* **BEI**: the case file has 56 cases, R2 and R6 grew; both languages pass all of them.

## 8. Checks (25 Nov 2026, after every change of this step; `WT_TMP=%TEMP%\wt-be1`, ports 5781 / 9781)

| Command | Result |
|---|---|
| `npx vitest run --project viewer` on `test/unit/{furniture, core, replay, testhook}` | **29 files, 489 passed**, 0 failed. Furniture 9 files, 274: `effective` 72, `select` 45, `logic` 35, `install` 32, `remove` 30, `edit` 25, `csv-guard` 21, `storage` 11, `builtin` 3. Core, replay, testhook 20 files, 215 (`viewer-events` 6, `hook` 8). |
| harness (Edge, `--project=harness`, port 5781): `furniture.spec.ts`, `box-delete.spec.ts`, `box-edit.spec.ts` | **37 passed** in 2.8 min: furniture 28 (24 + 4 of BEA-16), box-delete 3 (unedited), box-edit 6. |
| `npm run typecheck` | 0 errors (the five tsconfigs). |
| the case file, three ways | `effective.ts` = BE0's reference with the kept places written another way on all 56 cases; the 50 earlier cases' expectations unchanged; BE2's `furniture_edits.effective` 56 of 56 (members in order, BE2's comparison). |
| BE2's `services/api/tests/test_be_effective.py` (run read only, the API's Python, to see the shared file in BE2's own test) | 20 passed with the 56-case file. |
| `git status` outside `app/` | only the `.claude/handoff/` notes (none written by BE1). |
| `__pycache__` under `services/`, `tools/` (outside the venvs) | none. |

The first agent's runs on 24 Nov, before this step's last changes: furniture unit 267, core / replay / testhook 215, harness
box-delete 3, furniture 28, box-edit 6, typecheck 0 errors. The full suites and the e2e run were not run (BEI's).
