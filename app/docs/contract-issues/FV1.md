# Contract issues and notes: FV1, the viewer's furniture models (started 11 Dec 2026)

Written by the main session (the owner's rule of 11 Dec: complex work by the main session, simple well-specified jobs by
Sonnet). Grows as FV1's parts land. Branch `first-version-rest`; nothing pushed or deployed; `app/data`, `app/dist`, ports
5710 / 8710 (the live site) untouched.

## 1. Resolution and frames (11 Dec)

| File | What |
|---|---|
| `packages/viewer/src/models/resolve.ts` | `familyForm`, `resolveModels(pieces, choices, library)`: rules R1 - R4 of `fixtures/fv/choices.cases.json` |
| `packages/viewer/src/models/place.ts` | `modelFrame` (R5, R6), `wrapTurn` |
| `services/api/walkthrough_api/fv_models.py` | the Python twin (`family_form`, `resolve`, `frame`, `wrap_turn`) for the 3ds Max swap (FV6); reads dicts or the API's pydantic models |
| `packages/viewer/test/unit/models/{cases.ts, resolve.test.ts, place.test.ts}` | FVA-6, FVA-7 on the case file (53 tests) |
| `services/api/tests/test_fv_choices.py` | the same case file in Python (6 tests; skipped when the file is missing, failing under `WT_INTEGRATION=1`) |
| `fixtures/fv/choices.cases.json` | 22 -> 28 cases; library entry `mollie-copy` and model `far` added; Q1 and Q5 settled (below) |

Decisions (written into the case file's rules and `open` list):

1. **Q1, two library models holding one family form**: the first in library order wins (the order of the API's library
   list). The PUT refuses the state (409), so only a damaged file reaches it. Cases
   `two-library-models-one-family-first-in-library-order`, `two-library-models-one-family-other-order`.
2. **Q5, which missing keys `gone` lists**: only a chosen key that is the answer for a live piece (where a box shows instead
   of the chosen model). Not listed: a key on a removed piece, on an id that is no piece, on a kind no live piece has, or
   on a level a higher level's answer hides. The version page's "chosen model gone from the library" line (FV-2.2) lists
   what the staff can see is wrong. Case `missing-key-listed-only-where-it-is-the-answer`.
3. **R2 on the record's own family keys**: the resolution takes them in the form too (`"Gruppo - 19"` = `"gruppo-19"`;
   case `family-choice-key-taken-in-the-form`). Two record keys with one form: the first in the record's order. That order
   can differ between Python (file order) and JavaScript (integer-like keys first), so **the saver must write family keys
   in their form** and the API's check of a saved record should refuse a family key that is not its own form (to do with
   the saver, FV1 / FV3).
4. **Q2 (an INSERT mirrored on both axes)** is settled by the API's reader (M1b, `walkthrough_api/placements.py`): a half
   turn, 180 added to `turn`, no `flip`. The frame functions need nothing more.

5. **An INSERT point away from its drawing (R5, added 11 Dec after M1b's report)**: on the FV fixtures 199 of 212 INSERT
   points lie within 0.39 m of their box's drawn footprint and 13 lie 1.16 - 6.39 m away (the suite's eight Gruppo-19
   tables 6.39 m, two of its cabinets 2.1 m, three bank cabinets 1.2 - 3.6 m; `.claude/scratch/fv/fv1/ins_off_box.py`):
   the block's base point is away from what it draws, so a model with origin `'insertion'` would stand metres from its
   box. Rule: a point more than 0.5 m from the footprint (the import's own 0.5 m for `'insertion'`) is not used; the
   model stands on the drawn centre with the INSERT's turn and mirrors. `insertDistance` / `insert_distance`; model
   `far` and cases `frame-insert-point-off-its-drawing`, `frame-off-drawing-insert-moved-and-turned`; the office's
   table-002 INSERT point moved from (15.6, -1.6) (1.24 m off, an arbitrary scaffold value) to (14.3, -1.9).
   FV-2.4's text needs the same clause (and M1b's note that `ins` is in sheet metres, brought to the drawing frame by
   the floor's `sheetShift`: checked against `build/__init__.py:165-175` and `build/furniture.py:272-292`).

Q3 (the family's first piece and its own flip) and Q4 ("Mirror like this one") stay open for the card (FV1's UI part).
