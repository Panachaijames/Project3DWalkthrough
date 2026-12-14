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
