# M3: saved views and presentation mode, the layered-PDF input, and the leftovers

Written 8 Dec 2026 for the designer of the rest of Phase 1. Read-only survey; nothing in PROJECT changed.
Paths are under `C:/Users/DWP2/Desktop/Project walkthrough/` (PROJECT). "Checked" = I read it or ran a read-only
command. "Inferred" = my reading, not tested. Hour figures marked "inferred" are mine, not the plan's.

---

## 1. Saved views, the tour and presentation mode

### 1.1 What the plan says (checked)

* The "For presentations" paragraph, `walkthrough_app_plan.md:193`: "saved camera views and an ordered tour; presentation
  mode (hidden panel, keyboard next/previous); per-room quick-jump; measure tool and pins with notes; finish name on click;
  design options and revisions per project, with the client link pointing at a chosen version; offline package". Decided 9 Oct,
  "built before the AI extras".
* Decision C, `walkthrough_app_plan.md:502-504`: presentation features "in Phases 1-2, then Photo Mode...". So the first
  group is split across Phase 1 and Phase 2, not all in Phase 1.
* Phase 1 row, `walkthrough_app_plan.md:387`: names "**saved views and presentation mode**" and "layered-PDF tier" as Phase 1
  items. It does not name the tour, the room quick-jump, measure, pins, finish names, options or the offline package.
* Phase 3 row, `walkthrough_app_plan.md:389`: "**Presentation extras first:** measure and pins, finish names, design-option
  compare (~60 h)"; "export for 3ds Max + GLB/FBX (~45 h)". The Max export is where saved views become cameras.
* Camera tool, `walkthrough_app_plan.md:171`: "The same camera settings are what a saved view will store, and what the 3ds
  Max export turns into a Max camera (section 3.6)". Max side, `walkthrough_app_plan.md:362`: "Saved views (planned, Phase 3
  export): a Physical Camera per view with the same position, aim and lens in mm; straight verticals becomes the camera's
  vertical tilt correction".
* Hours: the only number is inside the view-modes row, `walkthrough_app_plan.md:404` (~35 h, 25-50 h): "the product port
  adds saved views, presentation-mode hooks and the hand-over to Max cameras". The port itself is done (STATUS: "Orbit, Walk,
  Ghost and Camera" is row 608). So the 35 h held the port plus a small share for views; there is **no separate line for
  saved views, the tour or presentation mode**. This is one of the "Phase 1 items not yet broken down".
* Upload DESIGN already counts on saved views surviving a new version: `app/docs/upload/DESIGN.md:693-697` (the offset is pinned per
  project "so versions keep one frame (saved views, model placement and the diff need it)"; U3 checks that the house's v1
  frame holds).

### 1.2 Phase 1 or Phase 3 (my split, inferred from the rows above)

| Item | Plan row | Where it sits |
|---|---|---|
| Saved camera views (name, store, jump to) | `:387` Phase 1 | Phase 1 |
| Ordered tour (the order of the saved views, play / next) | `:193` only; not in the Phase 1 row | Phase 1 if it is just the order of the list plus next / previous; a timed fly-through would be new |
| Presentation mode (hidden panel, keys) | `:387` Phase 1 | Phase 1 |
| Per-room quick-jump | `:193` only | Small; the rooms exist (`model.rooms`); Phase 1 or 2, the owner's call |
| Measure, pins with notes, finish name on click, design-option compare | `:389` Phase 3 (~60 h) | Phase 3 |
| Offline package for meeting rooms | `:193`; the offline file already exists | Already there in part (see 1.4) |
| Saved views as Max cameras | `:362`, `:373` Phase 3 export (~45 h) | Phase 3; but design the stored record now so it can be exported |
| Client link pointing at a chosen version | `:193`, Phase 2 "share links" `:388` | Phase 2 |

### 1.3 What the app has today (checked)

* Modes and keys. `app/packages/viewer/src/modes/input.ts:60-79`: P = photo (`:64`), 1/2/3 = Orbit/Walk/Ghost (`:65-67`),
  Esc = back to Orbit (`:69`), PageUp/PageDown = floors (`:70`), Space = jump in Walk (`:72`). `modes/index.ts:179-180`: W A S D
  **and the arrow keys** move in Walk and Ghost. So arrows cannot be "next / previous" in Walk or Ghost; in Orbit they look
  free (inferred: I did not check whether three's OrbitControls listens for arrows; `components/ViewerHost.tsx:10` mentions its
  capturing keydown listener).
