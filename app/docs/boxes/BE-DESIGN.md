# Box editing and the 3ds Max round trip: design (step BE)

Revised 24 Nov 2026 by the reviser after three critics (data, workflow, tests and hours), against `main` ce5837b; nothing
under PROJECT changed. Sections BE-n, acceptance criteria BEA-n. It builds on the delete-one-box step (BX:
`app/docs/boxes/DESIGN.md`, cited BX-n; its record `app/docs/contract-issues/BX.md`). Paths are under `app/` unless they
start with PROJECT. Marks: **[checked]** = read in the code (path:line) or run read-only; **[inferred]** = reasoning;
**[untested]** = 3ds Max 2025 behaviour nobody has run (each such line is on the 3D team's list, BE-13). What every
critic finding changed is in BE-17; the owner's questions are BE-15.

---

## BE-1 In short (for the owner)

**In the staff app (version page, Orbit):** **rename a kind and change its colour** in the legend (double-click the
name, click the colour square); **pick several boxes** (click, Shift+click, Alt+drag a frame); **move them to another
kind or a new one** from the card (the hotel's seat backs drawn as "Computer / monitor" become one rename); **name a
box**; **add a box** where the drawing has none ("Add box", click a floor or drag its size, then sides, turn and kind on
the card); **move and turn** any box ("Move" on the card or M, then drag; ±90° or degrees; "Back to the drawing"); what
stands on a table moves with it. Delete stays as built (BX). **Ctrl+Z undoes every edit of the visit**, a whole 3ds Max
file included. Saved with the version like the heights ("Furniture saved · 3 deleted · 5 changed · 2 added").

**In 3ds Max 2025:** every Max script downloaded from the app has a **Send to walkthrough…** button. The team builds as
before, moves, turns, resizes, deletes, copies or adds boxes (a Box on a furniture layer), and presses the button
whenever (after reopening Max: run the script again, do not press Build). It writes one small file, and gives each new
or copied box a key and fixes the floor of a box moved to another floor, so the next Send knows them: **save the scene
after a Send**. Staff press **From 3ds Max…** on the version page and pick the file: a panel beside the viewer lists
what changed (moved, turned, resized, deleted, added, heights per kind, conflicts) and shows each box; **Apply** saves it
in the same version, with **Undo**. A later Send from the same scene lists only what changed since. A box changed in
both places is a conflict (3ds Max wins unless staff tick "keep the app's"). A file of an earlier drawing version is
applied where the same box stands in the same place; a file of a later version is refused; a scene built before the
button is read as its script's version, said on the panel, and staff can pick another.

**Both ways write one record** (`overrides.json`, beside the heights, BX-3.1). So a **new version of the drawing keeps
the edits** where the same box stands in the same place (BX's rule, for every edit); **boxes added by hand are kept**
on their floor even when its level was corrected; a box the new drawing also moved is named on the new version's page
with a button to apply the edit to it (the plan's "flagged for a choice"). **The CSV, the 3ds Max script and the
client's offline file follow every edit**; the Max script starts at the saved heights.

**Cost.** About **122 hands-on developer hours** (range 95 - 165 h): about 81 h for the editing in the app and 41 h for
the Max round trip, tests, the one run, the one review and the 3D team's follow-up included. The plan has 12 h + 20 h =
32 h left for these two rows: **+90 h** (BE-14; BE-15 question 1). Agents' working time, forecast: **about 13 h
(11 - 17 h)**, one batch, tested once, reviewed once. **The Max part is done only after the 3D team's run**: a script
with the button goes to them while the app parts are built, their Send file becomes a test, and a short last step (BEM)
fixes what their run finds.

**What it does not do:** no height per box (3ds Max heights are reported per kind, with a tick to take one); no tilted,
skewed or mirrored boxes (listed or noted); no real furniture models yet. 3ds Max does not change kinds or names: a Box
on a furniture layer takes that layer's kind, a copy its original's; a Box elsewhere is not read (the button names it).
No editing in Walk, Ghost or on a phone; clients' offline files show the edits only. No direct link from 3ds Max to the
app (the file goes by hand). Nothing changes in the drawing, walls, rooms, doors, stairs, or any saved version's files.

---

## BE-2 Behaviour, step by step

### BE-2.1 Where the controls are

- Only the version page's viewer (`editBoxes`, BX-2.1) gets the controls; the draft preview and the offline file never
  do. Every saved edit is applied in all three. **Orbit only** for every new edit; Walk and Ghost keep BX's Delete. The
  `furniture-edit-hint` line reads "Click a box to edit it · Shift+click: add · Alt+drag: frame · Double-click a kind to
  rename · Walk: aim, Delete".

### BE-2.2 Picking one or several boxes (Orbit)

- **Click** picks one box (BX-2.2, unchanged); a click on empty space or a wall clears. **Shift+click** adds or takes
  out (OrbitControls pans on Shift+**drag**, not on a click: the 4 px rule decides). **Alt+drag** draws a dashed frame;
  OrbitControls ignores Alt but would rotate, so the selection module sets `controls.enabled = false` from the Alt
  pointerdown to pointerup (capture phase). On release every showing box (floor shown, kind ticked, not deleted, not
  under a shown upper plate: `pick.ts` `coverOf`) whose centre projects inside is selected; Alt+Shift+drag adds.
- **Markers**: one magenta marker per selected box (outside every `late` list), at most 400 drawn.
- **The card** (BX's top-right place, 280 px), one box: `box-kind` (the label, kept as BX pins it: `select.test.ts:207-
  260`, `box-delete.spec.ts:301`) with the select `box-kind-select` beside it; name (placeholder = the family); family;
  `long × short × h m · floor`; the note; the id (muted); "Move (M) · Turn −90° · +90° · [direction of the long side,
  0 - 179°] · Back to the drawing"; "Long side [mm] × Short side [mm]"; **Delete box (Del)**; ×. A folded value says so
  ("Shown as 1200 × 600, turned 90°: the same box"). BX's cascade line stays; a re-kind or move that changes what stands
  on what says so first ("1 piece on it will stand on the floor", "It will stand on Table / desk L1-table-005").
  Several boxes: "7 boxes · Chair / stool 5, Table / desk 2", the kind select, Move (M), **Delete 7 boxes (Del)**, ×.
  Every text from the drawing, the record or a 3ds Max file goes in through `el()` (textContent).
- The selection clears as in BX-2.3; on `setFurnitureEdits` from outside it keeps the boxes that still exist.

### BE-2.3 Kinds: rename, recolour, new kind, move boxes to a kind

- **Rename** (legend, staff only): double-click the name (title "Double-click to rename", pointer cursor, pencil mark on
  hover); Enter or blur keeps, Esc cancels; 1 - 40 characters, no control characters; empty = the drawing's name.
- **Recolour**: click the colour square (title "Click to change the colour"): 30 swatches and the browser's picker;
  magenta `#ff2bd6`, the selection colour, is refused with a word.
- **Move boxes to a kind**: the select lists the version's kinds in legend order, the added kinds, "Other kinds"
  (built-in kinds the drawing does not use, BE-8.4), then "New kind…" (name and colour; it copies height, base and flags
  of the first selected box's kind; key `custom-<n>` from the record's counter, BE-3.6). One undo step. The box takes
  the kind's colour, height, legend row and "stops Walk" tick. A kind left with no box keeps its row "(0)" (BX-2.7).
- **What stands on what** (BE-3.7): unedited drawn pieces keep the drawing's supports; what stands on a moved table moves
  with it; a moved or added piece of a "stands on things" kind stands on the table under its centre (10 cm overhang); a
  piece re-kinded into such a kind but not moved stays on the floor.

### BE-2.4 Name a box

One text box on the card, 0 - 60 characters, trimmed, no control characters, saved on blur or Enter. Shown first on the
card, in the hover tip, in the CSV's `name` column and in the 3ds Max object's name in place of the family when its
plain-ASCII form is not empty; a Thai name keeps the family there and the card says "3ds Max shows the family for names
it cannot write" (the template does the same for room names, `out/maxscript.py:24` [checked]).

### BE-2.5 Add a box

- **Add box** (`[data-wt=furniture-add]`, staff only) enters add mode for one box; the hint names the kind: "Click a
  floor to place a Chair / stool box · drag for its size · Shift+click to place more · Esc to stop"; crosshair cursor.
- A click whose first hit (boxes, walls, plates, as `pick.ts`) is a box **selects that box**. A click on a floor plate
  places a box of the last kind used (else "Other furniture"), 600 × 600 mm, turned 0°; a drag on the plate draws it
  (100 mm - 30 m). It appears selected with its card. Add mode ends after the box unless Shift was held.
- Its id is `<floor>-<kind>-<n>`, n from the record's counter (BE-3.6): above 900 and above every number ever handed
  out for that floor and kind, so never reused, even after a delete (the generator's rule, `furniture_max.py:432`
  [checked]). The id stays when its kind changes (BX-7). A collider at once if its kind stops Walk; in its floor's
  `late` list. Deleting it takes it out of the record (not in the Restore list); Ctrl+Z brings it back in the visit.

### BE-2.6 Move, turn, size, back to the drawing

- **Move** (the card's button or M) turns on move mode: a drag that starts on a selected box slides the selection on its
  floor's level plane (OrbitControls off for that drag); every other drag turns the view; Esc, M or the button ends it.
  Release saves. A plain drag never moves a box: today every Orbit drag turns the view (`select.ts:215` [checked]).
- **Turn −90° / +90°** or a typed direction turn about the centre; **long × short side** in mm resize about the centre
  (the record keeps `w ≥ d`). **Back to the drawing** removes the place edit.
- **What stands on a moved or turned table follows it** (BE-3.7 rule 2a), with no edit of its own; a piece moved on its
  own gets its own place and stands on whatever table is under it. A moved, following or added box has no doorway
  approach: "Keep doorways clear" never frees it.

### BE-2.7 Undo and the counts

- **Ctrl+Z** and the card's Undo undo the last edit of the visit, whatever it was (a whole 3ds Max file included). One
  entry per action, holding the edits before it. The stack is kept when a save's answer means the same as the tab's
  edits (one canonical form, BE-8.1); cleared only when edits really change from elsewhere (another tab, a 412 merge).
- The app bar keeps "Furniture saved" (pinned) and BX's `boxes-deleted`; a new `boxes-edited` reads "· 5 changed · 2
  added" (hidden at 0; "changed" = drawn boxes with a kind, name or place edit).

### BE-2.8 The 3ds Max side: the Send to walkthrough button

1. **Get the script** from Downloads: every Max script of a version with furniture carries the Send additions, made by
   the API at download (BE-5.2 B); the stored script is unchanged.
2. **Build** as before (new empty scene, BUILD THE MODEL; or "Furniture boxes only"). Each box built gets `<PX>_wtBuilt`
   (where it was built, read back from the box) and `<PX>_wtName` (its name then); a hidden point `<PX>_WALKTHROUGH` on
   `<PX>_Datums` records the project, version, model sha1 and stamp, a new scene key and the ids built (every run
   replaces them). The furniture layer of every floor and kind is made, empty ones too.
3. **Arrange**: move, turn about Z, resize (Modify panel or Scale), delete, copy (Shift+drag, Edit > Clone), group,
   rename, hide. New boxes: a Box made on a furniture layer (`BB_L1_Furn_Seat`: set it current first), or a copy.
4. **Send**: run the script again if Max was closed (do not press Build), press **Send to walkthrough…**, choose where to
   save (`<project>_v<n>_send_<yyyymmdd-hhmm>.json`). Before writing, the button gives each new box and each copy a key
   (`<PX>_wtKey`) and sets `<PX>_floor` / `<PX>_base` on a box now on another floor, so "Update levels and heights",
   which moves every object by those two (`out/maxscript.py:323-332` [checked]), keeps it there. The message: boxes
   read, Boxes skipped (not on a furniture layer, by name), the file's place, and "Save the scene now" when it wrote.
5. The team gives the file to staff. **Sending again** after more work is the normal rhythm.

To bring staff's later edits into a scene: Send, staff Apply, download again, delete the `<PX>_*_Furn_*` objects, run
"Furniture boxes only" (it refuses a scene that still has boxes, `furniture_max.py:309-315` [checked]). The button reads
every object with `<PX>_furnId` or `<PX>_wtKey` and every object whose base object is a Box on a furniture layer; all
arithmetic is done by the API, in tested Python (BE-10.3 - 10.4).

### BE-2.9 Bringing the file into the app, and "what changed"

1. **From 3ds Max…** on the version page's app bar (beside Downloads; shown when the version has furniture) opens a
   panel at the left of the viewer, with no dark overlay, so the viewer stays usable. Staff pick the `.json` (at most
   2 MiB, `file.text()`); the page posts it to `readMaxSend` (BE-7.2), which answers the list and writes nothing.
2. The panel shows:
   - the summary: "From 3ds Max, sent 25 Nov 14:03, scene bank_furn.max, read as v2: 12 moved · 3 turned · 2 resized ·
     4 deleted · 5 added (2 copies) · 1 to another floor · 1 conflict · 3 not applied";
   - **Conflicts** first: the same box changed in 3ds Max and in the app since the scene's base, a delete on one side
     and a change on the other included; a tick "keep the app's" (off: 3ds Max wins);
   - **Changes**: one row per box (kind, name or family, floor, what: moved 1.24 m, turned 90°, 1200 × 600 → 1400 × 600,
     deleted, added, copied from L1-seat-004, to Level 2); then what follows from them: "deleted with Table / desk
     L1-table-005", "now stands on the floor", "moves with its table", "stays where it was; its table moved";
   - **Heights**: one row per kind whose 3ds Max height differs ("Chair / stool: 800 mm in 3ds Max, 820 mm in the
     app"), a tick "take 3ds Max's" (off);
   - **Kept from the app**: changed in the app since, not in 3ds Max (nothing to do);
   - **Not applied**, with the reason: tilted, skewed, not found in this version, below every floor;
   - **Notes**: a mirrored box (applied, the mirror is not), a box's own height, a new box's height (ignored), a Box on an
     unknown kind layer (Other furniture), Boxes the button skipped, a scene built before the button ("read as v2
     because …", a version select), a file of an earlier version.
   - A row's click selects that box and frames it from above; while the panel is open, the 3ds Max place of every
     changed or new box is drawn as an outline in the viewer.
3. **Apply** puts the proposed edits into the viewer as one undoable step and into the page's saver (one PUT,
   If-Match). If the furniture changed while the panel was open, the panel reads the file again by itself and says so.
   **Cancel** changes nothing.
4. After Apply, a line under the app bar reads "Applied the 3ds Max file of 25 Nov 14:03: 26 changes · Undo" until the
   page is left. Undo puts back only what the file changed and still holds the file's value; edits made since stay and
   are named ("3 boxes changed since: kept").
5. **Refused files** (a sentence each, nothing applied): not a Send file; another project; another model prefix; units
   not metres; a version that does not exist or was deleted; a model that matches no version of the project; a file of a
   later version than the page's ("This file is from v3: open v3"); a scene moved as a whole without its hidden datum
   ("Every box has moved by 12.40, −3.10 m since the build: move BB_ORIGIN_DWG (hidden, layer BB_Datums) with it and
   send again"); a scene whose boxes are not the boxes of the version it names.

---

## BE-3 The record, field by field

### BE-3.1 Where

`versions/<n>/overrides.json`, the BX file: same `format: walkthrough-overrides/1`, revision, lock, If-Match, saver,
outbox and 412 (BX-3.1, `store/local.py:343-362` [checked]). Five sibling keys join `heights` and `pieceEdits`, and
`PieceEdit` gains three optional members. Every key is absent when empty and no entry is ever written or answered with
nulls (by hand in the store, as BX; `exclude_if` in the API's models, BE-6), so a file with only heights, or only BX's
deletions, keeps its bytes.

```json
{ "format": "walkthrough-overrides/1",
  "heights": { "seat": 820, "custom-1": 1100 },
  "pieceEdits": {
    "L1-computer-001": { "removed": true },
    "L1-seat-004": { "kind": "custom-1", "name": "Manager's chair",
                     "place": { "x": 5.612, "y": -4.980, "rot": 90.0, "w": 0.62, "d": 0.6 } },
    "L2-table-003": { "place": { "floor": "L1", "x": 12.0, "y": 3.5, "rot": 0.0, "w": 1.6, "d": 0.8 } } },
  "kindEdits": { "computer": { "label": "Seat back" }, "seat": { "colour": "#d35400" } },
  "addedKinds": [ { "key": "custom-1", "label": "Manager's chair", "colour": "#16a085", "height": 1100, "base": 0,
                    "onTop": false, "support": false, "blocks": true } ],
  "addedBoxes": [ { "id": "L1-seat-901", "floor": "L1", "kind": "seat", "x": 7.1, "y": -2.0, "rot": 0.0, "w": 0.6,
                    "d": 0.6, "by": "max", "maxKey": "k7f3a9-12" } ],
  "lastAdded": { "L1-seat": 901, "custom": 1 },
  "maxScenes": { "k7f3a9": { "sent": "2026-11-25T07:01:00Z",
                             "boxes": { "L1-seat-004": [5.612, -4.98, 90.0, 0.62, 0.6, "L1"],
                                        "k7f3a9-12": [7.1, -2.0, 0.0, 0.6, 0.6, "L1"] },
                             "gone": ["L1-computer-001"], "keys": { "k7f3a9-12": "L1-seat-901" } } },
  "revision": 12, "updatedAt": "2026-11-25T07:03:00Z" }
```

### BE-3.2 `pieceEdits[<model piece id>]` (BX's map; keys are pieces of this version's model only)

| Field | Type | Meaning, rules |
|---|---|---|
| `removed` | `true` | BX, unchanged: deleted with the closure (BE-3.7). |
| `kind` | kind key | The box's kind instead of the model's: a key of `model.furnitureKinds` or of `addedKinds`. Equal to the model's: dropped. The id keeps its old kind part. |
| `name` | string, 1 - 60 | Staff's name. Trimmed; no control characters; untrusted text everywhere. Empty: dropped. |
| `place` | object | Where the box stands instead of the model's: `x`, `y` (metres, **drawing frame** = model + `offset`, as the CSV's `x_m`/`y_m`; to the mm), `rot` (degrees, 0.01, in [0, 180), [0, 90) when w − d < 1 mm: the fold of `furniture_kit.finish()`, `furniture_kit.py:377-379` [checked]), `w ≥ d` (when d > w they swap and rot gains 90°: BE's own rule; `finish()` folds but does not swap [checked]), 0.01 - 30 m, optional `floor` (a floor key, only when it differs from the piece's). Equal within 1 mm and 0.01° to the model's place, or for a follower to where it follows to: dropped. |

An entry with nothing left is dropped. A `removed` entry keeps its other fields (a restore brings back the edited box).

### BE-3.3 `kindEdits[<kind key>]` (keys of the model's kinds only)

| Field | Type | Rules |
|---|---|---|
| `label` | string 1 - 40 | Replaces the model's label everywhere (legend, card, tip, CSV `kind_label`, Max spinner caption). Equal to the model's: dropped. |
| `colour` | `#rrggbb` lower case | Not `#ff2bd6`. Equal to the model's: dropped. |

### BE-3.4 `addedKinds[]` (kinds the model does not have; legend, CSV and Max order = this list's, after the model's)

`{key, label, colour, height, base, onTop, support, blocks}`, all required: the shape of `FurnitureKind` without `count`
(`contracts.ts:155-158` [checked by the designer]). `key`: `custom-<n>` (n from `lastAdded.custom`, BE-3.6) or one of the
22 built-in keys the model does not use (its row starts from the built-in table, BE-8.4). `height` and `base` in whole mm
(10 - 5000, 0 - 5000; a typed height goes in `heights` like any other). At most 40. Renaming or recolouring an added
kind edits its row. An added kind that no box uses is dropped when the version is carried (BE-4).

### BE-3.5 `addedBoxes[]` (boxes that are not in the drawing; in the order added)

`id` `<floor>-<kind at creation>-<n>` (n from `lastAdded`, BE-3.6; unique against the model and the other added boxes;
kept when the kind changes); `floor` (a floor key); `kind` (a model kind or an added kind); `x`, `y`, `rot`, `w`, `d` (as
`place`); optional `name` (as BE-3.2), `family` (of the box it was copied from in 3ds Max, so the model swap by family
finds it), `copyOf` (that box's id); `by` `"app"` or `"max"` (card, CSV `note`); optional `maxKey` `<scene key>-<n>`, the
key 3ds Max holds for a box made or copied there (BE-10.3), so a later Send from that scene finds it. At most 2,000.
Deleting one removes it from the list.

### BE-3.6 `lastAdded` and `maxScenes`

- **`lastAdded`** `{"<floor>-<kind>": n, "custom": n}`: the highest number handed out in this version, per id prefix
  (read from the id's text) and for custom kinds. The server keeps it as the maximum of what was saved and every number
  in the record, so it never goes down and no id or key is handed out twice. The viewer, the Send reader and the PUT's
  check mint from it (BE-7.1).
- **`maxScenes`** `{<scene key>: {sent, boxes {<id or key>: [x, y, rot, w, d, floor]}, gone [...], keys {<key>: <id>}}}`:
  for each 3ds Max scene whose Send was applied in this version, what the scene held then: the place of every box it
  had changed from its build or made (drawing frame), the built boxes it had deleted, and which added box each of its
  keys became. It is the base the next Send from that scene is compared with (BE-10.4 step 8), so a second Send lists
  only what changed since. Written only by Apply and put back by its Undo; at most 8 scenes (the oldest `sent`
  dropped); the viewer passes it through untouched; not carried into a new version (BE-4).

### BE-3.7 The derived view: one function in each language, one case file

Everything that shows furniture reads one derived view of `model + record`, so the viewer, the CSV, the Max rewriter,
the carry and the Send reader agree box for box: `effectiveFurniture(model, record) -> {kinds, pieces}` (TS
`furniture/effective.ts`, Python `furniture_edits.effective`), tested against `effective.cases.json` (BE-11.1).

- **Kinds**: the model's kinds in order with `kindEdits` applied, then `addedKinds`; each with its effective height (the
  saved height, else its own) and a live count.
- **Pieces**: the model's pieces with `kind`, `name` and `place` applied (x, y back to the model frame by `offset`),
  followers moved with their support (rule 2a), then the added boxes as pieces (`block`, `layer`, `handle` = `''`, `n` =
  0, `approach` = `[]`, `note` "added by hand" / "added in 3ds Max"); a moved or following piece's `approach` is `[]`.
- **Supports** (`on`) of a live piece P, the rule that keeps every output consistent:
  1. P's kind is not `onTop`, or is a `support` kind: nothing.
  2. P is a drawn piece without a place edit:
     a. its model `on` names a live piece S still of a support kind: S. P **follows** S: when S has a place edit, P's
        place is its model place carried by S's move (turned by S's change of direction about S's model centre, then
        shifted to S's new centre, on S's floor);
     b. its model `on` is null, or its model kind was not `onTop` (it was re-kinded into such a kind): nothing; it stays
        as drawn (a chair re-kinded to "computer" under a desk does not jump onto the desk);
     c. otherwise (S re-kinded into a kind that holds nothing): the builder's rule at P's place.
  3. P has a place edit or is added: the builder's rule at its place: the nearest live support on its floor whose box
     holds its centre or lies within 10 cm, the smaller box on a tie, then the lower id (`furniture_kit.py:315-327`
     [checked]); none: nothing.
  With BX's records (deletions only) every live piece takes rule 1, 2a or 2b, which is the model's `on`, so nothing old
  moves [inferred: the closure leaves no live piece whose model support is deleted].
- **Closure** (BX-2.5 with BX-7's announced exception): removing S removes every live drawn piece without a place edit
  whose derived `on` is S (its followers). A placed or added piece on S stays (it was put there on purpose) and stands by
  rule 3. With no place edits this is BX's `close_removed` exactly; `close-removed.cases.json`'s 15 cases pass unedited.
- Order: the furniture list's order (floor in model order, kind in the effective kinds' order, id).

---

## BE-4 Carry-over into a new version of the drawing

Runs where BX's carry runs: `LocalStore.create_version` when `carry_overrides_from` is set, and the seed's re-map.
**The gates change** [checked]: today the carry runs only when the old record has `pieceEdits` (`store/local.py:545`),
`overrides.json` is written only when heights or carried deletions exist (`:550`), the seed re-maps only when
`pieceEdits` exist (`seed/build.py:297`) and rebuilds the record from heights and `pieceEdits` only (`:306-308`), and
`piece_edits.carry_into` answers None when no deletion is live (`piece_edits.py:346`; a record with only a kind and a
name gives None: the critic's script, re-run). BE: the pure `furniture_edits.carry(old_model, old_record, new_model) ->
(new record parts, carried-edits record)` runs whenever any of `pieceEdits`, `kindEdits`, `addedKinds`, `addedBoxes` is
non-empty; `overrides.json` is written when the heights or any carried part is non-empty; `carried-edits.json` whenever
the old record had any edit; the seed does the same and rebuilds the whole record. For a record with deletions only it
returns BX's result exactly (`test_bx_piece_edits.py:443-632` stay green unedited). `carry_heights` stays.

| What | Rule |
|---|---|
| Floors, edited drawn boxes | BX's `floor_map` (`piece_edits.py:199-216` [checked]): same stack, level within 10 mm, one to one, never by key. |
| Floors, added boxes | `floor_map`; else the floor at the same position in the same stack when the stack's floor count is unchanged; else the nearest level in the same stack, with a note ("its floor's level changed from 3.70 to 3.90 m: check it"). Not kept only when no floor of its stack is left [checked: bank v2 with L2 raised 0.20 m gives `floor_map` {'L1': 'L1'}: L2's added boxes would have been dropped]. |
| Edited drawn boxes | Matched by the box's **model** fingerprint (floor by level, family, centre within 10 mm, w and d within 10 mm, turn within 0.5°; one to one both ways; `piece_edits.py:218-312` [checked]): never by the edited place, never by id. `removed` is carried for **tops** found with the old **derived** `on` (a piece that went with its derived support is not a top), then closed with the new derived view; `kind`, `name`, `place` for every matched box. |
| `place` | Kept (drawing frame); its `floor` mapped through `floor_map` (no pair: not carried, "its floor changed"). |
| `kind` | Carried when the kind exists in the new version: a model kind, a carried added kind, or a built-in kind the new model lacks, which then becomes an `addedKinds` row from the built-in table with its old `kindEdits` label and colour and its old saved height; else not carried ("its kind is gone"). |
| `kindEdits` | By key when the new model has the kind (or it became an added kind, above); else dropped and listed. |
| `addedKinds` | Carried when a carried box uses it. A row whose built-in key the new model now has is dropped; its label or colour, if they differ from the new model's, become `kindEdits`. An added kind no box uses: dropped (`kindsDropped`). |
| `addedBoxes` | **Kept** (plan 2.5) on the paired floor (above), same drawing-frame place. Id kept unless the new model or another added box has it, or its floor part no longer names its floor's key: then re-minted from the counter (recorded in `added`). A drawn box of the same kind within 10 cm and 5 cm of size is named in the note; both stay. |
| A moved drawing | Per paired floor, when fewer than half of the old floor's model pieces (and at least 5) match a new piece by fingerprint, the drawing moved there: the added boxes keep their numbers and each is listed "the drawing moved: check its place"; the measured shift (median offset of same-family nearest pairs) goes in `carried-edits.json` `shift {floor: [dx, dy]}` for a later step; nothing is moved by it. |
| `lastAdded` | The old counter, raised to the new model's numbers. |
| `maxScenes` | Not carried: a new version's boxes need a new build of the scene; a Send file of the older version is mapped (BE-10.4 step 2). |
| Heights | As today (`carry_heights`), plus the heights of carried added kinds (built-in kinds turned added included). |

- **The record of the carry**, `source/carried-edits.json` (BX-5.1), keeps its format name and fields and gains
  optional ones: `added {old id: new id}`, `kindsDropped`, `shift`, and on each `notCarried` row `what` (`deleted` when
  absent, as every BX row; else `kind`, `name`, `place`, `added`), `edit` (the old entry: its kind, name and place, or
  the whole added box) and `candidate`: the one box of the new version of the same family within 1 m of the old model
  place on the paired floor that no carried edit and no other row claims (else absent). Readers are lenient
  (`carried_note`, `piece_edits.py:381-400`), so BX's code reading a BE record loses nothing it knew.
- **The note on the new version's page** (BX's amber note, `ProjectVersionPage.tsx:203-248`): one line per box that did
  not carry, naming the edit: "Chair / stool · Mollie chair · Level 1: its move did not carry (not found in the new
  drawing)". **The choice** (plan, 9 Nov: "a piece the new drawing also moved is flagged for a choice"): a row with a
  candidate has a button "Apply my edit to it", which applies the stored kind, name and place to the candidate as an
  ordinary edit (undoable, saved) and then reads "applied"; leaving it keeps the drawing's. `NotCarriedBox` gains
  `what`, `edit`, `candidate` (BE-6).
- **Why moved boxes carry by the drawing's place**: a moved box is still "that drawn chair"; if the office redraws it
  elsewhere, the edit is offered, not guessed (BX-5.1's U-10.6 principle: a unique match or a flag).
- **The Save step's tick** keeps its meaning; label "Carry the furniture heights and edits of v<n> (deleted, moved,
  renamed and added boxes) where the new drawing has the same box in the same place; boxes added by hand are kept"
  (`SaveStep.tsx:110-115`, not pinned); the draft preview's line counts every edit (`BuildStep.tsx:56-62`). The seed
  re-maps with the same function when a `modelSha1` changed; `--reset-overrides` drops it all.

---

## BE-5 The outputs

### BE-5.1 The furniture list (CSV)

Both copies (`furniture_csv.py`, the viewer's `furnitureCsv`) take the derived view, one row per live box in the list's
order; byte-equal to each other on every case and to today when the record holds nothing beyond deletions. A re-kinded
box has its new `kind`, `kind_label`, `height_mm`, `base_mm`, `on_top_of`; a moved or following box its new `x_m`,
`y_m`, `width_mm`, `depth_mm`, `rotation_deg`; an added box empty `block`, `layer`, `dxf_handle`, `merged` 0, `note`
"added by hand" / "added in 3ds Max (copy of L1-seat-004)". A trailing **`name`** column only when a live box has a
name, so lists without names keep their 18 columns and bytes (`furniture_csv.py:28-29`); the formula guard covers it.

### BE-5.2 The 3ds Max script

The download stays a transform of the stored script, never a regeneration (the API never imports the builder; the
generator is vendored and pinned: BX-4) [checked: `routes/downloads.py:38-59`, `piece_edits.py:403-449`]. Every anchor
must occur exactly once (else 500 `store_error` "the 3ds Max script does not match its model", BX's counted match).
B is applied first, then A.

**A. The edits** (`max_edits.py`, BE2's; only when the record holds an edit or a saved height):

1. Deleted boxes: BX's `filter_max_script`, unchanged, with its line-3 comment.
2. Every box whose line would change (kind, place, floor, name, support, following): its `<PX>_furnBox` line written
   again from the derived piece with the generator's number formats (`furniture_max.py:100-123` [checked], copied). The
   object name is `<PX>_<id's floor>_Furn_<id's kind>_<id's number>_<name's ASCII form if not empty, else the family>`,
   the three parts found by matching the id against the version's floor and kind keys (never by splitting on "-": kind
   keys hold hyphens); unique because the id is, as the generator's own names (`furniture_max.py:432-435` [checked]).
   `supId` / `supKind` from the derived `on`.
3. Added boxes: one call line each, just before the `    <PX>_wtMarkAll()` line that B.2 puts at the end of
   `<PX>_furnAll`'s body, so the anchor exists even when every drawn box is deleted; family `none` unless copied.
4. Kinds the script lacks (added kinds, an unused built-in kind): appended to the four arrays (`global <PX>_furnKeys /
   Layers / Bases / Heights`), one material line after the last `append <PX>_furnMats`, one spinner after the last
   `spinner fh<n>`, one `(fh<k>.value / 1000.0)` in both read lines. When the spinner count is odd, the last spinner
   first gains `across:2 ` (the generator's rule, `furniture_max.py:457-458`; the suite and both test-banks have 13
   spinners, 6 with `across:2` [checked]).
5. Recolours: the material line's colour; renames: the spinner caption (`furniture_max.py:123`'s rule); saved heights:
   each spinner's start value. So the Max boxes start at the app's heights (DESIGN 18.7's gap closed).
6. Line 3: BX's sentence when the edits are deletions only; else "-- Walkthrough furniture edits: 3 boxes left out (…),
   5 changed, 2 added, 1 kind renamed."

**B. The Send additions** (`max_send_block.py`, BE0's: the MAXScript text and its insertion, shared by the download
and the early script of BE-10.2; always, when the script has furniture boxes; each anchor occurs once and the read line
twice in all seven stored scripts with furniture in `app/data` [checked, read-only]; the bank's v1 gets nothing):

1. Before `fn <PX>_furnAll =`: the functions of BE-10.3 and `<PX>_wtInfo = #("<project>", <version>, "<model sha1, 40
   hex>", "<stamp>")`, constant for the version: **no revision**, so a save never changes B and BX's byte pins of the
   filtered script still hold (BE-11.3).
2. As the last line of `<PX>_furnAll`'s body: `    <PX>_wtMarkAll()` (runs in Build and in "Furniture boxes only").
3. After `        button fap "Apply furniture heights" width:300`: `        button wtSend "Send to walkthrough..." width:300`.
4. Before the rollout's closing `)` (the line before `createDialog <PX>_UI`): `    on wtSend pressed do <PX>_wtSend()`.

ASCII, CRLF. **What this changes on purpose**: BX promised the Max download as stored when nothing is deleted; now
every download of a version with furniture gains B (about 260 lines), so BE-11.3's pins check "every stored line kept,
in order, plus the known additions". The stored file, `test_r_old_rule.py` and the generator's goldens do not move.

### BE-5.3 The offline file

No change in `offline.py` or `make-offline.mjs`: the raw `overrides.json` is embedded (BX-4); `offline/entry.ts` passes
the new keys only when present (`entry.ts:31-44`), so a file without them makes the same project; `maxScenes` is
ignored. The client's legend comes from the derived view (live-only); no edit control; its CSV is BE-5.1's.

---

## BE-6 The contract change (one scaffold step, BE0, recorded in `docs/contract-issues/BE0.md`)

Additive only, authorised by the main session as for DEL and BX. Nothing is renamed, made required or retyped.

**`docs/contracts.ts` = `packages/viewer/src/contracts.ts`** (byte-equal):

| Member | Change |
|---|---|
| `PiecePlace` (new) | `{ x: number; y: number; rot: number; w: number; d: number; floor?: FloorKey }` (drawing frame) |
| `PieceEdit` | `{ removed?: true; kind?: string; name?: string; place?: PiecePlace }` (`contracts.ts:373` [checked]) |
| `KindEdit`, `AddedKind`, `AddedBox`, `MaxScene` (new) | BE-3.3 - 3.6 |
| `FurnitureEdits` (new) | `{ pieceEdits?; kindEdits?; addedKinds?; addedBoxes?; lastAdded?: Record<string, number>; maxScenes?: Record<string, MaxScene> }` |
| `HeightOverridesFile`, `ViewerProject` | the five new keys, optional |
| `ViewerEvents.boxeschange`, `InternalEvents.pieces` | payload gains `edits?: FurnitureEdits` (always sent by BE code); `source` gains `'edited'`. No new public event. |
| `Viewer` | `getFurnitureEdits()`, `setFurnitureEdits(e, o?: { undoable?: true })`: plain = from the host (no event; the undo stack cleared only when the edits really change); `undoable` = one undo entry and a `boxeschange` `'edited'` (Apply, its Undo, the note's "Apply my edit"). BX's `getPieceEdits` / `setPieceEdits` stay and touch `pieceEdits` only. |
| `FurnitureApi` | `edits()`, `setEdits(e, o?)`, `select(ids)`, `selected()`, `setKind(ids, key)`, `addKind(label, colour, like?)`, `editKind(key, {label?, colour?})`, `setName(id, name)`, `setPlace(ids, place \| null)`, `addBox(box)`, `moveMode(on?)`, `preview(places \| null)` (outlines) |
| `FurniturePieceView` | `name?`, `added?: 'app' \| 'max'`, `placed?: true`, `follows?: string` (present only when set) |
| `FurnitureKindView` | `added?: true` |
| `FurnitureCsv` | `(model, heights, removed?, edits?: FurnitureEdits) => string` (`contracts.ts:981` [checked]) |
| `EffectiveFurniture` (new) | the derived view's shape and its function type (BE-3.7) |

Typed literals that gain stubs: `core/viewer-events.test.ts:45`, `test/unit/replay/replay.test.ts:45` (D-owned, as in
BX), `apps/web/test/fake-viewer.ts`. `ResolvedOptions` and `test/harness/context.ts` do not change.

**`models.py`**: `PiecePlace`, `KindEdit`, `AddedKind`, `AddedBox`, `MaxScene` (all `extra='forbid'`); `PieceEdit` gains
`kind`, `name`, `place`. **Every optional member is left out of the answer when None** (`PieceEdit.removed` included,
`PiecePlace.floor`, `AddedBox`'s and `NotCarriedBox`'s optional ones): `Field(exclude_if=lambda v: v is None)`, the
precedent `NotCarriedBox.new_id` (`models.py:132` [checked]). Without it every entry carries `"kind": null, "name":
null, "place": null` (`ApiModel` has no `exclude_none`, `models.py:21-22` [checked]; the critic's subclass of the real
`PieceEdit` prints them, re-run). `HeightOverrides` gains the five keys, each **left out when empty** (as
`VersionDetail.carried_edits`); `HeightsUpdate` gains them as `None = keep`; `NotCarriedBox` gains `what`, `edit`,
`candidate`; the route's `MaxSendRequest`, `MaxSendAnswer`, `MaxSendRow`, `MaxSendHeight`, `MaxSendCounts`. 412 details
are built by hand without nulls (as `views.py:116`). A test pins an entry with only `kind` and a place without `floor`.

**Store** (`store/base.py`): `HeightOverridesFile` gains the five keys (`OPTIONAL`); `write_overrides(..., piece_edits=None,
edits=None)`: None keeps, a value replaces (empty = absent); entries written by hand, never with nulls.

**Generated**: `npm run gen:api` twice (the second changes no byte); `check-openapi-additive.mjs` against `66b4c06`,
`--base 9eb2d58` and `--base 8195ec1` (`exclude_if` on the existing `removed` does not change the schema [inferred from
the `new_id` precedent; BE0 checks it first]). The frozen operation lists in `test_openapi.py`, `test_smoke.py`,
`test_routes.py` gain the one operation (39 → 40), as DEL did. **Not touched**: the upload contracts, `BuildSettings`,
the schema, every `package.json` and config. **Rollback**: code from before BE cannot read an `overrides.json` that
holds the new keys (`extra='forbid'`, as BX-1.5); BE0.md says so.

---

## BE-7 API

### BE-7.1 The furniture PUT (`putFurnitureHeights`, body only; decorator and texts unchanged)

- After the heights' checks (422 `invalid_heights`) and BX's `pieceEdits` check, `furniture_edits.canonical(model,
  body)` checks and normalises the new keys and fields; a fault is **422 `invalid_furniture_edits`** with `details:
  {problems: [first 20], count}`. BX's 422 `invalid_piece_edits` keeps its meaning.
- Checks: kinds named anywhere exist (model or `addedKinds`); `addedKinds` keys unique, `custom-<n>` or an unused
  built-in key, `#rrggbb`, not magenta; added ids unique against the model and each other, `<floor>-<kind>-<n>`, n > 900;
  **an added id or custom key at or below `lastAdded` for its prefix that is not already in the saved record is refused**
  (never reused); floors exist; numbers finite, sizes 0.01 - 30 m; texts 1 - 40 / 60 characters, no control characters;
  at most 2,000 added boxes, 40 added kinds, 8 scenes of at most 4,000 entries. Then everything is normalised, closed
  (BE-3.7) and ordered; `lastAdded` = the maximum of the saved one, the sent one and every number in the record.
- **Heights** accept the keys of added kinds (today the PUT refuses a kind the model lacks: `views.py:220-224`
  `canonical_heights` [checked]): the allowed set becomes "the derived kinds".
- **The body rule.** A PUT that carries `pieceEdits` and none of the five new keys (an older tab, whose `editsOf` keeps
  only `removed`, `heightsOutbox.ts:58-63` [checked]; or a BE tab whose edits hold deletions only) sets and clears
  `removed` only and keeps every other field and key. A BE tab sends the five whenever its edits or its base hold
  anything beyond deletions (BE-8.1). A test pins both.
- Answer and 412 details: the whole live record, new keys only when non-empty (`test_hardening.py:270` stays).
  `getFurnitureHeights` and `getVersion.overrides`: the live record, read leniently (an odd entry dropped, never a 500).

### BE-7.2 The new route: read a 3ds Max file

`POST /api/projects/{projectId}/versions/{version}/furniture-max-send`, operationId **`readMaxSend`**, tag `furniture`,
summary "Read a 3ds Max Send to walkthrough file". Body `MaxSendRequest {file: object, keepApp?: string[], takeHeights?:
string[], asVersion?: int}` (`keepApp`: conflict rows that keep the app's value; `takeHeights`: kinds whose 3ds Max
height is taken; `asVersion`: the version a pre-button scene is read as, chosen by staff). It writes nothing. Answers:

- 200 `MaxSendAnswer {revision, sent: {at, scene, maxVersion}, readAs: {version, identity: 'point' | 'script', why},
  counts, rows: MaxSendRow[], heights: MaxSendHeight[], notes: string[], proposed: FurnitureEdits}`: `revision` is the
  record's revision it was worked against; `proposed` is the whole record to save (with `lastAdded` and the scene's new
  `maxScenes` entry). A row: `{key, id?, newId?, group: 'conflict' | 'change' | 'follow' | 'kept' | 'not-applied', what,
  kindLabel, family, name?, floorName, detail, keepApp?}`. A height row: `{kind, label, maxMm, appMm, take}`.
- 404 `project_not_found`, `version_not_found`; 422 `invalid_max_send` (`details.reason`: not a Send file, a field
  missing or of the wrong type, a number not finite) and 422 `max_send_refused` (`details: {reason, version?}`: the
  refusals of BE-2.9 step 5).
- The 2 MiB body guard applies (`bodyguard.py:6-7`): about 7,000 boxes at 300 bytes each. The work is one pure module,
  `max_send.py` (BE-10.4). Apply goes through the furniture PUT (BE-8.3): there is no second write path.

### BE-7.3 Downloads

`downloadMaxScript`: B then A (BE-5.2) when the version has furniture, else the stored file. `downloadFurnitureCsv`: the
derived view. `downloadOfflineHtml`: unchanged. The frozen route texts that now under-describe ("byte for byte as
seeded", "Replaces the saved map") are recorded in BE0.md, as BX-1.4 did.

---

## BE-8 Staff app (`apps/web`)

### BE-8.1 One saver for heights and every furniture edit

BX's core (`lib/useHeightsSaver.ts`, `lib/heightsOutbox.ts`) is generalised, not duplicated:

- The tab's `edits` becomes a `FurnitureEdits`; **one** `editsDirty` flag covers it, so every edit restarts the same
  600 ms debounce and goes in the same PUT as a typed height.
- **PUT body**: `{heights}` while clean (pinned, `web.spec.ts:195`); while dirty, `{heights, pieceEdits}` when the tab's
  edits and base hold deletions only (BX's body, so its pins in `box-delete.spec.ts`, `useHeightsSaver.test.tsx` and
  `heightsSync.test.tsx` hold), else `{heights, pieceEdits, kindEdits, addedKinds, addedBoxes, lastAdded, maxScenes}`
  (empty = none). The server's body rule (BE-7.1) makes both safe.
- **One canonical form** for comparing (`sameFurnitureEdits`): keys sorted at every depth, numbers equal within 1e-6
  (the viewer already sends normalised places); copies are deep [checked: today's `editText` sorts only the top-level
  keys and stringifies nested values in insertion order, `heightsOutbox.ts:139-142`; `copyEdits` is one level deep,
  `:146`]. A save whose answer means the same calls no `onRemoteEdits` (which clears the undo stack:
  `useHeightsSaver.ts:239`, `index.ts:118` [checked]); a 412 with untouched placed entries keeps theirs.
- `editsOf` becomes `furnitureEditsOf` (every member, leniently). **412 merge**, three-way per entry as BX:
  `pieceEdits` per id, `kindEdits` and `addedKinds` per key, `addedBoxes` per id, `maxScenes` per scene key, `lastAdded`
  the maximum. An added id or custom key new in both tabs with different contents: this tab's is re-minted above
  theirs' counter and its references (`pieceEdits.kind`, `addedBoxes.kind`, `heights`) rewritten. Two people editing
  different fields of one box at once: the later save takes the whole entry (accepted, BE-13).
- Outbox: the edits only while dirty; BX's old entries are sent BX-style (the body rule keeps the rest).
  `updateHeightCaches` writes the whole record into both caches; `editsUnsaved` stays the Downloads signal; bodies over
  about 60 KiB go without keepalive.

### BE-8.2 Page wiring and the app bar

- `ProjectVersionPage.tsx`: the viewer project gets the edits (unsent, else saved); `onRemoteEdits` calls
  `viewer.setFurnitureEdits`; `ViewerHost.tsx`'s `boxeschange` listener passes `edits` (BX's `pieceEdits` when an old
  event lacks it) to `saver.changeEdits`. App bar: new `[data-testid=boxes-edited]`, counted from the derived view.
- **Downloads** (`DownloadsMenu.tsx:36`): the Max script carries saved heights and every edit, so it waits for any
  unsaved furniture change, as the CSV and the offline file do (pins change on purpose, BE-11.3).
- The carried-edits note names each line's edit and carries the choice button (BE-4; `lib/format.ts:72-99`). Draft
  preview: "v2 has 3 deleted boxes, 5 changed, 2 added; they are carried where the same box stands in the same place".

### BE-8.3 From 3ds Max: the panel

- **Where**: `[data-testid=max-send-open]` "From 3ds Max…" in the app bar between Downloads and the status (when
  `detail.hasFurniture`; not in the Downloads menu, whose three items are pinned, `DownloadsMenu.test.tsx:34-39`). It
  opens `components/MaxSendPanel.tsx`, a panel fixed at the left of the viewer area (480 px, under the bar and the
  carried-edits note, `ProjectVersionPage.tsx:47-49,249-253`), not a shadcn `Dialog`, whose content always draws a
  full-page 50 % black overlay (`components/ui/dialog.tsx:28,44` [checked]). Built from `card`, `table`, `checkbox`,
  `select`, `scroll-area`; Esc closes.
- **Steps**: (1) a file input (`.json`, over 2 MiB refused in the browser, `JSON.parse`; a fault: "This is not a Send to
  walkthrough file"); (2) wait for the saver to be idle and clean (`settled()`), post `readMaxSend`; (3) the summary,
  the read-as line (a version select for a pre-button scene) and BE-2.9's sections as tables; a tick or version change
  posts again; React text only (`dom-safety.test.ts`); `viewer.furniture.preview(places)` draws the 3ds Max places; a
  row click selects and frames the box; (4) **Apply** (disabled when nothing would change): if the saver's revision is
  not the answer's, post again ("The furniture changed while this was open: read again"); else
  `viewer.setFurnitureEdits(proposed, {undoable: true})` (one undo entry; its `boxeschange` feeds the saver),
  `saver.flush()`, close, and the line `[data-testid=max-send-applied]`. Its Undo applies `maxSend.inverse(before,
  proposed, now)`: only the entries the file changed that still hold its value, and the scene's `maxScenes` entry;
  the rest is named; (5) **Cancel** changes nothing. Refusals show their sentence; a later version's file links to it.
- New files: `components/MaxSendPanel.tsx`, `lib/maxSend.ts` (pure: summary, row order, the apply decision, `inverse`).

### BE-8.4 The kinds the card offers

The 22 built-in kinds live in the viewer as `furniture/builtin.ts`, so the card offers "Other kinds" without a host
option (the staff app's `FURNITURE_KINDS`, `build/settingsEdit.ts:262-271`, keys and labels only, is left as it is).
Choosing one writes an `addedKinds` row; the offline file never needs the table.

---

## BE-9 Viewer (`packages/viewer/src/furniture`, and `viewer.ts` for the events)

### BE-9.1 State from the derived view

- `index.ts` builds `KindState` / `ItemState` from `effectiveFurniture(model, project edits)`; `ItemState` gains `edit`
  and `follows`; the model piece stays in `d` (`types.ts:26-43`).
- **One change function**, `setEdits(next, source, {push})`, generalises BX's `setRemovedIds` (`index.ts:110-127`): it
  derives `next` and applies only what changed: kind (the item moves between `KindState.items`, its mesh takes the
  kind's two materials, `boxes.ts:19-44`, and height); place or floor (`placeBox`, `boxes.ts:55`; a new floor moves the
  mesh to that floor's group and `late` list), followers included; support (z0 from the derived `on`); removed (BX's
  `setRemoved`); an added box (made as `makeBoxes` makes one, pushed to its floor's `late`) or one gone (out of scene,
  `late` and colliders, disposed); kind label / colour. Then `syncKind`, the legend, Keep-doorways, bus `pieces` with
  `edits`, listeners. `lastAdded` and `maxScenes` pass through.
- **Undo** holds `{before: FurnitureEdits}` per action. Plain `setFurnitureEdits` (`api`) clears the stack only when the
  derived edits differ from the current ones (today it clears it even when nothing changed, `index.ts:118` [checked]);
  `{undoable: true}` pushes `{before}` and emits `'edited'`, which `viewer.ts` `bridgeEvents` passes to `boxeschange`
  like `'removed'` and `'restored'` [checked: only those two pass today, `viewer.ts:128-129`]; `api` never emits.
- **Colliders**: `stops(p)` reads the derived kind's `blocks` and tick. **Replay**: added boxes are in `late` like the
  others; a running replay keeps `mesh.visible` to its closing `apply()` (BX-2.7).

### BE-9.2 Selection, move mode, outlines (`select.ts`, new `frame.ts`, `move.ts`, `preview.ts`)

- `sel` (one `ItemState`, `select.ts:82`) becomes an ordered set; one marker child per selected box. `frame.ts` draws the
  Alt frame (1 px dashed, `ctx.ui.root`, z 7, `pointer-events: none`), projects each showing box's centre, keeps those
  inside, drops those `coverOf` hides.
- `move.ts` (BE-2.6): while Move is on, a pointerdown over a selected box takes the pointer, sets `controls.enabled =
  false`, intersects the pointer ray with the floor's level plane, moves the selection and its followers live and
  writes one `setPlace` on release (followers get none). Below 4 px it was a click.
- `preview.ts`: dashed magenta outlines at given places, one group outside every `late` list, cleared by `null` and on
  dispose. Delete with several selected deletes them all (one undo step); Walk aim stays one box (BX).

### BE-9.3 Legend, card, add mode

- **Legend** (staff only): the label span and the swatch get listeners, titles, a pointer cursor and a pencil mark on
  hover (today the label's title is the label and the swatch has none, `legend.ts:58,61` [checked]); added kinds get
  rows after the model's; "Add box" `[data-wt=furniture-add]` sits just above BX's deleted-boxes line, so
  `furniture-buttons` and the 5-span head stay (`remove.test.ts:415-433`). Every new element exists only with
  `editBoxes`. **Palette** `[data-wt=kind-palette]`: an overlay like BX's Restore list, 30 swatches and `<input
  type=color>`.
- **Card** (`select.ts` `pieceCard`): BE-2.2's rows as `box-kind` (text, kept), `box-kind-select`, `box-name`,
  `box-support`, `box-place`, `box-dims` beside BX's rows; the many-box card `box-many`; typing never deletes (`typing()`
  guard). **Add mode** `add.ts` (BE-2.5). The hover tip shows the name first.

### BE-9.4 Pure helpers, offline, test hook

`effectiveFurniture`, `effectiveOn` (BE-3.7), `closeRemoved` (with the placed exception), `furnitureCsv`,
`normalisePlace` (millimetres and 0.01° rounded as `floor(v × 1000 + 0.5) / 1000` and the like in both languages, as the
generator rounds heights, `furniture_max.py:456` [checked], so TS and Python give the same numbers), `nextAddedId` (from
`lastAdded`, by id text); each tested against the shared case file with its Python twin. `offline/entry.ts` passes the
new keys (BE-5.3); `testhook/hook.ts` `__host.furniture` exposes the new `FurnitureApi` members for the browser specs.

---

## BE-10 Builder and Max writer

### BE-10.1 The builder: no change

No file under `services/builder/walkthrough_builder/` changes (generator, template, vendored kit and `furniture_max.py`,
profiles, goldens), so `test_r_old_rule.py`, `test_vendor.py`, `test_u4_maxscript.py` and every stored script stay.

### BE-10.2 Tools that make test fixtures and the early script (read-only use of the vendored code)

- `tools/boxes/make-max-oracle.py` (`node tools/run-builder-py.mjs`): each case of `fixtures/boxes/max-cases.json` holds
  the **derived pieces and kinds explicitly**, copied from the expected outputs of `effective.cases.json` (a BE2 test
  checks they equal `furniture_edits.effective` of the case: the builder never imports `walkthrough_api`,
  `app/CLAUDE.md:169-171` [checked]). The tool renames ids to the generator's rule `<piece's floor>-<piece's kind>-<n>`
  (`furniture_max.py:432` [checked]) and writes the **vendored generator**'s lines to `max-oracle/<case>.json`. The API
  test compares kind key, floor index, `supId` / `supKind`, centre, w, d, cos, sin, outline, block, layer, handle, the
  four arrays, materials and spinners; object name, piece id and family against explicit strings in the case (the
  generator cannot write BE's names). Cases include an odd spinner count and "every drawn box deleted plus one added".
  The same tool writes `fixtures/boxes/max-scripts/<profile>.ms` (the bank v2 model through today's generator with
  `bank-27oct`, `hotel-2nov`, `upload`), so the anchor test covers today's template without `app/data`.
- `tools/boxes/make-builtin-kinds.py`: `fixtures/boxes/builtin-kinds.json` from `furniture_kit.KINDS`; a viewer test
  checks `furniture/builtin.ts`, a builder test (`test_be_builtin_kinds.py`, BE0's) `KINDS`.
- `tools/boxes/make-send-script.py` (**the early drop**): the bank v2 script with B (through `max_send_block`) and the
  draft of `FOR_3D_TEAM.md` into `%TEMP%\wt-be0\for-3d-team\`; the main session sends it to the 3D team as soon as BE0
  is done, so their real Send files come back while BE1 - BE3 build.

### BE-10.3 The MAXScript the API adds (BE-5.2 B), function by function

Kept small; all arithmetic is done by the API. ASCII only, CRLF. [untested in Max: BE-13 lists the team's checks]

- `<PX>_wtInfo = #("<project>", <version>, "<model sha1>", "<stamp>")`: the download's identity.
- `fn <PX>_wtMarkAll`, in a `try ... catch` that only prints to the Listener (a fault never stops a build): for every node
  of `<PX>_nodes` with `<PX>_furnId`: `<PX>_wtBuilt` = the 16 numbers of `o.objectTransform` (the geometry's own frame,
  which carries group, parent and pivot changes where `o.transform` and `o.pos` do not [untested]) and the Box's width,
  length, height (`formattedPrint ... format:".5f"`), and `<PX>_wtName = o.name`. Then the hidden point
  `<PX>_WALKTHROUGH` (made if missing, on `<PX>_Datums`, `isHidden`, `ignoreExtents`) gets `project`, `version`,
  `modelSha1`, `stamp`, a new `sceneKey` (a random number and `localTime`), `nextKey` 1 and `built_<k>` (40 ids per
  property): **replaced** at every run, never appended ("Furniture boxes only" runs only in a scene without boxes,
  `furniture_max.py:309-315`). Then the layer `<PX>_<floor>_Furn_<Kind>` of every floor and kind in the script's arrays,
  empty ones too, through the template's `<PX>_layer` (`out/maxscript.py:188-193`).
- `fn <PX>_wtSend`, in a `try ... catch` that shows the fault in a message box:
  1. Units metres, else a message and nothing written (as `furnAdd`, `furniture_max.py:304-308`); the datum's position
     (as `furnAdd` finds it, `:318-320`), or none.
  2. The scene's levels: `<PX>_furnSetLevels()` then `<PX>_furnSceneLevels()` (every object with `<PX>_floor` and
     `<PX>_base`, walls included, `furniture_max.py:265-291` [checked]); the window's level for a floor not found.
  3. Rows: every object with `<PX>_furnId` or `<PX>_wtKey`, and every object whose base object is a Box (`classOf
     o.baseObject == Box`; `classOf o` names the top of the modifier stack [untested]) on a `<PX>_*_Furn_*` layer. Other
     Box objects: their names go to the message and to `skipped`.
  4. Keys: rows are grouped by `<PX>_wtKey`, else by `<PX>_furnId`. In a group of two or more, the owner is the row
     whose name equals its recorded name (`<PX>_wtKeyName`, else `<PX>_wtName`: a clone gets a new name [untested]),
     else the lowest node handle (`o.inode.handle` [untested: grows with creation]). Every other row of the group, and
     every row with neither property, gets `<PX>_wtKey = "<sceneKey>-<nextKey>"` (the point's counter) and
     `<PX>_wtKeyName = o.name`, and records `keyNew` and `copyOf` (the group's key or id). A scene built before the
     button gets the point here (identity from `<PX>_wtInfo`, no built list).
  5. Floors: a row's floor index by the simple rule (the highest scene level at or below its bottom z + 0.05 m); when
     it differs from `<PX>_floor`, set `<PX>_floor` and `<PX>_base` (bottom z minus that level); the row sends both.
  6. The file (`stringStream`, not `+=`): per row `id`, `key`, `keyNew`, `copyOf`, `node`, `name`, `builtName`, `layer`,
     `cls`, `family` and `furnKind` (as built), `floorProp` (before step 5), `floorNow`, `built` (the mark), `tm`
     (`objectTransform`, 4 rows), `wlh` (the Box base object's width, length, height), `bbox` (`nodeLocalBoundingBox`, not
     a Box), `hidden`; at the top `format: "walkthrough-max-send/1"`, `sentAt`, `scene` (`maxFileName`), `maxVersion`,
     `units`, `prefix`, `point` (or null), `script` (`<PX>_wtInfo`), `datum`, `levels`, `skipped`; every key is in
     `fixtures/boxes/max-send/keys.json`. Strings through one escaper (`"` and `\` escaped, control characters and
     characters above 127 as `?`). `getSaveFileName` (default folder `maxFilePath`, else `getDir #export`), `createFile`,
     `format`, `close`, then: "Read 186 boxes (3 new, 2 copies; skipped: Box012 on layer 0). Saved to <path>. 5 boxes
     got a key or a new floor: save the scene now."
- About 260 lines with the comment block that tells the team what the button does.

### BE-10.4 The Send reader (`walkthrough_api/max_send.py`, pure)

1. **Check the file**: `format`; units metres; `prefix == model.maxPrefix`; `project` is this project; else 422.
2. **Identity and version.** The point's identity when present, else the script's (`identity: 'script'`, a scene built
   before the button). The named version must exist and its `modelSha1` equal the file's: a stamp is not enough (the
   suite's stamp follows a source file: v1 stamp `f1b95c53eb3d`, sha1 `34a02b1f6a28`, `stampSource
   source/pres2_model.json` [checked]). With P the page's version and F the file's:
   - F = P, or another version with the same `modelSha1`: ids taken as they are (no matcher, which would drop
     identical twins: test2 v1 has one same-place same-family pair [checked, read-only]);
   - F earlier than P: every id mapped to P with BX's matcher (`floor_map`, family, model place, one to one); added-box
     ids through `carried-edits.json`'s `added` maps, version by version; unmatched rows "not applied: not found in v3";
   - F later than P: refused ("This file is from v3: open v3").
   **The scene against F**: every id row's `family` (as built) must be the family of that id's piece in F (ASCII form);
   more than 2 % differ: refused. For `identity: 'script'` also the share of id rows within 5 mm of their piece's place
   in F; when another furnished version of the project fits clearly better by both tests, the file is read as that one.
   The answer names the version and why; staff can choose another (`asVersion`). Ids are ranks
   (`app/docs/boxes/DESIGN.md:335`), so a wrong version would move other boxes with nothing to warn anyone.
3. **Frames**: drawing frame = world − datum position (the build placed boxes at model + offset − shift with the datum
   at −shift: `out/maxscript.py:371-372`, `furniture_max.py:188` [checked]); no datum: world = drawing frame, noted.
4. **Geometry** from `tm`: axes = the normalised rows; sizes = width × |row1|, length × |row2|, height × |row3| (not a
   Box: the bbox's extents × the row lengths); centre = row 4 (a Box's base middle; else the bbox's centre through
   `tm`); turn = atan2 of row 1; **tilted** when the normalised row 3's z < cos 1°; **skewed** when |row1n · row2n| >
   sin 0.5° (not applied: "scale it in Local coordinates or use the Modify panel"); **mirrored** when the determinant is
   negative (applied, noted); then BE-3.2's normalisation [checked by arithmetic: the draft's raw row 3 called a uniform
   0.9 scale tilted, 0.9 < cos 1°].
5. **A scene moved as a whole**: at least 80 % (and at least 10) of the marked rows fit one rigid move from their marks
   (best fit in the plan, within 5 mm and 0.5°) that is not nothing: refused, with the measured move.
6. **Floors**: the file's scene levels; a row's floor = the highest level at or below its bottom z + 0.05 m among the
   floors of its floor's stack (no use of `<PX>_base`, which the team never updates: a computer moved off a desk onto
   Level 2 read as `z − base` landed on Level 1); a row without id or key: its layer's floor, noted when z disagrees by
   more than 1 m; a difference with the button's simpler `floorNow` (possible only with two stacks) is noted.
7. **Which box is which**: a row with an id and no `copyOf` is that box; a row whose key is in the scene's
   `maxScenes.keys` or an added box's `maxKey` is that added box; a row with `copyOf` is a copy (kind and family of what
   it was copied from, `copyOf` its id); any other `keyNew` row is a new box of its layer's kind (`layer_suffix` of each
   derived kind; unknown: "Other furniture", noted). A box moved to another kind's or floor's layer is a note ("on the
   Seat layer in 3ds Max, still a Table: change kinds in the app"). **Fallback** for a scene not saved after the last
   Send: a `keyNew` row within 5 mm, 0.5° and 5 mm of size of a `by:'max'` added box of this scene that no row claims is
   that box.
8. **The base** of each box: the scene's `maxScenes` entry when it holds the box (its place, or `gone`); else the build
   mark; with no marks at all (a scene built before the button) the version's model place, and "built" = every live id
   (noted: changes made in the app since cannot be told from 3ds Max's).
9. **Changes**: 3ds Max's = the row against the base (5 mm, 5 mm, 0.5°); deleted in 3ds Max = an id of the point's built
   list, or a key of this scene, with no row now and not `gone` in the base; the app's = the derived view now against
   the base. Per box: 3ds Max only → 3ds Max's; app only → kept; both, equal → nothing; both, different → conflict (3ds
   Max's unless the row is in `keepApp`); a delete on one side and any change on the other → conflict.
10. **Heights**: per kind, the most common Box height among its rows against the app's height: a height row with
    "take 3ds Max's" (`takeHeights` → `heights`); a box whose height differs from its own mark's and its kind's: a note
    on its row; a new box's height: ignored, noted. A height never stops a row's place, floor, add or delete.
11. **What stands on what**: a dependent whose support moved in 3ds Max and that moved with it (the same move within
    5 mm and 0.5°) gets no place of its own (it follows, BE-3.7 2a); one that did not move gets its row's place (it
    stays where 3ds Max has it); one kept in 3ds Max whose support 3ds Max deleted gets its row's place (the placed
    exception keeps it). Each is a "follow" row.
12. **Result**: new ids and keys minted from `lastAdded`; the proposed record, with `lastAdded` and the scene's new
    `maxScenes` entry (every row that differs from its build or was made in 3ds Max, the `gone`, the keys), closed and
    normalised by `furniture_edits.canonical`; what the closure did as rows ("deleted with …", "now stands on the
    floor"); rows in the furniture list's order; counts.

---

## BE-11 Tests and acceptance criteria

### BE-11.1 Shared case files and fixtures

- `packages/viewer/test/fixtures/furniture/effective.cases.json`: **BE0 writes its format and about 20 small cases by
  hand** (inputs, expected derived view, expected CSV text); **BE1 owns it after BE0** and grows it to 40 or more:
  supports (rules 2a - 2c and 3, followers, a re-kind into an `onTop` kind under a desk), the placed exception, re-kinds
  to and from support kinds, added boxes, kinds, normalisation, **odd records** (an unknown kind key in
  `pieceEdits.kind`, a `place.floor` that is not a floor, an added id equal to a model id, control characters in a name,
  a non-finite number, an added kind with a bad colour). BE2 reads it (missing: skipped, failing under
  `WT_INTEGRATION=1`, BX.md decision 10) and keeps Python-only cases in its own tests; a disagreement goes in the
  finder's own contract-issues note and BEI decides. BX's `close-removed.cases.json` stays unedited.
- `fixtures/boxes/max-cases.json`, `max-oracle/`, `max-scripts/`, `builtin-kinds.json` (BE-10.2).
- `fixtures/boxes/max-send/`: `keys.json` (every key the button writes); hand-written Send files for the bank's v2
  (BE0: the inputs and their expected counts; BE2: the full expected rows and proposed record in its tests): moved;
  turned; resized by the parameters; by Scale; a uniform scale of 0.9; a pivot moved and turned; a grouped box with the
  group scaled; a turned box scaled non-uniformly (skewed); a Box with UVW Map; deleted; a table with its computer
  deleted; a table deleted and its computer kept; a table moved with and without its computer; copied twice (names); a
  copy of a copy; new on a layer; a Box on layer 0 (skipped); to Level 2; tilted; mirrored; no marks; a v2 scene sent
  with v3's script; a suite scene after a seed re-map; a file of a later version; from v2 into v3, the same drawing and
  a shifted copy (a v3 made in the test from v2's files: the bank's v1 has no furniture [checked]); two versions with the
  same model; the same file applied twice (0 changes); a second Send after more moves (no conflict); a Max-made box
  deleted after Apply and sent again; a scene not saved after the last Send; the app moved and 3ds Max deleted; the app
  deleted and 3ds Max moved; a kind's height changed in 3ds Max; the whole scene moved; another project, prefix, units.
- The 3D team's own files when they come (`test_the_3d_teams_file`, BEA-18).

### BE-11.2 Acceptance criteria (must)

| # | Criterion | The test that proves it |
|---|---|---|
| BEA-1 | Nothing old moves: saved versions and files outside `app/` as before; the old-rule and walk-parity pins, `test_vendor.py`, the generator's goldens, the CSV goldens, heights-only `overrides.json` bytes and PUT body, offline Node = Python without edits, the offline acceptance, the upload-walk compare, `furniture.spec.ts` against the prototype | `reference.mjs versions --check` and `outside --check`; `test_r_old_rule.py`, `walk-parity.test.ts`, `test_vendor.py`, `test_u4_maxscript.py`, `test_furniture_csv.py`, `test_store.py:75-88`, `test_offline.py`, `web.spec.ts:195`, all unedited; `node tools/rooms/acceptance/run.mjs --only offline`; `upload-walk.spec.ts` against `upload-walk-9nov/`; `E2E_TARGET=prototype` `furniture.spec.ts` |
| BEA-2 | Rename and recolour a kind: legend, boxes, CSV `kind_label`, Max caption and material colour follow, after a reload too | e2e `box-edit.spec.ts` "kind"; `test_be_max_edits.py` |
| BEA-3 | Shift+click and Alt+drag select; the many-box card moves them to a kind and a new kind in one step; **Ctrl+Z undoes each edit kind in order** (add, move, turn, size, name, kind, new kind, rename, recolour, a 3ds Max file) | harness `box-edit.spec.ts` (real pointer events); unit `select.test.ts`; a table-driven test in `test/unit/furniture/`; a step in `max-send.spec.ts` |
| BEA-4 | A name shows on the card and tip, in the CSV's `name` column and the Max object's name; a hostile name (`" \ <img src=x onerror=alert(1)> =cmd|' /C calc'!A0`) is text everywhere, guarded in the CSV, escaped in the Max line; a 61-character name is refused; a Thai name keeps the family in Max | `select.test.ts`, `test_be_effective.py`, `test_be_max_edits.py`, `MaxSendPanel.test.tsx` |
| BEA-5 | Add a box by click, by drag and by typed size; turned; kind picked; a click on a box in add mode selects it; it stops Walk (ray), shows at the replay's end, in the CSV, the Max script (line = oracle) and the offline file | e2e "add" (`__bxe.ray`); API oracle test; e2e offline arm |
| BEA-6 | Move mode drag (a plain drag orbits), turn ±90°, typed sizes with the folding line, Back to the drawing; what stands on a moved table follows it and is deleted with it | harness drag; unit place and follower cases |
| BEA-7 | The support rule and the closure agree in TS and Python on every case, odd records included | `effective.test.ts`, `test_be_effective.py` on the shared file |
| BEA-8 | Saving: mixed edits in one PUT; BX's body for deletion-only records; 412 merged per entry with re-mint; an older tab's PUT keeps kinds, names and places; outbox replay; a save whose answer is the same keeps the undo stack; no nulls in any answer | `useHeightsSaver.test.tsx`, `heightsSync.test.tsx`; `test_be_put.py` "older tab", "counter", "no nulls" |
| BEA-9 | A new version: the same drawing carries every edit; a record with only added boxes and kinds carries; a box moved in the drawing is named and its edit can be applied to its candidate; added boxes kept when the level is corrected and when a floor is added in front; a moved drawing is flagged; renamed kinds carried | `test_be_carry.py` (bank v2 → v2's own files, a shifted copy, L2 raised 0.20 m, a floor added in front); the seed test; `pages.test.tsx` and `format.test.ts` for the note and its button |
| BEA-10 | CSV: both copies byte-equal on every case; byte-identical to today without edits beyond deletions | `logic.test.ts`, `test_be_effective.py` |
| BEA-11 | Max script: every rewritten and added line equals the vendored generator's for the derived pieces (fields as BE-10.2), names and ids as the case says; anchors found once in the seeded BB v2, PS, HL, in `max-scripts/<profile>.ms`, and, read-only and skipped when absent, in `%TEMP%\wt-r0\acc-9nov` and `app/data`; ASCII, CRLF, parens and quotes balanced, each new function defined once; every drawn box deleted plus one added works | `test_be_max_edits.py`, `test_be_max_send_block.py` |
| BEA-12 | The Send reader gives the expected rows and proposed record for every fixture, refusals included; every key the button writes is in `keys.json` and the parser needs nothing outside it | `test_be_max_send.py`; `test_be_max_send_block.py` (the format lines' keys) |
| BEA-13 | From 3ds Max…: pick, list, conflict tick, height tick, Apply, reload shows it, Undo (inverse: a delete made after Apply stays); a refused file says why; the viewer stays usable while the panel is open | e2e `max-send.spec.ts` (`setInputFiles`, untimed); `MaxSendPanel.test.tsx`, `pages.test.tsx` |
| BEA-14 | The offline file shows every edit with no edit control; its CSV equals the API's | e2e offline arm (`openOffline`, BX) |
| BEA-15 | The API change is additive (three bases), `gen:api` stable, 40 operations | `check-openapi-additive.mjs` ×3; `test_openapi.py` |
| BEA-16 | At 1366 × 768 the staff panel fits with the Add box line and two added kinds | harness `furniture.spec.ts` fit with `?edit=1`; a 1366 × 768 check in `box-edit.spec.ts` |
| BEA-17 | No leak: mount, select by frame, add, re-kind, preview, unmount: gpu 0 / 0, no registrations | `leak.spec.ts` new case |
| BEA-18 | **The 3D team's run in 3ds Max 2025 passes** (BE-13 list) and their real Send file gives the expected rows. The round trip is not called done before it | `test_be_max_send.py::test_the_3d_teams_file` (skipped with a named reason until the file exists, failing under `WT_INTEGRATION=1`); BEM's note |
| BEA-19 | The counts "· 5 changed · 2 added" and the card's support warnings | `format.test.ts`, `pages.test.tsx`, `select.test.ts` |

### BE-11.3 Pins changed on purpose (each named in its step's note)

- **Max download** (B always): `test_routes.py:200-210` (every seeded script equals the prototype file),
  `test_bx_piece_edits.py:216` (lenient read: `content == stored`), `:286-299` (FileResponse etag and last-modified;
  "heights only: the same file" now changes on purpose: the spinners take saved heights), `:302-323` (exact filtered
  bytes and CRLF count), `:354` (the empty `furnAll` body now holds `<PX>_wtMarkAll()`): BE2. `web.spec.ts:161`
  (byte-equal Max), `upload.spec.ts:217` (mock arm) and `:222-223` (real arm, the upload profile's script): BE4; the
  mock API's Max download mirrors B: BE3. Replacement check: every stored line kept, in order, plus the known additions.
- **Not changed, on purpose**: `box-delete.spec.ts:320,403,408,413,467,475` (PUT bodies: BX's body for deletion-only
  records), `:348` and `:421` (the filtered and restored Max script: B is constant because `wtInfo` has no revision),
  `:301` (`box-kind` stays text). BE4 runs it as a check.
- **Downloads wait for any furniture change**: `DownloadsMenu.test.tsx:78-89,86,103,105`, `pages.test.tsx:358`,
  `web.spec.ts:447-475`.
- **The staff legend and card**: `install.test.ts:595-613` (the Add box line; the plain look unchanged),
  `remove.test.ts:338-348`; `select.test.ts:207-260,281,349` (new rows beside the pinned ones).
- **Doubles**: `mock-api/core.ts`, `fake-viewer.ts`; `web-kit.ts:60-62` `resetHeights` sends every new key empty (a
  BX-style reset would keep names and added boxes for the next spec); the three frozen operation lists (39 → 40); the
  harness fit numbers (re-measured).
- **Rule for every step**: before finishing, grep the whole test tree for the pins its change touches (`pieceEdits:`
  bodies, `maxScript` byte compares, `furnAll`, `data-wt=box-kind`, `toEqual({ heights`) and list what was updated.

---

## BE-12 Work packages (owners, order, ports)

One branch `box-edit`, the main session's; no step commits, pushes or deploys; never 5710 / 8710, `app/data`, `dist/` or
the default cache; one headless Edge at a time; every run sets `WT_TMP`, `WALKTHROUGH_DATA_DIR`, `WALKTHROUGH_CACHE_DIR`
and its ports. Each step runs its targeted checks (BE-12.1); BEI runs everything once, BER reviews once. Each file has one
owner (`app/docs/doors/DESIGN.md:501`). Ports 578x [checked: unused in the app's code and docs].

| Step | Owns | Web | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|---|
| BE0 scaffold | BE-6 in every copy, the route decorator (501), `gen:api`; `max_send_block.py` and its test; `effective.cases.json`'s format and first cases, `max-cases.json`, the tools and fixtures of BE-10.2 and BE-11.1 (`keys.json`, the Send inputs), `test_be_builtin_kinds.py`; the early script; `docs/contract-issues/BE0.md`; the `app/CLAUDE.md` section | 5780 | 8780 | 4780 | 9780 | `%TEMP%\wt-be0` |
| BE1 viewer | `packages/viewer/src/furniture/**`, `viewer.ts`, `offline/entry.ts`, `testhook/hook.ts`; their unit tests (`viewer-events.test.ts` if a line moves); `effective.cases.json` after BE0; harness `furniture/{box-edit (new), furniture, box-delete}.spec.ts` | 5781 | - | 4781 | 9781 | `%TEMP%\wt-be1` |
| BE2 API | `furniture_edits.py`, `max_edits.py`, `max_send.py`, `piece_edits.py`, `furniture_csv.py`, `views.py`, the route bodies, `store/local.py`'s `write_overrides` and carry call, `seed/**`; `services/api/tests/test_be_*.py` and BE-11.3's API pins | - | 8782 | - | 9782 | `%TEMP%\wt-be2` |
| BE3 staff app | `apps/web/src/**` (not generated), `apps/web/test/**` (mock API, fake viewer, `web-kit.ts`) | 5783 | 8783 (mock) | 4783 | 9783 | `%TEMP%\wt-be3` |
| BE4 browser specs | `tests/e2e/{box-edit, max-send}.spec.ts`, BE-11.3's lines in `web.spec.ts`, `upload.spec.ts:215-223`, `box-delete.spec.ts` (if a line moves), `leak.spec.ts` | 5784 | 8784 | 4784 | 9784 | `%TEMP%\wt-be4` |
| BEI integration | the one full run, the guards, `docs/boxes/BE-GAPS.md`, `docs/boxes/FOR_3D_TEAM.md`, the team's file as a fixture if it came, STATUS, plan and product doc rows | 5785; e2e 5711 / 8711 | 8785 | 4785 | 9785 | `%TEMP%\wt-bei` |
| BER review and fix | the one review, its fixes, the affected tests again | 5786 | 8786 | 4786 | 9786 | `%TEMP%\wt-ber` |
| BEM the 3D team's run | their report and files: fixtures, fixes in `max_send_block.py` / `max_send.py`, `test_the_3d_teams_file`, the affected tests | 5787 | 8787 | 4787 | 9787 | `%TEMP%\wt-bem` |

Order: BE0 (the early script goes to the team at once); BE1, BE2 and BE3 side by side (BE3 against the mock API and fake
viewer; BE1 and BE2 meet only in the case file, BE1 writing and BE2 reading); BE4 when BE1 - BE3 are in; BEI; BER; BEM
when the team's report is in (if it comes before BER, BER takes it). The ports go into `app/CLAUDE.md` in BE0.

### BE-12.1 Checks per step

- **BE0**: the additive check ×3, `gen:api` twice, the contract tests (`contracts.test-d.ts`, the copies equal),
  `test_openapi.py`, `test_smoke.py`, `test_be_max_send_block.py`, `test_be_builtin_kinds.py`, typecheck.
- **BE1**: `npx vitest run --project viewer` on `furniture`, `core`, `replay`, `testhook`; the harness `furniture`,
  `box-delete` and `box-edit` specs; typecheck.
- **BE2**: `test_bx_piece_edits.py`, `test_be_*.py`, `test_routes.py`, `test_hardening.py`, `test_store.py`,
  `test_offline.py`, `test_openapi.py`.
- **BE3**: `npx vitest run --project web`; typecheck.
- **BE4**: its specs, `box-delete.spec.ts`, `upload.spec.ts`'s mock arm.
- **BEI**: everything once (BEA-1's guards included); **BER** and **BEM**: the affected tests again.

---

## BE-13 Risks

| # | Risk | What is done about it |
|---|---|---|
| 1 | No MAXScript of ours that writes a file, scans a scene or reads a transform has run in 3ds Max; nor have the furniture boxes (BX risk 9) | The MAXScript stays thin (BE-10.3), every function in `try ... catch`, the arithmetic in tested Python. The early script goes to the team during BE1 - BE3; `FOR_3D_TEAM.md` asks for one Send file after each group of steps: build; select a box (Modify: width / length / height; User Defined: `BB_furnId`, `BB_wtBuilt`); move, turn 90°, resize in the Modify panel, Scale one (uniform 0.9 too), delete a table with its computer, delete a table and keep its computer, Shift+drag and Edit > Clone a chair (names, `$.inode.handle`), copy a copy, group two boxes and scale the group, move a pivot (Affect Pivot Only), add UVW Map to a box, rename, hide, make a Box on `BB_L1_Furn_Seat` and one on layer 0, move one to Level 2 then press "Update levels and heights"; Send; save, close, reopen, run the script, Send again; "Furniture boxes only" then Send; time a Send on the largest scene. **BEA-18 is a must**; BEM fixes what it finds. |
| 2 | A clone gets a new name and copies the user properties; handles grow with creation [untested] | The owner of a key is found by name first, the handle only breaks a tie (BE-10.3, wtSend step 4); the team's test checks both |
| 3 | The team does not save after a Send | The next Send falls back to place matching for keyed boxes (BE-10.4 step 7); a floor property not saved shows as a floor note |
| 4 | Float noise in Max numbers | The mark and the current place are read by the same Max code; tolerances 5 mm / 0.5°; a note beyond 10 km (float32) |
| 5 | An older tab (BX code) erases kinds, names, places | The body rule of BE-7.1 and its test |
| 6 | The support rule makes boxes jump | Unedited drawn pieces keep the model's `on` (rule 2); re-kinded unmoved pieces stay as drawn; the card and the panel say it first; the case file covers it |
| 7 | Changing BX's promise that the Max download is as stored | Recorded; the stored file untouched; the new pins check "every stored line kept plus the additions"; B is constant per version |
| 8 | Panel too tall at 1366 × 768 | Staff-only lines; BEA-16 |
| 9 | A move does not carry when the office moves the drawn box | By design; named on the new version's page with "Apply my edit to it" when one candidate exists |
| 10 | Two people edit different fields of one box at once | The later save takes the whole entry; rare; recorded |
| 11 | A large Send file | `stringStream`; the 2 MiB guard; the team times it |
| 12 | Rollback cannot read the new keys | BE0.md says so (as BX-1.5) |
| 13 | Built counts (project card, intro, replay captions, top view) stay as built | Accepted as for BX (BX-2.7); the legend and app bar are live |
| 14 | A pre-button scene read as the wrong version | The family and place tests choose or refuse; the panel says which version and staff can change it |
| 15 | A re-based drawing (a new base point) | Edits of drawn boxes are listed (BX); added boxes are flagged with the measured shift; moving them by it is a later step |

---

## BE-14 Hours

Hands-on developer hours (the plan's measure), likely; the parts' ranges sum to about 95 - 165 h:

| Part | Likely |
|---|---|
| Shared rules: derived view, supports with followers, closure exception, normalisation, ids and the counter; TS, Python | 6 |
| Viewer state from the derived view: one change function, materials, floors, `late`, colliders, undo, canonical compare, outlines | 6 |
| Selection: Shift+click, Alt+frame, many markers, the many-box card | 4 |
| Card: kind select, new kind, other kinds, name, Move mode with followers, turn, long and short side, Back to the drawing | 5 |
| Add box mode | 3 |
| Legend: rename, palette, added kinds' rows, the Add box line, hint and cues | 3 |
| CSV in both copies with edits and the `name` column | 1.5 |
| API: models without nulls, record, store, PUT checks, the body rule, the counter, heights of added kinds, 412, `gen:api` | 5 |
| Carry: every part behind the right gates, added boxes' floors, a moved drawing, derived tops, kinds, kept edits and candidates, record and note, seed, Save label, preview | 6 |
| The choice on the new version's note ("Apply my edit to it") | 2 |
| Max rewriter A (lines, names, added lines, arrays, materials, spinners, read lines, colours, captions, heights, line 3) and the oracle tool | 6 |
| Staff saver: the members, the body rule, canonical compare, merges with re-mint, outbox, caches, wiring, counts, downloads | 5 |
| Offline entry, built-in kinds table | 0.5 |
| **Editing in the app, without tests** | **53** |
| MAXScript B: marks, the point, layers, the scan, keys, floors, the file; its insertion and static checks | 6.5 |
| Send reader: identity and versions, frames, geometry, scene moved, floors, keys and copies, the base per scene, three-way with deletes, heights per kind, supports, ids, rows; the route | 10 |
| The From 3ds Max panel: file, sections, ticks, version select, undoable Apply, read again, inverse Undo, framing, outlines | 5 |
| The 3D team's list, the early script, `keys.json` | 2.5 |
| **Max round trip, without tests** | **24** |
| Tests: viewer unit and harness 7, API 7, web 4, browser specs 4 | 22 |
| Pins changed on purpose (BE-11.3) | 1.5 |
| BE0 scaffold 5, the one full run with the guards and the docs 4, the one review and its fixes 8 | 17 |
| BEM: the 3D team's run and its fixes | 4 |
| **Total** | **~122 h** (range 95 - 165 h) |

About 81 h is the editing in the app and 41 h the Max round trip (tests, run and review shared by weight; BEM to the
Max side). The plan has ~12 h left in the box editing row (after BX's ~26 h) and ~20 h for the round trip: **+90 h**.
Why: every edit other than delete needs the derived view in two languages; the Max side needs a base per scene over
repeated Sends, keys for boxes made in Max and checks that a file meets its own version; and the fixed parts of the last
round of this shape took 35 h (O0 10, OI 11, OR 14 h, `app/docs/doors/DESIGN.md:656-666` [checked]), against 7 h in the
draft. **Agents' working time, forecast**: a fixed part of about 5 - 6 h (scaffold, the one full run with the browser
suite, the one review) plus 7 - 10 % of the rest (~105 h): **about 13 h, range 11 - 17 h**. Measured: upload 15 h of
~205 h (7 %), rooms 21 h of ~237 h (9 %), door finder 15 h of ~157 h (10 %), foundation 13 h of ~40 h (33 %: small,
with a big fixed part) (`app/docs/STATUS.md:297-300`, the plan's next action 16 [checked]). The 3D team's hours are
extra, and BEM waits on them.

---

## BE-15 For the owner (only questions that change scope or cost)

1. **Hours.** Record about 122 h for this milestone (the plan's two rows grow by about 90 h)? **Recommended: yes**; the
   measured agent time goes into the plan after the build. *If no answer:* built as designed, the plan updated.
2. **A Send is saved in the same version, with Undo**, not as a new version (the plan's 9 Nov line says "saves a new
   version"). **Recommended: same version**: a version per Send would fill the version list with copies of one drawing
   (each a full model, downloads and offline file), the client's link would move each time, and every Send would need
   the carry (whose matcher drops moved boxes by design). Staff who want a snapshot can make a new version from the same
   files first. A new version per Send costs about 6 h more (a copy-version path in the store, a route, the page). *If
   no answer:* same version.
3. **Move, turn and size drawn boxes in the app too** (Move mode, ±90°, typed sizes, Back to the drawing), not only boxes
   added by hand. The plan's 3 Nov line names re-kind, name, add and delete; the 3D team can move boxes in Max anyway.
   **Recommended: yes** (about 3 h of the total): the card needs these controls for added boxes, and staff will ask
   for them the first time a drawn chair is a little off. *If no answer:* built.

Not a question, a suggestion: the 3D team can try the boxes of the bank's current script today (BE-13 risk 1 without
the Send), before BE starts; it costs no build hours. The script with the button follows at the end of BE0.

---

## BE-16 Decided by the main session

24 Nov 2026, before the build:

1. **The owner's answers.** On 24 Nov the owner asked for speed ("plz be quick about this"), so the build starts at
   once with BE-15's recommended answers, which are also what BE-15 says is built when no answer comes: (1) about 122 h,
   recorded in the plan by the main session; (2) a Send is saved in the same version, with Undo; (3) moving, turning and
   sizing drawn boxes is built. The main session tells the owner, who can still change any of them.
2. **Branch** `box-edit`, made from `main` ce5837b. No step commits, switches branches, stashes or pushes; the main
   session commits a checkpoint after BE0, after BE1 - BE4, after BEI and after BER.
3. **One workflow** runs the build: BE0; BE1, BE2 and BE3 side by side; BE4; BEI (the one full run); BER (four
   reviewers: the data, carry and API; the viewer and staff app; the MAXScript, read line by line; the staff path walked
   in Edge and timed; then one fixer and a fresh check of the fixes). BEM waits for the 3D team's file.
4. **The plan and the product doc are the main session's**, not BEI's: BEI writes STATUS's section, `BE-GAPS.md` and
   `FOR_3D_TEAM.md` (and the plan's and product doc's figures go into its note for the main session).
5. **The early script** (BE-10.2) goes from `%TEMP%\wt-be0\for-3d-team\` to the owner as soon as BE0 is done; the owner
   passes it to the 3D team. BE0 copies it, with the draft `FOR_3D_TEAM.md`, into `app/docs/boxes/for-3d-team/` so it is
   kept in the project.
6. **Another run at the same time:** the held-out test of door finder 2 on the sixth drawing (Pres-3.dwg) writes only
   under `PROJECT/detector/blind_run_pres3/`, `PROJECT/detector/keys/pres3/` and `%TEMP%\wt-h6`. No BE step touches
   `PROJECT/detector/`. BEI's `git status` check expects those two untracked folders, the owner's
   `app/data/projects/test2/` and the `.claude/handoff/` notes, and nothing else outside `app/`.

---

## BE-17 Review notes

Each critic finding, checked against the code by the reviser, and what was done. C1 = data, C2 = workflow, C3 = tests
and hours. Accepted = taken as proposed; adapted = the problem fixed another way; rejected = not taken.

| Finding | Verdict | What was done, and why |
|---|---|---|
| C1-1 (high) added boxes dropped when a level moves | Accepted | [checked: `floor_map` needs levels within 10 mm, `piece_edits.py:207-208`; bank v2 with L2 +0.20 m pairs only L1, re-run]. Own floor pairing for added boxes; the row keeps the whole entry (BE-4). |
| C1-2 a re-based drawing leaves added boxes misplaced silently | Accepted | Per-floor moved-drawing test; boxes kept and listed; shift recorded, not applied (BE-4). |
| C1-3 (high) and C2-1 (high): repeated Sends add boxes again and show false conflicts | Adapted | Keys written by the button on new boxes and copies (C2-1's form), "save the scene now", a place fallback for an unsaved scene; `AddedBox.maxKey`; the base per scene kept as a record member `maxScenes` rather than tags on each entry (C1-3's form), so the viewer and the saver never edit it; fixtures "same file twice", "second Send", "Max-made box deleted after Apply" (BE-3.6, BE-10.3 - 10.4). |
| C1-4 (high) and C2-7: identity taken on trust, two identities | Accepted | `modelSha1` in `wtInfo` and on the point; the point wins; family sent and checked on every id row; place test for pre-button scenes, read-as version shown and changeable; the point replaced at each run [checked: suite stamp ≠ sha1] (BE-10.3 - 10.4). |
| C1-5 later-version files, added ids, identical models | Accepted | Later refused; added ids through `added` maps; equal `modelSha1` taken as is [checked: test2 v1 has a same-place pair] (BE-10.4 step 2). |
| C1-6 ids and custom keys reused | Adapted | The counter `lastAdded`, the PUT's refusal, re-mint in the 412 merge. The proposed extra mark check on added boxes is not needed once ids are never reused (BE-3.6, 7.1, 8.1). |
| C1-7 nulls in every answer | Accepted | [checked: re-ran the critic's script: `"kind": null, ...`]. `exclude_if` on every optional member, `removed` included; 412 by hand; a pin test (BE-6). |
| C1-8 and C2-9: shallow comparison wipes undo; Apply clears the stack | Accepted | [checked: `heightsOutbox.ts:139-146`, `useHeightsSaver.ts:239`, `index.ts:118`]. Canonical deep compare and copy; undoable `setFurnitureEdits` (BE-2.7, 8.1, 9.1). |
| C1-9 the carry's gates skip records without deletions | Accepted | [checked: `store/local.py:545,550`, `seed/build.py:297,306-308`; `carry_into` gives None, re-run]. Gates named and widened (BE-4). |
| C1-10 and C3-8: "flagged for a choice" dropped | Accepted | Built: `edit` and `candidate` kept; "Apply my edit to it" on the note; 2 h (BE-4). It is the plan's own line (`walkthrough_app_plan.md:126` [checked]), so built, not asked. |
| C1-11 per-field merge hides conflicts | Accepted | Delete against any change = conflict; follow rows; kept dependents get their place; fixtures (BE-10.4 steps 9, 11, 12). |
| C1-12 and C2-3: heights block moves, fill the list | Accepted | Per-kind height rows with a tick; never stops a move [checked: `furnApply` sets every box's height, `furniture_max.py:340-358`] (BE-10.4 step 10). |
| C1-13 re-kinded pieces jump onto desks | Accepted | Rule 2b: re-kinded unmoved pieces stay as drawn; per piece, not floor-wide [checked: 1 of 75 bank seats has its centre within 10 cm of a support, re-run] (BE-3.7). |
| C1-14 Max names can repeat | Accepted | Name from the id's own parts found against the keys; counter by id text; re-mint when the carry changes the floor key [checked: `furniture_max.py:432-435`] (BE-5.2, BE-4). |
| C1-15 and C3-11: pins and the six / seven scripts | Accepted | Pins listed (BE-11.3); the script set named (BEA-11) [checked: seven furnished scripts in `app/data`]; `wtInfo` without revision keeps BX's filtered-script pins. |
| C1-16 the added-lines anchor vanishes | Accepted | Lines go before the `wtMarkAll` line; a case for it (BE-5.2 A.3). |
| C1-17 odd records may differ between languages | Accepted | Odd-record cases in the shared file (BE-11.1). |
| C1-18 kinds lost on carry; text contradicts itself | Accepted | Built-in kinds still used become added kinds; unused added kinds dropped; the dangling "BE-4.3" fixed (BE-3.4, BE-4). |
| C1-19 carry tops from the model's `on` | Accepted | Tops from the old derived view, closed with the new one (BE-4). |
| C1-20 Undo after Apply overwrites later edits | Accepted | The inverse patch; a pages test (BE-2.9, 8.3). |
| C2-2 (high) geometry misread (0.9 scale "tilted", pivots, groups, modifiers) | Accepted | `objectTransform`, base object class and sizes; normalised tilt, skew, mirror [checked by arithmetic: 0.9 < cos 1°] (BE-10.3 - 10.4). |
| C2-4 floors misplaced | Accepted | Scene levels by `furnSceneLevels`; bottom z; layer wins for new boxes; the button fixes `<PX>_floor` / `<PX>_base` [checked: `out/maxscript.py:323-332`] (BE-2.8, 10.3 - 10.4). |
| C2-5 Max-made boxes lost or mis-kinded | Adapted | No "New furniture box" button (more untested MAXScript; ~2 h if wanted later). Instead: every floor's kind layers made at build, skipped Boxes named by the button, layer moves as notes, BE-1 corrected, `FOR_3D_TEAM.md` lists layer suffix → kind label [checked: no current layer is ever set]. |
| C2-6 whole scene moved | Accepted | In the reader only (a rigid fit in Python; the button stays thin) [checked: the datum is hidden, `out/maxscript.py:372`] (BE-10.4 step 5). |
| C2-8 a drag on a selected box moves it | Accepted | Explicit Move mode [checked: today every Orbit drag turns the view, `select.ts:215`] (BE-2.6, 9.2). |
| C2-10 the team's test misses actions | Accepted | The list covers every promised action and the extra cases; BEA-18 a must (BE-13, 11.2). |
| C2-11 "Furniture boxes only" appends | Accepted | Replaced; the refresh recipe (BE-2.8, 10.3). |
| C2-12 which copy is the original | Accepted | Names recorded at build and keying; handle only a tie-break (BE-10.3, wtSend step 4). |
| C2-13 add mode surprises | Accepted | First hit decides; one box per add unless Shift; the hint names the kind (BE-2.5). |
| C2-14 the card shows folded values | Accepted | Long side, short side, direction; the folding line (BE-2.2). |
| C2-15 Thai names empty in Max | Accepted | The family when the ASCII form is empty [checked: `ascii_name`, `furniture_max.py:100-103`] (BE-2.4, 5.2). |
| C2-16 odd spinner count | Accepted | `across:2` on the old last spinner [checked: 13 spinners, 6 `across:2` in the suite] (BE-5.2 A.4). |
| C2-17 the dialog's overlay hides the viewer | Accepted | A side panel, framing, outlines [checked: `dialog.tsx:28,44`] (BE-2.9, 8.3). |
| C2-18 rename and recolour have no cue | Accepted | Titles, cursor, pencil, hint [checked: `legend.ts:58,61`] (BE-2.3, 9.3). |
| C3-1 (high) broken pins owned by nobody | Accepted, and reduced at the source | No revision in `wtInfo` and BX's body for deletion-only records keep `box-delete.spec.ts`'s pins; the rest listed with owners and the grep rule; 1.5 h [checked: `test_bx_piece_edits.py:216,286-299,302-323,354`, `upload.spec.ts:217,222-223`] (BE-11.3, 12). |
| C3-2 (high) Max part done without a run | Accepted | Early script, `keys.json` both ways, BEA-18 must with its test, BEM step (BE-10.2, 11, 12, 14). |
| C3-3 files with two owners | Accepted | BE0 writes the case file's base, BE1 owns it after; `viewer.ts` to BE1 [checked: `viewer.ts:128-129`]; the builder test to BE0; harness specs named (BE-11.1, 12). |
| C3-4 the oracle cannot run in BE0 | Accepted | Explicit derived pieces in `max-cases.json`; generator fields vs explicit strings (BE-10.2). |
| C3-5 the "from v1" fixture cannot exist | Accepted | A v3 made in the test from v2's files [checked: bank v1 has 0 pieces] (BE-11.1). |
| C3-6 Ctrl+Z for a 3ds Max file contradicts the mechanism | Accepted | Undoable Apply; criterion in BEA-3. |
| C3-7 fixed parts and forecast too low | Accepted | BE0 5 h, BEI 4 h, BER 8 h, BEM 4 h, pins 1.5 h; forecast with a fixed part [checked: doors O0 10, OI 11, OR 14 h] (BE-14). |
| C3-9 the "new version" e2e test | Accepted | Proven in `test_be_carry.py`, `pages.test.tsx`, `format.test.ts`; no e2e [checked: no e2e reads the note today] (BEA-9). |
| C3-10 no checks per step | Accepted | BE-12.1; BEA-1 gains the offline acceptance, the upload-walk compare, the prototype run. |
| C3-12 contradicting tests | Accepted | BEA-10 by `test_be_effective.py`; BEA-16 by the harness with `?edit=1` and `box-edit.spec.ts`. |
| C3-13 promises without criteria | Accepted | BEA-4 (hostile and long names), BEA-19 (counts, warnings). |

**The reviser's own changes** (no finding): (1) **what stands on a moved table follows it** (BE-3.7 rule 2a) instead
of the draft's "saved as moved too": with saved moves, deleting a moved table would have left its computer behind on the
floor (the placed exception), unlike an unmoved table; followers keep the closure, the carry and the Max reading
consistent. (2) The card keeps `box-kind` as text (BX's pins) and adds the select beside it. (3) BE-3.2's citation: the
w / d swap is BE's rule; `finish()` only folds the turn. (4) `wtInfo` drops the revision and (5) BX's body is kept for
deletion-only records (see C3-1). (6) The Max part needs the team's run before it is called done (BE-1).

---

**What the reviser checked, and what not.** Read at ce5837b: `piece_edits.py`, `store/local.py` (`write_overrides`, the
carry call, `carry_heights`), `seed/build.py`, `seed/sources.py`, `models.py`, `views.py`, `routes/furniture.py`,
`heightsOutbox.ts`, `useHeightsSaver.ts`, the viewer's `furniture/index.ts`, `viewer.ts`, `select.ts`, `legend.ts`,
`ui/dialog.tsx`, the vendored `furniture_max.py` and `furniture_kit.py`, the template (parts, Update levels, footer,
layer helper), the BX tests and specs the critics cite, BX.md decisions 9 - 10, the doors round's hours and owners,
STATUS's times, the plan's brief. Ran read-only (nothing written under PROJECT): the data critic's three scripts through
`node tools/run-py.mjs`, and a spinner count. Not checked: anything in 3ds Max (BE-13); whether today's suites pass (no
test was run). The agent-time figure is a forecast.
