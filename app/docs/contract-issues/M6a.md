# Contract issues and notes: M6a, the API of the light fittings (14 Dec 2026)

Work order M6a of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-3.7 "Light fittings", FV-3.4 "The record"; the decisions:
docs/contract-issues/FV5.md part 2, section 5, items 1 - 9), branch `first-version-rest`. API part only. Nothing was committed, pushed,
switched, stashed or deployed; no install; `app/data`, `app/dist` and the ports 5710 / 8710 were not touched; `WT_TMP=%TEMP%\wt-fv3`.
**No contract change**: `models.py`, `models_upload.py`, `store/base.py`, `max_fv.py`, both `contracts.ts`, the model schema and its
API copy, `apps/web/openapi.json`, the generated client and the route decorators did not move (`LightKindEdit`,
`HeightOverrides.lightKindEdits`, `HeightsUpdate.lightKindEdits`, `BuilderOptions.lights`, `BuildResultInfo.lights`, the schema's
`lights` / `lightKinds` and `NEW_LIGHTS` were FV0's or the main session's); `node tools/check-openapi-additive.mjs` is ok. The fittings
are not in the 3ds Max script (decision 9).

## 1. What changed

| File (under `services/api/`) | What |
|---|---|
| `walkthrough_api/builtmodel.py` | `rule_issues`: the light rules L1 - L5 after the furniture rules (the viewer's `crossIssues` in the same order and words) |
| `walkthrough_api/drafts/adopt.py` | `OPTIONS` and `adopt()` take `NEW_LIGHTS`; `recipe_settings()` gives a recipe with no (or a null) `options.lights` `'read'`; module and function texts |
| `walkthrough_api/drafts/builds.py` | `_result`: `BuildResultInfo.lights` = the number of fittings, absent when none |
| `walkthrough_api/fv_scene.py` | `light_kind_keys`, `canonical_light_kind_edits` (strict), `live_light_kind_edits` (lenient), `carry_scene(..., saved_light_kind_edits=)`; the constants; `_shown` no longer breaks on a lone surrogate; docstring |
| `walkthrough_api/routes/furniture.py` | the PUT reads `body.light_kind_edits` after `light` (object replaces, explicit null removes, absent keeps); `scene_only_body` counts it; docstrings (the "not read yet" sentence is gone) |
| `walkthrough_api/views.py` | `live_saved_light_kind_edits`; `overrides_of` and `conflict_details` answer `lightKindEdits` |
| `walkthrough_api/store/local.py` | the carry gate, the written `overrides.json` and `carry_scene` carry `lightKindEdits` |
| `walkthrough_api/offline.py` | `VIEWER_OF_FITTINGS = 'light-fittings/1'`, `check_viewer(..., fittings=False)`, `_build` tells whether the model has `lights`, `offline_html` asks |
| `tests/test_fv_light_kinds.py` | new, 204 tests (the model cases, the strict and lenient readers, the PUT, the answer, the 412, the carry, the offline check, the option, the stale test, the result) |
| `tests/test_r5_rules.py` | the pin `kept` (line 110) names `lights` on purpose |

## 2. How it behaves

* **Model rules** (`rule_issues`): `lights` and `lightKinds` come together (issue at the root
  `''`); kind keys unique (issue at the later one); fitting ids unique (at the later one); a fitting's `floor` a floor and its `kind` a
  key of `lightKinds`; each kind's `count` is its fittings, checked at the key's first occurrence only. They run when either member
  is there (case "lights alone": L4 fires without `lightKinds`), never on a model with neither. All 17 cases of
  `fixtures/fv/lights-model.cases.json` give exactly their paths (`schema` cases from the schema, `rules` cases from the rules).
* **Strict reader** (`canonical_light_kind_edits(model, edits)`, the PUT): an object of kind key -> entry; every key one of the
  model's `lightKinds` keys (a model with none refuses every key, even for an empty entry); entry members `label` (trimmed, 1 - 40
  UTF-16 units, no control character), `colour` (lower-case `#rrggbb`, never `#ff2bd6`), `z` (finite, 0 - 5000, not a bool), `model`
  (`m` + 12 lower-case hex); a member the contract lacks is a problem; a null member is absent; an entry left with no member is dropped;
  every problem is collected (422 `invalid_furniture_edits`, `details {problems: first 20, count}`, "the light kind edits do not pass: ...").
  Saved in the model's kind order, the members in the contract's order. `{}` (or only empty entries) removes the member, an explicit
  `null` removes it, absent keeps it. Through the PUT pydantic's `extra='forbid'` refuses an unknown member first (FastAPI's 422), as for
  M3b's `light`; the strict sentence for it is reached by a direct call.
