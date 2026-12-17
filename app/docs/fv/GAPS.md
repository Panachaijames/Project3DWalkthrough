# The rest of the first working version (step FV): what is left open (14 Dec 2026; after the review, 17 Dec)

Written by the integration step FVI (docs/fv/FV-DESIGN.md FV-10) after the batch's one full run, from the notes of every step
(`docs/contract-issues/FV0, FV0b, FV1, FV2, FV5, FV7, M1a ... M6b`) and from the run itself. Plain words first; the details
after. The run, part by part, is in `docs/contract-issues/FVI.md`. The review (FVR, 14 - 17 Dec) has been through it: section 6 says what it moved; its record is `docs/contract-issues/FVR.md`.

## 1. In short

* **Built and proven in the app and the API** (the run of 14 Dec, section 5): the Library page (models, finishes, name rules),
  real models in place of the boxes with the four-way choice, Mirror, the budget line; finishes per room; light (As built,
  Daylight, Night) and the light fittings read from the lighting layer; a colour per structure kind; saved views and Present;
  the layered PDF as input; the offline file, the furniture list and the 3ds Max download carrying all of it.
* **Not proven: anything inside 3ds Max.** Every new MAXScript line (model properties, **Swap in models...**, **Add finishes...**,
  the structure-colour materials) is thin, in `try ... catch`, with its numbers worked out by Python, and has never run in 3ds
  Max 2025. **FVA-23 is a must and is not met**: it waits for the 3D team's run (`docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`) and
  step FVM. Section 3 lists the untested lines.
