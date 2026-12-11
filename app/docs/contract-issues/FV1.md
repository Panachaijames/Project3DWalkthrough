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

## 2. The model layer (11 Dec)

| File | What |
|---|---|
| `packages/viewer/src/models/index.ts` | `installModels` / `makeModels`: resolution, hanging, frames, the veil, the replay, close-up copies, budget, `infoOf`, the Models tick |
| `packages/viewer/src/models/load.ts` | the copy cache: one fetch + `GLTFLoader.parseAsync` per URL, shared clones, looks recorded and restored, freed on `keepOnly` / dispose |
| `packages/viewer/src/models/resolve.ts` | also answers `from` (the level per piece) and `missing` (the chosen key the library lacks, per piece) for the card |
| `packages/viewer/src/furniture/{boxes,effective,index,types}.ts` | `dress` (one function gives a box its face and edge: its veil's or its kind's); `canonicalChoices` (the record carries `modelChoices`); `chooseModel`, `flipModels` (one undo step each); `onPlaced`; `budget()`; `furnitureHooks` (the layer's access, not exported from the package) |
| `packages/viewer/src/viewer.ts` | adds `models.tick` to the loop's 'sync' phase |
| `packages/viewer/test/unit/models/layer.test.ts` | 21 tests (fake reader, no WebGL) and one real GLB through the real reader (FV0b's tiny.glb as a data: URL) |

Contract (additive, optional members only; `docs/contracts.ts` = `packages/viewer/src/contracts.ts`): `FurnitureApi.chooseModel`,
`FurnitureApi.flipModels`; `ModelsApi.tick`, `setVisible`, `visible`, `infoOf`; the type `ModelInfo`; the TickPhase comment.

How it holds together (decisions):

6. **The replay**: its `enter()` records and fades every node under the boxes (models included) before it tells its phase, so
   the layer cannot take the models off first. Instead each file's materials are recorded at load and put back when the
   phase is told (`restoreLooks`); the models come off for the replay and come back as fresh clones at its end. The boxes
   wear their kinds' look during the replay (the veil comes off with the model).
7. **Matrix**: the model hangs under its box mesh in a group with `matrix = boxLocal^-1 . T(at) . Ry(turn) . diag(mx, 1, my)`
   in the floor group's frame (plan y is three's -z, so the plan's y mirror is three's z scale). Redone after every placing.
8. **Close-up**: the box's nearest point (its unit box clamped in its own frame) within 2 m of the eye, Walk and Ghost, every
   10 frames; the every-piece copy shows until the close-up file has loaded.
9. **Budget**: `FurnitureApi.budget()` = structure (drawn meshes of the floors and the ground, boxes and models left out,
   counted once) + 12 per box that wears its kind's look + the every-piece copies' triangles (the library's counts) of the
   boxes whose model resolves and whose file has not failed; `heaviest` = the model with the largest total.
10. **Writes**: `chooseModel({pieces} | {family} | {kind}, key | 'box' | null)` refuses an unknown live box, a family no box of
   this version has, a kind there is not, a value that is no key; `flipModels(ids, on)` returns the ids changed.

Open, for later parts of FV (not done here):

- **The client link cannot load models**: `getLibraryBlob` is behind the staff sign-in (M1a's note). The share answer
  (`/api/share/<code>`) must carry the version's models (data: URLs, as the offline file will: FV-2.9) or a share-scoped
  blob route must be added. To decide with the offline-file part.
- **The API's check of a saved `modelChoices`** (FV-2.7 "the record", FV3): ids of this version, kinds that exist, keys
  `m` + 12 hex or 'box', and family keys in their form (decision 3); the viewer already sends only that (`canonicalChoices`).
- **The furniture list's `model` column, the offline file's models, the Max swap, the card's Model row, the Library page,
  the budget line**: the Sonnet work orders of FV1 / FV6 on top of this layer (`infoOf`, `chooseModel`, `flipModels`,
  `budget`, `setVisible`).