* Camera state: `modes/state.ts:150-183` (`createState`): `mode, floor, pos, foot, yaw, pitch, eye, lens, orbitLens,
  straight, ghostSpeed, frame, size, grid, camOpen`. This is exactly "the same camera settings" the plan says a saved
  view stores. Orbit's position and target live in the camera and `controls.target`, not in `s`; Walk/Ghost's position is `s.pos`.
* The only way in from outside today is the address: `contracts.ts:455-486` (`AddressOptions`: `mode, floor, point {x,y,z},
  yaw, pitch, lens, eye, cam, frame, size, straight`), applied once at start-up by `ModesApi.applyAddress`
  (`contracts.ts:588-591`: "Called once, after replay.start"). There is **no Orbit camera position or target** in the
  address, so an Orbit view cannot be stored through it.
* Public `Viewer` (`contracts.ts:575-640`): `setMode, goToFloor, showFloors, setToggle, openCamera, takePhoto`, furniture and
  heights API. **No** `getCamera` / `setCamera` / `goToView`. `ModesProbe.camera()` (`contracts.ts:985`) reads position,
  fov, pitch and direction, but it is the test probe, not the product API.
* Mode switches already save and restore the Orbit camera: `modes/index.ts:109` (`s.saved = { pos, target }`) and `:159`.
  A saved view's Orbit part can reuse the same pair.
* Photo: `modes/photo.ts` (112 lines) makes a PNG of the framed view and keeps the last 12 as thumbnails
  (`state.ts:THUMBNAILS`). A saved view could carry a thumbnail made the same way (inferred; `takePhoto` returns a blob,
  `contracts.ts:597`).
* Panel: `ui/panel.ts:18-34` builds one side panel from slots (title, intro, floors, ticks, legend). Nothing hides it.
  Only the Camera panel and the replay card open and close (`modes/ui.ts`; `replay/css.ts`). So "hidden panel" is new: a
  class on the root plus the frame code (`modes/camera.ts:frameRect`, which reserves room for `sidePanel`) must agree.
* The word **"presentation" already means something else in this code**: `Presentation v1` (`contracts.ts:234-300`,
  `docs/DESIGN.md:511`) is the per-version document of heading, intro text, legend, accent and camera start. The designer should
  name the new feature "presentation mode" or "present" in code and keep the two apart (inferred risk).
* Camera start: `Presentation.camera` is `fixed` or `fitSlabs` (`contracts.ts:241-245`). A "first view" saved by staff could
  replace it, or stay separate.
