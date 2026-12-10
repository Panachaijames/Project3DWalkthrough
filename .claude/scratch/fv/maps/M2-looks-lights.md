# M2 map: finishes, lights and wall looks (plan section 2.5, 3 Nov and 9 Nov rows)

Written 8 Dec 2026 on branch `box-edit`. Nothing under PROJECT changed except this file and `.claude/scratch/fv/m2/`
(two throw-away Python readers, `q.py`, `q2.py`; `app/data` only read). Paths are under `app/` unless they start with
`../` (PROJECT) or `walkthrough_app_plan.md`.

Marks: **[checked]** I opened the file or ran a read-only query and saw it. **[inferred]** my reading of what follows from
that. **[open]** needs the owner or a test.

---------------------------------------------------------------------------------------------------------------------
## 0. The short answer

1. **Nothing of finishes, lights or wall looks exists in the viewer today** [checked]. The scene has one hemisphere light
   and one directional light, no shadows, no environment map, no textures, no model loader
   (`packages/viewer/src/core/context.ts:230-233`; grep for `RoomEnvironment`, `SSAO`, `EffectComposer`, `castShadow`,
   `GLTFLoader`, `TextureLoader` in `packages/viewer/src` finds none; the only `three/addons` imports are `OrbitControls`
   and `BufferGeometryUtils`).
2. **Only two seams exist** [checked]: the builder already has a `light` layer role (counted, not built), and the
   presentation already has a per-kind style (`partStyles`) that nothing in the staff app edits.
3. **Rooms exist as outlines only in 2 of the 7 stored projects** [checked] (`test-bank`, `test2`). The five older ones
   have drawn-name points and no room outlines, so "finish per room" needs a rebuild (a new version) for them.
4. **Three plan sentences do not match the code or the drawings** (details in section 7): (a) "light fittings ... a kind
   per fitting from its block name": the one drawing with a lighting layer draws its fittings as loose geometry, 0 blocks;
   (b) "soft shadows in corners and under furniture" is not in the viewer and not free; (c) a library texture cannot be
   put on a ceiling or a floor plate as built, because the plate's `uv` is deleted and walls have no per-face identity.
5. **The Max side is a text edit of a stored script, not a regeneration** (`services/api/walkthrough_api/max_edits.py:1-30`).
   Material names are a small fixed list shared by several kinds, so naming materials after finishes is a new edit step.
6. The three features split cleanly into **A. looks** (colour per structure kind: small), **B. finishes** (per room, per
   face: large, needs a library and UVs), **C. lights** (sun and day/night small; fittings medium; real lamps limited).
   I suggest building A, then C's sun, then B, then C's fittings (section 8).

---------------------------------------------------------------------------------------------------------------------
## 1. What the plan asks (the text I was given)

* Section 2.5 **Finishes** (`walkthrough_app_plan.md:216-220`): one Library page for models and materials; floors, walls,
  ceilings get a material by rule from the room's name, staff change any room's floor, walls or ceiling on a **Finishes**
  step; "The Max script keeps plain materials" (line 219) and then the 9 Nov bullet (line 220) changes that for walls.
* Section 2.5 **Lights** (`:222-225`): automatic soft light, one sun, soft shadows; staff set the sun's direction and the
  time of day (a compass arrow) and a day/night switch; **light fittings** from the drawing's lighting layer: a kind per
  fitting from its block name, a hanging height per kind staff can type, a model from the library; every fitting glows,
  the nearest few light the room; full lamp light is the baked-lighting add-on (Phase 3).
* 9 Nov row (`:127`): (1) a colour per structure kind (walls, glass, columns, lintels, slabs, railings, stairs) set in a
  legend like the furniture's, saved with the project, used by the offline file and the Max script; (2) finishes apply to
  walls (room's walls, default from the room's name) and **any single wall face** takes its own; the Max script names its
  materials after the finishes; (3) walls are not replaced by models. "~6 h on top"; until rooms exist, "a finish can be
  set per wall kind or per wall face".
* Hours rows (`:408`, `:412`): finishes+lights ~25 h (range 15-40), wall looks ~6 h (4-10). Phase 1 row (`:387`) puts
  "materials and lighting ... ~25 h" and "layered-PDF tier" among the items not yet broken down.
* 11 Nov and 3 Nov rows put "finish name on click" in Phase 3 (`:193`, `:218`), so it is not in this batch.

---------------------------------------------------------------------------------------------------------------------
## 2. Prototypes that tried any of it

[checked] none tried finishes, a sun control, light fittings or wall colours.

| Where | What it has |
|---|---|
| `../bank_test/src/make_html.py:94-97`, `../cad_test/src/make_html.py:52-53` | The same two lights the app has: `HemisphereLight(0xffffff, 0xe4dfd6 / 0xb9b4aa, 1.6)` and one `DirectionalLight(0xffffff, 1.6)` at (-20, 40, 15). No sun control. |
| `../viewer-modes/viewer_modes.js` | Walk / Ghost / Camera; the only "light" hits are `clampPitch`. |
| `../furniture_test/bank_furnished/` (`README.md`, `analysis.md`, `bank_furnished_module.js`) | Materials of the team's real models (black fallbacks, lost textures, `Chair.glb`), and the triangle and frame-rate budget (about 2 M triangles on a laptop). This is the only evidence on what textures and models cost in the browser. |
| `../presidential_test/src/pres2_model.json` | Lamps exist only as **furniture boxes** (kind `lamp`, 9 pieces, `presidential_test/README.md:91`): table and floor lamps, not ceiling fittings. |
| Max scripts (`../bank_test/Bangkok_Bank_Sampeng.ms`, hotel, suite) | 7 plain Standard materials, no lights, no light layer. |

