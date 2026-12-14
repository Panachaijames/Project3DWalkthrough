# Contract issues and notes: FV2, wall colours, saved views and Present (started 11 Dec 2026)

Written by the main session (the owner's rule of 11 Dec: complex work by the main session, simple well-specified jobs by
Sonnet). FV-4 "Wall looks" and FV-5 "Saved views" of docs/fv/FV-DESIGN.md, across the viewer (main session), the API (work
order M2a by Sonnet, its own note `M2a.md`), the staff app (work order M2b by Sonnet) and the 3ds Max download (main
session). Branch `first-version-rest`; nothing pushed or deployed; `app/data`, `app/dist`, ports 5710 / 8710 (the live site)
untouched. **No contract change**: every type used (`Looks`, `LookGroup`, `SavedView`, `SceneEdits`, `SceneApi`, the
`views` slot, the events) is FV0's; the two `contracts.ts` copies gained only `ViewGo`, `ModesApi.view?` /
`goToView?` and the root flag `'present'`, byte-equal in both copies (`node tools/check-openapi-additive.mjs`).

## 1. What changed

| File | What |
|---|---|
| `packages/viewer/src/model/looks.ts` (new) | the seven groups, their labels (the slabs are "Floors"), `lookGroupOf(kind)`, the colour check, `lookRuns` |
| `packages/viewer/src/core/build.ts` | each merged mesh keeps `userData.wtvLookRuns`: (group, first vertex, count) runs, so a colour reaches only its group's vertices |
| `packages/viewer/src/scene/{index, looks, views, present, css}.ts` | the scene module: the colours (legend block and staff palette), the Views slot, Present |
| `packages/viewer/src/modes/{index, input}.ts` | `view()` and `goToView(v)` (Orbit, Walk, Ghost); Present's keys paused in the modes |
| `packages/viewer/src/ui/panel.ts`, `test/harness/context.ts` | the slot orders with `views` after the legend, `lights` last |
| `services/api/walkthrough_api/max_fv.py` | `add_looks`: the colours in the 3ds Max script, with or without furniture |
| `services/api/walkthrough_api/{fv_scene.py, routes/furniture.py, views.py, store/local.py}` | M2a (see `M2a.md`) |
| `apps/web/src/lib/sceneEdits.ts` and the saver | M2b (section 5) |
| tests | `packages/viewer/test/unit/scene/{looks, views}.test.ts` (31), `services/api/tests/test_fv_scene.py` (M2a), `test_fv_max.py` (+5), the four pins below |

Pins changed on purpose (each named by FV-9.3 or a new slot): `modes-dom.test.ts` (the ModesApi keys gain `goToView`,
`view`), `ui/panel.test.ts` and `scaffold/context-dom.test.ts` (the slot orders), `scaffold/fv0-tracers.test.ts` (the scene
now answers an API; it uses `makeTestContext` because the kit root is a stand-in), and in the API
`test_fv0_scaffold.py::test_the_3ds_max_download_is_unchanged_with_the_tracer` (its saved record no longer holds `looks`,
which now change the script on purpose; `test_fv_max.py` answers for them; modelChoices 'box' and finishes still leave
the bytes as they were).

## 2. The colours (FV-4)

1. **Vertex colours, edges unchanged.** A colour adds a per-vertex `color` attribute to the merged meshes that hold the group
   and turns the material's `vertexColors` on (its colour white); clearing every colour puts the built material back. The
   slab plates (one material each) take `material.color`. Edges, the selection colour and the furniture boxes do not move.
   A mesh whose runs do not add up to its vertex count is passed over (nothing breaks, it keeps its colour).
2. **Glass stays glass.** A tinted glass or balustrade mesh keeps its transparency in the viewer; in 3ds Max the look
   material of a see-through line keeps the generator's glass settings (section 4).