* **Not proven by a person yet**: every look-and-feel value that was set by eye (the sun's and the night's lights, the glow, the
  shadow tick, the colours of the fittings, the panels' wording) waits for the owner's look; software WebGL in Edge cannot
  time shadows or the four night lights (FV-11 risk 8). Section 3.
* **Not built, on purpose**: section 2.
* **Open points for the review (FVR)**, none of them a failing test of this run: section 4.

## 2. Not built, on purpose (FV-1, FV-13, FV-14)

* **Settings and looks**: no Ultra setting, no KTX2 textures (nothing installed can make them), no corner shadows (ambient
  occlusion: later, with Phase 2's performance tiers), no full lamp light at night (baked lighting, Phase 3).
* **Clicking and measuring**: no finish name on click, no measure, no pins, no option compare (Phase 3); no per-room quick jump;
  no thumbnails for saved views; no 3ds Max cameras for the views (Phase 3's export).
* **3ds Max**: the light fittings are not in the script and not in the Send file; the sun, the views and the cameras neither.
* **Light fittings**: a fitting kind cannot be given a library model yet (the choice is checked, saved and carried, and nothing
  draws it: FV5 decision 7); rings of arcs (the suite's 0.55 m groups) are not read; a mirrored block reads as its unmirrored
  twin; nothing in the Floors step turns the fittings off for a new draft (the option `lights` is `'read'` for every new draft).
* **Finishes need rooms**: the five versions built before 11 Nov have none (a new version from the drawing gets them; the hotel
  has no drawing). Versions built before 9 Nov have no block placements: their models stand on their boxes, turnable by 90
  degrees.
* **The layered PDF** has lines only, no blocks: furniture and doors are read from their lines, as in a DWG without blocks (DH3
  gave 425 pieces and 82 openings, FVR, 14 Dec), and only one real test file exists (DH3): the reader is not called general.
  A scanned PDF gives nothing to read; a font with no ToUnicode map gives codes in place of room names.
* **Finishes, light and colours start "as built"** in every version (one click turns them on; a later version carries them).
* **Phones and tablets** stay parked (the owner's rule of 19 Oct).

## 3. What has not run, and what waits for a person

### 3.1 The 3ds Max side (FV-11 risk 16; FVA-12 proves the text, not the behaviour)

| Part | What the text does | What nobody has seen |
|---|---|---|
| Model marks | After Build (and "Furniture boxes only") each box that shows a library model gets the user properties `BB_model` and `BB_ins` | `setUserProp` on those boxes in a real scene; the table's numbers (the model's frame in its box's frame) |
| **Swap in models...** | `getSavePath`, `mergeMAXFile ... #mergeDups #renameMtlDups #neverReparent quiet:true` once per file, a plan-centre-and-base move for a 'centre' model, `maxOps.cloneNodes ... #instance`, layer `BB_<floor>_Models`, the previous swap deleted first | everything: that a merged file is found by its name, that materials are not renamed or doubled, that instances stand right way round and mirrored where Revit flips a family, that a second press replaces |
| **Add finishes...** | one editable spline + Extrude (output Mesh, never Editable Poly) per finish surface on `BB_<floor>_Finishes`, 5 mm thick; the material `BB <finish name>` taken from the scene when one has that name | the geometry in a real scene (cuts at doors and windows, the 5 mm offsets), the material lookup, the replace-on-second-press |
| Structure colours | the materials `BB Look <Word>` appended after `append BB_mats`; the case lines of the kinds in `fn BB_part` renamed to them; glass keeps `opacity:30 specularLevel:60 glossiness:60` | that the colours show after Build and that the glass stays see-through |
| Texture carriage | none: the Max side keeps its own maps by material name | whether the team's V-Ray / Corona swap by name works as the note says |

The text's own checks are green (`test_fv_max.py`, `test_fv_max_finishes.py`: every anchor found once in all seven furnished
scripts, ASCII, CRLF, balanced, today's bytes when no FV data). FVA-23 passes only when the team's files and messages say so;
their files become tests (step FVM).

### 3.2 Values and behaviour set by eye (the owner's look)

* **The sun**: the direction formula (north typed, hour in quarters from 6 to 18), the Daylight and Night colours, the night's
  dark sky `#141a26`, hemisphere 0.3, the four lamps and where they stand, the glow of a fitting; the "sun-shadows" tick. The
  formulas are tested; whether they look right is not.
* **The panels' words and sizes**: the Finishes and Light panels, the Views slot, the budget line's amber and red (2 M triangles
  is the design's number, not measured on the office PC's GPU), the icon-only app-bar buttons below 1,536 px.
* **Frame rates with models, shadows and four lights** on the laptop's real GPU (software WebGL in the tests runs at 10 - 20
  fps and no timed check was made of the new parts, FV7's specs are untimed).
* **The Library page's import on the real 3D team files** beyond Chair.glb and the eight files of 3 Nov (acceptance tests on
  them pass here when the files are on this PC); the team's 10 - 20 models will show what the import does with textures.
* **A real JPEG or PNG added as a finish picture** (the canvas re-encode) has only run against a fake in happy-dom; no browser
  spec adds a finish with a picture (M3d section 7).

## 4. Open points for the review (FVR), from the steps' notes

1. **Optional members of the contract** (FV0 4.2): `Viewer`, `FurnitureApi`, `ViewerContext`, `TestHookHost` gained members that
   are optional only so the other steps' typed literals compiled; the viewer and the fake viewer have every one, so they may
   be made required (as BE0 4.1 asked after step BE).
2. **Frozen texts that under-describe**: `PiecePlace.rot`'s OpenAPI description still says [0, 180) (a place keeps its real turn
   since 8 Dec; changing the text is not an additive change); the upload routes' decorators and the generated client's doc
   strings say "DWG or DXF" (a PDF is a third kind); FV-2.5's text names `packages/viewer/test/fixtures/fv/choices.cases.json`
   where the file is `fixtures/fv/choices.cases.json`.
3. **The saver's workarounds** (M2b, FV2 item 18): `heightsOutbox.ts` drops unknown fields on read, so the saver reads `scene` /
   `baseScene` back itself; `conflictOf` drops looks and views, so the merge reads `ApiError.details`; `ViewerHost` has no
   `scenechange` prop, so the page subscribes in `onCreated`. Kept for now.
4. **Carries that list nothing**: since the review (FVR, R1-2) a view or a finish entry follows its floor as the added boxes do
   (a renamed floor of the same stack keeps them); only one whose floor has no floor of its stack left in the new version is
   dropped, silently (FV-5 said listed);
   finishes and light carry as they are and an entry that matches no room stays (the panel lists the unmatched ones); looks
   carry as they stand and the light kinds' edits by kind key. A finish deleted from the library stays in the records that
   chose it, by key.
5. **Light fittings** (FV5 section 9, M6a section 6): the tower's six floor lamps were measured on the app reader's cache and
   hold on the prims cache (this run, `test_fv_lights.py`); the suite's loose layer gives 4 downlights and 2 ceiling lights, 7
   groups no fitting; a `model` on a kind is checked for its form only; the 3ds Max script has none.
6. **The PDF** (FV5 section 4): a page change makes no new suggestions and no new floors (staff add a floor on the Floors step);
   a room drawn as two rings is read as two outlines and left out; hatching on its own layer is suggested `wall` by its name and
   adds nothing wrong on DH3 (it lies inside the wall bands); `A-COLUMN*` layers match no column rule; the page-on-page
   alignment assumes the sheets were plotted alike.
7. **A lone surrogate** in a view's name, a piece's name or a custom kind's label gives a 500 (`jsonio.dumps_pretty` encodes to
   UTF-8): pre-existing, found by M6a, not touched.
8. **Hanging on the live site**: the owner's server runs the code and the screens as they were when it started; after the
   merge the owner builds the screens and the offline template and restarts it (section 6 of STATUS), or the version page's new
   members will be refused by the old API and the client link will refuse a model's offline file (a template without FV's
   word is refused with a sentence).
9. **A box's choice of a model that was later deleted from the library** shows the box with a note; the record keeps the key.
10. **The review of 8 Dec's remaining two problems** (the box editing review's left-overs, `BER.md`) and the one
    `test_be_review.py` strict xfail (`test_h3_f7_second_send_after_the_point_was_remade`) wait for the 3ds Max button's own
    change (step BEM, with the team's run).

## 5. What the one full run showed (14 Dec)

The whole batch ran once on 14 Dec (13:54 - 16:13; `docs/contract-issues/FVI.md` has every command and figure):

* **Passed:** types (0 errors), unit 2214 (141 files), API 1770 (+1 skipped, 1 designed xfail), builder 1254, the acceptance
  runner (eleven prototype checks, the old and the new-rule builds, the walks, the stairs: all as on 25 Nov), the browser
  (357 of 386, the 12 stairs tests again alone: 50 of 50, the mock arms 13, the prototype's furniture spec 64), the harness
  (85 of 86), the API's additive checks against four bases (59 operations) and `gen:api`, twice, byte for byte.
* **Three old checks went red** (FVI.md section 3, items 1 - 3); the review's fixers took them and all three are green
  since 17 Dec (section 6):
  1. `tests/e2e/furniture.spec.ts:303`: "the furniture list is last in the panel" is no longer true on purpose (the panel's
     last slot is now `lights`, `ui/panel.ts:24`): a stale pin.
  2. `tests/e2e/web.spec.ts:399`: a clean console. Every load of a version with furniture but no `source/pieces.json` (the
     seeded versions, and versions built before 9 Nov) logs a 404 for `getPlacements` (`ProjectVersionPage.tsx:157`): **a
     small real fault**, console noise only.
  3. The harness `box-edit.spec.ts:182`: a typed side swap turns the box to 225, not the folded 45, since the review's R1-6:
     a stale pin that FV-9.3 does not name.
* **What the run could not prove:** the 3ds Max side (section 3.1 above); a browser test of walking into a model's box and of
  a replay with models (FV-9.2 names a harness `models.spec.ts` that was never written; the unit tests and the leak case
  cover it); the stored scripts of the 9 Nov copy of the acceptance store (the copy was emptied by Windows) and that store's
  checksum list.
* **Moved on purpose:** the Revit suite's saved model (`567e213ba806`, `4cc3e363be1a`) now holds its six light fittings; without
  those two keys it is byte for byte the 9 Nov model. The client's panel is a line taller (the Present row).

## 6. Where to look

* The run: `docs/contract-issues/FVI.md`. The design: `docs/fv/FV-DESIGN.md` (FV-9.2's table). The steps' notes:
  `docs/contract-issues/FV0.md, FV0b.md, FV1.md, FV2.md, FV5.md, FV7.md, M1a ... M6b.md`.
* The 3D team's note: `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`. Their run, when it comes: step FVM (`docs/contract-issues/FVM.md`).
* The plan and the product doc are the main session's.

## 6. After the review (FVR, 14 - 17 Dec)

The review found 40 problems, 37 real (4 high, 11 medium, 22 low); `docs/contract-issues/FVR.md` lists every one. What it
changes in this file:

* **Fixed, so no longer open:** the three red checks of section 5; a finish deleted from the library no longer blocks the
  saves of the versions that chose it (section 4 item 4's last sentence still holds: the record keeps the key); a new finish
  never takes a deleted one's key; a view and a finish entry follow their floor through a level correction (section 4 item 4);
  a lone surrogate in a PDF's text (the PDF half of section 4 item 7; the API's half, a name typed by staff, stays); a PDF
  that draws too much is refused with a sentence; applying a 3ds Max file keeps the model choices; Present stops box editing;
  a version without furniture shows its save state.
* **New open points:**
  1. A half turn made in 3ds Max (90 degrees for a square box) is not seen by the Send reader (R4-2): with the 3D team's run.
  2. A version made before 9 Nov 2026 is not asked for block placements, by its date: a flag in the version detail would be
     the clean answer, at the next contract change.
  3. At 1366 px a quiet budget line is not on screen once a count of edits shows in the app bar (an amber or red one always
     shows); on a version without furniture the Downloads menu's waiting words still speak of furniture.
  4. The store in Supabase has no warning near the free plan's 1 GB and only a manual clean-up (R6-10): with the Cloud Run batch.
