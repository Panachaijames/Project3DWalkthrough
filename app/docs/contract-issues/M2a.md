# Contract issues and notes: M2a, the record's `looks` and `views` (14 Dec 2026)

Work order M2a of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-4 "Wall looks" and FV-5 "Saved views"), branch
`first-version-rest`. API part only. Nothing was committed, pushed, switched, stashed or deployed; no install; `app/data`,
`app/dist` and the ports 5710 / 8710 were not touched; `WT_TMP=%TEMP%\wt-m2a`.
**No contract change**: `models.py`, `store/base.py`, `apps/web/openapi.json`, the generated client and the route decorators did
not move (`Looks`, `SavedView` and the body / answer members `looks`, `views` are FV0's); `node tools/check-openapi-additive.mjs`
is ok.

## 1. What changed

| File | What |
|---|---|
| `services/api/walkthrough_api/fv_scene.py` (new) | `canonical_looks`, `live_looks`, `canonical_views(model, views)`, `live_views(model, raw)`, `carry_scene(old_model, saved_looks, saved_views, new_model)` and the constants (`LOOK_GROUPS`, `MAX_VIEWS` = 50, ...) |
| `.../routes/furniture.py` | `putFurnitureHeights` reads `body.looks` and `body.views` and passes them to the store as `fv`; the scene-only PUT of a version without furniture (`scene_only_body`); module docstring |
| `.../views.py` | `overrides_of` answers `looks` and `views` (live); `conflict_details` adds them when not empty; `live_saved_views` |
| `.../store/local.py` | `create_version` carries looks and views (writes them into the new overrides.json and counts them in the "write the file" condition); `carry_scene` (thin method, lazy import, reads the old model only when the old file has views) |
| `tests/test_fv_scene.py` (new) | 149 test cases (about 40 functions, several parametrised) |

## 2. The rules as built

* **looks** (strict, PUT): only the seven groups (walls, glass, columns, lintels, slabs, railings, stairs); a colour passes
  `furniture_edits.colour_ok` (lower-case `#rrggbb`, never `#ff2bd6`). Every problem is collected; any problem is 422
  `invalid_furniture_edits`, `details {problems: the first 20, count}`, the sentences `looks.walls: not a colour #rrggbb in
  lower case (or the selection colour #ff2bd6)` and `looks (floor): not a group of structure (...)`. Saved in the order of the
  groups; `{}` removes the member.
* **views** (strict, PUT): at most 50 (`views: more than 50 views (51)`); `id` `v[1-9][0-9]{0,8}`, unique; `name` BE's text rule
  (`furniture_edits.good_text(.., 60)`: trimmed, 1 - 60, no control character; stored trimmed); `mode` orbit / walk / ghost;
  `floor` and `floors` ('all' or a floor) against `furniture_edits.model_floors(model)`; `at` and `target` three finite
  numbers, |x| and |y| <= 10,000,000, z within +-1000; yaw in [0, 360); pitch within +-90; lens 12 - 85; eye 0.8 - 2.2;
  `straight` exactly true. Nothing is rounded or normalised; the members are saved in the contract's order; an optional member
  that is absent stays absent. Sentences name the position and the id: `views[3] (v4).floor: not a floor of this version`
  (**the position counts from 0**). `[]` removes the member.
* **lenient reads** (the answer, the 412's details, the carry): `live_looks` drops a non-group key or a bad colour; `live_views`
  drops any entry failing a rule, keeps the first of a repeated id, keeps at most the first 50 that pass; a non-mapping / non-list
  member gives nothing. The file keeps what it had: a read rewrites nothing, and a save that does not send the member keeps it.
* **The PUT**: after the record's and the choices' checks, before the write. Left out (None): the saved member stays. Looks and
  views are checked one after the other: a fault in the looks is that 422 (the views are not looked at). `finishes`, `light`,
  `lightKindEdits` stay ignored (kept as saved, by the store's `fv` rule from M1d).
* **The model is read lazily**: looks need none; the views' answer needs the floors, so `overrides_of` / `conflict_details` ask
  for the model only when the file has views (or, as before, furniture members and model choices).
* **A version without furniture** takes a scene-only PUT (see 3.1). It writes `heights: {}`, `looks` and `views` and touches no
  furniture member; If-Match and the 412 behave as for any PUT (the 412's details carry the looks and views).
* **The carry** (a new version saved with the carry tick): the old file's looks carry as they stand (`live_looks`); its views
  through `piece_edits.floor_map(old_model, new_model)` (same stack and level within 10 mm, one-to-one, never by key): `floor` and
  a non-'all' `floors` are re-keyed, then `live_views` against the new model. A record without looks or views carries byte for
  byte as before (tested against the BX carry); looks or views alone are enough to write the new overrides.json (no
  carried-edits.json is written for them: that file is `furniture_edits.carry`'s and only when an edit carries).

## 3. Decisions and odd things

1. **The scene-only PUT needs a scene member.** The order says a PUT to a version without furniture is accepted "when its
   `heights` is empty and every furniture member it sends is empty or absent", and "any other body keeps the 404". Read
   literally, the body `{heights: {}}` (what `tests/test_routes.py::test_no_furniture` sends and expects 404 for) would now be
   accepted and write an empty revision-1 file. I kept that existing test unchanged and added one more condition: the body must
   send `looks` or `views` (a `{}` / `[]` counts, it removes the member). A body with neither would save nothing, so it keeps
   its 404. If the main session wants the literal reading, drop the `body.looks is None and body.views is None` clause of
   `scene_only_body` and change that test's last line.
2. **The GET and `readMaxSend` still answer 404 `no_furniture` for a version without furniture** (the order changed the PUT
   only). The staff app reads the saved looks and views of such a version from the version detail's `overrides`, which is
   `overrides_of` and does not look at furniture; the PUT's answer and the 412's details carry them too. If the staff app's saver
   wants the GET for such a version, that is a one-line change in `get_furniture_heights` (its decorator text stays).
3. **Views dropped by the carry are not listed anywhere** (the main session's decision): a view whose floor, or whose non-'all'
   floors, has no pair in the new version is dropped silently, not in `carried-edits.json` (a camera, not a box; the staff app
   counts `notCarried` rows as boxes). The carry's view list also passes `live_views` against the new model, so a view a rule
   of the new model refuses goes the same way.
4. **The old model is read only for views.** The order allows reading it "only when the old file has looks or views"; looks need
   no model, so `LocalStore.carry_scene` reads it only when the old file has views (`carry_scene(None, looks, None, new)` works).
5. **Strict extras**: `canonical_views` refuses a member a view does not have (`views[1] (v2) (colour): not a member of a view`)
   and a view that is not an object; through the PUT pydantic's `extra='forbid'` and types refuse these first (FastAPI's own
   422), so these sentences are reached only by a direct call. A null optional member is read as absent in both readers.
6. **Order of the 422s through the PUT**: pydantic's shape checks (a mode that is not orbit / walk / ghost, a `straight: false`,
   a short `at`) come first as FastAPI's 422 `detail` list, as for every other member; the rules pydantic does not have (ranges,
   floors, ids, names, the 50 limit, uniqueness, finiteness) are `invalid_furniture_edits`. A `NaN` or `Infinity` in a JSON
   body gets through pydantic (Python's JSON takes it) and is refused by the view's check as `invalid_furniture_edits`.
7. No existing test was changed. `test_routes.py::test_no_furniture` passes as it was (see 1).

## 4. Checks run

From `app/`: `pytest tests/test_fv_scene.py test_fv_choices.py test_be_put.py test_be_carry.py test_routes.py test_fv_offline.py
test_openapi.py` = 229 passed; also `test_fv_record.py`, `test_fv_carry.py`, `test_bx_piece_edits.py` = 68 passed;
`node tools/check-openapi-additive.mjs` ok. Builder tests (shapely) were not run, the full suite is the batch's.
