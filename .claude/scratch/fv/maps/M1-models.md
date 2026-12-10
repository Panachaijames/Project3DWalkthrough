# M1: real furniture models in place of the boxes (map for the designer)

Scope: plan section 2.5 and the 3 Nov row, next action 11, the furniture_test/ results, and what the app has today. Paths are
under `C:/Users/DWP2/Desktop/Project walkthrough` (PROJECT); `app/` is PROJECT/app. Nothing was run, started or changed; this
is reading only. **[checked]** = I read the line or file named. **[inferred]** = my reading of how things would fit; no test
behind it.

## 1. The short answer

1. The app has **no model code at all** today. No GLTFLoader import, no library, no model upload route, no model field in any
   contract. [checked: grep of `app/packages/viewer/src`, `app/apps/web/src`, `app/services/api/walkthrough_api` for
   gltf/glb/library found only the staff app's unrelated "library" words in `build/LayersStep.tsx` and `upload/upload.ts`]
2. Everything a model swap needs from the drawing is **already built and stored** except two things: the stored placement file
   (`source/pieces.json`) is never served to the viewer, and the bank's seeded versions do not have one.
3. The decisions that need the owner are the contract changes (frozen files, section 9) and four design choices (section 10).
4. The 3D team has sent **9 GLB files in total, all on 3 Nov**: `Chair.glb` and the 8 files in `banquet/`. Nothing since.
   Next action 11 (10 - 20 models exported to the rule, plus where their model folder lives) is still open.

## 2. What the 3D team sent so far [checked]

| File | Size | Triangles | Notes (from `furniture_test/bank_furnished/analysis.md` and `FEEDBACK_FOR_3D_TEAM.md`) |
|---|---:|---:|---|
| `Chair.glb` (PROJECT root, 3 Nov 10:57) | 1.84 MB | 41,921 | one chair of a round-table set; 3 black `fallback Material`; no UVs; 26 m from origin, turned 60 deg, 0.38 scale (`furniture_test/README.md`, "The chair") |
| `banquet/` 8 files, 3 Nov 15:08, 9.2 MB with their logs | | | banquet 4,720; monitor 15,290; side table 1,564; sofa 2,223; stool 2,680; visitor chair02 6,084; working table 104; **visitor chair01 241,326 (8.1 MB, 94 % of all)** |

What they got right: real size (within a few mm), clean meshes, every export succeeded.
What they did not: all 23 materials black, no UVs, no textures; scale left on objects (6.406, 304.8 for a Revit family in
feet, 2.258, mirrored leg -1); pivot 1.8 m off for the working table; 3 of 8 files not standing on their own piece; banquet is one
3 m bench where the drawing has four 1 m modules; names are generic (`sofa`, `stool`), not the CAD family.
The 3D team's feedback note (`bank_furnished/FEEDBACK_FOR_3D_TEAM.md`, 48 lines) asks them to convert materials to Physical
Material, keep UVW, one family per file named exactly after the family, **insertion point at 0,0,0, front to -Y, base at z = 0,
no turn, no scale, no mirror**, and "send one file first". [checked] Whether they have answered is not in the repo [not
found: no file newer than 3 Nov among GLBs; `find . -iname "*.glb"` lists only these 9 plus our own slimmed copies in
`furniture_test/bank_furnished/slim/`].

**Still wanted (action 11, plan line 566):** 10 - 20 real models exported to the section 2.5 rule; where their model folder lives
(the same folder a Max box-swap script would need); one first file with working materials and UVs; the answers to "which family
is the side table and the stool". The ask for the bank's 54 families went out as `furniture_test/FOR_3D_TEAM.md` (22 lines) and
`furniture_test/bank_families_for_3d_team.csv` (54 rows: file name to use, family, kind, count, box size, height). **No Max
box-swap script exists** [checked: `find` found only `furniture/furniture_max.py`, the box generator; its user properties
`_family`, `_block`, `_layer`, `_handle`, `_furnId` at `furniture/furniture_max.py:194-201` are what such a script would read].

## 3. What a box carries, and what a model needs

### 3.1 What the model.json piece has today (`app/docs/contracts.ts:159-162`, `FurniturePiece`) [checked]

`id`, `floor`, `kind`, `family`, `block`, `layer`, `handle`, `x`, `y`, `w`, `d`, `rot`, `on`, `approach`, `n`, `note`.
Plus the derived view's `removed`, `name`, `added` ('app'|'max'), `placed`, `follows`, `copyOf` (`contracts.ts:1157-1158`).
Height is the kind's (`FurnitureKind.height`, `base`), not the piece's.

### 3.2 What a model needs and where each comes from

| Need | In model.json today? | Where it really is | Gap |
|---|---|---|---|
| Place (x, y) | yes, but the **box centre**, not the block's insertion point | `pieces.json` `ins` = the INSERT point in the drawing frame (model x + `offset`) [checked on test2: L1-tv-001 ins 160.9835 = model x -1.833 + offset 162.817] | model must be placed at `ins`, not the box centre (`furniture_test/bank_furnished/README.md`, "Place by the block's insertion point") |
| Turn | `rot`, folded into 0 - 180 deg: cannot tell front from back | `pieces.json` `rot`: the INSERT's world turn, full circle (`upload-contracts.ts:788-798`) | box turn was wrong for 3 of the 5 bank models that could be checked (README, "Which way the furniture faces"); must use block turn |
| Mirror | no | `pieces.json` `insertMirrored` (sx * sy < 0 on the INSERT; **always false in a Revit export**) and `drawnVariant` ('same','mirrorX','mirrorY','turned180',null) | see 3.3 |
| Size | `w`, `d` (CAD outline), height from kind | model's own size | fit check only (3 mm / 2 % rule in plan 2.5) |
| Kind | `kind` (can be edited by staff: `PieceEdit.kind`) | | choice by kind uses the **derived** kind (after staff edits) |
| Family | `family` (the CAD family, Revit `-<digits>-<view>` suffix dropped: `walkthrough_builder/names.py:32-38`) | | library key (section 5.2) |
| Block, handle | `block`, `handle` | `handle` is the DXF handle: 73 of 92 test2 pieces have one; bank 174 of 185 | handle only needed to find the INSERT: it is already read into `pieces.json` |
| Piece id | `id` '<floor>-<kind at build>-<n>'; keeps the old kind part if re-kinded (`contracts.ts:403-405`) | | a per-piece choice keys on the id inside one version, on the fingerprint across versions |

`pieces.json` row = `id, floor, source, key, block, family, elementId, ins, rot, sx, sy, insertMirrored, drawnVariant, boxRot`.
Built at `app/services/builder/walkthrough_builder/build/furniture.py:272-292`; the mirror comparison at `:347-390` (a port of
`furniture_test/bank_furnished/scripts/block_variants.py`). Contract: `app/docs/upload/upload-contracts.ts:778-805`; design:
`app/docs/upload/DESIGN.md` section 11.7 (lines 1070-1082). The contract's own comment says it is "kept for placing real models
later ... Not read by the viewer". [checked]

### 3.3 Facts about those placement fields that affect the design

- [checked, test2 v1] 92 rows: `drawnVariant` same 49, mirrorY 13, **null 30**; 19 rows have no INSERT (loose lines: `key` null).
  So a piece can have no placement at all (loose lines, added boxes, hand-added boxes, Max-added boxes). Those must fall back to
  the box centre and box turn, or stay a box. [inferred: the fallback rule is mine; the plan does not say]
- [checked in code] `drawnVariant` is **relative to the family's first piece** in the family's group order
  (`furniture.py:348-390`: group 0 is 'same', the others are compared with it). It is not an absolute left/right. The 3D team's
  rule is "model matches its CAD block at 0,0,0". If a family has both variants, **which block the model was drawn on is a
  fact somebody has to record** (the library entry needs "mirror reference = this piece / this variant") or half the copies are
  mirrored wrongly. [inferred: the plan and the 3 Nov feedback do not name this case; in the bank 9 of 19 mollie chairs are
  the mirrored variant, so it is real]
- [checked] 26 pieces in 9 bank families are Revit-flipped; the bank prototype handled them by comparing drawings
  (`bank_furnished/README.md`, "Revit's flips").
- A mirrored placement means a negative-scale matrix: three.js flips the winding automatically for a mesh with a negative
  determinant, so no triangle surgery is needed in the viewer. [inferred from three.js behaviour, not tested here]
  `slim_models.mjs` turned triangles round when baking a mirrored part (its header, line 9) because it bakes into one frame;
  the live viewer would not bake.
- [checked] `pieces.json` is under `versions/<n>/source/`, which the API **never serves** (`docs/upload/DESIGN.md:239`).
- [checked] The seeded bank versions (`app/data/projects/bank-sampeng/versions/1` and `/2`) have **no** `pieces.json`
  (their `source/` holds `README.md, bank_project.json, bank_summary.json`); only versions built through the upload route
  have it (test2 v1 does). The bank's DWGs are in `bank-sampeng/sources/*/original.dwg`, so it could be rebuilt. The prototype's
  own `furniture_test/bank_furnished/placements.json` (72 KB) holds the bank's placements from the 3 Nov test. [inferred: either
  rebuild the bank through the app, or import that file; the plan does not choose]
