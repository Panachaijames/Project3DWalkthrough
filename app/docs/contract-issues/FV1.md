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

Q3 (the family's first piece and its own flip) stays open. Q4 ("Mirror like this one") is settled in section 4 (decision 23).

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

## 3. The model import (11 Dec)

| File | What |
|---|---|
| `packages/viewer/src/models/import-read.ts` | reading a .glb / .fbx into baked parts (world positions, normals, uvs, one material each), its images as bytes, the refusals in the API's sentences |
| `packages/viewer/src/models/import-geometry.ts` | bounds, the footprint's angle (hull + least rectangle) and the nodes' angle, moving, merging, welding, slimming (three's bundled meshoptimizer), the shape check (three-mesh-bvh) |
| `packages/viewer/src/models/import.ts` | the steps the Library page calls: `readModelFile`, `proposeScale`, `frameModel`, `makeCopies`, `libraryEntry`, `blobsToSend`, `proposeFamilies`; the numbers (`KIND_BUDGETS` = the API's, `FACTORS`, `GAP_MM`, `SIZE_PCT`, `AREA_PCT`, `SCALES`, `TEXTURE_PX`) |
| `packages/viewer/src/models/meshopt.d.ts` | types for `three/addons/libs/meshopt_simplifier.module.js` |
| `packages/viewer/package.json` | the sub-path `@walkthrough/viewer/import`: the staff app's Library page imports it; the main entry and the offline file stay without FBXLoader and meshoptimizer |
| `packages/viewer/test/unit/models/import.test.ts` | 22 tests on FV0's made files (`tools/fv/make-test-glb.mjs`, `make-test-fbx.mjs`) + 2 acceptance tests on the 3D team's files (skipped when absent, failing under `WT_INTEGRATION=1`) |

How it holds together (decisions):

11. **Reading**: a GLB's textures, images and samplers are taken out of its JSON before `GLTFLoader.parseAsync` (Node has no
    image decoding, and the browser would decode a 4k texture only for it to be re-encoded); the base colour's image is kept
    as its bytes, matched to its material through `parser.associations`. A `texCoord` other than 0 or a
    `KHR_texture_transform` is noted, not carried. The refusals (`readContainer`, `unsafeProblems`, `fbxProblem`) use the
    API's sentences word for word, so the panel and the API say the same thing. An FBX goes through `FBXLoader` with a
    loading manager that answers every texture with an empty one (nothing fetched); an FBX's textures are not carried (a
    note says so); its unit comes from the file's `UnitScaleFactor`.
12. **Baking**: every mesh (instances and geometry groups included) is baked by its world matrix; normals by the normal
    matrix; the winding turned where a node's determinant is negative (mirrored nodes); missing normals computed;
    non-finite numbers refused; nothing left: "it holds no triangles".
13. **Scale** (changes FV-2.3's "every side 0.02-6 m": a mirror or a panel has a side under 20 mm): a scale is sensible when
    the largest side is 0.1-6 m and the smallest at least 0.5 mm. Tried in order: 1, the FBX's unit x 0.01, 0.001, 0.01,
    0.0254, 0.3048; the first sensible one is proposed; none: 1 and the note "its size (...) does not look like furniture
    at any scale: check the Scale".
14. **Squaring up** (FV-2.3 step 3): the footprint's angle a = the least rectangle over the hull of the plan points (deduped
    at 1 mm; ties within 0.5 % go to the nearest axes); a round footprint (the rectangle at a + 45 deg within 5 % of the
    least) is not turned. When the nodes' yaws agree (mod 90 deg, within 0.5 deg, over 90 % of the triangles) and lie within
    3 deg of a, the nodes' yaw is used: exact where the hull is not (Chair.glb: nodes 60.00 deg, hull 61.16 deg). Turned by
    -a when min(a, 90 - a) > 1 deg; quarter turns by hand come after it.
15. **Origin and base**: the file's (0, 0) is the insertion point when it lies within the footprint grown by 0.5 m; otherwise
    the model is centred on its footprint (the note gives how far it was: every team file was exported in place, 2-26 m
    out). The base is put on the floor when it was more than 1 cm off (the monitor sat 750 mm up, on its desk: the
    computer kind stands on things, so its box carries that height, not the model).
16. **Plain**: proposed when every material used is dark (sRGB max <= 0.06, or metallic >= 0.9) and has no image: every
    team file came through as a black "fallback Material". Plain = the kind's colour, metallic 0, roughness 0.8,
    double-sided.
17. **The copies** (FV-2.3 steps 6-8): parts merged by their look (material, image, with or without uvs); a model within
    the budget is kept as it is; otherwise each part is slimmed by meshoptimizer (uv-aware, with a sloppy fallback) on
    shares by triangles (parts of 24 or less kept whole, 12 at least each), normals creased at 40 deg, up to 6 rounds to
    land within the budget. The check: 20,000 area-weighted points each way, the distance to the other surface, its
    99.5th percentile, the larger way; each side and the surface area within 2 %; the gap within 3 mm (every piece) /
    1.5 mm (close up). Failing at 1x, the budget steps to 1.5x, 2x, 3x (a note says which); refused when a side moves more
    than 2 % or the count cannot be reached at 3x.
18. **Textures**: a PNG or JPEG within 1,024 px (512 for phone, computer, printer) is kept as its bytes; larger ones and
    WebP (the API takes PNG and JPEG only) are re-encoded by the browser (an image with see-through pixels as PNG, else
    JPEG 0.85), with a note.
19. **One blob**: both copies are written with one generator text, so a model kept as it is gives the same bytes twice;
    `blobsToSend` sends each sha1 once.
20. **The entry**: `libraryEntry` builds `createLibraryModel`'s body; families once by their form, the name trimmed to 60,
    notes at most 50 of 500 characters. `proposeFamilies`: families whose form and the file name's contain one another
    (4 characters at least), most boxes first; the kind = the one with the most boxes among them.

The 3D team's files (acceptance tests, this PC, 11 Dec; sizes w x h x d mm after framing; "kept" = within the budget as it is):

| File (kind) | Triangles | Size | Turned | Every piece | Close up | Time |
|---|---|---|---|---|---|---|
| Chair.glb (seat) | 41,921 | 609.3 x 783.2 x 604 | 60 deg (nodes) | 4,998, gap 1.45 mm, sides 0.03 %, area 1.12 % | 9,996, gap 0.86 mm | 0.7 s |
| banquet (sofa) | 4,720 | 692.7 x 474.4 x 3,032.2 | - | kept | kept | 0.0 s |
| monitor (computer) | 15,290 | 1,055.5 x 482 x 498.7 | 69.8 deg (hull); base 750 mm down | 2,495, gap 0.52 mm | 5,000, gap 0.35 mm | 0.5 s |
| side table (coffee-table) | 1,564 | 450 x 550 x 300 | - | kept | kept | 0.0 s |
| sofa (sofa) | 2,223 | 1,199 x 700 x 1,900 | - | kept | kept | 0.0 s |
| stool (seat) | 2,680 | 413 x 450 x 294.1 | 40 deg (nodes) | kept | kept | 0.0 s |
| visitor chair01 (seat) | 241,326 | 553 x 768.7 x 573.8 | - | 4,906, gap 1.33 mm | 9,724, gap 0.75 mm | 1.1 s |
| visitor chair02 (seat) | 6,084 | 472.3 x 452.3 x 472.3 | - | 5,000, gap 0.11 mm | kept | 0.2 s |
| working table (table) | 104 | 1,000 x 750 x 1,800.7 | - | kept | kept | 0.0 s |

All at 1x the budget, every size within 2 %, every one proposed plain (black materials).

Open, for later parts of FV:

- **The Library page** (FV4) calls these steps in order, shows the numbers and notes, offers Scale / quarter turns / plain,
  sends `blobsToSend` (PUT) then `libraryEntry` (POST). `browserCodec` is the page's; the tests use a stand-in codec.
- **An FBX's textures** are not carried (decision 11): the team exports GLB; to revisit if FBX with textures turns up.

## 4. The card's Model row, Mirror, the Models tick (11 Dec)

| File | What |
|---|---|
| `packages/viewer/src/furniture/card-model.ts` (new) | the Model row of the card of one box and of several: the line, the level a choice goes to, the model list, the notes, Mirror, Mirror like this one |
| `packages/viewer/src/furniture/{card,select,types,css}.ts` | the row on both cards; its changes and clicks (`chooseModel`, `flipModels`: one undo step each); `CardState.modelTarget`; the card's signature gains the row's facts; `SelectHooks.refresh` |
| `packages/viewer/src/models/index.ts` | `library()`, `drawnLike(id)`; after every refresh the card is asked to look again; the legend's Models tick |
| `packages/viewer/src/models/place.ts`, `services/api/walkthrough_api/fv_models.py`, `fixtures/fv/choices.cases.json` | the staff flip mirrors x, not y (decision 21): R5's text, the two cases with flips (three frames), Q4 settled |
| `packages/viewer/test/unit/models/card.test.ts` (new) | 17 tests on the model layer with a fake reader |

Contract (additive, optional; both copies): `ModelsApi.library?()`, `ModelsApi.drawnLike?(id)`.

21. **Mirror is left-right** (x -> -x in the block's frame; FV-2.4's F was y -> -y). A y mirror also turns the model round
    (y -> -y = a 180 deg turn after a left-right mirror), so a chair "mirrored" faced backwards; the staff flip exists to put
    a model of the other hand right (the family's first piece not drawn like the model), which is x alone. The Max swap
    follows (it places with `fv_models.frame`). FV-DESIGN.md FV-2.4 says so now.
22. **The levels**: the card writes at the level its first select names: This box (the selection's pieces), Its family (the
    box's family, in its form; only when the boxes share one), Its kind (the box's effective kind; only when they share
    one), with the number of live boxes at that level. The model select shows the choice saved AT that level, so
    "Automatic" takes that level's choice away and the next level decides; Box is a choice ("box" stops the search); a key
    the library lacks is listed as "<key> (gone from the library)"; several boxes whose own choices differ show "Mixed…".
    The level goes back to This box when the selection changes. A pick that writes nothing shows the saved choice again.
23. **Mirror like this one** (Q4): the live boxes of every floor with the card's box's family form drawn the same way (the
    same placement `variant` and INSERT `flip`; the boxes without a placement are one way of their own) whose flip differs
    are set to its flip: one undo step. The button shows only when there is such a box, with their number.
24. **The notes**: "Placed by its box: the drawing's block turn is not known for this version." (no placement), "Placed by
    its box (an added box has no block in the drawing).", "The chosen model is gone from the library: the box shows.",
    "Its model file did not load: the box shows.", "Loading its model…".
25. **The card follows the layer**: the layer's refresh runs after the card's own edit listener (it is installed later), and
    file loads come later still, so the layer asks the card to look again after every refresh (`SelectHooks.refresh`,
    select.ts `prune`); the card is drawn again only when its signature (now with the row's facts) changed, so a field
    being typed in stays.
26. **The Models tick** sits in the legend's title bar ("Furniture boxes  [x] show  [x] Models"), only while a box resolves
    to a library model; off shows the boxes (not saved).
27. **No library, no choice: no row.** Without the model layer, or with a library holding no model and no choice made,
    the card is exactly as before step FV.

Open, for later parts of FV: the staff app's "Use Mollie chair for this family in every project? [Yes]" line (FV-2.1 item
4) is the version page's (it sees the family choice in the record it saves).

## 5. The downloads carry the models (11 Dec)

| File | What |
|---|---|
| `services/api/walkthrough_api/fv_models.py` | `shown_models(model, record, library)`: the live pieces and the models they show (the viewer's resolution, BOX answers left out) |
| `services/api/walkthrough_api/offline_models.py` | the offline file's `"library"` and `"placements"`; `library_models(store)`, `placements_for(...)` (shared with the Max swap) |
| `services/api/walkthrough_api/offline.py` | the payload's tail; `check_viewer(template, models=...)` |
| `services/api/walkthrough_api/furniture_csv.py` | the CSV's `model` column (work order M1e, coded by Sonnet) |
| `services/api/walkthrough_api/max_fv.py` | the 3ds Max script's "Swap in models..." (its docstring says what it writes) |
| `packages/viewer/src/models/index.ts`, `furniture/index.ts`, `contracts.ts` | `ModelsApi.files?()`, `FurnitureApi.modelFiles?()`; `FurnitureCsv`'s optional `models` (the viewer's CSV) |
| `apps/web/src/lib/viewerLibrary.ts`, `components/DownloadsMenu.tsx` | the Downloads menu's line under "Offline file" |
| `services/api/tests/test_fv_offline.py`, `test_fv_csv.py`, `test_fv_max.py`; `fixtures/fv/csv-models.cases.json` | 8 + 19 + 9 tests; the CSV cases shared with `packages/viewer/test/unit/furniture/csv-models.test.ts` (15) |

28. **Only what is shown travels.** The offline file, the CSV column and the Max table all take `shown_models`: the live
    boxes' answers under the saved record's choices. A library model no box shows is not carried; a box whose answer is
    'box' (or a key gone from the library) stays a box everywhere. A version with no box showing a model gives today's bytes
    in all three (the offline payload's tail and the CSV column are each written only when not empty; the Max script is
    returned as it came).
29. **The offline file's library** keeps of each model: key, name, kind, families (cut to the forms of this version's live
    pieces, so other projects' family names do not travel to a client), origin, size and the copies as `data:` URLs; no
    original file, checks or notes. A missing piece copy drops the model (the box shows); a missing close-up copy drops the
    close-up. Above 40 MiB of copies (`MODELS_MAX_BYTES`) every close-up copy is left out and the Downloads menu says so.
    `materials` and `nameRules` are `[]` until the finishes (FV3).
30. **The client link carries the models too**: `/api/share/<code>` serves the same offline page, so the models reach a
    client as `data:` URLs in the page; no blob route is opened to clients.
31. **An old offline template is refused only when the file carries models**: `check_viewer(template, models=True)` looks
    for the word `furniture-models-tick` (in `packages/viewer/src/models/index.ts`), refusing with "the offline template
    was built before the furniture models (it would show boxes where the models stand)". A file without models takes any
    template as before (step BE's R4-2 test stands unedited). `modelChoices` could not be the word: the FV0 scaffold's
    entry already had it. After pulling this batch the owner rebuilds the template (`npm run build:offline:template`).
32. **The CSV's `model` column** (rules R10m, R10n, R10w of `csv-models.cases.json`): the model's library name (the first
    name per key), after the `name` column, only when some live box shows a model; the API's download and the viewer's
    `csv()` give the same text.
33. **One .max file per model** (FV-2.9 says "once per family"): a model may hold several families and the swap merges a
    file once, so the file is the model's. Its name is the base name of the file the 3D team sent (they were asked to name
    each after its family), else the model's name, else its key; `\ / : * ? " < > |` become `_`, ASCII, at most 120
    characters, + `.max`. The team can point one box at another file by changing its `<PX>_model` user property.
34. **The swap follows the box as it stands in 3ds Max**: the table holds the model's frame in the frame the box was BUILT
    in (its furnBox line's centre and turn), and the swap puts the model at the box's transform now times that frame. A box
    moved or turned in Max carries its model; its scale is ignored. Mirrors: x and y together are a half turn (`ins` says
    `none`, turn + 180). Nothing converts, collapses or adds a modifier (the boxes stay live Box primitives); a second press
    deletes the models the first put in (`<PX>_modelOf`) before placing them again.
35. **The anchors**: the additions go in only where B put its lines exactly once and in order (`fn <PX>_furnAll =`, the
    `wtMarkAll()` line, the Send button, its handler); otherwise the download fails with 500 store_error, as step BE's
    rewrites do. A script that already has `wtSwap` is refused the same way.

Not yet run in 3ds Max 2025: the 3D team's run decides (FVA-23, step FVM). Open for the final review (FVR): the orphan
blob sweeper (blobs no library entry names) is not written. Fixed with this batch: `main.py`'s docstring said the library
answers 501; `auth.py`'s said the screens are hosted on Vercel.