3. **Clients see the colours, not the palette.** The legend's "Structure colours" block shows for clients only when some
   colour is set; staff (`editBoxes`) get the palette (fixed swatches, a picker, "Back to the drawing's colour"). The
   selection magenta `#ff2bd6` is refused with a sentence.

## 3. Saved views and Present (FV-5)

4. **The Views slot sits after the legend**; the Lights slot comes last (it is FV-3's and still empty).
5. **Save view is in three places**: the Views slot, the Camera panel (after Picture) and the Walk / Ghost HUD (before Exit),
   because the side panel is hidden in first person.
6. **A view stores the drawing's frame**: x, y as the DWG (three's x plus the offset, minus z plus the offset), z above the
   floor's level; mm for points, 0.01 degree for angles, lens 0.1 mm, eye 0.01 m; the yaw in [0, 360).
7. **Going to a Walk view on a landing climbs** (`surfaceUnder`); a spot that is no longer free moves to the nearest free
   place within 1.0 m ("moved"), else the view opens where it was saved and says so ("blocked").
8. **Present starts at the view last gone to, else the first, and does not wrap.** PageDown / PageUp step (and the arrow
   keys in Orbit); Esc ends it outside pointer lock; leaving full screen ends it; the bar shows "◀ i / n name ▶ ✕".
9. **Clients see Present** (the tour is theirs to watch) but not Save, rename, order or delete.
10. **A carried view whose floor has no pair is dropped silently** (FV-5 said "listed"): the carry's list
   (`carried-edits.json`) counts boxes, and the staff app reads every row as a box (M2a decision; `M2a.md`).

## 4. The colours in the 3ds Max download (14 Dec)

11. **Where**: after the models, with or without furniture (`routes/downloads.py` already calls `max_fv.rewrite` on a version
   without furniture when `max_fv.wants` sees `looks`). For each coloured group, the case lines of its kinds in
   `fn <PX>_part`'s `case kind of` block name a look material, and that material is appended after the last
   `append <PX>_mats` line. A kind the script does not have is passed over; a group none of whose kinds it has adds nothing.
12. **The groups' kinds** are the viewer's (`LOOK_KINDS` = `model/looks.ts` GROUP_OF): walls = wall, sill, parapet, low,
   builtin; glass = glass, pane; columns = column, post, mullion; lintels = lintel; slabs = slab, deck; railings = railing,
   balustrade; stairs = step, tread, landing. Single lines and ceilings are in no group.