- Added boxes (`addedBoxes`, `by:'app'|'max'`) carry `family` only when copied in Max (`contracts.ts:411-413`). A box drawn by
  hand has no family: only a kind choice or a piece choice can give it a model. [checked: AddedBox shape]

## 4. What the viewer has today, and where a model would plug in

### 4.1 How a piece becomes a mesh [checked]

- `app/packages/viewer/src/furniture/boxes.ts:51-63` `makeBox`: one `Mesh` of a shared unit box per piece, named
  `furn:<kind>:<id>`, in its floor's group and `late` list; `userData` has id, kind, family, floor, size.
- `boxes.ts:66-74` `placeBox`: position `(e.x, modelLevel + z0, -e.y)`, `rotation.y = rot`, scale `(w, kind height, d)`. This is
  the box centre; no insertion point, no mirror.
- `boxes.ts:33-39` `makeKindLook`: two materials per **kind** (face, edge), shared by every box of the kind.
- `furniture/index.ts:113-134` first build; `:164-168` `placeAll`; `:170-200` `applyView` (edits applied to boxes; an added
  box appears). Everything reads the derived piece `e` from `effective.ts` (`EffectivePiece`), so a model swap should read `e` too.
- The viewer has no loader and no async work in the furniture module today. [checked: no `await`/Promise in `furniture/*.ts`
  by the files read; I did not grep every line]

