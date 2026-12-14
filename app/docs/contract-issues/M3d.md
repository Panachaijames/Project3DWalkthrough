# Contract issues and notes: M3d, the Library page's Finishes tab and name rules (14 Dec 2026)

Work order M3d of the rest of the first working version (docs/fv/FV-DESIGN.md FV-3.1 and FV-3.8), run on the branch `first-version-rest` beside work order M3c (the version page's Finishes and Light panels).
Written by the staff app's Library part only. Nothing was committed, pushed, stashed or deployed; `app/data`, `app/dist`, the ports 5710 / 8710 and the owner's server were not touched, and no server was
started (the tests run in vitest over the mock API). **No contract change and no defect found in the API**: the generated client, `openapi.json`, `contracts.ts` and `services/` were read, not edited.
Working notes: `PROJECT/.claude/scratch/fv/m3d/NOTES.md`.

## 1. What was built, file by file

| File | What |
|---|---|
| `apps/web/src/pages/LibraryPage.tsx` | Two tabs, "Models" and "Finishes" (buttons with `role="tab"`, as `CheckStep` and `LayersStep` do). The Models tab is today's page; the Finishes tab is made when first chosen and kept (hidden) after, so a half-made edit survives a look at Models |
| `src/library/FinishesTab.tsx` (new) | The tab: count and "Add a finish", the list (left), the panel or the form of a new finish (right), the name rules underneath |
| `src/library/FinishList.tsx` (new) | One row per finish, in the API's order: swatch (its colour, or its picture's thumbnail from `getLibraryBlob`), name, roughness, and "picture 0.6 x 0.6 m" when it has one |
| `src/library/FinishPanel.tsx` (new) | Name (1 - 60), colour input, roughness slider (0 - 1, step 0.01), the optional picture (file input, preview, real width and height in metres, "Remove texture"), Save / "Add finish", Delete (asks first) |
| `src/library/NameRulesEditor.tsx` (new) | The rows: words (comma or space apart) and three pickers Floor / Walls / Ceiling (a finish by name, or "As built"); add, remove, move up / down; the default row last (pickers only); Save the rules; Undo changes |
| `src/library/finishImage.ts` (new) | The picture's re-encode with the decode and the canvas injectable (`PictureCodec`): `prepareTexture(file, codec = browserCodec)`, `sniffTexture`, `fittedSize`, `defaultMetres`, the refusal sentences. No DOM at import time |
| `src/library/finishText.ts` (new) | Pure: the form's draft and its checks (`finishProblems`, `finishBody`, `finishChanged`), the name rules' rows, words and checks (`draftOfRules`, `rulesOfDraft`, `parseWords`, `rulesProblems`, `moved`), the sentences |
| `src/library/useLibraryWriter.ts` | Four more writes on the same cached `listLibrary` and its revision: `addFinish`, `changeFinish`, `removeFinish`, `saveRules` (the models' ones are untouched) |
| `apps/web/test/mock-api/library.ts` | The four finish routes as the API answers them (section 4), texture blobs served and swept, and the helper rules ported from `library/finishes.py` |
| `apps/web/test/library/finishes.test.tsx` (new, 57 tests), `finish-fake.ts` (new) | The tests and the fake codec (`pngOf` / `jpegOf` make files with a real PNG IHDR / JPEG SOF0) |

## 2. Behaviour as built

* **Add**: the picture (when there is one) is put as a blob first, then the entry is posted with `If-Match "<revision>"`; a 412 on the entry reads the library again and posts it once more (the picture is up already), as the model import does.
  The new finish is chosen after. **Change** (PUT, the whole finish; a picture taken away is a finish with no `texture`), **Delete** and the **rules** send `If-Match` and do not retry: a 412 reads the library again, puts the library's own finish
  (or rows) back in the form and says "The library changed meanwhile: it is shown again; try once more." (`STALE_TEXT`, the models' sentence). A 422 lists the API's problems (`FailureNote`, the models' component).
* **Delete** asks with the browser's confirm (`confirmed`): "Delete Grey tile from the library? The name rule that uses it will fall back to As built for that surface. Rooms that chose it will show their name rule's finish. This cannot be undone."
  (the count of rules is the real one; "No name rule uses it." when none does). The cached rules lose the key at once (`withoutFinish`, the API's `without_material`), so the rows show "As built" with no extra read.
* **Picture**: a file over 2 MiB is refused unread; JPEG or PNG is decided by the first bytes (not the file's name or type); it is decoded (`createImageBitmap`, which applies the file's orientation) and drawn on a canvas at no more than 1,024 px on its
  long side, the shape kept, and encoded again as the same kind (JPEG at quality 0.85, PNG as PNG). The file that is uploaded is that one, named by its sha1 with its real pixel size in the header (what the API reads). The real size in metres starts at 0.6 m
  wide and the height in the picture's shape (0.6 x 0.6 for a square), and must be 0.01 - 100 (the API's limits) before Save is allowed.
* **Colour**: the native colour input (always `#rrggbb` lower case). `#ff2bd6` shows "#ff2bd6 is the selection colour in the viewer: choose another colour." and holds Save back (the API would refuse it: the mock pins the same 422).
* **Name rules**: the rows are a draft until "Save the rules" (putNameRules sends the whole list, the default last, only floor / walls / ceiling members that are set and name an existing finish). Words are split at commas and white space and lower-cased
  (A-Z only, see 3.6); Save waits with a sentence for a row with no words, a word that is not one word of a-z, 0-9 and letters outside ASCII, a word twice, more than 20 words, a word over 40 characters, or more than 30 rows (the default counted); "Add a row" stops at 30.
* **Models tab**: unchanged in content and test ids. The header row of the page now holds only "Library" and the tabs; the model count and "Add a model" moved into the Models tab's own header row (`library-count`, `library-add` keep their ids).

## 3. Decisions the order did not settle

1. **Tabs are buttons with `role="tab"`**, not Radix `Tabs`: Radix's trigger activates on `mousedown`, which a `click()` in the happy-dom tests never sends, and the app's other tab-like controls (`CheckStep`, `LayersStep`) are buttons too.
   Test ids: `library-tab-models`, `library-tab-finishes`, `library-models`, `library-finishes`. The tab is local state (no URL); FV7's browser spec clicks it.
2. **The Finishes tab stays mounted once shown** (hidden, not removed); the Models tab is always mounted, so the existing tests, which never open the other tab, see exactly what they saw.
3. **The list keeps the API's order** (the ten plain finishes, then the ones staff added), not by name: the seeded order groups paints, concrete, stones, woods, tiles; the pickers use the same order. A name used by two finishes shows its key in the pickers ("Oak (oak-2)").
4. **A finish's form is a draft until Save** (no autosave, as the model's name and kind). A change of finish in the list drops an unsaved form; a look at the Models tab does not.
5. **Picture details**: the chosen file is limited to 2 MiB (the order's wording) and the re-encoded file to 2 MiB (the API's rule), so a big PNG that is still over 2 MiB after the re-encode is refused with "choose a JPEG, or a smaller picture"; there is no lower-quality
   retry for a JPEG (0.85 is a small file at 1,024 px). A picture is always drawn again, even a small one (the metadata goes, the header is the browser's own). The default metres are the order's "e.g. 0.6 x 0.6" read as the starting point.
6. **Words are lower-cased for A-Z only**, not with `toLowerCase()`: the viewer lower-cases only A-Z of a room's name (M3a section 3, item 4), so "École" typed with a capital stays as typed and matches "École". A word twice in one row is reported, not dropped silently.
7. **Row numbers**: the screen counts rows from 1 ("Row 2 has no words ..."); the API counts rules from 0 ("rule 1: ..."). A 422's problems are shown as the API sent them, and a line under them says "The API counts the rules from 0: its "rule 0" is the first row."
   (M3a section 3, item 5 left the convention to the app.)
8. **New row**: starts with three "As built" pickers. A rule key that is no finish any more (deleted elsewhere or in this tab) reads as "As built" and is left out of the next save, as the API's delete does. An old index whose empty lists the API still answers as saved (M3a section 4) shows
   an empty list with the empty sentence; nothing in this order migrates it.
9. **Extras not in the order**: "Undo changes" on the rules, a "Saved" note after them, and the real size of a picture in each list row.
10. **Mock order of refusals** (M3a section 3, item 1; FastAPI checks the body's shape before the route runs): a body that is not the model (an extra or mistyped member) is a 422 `detail` first; then a bad or stale `If-Match` (412); then the fields (422 `invalid_library_entry`);
    for a put then 404 `material_not_found`. Delete: 412 then 404. Name rules: 412 then the rules' faults against the finishes of that moment. The mock's model routes keep their own order (If-Match, then the body), which this order did not touch.

## 4. The mock API's four routes (what they check, as the API does)

Create, change and delete a finish, and put the name rules, each with `If-Match` (quoted, `W/"3"` or bare number; anything else, `*` included, is a 412), the revision +1 on every save, and the seeded ten finishes and seven rules as the saved state from the start (so a first write "saves them along" without a step).
Create: the key is the slug of the name (`white-paint-2` when taken, `caf-noir`, `finish` for nothing left, cut to 36 characters), `added` = `updated` = now, 201 `{material, revision}`. Fields: the name (1 - 60 after trimming, no control character), the colour (`#rrggbb` lower case, never `#ff2bd6`), the roughness (0 - 1),
a texture (its blob stored, at most 2 MiB, a JPEG or PNG by its first bytes and as it says, its size equal to `bytes`, at most 1,024 px read from the header, a real size of 0.01 - 100 m); every problem is collected (one sentence each, the first 20, `count`). Change replaces the whole finish and keeps `key` and `added`.
Delete takes the key out of every rule's floor, walls and ceiling and keeps the rules. Name rules: the faults and sentences of `rules_problems` (0-based positions). A texture is served by `GET /api/library/blobs/{sha1}` with its media type while a finish names it, and a blob no finish or model names any more
is dropped by the save that stopped naming it (a blob put and not yet named stays); finish textures count with the models' copies in that rule.

## 5. Existing tests changed

**None.** `library.test.tsx` (the models) and `import.test.tsx` pass as they were. The mock's `materials(next)` and `nameRules(next)` hooks (used by `core.ts` and `version-models.test.tsx`) keep their behaviour; `test/models` (12) passes.

## 6. Checks (14 Dec 2026, from `app/`)

| Command | Result |
|---|---|
| `npx vitest run --project web apps/web/test/library` | **102 passed** in 3 files (57 new in `finishes.test.tsx` + 45 existing); three runs, no flake |
| `npm run typecheck` | the five tsconfigs pass |
| `npx vitest run --project web apps/web/test/models apps/web/test/build/dom-safety.test.ts` | 12 + 1 passed (the mock is shared with the version page; no `innerHTML` anywhere in `src`) |

A mutation check (the rules' PUT without `If-Match`; the cached rules not losing a deleted finish; the mock accepting the selection colour) made six of the new tests fail, and the files were put back. What the 57 tests cover: the picture module with the fake codec (kinds by first bytes,
the size fitting, PNG stays PNG, JPEG stays JPEG at 0.85, always drawn again, six refusals with their sentences, the default metres); the words and checks of the rules; the tabs (opens on Models, Finishes made when first chosen, both keep their state); the list (the ten seeded finishes in order with swatch, name
and roughness; literal text; an empty library; the chosen finish's fields); add without and with a picture (blob first, then the entry, `If-Match`, the exact body, the thumbnail, the saved size), a JPEG, refused pictures, the metres' limits, Remove texture (the blob swept), Close; edit (PUT body, `added` kept, the next write's
revision, switching finish, the name's limits, the selection colour refused before any call and by the mock); delete (asks, Cancel sends nothing, the count of rules in the question, the rules fall back and keep their rows); the name rules (the seeded rows and pickers, add, edit, the default's pickers, move, remove, the sentences, Undo, the 30-row limit, a finish deleted
while a draft is open); 412 on change, add (retried once), delete and rules; 422 for a control character, for a picture that is too big, and for the rules (problems, "and 2 more", the 0-based note); and the mock's own rules (seeded index, keys, If-Match forms, order of refusals, every field and texture fault, put and sweep, delete, every rules fault).

## 7. For the other steps and the main session

* **FV7 (browser specs)**: test ids are on every control (`finish-*`, `rule-*`, `rules-*`, `library-tab-*`). The canvas re-encode has only run against a fake in happy-dom; a real browser run of "add a finish with a picture" (an actual JPEG and PNG through `createImageBitmap` and `toBlob`) is not covered here.
* **M3c / the version page**: the Finishes panel there can read `listLibraryOptions()` as it is; this tab patches the same cached query (revision, finishes, rules) after every write, so the two stay in step in one browser.
* A finish deleted here leaves the version records that chose it with the key (M3a section 2); nothing in this order touches a record.