* Where staff change a version's data today: `overrides.json` (heights, `pieceEdits`, the BE keys `kindEdits, addedKinds,
  addedBoxes, lastAdded, maxScenes`: `contracts.ts:~440-460` `HeightOverridesFile`), written through one PUT with If-Match and a
  `revision` (`services/api/walkthrough_api/routes/furniture.py:115-142`, `store/local.py:343-360`). That is the precedent for
  per-version staff data. Saved views could be a new key there or a new store file (inferred: a new file avoids touching the
  furniture saver, which "stays frozen" in spirit; the route set is frozen by `app/CLAUDE.md`, so any new route is a contract change).
* No tests or docs mention saved views beyond the plan and `docs/upload/DESIGN.md:693`. (`grep` of `app/` for "saved view",
  "tour" found only those and unrelated "presentation" hits.)

### 1.4 The 16 Oct prototype (checked)

`viewer-modes/README.md` and `viewer_modes.js`: Orbit / Walk / Ghost, the Camera tool, touch, replay. **No saved views, no tour,
no presentation mode, no panel hiding.** (`grep -n "tour\|saved"` in `viewer_modes.js` hits only the Orbit camera stash at
`:31`, `:352`, `:381`.) The address options in its README (`x z y yaw pitch lens eye cam frame size straight`, README
"Address options") are the nearest thing to a saved view: they are what the product's `AddressOptions` ported. So saved views are
**new work, not a port**.

Offline file: the viewer builds as one HTML (`app/packages/viewer/src/offline/entry.ts`, `mount.ts`), so a client's offline file
would carry saved views if they are inside the version's data it embeds (inferred; `routes/downloads.py:69,93` embeds
`overrides.json` as stored, which is a reason to keep views in a file that is already embedded).

### 1.5 What a designer must decide (my list)

1. **The stored record** (inferred; fields all exist in `ModesState` and the address): `id, name, order, mode, floorKey,
   showFloors, position (x,y,z in model metres), yaw, pitch, lens (mm), eye, straight, orbit {position, target, lens}, toggles`
   (glass, plates... the ticks, `contracts.ts:ToggleName`), `furnitureHidden`, optional thumbnail. Keep **model metres in the
   pinned offset frame** (`docs/upload/DESIGN.md:693`), never screen pixels; it must convert to a Max Physical Camera later
   (`:362`), so store the lens in mm and the straight-verticals flag, not a field of view. Three.js is y-up; Max is z-up: the Max
   export owns that conversion, the record stays in the model's frame.
2. **Where it lives** (per version, as heights are; or per project so views survive a new version). The upload design pins
   one frame per project so that views keep working; that favours per project, but a new version's walls can move.
   Inferred: per version with "carry into a new version", as the BE edits do (`carried-edits.json`, BE-4).
3. **Contract change.** `Viewer` needs `getView()` / `goToView(view)` and an event; `ViewerProject` needs a `views` field
   (`contracts.ts:508-540`). `docs/contracts.ts` is frozen after the scaffold (`app/CLAUDE.md` "Frozen after the scaffold");
   step BE showed the way: one contract change, made once (BE0), optional members first.
4. **Keys in presentation mode.** Free in Orbit only (see 1.3). Candidates (inferred): `[` and `]`, or `,` and `.`, or PageUp
   / PageDown if floors move to another key. P, 1-3, Esc, PgUp/PgDn, W A S D, arrows, Space, Q, E, C are taken
   (`input.ts`, `index.ts:179-205`). Esc already means "back to Orbit" (`input.ts:69`); in presentation mode it would also have
   to leave presentation, so decide the order of the two.
5. **A tour** is the saved views in `order`, "next" = the next one, with a cut or a short glide. A glide between an Orbit view and a
   Walk view crosses modes (`setMode` saves and restores the Orbit camera, `index.ts:107-160`); simplest is a cut. Inferred.
6. **Walk views need a safe point.** A saved Walk position inside a box or wall after the furniture was edited: use
   `walk.startPoint` (the same free-point search the double-click uses: `index.ts:117`, `state.ts:FREE_*`).
7. **The replay lock** (`index.ts:107`: Orbit only while the replay runs): a view jump must respect it.
8. **Staff only to edit; client read-only.** The client link is Phase 2 (`:388`); the editing controls would hide in the read-only
   viewer as the BE edit controls do not show in the offline file (`BE-GAPS.md:2 item 5`).

### 1.6 Hours (inferred)

The plan has no figure for this. From the box-editing record (~122 h hands-on against ~16 h agent time, so about 7x) and from the
~35 h view-modes row, I would put **saved views + tour + presentation mode + room quick-jump at about 30 h hands-on (20-45 h)**:
record and store (~8), API and contract change (~5), the views panel with save / rename / reorder / delete (~8), presentation mode
and keys (~5), tests (~6). The staff app side (a views list on the version page) is in that figure only if kept minimal. Max
cameras stay in the Phase 3 export (~45 h). **To confirm with the owner.**

---

## 2. The layered-PDF input (Tier 2)

### 2.1 What the plan says (checked)

* Input tiers, `walkthrough_app_plan.md:145`: "Layered PDF: PDF printed from CAD with include layer information. Same rules on
  the PDF's layers and line thickness; scale from the print scale; floor heights entered by staff. **Walls proven on one file**".
* Tier 2 limits, `:469`: "No real units (scale from the print scale); doors and windows are lines, not objects; hatch lines
  need the thickness rule; grid labels print as shapes (manual alignment); floor levels often absent (staff enter them)".
* Appendix B, `:600-622`: layered PDF found: exact lines, walls / doors / stairs separable by layer (all 336 layers kept), room names
  as text (the DWG had none), but no door / window objects, no real units (scale from 1:100), no floor heights (upper level not in the
  104 pages), floor alignment only because both sheets shared a frame. Verdict: "a good second".
* Priority decision, `:88` (6 Oct): "DWG/DXF first, layered PDF second, flat PDF or scan last". Tier 3 is a Phase 3 add-on
  (`:105`, `:146`).
* Library licence, `:328`: PyMuPDF is AGPL-3.0 or commercial; "for the product either the Artifex commercial licence or an
  MPL/Apache reader (pikepdf, pdf.js)"; "AGPL is awkward in a web backend". **This is an open decision for the owner.**
* Phase 1 row `:387` lists the "layered-PDF tier" with no hours. It is a Phase 1 item "not yet broken down".
* Upload DESIGN extension table, `app/docs/upload/DESIGN.md:1384`: "layered PDF (tier 2): a source `kind` and the reader behind
  the same DrawingRead". So the upload design already says where it plugs in.

### 2.2 The prototype (checked)

* `cad_test/pdf_house_3d_preview.html`: built from `DH3 TYPE L_Show house.pdf` (in PROJECT root; the scripts open it as
  `show.pdf`). Plan row `:16`: walls / doors / stairs by layer plus a line-thickness rule (27,000 hatch lines dropped), room names
  and ceiling heights read as text, built in under 1 s; upper level assumed +3.80 m; scale from 1:100.
* Scripts, `cad_test/src/` (all `import pymupdf`): `pdfinfo.py` (OCG layers via `doc.get_ocgs()`, page size, images, text words),
  `pdflayers.py` (finds plan pages by title text and the scale text `1\s*:\s*\d{2,3}`; layer name of each drawing via
  `get_drawings()` key `layer`), `pdfplan.py` (layers, short grid-like labels, dimension numbers on pages 10-11), `pdfcheck.py`
  (segment lengths in real mm at 1:100, dashed paths, whether two plan sheets share framing by column markers; level words),
  `pdf3d.py` (43 lines: page-to-floor map, category by layer name, the rules below), `pdfviews.py` (a render).
* Rules in `pdf3d.py` (checked): paper points to metres with `PT2M = 25.4/72*100/1000` (**scale 1:100 hard-coded**); pages 9 and 10
  hard-coded as the two floors; levels `{ground 0.0, upper 3.8}` "NOT in the PDF set -> assumed"; category by the layer's last
  segment after `|` (`A-WALL`, `A-WALL-FULL`, `A-WALL-IN`, `A-COLUMN`... = wall; `A-DW`, `I-DOOR` = window; `I-STAIR` = stair);
  dashed paths skipped; **walls need stroke width >= 0.7 pt** (the thickness rule); curves on door layers skipped as swings; lines
  under 20 mm dropped; output is segments centred on the walls' middle. It makes **segments only**: no pairing of wall faces, no
  openings, no rooms, no furniture, no stairs solids (inferred from the script's output keys).
* Measured, `cad_test/README.md` and plan Appendix B: the prototype reached the walls only; "same gaps as above".

### 2.3 Where a PDF reader plugs in (checked structure, inferred fit)

The upload pipeline (`app/docs/upload/DESIGN.md`):

* Accepts `.dwg` and `.dxf` only: `services/api/walkthrough_api/routes/uploads.py:39` (error text "the name must end in .dwg or
  .dxf"), `apps/web/src/upload/upload.ts:19`, `apps/web/src/upload/contracts.ts:64,306,311` (`kind: 'dwg' | 'dxf'`,
  `file: 'original.dwg' | 'original.dxf'`). A PDF is a new `kind` in the API's models (`models_upload.py`) and the OpenAPI: **frozen**
  files per `app/CLAUDE.md`, so a contract issue note and the owner's go-ahead, as in BE0.
* The `prepare` run (`DESIGN.md:93-98`): per source `convert:i` (DWG only), `check:i` (DWG only), `read:i`, then `suggest`. A PDF
  skips convert and check (it needs no DWG to DXF step and no "nothing lost" check, `DESIGN.md:363`) and goes straight to
  `read:i` with a new reader. So the seam is `walkthrough_builder/read.py` / `step.py read` (`read.py:92 walk_doc`, `:406
  read_source`).
* What the reader must write: the same three outputs as a DXF (`DESIGN.md:405-428`): `items.pkl`, `drawing.json` (DrawingRead,
  `apps/web/src/upload/contracts.ts:514-541`: units, extents, layers, blocks, texts, levelTags, gridLabels, areas) and
  `plan.json.gz` (`DESIGN.md:496`). Everything after it (layer mapping step, floors step, areas, alignment, the general builder,
  roles, the Check screen) reads those files, so it would run unchanged **if** the items look the same (inferred).
* Item shape: `read.py:92-130` items are `{t, lay, depth, path, h, k, ...}` with points in "DXF units / 1000". A PDF path maps to
  a LINE or LWPOLYLINE item with `lay` = the OCG name (PyMuPDF puts it in `d['layer']`, as `pdfplan.py` shows). **Missing
  fields a PDF reader must add:** the stroke width (the DXF items carry none: `grep lineweight|'lw'` in `read.py` and
  `detector/tools/prims.py` found nothing), needed for the thickness rule; and a key `k` that is stable (DXF uses handles,
  `DESIGN.md:428-445`; a PDF has none, so use page + path index + a geometry signature; the set-aside and fix keys depend on it).
* Layer mapping and suggestions: PDF layer names from Revit / AutoCAD prints look like `Show|A-WALL` (the prototype splits on `|`).
  The Layers step's `suggest.py` words work on names (`DESIGN.md:558`); the office memory (`DESIGN.md:588`) is per office.
* Units and scale from the print (`DESIGN.md:476-494` is the DXF's door-vote logic): a PDF has page size in points; real size =
  point x 25.4/72 x scale. The scale comes from a text on the sheet (`pdflayers.py` regex `1\s*:\s*\d{2,3}`) or from staff. Door
  votes (`DESIGN.md:481-486`, quarter arcs with leaf 0.6-1.25 m) could confirm the scale: PyMuPDF gives door swings as Bezier
  `c` items (inferred: the prototype skipped them as "door-swing curve", so they are present). The existing control "staff confirm
  units on the Files step" (`DESIGN.md:493`, `409 units_unconfirmed`) fits: scale is a per-source choice. UNITS in the builder
  are `mm, cm, m, in, ft` (`units.py:25-27`): a PDF would be expressed as mm at real size after scaling, so no new unit
  (inferred).
* Several sheets in one PDF: the prototype names two pages by hand. The Floors step (`DESIGN.md:608-646`) takes "which file,
  which area" per floor, so each plan page would be one source or one area; a page picker is new UI. The 104-page set has
  plans, elevations, sections and details: staff must pick the plan pages (inferred; `pdflayers.py` shows page titles can be
  found by text).
* Floors: levels are usually absent (`:469`; Appendix B). The Floors step already lets staff type a level (`DESIGN.md:636`); no
  level tag reading is possible. Alignment: `DESIGN.md:653-683` (grid labels or two clicked points). PDF grid labels are shapes
  (`:469`), so manual two-point alignment is the method; both sheets sharing one frame (Appendix B) is luck.
* What is lost versus DWG (checked from `:469`, Appendix B): no blocks, so **no furniture boxes** (furniture was a family of
  blocks; `furniture_kit` reads INSERTs: `read.py:116-130`), **no INSERT-based door symbols**, no handles. Door and window
  *finders* work on line work: door finder 2 reads lines and arcs, so it might run (inferred, untested); the held-out results
  (`detector/README.md`) say nothing about PDF. Room names as text are a gain: the rooms step reads names from text in the DXF
  (`DESIGN.md:419-422`); the PDF's words come from `page.get_text('words')`.
* Hatch: 27,000 hatch lines on the wall layer were dropped by width (`:16`, `pdf3d.py`). The DXF builder has its own rules for
  pattern lines (the "set-aside tool"); the PDF's width rule is a different, simpler one.

### 2.4 Libraries already installed (checked; no installs allowed)

| Library | Where | Status |
|---|---|---|
| PyMuPDF 1.28.2 (`pymupdf` / `fitz`) | the **system** Python 3.14.3 (I ran `python -B -c "import pymupdf"`: it imports; `fitz` warns it is deprecated) | Present, but **not in the builder's frozen list**: `services/builder/requirements.lock.txt` holds ezdxf 1.4.4, shapely 2.1.2, numpy 2.4.4, matplotlib 3.11.2, pillow 12.2.0 and pytest (no PDF library); `services/builder/.venv/Lib/site-packages` has `ezdxf`, `numpy`, `PIL`, `shapely` and no `fitz` / `pymupdf` / `pypdf` |
| pypdf 6.14.2 | the system Python | Present; BSD. It reads text, layers and content streams, **not** a ready list of vector paths with width and layer (inferred from its API: the prototype used PyMuPDF `get_drawings()` for exactly that) |
| pikepdf | system Python: absent (`find_spec` false); not in the builder's venv | Not installed |
| pdfminer, pdfplumber, PyPDF2 | system Python: absent | Not installed |
| pdf.js, any npm PDF package | `app/node_modules`: no match for `pdf`, `mupdf` or `canvas` | Not installed |

* `app/CLAUDE.md` "Hard rules": frozen library list; "Python that imports or runs prototype code uses the **system** Python
  3.14.3 with `-B`"; the builder venv is only for the app's own Python. So a PDF reader **cannot be written in the builder's venv
  without an install** (a new pin), unless run as a child process under the system Python as the prototypes are (inferred; would
  put an unpinned, user-site library in the product's path, which `docs/upload/DESIGN.md:17` risk row about "user-site
  libraries" warns against).
* **Licence** (checked, plan `:328`): PyMuPDF is AGPL-3.0; the options are the Artifex commercial licence or an MPL/Apache
  reader. An internal tool behind the company's login may be able to use AGPL (inferred; not legal advice), but the plan flags
  it, and "client buys their project" (`:197` Share and sell) ships an offline bundle, not the reader. **Needs the owner's decision
  before any install.**
* Decision to take (not mine): which library, who pays, whether a new pin is approved. The owner approved the builder's venv on
  4 Nov (`requirements.lock.txt` header), so this is a repeat of that step.

### 2.5 Hours (inferred) and a safe first slice

The plan has no hours for tier 2 inside Phase 1 (Phase 3's flat-PDF tier is ~60-110 h, `:389`, for a harder job). My estimate for
the layered tier **~60 h hands-on (40-100 h)**: reader and `kind` (~20), width rule and layer names into the Layers step (~8), page
picker and scale control (~12), the keys and `drawing.json` fidelity (~8), tests on the one PDF (~12). The only test PDF is
the DH3 show house (104 pages); a second layered PDF from another office would be needed to say "general", as the detectors'
held-out rule requires (`detector/README.md` "Keep every new drawing held out", plan `:72`). **Needs a second file from the
3D team.**

---

## 3. The leftovers

### 3.1 BER section 5, R1-6 and what waits for the 3D team (checked)

`app/docs/contract-issues/BER.md:137-150` ("5. What is left") and `BE-GAPS.md:137-196` (section 6).

| # | Item | What it is | What it needs |
|---|---|---|---|
| 1 | **R1-6** (`BER.md:46`, `BE-GAPS.md:~165`) | A place's turn is stored **folded to [0, 180)**, so "Turn +90" on a desk drawn at 90 degrees stores 0 and the computer and phone on it turn the wrong way. A 3ds Max file is not harmed (its rows give followers their own places). | Keep the real turn in [0, 360), fold only to compare and draw. A change of BE-3.2's rule **in both languages**: Python `services/api/walkthrough_api/furniture_edits.py:115` (`fold(w, d, rot)`) and TypeScript `packages/viewer/src/furniture/effective.ts:81` (`foldRot`, used at `:98`), the shared case file, the card's direction field and the Send reader's comparisons. Tests: BER says "56 cases agree" between the languages (`BE-GAPS.md` item 4.7). Reviewed as "too wide for the review's targeted checks". My estimate **~6 h hands-on (4-10), ~1 h agent time** (inferred). It is a medium bug with a known fix: a good first item in the next batch |
| 2 | **Step BEM** (the 3D team's run) | The button's own parts: R3-1 (no file and a word when a scene has no furniture box), R3-2 (word when the Send made the point of an older scene), R3-3 (the point remembers it was made by a Send), R3-5 (word when the point is missing), R1-9 (the build's place of each box on the point), and R3-9 (the mark as `m:<15 numbers>` if 3ds Max reads a text starting with a number as a number). The reader already copes with R3-1, R3-3, R3-5 | The file is `max_send_block.py`, "BE0's frozen file; the early script the team is testing equals today's download byte for byte" (`BER.md:66`). **Cannot start before the team's files arrive** (`fixtures/boxes/max-send/3d-team/`, each `<name>.json` with `<name>.expect.json`). `test_the_3d_teams_file` (BEA-18) is skipped in a plain run and **fails under `WT_INTEGRATION=1` on purpose**. BEA-18 is a "must" and is not met (`BE-GAPS.md` section 1). Nothing inside 3ds Max has run: the table of untested MAXScript is `BE-GAPS.md` section 3. Plan next action 14 (`:569`) says the same |
| 3 | R4-2 | The offline template is not rebuilt by `npm run dev` (needs a frozen `package.json` hook) | **The owner runs `npm run build:offline:template` once** (`BE-GAPS.md:159-160`: the owner's template is of 12 Nov; until then the API refuses the client's offline file with 503 `offline_template_invalid`). Any later batch that changes the viewer (saved views would) needs the same step again. Not a deploy, but it is a command the owner runs |
| 4 | R1-10 | An old tab's heights could overwrite added kinds' heights | Not an issue locally (Vite reloads tabs on restart); matters only for a hosted build (Phase 2) |
| 5 | BE-7.2's figure; quadratic Send search | Design text says 7,000 boxes at 300 bytes; real rows are ~740 bytes, guard now 8 MiB (~11,000 rows) | Left as written; the search is quadratic in marked rows when every box moved differently (`BE-GAPS.md` 4.6) |
| 6 | Fold-in of rule changes into BE-DESIGN.md | New box's floor = where it stands (BE-10.4 step 6, R3-6), the PUT counter rule under If-Match (BE-7.1, R4-3), `no-boxes` refusal (BE-2.9 step 5, R3-1), `addedIds` in `carried-edits.json` (BE-4, R1-5) | Docs only, next time the main session edits BE-DESIGN.md |
| 7 | The fresh check of the fixes | Stopped on 8 Dec at the owner's request (`BER.md:152-160`): the fixes are proven only by their targeted checks | **The next batch's one full run and one review must look at the BER commit first** (`695a4d1`, the diff of that step). This matches the owner's rule of 8 Dec: test and review once at the end |

Smaller items in `BE-GAPS.md` section 4 (checked, none failing): 4.1 decided by BER; 4.2 a `kindEdits` entry equal to the drawing's
kind stays in the viewer's record if it comes from elsewhere; 4.3 Esc and the From 3ds Max panel; 4.4 the Max script tooltip text
(pinned by `DownloadsMenu.test.tsx:109-129`, `box-delete.spec.ts:590`); 4.5 the new `Viewer` and `FurnitureApi` members are
**optional** in the contract (BE0.md 4.1): "the main session may make them required"; 4.6 costs (1.8 s per GET / PUT at 2,000
added boxes of a supported kind); 4.10 old code cannot read the new `overrides.json` keys (500); 4.11 a race in
`tests/e2e/rooms.spec.ts` RA-12 point 3 (an `expect.poll` would harden it); 4.12 the test's message points at the draft
`docs/boxes/for-3d-team/FOR_3D_TEAM.md` instead of the final `docs/boxes/FOR_3D_TEAM.md`.

**Relevance to this batch (inferred):** saved views will add a new key to `overrides.json` or a new file; the BE saver's
If-Match / revision rules (`store/local.py:343-360`) and the "old code cannot read new keys" warning (4.10) apply. If saved views go
in `overrides.json`, a plain PUT of heights must keep the key (as `edits=None` keeps the five BE keys).

### 3.2 The door finder's two limits found on 24 Nov (checked)

`detector/README.md:303-310` ("Limits worth knowing", first bullet; details `detector/blind_run_pres3/README.md`, the cause table
at `:125-139`). The sixth drawing, held out, gave 13 of 13 for both finders on its new layout, so neither limit costs a door
there. Both are known, general, not fixed.

1. **Rule (b), "a swing cut by the view's crop", measures from the wrong edge on a sheet with a frame.**
   `detector/openings_v2.py:1088-1096` (`floor_edge`): the edge is the boundary of the **minimum rotated rectangle of all the floor's
   kept items**; `:1099-1102` (`on_edge`) tests the arc's open end against it within `CROP_TOL = 0.02` m (`:255`). A sheet frame drawn
   on a kept layer (here on layer 0, 3.5 m outside the crop) makes the rectangle larger than the crop, so the end is no longer "on the
   edge" and rule (b) does not fire. Rule (b) text: `openings_v2.py:129-133`. It was not needed on this drawing. A door that can
   be read only from a cut swing would be lost on such a sheet. Fix idea (inferred): take the edge from the drawing's walls (or
   the area box the staff chose on the Floors step, which the builder knows) instead of all kept items. Needs a drawing with
   a frame and a cut swing to prove it: there is none in the six.
2. **A pocket leaf parked with only 0.06 m inside the opening.** Both finders need **0.10 m** of a sliding or pocket leaf inside
   the gap (`openings_v2.py:211-217` `PARK_OVERLAP 0.15, PARK_APART 0.10, PARK_POCKET 0.8`, `:251` `PARK_CLOSED 0.10`; door
   finder 1 `detector/openings.py` has the same 0.10). In Pres-3 two pocket doors (P3-05, P3-07) are four loose `A-DOOR` lines
   each, parked fully in, so both finders read them as passages of the right width (scored right). On a copy with the leaves 0.05 m
   further out (0.11 m inside), both read sliding doors, but then **one pocket door is reported twice, once on each half of a
   0.5 m wall, and the two are not merged** (README `:309-310`; `blind_run_pres3/README.md:137-139`). Kind is wrong either way
   (a passage, not a door), width is right. Fix ideas (inferred): lower the overlap for leaves made of loose parallel lines
   inside a pocket; merge two openings on one wall run that share a leaf.
   **Hours (inferred): ~25-40 h hands-on for both with the usual held-out discipline** (the round's rule: general rules, every
   older drawing re-run, independent review: `README` "How the fixes were checked", `:85-95`); not in the plan; the plan's
   next action 16 is closed. It should wait for a seventh drawing so that neither is tuned to one file (plan `:72`: keep every new
   drawing held out).

### 3.3 Not mine, but in the same lists (checked, one line each)

* Plan next action 15, `:570` (Revit exports): ask the 3D team to put interior walls on their own layer; the suite's export needs
  layer 0 set to wall and 42 lines set aside by hand. A request to the owner / team, not code; "later, walls could be recognised by their
  shape" (the walls-by-shape option exists in the Layers step: plan `:5` earlier text "set-aside tool ... 'walls by shape'").
* Plan next action 11, `:566` (furniture models): the 3D team's 10-20 real models; the full test of the team's 8 bank models is
  done (3 Nov). This is the input of the furniture-models item (another mapper's role), not of mine.

---

## 4. Order and dependencies for the designer (inferred)

1. R1-6 (small, known, both languages, touches `furniture_edits.py` and `effective.ts`).
2. Saved views + tour + presentation mode (one contract change, a new `overrides.json` key or file, the viewer's views panel, the staff
   app list; Max cameras later). Check the BE saver first (3.1 end).
3. Layered PDF last in the batch: it needs the owner's decision on the library and licence (2.4), a new pin in a frozen list, a
   second layered PDF to avoid tuning to one file, and a contract change for `kind`. If the owner does not approve an install in
   this batch, design the reader as a plug-in at `read.py`/`step.py` and stop at the interface.
4. The two door finder limits wait for a seventh drawing. BEM waits for the 3D team.
5. All the batch's testing and review once at the end (owner, 8 Dec; `BER.md:152-160`). The first thing that run must look at is
   the BER fixes' commit, since their fresh check was stopped.

## 5. What I did not check

* Whether three's OrbitControls takes the arrow keys in Orbit (matters for presentation-mode keys).
* Whether door finder 2 or the builder's wall pairing work on PDF line work at all.
* The size of the staff-app side of saved views (the version page, `ViewerHost.tsx`), and whether the offline file embeds a new
  key without a change to `offline.py`.
* The Max script generator (`services/builder/walkthrough_builder/out/maxscript.py`) for where cameras would go.
* Licence advice: only the plan's own note (`:328`).
