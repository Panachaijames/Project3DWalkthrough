# Contract issues and notes: M1d, the record's `modelChoices` (11 Dec 2026)

Work order M1d of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-2.5 and FV-2.7 "The record"), branch `first-version-rest`.
API part only; it ran beside the viewer's M1c. Nothing was committed, pushed, switched, stashed or deployed; no install;
`app/data`, `app/dist` and the ports 5710 / 8710 were not touched; `WT_TMP=%TEMP%\wt-m1d`. Notes: `PROJECT/.claude/scratch/fv/m1d/NOTES.md`.
**No contract change**: `models.py`, `store/base.py` and `apps/web/openapi.json` did not move (`ModelChoices` and the body / answer
member `modelChoices` are FV0's); `npm run gen:api` was run and `git diff --stat apps/web/openapi.json apps/web/src/api` is empty.

## 1. What changed

| File | What |
|---|---|
| `services/api/walkthrough_api/fv_choices.py` (new) | `canonical_choices(model, record, sent)` (strict), `live_choices(model, record, saved)` (lenient), `carry_choices(...)` and small helpers |
| `.../routes/furniture.py` | `putFurnitureHeights` reads `body.model_choices`, checks it after the record's checks, passes it to the store as `fv` |
| `.../views.py` | `overrides_of` answers `modelChoices` (live); `conflict_details` adds `modelChoices` when not empty; `record_json` carries it when there is any; `live_model_choices`, `once` |
| `.../store/local.py` | `write_overrides(..., fv=None)`; the carry's callers (`create_version`, `carry_furniture_edits`) pass and write `modelChoices` |
| `.../furniture_edits.py` | `carry` / `_Carry` carry the choices |
| `services/api/tests/test_fv_record.py`, `test_fv_carry.py` (new) | 24 and 9 tests (13 and 6 functions) |

## 2. The rules as built (they agree with the viewer's `canonicalChoices`)

* **PUT, strict**: `pieces` / `flips` keys are boxes of this version (a model piece, or an added box of the record being saved:
  the canonical record when the PUT sends furniture members, else the saved live one; a deleted box counts); `families` keys are 1 -
  200 characters and already in the one family form (`library.rules.family_form(key) == key`), not checked against the version;
  `kinds` keys are the record's derived kinds (an added kind sent in the same PUT counts); values `m` + 12 lower-case hex or `'box'`,
  a flip exactly `true` (pydantic already refuses `false` and any member but the four: FastAPI's 422). A wrong entry is 422
  `invalid_furniture_edits`, `details {problems: the first 20, count}`, each sentence `modelChoices.<map> (<key>): ...` (a key is cut
  to 60 characters in a sentence). The library is not asked: a key it lacks shows as a box.
* **Order of checks**: stale If-Match 412, heights, BX's ids, the record (`furniture_edits.canonical`), then the choices.
* **Body rule**: `modelChoices` absent: the saved choices stay; a value replaces them; `{}` (or only empty maps) clears them.
* **Canonical form** (saved and answered): each map in code-point order, an empty map left out, the member left out when all are.
* **Lenient on read** (the answer, the 412's details, the carry): an entry that no longer passes is dropped, never an error; the
  file keeps what it had (nothing is rewritten by a read, and a save that does not send the member keeps it as saved).
* **The store keeps the FV members**: `write_overrides` used to build the file without `modelChoices`, `looks`, `finishes`, `light`,
  `lightKindEdits`, `views`, so any save dropped them. Now `fv=None` keeps every one; a mapping replaces only the members it names
  (a value None or empty: absent) and keeps the others (an empty kept member is written as absent).
* **The carry** (new version with the carry tick): `pieces` / `flips` follow their box (a model piece through the carry's
  fingerprint matcher, one new piece or none; an added box through the carry's `added` id map; a box not carried takes its choice
  with it, with no row); `families` by key as they are; `kinds` by key when the kind is one of the new record's derived kinds,
  else dropped and listed in `carried-edits.json`'s `notCarried` with `what: ['model']`; the carried choices pass `live_choices`
  against the new record. A record with choices and no edit still carries (the gate counts the choices). A record without choices,
  with `{}`, or with only stale ones carries exactly as before (tested: the same parts, the same `carried-edits.json`, the same
  `overrides.json` bytes but `updatedAt`).

## 3. Tests

`test_fv_record.py` 24 passed (13 functions): canonical order, empty maps, the unchecked, 12 refusals (parametrised), pydantic's
refusals, 20 problems and the count, an added box and kind in the same PUT, the record's own 422 first, absent keeps / empty
clears, a heights-only / record / choices save keeping a hand-written `looks` and the other FV members (and the store's `fv` rule
itself), the 412's details, the lenient answer (a file written by hand). `test_fv_carry.py` 9 passed (6 functions): choices alone,
a renumbered box (also with a deleted box), a staff-moved box and an added box with its kind, a box not carried, a kind gone
(row and version detail), no choices (4 variants). Other suites run: `test_be_*`, `test_bx_piece_edits`, `test_routes`,
`test_store`, `test_fv_choices`, `test_fv0_scaffold`, `test_openapi`: 264 passed, 1 skipped, 1 xfailed (the suites' own).

## 4. Open points

1. **`what: ['model']` is not a word of the contract yet.** `NotCarriedBox.what` is `Literal['kind', 'name', 'place', 'added']`
   (models.py) and `piece_edits.WHAT_WORDS` is the same four. `piece_edits.carried_note` reads a row whose `what` has another word
   leniently (the line stays, `what` and `edit` are left out), so the version detail answers 200 with a plain line (`kind` the
   kind's label, `family` `''`, `floor` `'all floors'`, `reason` 'its kind is gone'); nothing breaks. Showing it as a model row, and
   `NotCarriedBox`'s Literal, need 'model' added to both (models.py is outside this order). The row also counts in `notCarried`
   ("N deleted boxes are back" in the staff app's line), which is wrong for a kind: the staff app's text may want to separate them.
2. **The seed's re-map** (`seed/build.py:remap_piece_edits`, the carry's other caller) builds the saved record without
   `modelChoices` and, when a seeded version's model changed, rebuilds `overrides.json` without any FV member. FV-2.5 says it uses
   the same function; it does not carry choices yet (outside this order's files). Three lines would do: `'modelChoices':
   old.model_choices` in `saved`, the gate list gains `'model_choices'`, and `model_choices=parts.get('modelChoices') or None` in the file.
3. **`store/base.py`'s `Store.write_overrides` has no `fv` keyword** (outside this order): the route's call is right at run time (the
   only store is `LocalStore`); a type checker would flag it.
4. The carry's `pieces` / `flips` rows: a box with only a model choice that is not carried is silent (the order says "takes its choice
   away with it"); a box with other edits that is not carried keeps its row for those edits, without the choice named in it.

## 5. The main session's review (11 Dec)

Read the diff and the tests; kept as written but for these, each run again (`test_fv_record`, `test_fv_carry`, `test_seed`,
`test_store`, `test_fv0_scaffold`: 85 passed):

- **Open point 1, decided: a kind choice whose kind the new version lacks is dropped without a row.** No box of the new version
  has that kind, so nothing shown changes; a row needed a `what` word the contract lacks and the staff app counts `notCarried`
  rows as boxes. `fv_choices.carry_choices` now answers the carried choices only (no rows; `kind_row` removed); a record whose
  choices are all dropped and that holds no other edit writes nothing (as a record of nothing). The test is
  `test_a_kind_the_new_version_lacks_is_dropped_without_a_row`.
- **Open point 2, done**: `seed/build.py:remap_piece_edits` counts `model_choices` in its gate, carries them through the same
  `furniture_edits.carry`, and writes them; the other FV members (looks, finishes, light, lightKindEdits, views) are kept as saved
  (their own re-mapping, finishes by room, is step FV3's).
- **Open point 3, done**: `Store.write_overrides` in `store/base.py` has the `fv` keyword.
- Open point 4 stays as the order said.
- Left for later in FV: a new version made from a draft carries `modelChoices` only; looks, finishes, light and views carry with
  their own steps (FV-3.4, FV-4, FV-5).