### 4.2 Constraints that a model swap must respect (all [checked] unless marked)

1. **Walk collides only with `visible` meshes.** `modes/walk.ts:100` `visibleColliders = f.colliders.filter(m => m.visible)` and
   `:292`. And `boxes.ts:117-125` `syncKind` sets `mesh.visible = k.visible` and keeps the box in `colliders` only while it
   stops. So the plan's "Walk still stops at the piece's box" cannot be done by hiding the box mesh (`visible = false` removes
   the collider). The box has to stay `visible` and be made see-through some other way (its own invisible material, `colorWrite`
   off, or a model child drawn over it). The 3 Nov prototype hid boxes and they still stopped you
   (`bank_furnished/README.md`, "Boxes"), but that page's walker is the prototype's, not this one. [inferred: the fix]
2. **Pick, hover and select use the box**: `furniture/pick.ts:43-56` (`showing` walks parents' `visible`; occluders are the
   non-furniture meshes with a visible, opaque material). If the model is a child of the box mesh, the click still lands on the
   box and a pick of a model mesh must be mapped to its piece. [inferred: simplest is to keep picking on the box only]
3. **The build replay fades whatever is under a `late` object.** `replay/apply.ts:29-38` `recordLate` and `:60-71` `fadeLate`
   traverse every node, record each material's opacity and set `n.visible`, `opacity`, `transparent`. A model that is a child of
   the box mesh is faded with it; a model with its own materials is recorded by the same traverse. Shared materials across many
   copies are fine (WeakMap by node, but `mats.forEach` writes opacity into the **shared** material for every node: the
   current code already shares one face material per kind, so this works the same way). [inferred: not tested with textured
   PBR materials, where transparency changes can need `needsUpdate`; `setTransparent` is used, which looks designed for it]
4. **The dispose self-check**: `core/context.ts:187` reads `renderer.info.memory` after dispose and warns if geometries or
   textures are left; `ctx.disposer.track(...)` is how the box kit and kind materials avoid it (`boxes.ts:27-28`, `35`). Every
   model geometry, material and texture must be tracked once per family, not once per piece. The mount/unmount leak test already
   exists (plan Phase 1 row).
5. **Kind colour edits** repaint the kind's two materials in place (`paintKind`, `boxes.ts:42-45`). A model keeps its own
   materials; the legend's colour then only drives boxes. A kind switch on a model piece (`setKindOf`, `:77-88`) must not swap a
   model's material. [inferred]
6. **Heights.** A staff-typed kind height scales the box (`placeBox`, `mesh.scale.y`). Models have their own size; the height
   field should not scale a model (stretching a chair is wrong) but may still decide the collider height and what stands on top
   (`undersideOf`, `index.ts:168`). [inferred; the plan does not say how a typed height and a model interact]