So section 2.5's lights have no prototype behind them; the first test is the build itself.

---------------------------------------------------------------------------------------------------------------------
## 3. What the app has today

### 3.1 Viewer materials and lights [checked]

| Item | Where | Fact |
|---|---|---|
| Part material | `packages/viewer/src/core/build.ts:74-81` | `MeshStandardMaterial({color, roughness 0.85, side DoubleSide})`, transparent below opacity 1. No maps. |
| Default colours | `packages/viewer/src/model/styles.ts:10-33` | One style per **PartKind** (21 kinds). `wall`, `column`, `lintel` have the same colour `#e3ddd3` and the same `mesh: 'solid'`; `sill`, `parapet` have the same colour with their own mesh names. |
| Per-project override | `packages/viewer/src/model/presentation.ts:132-137, 180-181`; contract `contracts.ts:283` (`partStyles?: Partial<Record<PartKind, Partial<PartStyle>>>`) | The presentation of each version may override any style. It is written by the builder (`services/builder/walkthrough_builder/out/presentation.py`) and **nothing in the staff app edits it** (`rg partStyles apps/web/src` has no write path; I did not run a full grep of the web app, only of the lines above). |
| Merge groups | `core/build.ts:161-190` | Parts are merged **per `style.mesh` name and fit mode**, one mesh per floor. So `wall`, `column`, `lintel` are one mesh; a different colour per kind needs a different `mesh` name per kind (a styles change, not new geometry code). |
| Floor plate | `core/build.ts:246-268` | One mesh per slab part, `MeshStandardMaterial` colour from `partStyles.slab`, polygonOffset -1/-1. |
| Ceiling | `core/build.ts:122-140, 266-282` | One mesh per floor, one colour (`#f4f3ef`), `g.deleteAttribute('uv')` at `:139`. Shown in Walk and Ghost only (`core/visibility.ts:6-25`). |
| Stairs | `core/build.ts:283-300` | Fixed colours (`STAIR_BELOW`, `STAIR_LINES`); treads and landings take `partStyles.tread`. |
| Lights | `core/context.ts:230-233` | `HemisphereLight(0xffffff, 0xe4dfd6, 1.6)`, `DirectionalLight(0xffffff, 1.6)` at (-20, 40, 15), background `BACKGROUND`. Nothing is exposed to options or the panel. |
| Environment, shadows, post effects | grep | none |
| Textures / UVs | `core/build.ts:139`; `model/geometry.ts:35-48` | Part geometry is `ExtrudeGeometry` then `mergeAll` and `toCreasedNormals`; whether the wall meshes keep UVs through `toCreasedNormals` I did not test [open]. The ceiling's UV is deleted by design. |
| Model loader | grep | none. The furniture module draws boxes only. (Furniture models are another mapper's batch; the **material library** and the **GLB loader** would be shared by both.) |
| Panel slots | `ui/panel.ts:5, 22-23` | `title intro floors modes shows legend build furniture`. The structure legend is static: it is `presentation.legend` (inline or lines, `contracts.ts:238-239`), rendered at `ui/panel.ts:78-84` as colour swatches and text only; not editable. |
| Staff edit seam | `furniture/legend.ts:1-35` | The furniture legend already has rename in place, a 30-swatch palette plus colour picker (`PALETTE`, magenta refused), and `editBoxes` as the "staff only" switch. This is the pattern the 9 Nov row means by "a legend like the furniture's". |

### 3.2 Model: rooms and names [checked]

* `Room` (`contracts.ts:95-103`): one per drawn name, a **point** (x, y), label, written area. `Space` (`:127-136`): one
  per room with outline `o`, holes `h`, `area`, `name`, `names`, `source`, `ceiling`. Comment at `:126`: "Read by
  nothing in the viewer in this milestone."
* `rooms[].space` ties a name to its space (`:101`). The room's own name, "for the report, the overlay and later for
  finishes", is the staff name, else the name whose written area fits, else the first (`docs/rooms/DESIGN.md:569-571`).
  Finishes per room were **explicitly left out** of the rooms milestone (`docs/rooms/DESIGN.md:124, 187`).
* Query of `app/data/projects/*/versions/*/model.json` (read only):

| Project, version | spaces | named spaces | `rooms[]` | ceiling parts |
|---|---|---|---|---|
| bank-sampeng v1, v2 | 0 | 0 | 18 | 0 |
| hotel-lobby v1 | 0 | 0 | 24 | 0 |
| presidential-suite v1 | 0 | 0 | 16 | 0 |
| presidential-suite-layout v1 | 0 | 0 | 6 | 0 |
| sukhumvit-house v1 | 0 | 0 | 0 | 0 |
| test-bank v1, v2 | 29 | 13 | 13 | 2 |
| test2 v1 | 13 | 7 | 14 | 1 |

  [inferred] Finishes by room need `spaces[]`, so a project built before 11 Nov must be rebuilt as a new version on the
  new rules (`slabs: 'network'`, `docs/rooms/DESIGN.md:327-337`). The hotel (traced by hand from pictures) has no
  rebuild path at all, so it can only get a finish per **kind** or per wall.
* Space ids: I did not find a statement that a space id is stable across rebuilds [open]. The furniture carry matches
  "the same box in the same place" (`docs/boxes/BE-DESIGN.md:302-313`); a finish carry would need the same kind of
  matching (by outline overlap or by name).
* Room names in the drawings are free text ("MEEETING 4 PAX", "F/C", "BOH.", "Red box", Thai possible): a name-to-finish
  rule has to be a **staff-editable table with a default**, and unknown names must fall to a plain default (inferred from
  the name lists in the table above and `docs/rooms/DESIGN.md:239-241`).

### 3.3 Builder layer roles [checked]

* Roles: `services/builder/walkthrough_builder/roles.py:17` (`wall column glass window door screen stair stair-above
  railing furniture room-name room-outline level grid light other ignore`). **`light` exists.** It maps to `other` for the
  builder (`roles.py:35`) and to `ignore` for the detector (`:43`): "counted, not built ... light fittings come with the
  lights work" (`docs/upload/DESIGN.md:528, 541-543`).
* The suggester proposes it from `E-LITE*` and `*LIGHT*` (`suggest.py:66`; `docs/upload/DESIGN.md:574`), and the role
  is remembered per office (`:1379`).
* **What a light layer holds in the one stored drawing that has one** (`app/data/projects/presidential-suite-layout/
  builds/20261112T005702-ee1ed2/runs/0001-prepare/out/sources/*/drawing.json`, layer `E-LITE-EQPM`): 253 items, **0
  inserts**, `topBlocks: []`, by type ARC 80, LINE 92, CIRCLE 16, ELLIPSE 22, LWPOLYLINE 19, SPLINE 24; 16 closed shapes;
  extents x 3.5-24.5, y 4.8-11.6 m. The layer is set to `light` in that build's `settings.json`. The detector mappings
  for L29, L30 and the suite list `E-LITE-EQPM` too (`../detector/mappings/l29.json:34`, `l30.json:34`,
  `suite_revit.json:39`) but I did not open those DWGs to see whether they use blocks.
  The bank, the house and the hotel have no lighting layer in their stored mappings or settings [checked for
  `settings.json` and `detector/mappings`; not checked inside the DWGs].
* [inferred] So "a kind per fitting from its block name" cannot be the only reader. On a Revit export the fittings are
  loose circles, arcs and lines, and a fitting is a **cluster of primitives** (e.g. a circle with a cross), not an insert.
  The furniture reader works on INSERTs (`services/builder/walkthrough_builder/build/furniture.py`); a lights reader needs a
  second path: closed shapes and circles by size and layer, grouped by proximity, kind guessed from diameter and shape.
  This is the biggest unknown in the lights work and the reason I do not trust the 25 h row for fittings.
* The ceiling height exists per floor (`build/ceilings.py:32-34`: `ceilingHeight` else `min(3.0, wallHeight - plenum)`),
  and the plan's "hanging height per kind" would hang from that.

### 3.4 Max writer [checked]

* `services/builder/walkthrough_builder/out/maxscript.py`: one spline plus an Extrude (output Mesh) plus Smooth per part
  (`:11, 258`); "Collapse gives Editable Mesh, never Editable Poly" (`:11`): the owner's rule is kept. Furniture are Box
  primitives. Nothing here needs to change for the rule; a finish must not add Editable Poly, a Shell or a Poly Select.
* **Materials today** (`:200-209`): 7 plain Standard materials named `<PX> Wall`, `Glass`, `Rail`, `Single`, `Slab`,
  `Frame`, `Step`, plus one each for pane, balustrade, low, builtin, deck, post, tread, landing, ceiling when the model
  uses them (`:76-85, 704`). The `case kind` table maps `wall column lintel sill parapet` all to **`Wall`** (`:63-76,
  233-246`), so the 9 Nov wish "a colour per structure kind" cannot be a colour edit in Max: five kinds share one
  material. Layers are per floor and per kind (`Walls`, `Columns`, ... `:63-66`).
* `o.material = mt; o.wirecolor = mt.diffuse` per part (`:261-262`); ceilings: layer hidden after the build (`:718`).
* **The download is a transform of the stored script**, never a regeneration; the API does not import the builder
  (`services/api/walkthrough_api/max_edits.py:1-30`). The BE step edits furniture lines, material lines (recolours, step 5:
  "the material line's colour") and spinners with exact-once anchors, else `StoreError`. A looks edit fits that
  mechanism for **colours** (same material line). It does **not** fit **splitting** `Wall` into `Wall/Column/Lintel`, or
  **per-room** materials, because the script has no object per room and no per-room material id.
* The slab in the model is **one part per floor** (2 slab parts in the bank) and the ceiling is one mesh per floor
  (`core/build.ts:266-282`); in Max the ceiling is one object per part. So per-room floor and ceiling finishes in Max
  would be new geometry or Multi/Sub-Object material ids: both are a generator change plus a new stored script, not a
  text edit. [inferred; Multi/Sub-Object ids on an Extrude output is a 3ds Max behaviour I did not test, there is no
  Max here, [open] for the 3D team.]

### 3.5 Record, API, staff app, offline file [checked]

* The per-version record is `versions/<n>/overrides.json` (`contracts.ts:442-459`, format `walkthrough-overrides/1`):
  `heights`, `pieceEdits`, `kindEdits`, `addedKinds`, `addedBoxes`, `lastAdded`, `maxScenes`, `revision`, `updatedAt`.
  Every key is optional and absent when empty. It is written by one route, `PUT .../furniture-heights`
  (`routes/furniture.py:85-163`): If-Match on `revision`, 412 with a merge, `views.canonical_heights`,
  `furniture_edits.canonical`. Routes, `models.py` and `contracts.ts` are **frozen** except by a named step that owns
  the contract change (`CLAUDE.md` rules; `docs/contract-issues/BE0.md` header "The contracts are frozen again from
  the end of this step").
* The record is carried into a new version by `furniture_edits.carry` where `carry_overrides_from` is set
  (`docs/boxes/BE-DESIGN.md:302-313`). The viewer takes the record through `ViewerProject` (`contracts.ts:509-531`); the
  staff app builds it in `apps/web/src/lib/viewerProject.ts` and `heightsOutbox.ts`.
* Staff app files that a looks or finishes feature would touch: `components/ViewerHost.tsx` (events to the saver),
  `lib/useHeightsSaver.ts`, `lib/heightsOutbox.ts`, `lib/furnitureEdits.ts`, `pages/ProjectVersionPage.tsx`,
  `components/DownloadsMenu.tsx`. A Library page and a Finishes step would be new routes under `router.tsx`.
* Offline file: built on download from `dist/offline-template/viewer-template.html` plus a payload of the version's
  `model`, `stages`, `pictures` and **`overrides.json`** (`services/api/walkthrough_api/offline.py:9, 85-92, 116-146`).
  Sizes on disk (12 Nov, before box editing, so they are stale): template 795,305 bytes; per-version files 0.99 MB
  (suite layout), 1.07 MB (suite), 1.23 MB (test-bank), 1.32-1.39 MB (bank), 1.49 MB (house), 2.53 MB (hotel, with its
  pictures). `STATUS.md:12-14`: the template must be rebuilt (`npm run build:offline:template`) after a viewer change;
  Downloads refuses the offline file until it is.
  [inferred] A looks edit adds a few hundred bytes. A **texture library** is the real weight: each 1k JPEG is roughly
  100-400 KB as base64, so ten finishes in one file are +1 to +4 MB and the offline file stops being 1-2 MB. A single
  HTML with 3 to 6 small tiled textures (512 px, 30-60 KB each) is the realistic default for the offline file. [open]

---------------------------------------------------------------------------------------------------------------------
## 4. A. Wall looks (9 Nov row): colour per structure kind

| Layer | What it needs | Notes |
|---|---|---|
| Model | Nothing new. The kinds are `PartKind`s already. | The plan's seven names (walls, glass, columns, lintels, slabs, railings, stairs) are 7 groups over 21 `PartKind`s: stairs = `step tread landing` (+`single`?); railings = `railing balustrade`; glass = `glass pane`. A fixed table is needed [open: sill, parapet, low, builtin, deck, post, mullion, ceiling: which legend row?]. |
| Record | A new optional key in `overrides.json`, e.g. `looks: { <group or PartKind>: '#rrggbb' }`, beside `kindEdits` (same shape: `{colour}` per key, lowercase, magenta refused as in `furniture_edits.colour_ok`, `furniture_edits.py:168`). Carry: by key, always carried (a kind is stable across versions, unlike a piece). | Alternative: write into `presentation.partStyles` at save. Not recommended: the presentation is regenerated by each build (`out/presentation.py`) and is not a per-edit record; staff edits would be lost on rebuild unless carried anyway. [inferred] |
| Contract | `HeightOverridesFile`, `ViewerProject`, `models.py`, the schema: one optional key each; the generated client; `furniture-heights` PUT or a new route. The PUT is named for heights and furniture and already holds six members; a second PUT for looks (`putLooks`, same If-Match revision) is cleaner but is a new route in a frozen set (`test_openapi.py` lists operations). | Contract change by a named scaffold step, as BE0 did. |
| Viewer | Apply colours: in `core/build.ts` resolve `partStyles` with the record over it; give `column`, `lintel` (and the kinds that differ) their own `mesh` names so they are not merged into `solid` (`build.ts:161-190`). A **live recolour** (no rebuild of geometry) is also possible: keep the material per group and set `material.color` [inferred; the replay and `core/heights.ts` rebuild parts on height change, so check what a legend change triggers]. A structure legend panel with swatch + picker: reuse `PALETTE` and `kind-palette` from `furniture/legend.ts`. The panel slot `legend` exists. The staff-only switch is `editBoxes` (rename: it is the box editing's name; a second flag or a rename is [open]). | Glass colour interacts with opacity 0.3 and the **Glass** tick (`toggleObjects.glass`, `build.ts:225`); a colour edit must not touch `opacity`. The replay (`replay/objects.ts`, `replay/apply.ts:141-146`) uses its own fill materials with fixed alpha: the replay is unchanged (looks apply to the finished model). |
| API | Validate keys and colours; store; offline gets the record automatically (it already embeds `overrides.json`, `offline.py:85-92`). | |
| Staff app | A section in the version page next to the furniture legend; a saver like `useHeightsSaver` or the same one carrying one more member (outbox shape in `heightsOutbox.ts` would grow). | |
| Max | **Colours:** edit the material line per material (as BE's step 5 does for furniture colours). **Per kind:** `wall/column/lintel/sill/parapet` share `Wall`; to give `column` its own colour the stored script needs a new `Column` material and the `case` line `#column: #("Columns","Wall")` changed to `"Column"`. Both are exact-once anchors in the stored text (`maxscript.py:233-246`, `:200-209`); the extra materials come from `EXTRAMATS` (`:704`). It stays a text edit if the anchors are found once, else `StoreError`. | The "materials named after the finishes" part belongs to B, below. |

[inferred] Cost: small. This is the one piece that can be built and shown first with no library, no UVs and no rooms.

---------------------------------------------------------------------------------------------------------------------
## 5. B. Finishes: floors, walls, ceilings by room name; a face of a wall

### 5.1 What a "finish" is

The plan says a material from a **Library** ("woods, stones, tiles, paints, glass, metals", shared by every project) with a
**name** (the name goes into Max, and later a client's click). Minimal definition [inferred, for the owner to confirm]:
`{ id, name, colour, roughness, metalness, optional texture (tileable image, real size in metres) }`. A flat-colour
finish needs no texture and no UVs; a textured one needs both. The library's first version could be **colour-only**
with texture as the second step. [open: owner's call; the plan says "materials ... woods, stones, tiles" which are
visibly textures.]

### 5.2 Model

* Rooms: `spaces[]` (3.2) give a floor outline, area, name per room. **Floors and ceilings per room** need nothing new in
  the model: draw each room's outline as its own thin mesh over the plate, as `core/pictures.ts` does for the plan
  picture (polygonOffset -2). `Space.ceiling` (false: open to the sky) says which rooms get a ceiling finish.
* **Walls per room**: a wall piece is a single polygon shared by the rooms on its two sides (`Part.o/h`, `contracts.ts:62-78`).
  [inferred] The wall face of a room is the **edge of the space outline** that runs along a wall (`docs/rooms/DESIGN.md:
  531` "at least half of its edge runs along structure"). A wall finish is then a thin vertical strip along each edge of
  `space.o`/`h`, from the floor to the ceiling or wall height, set 1-2 mm off the face, cut at the openings (door and
  window gaps: `model.openings` have x, y, normal, width). That keeps "walls keep their geometry" (9 Nov, point 3) and
  needs no change to the builder's parts. Costs: one strip mesh per space edge run, so about the number of rooms times
  4-8 draws, which is small; the cut at openings and the glass walls (a glass face should not take a paint) are the hard
  details.
* **A single wall face** (feature wall) needs a **stable face id**. Parts have no id (`Part` has no `id`,
  `contracts.ts:62-78`); a face could be named by `(space id, edge index)` or by a point and a normal in the drawing
  frame (as the openings do: `Opening.x, y, nx, ny`). A pick by ray on the strip mesh would give the space and the edge.
  Carry across drawing revisions: match by point+normal within a tolerance (as `piece_edits.carry_into` matches boxes by
  place). [inferred; the carry rule is a design decision, [open].]
* Default by room name: a table `name pattern -> finish` (case-insensitive, "TOILET", "BATH", "BED", "KITCHEN",
  "LIFT HALL", Thai names fall to the default). Stored in the project record (editable) and seeded from a company default
  table in the library. 29 spaces in test-bank, 13 named: most rooms will be "default" at first.

### 5.3 Record

New optional keys in `overrides.json`, each absent when empty, in the BE pattern (`HeightOverridesFile`,
`contracts.ts:442-459`):

* `finishes`: `{ <space id or name key>: { floor?: finishId, walls?: finishId, ceiling?: finishId } }`
* `faceFinishes`: `[ { floor, space?, x, y, nx, ny, finish } ]` (a face by point and normal)
* `nameRules`: the name-to-finish table of this project, or only differences from the company's.
* The library itself is **not** in the version record: it is company-wide ("shared by every project", `:217`). The record
  stores finish **ids** plus, [inferred], a snapshot of the finish's name and colour so that an old version and its
  offline file never change when the library is edited (the same reason `kindEdits` stores the label). **Storage of
  the library** (a folder under `app/data/library/`, a new store method, two routes) is new infrastructure; it is the
  same store the furniture models need (another mapper's batch), so decide it once.

### 5.4 API, staff app

* API: `GET/PUT` for the library (list, add a finish, rename, a texture upload with a size cap and a type check; the
  upload route pattern is `routes/uploads.py`), and the record's keys on the version (a `putFinishes` or the one PUT).
  Names from staff and drawings are untrusted text: textContent only (`CLAUDE.md` rule); a finish name must be
  `ascii_name`-able for Max (`max_edits.ascii_name`, `:46-50`).
* Staff app: a **Library** page (new route), a **Finishes** step on the version page: list of rooms with three pickers
  (floor, walls, ceiling), a "set all like this room" button, a click-in-3D to pick a room or a wall face, and the
  default-by-name explained in one line. The Layers step's `<select>` with help (`build/LayersStep.tsx`) and the Check
  step's rooms panel (`build/RoomsPanels.tsx`, `roomsFixes.ts`) are the nearest patterns.
* The pick: the furniture module's picking (`furniture/pick.ts`, `select.ts`) is the pattern for a ray pick; the
  room/wall pick is new.

### 5.5 Viewer

* Needs **UVs and a texture loader** for textured finishes (the viewer has neither: 3.1). [inferred] Use **world-space
  planar (triplanar-light) UVs** computed per strip (floor: x,y; wall: along-edge, up) at the finish's real size, so
  tiling is right with no change to the builder.
* Texture cost per finish: loaded once, 512-1024 px, `anisotropy`, `RepeatWrapping`, disposed with the `Disposer`
  (`core/disposer.ts` is a scaffold file; its use is `ctx.disposer.track`, as `furniture/boxes.ts:35`). The leak
  spec (`tests/e2e/leak.spec.ts`) must still pass.
* Walk collision and the BVH use the part meshes, not the strips; the strips must be non-colliders and invisible to
  rays (as the plan picture is) [inferred, check against `core/bvh.ts` and `modes/probe.ts`].
* Visibility ticks: floor finish and ceiling finish follow the **Plates** and **Ceilings** ticks
  (`core/visibility.ts`); wall strips follow the wall height changes of Build settings (`core/heights.ts`: wall parts
  scale; strips would have to be rebuilt or scaled the same way [open, the part most likely to be missed]).

### 5.6 Max

* "The Max script names its materials after the finishes" (9 Nov row). Three ways, in rising cost:
  1. **Name only, per kind**: rename `<PX> Wall` etc. to the finish names chosen per kind (text edit of the 7-14
     material lines and the `case` lines). Cheap; honest for A and for a project that sets finishes per kind.
  2. **Per-room materials on the existing objects**: not possible without splitting objects (3.4).
  3. **Per-room objects**: the generator writes the slab and ceiling per space and a room-face object per edge run
     (a new part kind: a spline + Extrude of 5-10 mm, live mesh, never Editable Poly: the owner's rule, `maxscript.py:11`),
     each with its finish's material. A new **stored script** (generator change, golden bytes change: the bank script is
     byte-checked, `maxscript.py:19-20, 37`), not a download edit.
  [inferred] Recommend 1 now and 3 only if the 3D team says they will use the room finishes in Max. [open: ask them.]
* The two V-Ray / Corona sentences of the plan ("swap in their own V-Ray or Corona materials by name") need only names
  to be stable and unique per project: `<PX> <finish name>`; a duplicate name is a problem in Max (two materials with
  one name, `__PX___mat` looks up by name, `maxscript.py:196-199`), so the name must be made unique by the writer.

### 5.7 Hours (my reading of effort, hands-on, not agent time)

| Part | Hours | Why |
|---|---|---|
| Library store, routes, Library page (colour-only) | 14-22 | new store area, upload later |
| Texture support (loader, UVs, size cap, offline cost) | 10-18 | not in viewer; offline weight |
| Room strips: floor, ceiling, wall faces cut at openings, ticks, height changes | 22-38 | the hard part |
| Face pick and single-face override and carry | 10-18 | needs a face id rule |
| Record, contract, API, saver, carry | 10-16 | the BE pattern, three keys |
| Finishes step and Library UI | 16-28 | |
| Max: names per kind, text edit | 6-10 | per kind only |
| Rooms rebuild for old projects (not code) | owner time | 5 projects have no spaces |
| **Total (B)** | **~90-150 h** | against the plan's finishes share of "~25 h" and wall looks "~6 h": the plan's row is not enough for B as written; it fits only the colour-only, per-kind version |

[inferred] The plan's ~25 h covered "light fittings, the sun, the piece / family / kind choice and the budget meter"
(`:408`), not the room finishes: "The library, the import, the slimming and the materials were already in Phase 1".
Section 5's hours rows do not hold a number for the **Finishes** step on its own. This is the open row the brief names.

---------------------------------------------------------------------------------------------------------------------
## 6. C. Lights: sun, day/night, fittings

### 6.1 Sun, time of day, day/night

* Today: fixed directional light, no north, no place. [checked] The model has no north angle or latitude
  (grep for `north`, `compass`, `latitude` in `contracts.ts`, the schema and `models.py`: none). "A compass arrow" needs a
  **north direction per project**: a default (plan up = north) with a staff-set angle, stored in the record (`sun:
  { azimuth, hour, night }`, or `north` in project settings). [inferred]
* Viewer: set the `DirectionalLight` position from azimuth and elevation; day/night changes the sky colour
  (`scene.background`), the hemisphere intensity and the sun's intensity; one extra directional or none. Cost is tiny.
  A **time of day** with a real sun path needs latitude and date; the plan says "direction and time of day", so a simple
  rule (azimuth from the hour, a fixed elevation curve) is enough [open: owner].
* **Shadows**: the plan says "soft shadows in corners and under furniture" (`:223`) and the technology table lists SSAO
  and contact shadows on desktop (`:332`). The app has none (3.1). A shadow-casting sun over a merged building needs the
  shadow camera fitted to the model, a map size and a budget; on the test laptop (Intel i7-1255U, MX570) software
  WebGL in the tests runs at 10-20 fps (`CLAUDE.md` rule on timed checks), so a **timed** frame-rate check of shadows
  is unreliable here [checked: rule text]. [inferred] Offer shadows as a tick, off by default; decide with a real laptop.
* Interactions: ceilings. In Walk the ceiling mesh shows and `DoubleSide` walls and a sun through a ceiling mean a lit
  room looks dark at noon (the ceiling blocks the sun only if shadows are on; without shadows it makes no difference,
  and a hemisphere light lights everything alike). So without shadows **day/night is only a colour and intensity change**.
* Staff or client? 3 Nov says staff set it; a client's saved view should carry it [inferred, belongs to the saved-views
  mapper].
* Record: `sun` member. Offline gets it with `overrides.json`. API: one more optional key. Staff app: a small panel with
  a compass dial, an hour slider and a Day/Night switch.

### 6.2 Light fittings

* **Reading** (builder): `light` role layers currently go to `other`. A reader is needed (see 3.3): INSERT blocks where
  they exist (kind from block name, like furniture), closed shapes and circles where they do not. Output: a
  `lights[]` array in the model with `{id, floor, kind, x, y, w, d?, layer, handle?, block?}`, a `lightKinds[]` table
  `{key, label, hang (m below ceiling or above floor), colour, count}`, in the furniture pattern
  (`FurnitureKind`, `FurniturePiece`, `contracts.ts:155-162`). That is a model-format change (schema and `contracts.ts`
  v2 additions are "optional things only", `contracts.ts:21-23`); the builder's `light` role then becomes a built role,
  and the detector's mapping (`ignore`) stays.
* **Kinds**: the plan names bulbs, pendants, chandeliers, wall lights. From a Revit export with no block names they are
  guessable only by drawn size and shape (a ~0.1 m circle: downlight; a larger circle with cross: pendant or panel; a
  long rectangle: strip). Plan the kinds as **staff-assignable like furniture kinds** (a kind per fitting from the
  drawing where it can be read, "Unknown light" otherwise, with a rename/recolour/move to another kind in the legend).
  The box-editing pattern (BE, `kindEdits`, `pieceEdits`) then gives the legend and the record for free, in principle: the
  `pieceEdits` map and the `kindEdits` map are keyed by furniture ids today; lights would need their own maps
  (`lightEdits`) or a general id space [open design choice].
* **Hanging height per kind**: a number per kind in mm, typed in the legend (the furniture legend's height box is the
  pattern: `furniture/legend.ts:1-14`, `HeightMap`). Saved in `heights` if the keys do not clash with furniture keys, else
  a second map. Default from the ceiling height (`build/ceilings.py:32-34`).
* **Glow**: an emissive small mesh per fitting (instanced or merged), cheap; no light needed. Day: dim; night: bright.
* **The nearest few light the room**: three.js real lights are limited by the shader. [inferred] Keep a fixed pool of N
  `PointLight`s (3-6) created once with intensity 0 and move them each frame to the N fittings nearest the camera (cost:
  every `MeshStandardMaterial` pays for N lights always; adding or removing lights at run time forces a shader
  recompile and a visible hitch, so a fixed pool is the usual way). `PointLight` with `castShadow` off. Fine on desktop
  tiers; the budget meter (plan: "a budget meter in the staff app warns before a project gets slow") needs a number for
  the light cost too [open].
* **Ghost / Orbit**: lights follow the viewer in Walk; in Orbit the camera is far, so "nearest" is not meaningful:
  light the fittings nearest the orbit target, or show glow only in Orbit [open].
* **Models for fittings** ("a model from the library"): depends on the furniture-model batch (the GLB loader and the
  library). Until then, a fitting is a glowing sphere/box; do **not** build a second library.

### 6.3 Record, API, staff app, Max, offline for lights

| Layer | Needs |
|---|---|
| Model | `lights[]`, `lightKinds[]` (builder reader, schema, `contracts.ts`, `parse.ts`, `upgrade.ts` for older models: absent means none). A model without them stays valid (v2 rule, `contracts.ts:21-23`). |
| Record | `sun`; light kind edits (rename, colour, hang height), light piece edits (move to another kind, delete, add by hand?); carried like furniture (matching by position and layer). Reuse `furniture_edits.carry` only if the id space is shared. |
| API | the keys above, validated; `lights` in the version counts (`VersionCounts`, `contracts.ts:340`) and in the list downloads (a "lights.csv" like `furniture_csv.py`) [open]. |
| Staff app | a **Lights** legend (kind rows: show tick, colour, hang height, count) next to the furniture legend; a **Sun** panel; both on the version page. |
| Offline | the same record; the lights code adds some KB to the template; the template is rebuilt by the owner (`STATUS.md:12-14`). |
| Max | **Light fittings as Max objects** are not in the plan (the plan lists the script's contents in `:197`: walls, slabs, layers, cameras). [inferred] Optional: a `Lights` layer per floor with a small sphere or a Free Light helper (Standard light, off by default) at each fitting, named by kind and floor, live (no Editable Poly). The 3D team will light with V-Ray/Corona by hand; a position marker is the useful part. Sun/day-night: Max script could set a Daylight system, not in the plan [open]. |

### 6.4 Hours

| Part | Hours | Note |
|---|---|---|
| Sun, north, hour, day/night, panel, record, API | 12-20 | small |
| Lights reader (blocks and loose geometry), model, schema, parse, upgrade | 24-45 | the unknown |
| Lights legend with kinds and hang heights, edits, carry | 16-28 | BE-pattern |
| Glow, nearest-N pool, budget meter | 14-24 | |
| Max markers | 6-12 | optional |
| **Total (C)** | **~70-130 h** | plan: ~25 h for "the light fittings, the sun, the piece/family/kind choice and the budget meter" (`:408`) |

---------------------------------------------------------------------------------------------------------------------
## 7. Where the plan and the code disagree (checked)

| # | Plan text | Evidence | Consequence |
|---|---|---|---|
| 1 | "a kind per fitting from its block name" (`:225`) | The only stored lighting layer has 0 inserts and 253 loose primitives | A second reader (geometry clusters) is part of the lights work, not an extra |
| 2 | "soft shadows in corners and under furniture" automatic (`:223`) | No shadows or SSAO in the viewer (`core/context.ts:230-233`) | Either dropped to "light and sun" or costed separately |
| 3 | "materials by rule from the room's name" (`:218`) | 5 of 7 stored projects have no `spaces[]`; names are drawn text, some misspelt | Needs rebuild and a staff-editable name table |
| 4 | "The Max script keeps plain materials" (`:219`) and "names its materials after the finishes" (`:220`) | Both are in the same section, 9 Nov overrode 3 Nov | Treat 9 Nov as current; say so in the plan |
| 5 | "a finish per wall face" (`:127`) | Wall parts have no face identity and are shared by two rooms (`contracts.ts:62-78`) | Faces come from space-outline edges, not from parts (5.2); the Max side has no object for a face |
| 6 | "colour per structure kind ... used by the Max script" (`:127`) | In Max, five kinds share the `Wall` material (`maxscript.py:233-246`) | A new material per kind in the stored script text edit; goldens unaffected only if the edit is in the download transform, not in the generator |
| 7 | Phase 1 hours "~25 h materials and lighting" and "~6 h wall looks" (`:387, 408, 412`) | Section 5.7 and 6.4 above | the rows cover about a third of the work as I read it; owner to decide the scope below |
| 8 | "finish name on click" Phase 3 (`:193, 218`) | no pick on surfaces exists yet; the Finishes step needs a surface pick anyway | If the pick is built for staff, the client click is nearly free: move it forward or leave it, owner's call |

---------------------------------------------------------------------------------------------------------------------
## 8. Suggested order and cut line (for the designer)

A cheap, useful first slice and a clear cut line, in the order I would build them:

1. **Looks per kind (A)**: ~8-14 h. Colour record, legend with palette, offline and Max (colours only, plus one material
   per kind). No library, no UV, no rooms. Delivers the 9 Nov point (1) fully.
2. **Sun and day/night (C-1)**: ~12-20 h. Needs only a `sun` member and a panel. Delivers "the building looks different
   at night" early.
3. **Finishes, colour-only, per room (B-light)**: floors and ceilings per room first (outline meshes; `spaces[]` exist in new
   builds); then walls per room (strips); the Library with colour finishes and names; Max names per kind. About 55-85 h.
   Textures, single face and room objects in Max are the **second step** of B (the rest of 5.7).
4. **Light fittings (C-2)**: reader and kinds, glow, nearest pool, hang heights; after the furniture-model batch so the
   library and loader exist. About 55-100 h, the least certain.

Dependencies on the other mappers' batches [inferred]: the **material library store and texture loader** are shared with
the furniture-model library; the **GLB loader** and **model slimming** are not needed for A, B-light or C-1; **saved views**
should carry the sun and the Finishes toggle if the owner wants them (a saved view of a night scene); **presentation mode**
needs the Lights/Sun panel to hide with the rest of the panel. The layered-PDF tier (Tier 2, `walkthrough_app_plan.md:145,
469`) affects this batch only in that a PDF has no layer for lights or room names beyond what its layers carry: nothing
to do here.

---------------------------------------------------------------------------------------------------------------------
## 9. Questions for the owner (short, each with a default so work can go on)

1. **Colour-only first, textures later?** Default: yes (cheaper, offline stays small).
2. **Room finishes in Max**: names per kind only (cheap) or one object per room face (new stored script)? Default: per
   kind only; ask the 3D team.
3. **Which of the 21 part kinds are in the seven legend rows** (sill, parapet, mullion, low, builtin, deck, post)? Default:
   with their nearest (sill and parapet with walls, mullion with glass, the rest with "Other").
4. **Shadows**: required for Phase 1 or a later tick? Default: later tick, off.
5. **North**: plan up = north unless staff set an angle. Default: yes.
6. **Old projects**: rebuild them on the new rules to get rooms, or leave them with per-kind looks only? The hotel cannot
   be rebuilt (no CAD). Default: rebuild the CAD ones when a finish is first needed.
7. **Lights in Max**: markers on a `Lights` layer, yes or no? Default: yes, a small step at the end.

---------------------------------------------------------------------------------------------------------------------
## 10. What I did not check

* I did not open any DWG (only the app's stored readings and mappings), so whether the bank, the house or the other
  suites have a lighting layer with blocks is unknown.
* I did not run the viewer or measure frame rates; every cost of shadows, N point lights and textures is inferred.
* I did not test whether wall meshes keep UVs through `mergeAll` and `toCreasedNormals`, or whether a legend colour change
  can recolour live (`core/heights.ts` and `core/visibility.ts` were not read in full).
* I did not read `furniture_edits.carry`, `piece_edits.carry_into`, `apps/web/src/lib/*` or the web app tests; the carry
  and saver notes rest on `BE-DESIGN.md` and file headers.
* The offline sizes are from 12 Nov files and are stale (template and files are rebuilt by the owner).
* Hours are my estimates of hands-on effort in the plan's terms, not agent time, and carry wide error.
