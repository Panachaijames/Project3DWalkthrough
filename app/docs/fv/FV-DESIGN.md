# The rest of the first working version: design (step FV)

Written 8 Dec 2026 by the designer, on the branch `box-edit` (3e8ff3b); nothing under PROJECT changed but this file and
the scratch folder `.claude/scratch/fv/d/` (read-only probes: three's GLTFLoader minified, the layered PDF's structure,
Chair.glb's bounds). Sections FV-n, acceptance criteria FVA-n. Paths are under `app/` unless they start with PROJECT. The
three maps (`.claude/scratch/fv/maps/M1 - M3`) were checked against the code; where a map was wrong or loose this design
says so. Marks: **[checked]** = read in the code or data (path:line) or run read-only; **[inferred]** = reasoning, not
tested; **[untested]** = 3ds Max 2025 behaviour nobody has run (each such line goes on the 3D team's list, FV-10). The
brief: plan section 2.5, the decision rows of 3 Nov and 9 Nov (`walkthrough_app_plan.md:123,127`), "For presentations"
(`:193`), the input tiers (`:145,470`), the Phase 1 row (`:387`), the hours rows (`:408,410,412`), next actions 11 and 15.

---

## FV-1 In short (for the owner)

**What staff get** (all on the PC, in the staff app):

- **A Library page** (new, beside Projects). Upload the 3D team's furniture models (GLB; FBX is converted in the
  browser). Each model is slimmed once, in two copies (every piece / a close-up copy at twice the detail), to its kind's
  number of the 3 Nov spec, checked against the original, and looked at once ("Looks right" / "Flag for the 3D team").
  It is filed under its CAD family names. The original stays in the library for 3ds Max and never goes to a browser.
  The same page holds the **finishes** (a name, a colour, optionally a photo texture with its real size) and the
  **room-name rules** (bathroom: tiles; bedroom: wood; ...).
- **Real models in place of the boxes.** Every box whose family has a library model shows the model, at its CAD block's
  insertion point, turn and mirror. On a box's card staff pick a model, or "box", for **this box, the selected boxes,
  its family or its kind**; a box's choice beats its family's, a family's beats its kind's. "Mirror like this one" fixes
  Revit's flipped copies in one click. Turning keeps the real turn now (this also fixes the left-over fault where "Turn
  +90°" put a desk's computer on its far side). Walk still stops at the box. The top bar says how heavy the version is
  ("Furniture 0.7 M of 2 M triangles"), amber before it gets slow.
- **Finishes per room.** A Finishes panel on the version page: switch them on and every room takes the library's
  finishes by its name; change any room's floor, walls or ceiling; click one wall face for a feature wall.
- **Light.** As built / Daylight / Night; a north arrow and the hour of the day; a sun-shadows tick. **Light fittings**
  are read from the drawing's lighting layer (blocks by their names, loose circles and shapes by their size); each kind
  can be renamed, given a colour and a hanging height; at night they glow and the four nearest light the room.
- **A colour per structure kind** (walls, glass, columns, lintels, slabs, railings, stairs) in a legend like the
  furniture's.
- **Saved views and presentation mode.** Save the view on screen in any mode, name and order the views, go to one.
  **Present** hides the panel and goes full screen; Page Down / Page Up (and the arrow keys in Orbit) step through them.
- **A layered PDF as input** (Tier 2): upload a PDF printed from CAD with its layers, tick the plan pages, confirm the
  scale; each layer arrives split by line width, so hatching is set to "ignore" on the Layers step; then Floors, Build
  and Check as for a DWG.
- **3ds Max downloads follow**: a material per structure kind with the app's colours, thin finish objects whose
  materials carry the finishes' names (for the team's V-Ray or Corona swap), and a "Swap in models" button that places
  the team's own model files by family name.

**What clients get** (the offline file now, the link in Phase 2): the models, finishes, light, colours and saved views,
with presentation mode. They change nothing.

**Cost.** About **276 hands-on hours** (range 210 - 395 h). The plan holds about 94 h for these items (FV-12), so **+182
h**. Agents' working time, forecast: **about 35 h (28 - 45 h)**. One batch: every package with quick targeted checks,
then **one full test run and one review at the very end** (which also cover the box editing review's fixes, commit
695a4d1, never re-checked), then the fixes with only the tests they touch, and no second review.