7. **Mirror and turn in the placement**: a model needs a matrix `T(ins) * Ry(blockRot) * S(mirror)`, then a per-model offset
   (the model file's own origin is the insertion point by the export rule). The box needs no change.
8. **Async**: GLB parsing is async (`GLTFLoader.parseAsync`, used in `furniture_test/chair_load.js:13`); the viewer's create
   path is synchronous and the offline entry mounts straight away (`offline/entry.ts`). Boxes must show first, models swap in
   when ready, and a disposed viewer must ignore late results (the disposer already handles late `track`: `core/disposer.ts` top
   comment, "After dispose(), a late registration is undone at once"). [checked comment; inferred use]

### 4.3 The legend and the card

The legend is the viewer's, built from kinds (`furniture/legend.ts`, 314 lines) and the select card (`furniture/card.ts`,
188 lines; `select.ts`, 647 lines) is where "this piece / several / family / kind" would live. Staff select by click,
shift-click and frame already (`select.ts`, step BE). [checked: file list and BE design; I did not read all of `select.ts`]
The staff app wraps the viewer (`apps/web/src/pages/ProjectVersionPage.tsx`, 490 lines, `components/ViewerHost.tsx`); every
furniture edit already flows viewer -> page -> `putFurnitureHeights` (`routes/furniture.py:85-150`) with an If-Match revision.
No staff page for a library exists; routes today are projects, builds, versions only (`apps/web/src/router.tsx:25-62`).

## 5. Where the library would live

### 5.1 A store beside projects [inferred, from the store layout]

The store is `app/data` (or `WALKTHROUGH_DATA_DIR`): `projects/<id>/...`, `mappings/<officeId>.json` (shared across projects, the
precedent for "company-wide memory"), `.uploads/`. [checked: `docs/DESIGN.md:543-563`, `store/local.py:1-10`] A library fits as a
sibling, same rules (atomic writes, `^[A-Za-z0-9._-]+$` file names, never served except by a route):

```
data/library/
  index.json                 LibraryIndex: format, revision, entries[]   (one lock, like overrides.json)
  models/<key>/
    original.glb             as sent, byte for byte, never to the browser (the Max team's copy)
    meta.json                family(ies), kind, original bytes/sha1/triangles, bounds, issues, status
    web-1.glb                slimmed "every piece" copy
    web-2.glb                slimmed "close-up" copy (twice the number)
    review.json             the one look by eye (who, when, ok / flag)
```

Decisions this implies (none in the plan yet):

- **Key.** Family names are drawing text with spaces, " - ", digits and brackets, and `FILE_NAME_PATTERN` is
  `^[A-Za-z0-9._-]+$` (`store/base.py:48`). So the folder name must be a slug or hash, and the family kept in `meta.json`. The
  builder already has the comparison form `family_form` (white space removed, lower case: `build/furniture.py:43-48`) and the
  web app has the same `familyForm` (`apps/web/src/build/settingsEdit.ts:283`); reuse it as the lookup key. [checked both exist]
- **Several families per model** (the monitor file covers a screen+keyboard+mouse family; two families may share a chair) and
  several models per family (a family with variants): so `entries[].families[]` and a default per family.
- **Per-office or company-wide?** Plan 2.5 says "company library ... shared by every project". The CAD family names are one
  office's habit; `mappings/` is per office. [inferred: ask the owner; one flat library with an optional "office" tag is the cheap
  answer]
- **Two stores in the cloud later (decision H, Supabase rows + R2 objects):** `Store` is a Protocol that routes get by
  dependency (`store/base.py`, header); a `LibraryStore` should follow the same pattern from the start. [checked pattern;
  inferred use]
- **Cache.** `WALKTHROUGH_CACHE_DIR` (default `%LOCALAPPDATA%/walkthrough/cache`, 5 GB cap: `settings.py:3-20`) is the derived-file
  cache for the builder. The slimmed copies are derived from the original, so they could live in the cache and be rebuilt; but the
  plan says "slimmed once on import" and the owner looks at each once, so keep them in the library with the original and treat
  them as a record, not a cache. [inferred]

### 5.2 What a choice is, and where it is saved [inferred, with the checked parts marked]

Plan 2.5: choice by piece beats family beats kind, saved with the project, carried to the next version.

- Saved **with the version**, in `overrides.json` like every other furniture edit: a new key (say `modelChoices`:
  `{ pieces: {id -> libraryKey|'box'}, families: {familyForm -> key|'box'}, kinds: {kindKey -> key|'box'} }`). [inferred]
  `HeightOverridesFile` already lists the BE keys as optional, absent when empty, "so a file without them keeps its bytes"
  (`store/base.py:217-244`); one more key is the same move as step BE0 (`docs/contract-issues/BE0.md`).
- **Family choice is also "remembered in the library for the next project"** (plan): so a family default belongs in the library
  entry (`families[]`), and a project's family choice is only an override of it. A project with no overrides takes the library's
  family default: "boxes become models by family automatically".
