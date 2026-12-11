# Contract issues and notes: M1a, the company furniture-model library on the server (11 Dec 2026)

Work order M1a of the rest of the first working version (docs/fv/FV-DESIGN.md FV-2.1, FV-2.2, FV-2.3 step 9, FV-2.7, FV-14), run on
the branch `first-version-rest` (last commit b5d3359 when it started) at the same time as two other workers (the version
answers' `getPlacements` and the viewer's `src/models/**`). Written by the API part only. Nothing was committed, pushed,
stashed or deployed; `app/data`, `app/dist`, the ports 5710 / 8710 and the owner's server were not touched; every run used
`WT_TMP=%TEMP%\wt-m1a` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it). **No contract change**: no decorator, path,
operationId, model or schema moved; `apps/web/openapi.json` equals the live document (checked in memory, not regenerated), so no
`npm run gen:api` was needed. Working notes: `PROJECT/.claude/scratch/fv/m1a/NOTES.md`.

## 1. What was built, file by file

| File | What |
|---|---|
| `services/api/walkthrough_api/library/__init__.py` (new) | the package's text |
| `.../library/glb.py` (new) | a GLB read in plain Python (12-byte header `glTF` v2 with the file's length, a JSON chunk first, a BIN chunk; strict JSON); `unsafe_problems` (no `uri` on a buffer or image, data: uris too; no `extensionsRequired`); `non_identity_nodes`; `scene_meshes` (the triangles of the default scene, an instance counted every time it is placed; triangles, strips and fans, lines and points none; guards against a node loop); `copy_problems` (identity nodes, triangles equal to the claim and within the limit, embedded JPEG / PNG by magic bytes and by `mimeType`, indices inside their vertex count, bounds within 2 %); `fbx_problem`; `sniff_image` |
| `.../library/rules.py` (new) | the 22 kinds and their budgets (`KIND_BUDGETS`, pinned against `fixtures/boxes/builtin-kinds.json` by a test), `copy_limit`, `family_form` (the API's own copy, see 3.12), `create_problems` (the entry's own fields), `clean_name / clean_kind / clean_families`, `blob_refs`, `served_blobs`, `family_holders` |
| `.../library/known.py` (new) | `known_families(store)` for `listLibrary` |
| `.../store/library.py` (new) | the mixin `LibraryFiles` (as `store/drafts.py` is): `read_library`, `write_library`, `put_library_blob`, `library_blob`, `library_blob_bytes`, `has_library_blob`, `LibraryBlobMissing`; `data/library/index.json` and `data/library/blobs/<sha1>` |
| `.../store/local.py` | three lines: `from .library import LibraryFiles`, `class LocalStore(DraftFiles, LibraryFiles)`, one line in the module text |
| `.../routes/library.py` | the six model operations' bodies (and `request: Request` on the four that read a header: not an OpenAPI parameter, as `putFurnitureHeights`); the decorators are untouched; the four finishes operations still `raise not_implemented(...)` |
| `services/api/tests/test_fv_library.py` (new) | 38 tests (31 functions) |
| `services/api/tests/test_fv0_scaffold.py` | the 501 pin updated on purpose (section 5) |

## 2. The routes' behaviour

* **`listLibrary`** `GET /api/library`: the saved index, or (no `index.json`) `{format, revision: 0, updatedAt: null, models: [], materials: [], nameRules: []}`; nothing is
  written by a GET (the `library/` folder is not even made; a test compares a file listing before and after). Always
  `knownFamilies`. A damaged index (not JSON, an entry that is not a `LibraryModel`) is 500 `store_error` with a plain message.
* **`putLibraryBlob`**: raw bytes, 64 MiB (the guard), the body's sha1 must equal the path (422 `blob_mismatch`, nothing stored), the same bytes again change nothing
  and answer `created: false`; the store checks the hash again and writes atomically under its lock.
* **`getLibraryBlob`**: only what the saved index names as a copy (`model/gltf-binary`) or as a finish's texture (its `mediaType`); an original, a blob nobody names or
  a name never put is 404 `blob_not_found`. `ETag: "<sha1>"`, `Cache-Control: public, max-age=31536000, immutable`, the sandbox CSP header of the other raw files, 304 on `If-None-Match`.
* **`createLibraryModel`** (201): order of refusals: 412 (a stale `If-Match`, before everything) -> 422 `invalid_library_entry` for the entry's fields (name 1 - 60 after trimming, kind one of the
  22, families 1 - 200 characters, size 1 - 50,000 mm, factor 1 / 1.5 / 2 / 3, sha1 shapes, notes) -> 422 for the files (not put, `bytes` that are not the stored size, the original not a GLB / FBX, `uri`,
  `extensionsRequired`, a copy that breaks a rule of FV-2.7) -> 409 `already_in_library` (`details.key`, `details.name`; the same original sha1, or a key that is taken) -> 409 `family_taken`
  (`details.holder` the key, `holderName`, `family`, and `conflicts` for all of them; compared in the one family form). Every 422 is `details: {problems: the first 20, count}`, each problem a plain sentence that begins with
  which file ("the every-piece copy: ...", "the original: ..."). The key is `m` + the first 12 hex of the original's sha1, `review: 'new'`, `added = updated = now`. The name is stored trimmed, a family given twice in its one form is kept once.