* **Lenient reader** (`live_light_kind_edits(raw, keys=None)`): the viewer's `lightKindEditsOf`, member by member (the viewer test's
  own input and output are in the new test file, plus JavaScript's trim set, its UTF-16 length, big integers and -0.0). Input order kept.
* **Answers**: the PUT's answer, the GET, the version detail and a 412's details carry `lightKindEdits` (lenient, **against the model's
  `lightKinds` keys**), absent when none is left; in the 412's details it comes after `light`.
* **Carry** (`create_version` with the carry tick): an old record with only `lightKindEdits` carries; the edits are kept by kind key when
  the new model's `lightKinds` has the key, the rest dropped without a row in `carried-edits.json` (no box is lost); a model without
  fittings carries none and writes no file for it; the other members carry exactly as before (the key order of the file is
  `format, heights, ..., looks, finishes, light, lightKindEdits, views, revision, updatedAt`).
* **Offline**: a model with a non-empty `lights` and a template that holds the viewer (`furnitureKinds`) but not `light-fittings/1` is
  refused 503 `offline_template_invalid` ("the offline template was built before the light fittings (...)"), for the download and a
  client's link alike; the older words are asked first; a template without the viewer is not judged.
* **New drafts**: every draft with no recipe (revision 0 and the adoption) and every draft from a recipe with no `lights` reads the
  fittings (`options.lights: 'read'`); a recipe naming `'read'` keeps it; an open draft, a saved version and the goldens are not rewritten.
* **Result**: `BuildResultInfo.lights` = `len(model.lights)` when not empty, absent otherwise (never 0).

## 3. Decisions and odd things

1. **The answer reads `lightKindEdits` against the model's kinds** (the work order said "lenient, like light"). Like `pieceEdits`
   (BX), never a kind the model lacks: a hand-written entry, or one left by a rebuilt version, would be copied by the staff app's 412 merge
   into its next PUT, which strict would then refuse every time. The cost: the model is read for an answer when the file has the member
   (lazily, once: `views.live_saved_light_kind_edits`; `overrides_of(saved, None)` raises ValueError for such a file, as for views).
   The file itself keeps the entry; a PUT that does not send the member keeps it as it stands (the pinned test of `test_fv_finishes_record.py`
   is still true and passes unedited).
2. **The option has no "earlier way" to carry**: a settings document leaves a None `lights` out, so "no key" and "null" are the same
   thing, and `recipe_settings` gives both `'read'`. So a version saved without `lights` hands `'read'` to its next draft (FV5 decision 4:
   no Floors-step control). The only way to a build without fittings is an open draft whose settings were saved without the key.
   `recipe_settings` does it itself: `builds.py` needed no new argument (there is no `lights_for` as there is a `finder_for`).
3. **The stale test needed no change**: both sides come from `model_dump(mode='json', by_alias=True)` (a None `lights` is left out of both),
   so a run spec with `lights: 'read'` and the settings with it are equal, a spec without the key and settings without it too, and a
   change of the option is stale; tested.
4. **A label with a lone surrogate is refused (strict) and dropped (lenient)**: the one place the API differs from the viewer's
   `lightLabel` (which keeps it). `overrides.json` and the answers are UTF-8 and cannot hold one: it was a 500. `_shown` (the sentence's
   quotation of a key or a member name) got the same care, so a kind key with a lone surrogate is a 422 and not a 500.
5. **JavaScript's trim and length, not Python's**: `str.strip()` would take `\x1f` and `\x85` off a label's end (the control-character rule
   then does not see them) and leave `\ufeff`; the length of 20 emoji is 40 in JavaScript and 20 in Python. The reader uses
   JavaScript's whitespace set and the UTF-16 length. Checked with node on 14 Dec; the table is in the test file.