- **Resolution order** when drawing a piece: piece choice, else project family choice, else library family default, else
  project kind choice, else box. (Plan says "A piece's choice beats its family's, and a family's beats its kind's"; where the
  *library's* family default sits against the *project's* kind choice is not said: my order above gives the project's own
  kind choice lower rank than a library family default, which is probably not what staff expect. **Ask.**)
- **'box'** must be a valid choice ("keep this one as a box").
- **Carry to a new version**: the BX/BE fingerprint (floor by stack and level, family, centre within 10 mm, w and d within 10
  mm, turn within 0.5 deg: `BE-DESIGN.md:319`; code `piece_edits.py:50`, `furniture_edits.py:1038`). Piece choices carry by
  fingerprint; family and kind choices carry by name with no matching. [checked fingerprint; inferred use]
- **A missing model**: a choice may point at a library entry later deleted: fall back to the box and list it (the way
  `NotCarriedBox` lists what could not be carried). [inferred]
- A choice by **kind** uses the derived kind, so a re-kinded piece changes model with it. [inferred, follows from the plan]

## 6. How a model gets in: upload, convert, slim, cache

### 6.1 The upload route [checked]

`POST /api/uploads` takes **only DWG or DXF**: `routes/uploads.py:30-50` documents `422 bad_kind: the name must end in .dwg or
.dxf`; `complete` checks "a DWG of R13 or newer, an ASCII or binary DXF" (`:86-106`). Parts are 8 MiB, the whole file at most
300 MiB (`settings.py`, `bodyguard.py:29-49`: part limit, 8 MiB for settings and Max-send, 2 MiB for any other POST/PUT). Every
route is frozen (`app/CLAUDE.md`, "Frozen after the scaffold") so a library needs **new routes by an authorised additive step**
(as BE0 did). A model upload is a few MB to a few tens of MB (the team's largest was 8.1 MB), so the existing chunked-upload
mechanism could be reused with a new `kind` ('model'), or a single `PUT` with its own guard rule (the body guard needs a rule
for it, like `_MAX_SEND` at `bodyguard.py:30-32`). [inferred]

Routes the library needs [inferred]: list entries; upload an original (creates an entry, runs the import job); get status/report;
get a web copy (long cache, by sha1: see `views.raw_blob`/`RAW_HEADERS` in `routes/versions.py:84-102` for the existing
ETag pattern); set review verdict; set a family default; delete. The viewer's host (staff app or offline) fetches web copies;
the viewer itself fetches nothing today, so `ViewerProject` (`contracts.ts:509-531`) would carry model bytes or URLs from the
host (a new optional field, like `pictures` is "URL (http(s): or data:)" at `:514`). [checked `pictures` pattern]

### 6.2 GLB and FBX; no new server tool [checked what is installed]

Installed and pinned, nothing to add (`app/CLAUDE.md` frozen list; I listed `app/node_modules` and the venvs):

| Piece | Where | Use |
|---|---|---|
| three 0.186.1 `GLTFLoader` (117 KB source), `GLTFExporter`, `FBXLoader` (113 KB source) | `node_modules/three/examples/jsm/loaders|exporters` | read GLB, write GLB, read FBX |
| `SimplifyModifier` (uses `meshopt_simplifier.module.js`), `BufferGeometryUtils` (`mergeVertices`, `toCreasedNormals`) | `.../modifiers`, `.../utils` | slimming: the prototype already does exactly this (`furniture_test/slim_chair.mjs`, `bank_furnished/slim_models.mjs`) |
| `meshopt_decoder.module.js` (29 KB), `libs/basis/basis_transcoder.wasm` (527 KB), draco folder | `.../libs` | decoding Meshopt/KTX2/Draco files in the browser |
| `meshoptimizer` 1.1.1 | `node_modules/meshoptimizer` (a dependency of three) [inferred: not in the frozen table, so a transitive one] | |
| Python Pillow 12.2.0 | the builder's venv (frozen list line: "pillow") and system Python | resize / re-encode textures in a server job |

**Not installed:** Blender (not on PATH, not in Program Files), `@gltf-transform/*` (the plan's section 6 "asset pipeline" row names
gltf-transform and "FBX -> GLB via a server-side Blender job": **neither is available without an install, which the rules
forbid**), `toktx`/basisu (so **no KTX2 encoding on the server**), `sharp`, `trimesh`. [checked]

So, with no new tool:
- **GLB** in, slimmed GLB out: Node + three, as the prototype did. Whether the API can start Node as a job is new: today the
  job runner starts only the builder's Python (`jobs/local.py:165-195`, `subprocess.Popen(self.command(run_dir)...)`).
  Node is on this PC (it runs the dev servers) but a cloud host (decision H) may not have it. [checked Popen; inferred rest]
- **Alternative that needs no server tool at all**: do the import in the staff browser (same three modules): read the file,
  slim, check against the original, show the before/after for the one look by eye, upload only the two slimmed GLBs and the
  original. The "look by eye" step already needs a browser. Cost: the check runs on the staff PC; the result is only as
  trustworthy as the uploaded report. [inferred]
- **FBX**: `FBXLoader` + `GLTFExporter` can convert in the browser (same page as above). In Node it needs DOM shims
  (image/blob/FileReader) [inferred, not tried]. FBX from Max keeps materials differently (Standard/Physical); the 3 Nov
  prototype never touched FBX at all. **Recommendation [inferred]:** accept GLB only at first (Max 2023+ exports glTF natively;
  `furniture_test/FOR_3D_TEAM.md` already asks for GLB and "FBX only if GLB is not possible"), and add FBX through the
  browser converter only if the team needs it. The plan's "FBX through a server job" cannot be built as written.
- **Textures**: none of the 9 files has textures, so **nothing about texture size or compression is measured** (plan 2.5 says
  "Textures (none came yet, not measured): 1k maps, 2k for a big print, 512 small, KTX2"). Without KTX2 encoding, the realistic
  choice is JPEG/WebP re-encoded at 1k with Pillow (server) or a canvas (browser). KTX2 stays a later optimisation. [inferred]

### 6.3 The slimming rule, already specified [checked: plan 2.5, `bank_furnished/README.md`]

Two copies per model, made once: "every piece" and "close-up" at twice the number. Budgets per piece / close-up: chair 5,000 /
10,000; stool or pouf 3,000 / 6,000; sofa or bench 5,000 / 10,000; table or desk 2,000 / 4,000; monitor and small electronics
2,500 / 5,000; untested by likeness: cabinet 2,000, plant 5,000, sanitary 2,500, ATM 5,000, TV 500. At or under the number: kept as
is. Over: slimmed once; check against the original (no gap over 3 mm, 1.5 mm for close-up; outline and area within 2 %); step up
to 1.5, 2, 3 times if it fails; flag for the 3D team if 3 times fails. Parts with the same material merged on import. A person
looks once. Method as in `slim_models.mjs`: per part, weld at 0.1 mm, `SimplifyModifier`, creased normals at 40 deg, budget shared by
part triangles.

Open points the plan leaves [inferred]:
- The budgets belong to a **kind**, but the model is picked by family or piece: which kind's budget does a model use? Its
  library entry needs its own `kind` (from the first family it covers) and staff can change it.
- The kind list has **22 kinds** (`furniture_kit.py:46`, plan memory note); only 5 have a measured spec.
- The measured check ("no gap over 3 mm") was done by `furniture_test/bank_furnished/judge/slim_levels.mjs` and `spec_totals`;
  those are prototype scripts, not app code; the check has to be rebuilt in the import step (the `judge/JUDGE.md` says the
  computer's check misses shading faults, hence the human look).
- The 3 Nov spec says "the full model close up" in plan 2.5 and also in a decision row, but `bank_furnished/README.md` (section
  "What it means for the application") **reverses this**: Ultra and close-up use the close-up copy (twice the budget), never the
  original, and says "this changes plan section 2.5". The plan text at line 207 already says "close-up copy at twice the
  detail"; the 3 Nov decision row (plan line 123) still says "the full model close up" only in the hours row (line 408). So the
  hours-row wording is stale. [checked both texts]

### 6.4 When the copies are made and what is cached in the browser [inferred]

- Made at import (server job or staff browser), stored beside the original, immutable, named by sha1: `web-1.<sha12>.glb` so a
  re-import never serves a stale file and the browser can cache for a year.
- In the viewer: one `Group` per **family+copy**, cloned per piece with shared geometry and materials (the plan and the chair
  test both say plain copies, not instancing, which was slower on the Intel chip: `furniture_test/README.md`, "Instancing is not
  a cure"). The close-up copy is swapped in within 2 m of the viewer (smooth in the test, no frame over 33 ms:
  `bank_furnished/README.md`, "Level of detail").
- Downloads are counted per family, not per piece: each family's model is sent once. [checked: README]

## 7. The budget meter [mostly inferred]

Plan: ~2 million triangles on a laptop; the staff app warns before a project is slow. Checked numbers (all on this laptop, Intel
Iris Xe and NVIDIA MX570, 1920x1080, `bank_furnished/README.md`): slimmed bank furniture 0.69 M triangles at the busiest
place (a third of the budget); whole bank at 10,000 a piece 1.17 M; at 5,000 0.77 M; full detail 7.05 M, too heavy. Over
the three-run median, speed differences between budgets 2,500 and 20,000 were within noise (about 2 ms); the budget is a looks
and download question.

What the meter would count [inferred]: for the resolved choice of each live piece, its model's triangle count (every-piece copy;
close-up copy as a second figure for Ultra), plus the structure's triangles (the viewer has `renderer.info`: `testhook/hook.ts:84`
reads `renderer.info`, so the render count is available live), compared with the budget per device tier (plan 6: laptop 2 M).
The viewer never asks for GPU triangles outside the test hook today. Where it shows: a staff-app line beside the existing
`HeightsStatus` component (`apps/web/src/components/HeightsStatus.tsx`) or in the library card. No code for it exists.

