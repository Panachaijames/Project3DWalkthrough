# Contract issues and notes: BE2, the API of box editing and the 3ds Max round trip (24 - 25 Nov 2026)

Written only by the API step BE2 (docs/boxes/BE-DESIGN.md BE-3, BE-4, BE-5, BE-7, BE-10.4, BE-11, BE-12). It ran on the
branch `box-edit` beside BE1 (viewer) and BE3 (staff app), with its own row of BE-12: API port 8782 and CDP 9782 (neither
was used: every test runs the API in-process through FastAPI's TestClient), `WT_TMP=%TEMP%\wt-be2`,
`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it. A first BE2 agent built everything on 24 Nov and was cut off
by the account's usage limit at about 17:00, before the last checks and this note; a second agent resumed on 25 Nov
from its notes (`%TEMP%\wt-be2\NOTES.md`), ran the remaining checks, made one fix in the seed (section 3 item 9),
followed the viewer step's general form of R6's kept places (section 3 item 5), answered the staff-app step's request
to give a stale If-Match its 412 before the record's checks (section 3 item 12) and wrote this note. Nothing was committed, pushed or deployed; `app/data` was only read (the read-only script checks of
`test_be_max_edits.py`); nothing outside `app/` was written but `%TEMP%\wt-be2`; nothing under `PROJECT/detector/` was
touched; the contracts (BE0's) were not changed.

## 1. What was built, file by file

| File | What | Design |
|---|---|---|
| `services/api/walkthrough_api/furniture_edits.py` (new, 1,387 lines) | The record and its derived view, pure functions over plain dicts. `effective(model, record)`: the derived view `{kinds, pieces}`, rules R0 - R10 of `effective.cases.json` (BE1's TypeScript `effectiveFurniture` passes the same file). `live(model, record)`: the record as every reader answers and uses it (read leniently, normalised, closed, ordered; all six keys). `canonical(model, record, saved)`: the PUT's strict check (422 `invalid_furniture_edits`) and its canonical record, the counter never lowered, an id never handed out twice. `merge_body(sent, saved)`: the PUT's body rule. `carry(old_model, old_record, new_model, from_version, old_heights)`: a new version's carry-over. Helpers: `normalise` (R3), `same_place` (R4), `split_id` (an id's floor, kind and number found against the keys), `added_id_parts`, `numbers_in` (the counter), `derived_kinds`, `deletions_only`, the 22 built-in kinds (`BUILTIN_KINDS`, compared with `fixtures/boxes/builtin-kinds.json`) | BE-3, BE-3.7, BE-4, BE-7.1 |
| `services/api/walkthrough_api/max_edits.py` (new) | A, the edits in the 3ds Max download, `rewrite(script, model, record)` on a script that has B: deleted boxes as BX filters them; every drawn box whose line changes written again with the generator's number formats (copied from the vendored `furniture_max.py`; the API never imports the builder); object names `<PX>_<floor>_Furn_<kind>_<n>_<name or family>` from the id's own parts; added boxes before the `<PX>_wtMarkAll()` line; added kinds appended to the four arrays, the materials, the spinners (`across:2` on an odd count) and both read lines; recolours, renames, saved heights as the spinners' start values; line 3. Every anchor once, else `StoreError` (500 `store_error`) | BE-5.2 A |
| `services/api/walkthrough_api/max_send.py` (new, 1,373 lines) | The Send reader, `answer(store, version, request)`: the twelve steps of BE-10.4 (file checks, identity and version, frames, geometry from `objectTransform`, a scene moved as a whole, floors, which box is which, the base per scene, three-way changes and conflicts, heights per kind, what stands on what, the proposed record through `furniture_edits.canonical`). Writes nothing | BE-7.2, BE-10.4 |
| `services/api/walkthrough_api/furniture_csv.py` | `derived_csv_text(model, view)`: the list from the derived view (rule R10, byte for byte the viewer's `furnitureCsv` on every case; the `name` column only when a live box has a name; the formula guard covers it). `record_csv_bytes(model, record)`: the download; a record with nothing beyond deletions takes the exact old path (`csv_bytes` with the removed ids), so its bytes are today's | BE-5.1, BE-7.3 |
| `services/api/walkthrough_api/piece_edits.py` | The carry's new reasons and their words (`kind gone`, `no floor of its stack`, and for added boxes that were kept but should be checked `kept: level a -> b`, `kept: the drawing moved`, `kept: near <id>`); `carried_note` reads the rows' `what`, `edit` and `candidate` leniently (an odd member left out) | BE-4 |
| `services/api/walkthrough_api/views.py` | `record_json`, `live_record` (the saved record as every reader takes it; the model read only when the file has a furniture member); `overrides_of` answers the whole live record, each of the five keys left out when empty; `conflict_details` (412) built by hand, no null; `carried_edits_of` passes `what`, `edit`, `candidate`; `canonical_heights` takes the derived kinds (heights of added kinds) | BE-7.1, BE-4 |
| `services/api/walkthrough_api/routes/furniture.py` | The PUT's body: a stale If-Match answered 412 first (section 3 item 12); the sent members over the live saved record (`merge_body`, the body rule), the heights against the derived kinds (422 `invalid_heights`), BX's ids check (422 `invalid_piece_edits`), then `furniture_edits.canonical` (422 `invalid_furniture_edits`), written with If-Match (the store checks the revision again under its lock). `readMaxSend`'s body (404 `no_furniture` for a version without furniture, else `max_send.answer`). The decorators and route texts are unchanged | BE-7.1, BE-7.2 |
| `services/api/walkthrough_api/routes/downloads.py` | Max script: a version with furniture gets B (`max_send_block.add_send`, BE0's; `ValueError`/`ScriptMismatch` -> 500 `store_error`) then A; a version without furniture (the bank's v1) the stored file as before. CSV: `record_csv_bytes`. The offline file: unchanged (it embeds `overrides.json` as stored, BE-5.3) | BE-5.2, BE-5.3, BE-7.3 |
| `services/api/walkthrough_api/store/local.py` | `write_overrides(..., piece_edits=None, edits=None)`: each `pieceEdits` entry written by hand (`piece_entry`: `removed` only when exactly true, `kind`, `name`, `place` with `floor` only when given; never a null); `edits` None keeps the five keys, a mapping replaces all five (empty = absent). `create_version`: the carry runs when the old record holds any edit (BE-4's widened gate) through `carry_furniture_edits`; `overrides.json` written when a height or a carried edit exists. `stored_model` (the old model read strictly and checked against its sha1, shared with BX's carry) | BE-3.1, BE-4 |
| `services/api/walkthrough_api/seed/build.py`, `seed/__main__.py` | The seed's re-map runs for any furniture edit through `furniture_edits.carry` and rebuilds the whole record (`maxScenes` never carried); the heights as they were but for those of added kinds that did not carry (25 Nov, section 3 item 9); BX's log line for a record of deletions only, a longer one otherwise; the help texts name every edit | BE-4 |
| `services/api/tests/test_be_effective.py` (new, 20 tests) | The derived view and the CSV against every case of the shared file (56 cases on 25 Nov); `live` is a fixed point and keeps the view; nothing beyond deletions gives today's list (bank, suite, hotel); the built-in kinds table; `normalise` (11 cases); ids split against the keys; R6's kept places (an API-side check); hostile, too long and Thai names in the list; the canonical record's order and counter | BEA-4, BEA-7, BEA-10 |
| `services/api/tests/test_be_put.py` (new, 12 tests) | Mixed edits in one PUT and every reader showing them (GET, `getVersion`, a fresh API, the file); an entry with only `kind` and a place without `floor` (BE-6's pin); normalising and dropping what equals the model; the older tab's body rule; a full body replaces, empty clears; the counter; 422 `invalid_furniture_edits`; heights of added kinds; the 412's details; a stale If-Match is 412 before the checks (25 Nov); an odd record read leniently; `write_overrides` keeps and replaces; no null in any answer | BEA-8 |
| `services/api/tests/test_be_max_edits.py` (new, 16 tests) | The cases' copied derived views still equal `effective`; every rewritten and added line against the vendored generator's oracle (10 cases), with names, ids, families, arrays, materials, spinners, read lines; line 3; refusals of a script that does not match; B then A on every furnished script (seeded BB v2, PS, HL; read only and when there, `app/data` and `%TEMP%\wt-r0\acc-9nov`); the download route with edits; a version without furniture | BEA-2, BEA-4, BEA-5, BEA-11 |
| `services/api/tests/test_be_carry.py` (new, 10 tests) | The same drawing carries every edit; only added boxes and kinds; a box the new drawing moved, named with a candidate; added boxes kept when a level is corrected (L2 raised 0.20 m) and when a floor is added in front; a moved drawing flagged with its shift; a built-in model kind the new drawing lacks becomes an added kind; the note on the version detail; deletions only = BX's carry exactly; the seed re-maps every edit | BEA-9 |
| `services/api/tests/test_be_max_send.py` (new, 55 tests: 54 run, 1 skipped) | Every fixture of `fixtures/boxes/max-send/cases.json` through the route (41: counts, refusals, notes, read-as; no null; row keys unique; conflicts first); full rows and proposed records of the cases that decide something; Apply through the PUT and the same file again; heights per kind with the tick; a second Send; a scene not saved; a later version and one with the same model; the reader needs nothing outside `keys.json`; files that are not Send files; refusals the fixtures do not cover; a scene built before the button read as another version and `asVersion`; geometry from object transforms; `test_the_3d_teams_file` (BEA-18) skipped with its named reason until step BEM adds the team's files, failing under `WT_INTEGRATION=1` | BEA-12, BEA-18 |
| `services/api/tests/test_bx_piece_edits.py`, `services/api/tests/test_routes.py` | BE-11.3's API pins and BE0's section 5 pin (section 2) | BE-11.3 |
| `docs/contract-issues/BE2.md` | this note | BE-12 |

## 2. Pinned and guarded files edited on purpose

Each is named in BE-11.3 or in BE0.md section 5, except one (marked).

* **`test_routes.py::test_max_script`** (lines 203 - 219; BE-11.3's `:200-210`): every seeded script equalled its
  prototype file. Now a version with furniture gets the prototype file with B (`max_send_block.add_send` with the
  version's prefix, project, version, model sha1 and stamp: every stored line kept, in order, plus the known additions,
  which `test_be_max_send_block.py` checks line by line); the bank's v1 (no furniture) the file as it is.
* **`test_bx_piece_edits.py`**:
  * a helper `with_send` (line 96): B of a stored script for a version.
  * `test_invalid_piece_edits` (lines 166 - 188; BE0.md section 5): the bodies `{'kind': 'seat'}` and `{'removed': True,
    'kind': 'seat'}` were FastAPI's own 422 ("a later step's field"); `kind` is a member of `PieceEdit` now, so the unknown
    member is `colour`; added: a body of step BE naming a kind that is not a kind of the version is 422
    `invalid_furniture_edits` (count 1, the problem names it).
  * `test_an_odd_file_is_read_leniently_everywhere` (lines 203 - 232): (a) **not named in BE-11.3**: the odd file's "a
    later step's field beside it" was `kind: 'seat'` on `L1-table-001`; with step BE that is a real re-kind of the desk,
    which changes what the test reads, so the unknown member is `colour: 'red'` (the test's meaning kept: an unknown
    member beside `removed: true`, the deletion counts); (b) BE-11.3's `:216`: `content == stored` is now `== with_send(stored)`.
  * `test_max_script_without_deletions_is_the_stored_file` (lines 303 - 325; BE-11.3's `:286-299`): the download is the
    stored file with B; it is sent from bytes now (B is added on every download), so the FileResponse's `etag` and
    `last-modified` are gone; a heights-only save changes the download on purpose: line 3 reads `-- Walkthrough furniture
    edits: the window starts at 1 height saved in the app.` and the Table spinner starts at 600; "Restore all" gives the
    first download again.
  * `test_max_script_with_deletions` (lines 328 - ...; BE-11.3's `:302-323`): the filter is applied to the stored script
    with B, and the saved table height is the spinner's start value; the rest of BX's pin as it was (the exact filtered
    bytes, line 3, the CRLF count).
  * `test_every_box_deleted` (line 384; BE-11.3's `:354`): the empty `HL_furnAll` body now holds `    HL_wtMarkAll()`.
* **Not changed, and still green**: every other line of `test_bx_piece_edits.py` (the carry and seed pins the design
  cites as lines 443 - 632 at ce5837b included), `test_hardening.py` (`:270`, the 412 without edits), `test_store.py`
  (`:75-88`, the heights-only file's bytes), `test_offline.py`, `test_openapi.py`.

**The grep of the test tree** (BE-11.3's rule: `pieceEdits:` bodies, Max byte compares, `furnAll`, `data-wt=box-kind`,
`toEqual({ heights`, plus `max-script`, `readMaxSend`, `invalid_piece_edits`):

* Moved by BE2's change and **owned by other steps** (BE-11.3 names them): `tests/e2e/web.spec.ts:162` (BE-11.3 says
  `:161`; the Max download byte-equal to the stored file) and `tests/e2e/upload.spec.ts:217` (mock arm) and `:222-223`
  (real arm, the upload profile's script, now with B): **BE4**; the mock API's Max download mirroring B
  (`apps/web/test/mock-api/core.ts`, seen done): **BE3**.
* Still holding, unchanged: `tests/e2e/box-delete.spec.ts:320, 403, 408, 413, 467, 475` (BX's PUT bodies: the server's
  body rule keeps them) and `:348`, `:421` (B is constant per version, and A for deletions only without a saved height is
  BX's filter exactly: `test_be_max_edits.py::test_line_three_and_what_is_left_alone` pins that on `tiny`; a spec that
  saves a height first would see the spinner change, on purpose); `test_r5_builder.py:206-207`,
  `test_u5_builder.py:130-131, 157-158` and `tests/e2e/rooms.spec.ts:380-381` read line 2 or one text of the download (B
  adds nothing before line 3); `offline.spec.ts`, `structure.spec.ts`, `upload-walk.spec.ts` read the stored file, not
  the download; `test_del_deletes.py:130` (404 of a deleted version); `test_upload_scaffold.py` (the upload routes, not
  `readMaxSend`).
* `pieceEdits:` bodies, `toEqual({ heights`, `data-wt=box-kind`: only in BE3's and BE4's files; BE2 changes none of the
  answers they pin (the five keys appear only when not empty).

## 3. How BE2 read the design where it is silent, and its departures

1. **Two readers of the record.** `effective()` follows R0 - R10 of the case file exactly. Every server reader (GET,
   `getVersion`, the 412, the CSV, the Max script, the carry, the Send reader) derives from `live(stored)`, which also
   drops what the PUT would refuse (an added id of the wrong shape, a name too long, a scene of the wrong shape ...): BX's
   principle that a GET never hands the tab something its next PUT is refused for.
2. **The body rule** (BE-7.1). A PUT "touches" the furniture when it sends any of the six members. One that sends
   `pieceEdits` and none of the five new keys sets and clears `removed` only and keeps every other field and key (an
   older tab, or a tab whose edits are deletions only). The record checked is what was sent over the **live** saved
   record, so a save never fails on an odd entry already saved (it is dropped there). Order of the checks (after a stale
   If-Match's 412, item 12): heights against the derived kinds (422 `invalid_heights`), then BX's ids (422
   `invalid_piece_edits`), then `canonical` (422
   `invalid_furniture_edits`, details `{problems: the first 20 sentences, count}`). A PUT with `{heights}` only keeps the
   whole saved record as it is.
3. **The counter against Ctrl+Z** (a conflict in the design). BE-7.1 refuses an added id or custom key at or below
   `lastAdded` that is not in the saved record; BE-2.5 says Ctrl+Z brings back a deleted added box. Once the delete is
   saved, the undo re-sends the old id and the PUT refuses it (422). BE2 kept the design's rule; BE3's saver resolves it
   on the client (`remintRefused` in `apps/web/src/lib/furnitureEdits.ts`: such an id or key is minted again before the
   PUT and its references rewritten). BE1.md (section "BE2 / BER, open") suggests the other way: the API accepts an id
   at or below `lastAdded` that is neither a model id nor another added box's, so the box comes back with its own id
   (its 3ds Max name and `maxScenes.keys` unchanged). Both work with the code as it is (the server refuses, the client
   re-mints); BER decides whether to keep the design's rule.
4. **Added boxes kept with a note** (BE-4: "its floor's level changed ...: check it", "the drawing moved: check its
   place", a drawn twin near) are rows of `carried-edits.json`'s `notCarried` with `what: ['added']`, `edit` (the whole
   added box) and `newId` (its id in the new version), `why` `kept: ...`; their reason text starts with `kept; `. An added
   box that was NOT kept (no floor of its stack left, its kind gone) has `what: ['added']` and no `newId`. `kindsDropped`
   rows are `{key, label, why: 'unused' | 'not in the new drawing'}`; `shift` is keyed by the OLD floor key; `added` maps
   old id -> new id.
5. **R6's kept places.** BE-10.4 step 11 ("one kept in 3ds Max whose support 3ds Max deleted gets its row's place, the
   placed exception keeps it") cannot be said with the case file's first R6 when the computer did not move: its place
   equals where it stands without it, so R2 / R6 drop it and the closure removes it with its desk. BE2 read it as: a
   follower of a removed, unplaced support keeps such a place (24 Nov, Python only). BE1 made it general on 25 Nov
   (`effective.ts`, and the case file's R6 "Kept places", cases 51 - 56): a place R2 or R6 drops is kept when the support
   the piece would stand on without it (2a: its drawn support, placed or not; 2c: the builder's rule at its drawn place)
   is a removed piece; the piece then takes rule 3 at that place. The Python follows that rule now
   (`furniture_edits._Derived`: `_dropped`, then a kept-places pass after the first support pass), and passes all 56
   cases. A record of deletions only has no place, so nothing old moves.
6. **The Max download is bytes, not a FileResponse**, for every version with furniture (B is added on each download):
   no `etag` / `last-modified` there any more (BE-11.3 foresaw the pin). Line 3: BX's sentence when the edits are
   deletions only; otherwise `-- Walkthrough furniture edits: 3 boxes left out (...), 5 changed, 2 added, 1 kind renamed,
   1 kind recoloured, 1 kind added, the window starts at 2 heights saved in the app.` (only the parts that apply; a saved
   height counts when its whole mm differ from the model's). Edits that change no line (a name with no ASCII form, as a
   Thai name) give the download with B alone. An object name takes the name's ASCII form cut to 40 characters (trailing
   space, `_` and `-` taken off), else the family's.
7. **`readMaxSend`'s reasons** (BE-7.2 names the refusals, not their codes): `invalid_max_send` `details.reason` =
   `not-a-send-file`, `bad-field`, `not-finite`; `max_send_refused` `details.reason` = `not-metres`, `other-prefix`,
   `other-project`, `later-version` (+ `version`), `no-version` (+ `version`), `no-model` (+ `version`),
   `not-this-version` (+ `version`), `scene-moved` (+ `move: [dx, dy]` in metres and `turn` in degrees). BE0's case name
   `units-cm` is answered as `not-metres`.
8. **BE0's expected counts** (`max-send/cases.json`, 41 cases) are all as BE0 wrote them; no count needed correcting.
   `scene-not-saved-other-box` is confirmed: a key given again by a scene not saved after the last Send names the added
   box only when the row stands in that box's place; otherwise that box was deleted and the row is a new box (1 deleted, 1
   added; `test_a_scene_not_saved_gives_a_key_again` pins the rows).
9. **Fix of 25 Nov in the seed.** The re-map kept the saved height of an added kind that did not carry (no carried box
   uses it: `kindsDropped`). The PUT refuses a height of a kind the version does not have, so a tab handed that height
   could never save again (422 `invalid_heights`). The seed now drops the heights of the old record's added kinds that are
   not kinds of the new record, as a new version's carry does (`carry_heights` plus the carried added kinds' heights). A
   record of deletions only has no added kind: BX's result is unchanged. `test_the_seed_remaps_every_edit` pins it.
10. **Rows of the Send answer**: `key` is unique per row (the page's version id for a box that exists, the 3ds Max key
    for a new one) and is what `keepApp` names; `group` is `conflict`, `change`, `follow`, `kept` or `not-applied`
    (conflicts first, then the furniture list's order); `what` holds `moved`, `turned`, `resized`, `floor` (to another
    floor), `deleted`, `added`, `copied`, `follows`, `kept` or `not-applied`; `detail` is the row's sentence ("moved 1.12
    m", "turned 90 degrees", "600 x 600 -> 700 x 600", "to Level 2", "copied from L1-seat-004", "moves with its table /
    desk", "stays where it was; its table / desk moved", "deleted with Table / desk L1-table-005", "3ds Max: deleted; the
    app: moved 1.12 m", "changed in the app since: kept", "tilted in 3ds Max: not applied (...)", "not applied: not found
    in v3"). Every text from the file goes only into these texts and the notes.
11. **`proposed` is the whole record to save**: a member left out is empty (it is not "keep"); `heights` is there only
    when a 3ds Max height is taken, and then it is the whole heights map. `revision` is the saved record's revision the
    answer was worked against (the If-Match of Apply).
12. **A stale If-Match is answered 412 before the record's checks** (25 Nov, BE3's request in `BE3.md` section 4). The
    PUT compared If-Match only when writing, after the checks, so a tab behind another tab's save could get a 422 caused
    by that other save (an id both tabs minted, refused as "handed out before"; a height of an added kind the other tab
    took away) instead of the 412 whose merge mends it (BE-8.1's re-mint), and the 422 is not sent again by itself. The
    route now reads the saved revision first and answers 412 `revision_conflict` (the same message and details as the
    store's) when If-Match names another; with the current revision the record is checked as before, and the store
    still checks the revision under its lock (a save landing in between is a 412 as before). A malformed If-Match (`*`,
    a list) is a 412 before the checks too. No pin asked for the old order (BX's tests send valid bodies with a stale
    If-Match); `test_a_stale_if_match_is_412_before_the_checks` pins the new one.

## 4. Requests to other steps

* **BE1** (viewer): `canonicalEdits` keeps a `kindEdits` member that equals the model's (for example `seat: {label:
  'Chair / stool', colour: '#e07b00'}`, the case `kind-edits-of-added-kinds-ignored`); BE-3.3 and the API drop it. The
  PUT's answer then differs from the tab's edits, so `sameFurnitureEdits` is false and the saver calls `onRemoteEdits`,
  which clears the undo stack (for example after renaming a kind back to the drawing's name). Please drop them in
  `canonicalEdits`; a case of the canonical record in the shared file would pin it (the file compares views only).
  Everything else agrees: a read-only comparison of `effective.ts` / `canonicalEdits` with the Python on 1,561 records
  (the 56 shared cases, 5 kept-place shapes and 1,500 random records over `tiny` with deletions, re-kinds, names, places,
  added boxes and kinds, heights and kind edits) found the derived views equal on every one and this one difference in
  18 records.
* **BE3** (staff app): (1) `format.ts` words every carried-edits row "... did not carry (...)" and counts it in "The edits
  of N boxes of v2 did not carry over"; a row with `what: ['added']` **and** a `newId` is an added box that was kept (see
  section 3 item 4) and reads wrong that way ("the box added here did not carry (kept; ...)"). (2) `proposed` (section 3
  item 11). (3) The error codes and reasons of section 3 items 2 and 7. Already seen done in BE3's files, thanks: the
  re-mint before a PUT (item 3) and the heights of an added kind that goes (`tidyHeights`). BE3's request to BE2 (412
  before the checks) is done: section 3 item 12; the two-tab case of BE3.md section 6 now gets its 412.
* **BE4** (browser specs): the e2e pins of section 2; BE-11.3's replacement check "every stored line kept, in order,
  plus the known additions" is what `test_be_max_send_block.py` does in Python.
* **BEI**: the API tests outside BE2's list that touch BE2's modules were not run by BE2 (the owner's way: BEI runs
  everything once): `test_furniture_csv.py`, `test_seed.py`, `test_u5_save.py`, `test_u5_store_seed_csv.py`,
  `test_del_deletes.py`, `test_r5_builder.py`, `test_u5_builder.py`, `test_u5_builds.py`. `test_the_3d_teams_file` stays
  skipped until BEM; under `WT_INTEGRATION=1` it fails on purpose.
* **BER** (points worth a look): (1) cost: `live()` runs on every GET and PUT; with 2,000 added boxes of a kind that
  stands on things (the limit) it takes about 1.8 s on the bank (the builder's rule looks at every piece), with 200 about
  0.04 s, with 2,000 seats 0.06 s; a PUT derives the record about four times (the saved record, the strict check, the
  saved record again for the counter, the answer). (2) The Send reader's search for a scene moved as a
  whole is quadratic in the marked rows when every box moved differently (the 2 MiB guard allows about 2,900 rows);
  typical scenes fall to a few candidate moves. (3) Item 3's rule against Ctrl+Z. (4) Item 5, R6's kept places.

## 5. What BE3, BE4 and BEI need to know

* **The furniture PUT** (`putFurnitureHeights`, decorator unchanged): body `{heights, pieceEdits?, kindEdits?,
  addedKinds?, addedBoxes?, lastAdded?, maxScenes?}`; a member left out keeps the saved one, a member sent replaces it
  (empty clears it); the body rule of section 3 item 2. Errors: 412 `revision_conflict` first when If-Match names another
  revision than the saved one (section 3 item 12); then 422 `invalid_heights` (a kind that is neither the
  model's nor an added kind of the record being saved, or out of 10 - 5000 mm), 422 `invalid_piece_edits` (BX: ids that
  are not pieces of the model, `details {unknownIds, count}`), 422 `invalid_furniture_edits` (`details {problems: the
  first 20 sentences, count}`: a kind that does not exist, an added kind's key / colour / height / base / flags, magenta,
  an added id not `<floor>-<kind>-<n>` with n above 900 or not unique, an id or custom key handed out before, a floor that
  is not the model's, a number not finite, a side outside 0.01 - 30 m, a label of 1 - 40 or a name of 1 - 60 characters
  with a control character or too long, more than 40 added kinds, 2,000 added boxes, 8 scenes or 4,000 entries in one, a
  member that is not the record's), FastAPI's own 422 for a member of the wrong type or an unknown one (before the
  route runs). The 412's `details`: `{revision, heights, updatedAt}` and the live record (each of the six furniture keys
  only when not empty, as BX's `pieceEdits`).
* **Answers** (PUT, GET `getFurnitureHeights`, `getVersion.overrides`): the live record, normalised (places to the mm
  and 0.01 degree, `w >= d`, the turn folded; `floor` only when it is not the piece's own), closed (what stood on a deleted
  box is deleted with it unless it has a place of its own) and ordered (the furniture list's order); `pieceEdits` always
  there (`{}` when none); the five keys only when not empty; no null anywhere; `lastAdded` never lower than the saved one
  or any number in use.
* **`readMaxSend`**: `POST /api/projects/{projectId}/versions/{version}/furniture-max-send`, body `{file, keepApp?,
  takeHeights?, asVersion?}` (an unknown member is FastAPI's 422; the 2 MiB body guard applies). 200 `MaxSendAnswer
  {revision, sent {at, scene, maxVersion}, readAs {version, identity 'point' | 'script', why}, counts {moved, turned,
  resized, deleted, added, copies, otherFloor, conflicts, kept, follows, notApplied, heights}, rows, heights [{kind,
  label, maxMm, appMm, take}], notes, proposed}`; 404 `project_not_found`, `version_not_found`, `no_furniture`; 422 as in
  section 3 item 7. It writes nothing; Apply is the PUT with `proposed` (item 11) and If-Match = `revision`.
* **Downloads**: the Max script of a version with furniture = the stored script + B + A (B constant per version: no
  revision in it); the CSV = the derived list (today's bytes when the record holds nothing beyond deletions); the offline
  file embeds `overrides.json` as stored (the five keys included; `maxScenes` is ignored by the viewer).
* **A new version**: `source/carried-edits.json` as BX's plus `added`, `kindsDropped`, `shift` and, on rows, `what`,
  `edit`, `candidate` (section 3 item 4); `getVersion.carriedEdits.boxes[]` carries `what`, `edit`, `candidate`, `newId`
  when there; "Apply my edit to it" applies `edit`'s kind, name and place to `candidate` as an ordinary edit.
* **Fixtures** BE2 reads (all BE0's, unchanged): `fixtures/boxes/max-cases.json`, `max-oracle/`, `max-scripts/`,
  `builtin-kinds.json`, `max-send/` (43 files, `cases.json`, `keys.json`); the viewer's `effective.cases.json` (BE1's, 56
  cases on 25 Nov). The 3D team's files go to `fixtures/boxes/max-send/3d-team/<name>.json`, with `<name>.expect.json`
  holding the counts when the team noted what they did (BEM).

## 6. Checks (`WT_TMP=%TEMP%\wt-be2`)

| Command | Result |
|---|---|
| BE-12.1's BE2 list, run 1 (25 Nov, before the seed fix and the R6 change): `node tools/run-py.mjs -m pytest` on `test_bx_piece_edits.py`, `test_be_carry.py`, `test_be_effective.py`, `test_be_max_edits.py`, `test_be_max_send.py`, `test_be_max_send_block.py`, `test_be_put.py`, `test_routes.py`, `test_hardening.py`, `test_store.py`, `test_offline.py`, `test_openapi.py` | **265 passed, 1 skipped** (the 3D team's file), 127 s. Per file: 35, 10, 20, 16, 55 (1 skipped), 15, 11, 38, 27, 13, 21, 5 |
| `node tools/check-openapi-additive.mjs`, `--base 9eb2d58`, `--base 8195ec1` | ok, exit 0 each: 37 / 13 / 39 old operations and 69 / 18 / 75 old schemas unchanged; 40 operations, 90 schemas now; copies equal |
| after the seed fix: `test_be_carry.py` | 10 passed |
| after following BE1's R6 (the case file at 56 cases): `test_be_effective.py`, `test_be_max_edits.py`, `test_be_put.py`, `test_be_max_send.py`, `test_be_carry.py` | 111 passed, 1 skipped |
| BE-12.1's BE2 list, run 2 (after the seed fix and the R6 change, the case file at 56 cases) | **265 passed, 1 skipped**, 135 s, exit 0 |
| after the 412 change: `test_be_put.py`, `test_be_carry.py` | 22 passed (12 + 10) |
| BE-12.1's BE2 list, run 3, the last (after the 412 change; the case file still at 56 cases, `effective.ts` of 08:44) | **266 passed, 1 skipped** (the 3D team's file), 62 s, exit 0. Per file: `test_bx_piece_edits` 35, `test_be_carry` 10, `test_be_effective` 20, `test_be_max_edits` 16, `test_be_max_send` 55 (1 skipped), `test_be_max_send_block` 15, `test_be_put` 12, `test_routes` 38, `test_hardening` 27, `test_store` 13, `test_offline` 21, `test_openapi` 5 |
| the TypeScript / Python comparison (scratch, read only: `%TEMP%\wt-be2\cmp_ts.py` with `ts_view.mjs` through the local `jiti`) | 1,561 records: derived views equal on all; canonical records equal but for section 4's `kindEdits` (18 records) |
| `live()` timing (scratch `%TEMP%\wt-be2\perf_live.py`) | section 4, BER (1) |
| `__pycache__` under `services/` and `tools/` (outside the venvs), at the start and the end | none |
| `git status` outside `app/` | only the `.claude/handoff/` notes (none written by BE2) |
| the first BE2 agent's runs (24 Nov, from its notes) | `test_be_effective` 20, `test_be_put` 11, `test_be_max_edits` 16, `test_be_carry` 10, `test_be_max_send` 54 + 1 skipped; BX, routes, hardening, store, offline, openapi and `test_be_max_send_block` together 154 passed; the scratch checks of the effective cases (25 / 25 then), the oracle (10 / 10) and the Send cases (41 / 41) |

The full suites, the e2e run and the guards of BEA-1 were not run (BEI's).

## 7. What BE2 could not do

Nothing of the round trip has run in 3ds Max: the Send reader is tested on BE0's modelled files, and
`test_the_3d_teams_file` (BEA-18) waits for the team's files (BEM). BE2 did not change BE1's `canonicalEdits` (section 4)
or BE3's note wording (section 4): those files are theirs.
