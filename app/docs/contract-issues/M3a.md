# Contract issues and notes: M3a, the company library's finishes in the API (14 Dec 2026)

Work order M3a of the rest of the first working version (docs/fv/FV-DESIGN.md FV-3.1 and FV-3.8), run on the branch `first-version-rest` (last commit f7774ab when it
started) beside other workers (the finish surfaces and the finish matching). Written by the API part only. Nothing was committed, pushed, stashed or deployed; `app/data`,
`app/dist`, the ports 5710 / 8710 and the owner's server were not touched; every run used `WT_TMP=%TEMP%\wt-m3a` (`WALKTHROUGH_DATA_DIR` and `WALKTHROUGH_CACHE_DIR` under it).
**No contract change**: no decorator, path, operationId, model or schema moved (`node tools/check-openapi-additive.mjs` says ok); `request: Request` was added to the
four signatures (not an OpenAPI parameter, as `createLibraryModel` has it). Working notes: `PROJECT/.claude/scratch/fv/m3a/NOTES.md`.

## 1. What changed, file by file

| File | What |
|---|---|
| `services/api/walkthrough_api/library/finishes.py` (new, pure, no I/O) | `SEEDED_MATERIALS` (ten, in the order of the order), `SEEDED_NAME_RULES` (seven, the default last), `SEEDED_AT`, `material_key`, `material_problems`, `image_size` (PNG IHDR, JPEG SOF0 / SOF1 / SOF2), `rules_problems`, `trimmed_rules`, `without_material` |
| `.../routes/library.py` | `_defaults()` answers ([], the ten finishes, the seven rules) as copies; the four bodies (`createLibraryMaterial`, `putLibraryMaterial`, `deleteLibraryMaterial`, `putNameRules`) under `_commit` with If-Match; three small helpers (`_material_entry`, `_material_answer`, `_material_checks`); the module text; `not_implemented` is no longer imported (nothing in the file raises it now). Decorators untouched |
| `.../library/__init__.py` | the package text names `finishes.py` |
| `services/api/tests/test_fv_finishes_library.py` (new) | 33 test functions, 79 cases |
| `services/api/tests/test_fv_library.py` | two pins changed on purpose (section 5) and its text |
| `services/api/tests/test_fv0_scaffold.py` | the 501 pin changed on purpose (section 5) |

## 2. The rules as built

* **Seeded before any write.** `listLibrary` with no index file answers revision 0, `updatedAt` null, no models, the ten finishes (white-paint, warm-white-paint, light-concrete,
  grey-stone, beige-stone, oak, walnut, grey-tile, white-tile, grey-carpet; each `added` = `updated` = `2026-12-14T00:00:00Z`, no texture) and the seven name rules (bath/toilet/wc/shower,
  kitchen/pantry, bed/bedroom, living/lounge/lobby/reception, corridor/hall/lift, office/meeting/work, and the default with no words last). Nothing is written by a GET. **The first
  write of any kind saves them along**: `_lists(None)` is `_defaults()`, so a model's create, a finish's create or delete, and a name rules put all start from them (a test per kind).