## 8. The offline file and its size

### 8.1 How it works today [checked]

`offline.py:84-95` `payload_text`: one JSON string `{"format":"walkthrough-offline/1","project":..,"version":..,"model":..,
"stages":..,"pictures":{floor:"data:<type>;base64,..."},"overrides":..}`, every `<` escaped as `\u003c`
(`offline.py:escape_payload`), put in the viewer template at the single `__WTV_DATA__` marker. Node (`scripts/make-offline.mjs`)
and Python (`offline.py`) must give **the same bytes** (`docs/DESIGN.md` decision 9, line 1462). The client's file never edits
(`offline/entry.ts:30-36`).

Sizes today [checked: `ls -la app/dist/offline`, stale since 12 Nov]: template 795,305 bytes; bank-sampeng v2 1.39 MB; hotel (two
base64 pictures) 2.53 MB; house 1.49 MB; suite 1.07 MB. DESIGN.md:1583 calls this "fine for meeting rooms; Meshopt and per-floor
loading later".

### 8.2 Carrying models [inferred]

- Add one key: `"models": { "<sha12>": "data:model/gltf-binary;base64,..." }` carrying only the **web copies of the models the
  version's resolved choices use**, plus the resolved choice map (the `modelChoices` record and the library family defaults it
  needs, resolved to `family -> sha12` so the offline viewer needs no library). Base64 is plain text so the existing escape rule
  covers it. [checked: `<` is the only char that needs escaping, and base64 has none]
