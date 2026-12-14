# Contract issues and notes: FV5, the layered PDF (14 Dec 2026)

Written by the main session (the owner's rule of 11 Dec: complex work by the main session, simple well-specified jobs by
Sonnet). FV-6 "A layered PDF as a drawing" of docs/fv/FV-DESIGN.md, in the builder and the API's intake; the staff app's
page picker on the Files step is work order M5w (Sonnet, `M5w.md`), reviewed and fixed by the main session; the browser
spec is FV7's. Branch `first-version-rest`;
nothing pushed or deployed; `app/data`, `app/dist`, ports 5710 / 8710 (the live site) untouched. **No contract change**:
`'pdf'`, `PdfSetting`, `PdfPage`, `ConversionPdf` are FV0's. pypdf 6.14.2 (the owner's approval of 8 Dec) is used by the
builder only; the API never imports it.

## 1. What changed

| File | What |
|---|---|
| `walkthrough_builder/pdf/read.py` (new) | open (refuses not-a-PDF, protected, unreadable with a sentence), page size and /Rotate, a content-stream interpreter: graphics state, paths (Beziers in 8 chords), widths through the transform, optional-content layers (BDC /OC, OCMDs, nesting), form objects (own resources, matrix, /OC, depth 12, cycle guard), text through each font's encoding and ToUnicode; the scale text and title of a page; the scan |
| `pdf/layers.py` (new) | the layer names: `<CAD layer> · <w> pt`, `... pt dashed`, `<layer> · fill`, texts on `<layer>`, `PDF` with no layer; `split()` back |
| `pdf/place.py` (new) | where each page goes on the sheet: one rule for the DXF writer and the proposal's floor boxes |
| `pdf/dxf.py` (new) | the chosen pages into one DXF R2010 in millimetres ($INSUNITS 4) |
| `pdf/propose.py` (new) | the first reading's page and scale proposal |
| `pdf/convert.py` (new) | the step: scan (cached), propose when nothing is chosen, check the choice, write `plan.dxf`, `conversion.json` (`conversion-report/1`, `pdf.pages`), `convert.log` |
| `step.py` | the child runner `pdf`; `_suggest` gives the proposal each PDF's pages and scale |
| `job.py` | `convert:i` "Reading the pages of …" for a PDF (also in an only-run), the cache key, `do_pdf`, the cached and published conversion, prepare / suggest / build for a PDF (read in mm) |
| `propose.py` | a PDF source: units mm, unconfirmed, `pdf {pages, scale}`; one floor per page of a PDF read at two or more pages; the notes say so |
| `suggest.py` | the name rules read the CAD layer's own name; the width rule |
| `walkthrough_api/drafts/sourcefile.py` | `.pdf`, `%PDF-` in the first 1,024 bytes, the version from the header |
| `drafts/uploads.py` | the refusal names the PDF |
| `drafts/adopt.py` | the proposal's choice adopted unconfirmed; `pdf_changes` |
| `drafts/builds.py` | `pdf_issues` in the settings checks; a save that changes a PDF's pages or scale reads that file again (409 while a run goes), a scale change rescales its sheet |
| tests | `services/builder/tests/test_fv_pdf.py` (new), `services/api/tests/test_fv_pdf_intake.py` (new); `test_u5_uploads.py:47` changed on purpose (`a.pdf` → `a.png` in the refused names: a `.pdf` is taken now) |

## 2. Decisions

1. **Where a page goes**: pages are placed by page number, side by side: page n's left edge is the sum of all earlier pages'
   widths plus a 50 mm paper gap after each (5 m at 1:100). Ticking another page moves nothing already placed, so fixes,
   areas and alignments drawn on page 8 stay right when page 9 is ticked. A scale change is a plain factor (the API rescales
   the sheet as for a units change).
2. **Units**: millimetres always; 1 pt = 25.4 / 72 mm × the scale. The units select does not apply to a PDF; the API
   requires `units: 'mm'` on a PDF source.
3. **Layer names** carry the line width (to 0.05 pt, through the transform) so staff can tell a wall's outline from the
   hatching on the same CAD layer, and dashes; fills get their own layer. Texts keep the CAD layer's name. The CAD layer's
   name is the part after `$0$` (AutoCAD's plotted xref form) or the last `|`.
4. **The width rule** (suggester): on a wall or column layer, a width class thinner than half the widest class of the same
   CAD layer, or a dashed one, is suggested `ignore` ("thin lines on a wall layer: hatching?", "dashed lines … hidden or
   overhead lines?"). An office's memory wins over it. Fills and texts are never touched by it.
5. **The proposal** (first prepare, nothing chosen): the pages with room names (texts on `*-IDEN`, `*ROOM*NAME*`,
   `*RNAME*`, `A-TEXT`, `*AREA*` layers), a page whose sorted names repeat an earlier page's dropped (an enlarged plan, a
   furniture layout of the same floor). With no room names: the busiest page with a scale 1:50 – 1:200, else the busiest
   page. The scale: the most common scale text of those pages, else 1:100. It is unconfirmed until staff tick pages.
6. **Several pages = several floors**: a PDF read at two or more pages gets one floor per page, its area a box (pad 0.5 m,
   match all) round the page's place on the sheet (`pdf/place.py`, the DXF writer's own rule), in page order, levels
   3.00 m apart. The area finder is not asked: on DH3 it finds both layouts but calls them `other`, not `plan`, so the
   rule of before gave one floor holding both plans side by side. One page: one floor, the whole file, as before.
