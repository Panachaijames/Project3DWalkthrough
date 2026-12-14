# Contract issues and notes: M3b, the record's `finishes` and `light` (14 Dec 2026)

Work order M3b of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-3.4 "The record" and FV-3.6 "Light"), branch
`first-version-rest`. API part only, in the exact pattern of M2a's `looks` and `views` (docs/contract-issues/M2a.md). Nothing was
committed, pushed, switched, stashed or deployed; no install; `app/data`, `app/dist` and the ports 5710 / 8710 were not touched;
`WT_TMP=%TEMP%\wt-m3b`.
**No contract change**: `models.py`, `store/base.py`, `apps/web/openapi.json`, the generated client and the route decorators did
not move (`Finishes`, `RoomFinish`, `FaceFinish`, `LightSetting` and the body / answer members `finishes`, `light` are FV0's);
`node tools/check-openapi-additive.mjs` is ok. Nothing is matched to a room anywhere in this order (not in the PUT, not in the
carry): the matching is `fv_finishes.py`'s and the viewer's.

## 1. What changed

| File | What |
|---|---|
| `services/api/walkthrough_api/library/finishes.py` | `effective_lists(saved)` (the library's lists as a reader takes them, moved from `routes/library.py`), the `Lists` alias, `material_keys(materials)` |
| `.../routes/library.py` | `_defaults()` and `_lists()` are one-line calls of `effective_lists` (no change of behaviour); the now unused `import copy` is gone |
| `.../fv_scene.py` | `canonical_finishes(model, finishes, material_keys)`, `live_finishes(raw)`, `canonical_light(light)`, `live_light(raw)`, the constants, `carry_scene(..., *, saved_finishes=None, saved_light=None)`; docstring |
| `.../routes/furniture.py` | `putFurnitureHeights` after the looks and views: `finishes` and `light` (absent / object / explicit null); `_library_lists(store)`; `scene_only_body` takes finishes or light; module docstring |
| `.../views.py` | `overrides_of` answers `finishes` and `light` (live; absent when none); `conflict_details` adds them |
| `.../store/local.py` | `create_version`'s carry gate and the written file carry `finishes` and `light`; `carry_scene` passes them |
| `tests/test_fv_finishes_record.py` (new) | 177 test cases (about 50 functions, many parametrised) |

## 2. The rules as built

* **Absent, object, null** (`putFurnitureHeights`). `finishes` or `light` left out of the body: the saved member stays. Sent as an
  object: replaces it whole (no merge). Sent as JSON `null` (`'finishes' in body.model_fields_set` and the value is None): the member
  is REMOVED (finishes off; light "as built"). This differs from `looks` / `views`, where `{}` / `[]` remove, because `Finishes` cannot
  be `{}` (`on` is required). A `finishes: {}` or `{on: false}` is FastAPI's own 422 (pydantic), as every shape fault. The removal is
  real: `store.write_overrides` writes a `None` member of `fv` as absent, the key is not in overrides.json (tested on the file's
  keys and text: no `null`), and the other members, `lightKindEdits` included, stay.
* **`canonical_finishes`** (strict, the PUT; 422 `invalid_furniture_edits`, details `{problems: the first 20, count}`, every problem
  collected, 0-based positions): `on` exactly true (`finishes.on: the value must be true`); at most 500 rooms
  (`finishes.rooms: more than 500 rooms (501)`) and 1,000 faces (`finishes.faces: more than 1,000 faces (1,001)`); a room entry: `floor`
  a floor key of the version (`finishes.rooms[3].floor: not a floor of this version`), `at` two finite numbers with |x|, |y| <=
  10,000,000, at least one of floorFinish / wallFinish / ceilingFinish (`finishes.rooms[3]: names no finish: leave the entry out`),
  each present one a key of the library's finishes NOW (`finishes.rooms[3].wallFinish: not a finish of the library`); a face entry:
  `floor`, `at` as above, `n` two finite numbers whose length is 0.9 - 1.1, `finish` a key of the library. A stray member is a
  problem (`finishes.rooms[3] (colour): not a member of a room entry`), a null optional finish is read as absent. Stored as sent
  (no rounding), members in the contract's order, an absent optional member absent, `rooms` / `faces` left out when empty (`{on:
  true}` is finishes on with no entry of its own). A room named twice is allowed (the later wins when shown, rule M8).
* **`canonical_light`** (strict): mode `day` / `night`; `north` finite, 0 <= north < 360; `hour` finite, 6 <= hour <= 18 and
  `hour * 4` a whole number; `shadows` exactly true or absent (null read as absent). Sentences `light.north: not a number from 0 up to
  360 degrees`, `light.hour: not a number from 6 to 18 in whole quarters of an hour`, ... The message says `the light values do not
  pass`. Stored as sent, contract order.
* **`live_finishes` / `live_light`** (lenient, every reader: the answer, the 412's details, the carry): not an object gives None;
  finishes: `on` must be exactly true; entries failing their shape are dropped, the first 500 rooms / 1,000 faces that pass kept; a
  `rooms` / `faces` that is not a list is none. Shape = the strict rule without the library check and without the model: a floor key's
  FORM (`[A-Za-z0-9_]{1,32}`), a finish key's FORM (`[a-z0-9][a-z0-9-]{0,39}`, the form of every key the library makes), so a finish
  deleted since, and an entry on a floor the version lacks, are kept (rule M10 shows the name rule's; the panel lists the entry). Light:
  None unless every rule of `canonical_light` holds. The file keeps what it had: a read rewrites nothing, and a save that does not send
  the member keeps it.
* **The library's keys.** `library/finishes.py` `effective_lists(saved) -> (models, finishes, name rules)` is the logic of
  `routes/library.py`'s `_defaults()` and `_lists()` as it was: no index file gives copies of the seeded lists; an index with no name
  rules (saved before the finishes existed) takes the seeded rules, and the seeded finishes when it has none; otherwise the saved lists.
  The routes call it (`test_fv_library.py` and `test_fv_finishes_library.py` are green unedited); the PUT reads
  `store.read_library()` through it, and only when the body sends `finishes` as an object (a null and a body without finishes never
  read the library: tested by counting `read_library`). A read writes nothing (no `library/` folder appears).
* **The PUT**: after the record's, the choices', the looks' and the views' checks, before the write; looks, views, finishes and light
  are checked one after the other, each its own 422 (a fault in the looks is that 422, the views are not looked at, and so on).
  The 412 for a stale If-Match comes first, as for every member. `members` is the same dict and `fv=` the same store path as M2a's.
* **A version without furniture** takes a body whose scene members are `looks` / `views` (as M2a) or `finishes` / `light` (an object or
  an explicit null), `heights` empty and every furniture member empty or absent; it writes the scene members only. A body with no scene
  member keeps its 404 (a null `looks` / `views` is "left out", not a scene member). The GET and readMaxSend still answer 404 for it.
* **The answers**: `overrides_of` (the PUT's answer, GET, the version detail) carries `finishes` and `light` when the live reader gives
  them, absent otherwise, never a null; they need no model (the model is still read lazily, for views and furniture only).
  `conflict_details` adds them in the record's order (`looks, finishes, light, views`). Numbers are as the pydantic answer models
  give them (an int in a hand-written file is answered as a float).
* **The carry** (a new version saved with the carry tick): `finishes` and `light` carry as they are (live readers), each only when
  present, written to the new overrides.json even when nothing else carries; the store reads the old model only for views, as before.
  Nothing is matched: floor keys and points stay, an entry that matches no room of the new version stays, a finish deleted from the
  library stays, and NOTHING is listed in carried-edits.json (the main session's decision, as M2a's for views: the panel lists the
  unmatched entries).
* **Byte equality**: a PUT body without finishes / light, and a record without them, give exactly the bytes and answers of before
  (heights-only overrides.json `['format','heights','revision','updatedAt']`, the PUT's answer keys, the 412's details keys; every
  existing test is unedited and green). The key order of a full file is `format, heights, pieceEdits, modelChoices, looks, finishes,
  light, views, revision, updatedAt`.

## 3. Decisions and odd things

1. **A member the contract lacks fails the object** (as M2a's `_view`): strict, `finishes (lights): not a member of finishes`, `light
   (sky): not a member of the light`, the same for a room and a face entry; lenient, `live_finishes` gives None for a finishes object
   with a stray member, `live_light` None, `live_finishes` drops an entry with one. Through the PUT pydantic's `extra='forbid'` refuses
   these first (FastAPI's 422), so the sentences are reached only by a direct call. If the main session wants a lenient reader that
   ignores unknown members instead, it is the `members` argument of `_entry` / the top-level test in `live_finishes` / `_light`.
2. **The lenient shape has no model**, as the order's `live_finishes(raw)` signature says: so a floor that the version lacks is kept
   (strict refuses it at the PUT). A floor key of the wrong form (`'L 1'`, over 32 characters), a finish key of the wrong form
   (`'Not A Key!'`, a capital letter) or a non-text one is a shape fault and the entry is dropped.
3. **The carry does not re-key finishes' floors** (views are re-keyed through `piece_edits.floor_map`). The order says "as they are",
   and FV-3.4 says "kept as they are; matched in the new version the same way". Consequence to know: when a floor is added in front
   (the basement of `test_fv_carry.basement`), the old `L1` entries stay `L1`, which is the new basement: they match a room there or
   stay unmatched. If the main session wants them to follow `floor_map` as the views do, it is a few lines in `fv_scene.carry_scene`
   (the old model is then needed when the old file has finishes: the store's `carry_scene` reads it only for views today).
4. **`finishes: null` is a scene member for a version without furniture; `looks: null` / `views: null` are not.** That follows the
   order's absent / null rule for the two new members only; M2a's two stay "null = left out".
5. **`{on: true}` with empty `rooms` / `faces` is saved as `{on: true}`** (rooms / faces left out when empty), the way "finishes on, no
   choice of its own" is written.
6. **The order of the 422s through the PUT**: pydantic's shape checks come first (`on: false`, `finishes: {}`, a mode that is not
   day / night, a `north` that is a string, a short `at`, a stray member), then the record's, the choices', looks', views', finishes'
   and light's, each its own `invalid_furniture_edits`. NaN / Infinity in a JSON body gets through pydantic and is refused by the
   checks (tested for the light, a room's `at` and a face's `n`).
7. **A hand-written file whose `light` or `finishes` is not an object** (a list, a number) cannot be read at all: the record's file
   level is `dict[str, Any] | None` (store/base.py, frozen), so the record fails to parse as it does for a `looks` that is a list (a
   500 `store_error`). Not new, not changed; the tests write dicts.
8. `routes/library.py`: `_defaults` and `_lists` stay as one-line wrappers so no other call changes; `import copy` was dropped (unused
   now). `finishes.py` gained `Lists` (the three-list alias the routes' `_Lists` now is) and `material_keys`.
9. The working tree also holds changes that are not M3b's (`packages/viewer/src/scene/*`, `viewer.ts`, handoff notes): untouched.

## 4. Pins

`grep` of `services/api/tests` for tests that read `finishes` or `light` of the record: `test_fv0_scaffold.py` (the models' dumps,
the record's key order, `max_fv.wants` and the 3ds Max download with a `finishes` in the file), `test_fv_record.py` (a hand-written
file with `finishes` and `light` kept by a heights-only save, a record save and a choices save; the store's `fv` rule) and
`test_fv_finish_match.py` (the matcher: unrelated). **No pin was changed**; they pass unedited, because the answer now showing the
members is not asserted against there.

## 5. Checks run

From `app/`: `pytest tests/test_fv_finishes_record.py test_fv_scene.py test_fv_record.py test_fv_carry.py test_fv_finishes_library.py
test_fv_library.py test_fv0_scaffold.py test_routes.py test_fv_max.py` = 540 passed (177 of them new);
`node tools/check-openapi-additive.mjs` ok. Two mutations were tried to see the new tests bite (the PUT reading `body.finishes is not
None` in place of the fields-set test: 6 tests fail; the store's carry gate without finishes and light: 3 fail) and undone. The
builder's tests and the rest of the API suite are the batch's one full run.