- **Size arithmetic** from the 3 Nov bank test [checked numbers, inferred sum]: the bank's 8 tested families slimmed at 5,000 a
  piece were 0.9 MB, the whole bank projection at 5,000 was **1.1 MB**, at 10,000 **1.6 MB**, before textures. Base64 adds a
  third, so about 1.5 MB (every-piece copy only) to 2.1 MB (with close-up copies), on top of 1.39 MB: the bank's offline file
  would be roughly **3 - 3.5 MB** untextured. That is near the hotel file's 2.5 MB and well under any e-mail limit, but textures
  are unmeasured and could double it. Offer **offline = every-piece copy only** (skip the close-up copy; at 2 m nothing is
  that much closer in a meeting room) to keep it to about 3 MB. [inferred; the plan does not say]
- **Template grows**: `GLTFLoader` is 117 KB of source (about a third of that minified) and `meshopt_decoder` 29 KB; the template
  is 795 KB today. Do **not** add KTX2 to the offline template: the transcoder wasm is 527 KB (about 700 KB as base64) and nothing
  can encode KTX2 here anyway (6.2). Use Meshopt only if the slimmed GLBs are stored Meshopt-compressed; plain slimmed GLB is
  simpler. [inferred]
- **Guard against an old template**: `offline.py:61-72` `check_viewer` refuses a template built before box editing by looking for
  the word `addedBoxes`; a template that predates models would drop them silently. The same check with a word only the model
  code holds is needed, in both Node and Python. [checked the pattern]
- The format string `walkthrough-offline/1` plus both assemblers and their byte-identity tests change together
  (`tests` in `packages/viewer` and `services/api/tests`: not opened). [inferred]