7. **The cache**: the scan of every page at `<cache>/<sha1>/pdf-scan-1.json` (format `pdf-scan/2`: sizes to 0.001 pt, so
   the boxes of a long set do not drift; a re-read does not scan again); each choice's
   conversion under `pdf_key(sha1, choice)` = sha1 of `<sha1>|pdf|<pages>|<scale>`, folder `pdf-1`, so the cache code and its
   eviction work unchanged; the keys of the run's choices are kept by housekeeping.
8. **The choice travels in the settings only**: `JobSpecSource` is frozen and strict (no `pdf` member), so the API writes
   the choice nowhere but `SourceSetting.pdf`, and the worker reads it from the spec's settings by sha1.
9. **Limits**: the PDF child runs under the spec's `read` limits (300 s, 4 GB by default).

## 3. Checks (14 Dec)

* `test_fv_pdf.py`: 12 tests (the synthetic file read exactly against `pdf-facts.json`, the DXF placement and units, the
  layer names, the proposal, the width rule, the refusals, the worker's prepare / re-read / cache hit / build), plus 2
  acceptance tests on `PROJECT/DH3 TYPE L_Show house.pdf`.
* DH3 (104 pages, 1191 × 842 pt): the scan 50 s; the proposal pages 8 and 9 at 1:100; pages 8 + 9 converted in 72.5 s
  (105,122 items); page 8 alone through the worker: prepare 86 s, build 23 s, 72 walls, 51 glass, 43 openings, 26 named
  rooms; the width rule kept A-WALL 0.7 / 1.1 pt as wall and set 0, 0.1, 0.25, 0.35 pt aside.
* DH3 pages 8 + 9 through the worker (acceptance `test_dh3_builds_both_floors`, 3.6 min): two floors, page on page;
  L1 72 walls, 51 glass, 43 openings, 26 named rooms and a stair (18 treads, 2 landings); L2 56 walls, 58 glass, 41
  openings, 28 named rooms. Before the floors-per-page rule the proposal gave one floor holding both plans, and before the
  page-on-page alignment the build stopped ("Level 2 and Level 1 are on one sheet: pick grid or two points").
* `test_fv_pdf_intake.py` and the API's upload, build, settings, rules and finder tests: 301 passed. The builder's U1 / U2
  tests (job, cache, worker, propose, suggest, read): 357 passed, 40 skipped.
* The staff app (work order M5w by Sonnet, its note `M5w.md`; the main session then put a PDF's first conversion note in
  the raw files' cache token, `build/context.tsx`, in place of M5w's refresh on the panel, kept the page list up while a new
  reading loads, used `DRAWING_FILE` for the picker, and worded the pre-build checklist for a PDF): web build and upload
  tests 156 passed; typecheck clean.

## 4. Known gaps (for FVI / the next batch)

1. **A page change makes no new suggestions and no new floors**: a re-read of one source (`only`) writes no proposal
   (the API keeps the first prepare's), so layers that only a newly ticked page has get no role until staff set one, and
   a page ticked later gets no floor (staff add it on the Floors step; the page panel says so). Mostly harmless when the
   proposal's pages are kept (the pages of one PDF share their CAD layers).
2. **A room drawn as two closed rings** on a wall layer (outer and inner outline) is read as two room outlines and left out
   (`roomOutlinesLeftOut`), as for a DWG drawn so; the synthetic file is drawn that way (its build has columns and the room
   name, no walls). DH3's walls are lines and build.
3. **Hatching on its own layer** (`A-WALL-PATT`) is suggested `wall` by its name; in a PDF its hatch is lines, not a fill.
   On DH3 those lines lie inside the wall bands and add nothing wrong; another file may differ.
4. `A-COLUMN*` names match no column name rule (true for DWGs too); staff set them.
5. Text from a font with no ToUnicode map and no standard encoding reads as the font's codes: room names then do not come
   through and the proposal falls back to the busiest page.
6. Only one real test PDF exists (FV-6): the reader is not called general. A scanned PDF (pictures only) gives no lines;
   the run says the pages have nothing to read.
7. The page-on-page alignment assumes the plans were plotted alike (the same viewport place on each sheet); a set plotted
   otherwise needs grid or two points on the Floors step.
8. The route decorators and the generated client's doc strings still say "DWG or DXF" (frozen after FV0).

---

# Part 2: light fittings (FV-3.7), 14 Dec 2026

The main session wrote the builder reader, the model check of the viewer and the viewer's fittings; Sonnet wrote the API
(work order M6a, its note `M6a.md`) and the staff app (M6b, `M6b.md`) from this part. The measurements behind the reader's rules are in section 6.

## 5. Decisions

1. **Hanging height (D1).** A ceiling fitting hangs `z` mm below the underside (`z0`) of its floor's `ceiling` part that
   contains its (x, y), else below the floor's wall height, and never above the wall height (Build settings followed). A
   wall fitting stands `z` mm above its floor's level.
2. **Kinds (D2).** Key, label, colour, mount, z (mm):

   | Key | Label | Colour | Mount | z | Drawn as |
   |---|---|---|---|---|---|
   | downlight | Downlights | #fff1c8 | ceiling | 0 | disc |
   | ceiling-light | Ceiling lights | #ffe6a8 | ceiling | 0 | disc |
   | pendant | Pendants | #ffd98a | ceiling | 600 | ball |
   | chandelier | Chandeliers | #ffcf6b | ceiling | 800 | ball |
   | wall-light | Wall lights | #ffc58a | wall | 1800 | ball |
   | floor-lamp | Floor lamps | #ffdca8 | wall | 1500 | ball |
   | strip | Strip lights | #eaf4ff | ceiling | 0 | bar |
   | spot | Spots | #fff6dc | ceiling | 0 | disc |
   | light | Lights | #fff0c4 | ceiling | 0 | disc |

   Floor lamps were added after the measurement (Level 29's six standing lamps, section 6): a lamp standing on the floor
   would otherwise hang from the ceiling. `lightKinds` lists only the kinds read, in this order. Ids `<floor>-<kind>-<nnn>` (from 001), the fittings sorted by
   floor, kind, x, y. A fitting with no area of its own (a lone circle's centre) is 0.15 x 0.15 m.
3. **No tie to slabs or rooms (D3)**; `model_format` unchanged (`lights` is not a v2 mark).
4. **The option (D4).** Every new draft gets `NEW_LIGHTS` (fresh, and from a recipe that has no `lights` key); "the
   earlier way" and the goldens name none, so nothing pinned moves but `test_r5_rules.py`'s `kept` (updated on purpose).
   No Floors-step control. The Layers step's help for the `light` role says the fittings are read. The Build and Save
   steps show "Light fittings: N" when `BuildResultInfo.lights` (the number of fittings) is there.
5. **`lightKindEdits` on the wire (D5)**, as finishes and light: in a furniture PUT, an object replaces, `null` removes,
   absent keeps. An entry: `label` 1 - 40 characters after trimming, no control character; `colour` lower-case `#rrggbb`,
   never `#ff2bd6`; `z` a finite number 0 - 5000 (mm); `model` `m` + 12 lower-case hex; no other member; an entry with no
   member is dropped. Strict (the PUT, 422 `invalid_furniture_edits`, the code the other scene members use) only on what was sent, and
   only against the version model's `lightKinds` keys (a version without fittings refuses any entry). The record's reader
   is lenient: bad members and entries dropped, as the viewer's `lightKindEditsOf` (exported by the package); the answer
   and a 412's details keep only the model's kind keys (M6a). One difference on purpose: the API refuses a label holding
   a lone surrogate (UTF-8 cannot store it), the viewer keeps it. Carried to a new version by kind key
   (kept when the new model has the kind). A 412 conflict's details name it; the web merges per kind. The pydantic
   models stay loose (openapi.json is frozen).
6. **The viewer (D6).** The fittings show in every light mode (unlit colour: they glow); at Night the 4 lamps go to the
   fittings of the shown kinds nearest the eye (the rooms' spots only when the model has no fitting). The legend (panel
   slot `lights`, after the furniture's) shows only with fittings: a show tick per kind and a master tick (view state,
   never saved), colour, name, count, height. Staff change colour, name, height (each one `scenechange`); clients read.
   Fittings are never colliders, walkables, late, pickable or shadow casters, and hide while the replay is in its
   settings or plays. The offline template word is `light-fittings/1` (`FITTINGS_FORMAT`, on the legend's
   `data-fittings`): a template without it refuses a model with `lights`.
7. **Kind-level library models (D7): deferred.** `model` is checked, kept, carried and saved; nothing draws it yet.
8. **Model rules (D8)**, strict in both checkers (`fixtures/fv/lights-model.cases.json`, read by the viewer's
   `scene/fittings.test.ts` with ajv and by the API's `test_fv_light_kinds.py`): `lights` and `lightKinds` together;
   kind keys unique; fitting ids unique; a fitting's floor a floor and its kind a kind; each kind's count its fittings.
9. **3ds Max: untouched** (a gap: the fittings are not in the Max script).

## 6. The reader's measurements (14 Dec)

Read with the app's reader (`tools/rooms/make-suite-cache.py` into `%TEMP%\wt-fv5\lref`), then the reader as written,
not tuned (`.claude/scratch/fv/m6-lights/try_lights.py` runs it through `prepare_floors`):

| Drawing | Lighting layer | What it holds | Fittings read |
|---|---|---|---|
| Revit suite (`presidential suite_layout.dwg`), L1 | E-LITE-EQPM | 253 items, no block: LINE 92, ARC 80, SPLINE 24, ELLIPSE 22, LWPOLYLINE 19, CIRCLE 16; 20 dashed (CENTER2, DASH MEDIUM) | 13 groups: 4 downlights (0.28 x 0.2: a circle and its cross), 2 ceiling lights (0.75 m), 7 no fitting (three 0.42 m groups of lines and arcs, two 0.55 m groups of arcs and elliptical arcs, two 5 cm symbols) |
| Tower L29 | E-LITE-EQPM | 6 blocks `LIGHTING_FLOOR LAMP_STANDUP_GEN - 100W - 120V-...` (12 arcs each) | 6 floor lamps (0.48 m) |
| Tower L30 | E-LITE-EQPM | nothing | none |

The 0.55 m groups draw their round parts as arcs and elliptical arcs, never a full circle or ellipse, so the rule reads
no fitting there; a later rule could read a ring of arcs (not done: one drawing's look, the held-out rule).

## 7. Files (main session's part)

| File | What |
|---|---|
| `services/builder/walkthrough_builder/build/lights.py` (new) | the reader, `finish()`, the kinds table |
| `build/settings.py` | `OPTIONS` += `OLD_LIGHTS`; `options.lights` is `'read'` or null |
| `build/model.py` | `lights`, `lightKinds` appended (only with the option and a fitting read); a log line per floor |
| `propose.py` | `OPTIONS` += `NEW_LIGHTS` |
| `services/builder/tests/test_fv_lights.py` (new) | 21 tests and 2 acceptance builds |
| `packages/viewer/src/model/parse.ts` | `lights`, `lightKinds` in the schema checks; the rules L1 - L5 in `crossIssues` (strict) |
| `packages/viewer/src/scene/fittings.ts` (new) | the fittings drawn, the legend, the kinds' edits, the lamp spots, `lightKindEditsOf` |
| `scene/light.ts`, `scene/index.ts`, `scene/css.ts`, `src/index.ts` | the lamps at the fittings, `refresh()`, no shadows for fittings; the module wired in (the carried `lightKindEdits` replaced); the legend's CSS; the exports |
| `packages/viewer/test/unit/scene/fittings.test.ts` (new) | 32 tests |
| `fixtures/fv/lights-model.cases.json` (new) | 17 cases, read by both checkers |

## 8. Checks (main session's part, 14 Dec)

* Viewer: `scene/`, `model/`, `fv/`, `scaffold/fv0-tracers.test.ts`: 216 passed (fittings 32); `tsc -p packages/viewer`
  clean.
* Builder: `test_fv_lights.py` 21 passed; with `WT_ACCEPTANCE=1` the Revit suite's build passed (6 fittings, every output
  accepted by the API's checks); `test_u2_propose`, `test_o1_settings`, `test_r1_fixes`, `test_contracts`, `test_fv_pdf`,
  `test_r_fixtures`, `test_u3_outputs`: 114 passed, 1 skipped; `test_r_old_rule`, `test_u3_rules`, `test_r_tracer`: 34
  passed, 7 skipped (the old-rule pins skip: their references are gone, below).

## 9. Known gaps (light fittings)

1. **The shared references are gone**: Windows emptied `%TEMP%\wt-u0\ref` (the prims caches) and `%TEMP%\wt-r0\ref` (the
   new suite) after some days. The tower's acceptance case fails on the missing `l29\prims.pkl`, and `test_r_old_rule`
   skips. FVI remakes them first (`npm run make:reference`, `tools/rooms/make-suite-cache.py`); the tower's count (6 floor
   lamps on L29) was measured on the app reader's own cache, so FVI checks it holds on the prims cache too.
2. Kind-level library models are not drawn (decision 7).
3. The 3ds Max script has no fittings (decision 9).
4. Rings of arcs (the suite's 0.55 m groups) are not read (section 6).
5. A block's fitting is measured in its own turn but its mirror (negative scale) is not looked at: a mirrored block
   reads as its unmirrored twin (the size is the same).