6. **Strict: the key is checked before the entry** (so `{'strip': {}}` on a model without `strip` is a problem), an entry with an
   unknown member and no good one is still a problem for the member, and a null member counts as absent (it cannot come through the PUT:
   the body's `exclude_none`).
7. **The saved order**: entries in the model's `lightKinds` order (strict); the lenient reader keeps its input's order.
8. **The functions are in `fv_scene.py`**, as the work order says; the header of `packages/viewer/src/scene/fittings.ts` still names
   an `fv_lights.py` ("the API's fv_lights.py keeps the same rules"): no such module was made. Its text should say `fv_scene.py`.
9. **A version without furniture** takes a body whose only scene member is `lightKindEdits` (an object or an explicit null), checked
   against its model's kinds (so a model without fittings refuses every key); the GET and Max read still answer `no_furniture`.
10. `z` is a float in the answer and in a file written through the PUT (`700.0`: the contract's `StrictFloat`); the readers accept the
    int of a hand-written file and keep it as it is.

## 4. Pins

Grep of `services/api/tests` for `lightKindEdits`, `light_kind_edits`, `NEW_LIGHTS`, `lights`: `test_r5_rules.py:110` (changed on purpose:
the recipe's options compared with the draft's now leave out `lights`, as they do `openings`), `test_fv_finishes_record.py` ~442 (a
hand-written `lightKindEdits` survives a PUT that does not send it: still true, unedited), `test_fv_record.py` (the store's `fv` rule:
unedited), `test_fv0_scaffold.py` (the models' defaults, `NEW_LIGHTS` / `OLD_LIGHTS`) and `test_upload_scaffold.py` (`BuilderOptions.lights`
default None): unedited, green. No other test moved.

## 5. Checks run

From `app/` (Git Bash; `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-fv3`, `WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it):

* `node tools/run-py.mjs -m pytest services/api/tests/test_fv_light_kinds.py -q` = 204 passed.
* The existing files of the modules touched, with the new one: `test_fv_light_kinds, test_fv_scene, test_fv_finishes_record, test_fv_record,
  test_fv_carry, test_openapi, test_fv0_scaffold, test_upload_scaffold, test_builtmodel, test_r5_rules, test_fv_offline,
  test_fv_offline_finishes, test_offline` = 815 passed.
* `test_u5_builds, test_u5_settings, test_o2_settings, test_o2_finder, test_u5_save, test_ur_api, test_offline, test_fv_offline,
  test_fv_offline_finishes, test_store, test_fv_carry, test_fv_record, test_fv_scene, test_be_put, test_be_carry, test_routes,
  test_r5_rules` = 529 passed (before the label / `_shown` change of 3.4, which only `fv_scene` met; that file group is in the 815 above).
* `test_bx_piece_edits, test_del_deletes, test_fv_pdf_intake, test_h1_hosting, test_o2_rooms, test_o2_builder, test_be_review,
  test_h4_webapp, test_hardening, test_seed` = 204 passed, 1 deselected (the real-worker tests), 1 xfailed (not new).
* `node tools/check-openapi-additive.mjs` = ok (additive against 66b4c063edaf; no route or model moved).
* Ten mutations were tried to see the new tests bite and undone (the store's carry gate without `light_kind_edits`; `strip()` in place of
  JavaScript's trim; the answer without the model's keys; the PUT's `is not None` in place of the fields-set test; `lights=len(...)`
  without `or None`; the offline flag always False; the count rule at repeated keys; and the three `NEW_LIGHTS` places in `adopt.py`):
  every one fails at least one test.

## 6. Gaps

* The fittings are not in the 3ds Max script and not in the Max send file (decision 9 of FV5).
* `model` (a library model's key) is checked for its form only: the API does not look in the library (nothing draws it yet, D7).
* Nothing lets staff turn the fittings off for a new draft (decision 4): see 3.2.
* The full suite was not run (the batch's one full run).
* Pre-existing, found on the way and not touched: a lone surrogate in a view's name (`views[].name`), a piece's name or a custom kind's
  label gives a 500 (`jsonio.dumps_pretty` encodes to UTF-8); FastAPI's own 422 for a body with one is probably the same. The new member
  and `_shown` are safe.