- **Models are ordinary downloads per family** in the browser; offline already needs the internet **for nothing** (the file is
  single and self-contained: the 3 Nov prototype pages needed the web for three.js, the app's file does not). Keep that:
  no model may be fetched from a URL by the offline file.

## 9. Frozen things a model feature would have to change (owner's authorisation as in BE0/BX) [checked list: `app/CLAUDE.md`]

1. `docs/contracts.ts` and the viewer's copy: `ViewerProject.models` and `modelChoices`; a `LibraryEntry`/`ModelChoices` type.
2. `docs/built-model.schema.json`: only if placements go into model.json (see 10.1); not needed if they ride beside it.
3. API routes (paths, operationIds) and `models.py` and the generated `apps/web/openapi.json`: library routes; the overrides
   record key.
4. `HeightOverridesFile` and `furniture_edits.py` canonical rules (`modelChoices`: validate against the library at save, 422 for
   an unknown key; carry rules in `piece_edits.py`).
5. `offline.py` / `make-offline.mjs` payload and `check_viewer`.
6. A new `packages/` or a script area for the import module (a package.json change is frozen; a plain script under `tools/`
   is not).
7. No dependency changes are needed by anything above [checked: section 6.2].

## 10. Open choices for the owner (each with my lean)

1. **Where the viewer gets placements.** (a) Add `ins`, `rot`, `mirror` per piece to `model.json` (the schema/contract change is
   frozen and touches every consumer, the CSV and Max script), or (b) serve a new `placements` file beside the model (not under
   `source/`, which is never served) and pass it as `ViewerProject.placements`; the offline payload carries it too. Lean: (b)
   since nothing else needs them and `model.json`'s sha1/stamp stay put. [inferred]
2. **Mirror reference.** Which block is the model drawn on, when a family has both variants (3.3). Lean: record it on the library
   entry when the owner/3D team places the first copy, default "the family's first piece as built".
3. **Import runs where**: a Node job on the API's PC, or the staff browser (6.2). Lean: the browser, because no new server tool
   and no cloud-host assumption, and the human look is there anyway.
4. **Library scope**: company-wide with an optional office tag, or per office (5.1). Lean: company-wide.
5. **Bank first**: the bank is the only project with real models (8 families), but its seeded versions have no `pieces.json`
   (3.3). Lean: rebuild the bank from its DWG through the upload path as the first test of the library.

## 11. Parts, in plan order, and what each rests on (no hours invented)

Plan's own rows: "Furniture models, finishes and lights: what 3 Nov added" **~25 h (15 - 40)** covers the light fittings, sun,
the this-piece/several/family/kind choice, the budget meter, turn and mirror from the block and the close-up model, and says
"the library, the import, the slimming and the materials were already in Phase 1" (plan line 408). I could not find a separate
hours row for the library + import + slimming; the Phase 1 total (line 387) names "furniture import (GLB; FBX via server job) +
company library" as an item without its own number. [checked] My parts list, so the designer can price them:

| # | Part | Rests on | New or small |
|---|---|---|---|
| P1 | Library store, index, routes, contracts, generated types | 5.1, 9 | new store + 6 routes |
| P2 | Import module: read GLB, normalise, merge by material, slim twice, compare to the original, report | 6.2, 6.3 (prototype scripts exist) | port of `slim_models.mjs` + a new compare |
| P3 | Library page in the staff app: list, upload, before/after, verdict, family defaults, delete | 4.3 | new page; no `library` route exists |
| P4 | Placements to the viewer (10.1) and bank rebuild | 3.2, 3.3 | small plus one rebuild |
| P5 | Viewer: model layer: load once per family, place by `ins`/`rot`/mirror, box stays as the collider, picks on the box, replay fade, dispose | 4.2 | the main risk: Walk collider vs `visible` (4.2 item 1) |
| P6 | Choices: this / several / family / kind in the card, record in `overrides.json`, resolution order, carry-over, dry run text | 5.2, `select.ts`/`card.ts` | extends BE's one-change function (`index.ts` `applyView`) |
| P7 | Budget meter | 7 | small |
| P8 | Offline: models and choices in the payload, template guard, byte-identity tests | 8 | both assemblers |
| P9 | The first real test with the 3D team's 8 bank models (still black, no UVs) and the first properly exported file | action 11 | blocked on the 3D team for the look |

The part that cannot be finished without the 3D team is the look (materials, textures) and the texture budget: all 9 files
received are untextured, so P2's texture rules and P8's textured size are unmeasured.

## 12. What was not checked

- I did not run anything: not the viewer, not the API, not the import scripts, not a browser.
- I did not read `select.ts`, `card.ts`, `legend.ts` or `effective.ts` line by line; claims about them rest on file headers and
  the BE design's titles.
- Whether Walk's body rays use `Raycaster` with the layer or `visible` rule beyond `walk.ts:100` and `:292` is from those lines
  only; the box-as-collider constraint (4.2 item 1) is what they say, and is not tested against a model child.
- I did not read the 3D team's reply channel (mail, chat): "nothing since 3 Nov" means only that no new GLB is in the repo.
- Texture handling, FBX conversion in Node, mirror winding, replay fade with PBR materials and the 3 - 3.5 MB offline estimate are
  inferences, not measurements.