* **`putLibraryModel`**: 412 first; then 422 for a bad value; 404 `model_not_found`; 409 `family_taken` (a model may keep its own families); a member left out stays. `review` sets `reviewedAt` (now), `'new'` takes it away;
  `reviewNote` '' takes the note away, a sentence sets it, left out keeps it (the contract's "None = keep" taken literally: the staff app sends '' itself when it wants the note gone). The kind may change without a new check
  of the copies' budgets (the copies were checked against the kind the model had). Every save, even one that changes nothing, is revision + 1.
* **`deleteLibraryModel`**: 412 / 404 / revision. In the same locked save as the index (`write_library`), the blobs the old index named and the new one does not are removed (see 3.9).
* **Revisions**: every write takes `If-Match: "<revision>"` (also `W/"3"` and `3`; `*` or text is 412), 0 meaning no index yet; 412 `revision_conflict` carries `details.revision`. Without the header the route works the change out again on what is
  saved now when another save slipped in between its read and its write (up to 8 times), so nobody's entry is lost; with it that race is a 412.
* **The four finishes routes** answer 501 as before.

## 3. Readings where the design is silent (all recorded, none changes the contract)

1. **The number of triangles a copy may have** = the kind's budget (FV-2.2's table) x 1 for the every-piece copy, x 2 for the close-up, x the check's `factor` (1, 1.5, 2 or 3). The entry's own `copies.*.budget` is stored as sent
   and only has to be a positive whole number: FV-2.2 says budgets are "editable per entry" and `models.py` says `budget` already includes the factor, while FV-2.7 says "budget times its factor"; reading it from the kind never refuses a correct import
   with the default numbers. A later change of kind does not re-check the copies.
2. **An original is held to less than a copy**: a GLB original must parse, have no `uri` and no `extensionsRequired` ("each GLB parses ... no uri ... no extensionsRequired" in FV-2.7); its triangle claim, nodes and bounds are not
   checked (the browser's number, for the Library page; a count that differs only by the loader's rules would block a good file). An FBX original: its header only (`Kaydara FBX Binary`, or `FBXHeaderExtension` in the first 256 KiB of an ASCII file).
   If the main session wants originals with `extensionsRequired` taken (a KHR_mesh_quantization file three reads), it is one line in `routes/library.py::_file_problems`.
3. **`size` is `[w, h, d]` = the copy's x, y and z extents** (glTF Y up: width along x, height up, depth along z; the sign of z does not matter), compared per side with 2 % of that side plus 0.5 mm (float32 and rounding on a very small side). **The viewer's
   copy writer (FV1) must write copies in that frame**; a copy written Z up, or with h and d swapped, is refused with "its height (y) is 800 mm but the entry says 450 mm".