13. **The names**: `<PX> Look <Word>` (the viewer's label: Walls, Glass, Columns, Lintels, Floors, Railings, Stairs); a line
   whose own material is see-through (its material line has `opacity:`) takes `<PX> Look <Word> Glass` with the generator's
   glass settings (`opacity:30 specularLevel:60 glossiness:60`); the glass group's is plainly `<PX> Look Glass`. The layers
   and the objects stay as they are; nothing is converted.
14. **The anchors**: `fn <PX>_makeMaterials =` once, its `append <PX>_mats` lines one run in the generator's form, `fn
   <PX>_part` once starting with its `case kind of` block, each case line in the generator's form and each kind once, every
   case line's material among the materials; the colours not there already. Else 500 `store_error` ("the 3ds Max script does
   not match its model"). All eight stored scripts of `app/data` (both line formats, old `PS_Walls` layers included) take
   all seven colours in a read-only dry run.
## 5. The staff app saves them (work order M2b, Sonnet; its own note `M2b.md`)

16. **Same saver, not the same undo**: the viewer's `scenechange` goes to the heights saver (`changeScene`); looks and views
   travel in the same PUT, debounce, outbox entry (`scene`, `baseScene`), 412 merge (looks per group, views per id, this
   tab's own changes first) and adopt, but they are not furniture edits and are not on Ctrl+Z (FV-3.4). A body without
   scene edits is exactly what it was.
17. **A version without furniture** saves `{heights: {}, looks?, views?}` only, which M2a's scene-only PUT takes.
18. **Worked around in M2b's own files** (reviewed, kept for now; FVR may move them): `heightsOutbox.ts` drops unknown fields
   on read, so the saver reads `scene` / `baseScene` back itself; `conflictOf` drops looks and views, so the merge reads
   `ApiError.details`; `ViewerHost` has no `scenechange` prop, so the page subscribes in `onCreated`.

19. **Views never reach the script** (`SCRIPT_MEMBERS` has no `views`): a version whose record holds only views downloads its
   stored script byte for byte. With no colour saved, every download is as before.

## 6. Finishes, first part (14 Dec; FV-3.1, FV-3.3, FV-3.4)

20. **The matching rules** (Q1 - Q6 of `fixtures/fv/finish-match.cases.json` settled as M6 - M10, six new cases, 18 in
   all; `packages/viewer/src/scene/match.ts` and `services/api/walkthrough_api/fv_finishes.py` pass every one): a room's
   name is A-Z lower-cased and split at every ASCII character that is not a-z0-9, and a rule word takes a name word that
   STARTS with it ("bath" takes "Bathroom", "wc" takes "WC2", "hall" does not take "STAIRHALL"); the first rule in the
   list wins; entries apply in the record's order (the later wins, per member); overlapping rooms: the first in plan order;
   several faces in reach: the nearest key; a finish the library lacks counts as absent (the name rule's, else as built)
   and the entry still counts as matched. The library refuses a rule word that is not one such word (M3a).
21. **The library's finishes** (work order M3a, Sonnet; `M3a.md`): ten seeded finishes and seven seeded name rules, shown
   before any write. The main session added: an index with no name rules was saved before the finishes existed (since
   M3a a saved index always keeps the default row), so it takes the seeded rules, and the seeded finishes when it has none.
22. **The finish surfaces** (`surfaces.py`, `getFinishSurfaces`; the main session): as FV-3.3, with two readings made
   explicit. Columns and posts count as walls (their faces in a room take the room's walls finish). An opening cuts a face
   when its centre is within half its wall's thickness + 5 cm of the face line (the opening's point is on the wall's middle
   line, so "within 5 cm of the face line" would miss walls thicker than 10 cm). Faces shorter than 5 cm and pieces under
   1 cm are left out; a ring is walked from where a face begins, so no face is split at the ring's first vertex. Cached as
   compact JSON at `<cache>/surfaces/<model sha1>-1.json` (the number changes when the rules do). On the stored versions:
   test-bank v2 29 rooms, 266 faces; test2 13 rooms, 141 faces; under 0.1 s each. Every room's key and every face's key
   finds itself through the matching (tested on both fixture versions).

## 7. Finishes and light, second part (14 Dec; FV-3.4, FV-3.5, FV-3.6)

23. **The record** (work order M3b, Sonnet; `M3b.md`): `finishes` and `light` through the furniture PUT, the answers, the
    412's details, the scene-only body and the carry. Left out keeps the saved member, an object replaces it, an explicit
    JSON `null` removes it (finishes cannot be `{}`: `on` is required). Finish keys are checked against the library as it
    stands now; the floors against the version's. The lenient readers keep a finish deleted since (rule M10 shows the name
    rule's). **Changed by the main session after M3b**: the carry re-keys the finishes' floors through `floor_map`, as the
    views' (a key names another floor after a floor is added in front), and drops an entry whose floor has no pair, so it
    can never match a room of the floor that took its key; the old model is read only when there are views or finish
    entries. M3b's three carry tests were updated for it.
24. **The viewer's overlays** (`scene/finishes.ts`): one group `<key> finishes` per floor group, meshes merged per finish
    (floors at level + 3 mm, ceilings at `ceilingZ` facing down, wall pieces 2 mm into the room facing it), one material per
    finish shared by every floor, `polygonOffset` -2, textures tiling at their real size. Floors with the Plates tick,
    ceilings in Walk / Ghost with the Ceilings tick, nothing while the replay runs. Wall pieces follow Build settings: a room
    without a ceiling scales them by H / H0 (as the walls), a room with one cuts them at H. `Viewer.setLibrary` reaches the
    scene module too (a seam of `SceneModule`, beyond `SceneApi`, held by `viewer.ts`).
25. **The room pick**: staff, Orbit, a plain click (the furniture's click rules). The nearest of the shown floors' plates,
    their walls (as blockers) and the wall pieces: a piece gives its face (the face line nearest the point, seen from the
    room side); a plate the room containing the point; a wall nothing. `roompick` carries the room's key `at` (and the face's
    `at`, `n`), drawing frame. Emitted whether finishes are on or off (the panel decides).
26. **The light** (`scene/light.ts`): As built changes nothing and is put back exactly (the context's two lights are found
    by type, so `core/context.ts` is unchanged). Daylight: RoomEnvironment at 0.35, hemisphere 0.85, the sun on FV-3.6's
    path turned by north, 0.9 - 2.4 by its height and warmer when low. Shadows: PCF (three 0.186 dropped PCFSoft), 2,048,
    radius 3, fitted to the shown floors; opaque meshes cast and receive, overlays receive only; flags put back when off;
    meshes that come later join every 60 frames. Night: dark sky, hemisphere 0.3 blue, sun at 0 (kept in the lights: no
    recompile), four point lights made at the first night only. **Fallback until the fittings (FV-3.7) exist**: the lamps
    go to the rooms' key points 0.3 m under their ceiling (or the wall height), nearest the eye or orbit target, every 10
    frames; with no rooms, one lamp goes with the camera. Every value is set by eye and waits for the owner's look.
27. **Lenient reads in the viewer** keep members the API's lenient readers would refuse (an unknown member is ignored, not
    fatal) and normalise the light (north into [0, 360), the hour to quarters in 6 - 18); the API never stores such values,
    so the two agree on everything the PUT lets through.
28. **The offline file** (`offline_finishes.py`, the main session): with finishes on and rooms, the payload's `library`
    carries `materials` (only the finishes the rooms show, by `fv_finishes.match_finishes`, textures as `data:` URLs; a
    texture whose blob is missing is left out) and `nameRules` (as saved), and a new `surfaces` key carries the surfaces.
    **A Night light carries the surfaces too** (the lamps stand at the rooms' key points: a client sees the night the staff
    saw); FV-3.8 named only "when finishes are on". A file with finish surfaces wants a template holding the word
    `finish-surfaces/1` (`offline.VIEWER_OF_FINISHES`), else 503 as for the models. Without finishes and without a night
    light, the bytes are today's.
29. **The 3ds Max finish objects** (`max_fv.py`, FV6's file, written by the main session as FV6's step was folded in):
    with finishes on and rooms, the download gains an "Add finishes..." button (after "Collapse all now"), its handler
    (before `on col pressed do`, reading the levels and the shift with BUILD's own two lines) and a block before the
    window. A press makes one LIVE object per surface (the model's shape function + Extrude, output Mesh; never Editable
    Poly) on `<PX>_<floor>_Finishes`: each floor 5 mm on the slab, each ceiling 5 mm under the ceiling (its top where the
    viewer's overlay sits), the wall pieces as 5 mm plan rectangles in front of their faces, cut as the viewer cuts them.
    Which finish each shows is `fv_finishes.match_finishes`, as the viewer and the offline file. Each takes the material
    `<PX> <finish name>` (ASCII, made unique): the scene's material of that name when there is one, else a Standard one
    with the finish's colour; a second press deletes the objects the first made (`<PX>_finishOf`). Textures are not
    carried (the Max side keeps its own maps by material name). Never run in 3ds Max: FVM decides. Without finishes the
    bytes are today's (`tests/test_fv_max_finishes.py`).