* **`createLibraryMaterial`** (201): 412 (stale `If-Match`, first) -> 422 `invalid_library_entry` (`details.problems`: the first 20, `details.count`; one plain sentence per fault, all collected) -> the
  new finish. The key is the slug of the name; the name is stored trimmed; `added` = `updated` = now (`iso_utc`, as the model routes). Answers `{revision, material}`.
  * **Key**: ASCII letters lower-cased, every run of anything but a-z and 0-9 one `-`, trimmed of `-`, cut to 36 characters and trimmed again, `finish` when nothing is left; made unique against
    the saved keys with `-2`, `-3` ... (the first free number). A letter outside ASCII is a separator ("Café Noir" -> `caf-noir`; the Kelvin sign is not an ASCII `k`). The suffix is fitted so the key never
    passes 40 characters (`a`*35 + `-1000`).
  * **Fields**: name 1 - 60 characters after trimming and no control character (`rules.clean_name`, the models' own sentence); colour exactly `#rrggbb` in lower case and never `#ff2bd6`; roughness finite, 0 - 1.
  * **Texture** (when given): the sha1 is 40 lower-case hex; the file is stored ("the texture's file is not stored: put it with putLibraryBlob first"); its real size is at most 2 MiB (2,097,152, the limit
    itself is taken) and equals `bytes`; its media type is taken from its first bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`) and must equal `mediaType` (a GIF, webp, svg or GLB is "neither a JPEG nor a
    PNG picture"); its pixel size is read from the header (PNG: the IHDR; JPEG: the segments walked until the first SOF0, SOF1 or SOF2) and the long side is at most 1,024 px (1,024 itself is taken); a header
    that cannot be read, or a width or height of 0, is a problem; the real width and height are finite, 0.01 - 100 m (both limits taken). Nothing of the picture is decoded.
* **`putLibraryMaterial`**: 412 -> 422 (the same checks) -> 404 `material_not_found` (`ApiError`); replaces name, colour, roughness and texture (a texture left out is none: the member goes), keeps `key` and `added`,
  `updated` = now. Answers `{revision, material}`.
* **`deleteLibraryMaterial`**: 412 -> 404 -> removes the finish and, in the same save, takes its key out of every name rule's floor / walls / ceiling (the member is removed; the rule stays; the saved version
  records that chose it keep the key, the viewer then shows the name rule's finish: not this order's part). Answers `{revision}`.
* **`putNameRules`**: 412 -> 422 -> saves the list as sent with each word trimmed. Answers `{revision}`. Checked against the **saved finishes of that moment** (inside the locked read-change-write, so a finish deleted a
  moment before is seen). The faults, each a sentence that names the rule by its **0-based position**: more than 30 rules; a rule with more than 20 words; a word that is not 1 - 40 characters after trimming; a word
  that is not ONE word (below); a word twice in one rule (after trimming); a floor, walls or ceiling that is not the key of a saved finish; a rule without words that is not the last; the last rule having words; an empty list.
  So exactly one rule has no words and it is the last.
  * **One word** (the planner's addition, 14 Dec): after trimming a word may hold only `a-z`, `0-9` and characters outside ASCII (above U+007F; a lone surrogate is not one). A space, an upper-case ASCII
    letter, a control character or any other ASCII character (`-`, `_`, `/`, `.` ...) is refused with "rule 1: the word 'bath room' must be ONE word of only a-z, 0-9 and letters outside ASCII (no space, capital letter or
    other ASCII character)". The reason: the viewer splits a room's name at every ASCII character that is not a-z0-9 (after lower-casing A-Z) and matches a word against the start of each piece, so such a word could never match.
* **The texture is swept** in the same locked save, by `write_library`'s existing rule (the blobs the old index named and the new one does not), exactly as a model's files: after a put that replaces or drops it, and after
  a delete; a texture another finish still names stays (a test with two finishes on one picture). A blob put and not yet named is never swept.

## 3. Decisions the order did not settle

1. **Order of refusals on put**: 412 -> 422 -> 404, as `putLibraryModel` has it (a body that is wrong for an unknown key is a 422).
2. **`putNameRules` checks inside `_commit`'s `change`** (it needs the saved finishes of that moment); `_commit` has already refused a stale `If-Match` before `change` runs, so "412 first" holds. Create and put check
   the body outside `change` (after `_check_revision`), as the model routes do.
3. **Duplicate finish names are allowed** (the key is unique, the name need not be).
4. **A word may hold a non-ASCII capital** ("École" is accepted): the planner's rule lists only a-z, 0-9 and "outside ASCII" as allowed, and the viewer lower-cases only A-Z. This supersedes the first reading ("lower case: refuse
   upper case"), which would have refused it; a test pins the choice. A word with an inner space was the first reading's open case: now refused (one word).
5. **The wording of a rule's fault uses the 0-based position** ("rule 1: ...") for every fault of the rules (not only the word's), so the app can show one convention. The three whole-list faults ("there can be at most 30
   rules", "the list is empty", "the last rule (rule N) must have no words") say what they say.
6. **A saved rule's members**: `words` always, `floor` / `walls` / `ceiling` only when sent (never a null), the order words, floor, walls, ceiling.
7. **The picture's bytes are read in full** (`library_blob_bytes`) before the checks, though a blob may be up to 64 MiB (`putLibraryBlob`'s rule): the size sentence needs the real length, and only staff reach it.
8. **JPEG kinds**: only SOF0, SOF1 and SOF2 (baseline, extended, progressive: what a browser decodes) give a size; any other SOF (lossless, arithmetic) is "its pixel size cannot be read from its JPEG header".
9. **`_defaults()` returns deep copies** of the constants, so no route can change the seeded data (a test runs a delete and a put and compares the constants).

## 4. For the other steps and the main session

* **An index saved before M3a keeps its empty lists.** A library whose `index.json` was written by a model import before this change (the owner's live store may have one: FV1's Library page was built on 11 Dec) holds
  `materials: []` and `nameRules: []`; those are the saved state, so the ten finishes and seven rules do **not** appear there, and `putNameRules` against it refuses any floor / walls / ceiling key. There is no
  migration (an empty list may also be a deliberate "delete them all"). If that file exists on the owner's machine, the planner decides: staff add the finishes by hand, or a one-off script writes the seeded lists
  into that index (a save through the API with `PUT /api/library/name-rules` after creating the finishes is the manual way).
* **The offline file** (`offline_models.py`) still writes `library.materials` and `library.nameRules` as `[]` (FV-3.8's "Offline: `library.materials` and `nameRules` with textures as `data:` URLs" is a later order);
  `test_fv_offline.py` line 83 pins that and passes as it is.
* **Viewer and staff app**: a finish's `texture` is served by `getLibraryBlob` with the stored media type, `private, max-age=31536000, immutable`; a 422's `details.problems` are plain sentences; a name rule's problems
  begin "rule N" with N from 0. The staff app should send words already lower case and trimmed, one word per entry.
* `main.py`'s module text still says the library bodies answer 501 (as M1a noted; not touched).

## 5. Pins changed on purpose

* `services/api/tests/test_fv_library.py`:
  * `test_the_empty_library_is_listed_with_the_defaults_and_a_read_writes_nothing`: asserted `d['materials'] == [] and d['nameRules'] == []`; now the seeded lists (`finishes.SEEDED_MATERIALS`, `SEEDED_NAME_RULES`).
  * `test_a_good_create_makes_the_entry_and_lists_it`: asserted `index['materials'] == [] and index['nameRules'] == []` in the index file after the first model's create; now the seeded lists (the first write saves them along).
  * the module text and its import line (`finishes`).
* `services/api/tests/test_fv0_scaffold.py`: `test_the_twelve_new_operations_answer_501_until_fv3` skips a new set `BUILT_BY_M3A` (the four finishes operations, a comment naming M3a) beside `BUILT_BY_M1A`; only
  `getFinishSurfaces` still answers 501 there. Nothing else of the file moved.
* Looked at and left as they are: `test_fv_offline.py:83` (`lib['materials'] == []`: the offline writer hard-codes the empty lists), `test_openapi.py`'s operation lists, `test_routes.py`, `test_smoke.py`, `test_h1_hosting.py`
  (a route that is not 401). No other test reads library materials, name rules or the four operations.

## 6. Checks (14 Dec 2026, `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-m3a`, from `app/`)

| Command | Result |
|---|---|
| `node tools/run-py.mjs -m pytest services/api/tests/test_fv_finishes_library.py services/api/tests/test_fv_library.py services/api/tests/test_fv0_scaffold.py services/api/tests/test_openapi.py -q` | **133 passed** (79 + 38 + 11 + 5) |
| `node tools/check-openapi-additive.mjs` | ok: 37 old operations and 69 old schemas unchanged, 59 operations, 126 schemas now; copies equal |

What the 79 cases cover: the seeded table against the order's literal, nothing written by a read, the first write of each kind (model, finish, rules, delete) saving the seeded lists along, the constants never changed by a write;
the create's answer, the key for eight names (slug, separators, non-ASCII, empty, taken, long, cut-then-trimmed), numbering and the first free number, the key kept inside 40 characters for a thousand repeats; fourteen field faults
with one sentence each (the same on put) and nothing saved, the limits themselves, every fault collected; the texture (not stored, a bad sha1, a media type that lies both ways, five kinds of not-a-picture, `bytes` wrong, 2 MiB + 1 refused and
2 MiB taken, five pictures over 1,024 px and four at the limit, ten unreadable headers, the real size's limits), a PNG and a JPEG that pass and are served with their media type and the immutable cache, a texture swept between
the check and the save; put (replace, drop and sweep, swap with a shared picture kept, unknown key, the body before the 404, the path pattern); delete (404, the rules lose the key and keep their rows, a shared texture kept until the
last finish, finishes and models apart); putNameRules (saved as sent and trimmed, a new finish accepted and a deleted one refused, ten whole-list and per-rule faults with their sentences in order, fifteen words that are not one word,
the limits themselves, all problems collected); If-Match on all four (412 before the 422 / 404, `details.revision`, `*`, `W/"3"`, revisions +1) and a save that raced (worked again without the header, a 412 with it); the PNG and JPEG header walk
(fill bytes, a restart marker, a start of scan or length 1 before the SOF, truncated, empty).