4. **Copies are strict about what our own writer writes**: float32 `POSITION` VEC3, unsigned 8 / 16 / 32-bit indices, no sparse accessors, one buffer (the BIN chunk), at most 1,000,000 vertices, every index below the vertex count. Anything else is refused with a plain sentence.
5. **Triangles from the accessors**: `count / 3` of the index accessor (of `POSITION` when there is none); strips and fans `n - 2`; points and lines none; a node's mesh counted once for each place the default scene (else the first scene, else every root) puts it.
6. **Textures** (in a copy): an image must be embedded (a buffer view), JPEG or PNG by its first bytes, and say the same `mimeType` when it names one. A webp, ktx2 or svg is refused.
7. **Order 412 -> 422 -> 409** (and 404 before 409 on a PUT) as written in section 2; a stale `If-Match` wins over any other fault, as in `putFurnitureHeights`.
8. **`getLibraryBlob` serves by role**: a sha1 that is an original of one model and a copy of another is served (the file is a copy of the second).
9. **Which blobs go on a delete**: only the blobs the deleted entry named that no remaining entry (a model's original or copies, a finish's texture) names; the sweep is part of `write_library`, under the store's lock, so a model made at the same moment cannot be left
   pointing at a swept file: `write_library` refuses (`LibraryBlobMissing`, the route answers 422 "a file the entry names is not stored ... put it with putLibraryBlob first") an entry that names a blob that was not named before and is not stored. A blob put for a model that is never made is **not** swept
   (it would race the next create); there is no sweeper for such orphans (a later order may add "older than a day"). A file open at that moment (Windows, a copy being served) stays and is logged.
10. **`listLibrary` at revision 0** answers empty lists. The brief said "the empty library with the built-in budgets": the frozen `LibraryIndex` has no budgets member, so the budgets live in the server (`library/rules.py::KIND_BUDGETS`); the ten seeded
    finishes and the default name rules of FV-3.1 belong to the finishes order and go into `routes/library.py::_defaults()` (the one place that answers "nothing saved yet").
11. **`knownFamilies`**: from `model.json`'s `furniture` of each project's latest version as built (saved edits are not applied), a family counted in its one form across projects; the answer's `family` is its most frequent spelling, its `kind` the most frequent kind (ties: the
    kind that sorts first); sorted by count (most first), then name. One tally per model sha1 is kept in memory (bounded), so a second request reads no `model.json`. A project whose files are broken, or that has no furniture, adds nothing and never fails the list.
12. **The family form** is `''.join(name.split()).lower()` in `library/rules.py::family_form`: **an API copy** of `services/builder/walkthrough_builder/build/furniture.py` `family_form` (the API never imports the builder) and of `familyForm` in `apps/web/src/build/settingsEdit.ts`
    (the same white-space set as `str.split()`). A test pins the four spellings of the examples.
13. **A blob's content type**: any but `application/json` (FastAPI would parse that one); the generated client sends `application/octet-stream`.

## 4. For the other steps and the main session

* **FV1 (the copy writer and the import)**: copies must have identity nodes, float32 positions, bounds equal to `size` as in 3.3, `copies.*.triangles` = what the accessors count, and the `check.*.factor` the number the slimming reached (1, 1.5, 2 or 3);
  a `triangles` over the kind's budget x factor is refused. The import should put the three files first (`putLibraryBlob`) and send `If-Match` with the revision of its last `listLibrary`.
* **FV4 (the Library page)**: show `problems` (the first 20) of a 422; `details.holder` / `holderName` of a 409 `family_taken` and `details.key` of `already_in_library`; 412 -> read `listLibrary` again.
* **The finishes order**: `write_library`'s sweep and its "named blobs must be stored" rule already cover a finish's texture (`blob_refs`, `served_blobs`); `_commit` and `_lists` in `routes/library.py` are the read-change-write loop to reuse.
* **Client links (H1)**: `/api/library/blobs/*` is behind the staff sign-in, like the rest of `/api`; a client's link page that shows models needs the models inside its payload (FV-2.9's `data:` URLs) or a share-scoped blob route: not decided here.
* **Decorator texts**: `putLibraryBlob`'s text names a 411 `length_required` the body guard does not give for library blobs (it asks for a Content-Length only on upload parts; a body without one is read up to 64 MiB and then handed on): left as it is, harmless.
  `main.py`'s module text still says the library bodies answer 501 (not mine to edit).