**What it does not do.** No Ultra setting, no KTX2 textures (nothing installed can make them), no corner shadows
(ambient occlusion: question 4), no full lamp light at night (baked lighting, Phase 3), no finish name on click,
measure, pins or option compare (Phase 3), no per-room quick jump, no view thumbnails, no 3ds Max cameras for the views
(Phase 3 export), no lights in the 3ds Max script. Finishes need rooms: the five versions built before 11 Nov have none
(a new version from the drawing gets them; the hotel has no drawing). Versions built before 9 Nov have no block
placements: their models stand on their boxes, turnable by 90°. A PDF has lines only, no blocks (furniture and doors are read from
their lines, as in a DWG without blocks: FVR, 14 Dec), and only one test PDF exists. Phones and tablets stay parked. **Finishes, light and colours start "as built"**
in every version: one click turns them on, and later versions carry them; library models appear by family by
themselves (the plan's rule).

**Needed from the 3D team** (`docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`, written by FV0): the 10 - 20 models exported to
the rule (next action 11); where their model folder is, with `.max` files named after their families (for "Swap in
models"); one FBX only if they cannot export GLB; a run of the new 3ds Max parts in 3ds Max 2025 (step FVM).

---

## FV-2 Real furniture models

### FV-2.1 Behaviour, step by step

1. **Import** (Library page, staff): pick a `.glb` or `.fbx` (at most 64 MiB). The browser reads it, puts it in the
   library's frame (FV-2.3), merges parts that share a material, makes the two copies, checks them, and shows original
   / every piece / close-up side by side with their triangles and the check's numbers. Staff set its **name**, **kind**
   (its budget) and **families** (proposed from the file name against the families of every project's latest version,
   compared in the one family form, `build/furniture.py:43-48`, `apps/web/src/build/settingsEdit.ts:283` [checked]), then
   **Add to the library**: the original and the copies go up, the entry is made, state "not looked at yet".
2. **Look once**: "Looks right" or "Flag for the 3D team" with a sentence. A flagged model stays usable.
3. **On a version page**, every box whose family is in a model's `families` shows that model (the plan's "automatically").
   Boxes show at once; each model swaps in when its file has loaded. A "Models" tick in the furniture legend shows the
   boxes instead (not saved).
4. **The card's Model row** (staff, Orbit): "Model: Mollie chair · by its family" and a list: Box, the library's models
   of the box's kind first, then the rest. Apply to: **This box** / **These 7 boxes** (the selection) / **Its family (19)**
   / **Its kind (75)**. Ctrl+Z undoes it like any edit. After a family choice the line under the app bar asks once
   "Use Mollie chair for this family in every project? [Yes]" (writes the library; the plan's "remembered in the library").
5. **Mirror and turn.** "Mirror" on the card flips this box's model; "Mirror like this one" flips every box of the family
   drawn the same way (same `drawnVariant`, FV-2.4). Turn ±90° and typed directions keep the real turn (FV-7, R1-6), so
   a turn of 180° faces a chair the other way.
6. **The budget line** beside the save line: "Furniture 0.71 M · structure 0.06 M of 2 M triangles", amber from 1.5 M,
   red above 2 M, with the heaviest model named. The Library list shows each model's two counts.
7. **Downloads**: the offline file carries the models (FV-2.9); the furniture list gains a `model` column when a model is
   used; the 3ds Max script gains each box's model file name and block frame, and "Swap in models".

### FV-2.2 The library (company-wide; one store beside the projects)

`data/library/index.json` (`format: walkthrough-library/1`, `revision`, `updatedAt`, `models[]`, `materials[]`,
`nameRules[]`) and `data/library/blobs/<sha1>` (content-addressed files: originals, copies, textures). One library for
every project and office (plan 2.5 "shared by every project"; M1's lean) [inferred]. Writes under the store's lock with
If-Match on `revision` (the BX pattern, `store/local.py:343-362` [checked by BE]). Blob names are hex sha1, so the store's
file-name rule holds (`store/base.py:42` [checked; M1 cited :48]). **Never in git**: FV0 adds `data/library/blobs/` to
`app/.gitignore` (the root ignores `*.glb` already, `PROJECT/.gitignore:9` [checked], but blobs have no extension).

| `models[]` field | Rules |
|---|---|
| `key` | `m` + the first 12 hex of the original's sha1 (the same file twice: 409 `already_in_library` naming the entry) |
| `name` | 1 - 60 characters, staff text (untrusted: DOM text only) |
| `kind` | a built-in kind key (22, `fixtures/boxes/builtin-kinds.json` [checked]): its budget |
| `families` | CAD family names as drawings write them; a family (by its form) belongs to at most one model's list (the PUT refuses a second, 409 naming the holder) |
| `origin` | `'insertion'` (the file's origin is the block's insertion point: the export rule) or `'centre'` (exported in place, centred on import) |
| `size` | `[w, h, d]` mm after the import's frame (w along plan x, d along plan y, h up) |
| `original` | `{sha1, bytes, format: 'glb' \| 'fbx', name, triangles}`: kept, **never served** |
| `copies` | `{piece: {sha1, bytes, triangles, budget}, close: {...}}`: plain GLB, served |
| `check` | per copy `{gapMm, sizePct, areaPct, factor}` (factor 1, 1.5, 2 or 3: FV-2.3) |
| `notes` | plain sentences ("materials came through black: shown in the kind's colour", "exported in place: centred", "3 times its number still fails: for the 3D team") |
| `review` | `'new' \| 'ok' \| 'flagged'`, `reviewNote?`, `reviewedAt?` |
| `added`, `updated` | ISO 8601 UTC |

A deleted model's choices fall back to boxes; the version page lists "chosen model gone from the library: Visitor chair".

**Budgets per kind** (every piece / close-up = 2×; plan 2.5 [checked]; the rest by likeness [inferred], editable per
entry): seat 5,000 (stool-like entries 3,000); sofa and bed 5,000; table, coffee-table, bar-table, counter 2,000;
computer, printer, phone, appliance 2,500; cabinet, tall-cabinet 2,000; plant 5,000; sanitary 2,500; atm 5,000; tv 500;
lamp 2,500; partition, curtain, seat-back 2,000; other 2,500.

### FV-2.3 Import: frame, slimming, the check (in the staff browser)

Where: the staff browser, by a module of the viewer package (`packages/viewer/src/models/import.ts`, exported for the
staff app; tree-shaken out of the offline file [inferred]). Why: no server tool can do it without an install (Blender,
gltf-transform, toktx are absent [checked by M1]; the API's job runner starts only the builder's Python,
`jobs/local.py:165-195` [checked]), three's `GLTFLoader`, `FBXLoader`, `SimplifyModifier` (meshoptimizer) and
three-mesh-bvh are installed (`node_modules/three/examples/jsm/...` [checked]), and the look by eye happens in a browser
anyway. The prototype did the same in Node (`furniture_test/bank_furnished/slim_models.mjs:1-60` [checked]). The plan's
"FBX via a server-side Blender job" (`walkthrough_app_plan.md:337`) cannot be built here; FBX goes through `FBXLoader`
in the browser [inferred: no FBX file exists in PROJECT to test it, checked; FV0 writes a small ASCII FBX fixture].

1. **Read** (GLTFLoader / FBXLoader) into one scene, node transforms applied. Chair.glb so read [checked, my probe
   `.claude/scratch/fv/d/chair_probe*.mjs`]: 5 meshes, 41,921 triangles, black "fallback Material", no UVs, standing on
   y = 0 but centred at (−24.73, −8.07) m and turned: its smallest footprint is at 60°, 609 × 604 mm, 783 mm high.
2. **Frame.** Units: every side 0.02 - 6 m, else a Scale list (0.001, 0.01, 0.0254, 0.3048: the banquet files had
   Revit's 304.8 [M1]). **Square up**: when the footprint's smallest rectangle is turned (more than 1° off the axes,
   modulo 90°), the model is turned back by it (a note: Chair.glb by 60°). Origin: when (0, 0) lies within the
   footprint grown by 0.5 m, `origin: 'insertion'` (kept); else `'centre'`: the footprint's middle to (0, 0), a note.
   Base to y = 0 when more than 1 cm off (a note). Front: an arrow shows CAD −Y; Turn 90° buttons. Turns are baked into
   the copies; the original stays as sent.
3. **Plain colour.** When every material is near black with no map (Chair.glb [checked]), one
   material of the kind's colour replaces them, ticked by default, with its note.
4. **Merge** parts sharing a material (draw calls cost more than triangles here: plan 2.5).
5. **Slim** each copy to its number (every piece B, close-up 2B): parts of 24 triangles or less kept whole, the number
   shared by part size, weld at 0.1 mm, `SimplifyModifier`, normals creased at 40° (as `slim_models.mjs`). A model at or
   under the number is kept as it is.
6. **Check** each copy against the original: 20,000 area-weighted points each way, distance through a bounds tree
   (three-mesh-bvh); the 99.5th percentile at most 3 mm (1.5 mm for the close-up); bounding sides and surface area
   within 2 %. Failing: 1.5, 2, then 3 times the number; failing at 3: kept at 3 times and flagged (plan 2.5).
7. **Textures**: each image to at most 1,024 px on its long side (512 for phone, computer, printer), re-encoded by a
   canvas as JPEG (opaque) or PNG (alpha). KTX2: not possible without an encoder (M1, checked absent).
8. **Write** each copy as a plain GLB by our own writer (positions, normals, UVs when present, 16/32-bit indices,
   PBR factors, a base-colour texture; identity nodes; deterministic bytes).
9. **Upload**: `PUT /api/library/blobs/{sha1}` per file, then `POST /api/library/models`. The API re-checks what is
   cheap (FV-2.7); it does not repeat the geometric check.

### FV-2.4 Placement: insertion point, turn, mirror

- **Where placements are.** The builder writes each piece's INSERT data to `versions/<n>/source/pieces.json`
  (`ins` sheet metres, `rot` full circle, `sx`, `sy`, `insertMirrored`, `drawnVariant`, `boxRot`;
  `build/furniture.py:272-292`, `docs/upload/upload-contracts.ts:776-805` [checked]); `source/` is never served
  (`docs/upload/DESIGN.md:239-241` [checked]). New route `getPlacements` serves the needed fields. `ins` is in the drawing
  frame (model + `offset`), as `PiecePlace` [M1 checked one piece of test2; FV0's fixture test checks every piece].
- **Which versions have them** [checked]: test-bank v1, v2, test2 v1, presidential-suite-layout v1 (built through the
  upload); not the four seeded projects (bank-sampeng, hotel, presidential-suite, house). No re-seed: seeded versions
  fall back (below).
- **The model's frame** of a piece, plan metres: `I = T(at) · R(turn) · S · V · F`, where `at` = `ins` for `origin:
  'insertion'`, the box's drawn centre for `'centre'`; `turn` = the INSERT's `rot` (+180 for `drawnVariant:
  'turned180'`); `S` = the signs of the INSERT's `sx`, `sy` (a mirrored insert: 8 of the suite layout's 74 pieces, none of the
  test-bank's 173 [checked]);
  `V` = the variant's mirror against the family's first piece (`mirrorX`: x → −x, `mirrorY`: y → −y; the port of
  `block_variants.py`, `furniture.py:294-390` via M1); `F` = the staff flip (x → −x: left-right, so the front stays the front; FV1 11 Dec 2026, it was y → −y, which turned a chair round as well), all in the block's frame. The
  first piece is taken as drawn like the model; when it is not, "Mirror like this one" flips the others in one click.
- **Edited boxes carry their model**: `Mrel = Bdrawn⁻¹ · I` once per piece; the model's frame now is `Bnow · Mrel`,
  `B` = T(box centre) · R(box turn). A moved, turned, refloored or followed box takes its model with it.
- **No placement** (seeded versions, loose-line pieces: 30 of test2's 92 have `drawnVariant` null, 19 no INSERT [M1]),
  added boxes: `I = Bnow` (the model centred on its box, the box's turn); the card says "placed by its box: the
  drawing's block turn is not known for this version". A drawn box's turn is folded (0 - 180), so such a model may face
  backwards until staff turn it 180°.
- **Three.js**: a negative-determinant matrix flips the winding by itself [inferred; `slim_models.mjs:9` turned
  triangles only because it baked them], so no geometry is copied per mirror.

### FV-2.5 Choices: the record and the one resolution

`modelChoices` joins the furniture edits (`FurnitureEdits`, so it travels with `boxeschange`, undo and the saver):

| Member | Rules |
|---|---|
| `pieces` | piece id (a model piece or an added box) -> model key or `'box'` |
| `families` | family form -> model key or `'box'` (this version's choice) |
| `kinds` | effective kind key -> model key or `'box'` |
| `flips` | piece id -> `true` (mirrored against FV-2.4's automatic rule) |

Each map absent when empty; the whole member absent when every map is. **Resolution** for a live piece P, first that
applies: `pieces[P]`; `families[form(P.family)]`; the library model whose `families` hold P's family; `kinds[P's
effective kind]`; the box. `'box'` stops the search. A key the library lacks counts as `'box'` and is listed. A kind
choice follows a re-kinded box (it reads the derived kind). Added boxes have a family only when copied in 3ds Max
(`contracts.ts:412-415` [checked]). One function in each language, `resolveModels(effective, choices, library)` (TS,
`src/models/resolve.ts`) and `fv_models.resolve` (Python), both pass `packages/viewer/test/fixtures/fv/choices.cases.json`
(FV0 writes its format and 20 cases, FV1 owns it after, FV3 reads it), whose cases also give each piece's frame (FV-2.4)
so the 3ds Max swap and the viewer agree.

**Carry into a new version** (inside BE's `furniture_edits.carry`): `pieces` and `flips` by the box's fingerprint (BX/BE
rule, `piece_edits.py:218-312`), added boxes by the carry's `added` map; `families`, `kinds` by key (a kind gone: dropped
and listed in `carried-edits.json`'s `notCarried`, `what: 'model'`). The seed's re-map uses the same function.

### FV-2.6 Viewer (`src/models/**` new, `src/furniture/**`)

- **Load**: one fetch and one parse per copy file (`GLTFLoader.parseAsync`), shared by every piece using it; cloned per
  piece with shared geometry and materials (plain copies, not instancing: `furniture_test/README.md` via plan 2.5).
  Fetches are aborted on dispose and late results ignored (the disposer undoes late registrations: `core/disposer.ts`
  header [M1]); geometries, materials and textures are tracked once per file (the self-check, `core/context.ts:187-190`
  [checked]). A failed file leaves the boxes, says so on the card and logs once.
- **The box stays, unseen.** Walk collides only with *visible* meshes (`modes/walk.ts:100,292` [checked]), and every
  pick lists box meshes non-recursively (`furniture/pick.ts:44,62`, `walk.ts:117` [checked]). three's `Mesh.raycast`
  ignores `material.visible` and the renderer skips such materials (`three/src/objects/Mesh.js:238-244`,
  `renderers/WebGLRenderer.js:1904` [checked]). So a piece shown as a model keeps its box mesh visible, a collider and
  pickable, with one shared invisible face material and one invisible edge material (not `node.visible`: the replay's
  fade sets every node visible again, `replay/apply.ts:60-75` [checked]). Selected or hovered, the box's outline shows.
- **The model** is a child of the box mesh, added after its outline (`setKindOf` takes `children[0]` as the outline,
  `boxes.ts:84` [checked]), with `matrixAutoUpdate` off and `matrix = boxLocal⁻¹ · frame` (FV-2.4), redone wherever
  `placeBox` runs (`boxes.ts:66-74` [checked]): it follows the floor group, the kind's show tick, deletions and
  `dropBox`, and never takes the box's scale. **Models are detached while a build replay plays** (bus `replayphase`) and
  come back at its end: the replay's fade records each late node's look once and would make a model's transparent
  material opaque afterwards (`replay/apply.ts:31-37,60-75` [checked]). One function gives a box its face and edge
  materials: the kind's, or the invisible ones while a model is attached; so during a replay the boxes show as today,
  and a re-kind, which sets the kind's face today (`boxes.ts:83` [checked]), goes through it. A kind's height still
  sizes the box (Walk) and what stands on it, never the model. Kind colours stay on boxes only.
- **Close-up copy** within 2 m of the eye in Walk and Ghost, checked every 10 frames; the every-piece copy in Orbit.
- **Budget** `furniture.budget()`: triangles of the structure, the shown boxes and the resolved copies, and 2,000,000.
- **The card**: the Model row, Mirror, Mirror like this one, the "placed by its box" line (BE's card, `furniture/card.ts`).
- **The library may change** while a page is open: `Viewer.setLibrary(lib)` swaps what changed.

### FV-2.7 API

- **Library routes** (`routes/library.py`, new): `listLibrary` (GET `/api/library`: index, or the built-in defaults when
  there is no file yet; nothing is written on a GET), `putLibraryBlob` (PUT `/api/library/blobs/{sha1}`, raw, at most
  64 MiB through a new body-guard rule beside `_MAX_SEND`, `bodyguard.py:28-44` [checked]; the body's sha1 must equal the
  path), `getLibraryBlob` (copies and textures only; an original or unknown blob is 404; immutable cache),
  `createLibraryModel`, `putLibraryModel` (If-Match), `deleteLibraryModel`; the finishes' routes (FV-3.8). `listLibrary`
  also answers `knownFamilies` (each family of every project's latest version, with its kind and count; computed on
  request) for the import's family proposal.
- **Checks on create**: each GLB parses (12-byte header `glTF` v2, JSON chunk, BIN chunk), no `uri` on buffers or images,
  no `extensionsRequired`, identity nodes on copies, triangles from the accessors equal the claim and are within the
  copy's budget times its factor, bounds within 2 % of `size`; textures only as embedded JPEG or PNG; the FBX original
  only by its header (`Kaydara FBX Binary` or an ASCII `FBXHeaderExtension`) [inferred, FV0's fixtures].
- **`getPlacements`** (GET `.../versions/{n}/placements`): `{format: 'model-placements/1', pieces: {id: {x, y, turn,
  flip?: 'x' | 'y', variant?: 'mirrorX' | 'mirrorY' | 'turned180'}}}` (drawing frame; `flip` from the signs of `sx`,
  `sy`) from `source/pieces.json`; pieces without an INSERT left out; 404 `no_placements` when the version has none.
- **The record**: `modelChoices` through the furniture PUT (`putFurnitureHeights`, bodies only), checked like BE's members
  (ids of this version, kinds that exist, keys `m` + 12 hex or `'box'`); absent in a body = kept (BE-7.1's rule).

### FV-2.8 Staff app

- **Library page** (`/library`, a link in the app bar): the list (name, kind, families, two triangle counts, review state,
  notes), the import panel (FV-2.3) with a preview made by the viewer package (`createModelPreview`, so the staff app
  never imports three itself), the review buttons, the families editor, delete with a confirmation.
- **Version page**: passes `library` and `placements` to the viewer; the budget line; the "every project?" line after a
  family choice; the outbox and 412 merge gain `modelChoices` (per map entry).

### FV-2.9 Offline file, furniture list, 3ds Max

- **Offline**: the payload gains `library` (only the models, finishes and rules this version shows; copies and textures
  as `data:` URLs) and `placements` (only the pieces showing a model), **each key only when not empty**, so a version
  without them gives today's bytes (`offline.py:84-92` [checked]). Above 40 MB of models the close-up copies are left
  out (the Downloads line says the size). `check_viewer` (`offline.py:56-63` [checked]) also wants FV's word
  (`furniture-models-tick`, as built: `modelChoices` was in the scaffold's template already; only for a file with models,
  `docs/contract-issues/FV1.md` decision 31) in the template. `scripts/make-offline.mjs` (the build's files for tests) stays as it is: Node =
  Python holds for versions without FV data, and the client's file comes from Downloads [inferred: the Node side would
  need the library and FV-3.3's Python geometry].
- **Furniture list**: a trailing `model` column (the model's name) only when a live box shows a model (as BE's `name`
  column, `furniture_csv.py:28-29`), both copies byte-equal.
- **3ds Max** (`max_fv.py`, FV6): each box with a model gets `setUserProp o "<PX>_model" "<file>"` and
  `"<PX>_ins" "x,y,z,turn,mirror"` (DWG frame), and one function and button **Swap in models**: asks for the team's
  folder (`getSavePath`), merges `<folder>\<family>.max` once per family (characters `\/:*?"<>|` as `_`, as the bank's
  family list asked, `furniture_test/FOR_3D_TEAM.md` [checked]; as built, one file per MODEL named after the file the team
  sent, `docs/contract-issues/FV1.md` decision 33), places an instance at each box's frame on a layer
  `<PX>_<floor>_Models`, leaves the boxes as Box primitives, and names files it could not find. [untested]

---

## FV-3 Finishes per room, and light

### FV-3.1 Behaviour, step by step

1. **Library page, Finishes**: a list of finishes (name, colour, roughness, optional texture with its real width and
   height in metres; JPEG or PNG at most 2 MiB, re-encoded by a canvas to at most 1,024 px). Seeded, before any write,
   with ten plain finishes (white paint, warm white paint, light concrete, grey stone, beige stone, oak, walnut, grey
   tile, white tile, grey carpet) [inferred]. **Name rules**: rows of words -> floor, walls, ceiling finishes, the last
   row the default (bath/toilet/wc/shower: grey tile, white tile, white paint; kitchen/pantry; bed/bedroom; living/
   lounge/lobby/reception; corridor/hall/lift; office/meeting/work; default) [inferred].
2. **Version page, Finishes panel** (staff app): "Finishes: off / by room names" (one click; carried to later versions).
   On: every room shows its name rule's finishes. The panel lists the rooms (name, or "Room 12.4 m²", floor) with three
   pickers; clicking a room's floor in Orbit selects it in the list; "As its name says" clears a room's own choice.
   **Feature wall**: click a wall face in Orbit, pick its finish. A version without rooms says "This version has no
   rooms (built before 11 Nov): a new version from the drawing gets them" and offers only the structure colours (FV-4).
3. **Light panel** (staff app): As built / Daylight / Night; a compass dial for north; an hour slider (6:00 - 18:00,
   Daylight only); a Sun shadows tick.
4. **Light fittings** (viewer legend, below the furniture's): one row per kind with a count, a show tick, a colour and a
   hanging height (mm below the ceiling; wall lights: height above the floor); staff rename and recolour as in the
   furniture legend; a kind may take a library model (kind-level only).

### FV-3.2 What a finish applies to, and what is new in the model

- **Rooms** are `spaces[]` (outline `o`, holes `h`, `name`, `ceiling`; `docs/contracts.ts:127-137` [checked]). Stored
  versions [checked]: test-bank v1, v2 29 spaces (13 named), test2 v1 13 (7); bank-sampeng, hotel, both suites, house: 0.
- **Walls keep their geometry** (9 Nov): a finish is a thin overlay, never a change of a part.

### FV-3.3 Finish surfaces: computed once per model, in one language

The API computes them (`surfaces.py`, plain Python, no shapely) from the model, caches them by `modelSha1` under
`WALKTHROUGH_CACHE_DIR/surfaces/`, and serves them (`getFinishSurfaces`); the viewer draws them, the 3ds Max additions
build them, the offline file embeds them. So the geometry is written once [inferred: the API never imports the builder].

1. Each space: a **floor** surface (its rings, level + 3 mm) and, when `ceiling` is true and its floor has a ceiling part,
   a **ceiling** surface at that part's underside − 3 mm (`build/ceilings.py:32-34` gives the height [M2]).
2. **Faces**: walk each ring of the space; an edge runs along structure when its middle lies within 2 cm of a wall-group
   part's boundary on that floor and 5 cm outwards is inside that part. Glass and pane edges are not painted; edges with
   nothing (door closings, open plan) neither. Consecutive painted edges within 2° make one **face**.
3. **Pieces** of a face: from the floor to the ceiling height (rooms with a ceiling) or the wall height; cut at openings
   whose centre is within 5 cm of the face line and whose normal is within 10° (`Opening`, `contracts.ts:138-145`
   [checked]): doors and passages a full-height gap of their width; windows keep below the sill and above the head.
4. **Keys**: a room's `at` = a point inside it (its centroid when inside, else the middle of the longest chord through
   it at the centroid's y), drawing frame, to the mm; a face's `at` = its middle 3 mm into the room, `n` = its inward
   normal (to 0.001). Format `finish-surfaces/1`: `rooms[{id, floor, name, at, o, h, ceilingZ, faces[{at, n, a, b,
   pieces[[s0, s1, z0, z1]]}]}]`, model frame except the keys.

### FV-3.4 The record

`finishes` (absent: off) `{ on: true, rooms?: RoomFinish[], faces?: FaceFinish[] }`; `RoomFinish {floor, at, floorFinish?,
wallFinish?, ceilingFinish?}`, `FaceFinish {floor, at, n, finish}`. Matching (both languages, `finish-match.cases.json`):
a room entry belongs to the room containing `at`; a face entry to the face within 5 cm whose normal is within 5°; an
entry matching nothing is kept, listed on the panel. **Carry**: kept as they are; matched in the new version the same
way; unmatched ones listed in `carried-edits.json`. Limits: 500 rooms, 1,000 faces. `light` (absent: as built) `{mode:
'day' | 'night', north: 0 - 359.99, hour: 6 - 18 (0.25), shadows?: true}`. `lightKindEdits` `{<kind>: {label?, colour?,
z?, model?}}`. Each carried by key. Scene edits (finishes, light, looks, views) are not on the furniture's Ctrl+Z
stack: staff choose again; deleting a view asks first.

### FV-3.5 Viewer (`src/scene/**` new)

- **Overlays** in each floor group: floors and ceilings as flat shapes, wall pieces as single quads facing the room, one
  material per finish (shared), UVs in world metres divided by the texture's size; `polygonOffset` −2 as the plan
  picture. Not colliders, not walkables, never in a pick list but the Finishes pick (FV-3.1). Floors follow the Plates
  tick; ceilings show in Walk and Ghost with the Ceilings tick (their own sync: the visibility module lists ceilings
  once at creation, `core/visibility.ts:21-26` [checked]); wall pieces follow the floor's wall height when Build settings
  change it (rebuilt: they are cheap). Overlays and fittings are hidden while a build replay plays (as the models).
- **Textures** load like the plan pictures (`core/pictures.ts:12-15`: http(s), `data:` and `blob:` URLs [checked]),
  tracked by the disposer.
- **Room and face pick** (staff, Orbit): the plate under the pointer gives the point; the room is the space containing it;
  a face pick hits the wall pieces' quads only. Events `roompick {floor, at, face?: {at, n}}`.

### FV-3.6 Light: sun, hour, day and night

- **As built** (no `light`): today's hemisphere light and sun at (−20, 40, 15) exactly (`core/context.ts:229-233`
  [checked]), so every saved version and the harness's pixel checks (`packages/viewer/test/harness/furniture/furniture.spec.ts:421`
  [checked]) stay as they are.
- **Daylight**: `RoomEnvironment` image lighting (installed, three's addons) at a low strength; hemisphere dimmed; the sun
  from north and the hour: azimuth 90° at 6:00 through 180° (south) at noon to 270° at 18:00, height 75° × sin(π (h − 6)
  / 12) [inferred: a fixed path, no latitude or date; Bangkok's sun stands high]. **Shadows** (tick): the sun's shadow
  map (2,048, soft) fitted to the shown floors; walls, columns, boxes and models cast, plates and walls receive; turning
  it on recompiles the materials once.
- **Night**: dark sky, hemisphere low, no sun or image light; the fittings glow; a fixed pool of **4 point lights** (made
  once: adding lights later recompiles every shader [inferred]) moved every 10 frames to the fittings nearest the eye
  (Walk, Ghost) or the orbit target.
- The values are FV2's, set by eye on the bank and the hotel; the owner looks once on the laptop (timed frame checks
  are unreliable in software WebGL, `app/CLAUDE.md`).

### FV-3.7 Light fittings: a builder option, a reader, a model member

- **Today**: the `light` role exists for staff, maps to `other` for the builder and `ignore` for the detector
  (`walkthrough_builder/roles.py:14-36` [checked]): counted, never built. The one stored lighting layer
  (presidential-suite-layout, `E-LITE-EQPM`) holds 253 items and **0 inserts**: ARC 80, LINE 92, CIRCLE 16, ELLIPSE 22,
  LWPOLYLINE 19, SPLINE 24, 16 closed shapes, linetypes "DASH MEDIUM" 10, CENTER2 16 ([checked] its `drawing.json`). The
  tower's and the Revit suite's settings also map a light layer (`fixtures/upload/settings/{tower,suite-revit}*.json`
  [checked]). So "a kind per fitting from its block name" (`plan:225`) cannot be the only reader.
- **An option, as the door finder** (DR-3.1): `BuildSettings.options.lights: 'read' | null`; missing or null = today, byte
  for byte. `OLD_LIGHTS` / `NEW_LIGHTS` named once in each of the four contracts; new drafts get `NEW_LIGHTS`; open drafts
  are never rewritten; the goldens' settings name no option, so nothing pinned moves. `lights` and `lightKinds` are
  written **only when at least one fitting is read** (the bank, with no light layer, keeps `BANK_NEW_RULE_SHA1`).
- **The reader** (`build/lights.py`, on items of layers whose staff role is `light`): an INSERT is one fitting, its kind
  from the block name's words (DOWN, DL: downlight; PEND: pendant; CHAND: chandelier; WALL, SCONCE: wall light; STRIP,
  LINEAR, LED: strip; SPOT: spot; else light). Loose items: dashed linetypes are wiring and skipped; the rest grouped by
  touching bounds (3 cm); a group with a circle or ellipse up to 0.35 m: downlight; 0.35 - 1.2 m: ceiling light; a closed
  rectangle at least 4 times as long as wide: strip; a group wider than 2.5 m is split into its circles; lines alone are
  not fittings. Counts are recorded as measured, never tuned to one drawing (`detector/README.md`'s held-out rule).
- **Model** (BuiltModel v2, optional): `lights[{id, floor, kind, x, y, w, d, rot, block, layer, handle, n}]`,
  `lightKinds[{key, label, colour, mount: 'ceiling' | 'wall', z, count}]` (`z` mm below the ceiling or above the floor;
  defaults downlight 0, pendant 600, chandelier 800, wall light 1,800 above the floor).
- **Viewer**: one glowing shape per fitting by kind (disc, sphere, bar), merged per kind; or the kind's library model.

### FV-3.8 API, staff app, offline file, 3ds Max

- **API**: `createLibraryMaterial`, `putLibraryMaterial`, `deleteLibraryMaterial`, `putNameRules` (If-Match);
  `getFinishSurfaces` (404 `no_rooms` without spaces); the record members through the furniture PUT (finish keys that
  exist, colours as BE's, numbers in range). Texture blobs: JPEG or PNG by their magic bytes, size from the header.
- **Staff app**: the Finishes and Light panels (beside the viewer, as the From 3ds Max panel), the saver's members, the
  412 merge per room key, face key and kind; `light` whole (the later wins).
- **Offline**: `library.materials` and `nameRules` with textures as `data:` URLs; `surfaces` when finishes are on.
- **3ds Max** (`max_fv.py`) [untested]: one thin live object per surface piece (a closed spline + Extrude of 5 mm,
  output Mesh, never Editable Poly: `out/maxscript.py:11` [checked]) on `<PX>_<floor>_Finishes`, each with a Standard
  material named `<PX> <finish name>` (ASCII form, `max_edits.ascii_name`; made unique with `_2`), its colour the
  finish's, so the team swaps in V-Ray or Corona by name (9 Nov). Fittings are not in the script (not in plan 3.6).

---

## FV-4 Wall looks: a colour per structure kind

- **Groups** (the plan's seven, `:127`): walls = wall, sill, parapet, low, builtin; glass = glass, pane; columns = column,
  post, mullion; lintels = lintel; slabs = slab, deck; railings = railing, balustrade; stairs = step, tread, landing.
  `single` (a check cue) and `ceiling` (a finish) are not in it [inferred].
- **Record** `looks` (absent: as built) `{<group>: '#rrggbb'}`, lower case, never `#ff2bd6` (BE's rule); carried as is.
- **Viewer**: parts merge per `style.mesh + fit` (`core/build.ts:178` [checked]; wall, column and lintel share `solid`
  [M2]). With `looks` present, each group gets its own merge name and colour; without, today's merge exactly (the
  walk-parity golden and the harness pixel checks see no change). Glass keeps its opacity and the Glass tick. The panel's
  legend slot shows the seven rows with the furniture legend's palette (`furniture/legend.ts:48` [checked]); staff edit,
  clients see. The replay keeps its own fills.
- **3ds Max** [untested]: five kinds share the `Wall` material (`out/maxscript.py:203,239-243` [checked]): the download
  adds a material per group after the last `append <PX>_mats` line and changes those case lines (`#column: #("Columns",
  "Column")` ...), each anchor found exactly once or 500 `store_error`, as BE-5.2. Colours go into the material lines.
- **Behaviour**: staff click a row's colour square (the furniture legend's palette and picker), the group changes at once,
  "Back to the drawing's colour" clears it. **API**: `looks` through the furniture PUT (groups of the seven, colours as
  BE's). **Staff app**: the saver's member (the later wins per group). **Offline**: in `overrides.json`, embedded as is.

---

## FV-5 Saved views and presentation mode

- **What a view holds** (`views`, a list in tour order, at most 50): `{id 'v<n>', name 1 - 60, mode, floor, floors:
  'all' | key, at: [x, y, z], yaw, pitch (degrees), target?: [x, y, z] (Orbit), lens (mm), eye? (m), straight?: true}`;
  x, y in the drawing frame (the offset is pinned per project so versions keep one frame: `docs/upload/DESIGN.md:693-697`
  [M3]), z above the view's floor level. These are the Camera tool's settings (`modes/state.ts:150-183` [M3]), so the
  Phase 3 export can turn them into Physical Cameras (`plan:362`).
- **Viewer**: `getView()`, `goToView(v)` (a cut, no glide; refused while the replay plays, `modes/index.ts:107` [checked]; a
  Walk view on a spot that is no longer free goes to the nearest free point within 1 m by the double-click's search,
  else stays and says so; the Orbit camera from `at` and `target`, as the mode switch saves it, `modes/index.ts:109,159`
  [checked]). A **Views** slot in the panel: the names (click: go), and for staff Save view, rename (double-click), ↑ ↓,
  × with an inline confirmation. Clients get the list read-only.
- **Present** (button above the list; also without views): the root takes a class that hides the panel, the hint lines
  and the card, the root asks for full screen, and a small bar shows "◀ 3 / 8 Lobby ▶ ✕". **Page Down / Page Up** step
  (in every mode; the floor keys pause while presenting: `modes/input.ts:70` [checked]); **→ / ←** too in Orbit only
  (Walk and Ghost move with them, `input.ts:74`, `modes/index.ts:179-180` [checked]); Esc outside the pointer lock, the
  ✕, or leaving full screen ends it. The Camera tool's frame takes no side panel while presenting (`modes/camera.ts:42`).
- **Record and carry**: `views` through the furniture PUT (names as BE's names; numbers finite, in range; at most 50);
  carried as is (floors through `floor_map`; a view whose floor has no pair is dropped and listed). **Staff app**: the
  saver's member (merged by view id, the later list's order). **Offline**: in `overrides.json`; the client's file has the
  list and Present, no editing. The word "presentation" stays the per-version document (`contracts.ts:271-289`); code
  says `present` and `views`.

---

## FV-6 The layered PDF (Tier 2), with nothing installed

**What exists** [checked]: the one test file `PROJECT/DH3 TYPE L_Show house.pdf` (not in git): PDF 1.7, 19.6 MB, 104
pages, one cross-reference stream, 14 object streams, not encrypted, **336 optional-content layers** named like
`18-0103-Legend.dwg$0$I-LITE`; plan pages 9 and 10: 2.07 and 1.37 MB of content, about 85,000 and 56,000 lines, 534 and
513 marked layer blocks, Type0 / Identity-H fonts with ToUnicode maps, 1 and 5 form objects (my probe,
`.claude/scratch/fv/d/pdf_probe.py`). pypdf 6.14.2 and PyMuPDF 1.28.2 sit in the **user site** of the system Python
(`AppData\Roaming\Python\Python314\site-packages`), not in the builder's pinned venv; PyMuPDF is AGPL (`plan:328`). So a
library means an install; **the design uses our own small reader** on the standard library (`zlib`) in the builder's venv.

1. **Upload** a `.pdf` like a DWG (`%PDF-` header on complete). `SourceKind` gains `'pdf'` (FV-8).
2. **Prepare run** (`walkthrough_builder/job.py:163-166,862-874`, today DWG-only convert [checked]): for a PDF,
   `convert:i` runs `pdf/scan.py` first: the page list (number, title from the largest words, size, path and layer
   counts, a found scale such as "1:100" by the prototype's pattern `1\s*:\s*\d{2,3}`, `cad_test/src/pdflayers.py` [M3]).
   With no pages chosen the source stays unconfirmed (`unitsConfirmed: false`: `runBuild` refuses, 409
   `units_unconfirmed`, as today, `docs/upload/DESIGN.md:484` [checked]).
3. **Files step**: the page list with check boxes, the scale (found or typed, 1:20 - 1:1000); Confirm. The run then
   converts **the chosen pages side by side into one DXF** (ezdxf, already pinned): page k shifted along x by the sum of
   the earlier pages' widths plus 5 m, real millimetres at the scale, each path on a layer `<layer> · <width> pt` (the
   name after `$0$` or `|`; width = the stroke width through the current transform, to 0.05 pt), texts as TEXT
   (room names). The source's `units` become `mm` and `unitsConfirmed` true; the conversion cache is keyed by the file,
   its pages and its scale. Then the usual `read:i` and `suggest`: **Floors** picks each page by its area box, exactly
   as several plans in one DWG; nothing after the reader changes [inferred: the items look like a DXF's].
4. **The width rule moves to the Layers step**: the suggester proposes `ignore` for a class thinner than half of the
   widest class of the same layer name on a wall-like name ("thin lines on a wall layer: hatching?") (`suggest.py`,
   FV5). The prototype dropped 27,000 hatch lines this way (`plan:16`, `cad_test/src/pdf3d.py` [M3]).
5. **The reader** (`walkthrough_builder/pdf/`): cross-reference tables and streams, object streams, Flate with PNG
   predictors, content tokens, `q Q cm w d m l c re h S s f`, `BDC /OC ... EMC` with the page's Properties, form objects
   with their own resources, text through ToUnicode or the standard encodings. It refuses with a sentence what it cannot
   read (encryption, LZW, a broken file), never guesses.
6. **Not from a PDF**: furniture boxes and door blocks (no blocks), level tags (staff type levels; the Floors step has it),
   grid alignment (two clicked points, as today). One test file: called general only after a second layered PDF from
   another office (`detector/README.md`'s rule).

---

## FV-7 Leftovers

1. **R1-6 (built first, inside FV-2)**: a place's turn is stored folded to [0, 180) (`furniture_edits.py:115-119`,
   `furniture/effective.ts:79-84` [checked]), so "Turn +90" on a desk drawn at 90° stores 0 and its followers turn the
   wrong way (`docs/contract-issues/BER.md:46`). Models need the real turn anyway (a chair turned 180° faces the other
   way). New rule: `place.rot` in [0, 360) to 0.01° (the swap rule kept); a place equal to the model's **modulo 360**
   is dropped; followers turn by the real change; folding only where boxes are compared (the Send reader's "unchanged"
   test) and drawn. Saved records stay valid and derive the same places (their turns are already in [0, 180))
   [inferred, a case in the file]. Both languages, the shared case file, the card's direction field, the Send reader.
2. **The box editing review's fixes** (695a4d1): covered by FVI's run and FVR's first reader (FV-9, FV-10).
3. Small ones from `docs/boxes/BE-GAPS.md` section 4 [checked]: 4.11 the race in `tests/e2e/rooms.spec.ts` RA-12 point 3
   (an `expect.poll`; FV7), 4.12 the test message naming the draft `FOR_3D_TEAM.md` (FV3). The others stay as recorded
   (4.2 - 4.4, 4.6, 4.10); BE's optional `Viewer` members (4.5) stay optional: making them required changes nothing seen.
4. **Not here**: step BEM waits for the 3D team's Send files (if they come during FV, FVM takes BEM's list too); the two
   door finder limits wait for a seventh drawing; BER's rule changes are folded into BE-DESIGN.md by the main session;
   next action 15 (interior walls on their own layer in Revit exports) is a request to the team, not code: it goes into
   `FOR_3D_TEAM_FV.md`.

---

## FV-8 The contract change (one scaffold step, FV0, recorded in `docs/contract-issues/FV0.md`)

Additive except **one recorded widening** (`SourceKind` gains `'pdf'`). Nothing renamed, retyped or made required.

**`docs/contracts.ts` = `packages/viewer/src/contracts.ts`** (byte-equal):

| Member | Change |
|---|---|
| `PiecePlace.rot` | doc only: [0, 360) (FV-7) |
| `ModelChoices` (new) | FV-2.5; `FurnitureEdits.modelChoices?` |
| `LookGroup`, `Looks` (new) | FV-4 |
| `RoomFinish`, `FaceFinish`, `Finishes` (new) | FV-3.4 |
| `LightSetting`, `LightKindEdit` (new) | FV-3.4 |
| `SavedView` (new) | FV-5 |
| `SceneEdits` (new) | `{looks?, finishes?, light?, lightKindEdits?, views?}` |
| `HeightOverridesFile`, `ViewerProject` | `modelChoices?`, `looks?`, `finishes?`, `light?`, `lightKindEdits?`, `views?` |
| `ViewerProject` | `library?: ViewerLibrary`, `placements?: Record<string, Placement>`, `surfaces?: FinishSurfaces` |
| `ViewerLibrary`, `LibraryModelView`, `LibraryMaterialView`, `NameRule`, `Placement`, `FinishSurfaces` (new) | FV-2.2, 2.4, 3.3 (URLs: http(s), `data:`, `blob:`) |
| `BuiltModel` | `lights?: LightFitting[]`, `lightKinds?: LightKind[]` (v2, optional; FV-3.7) |
| `Viewer` | `getSceneEdits()`, `setSceneEdits(e)`, `getView()`, `goToView(v)`, `present(on)`, `presenting`, `setLibrary(lib)` |
| `ViewerEvents` | `scenechange {edits: SceneEdits}`, `roompick {floor, at, face?}`, `presentchange {on}` |
| `ViewerOptions.editBoxes` | doc only: the staff switch for every edit (no second flag) |
| `FurnitureApi` | `budget()` |
| `PanelSlot` | `'views'`, `'lights'` |
| `InstallModels`, `InstallScene`, `ViewerContext.models`, `.scene` (new) | the two new modules' seams |
| `OfflinePayload` | `library?`, `placements?`, `surfaces?` |

**`docs/built-model.schema.json`**: `lights`, `lightKinds` (optional). **`docs/upload/upload-contracts.ts` =
`apps/web/src/upload/contracts.ts`**, **`models_upload.py`**, **`walkthrough_builder/contracts.py`**: `SourceKind` +
`'pdf'` (with `file: 'original.pdf'`), `SourceSetting.pdf?: {pages: number[]; scale: number}`, `ConversionReport.pdf?:
{pages: PdfPage[]}`, `PdfPage {n, title, size, paths, layers, scaleText}`, `BuilderOptions.lights?: 'read' | null`,
`OLD_LIGHTS`, `NEW_LIGHTS`, `BuildResultInfo.lights?: number`. **`models.py`**: the record members (PUT body and answer,
the version detail's overrides; `exclude_if` so answers carry no nulls, BE-6), the library's models, `Placements`,
`FinishSurfaces`. **`store/base.py`**: the record and a `LibraryStore` protocol (cloud later: decision H).
**Routes** (decorators by FV0, 501 until FV3): `routes/library.py` (new: listLibrary, putLibraryBlob, getLibraryBlob,
createLibraryModel, putLibraryModel, deleteLibraryModel, createLibraryMaterial, putLibraryMaterial,
deleteLibraryMaterial, putNameRules), `routes/versions.py` (getPlacements, getFinishSurfaces), `main.py` (the router
line), `bodyguard.py` (64 MiB for library blobs). **40 -> 52 operations**: `apps/web/openapi.json`, the generated client,
`test_openapi.py:46`, `test_routes.py:324` (7 -> 8 route modules), `test_smoke.py`.

**The widening.** `SourceFile.kind` is an OpenAPI enum `["dwg", "dxf"]` (`apps/web/openapi.json` [checked]) and the
additive check wants every old schema deep-equal (`tools/check-openapi-additive.mjs:3-20` [checked]). FV0 adds one rule
to `tools/openapi-additive-rules.mjs` (an enum may gain values; a string-literal union of the generated client may gain
members) with two cases in `openapi-additive.test.ts`, and records it. Frozen since R0, so the main session authorises it
(FV-14) or Tier 2 waits (question 2).

**Tracers** (FV0, thin but working, frozen after): `viewer.ts` calls `installModels` / `installScene` (stubs returning
null) and has the new methods delegating to them; `offline/entry.ts` passes `library`, `placements`, `surfaces` and the
record's new members only when present (as BE's, `entry.ts:30-56` [checked]); `testhook/hook.ts` exposes both modules;
`max_fv.py` with an identity `rewrite`, called after `max_edits.rewrite` (`routes/downloads.py:65-70` [checked]), and the
no-furniture branch kept byte for byte when the record has no FV member. **Texts kept**: the upload routes' decorator
texts still say "DWG or DXF" (`routes/uploads.py:39-48` [checked]), because the check compares every old operation's
texts; FV0.md records the stale words.

---

## FV-9 Tests and acceptance criteria

### FV-9.1 Shared files and fixtures (FV0's, frozen after but the case files)

- **Case files**: `effective.cases.json` + R1-6 cases (FV1 owns, FV3 reads); `fixtures/fv/choices.cases.json`
  (resolution, flips, frames; FV1 owns); `fixtures/fv/finish-match.cases.json` (room and face matching; FV2 owns, FV3
  reads). Missing: skipped, failing under `WT_INTEGRATION=1`.
- **Fixture versions**: read-only copies of the owner's test-bank v2 and presidential-suite-layout v1, both tracked in git
  (`model.json`, `source/pieces.json`, `version.json`, `stages.json`; between them `mirrorY` 39, `turned180` 2, mirrored
  inserts 8, no INSERT 35 [checked]; test2 is not used: it is not in git) with a sha1 manifest (`fixtures/fv/versions/`); `tools/fv/make-fv-store.mjs --out <dir>`
  builds a store of them plus a library (the store the browser specs use).
- **Made at test time, never committed** (`*.glb`, `*.pdf` are ignored): `tools/fv/make-test-glb.mjs` (deterministic:
  a 12,000-triangle chair-like model with three materials, an off-origin Z-up root, a mirrored part, a 256 px texture; a
  tiny model; refused ones: external URI, Draco required, not a GLB); `make-test-fbx.mjs` (an ASCII FBX cube with two
  materials); `make-test-pdf.py` (stdlib: two pages, layers by optional content, walls at 0.7 pt, hatch at 0.18 pt, a
  door arc, a form object, an object stream, ToUnicode text "LIVING", the text "1:100").
- **Real files, read only, skipped when absent and failing under `WT_INTEGRATION=1`**: `PROJECT/Chair.glb`,
  `PROJECT/DH3 TYPE L_Show house.pdf`, the suite and tower reference readings (`npm run make:reference`).

### FV-9.2 Acceptance criteria (must)

| # | Criterion | The test that proves it |
|---|---|---|
| FVA-1 | Nothing old moves: saved versions, files outside `app/` (only the 305 known detector files new, BEI.md:89), the old-rule and walk-parity pins, `test_vendor.py`, `test_u4_maxscript.py`, `test_furniture_csv.py`, the rooms and doors goldens, `test_u3_detect.py`, `BANK_NEW_RULE_SHA1`, `close-removed.cases.json`, heights-only `overrides.json` bytes and PUT body, offline Node = Python without FV data, a version without FV data and an empty library draws today's scene | `reference.mjs versions --check`, `outside --check`; the guards unedited; `test_offline.py`; `fixtures/fv/scene-before.json` (FV0 records, from today's viewer before any FV change, each fixture model's scene summary: objects, merge groups, lights, material colours), checked unedited by a viewer unit test; `upload-walk.spec.ts`; `E2E_TARGET=prototype furniture.spec.ts` |
| FVA-2 | The box editing review's fixes hold in the one run | `test_be_review.py`, `select.test.ts` "the review BER", `MaxSendPanel.test.tsx` "the review BER" in the full suites; FVR's first reader on `git show 695a4d1` |
| FVA-3 | R1-6: Turn +90 twice on a desk drawn at 90° gives 270 and its computer stays on its side; old records derive as before; TS = Python on every case | `effective.test.ts`, `test_be_effective.py` on the shared file; `select.test.ts` |
| FVA-4 | Importing Chair.glb: squared up by 60°, centred (`'centre'`), base at 0, 609 × 604 × 783 mm ± 3, plain colour proposed, two copies at most 5,000 / 10,000 triangles (or a recorded factor), check numbers within the rule; original stored, never served | `models/import.test.ts` (acceptance, Chair.glb); `test_fv_library.py` (GET of the original's sha1: 404) |
| FVA-5 | Synthetic files: frame, merge, slimming, step-up, textures at most 1,024 px, the FBX cube converts; refused files say why (UI and API) | `models/import.test.ts`, `glb-writer.test.ts`; `test_fv_library.py` |
| FVA-6 | Placement: at the insertion point and turn; `mirrorY` and `insertMirrored` mirror; a flip and "like this one" flip; no placement: on the box with its line; a moved box carries its model | `models/place.test.ts` on `choices.cases.json`; harness `models.spec.ts` (WebGL) |
| FVA-7 | Choices: piece > family (version) > family (library) > kind > box; several boxes; `'box'`; undo; "every project?" writes the library; carried (pieces by fingerprint, families and kinds by key) | `resolve.test.ts`, `test_fv_choices.py` on the case file; `test_fv_carry.py`; `fv/library.test.tsx` |
| FVA-8 | Walk stops at a model's box, picks and hover use it, a replay shows boxes and the models come back at its end with their own look, deleting the box hides it, no leak (mount, models, unmount: gpu 0 / 0) | harness `models.spec.ts` (`ray`, a replay played twice); `leak.spec.ts` new case |
| FVA-9 | Budget numbers and the amber / red line | `models/budget.test.ts`; `fv/panels.test.tsx` |
| FVA-10 | Offline: models, placements, choices, finishes, light, looks, views shown, no network; close-up copies left out above 40 MB; a template older than FV refused | `test_fv_offline.py`; e2e `fv-models.spec.ts` offline arm |
| FVA-11 | CSV `model` column only when used; both copies byte-equal | `logic.test.ts`, `test_fv_csv.py` |
| FVA-12 | 3ds Max: model properties and Swap in models; finish objects (Extrude, no Editable Poly, unique material names); group materials and case lines; anchors once in the seven furnished scripts; ASCII, CRLF, balanced; no FV data: today's download | `test_fv_max.py` |
| FVA-13 | Looks: one group recoloured in the viewer, after a reload, offline, in 3ds Max; glass keeps its opacity; no looks: today's merge | `scene/looks.test.ts`; e2e `fv-scene.spec.ts` |
| FVA-14 | Finish surfaces on test-bank v2 and the rooms reference building: floors and ceilings per room, faces only along walls, cut at doors and windows; keys stable over two runs | `test_fv_surfaces.py` (expected counts recorded) |
| FVA-15 | Finishes: name rules, a room's three choices, a feature wall, a texture at its real size, carried, no-rooms message | `scene/finishes.test.ts`, `test_fv_carry.py`, `fv/panels.test.tsx`; e2e `fv-scene.spec.ts` |
| FVA-16 | Light: none = today's two lights exactly; Daylight from north and hour; Night: glow and four lights; shadows tick | `scene/light.test.ts`; e2e `fv-scene.spec.ts` (state through the hook, untimed) |
| FVA-17 | Fittings: `lights` missing = today byte for byte; blocks by name on a synthetic drawing; the suite's loose layer gives its recorded count; kinds editable; hanging heights | `test_fv_lights.py` (builder; the suite reading is acceptance-marked); `scene/fittings.test.ts` |
| FVA-18 | Views: save in each mode, go, rename, reorder, delete; Walk view to a free point; carried; offline read-only | `scene/views.test.ts`; e2e `fv-scene.spec.ts` |
| FVA-19 | Present: panel hidden, Page Down / Up, arrows in Orbit only, Esc and the ✕ end it; refused during the replay | `scene/present.test.ts`; e2e `fv-scene.spec.ts` |
| FVA-20 | PDF: the synthetic file reads exactly (paths, widths, layers, texts); DH3 pages 9 - 10 at 1:100: the layers and width classes as the prototype found, walls at their width; through the screens to a build | `test_fv_pdf.py` (DH3 heavy, acceptance); e2e `fv-pdf.spec.ts` (synthetic, untimed) |
| FVA-21 | The API is additive but the recorded widening; 52 operations; `gen:api` stable | `check-openapi-additive.mjs` (default, `--base 9eb2d58`, `8195ec1`, `3e8ff3b`); `test_openapi.py` |
| FVA-22 | At 1366 × 768 the version page's panels and the card with the Model row fit | harness fit; `fv-scene.spec.ts` |
| FVA-23 | **The 3D team's run in 3ds Max 2025** (Swap in models, the finish objects, the group materials) passes; the Max parts are not called done before it | FVM's note; their files as fixtures |

### FV-9.3 Pins changed on purpose (each named in its step's note)

`effective.cases.json`'s turned cases and `select.test.ts`'s direction field (FV1, R1-6); `test_be_max_send.py` cases
across the fold (FV3); the three operation lists (FV0); the kind texts ".dwg or .dxf" in `upload.spec.ts`, the web tests
and the mock API (FV4, FV7); the harness fit numbers with the Model row (FV1); `web.spec.ts`'s count lines if they move
(FV7). **Rule for every step**: before finishing, grep the test tree for the pins its change touches and list them.

---

## FV-10 Work packages (owners, order, ports)

One branch, the main session's (from `box-edit` 3e8ff3b, or from `main` once the owner has merged box editing); no step
commits, pushes or deploys; never 5710 / 8710, `app/data`, `dist/` or the default cache; one headless Edge at a time;
heavy builder tests take the machine lock themselves; every run sets `WT_TMP`, `WALKTHROUGH_DATA_DIR`,
`WALKTHROUGH_CACHE_DIR` and its ports. **Each step: only its targeted checks (FV-10.1); FVI runs everything once; FVR
reviews once; the fixes run the tests they touch; no second review.** Each file has one owner. Ports 579x are free in
the app's code and docs [checked: grep found none].

**Two folders per step.** Notes, logs, progress and results go to **`PROJECT\.claude\scratch\fv\<step>\`** (lasting;
`.claude/` is outside the reference check, `tools/rooms/reference.mjs:94` [checked]). **`WT_TMP` stays
`%TEMP%\wt-fv<n>`** and holds only what each run rebuilds (stores, caches, pytest folders). Reason [checked]: the brief
asked for `WT_TMP` under `.claude\scratch\`, a 57-character path before the step's folder; the store refuses paths
past 259 characters (`store/drafts.py:46,95-106`); the API tests' stores sit about 210 characters below `WT_TMP`
(`tests/kit.py:17-18`); the rooms review's run failed 56 tests with a 52-character `WT_TMP` and passed with
`%TEMP%\wt-ai` (38) (`docs/rooms/contract-issues/RR.md:172`). Windows emptying `%TEMP%` then costs nothing.

| Step | Owns | Web | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|---|
| FV0 scaffold | FV-8 in every copy, the route decorators (501), `gen:api`, the operation lists, the additive rule and its test, the tracers, `app/.gitignore`'s line, FV-9.1's tools, fixtures and case files' first cases, `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`, `docs/contract-issues/FV0.md`, the `app/CLAUDE.md` section | 5790 | 8790 | 4790 | 9790 | `%TEMP%\wt-fv0` |
| FV1 viewer: furniture and models | `packages/viewer/src/furniture/**`, `src/models/**` (new: load, place, resolve, budget, import, GLB writer, preview); their unit tests; harness `models/**`, `furniture/{furniture,box-edit,box-delete}.spec.ts`; `effective.cases.json`, `choices.cases.json` after FV0 | 5791 | - | 4791 | 9791 | `%TEMP%\wt-fv1` |
| FV2 viewer: scene | `src/scene/**` (new: looks, finishes, light, fittings, views, present); in `src/core/build.ts` the look groups, `core/context.ts` the light hook, `ui/panel.ts` the slots, `modes/{input,index,camera}.ts` views and present, `model/parse.ts` lights; their tests; harness `scene/**`; `finish-match.cases.json` after FV0 | 5792 | - | 4792 | 9792 | `%TEMP%\wt-fv2` |
| FV3 API | `walkthrough_api/**` but FV0's frozen parts and `max_fv.py`: `library/**` (new), route bodies, `furniture_edits.py`, `piece_edits.py`, `views.py`, `max_send.py` (R1-6's comparisons), `offline.py`, `furniture_csv.py`, `surfaces.py` (new), `drafts/**` (PDF intake), `seed/**`, `store/local.py`; `tests/test_fv_*.py`, FV-9.3's API pins | - | 8793 | - | 9793 | `%TEMP%\wt-fv3` |
| FV4 staff app | `apps/web/src/**` (not generated): Library page, panels, budget line, saver members, Files step for PDFs; `apps/web/test/**` (mock API, fake viewer) | 5794 | 8794 (mock) | 4794 | 9794 | `%TEMP%\wt-fv4` |
| FV5 builder: PDF and fittings | `walkthrough_builder/pdf/**` (new), `job.py` and `convert.py` (the PDF branch), `suggest.py` (the width rule), `build/lights.py` (new), `build/{settings,__init__}.py`, `propose.py`, the model writer's two keys; `tests/test_fv_*.py` | - | 8795 | - | 9795 | `%TEMP%\wt-fv5` |
| FV6 3ds Max additions | `walkthrough_api/max_fv.py` (after FV0's stub), `tests/test_fv_max.py`, `fixtures/fv/max/**` | - | 8796 | - | 9796 | `%TEMP%\wt-fv6` |
| FV7 browser specs | `tests/e2e/fv-{models,scene,pdf}.spec.ts` (about 12 tests, untimed), `leak.spec.ts` (one case), FV-9.3's lines, `rooms.spec.ts` RA-12's poll | 5797 | 8797 | 4797 | 9797 | `%TEMP%\wt-fv7` |
| FVI integration | the references remade first (FV-10.2), the one full run, the guards, `docs/fv/GAPS.md`, `FOR_3D_TEAM_FV.md` final, STATUS's section (plan and product doc: the main session's) | 5798; e2e 5711 / 8711 | 8798 | 4798 | 9798 | `%TEMP%\wt-fvi` |
| FVR review and fix | the one review (five readers) and one fixer; the affected tests again | 5799 | 8799 | 4799 | 9799 | `%TEMP%\wt-fvr` |
| FVM the 3D team's run | their report and files; fixes in `max_fv.py` (and BEM's list if theirs comes too) | FVR's row, after it | | | | `%TEMP%\wt-fvm` |

**Order.** FV0 (the 3D team's note goes out at once). Then FV1, FV2, FV3, FV4, FV5 side by side (FV4 against the mock
API and the fake viewer; FV1 / FV2 and FV3 meet only in the case files; FV5 alone); at most three at a time if the
usage limit bites (FV3, FV1, FV5 first). FV6 after FV3 (it reads `surfaces.py` and the Python resolution). FV7 when FV1 to
FV6 are in. FVI; FVR; FVM when the team reports. The main session commits a checkpoint after FV0, after FV1 - FV7,
after FVI and after FVR.

### FV-10.1 Checks per step

- **FV0**: the additive check four times, `gen:api` twice, the contract tests (copies equal, `contracts.test-d.ts`),
  `test_openapi.py`, `test_routes.py`, `test_smoke.py`, `test_upload_scaffold.py`, the builder's `test_contracts.py`,
  each fixture tool's `--check`, typecheck.
- **FV1**: `npx vitest run --project viewer` on `furniture`, `models`, `core`, `replay`, `testhook`; harness `models`,
  `furniture`, `box-edit`, `box-delete`; typecheck.
- **FV2**: viewer unit on `scene`, `core`, `modes` (with `walk-parity.test.ts`), `model`, `ui`, `replay`; harness
  `scene`, `modes`, `core`; typecheck.
- **FV3**: `test_fv_*.py`, `test_be_*.py`, `test_bx_piece_edits.py`, `test_routes.py`, `test_hardening.py`,
  `test_store.py`, `test_offline.py`, `test_openapi.py`, `test_furniture_csv.py`, `test_seed.py`, `test_u5_uploads.py`.
- **FV4**: `npx vitest run --project web`; typecheck.
- **FV5**: `test_fv_*.py` (with its own reference copy: `npm run make:reference -- --only tower --out <WT_TMP>\ref` and
  the suite cache into its `WT_TMP`), `test_u1_*`, `test_u2_*`, `test_r_old_rule.py`, `test_contracts.py`, `test_vendor.py`.
- **FV6**: `test_fv_max.py`, `test_be_max_edits.py`, `test_be_max_send_block.py`, `test_routes.py`.
- **FV7**: its specs and `box-edit`, `box-delete`, `upload.spec.ts`'s mock arm, `leak.spec.ts`.

### FV-10.2 The one full run (FVI) and the one review (FVR)

- **Before the run**: Windows has emptied parts of the shared references [checked: `%TEMP%\wt-u0\ref\proj\detector\l29`
  is empty since 3 Dec; the 9 Nov acceptance copy's `source/` folders are empty]. FVI remakes `WT_REF`
  (`npm run make:reference`), the suite cache (`make-suite-cache.py`), and checks for stray `__pycache__`.
- **The run**: typecheck; `npm run test:unit`; `WT_INTEGRATION=1 npm run test:api`; `WT_INTEGRATION=1 WT_ACCEPTANCE=1
  npm run test:builder`; the offline template built into `WT_TMP`; seed and offline files into `WT_TMP`; the whole e2e
  suite and the harness; `E2E_TARGET=prototype furniture.spec.ts`; `node tools/rooms/acceptance/run.mjs`; the reference
  checks; the additive check four times; `npm run check:pins`; `git status` outside `app/`. Flaky timed checks re-run
  alone first. Results and logs in `.claude\scratch\fv\fvi\`.
- **The review** (one round): five readers at once, then one fixer. R1 the record, carry, library and API, **starting
  with the diff of 695a4d1's API part**; R2 the viewer (models, scene, views), with 695a4d1's viewer part; R3 the staff
  app and the PDF Files step, with 695a4d1's staff part; R4 the 3ds Max text line by line and the builder's PDF reader
  and fittings; R5 the staff path in Edge, timed (import Chair.glb, choices, finishes, light, views and Present, a PDF
  upload). Each finding reproduced as a test first, then fixed; the fixer runs the tests the fixes touch; **no fresh
  check of the fixes**: what is left goes to the next batch.

---

## FV-11 Risks

| # | Risk | What is done about it |
|---|---|---|
| 1 | The team's real exports are heavy, in place, black, scaled (all of the 3 Nov set) | The import frames, merges, slims, checks, colours, flags; the budget line; the team's note repeats the rule |
| 2 | Revit's flipped copies face wrong | Automatic mirror from `drawnVariant` and `insertMirrored`, per-box flips, "Mirror like this one" |
| 3 | Hiding a box removes its collider | The box stays visible with an invisible material (FV-2.6); FVA-8 |
| 4 | Late loads, leaks | Aborts, late results ignored, tracked once per file; the leak spec |
| 5 | Offline files grow (textures not measured yet) | Only what the version shows; textures at most 1,024 px; close-up copies out above 40 MB; the size on the Downloads line |
| 6 | Finish faces on odd rooms (curves, open plans, columns) | Faces from the room's own edges, counts recorded on two buildings; unmatched choices listed, never moved |
| 7 | The fittings reader is a heuristic on loose lines | Measured, not tuned; kinds staff can hide, rename, recolour; behind an option |
| 8 | Shadows and four lights cost frames on the laptop | As built by default; shadows a tick; the owner tries them once (software WebGL cannot time them) |
| 9 | Our PDF reader meets what it cannot read | It refuses with a sentence; one file only, held-out claim waits for a second |
| 10 | The additive rule's widening (a frozen tool) | One rule, two test cases, recorded, authorised by the main session |
| 11 | One large batch tested once: a failure is harder to place | Checkpoint commits; case files shared early; the fixer's targeted reruns |
| 12 | The old app on `main` cannot read the new keys | STATUS's caution, as after box editing |
| 13 | `WT_TMP` path length; `%TEMP%` emptied | Short `WT_TMP`, notes in `.claude\scratch\fv\`; references remade by FVI |
| 14 | Library blobs committed by a checkpoint | `data/library/blobs/` ignored; FVI's `git status` check |
| 15 | The owner's offline template is old | `check_viewer` wants FV's word; STATUS's restart builds the template |
| 16 | Nothing of the new MAXScript has run in 3ds Max | Thin functions in `try ... catch`, numbers from Python; the team's list; FVA-23 a must |
| 17 | Only Chair.glb exists | Synthetic fixtures for every rule; the team's 10 - 20 files become tests when they come |
| 18 | The owner's `npm run dev` serves this working tree with the old API until restarted: from FV3 / FV4 on, its version page may refuse to save the new members | Told up front, as in the doors round; STATUS's restart step (Ctrl+C, `npm run build:offline:template`, `npm run dev`) |

---

## FV-12 Hours

Hands-on developer hours (the plan's measure), likely, with the range of each part.

| Part | Likely | Range |
|---|---|---|
| R1-6 real turns (both languages, case file, card, reader) | 4 | 3 - 6 |
| Library store and routes | 6 | 4 - 9 |
| Import in the browser (GLB, FBX, frame, merge, slim, check, textures, GLB writer, report) | 12 | 9 - 18 |
| Library page, preview, the look by eye | 8 | 6 - 12 |
| Placements served; the model layer in the viewer | 12 | 9 - 17 |
| Choices: card, resolution in two languages, record, carry, seed | 9 | 7 - 13 |
| Budget line; offline; CSV; 3ds Max swap | 12.5 | 9 - 18 |
| **Furniture models** | **63.5** | **50 - 85** |
| Finishes in the library, name rules | 8 | 6 - 12 |
| Finish surfaces (Python) | 12 | 9 - 18 |
| Finishes in the viewer, record, carry, panel | 21 | 15 - 30 |
| 3ds Max finish objects | 6 | 4 - 9 |
| Light: sun, hour, day / night, image light, shadows, panel | 9 | 7 - 14 |
| Light fittings: option, reader, model, glow, pool, legend, record, kind models | 26 | 19 - 37 |
| **Finishes and light** | **82** | **60 - 120** |
| **Wall looks** (legend, record, merge groups, 3ds Max materials) | **8** | **6 - 12** |
| **Saved views and presentation mode** | **14.5** | **10 - 22** |
| **Layered PDF** (reader 18, conversion 5, pipeline 7, Files step 5, suggester 1.5) | **36.5** | **28 - 60** |
| **Leftovers** (small ones; R1-6 is above) | **1** | **1 - 2** |
| Tests: viewer 10, API 9, builder 6, web 5, browser 4 | 34 | 26 - 45 |
| Pins changed on purpose | 2 | 1.5 - 3 |
| Fixed: FV0 10, FVI 6, FVR 14, FVM 4 | 34 | 28 - 45 |
| **Total** | **~276 h** | **210 - 395 h** |

**Against the plan** [checked: `walkthrough_app_plan.md:387,408,410,412`]: the 3 Nov row holds ~25 h (fittings, sun,
the four-way choice, the budget meter, turn and mirror, the close-up copy), the wall looks ~6 h, and the import, the
library, the materials, saved views, presentation mode and the layered PDF sit in Phase 1's undivided share, of which
about 63 h are left (~250 h, 187 h used by the upload milestone). So about **94 h** are in the plan: **+182 h**. Why
more: every edit needs both languages and a carry; the finish geometry and the fittings reader are new rules; the PDF
needs a reader of our own because a library means an install; the fixed parts of a batch this size (scaffold, the one
run, the one review) are about 34 h.

**Agents' working time, forecast: about 35 h (28 - 45 h)**: the last milestones took 10 - 16 % of their hands-on
estimates (box editing about 16 h of ~122 h, 13 %; the door round 15 of ~157 h; rooms 21 of ~237 h; upload 15 of
~205 h). The 3D team's hours are extra; FVM waits on them.

---

## FV-13 Questions for the owner (only those that change scope or cost)

1. **Hours.** Record about 276 h for the rest of Phase 1 (+182 h on the plan)? **Recommended: yes**; the measured agent
   time goes into the plan after the build. *If no answer:* built as designed; the plan updated by the main session.
2. **The layered PDF with a reader of our own** (FV-6: about 41 h with its tests; no install, no licence question), or
   leave Tier 2 until a library is approved (a pypdf pin in the builder's venv is an install; PyMuPDF needs Artifex's
   commercial licence)? **Recommended: our own reader now**: it is in the plan's Phase 1 and needs nothing installed;
   it also needs one recorded widening of the API check (FV-8). *If no answer:* built.
3. **Light fittings drawn as loose lines** (no blocks), read by their shape: about 8 h of the fittings' 26. Without it,
   none of our drawings shows a fitting (the one lighting layer we have holds 0 blocks). **Recommended: yes.** *If no
   answer:* built.
4. **Shadows in corners** (ambient occlusion, plan 2.5's "soft shadows in corners and under furniture"): this batch has
   sun shadows as a tick; corner shadows would add about 12 h and a frame-rate risk on the laptop. **Recommended: later,
   with Phase 2's performance tiers.** *If no answer:* later.
5. **3ds Max: finish objects and "Swap in models"** (about 11 h, done only after the 3D team's run), or only the
   finishes' names on the existing materials (about 2 h; the team places models and finishes by hand)? **Recommended:
   both**: the 9 Nov decision asks for finish names in 3ds Max, which need objects to sit on, and next action 1 asks
   for the swap. *If no answer:* built.

Not a question: please forward `FOR_3D_TEAM_FV.md` when FV0 is done (the models, their folder, a run of the new 3ds Max
parts), and run `npm run build:offline:template` once after this batch, as after box editing.

---

## FV-14 Decided by the main session

8 Dec 2026, before the build:

1. **The owner's answers (8 Dec).** Asked, the owner chose: (a) **all of it, one batch**; (b) **add the free library
   pypdf** for the layered PDF, not a reader of our own; (c) merge box editing into `main`. Earlier the same day: "keep
   the plan in order" and "keep those reviewing and testing at the end so we test only once".
2. **FV-13's questions.** 1: the hours are recorded (about 266 h with pypdf, item 3). 2: answered by (b). 3: fittings
   drawn as loose shapes are built. 4: corner shadows later, with Phase 2. 5: both 3ds Max parts are built (finish
   objects and "Swap in models").
3. **pypdf replaces FV-6's own reader.** `pypdf==6.14.2` (BSD licence, no dependencies of its own) is installed in the
   builder's venv and pinned by the main session (`services/builder/requirements.lock.txt`, `pyproject.toml`,
   `tools/check-pins.mjs`, the list in `app/CLAUDE.md`: 20 pins; `npm run check:pins` passes). FV5 builds
   `walkthrough_builder/pdf/` on it: pypdf opens the file (cross-references, object streams, filters) and gives each
   page's content operators (`pypdf.generic.ContentStream`), resources, optional-content properties and fonts. Our code
   keeps everything else of FV-6: the page scan and the scale, the graphics state (`q Q cm w d`), the paths
   (`m l c re h S s f`), `BDC /OC ... EMC` to layer names, form objects (`Do`) with their own resources, the texts for
   room names, the DXF writer, the width classes, and a refusal in a plain sentence for what it cannot read. Checked on
   the test file with the builder's Python: 104 pages opened in 2.1 s, 336 layers; page 9: 226,766 operators in 1.2 s,
   534 marked layer blocks on 30 layers, 84,830 line operators (`.claude/scratch/fv/main/pypdf_probe.py`). The reader's
   hours fall from about 18 to about 8, so FV-12's total is about **266 h**. Only the builder imports pypdf; the API
   never does.
4. **The additive rule's widening** (FV-8: `SourceKind` gains `'pdf'`) is authorised: FV0 makes it as FV-8 says, one
   rule with its two test cases, recorded in `FV0.md`.
5. **Branches.** Box editing was merged into `main` (3e8ff3b, a fast-forward) on 8 Dec. This batch's branch is
   `first-version-rest`, made from it. No step commits, switches branches, stashes or pushes; the main session's
   committer makes the checkpoints.
6. **One workflow runs the build, at most three steps at a time:** FV0; then FV1, FV3 and FV5; then FV2, FV4 and FV6;
   then FV7; FVI (the one full run); FVR (the one review: five readers, then one fixer). **No fresh check of the
   fixes** (the owner's rule): what is left goes to the next batch. Checkpoint commits after FV0, after each group,
   after FV7, FVI and FVR. FVM waits for the 3D team.
7. **Notes and logs** go to `PROJECT\.claude\scratch\fv\<step>\` as FV-10 says: each step keeps a `NOTES.md` there as
   it works, so a cut-off loses nothing. `WT_TMP` stays `%TEMP%\wt-fv<n>`.
8. **The plan and the product doc** are the main session's. FVI writes STATUS's section and `docs/fv/GAPS.md`, and puts
   the figures the plan needs in its note.
9. **BER's rule changes** still to fold into `BE-DESIGN.md` (BER.md section 5) are the main session's, after this batch
   (documentation only).

---

**What the designer checked, and what not.** Read at 3e8ff3b: `app/CLAUDE.md`; the plan's rows named in the brief;
STATUS; BE-DESIGN (structure, BE-3 - BE-6, BE-11 - BE-16), BER.md, BE-GAPS section 6, BEI.md's guard lines;
`furniture/{boxes,pick,effective,index}.ts`, `modes/{walk,input,index}.ts`, `replay/apply.ts`, `core/{context,
visibility,pictures,build}.ts`, `ui/panel.ts`, `offline/entry.ts`, `contracts.ts` (sections 1, 3 - 5, 11),
`upload-contracts.ts` (sources, options, placements, conversion), `offline.py`, `furniture_edits.py`, `bodyguard.py`,
`store/drafts.py`, `routes/{uploads,downloads}.py`, `seed/build.py`, the API tests' `conftest.py` / `kit.py`,
`roles.py`, `job.py`'s prepare, `out/maxscript.py`'s materials and part function, `tools/rooms/reference.mjs`,
`tools/check-openapi-additive.mjs`'s header, `apps/web/src/{router.tsx, lib/viewerProject.ts}`; three's
`Mesh.raycast` and the renderer's material check. Ran read-only: Chair.glb through GLTFLoader in Node; the stored versions' spaces, furniture and placement
files; the suite's lighting layer; the PDF probe; GLTFLoader minified by the installed rolldown into my scratch folder
(46 KB, 13.6 KB gzipped: the offline template grows about 6 % from 795 KB [M1's size]); the port grep; the `%TEMP%`
references. Not checked: anything in 3ds Max; whether today's suites pass (nothing was run); FBX from 3ds Max; texture
sizes (no file has textures); frame rates; the fittings reader's counts (a design rule, measured by FV5). Hours and the
agent time are estimates.