## 5. Frozen and guarded files edited on purpose

* `services/api/tests/test_fv0_scaffold.py`: `test_the_twelve_new_operations_answer_501_until_fv3` pinned 501 for the six model operations; they now answer for themselves, so the loop skips `BUILT_BY_M1A` (a new set of the six names) and the other six keep their 501 / 404 pin (M1b's `getPlacements` edit
  was already there). Nothing else of the file moved; the other tests of the file (the 422s of a malformed path or body, the 64 MiB rule, a blob over the limit refused before it is read) pass unchanged.
* No other frozen file: `routes/library.py`'s decorators, paths, operationIds, `models.py`, `store/base.py`, `bodyguard.py`, `main.py`, `apps/web/openapi.json` and the generated client are as they were.

## 6. Checks (11 Dec 2026, `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-m1a`, from `app/`)

| Command | Result |
|---|---|
| `node tools/run-py.mjs -m pytest services/api/tests/test_fv_library.py -q` | **38 passed** |
| `... test_fv0_scaffold.py` | **11 passed** |
| `... test_openapi.py` | **5 passed** |
| `... test_routes.py` | **38 passed** |
| `... test_hardening.py` | **27 passed** |
| `... test_store.py` | **13 passed** |
| `node tools/check-openapi-additive.mjs` (default base 66b4c06) | ok: 37 old operations and 69 old schemas unchanged (12 gained optional properties), 59 operations, 126 schemas now; 722 client symbols compared; copies equal |
| `... --base f5a8207` | ok: 52 old operations and 123 old schemas unchanged, 59 / 126 now; 1,025 client symbols compared |
| `apps/web/openapi.json` against `create_app().openapi()` | equal |
| two mutations (bounds tolerance 2 -> 50 %, an original added to the served set) | the tests named for them fail; the files restored byte for byte |
| `__pycache__` under `services/` (outside the venvs) | none |

What the 38 tests cover: the 22 kinds against the fixture and the family form; the empty library and that no read writes (a file listing before and after); a blob's sha1 mismatch, idempotence, 64 MiB + 1 refused and 3 MiB taken; a stale `If-Match`; eight field faults; the factor; a file not put and a
wrong `bytes`; five faults of a GLB header and a chunk run past the end; the tools' external-uri, external-buffer and Draco files, a data: uri, an original with a uri and one that is not a GLB; four transforms (translation, mirror scale, rotation, matrix) and the tools' chair as a copy; the claim, the
budget (500 / 1,000 / 1,500 for a tv), strips, fans, lines, an instance counted twice; the bounds (2 %, 1.8 % accepted, a swapped frame refused); textures (PNG, JPEG, no mimeType; webp, svg, a mime that lies); an index past its vertices, a non-float position, a sparse accessor, a view past the end, a node loop; FBX (binary
header, the tools' ASCII file; text, a GLB; a format that lies); a good create (every field, the index file's keys, the three blobs, no temp file); the same original twice; a family in four spellings; serving (200, headers, 304, original 404, orphan 404, unknown 404); put (ok, stale, malformed, flag and note, `new`, empty body, bad values, unknown key, a family
another model holds, its own family); delete (the sweep, a shared copy kept until the last model, an orphan kept, a stale 412, a second delete 404, the same file added again); a save that raced (worked again without `If-Match`, 412 with it); a blob swept between the check and the save; a damaged index and a missing file; the store's own rules; `knownFamilies` against an independent count
over the seeded store, and its most-frequent kind and spelling with a broken project left out.
