# Contract issues and notes: M3c, the staff app's Finishes and Light panels (14 Dec 2026)

Work order M3c of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-3.1 items 2 and 3, FV-3.4 "The record", FV-3.6 "Light"),
branch `first-version-rest`. Web part only: the saver carries the record's `finishes` and `light`, the version page reads the
finish surfaces, and two panels at the left of the viewer ("Finishes..." and "Light...") edit them. Nothing was committed, pushed,
switched, stashed or deployed; no install; `app/data`, `app/dist` and the ports 5710 / 8710 were not touched; no server was started
(vitest over the mock API); `WT_TMP=%TEMP%\wt-m3c`.
**No contract change**: `packages/viewer/src/contracts.ts`, `docs/contracts.ts`, `apps/web/openapi.json`, `apps/web/src/api/generated/**`,
every package.json and config, and everything under `services/` are as they were. `VersionModels.tsx`, `LibraryPage.tsx`,
`apps/web/src/library/**`, `test/mock-api/library.ts` and `test/library/**` were not touched either.

## 1. What changed

| File | What |
|---|---|
| `apps/web/src/lib/sceneEdits.ts` | `finishes` and `light` are the 3rd and 4th scene members beside `looks` and `views`: `SceneBody`, `sceneEditsOf` (lenient read through the viewer package's `finishesOf` / `lightOf`), `hasScene`, `overScene`, `sceneBody` (the body rule), `mergeScene` (the 412 merge); new exports `roomKeyOf`, `faceKeyOf` |
| `apps/web/src/lib/useHeightsSaver.ts` | only the `SavedNow` type (`'finishes' \| 'light'`) and the comments: everything else already followed `sceneEditsOf` |
| `apps/web/src/lib/heightsOutbox.ts` | not changed (the saver stores `scene` / `baseScene` itself, `sceneOfEntryText`, and both go through `sceneEditsOf`) |
| `apps/web/src/lib/viewerProject.ts` | `ProjectModels.surfaces` (set on the project only when it holds a room); `modelHasRooms(model)`; finishes and light reach the project through `sceneEditsOf` |
| `apps/web/src/lib/finishesPanel.ts` (new) | pure: the panels' texts, the rooms as rows, `setRoomChoice`, `setFeatureWall`, the removals, `unmatchedOf`, `withMember`, and the light helpers (`wrapNorth`, `turnNorth`, `parseNorth`, `northAt`, `hourText`, `lightWith`) |
| `apps/web/src/components/FinishesPanel.tsx` (new) | the Finishes panel |
| `apps/web/src/components/LightPanel.tsx` (new) | the Light panel |
| `apps/web/src/pages/ProjectVersionPage.tsx` | loader (library for a version with rooms, finish surfaces), the two app-bar buttons, the side panels, `roompick`, the `tick` that moves when the scene changed without a panel |
| `apps/web/test/mock-api/core.ts`, `edits.ts` | PUT finishes / light (absent / null / object, shape 422 then `invalid_furniture_edits`), scene-only bodies, `strictIfMatch` 412, `getFinishSurfaces` + `setSurfaces` |
| `apps/web/test/fake-viewer.ts` | re-exports the viewer package's real matching and reading functions; `pickRoom(floor, at, face?)`; the create record gains `surfaces` |
| `apps/web/test/scene/finish-fixtures.ts` (new) | the hand-built `FinishSurfaces` (two floors; a named room with a ceiling, an unnamed room with none, a named room upstairs), the matching `spaces`, a library |
| `apps/web/test/scene/finishes-panel.test.tsx`, `light-panel.test.tsx`, `mock-api-finishes.test.ts` (new) | 31 + 24 + 13 tests |
| `apps/web/test/sceneEdits.test.ts`, `useHeightsSaver.test.tsx`, `viewerProject.test.ts`, `scene/version-scene.test.tsx` | extended (+21, +11, +4, +1 tests); five existing tests changed on purpose (section 4) |

## 2. The rules as built

* **Saver.** `changeScene` takes the four members. The PUT body (`sceneBody`) sends `finishes` and `light` as an object when the tab
  has the member; as an explicit `null` when the tab has none and the saved record (`baseScene`) has one; and leaves the key out
  otherwise, so every body of before is byte for byte what it was. The outbox entry keeps both members and a removal across a reload
  (the entry's `scene` has no key, its `baseScene` has the saved member, so the next saver sends the `null` again).
* **412 merge** (`mergeScene`, three-way over mine / base / theirs): finishes' `on` is mine if I changed it against the base, else
  theirs'; a room entry is keyed by (floor, at), a face entry by (floor, at, n), numbers to 1e-6; the merged list is THEIRS' list in
  their order, with each key I changed against the base replaced, removed or appended last; the caps are 500 and 1,000. The light is
  merged whole: mine if I changed it against the base, else theirs'. A removal made here (null) is kept through a 412 where the saved
  record still has the member.
* **Loader.** A version whose model has `spaces` (`modelHasRooms`) also reads the library (when it has furniture the library is read
  already) and `getFinishSurfaces` (`staleTime: Infinity`, `retry: false`); a 404 or any failure is `null`: no finishes, the page
  opens as it did. The viewer project gets `surfaces` only when they hold a room.
* **Finishes panel** (420 px, left of the viewer, Esc and the x close it; one side panel at a time with Light and From 3ds Max).
  No rooms: only the sentence "This version has no rooms (built before 11 Nov): a new version from the drawing gets them." The
  switch ("Finishes:" Off / By room names): on writes `{on: true}`, off removes the member. Rooms by floor (the floor's name), each
  row the room's name or "Room 12.4 m²" (outline area minus holes, one decimal); pickers Floor, Walls, Ceiling (Ceiling only when
  `ceilingZ !== null`); the first option "As its name says (<finish>)" ("as built" when the rule gives no finish of the library), then
  every finish with its colour swatch; a choice replaces EVERY entry that matches the room by ONE entry (`{floor, at: room.at, ...}`,
  the members merged, placed where the first replaced entry was, else last); "As its name says" takes a member away; an entry that
  names nothing is removed. A `roompick` selects and scrolls to the room's row; with a face it shows a "Feature wall" picker for that
  face (`{floor, at: face.at, n: face.n, finish}`); a room's feature walls are listed under it ("Feature wall (Wall 3 of 4): Oak")
  with Remove. Entries that match no room or face stay in the record and are listed at the end ("N saved choices match no room of
  this version") with Remove each. Every change goes to `viewer.setSceneEdits` (shows it, no event back) and to the saver's
  `changeScene`.
* **Light panel** (320 px). As built (member removed; the PUT sends `null`) / Daylight / Night; a first Daylight or Night starts at
  north 0 and 12:00. North: a compass card (SVG slider, needle) turned by dragging or the arrow keys (1 degree, Shift 15, Right and Up
  clockwise), and a number input 0 - 359.99 (a comma works; out of range is marked and changes nothing). Hour (Daylight only): a range
  6:00 - 18:00 by quarters shown "9:15". "Sun shadows" (Daylight only). The viewer follows at once; `changeScene` goes after 400 ms of
  quiet (`LIGHT_SAVE_MS`) or at once on release (pointer up, key up, blur, a mode button, the tick) and when the panel goes away; the
  saver's own 600 ms debounce comes after it, so a turn of the dial is on the server about a second after it settles.

## 3. Decisions the order did not settle

1. **A custom listbox for the pickers**, not a native `<select>`: an option cannot hold a colour swatch in a native select. The
   button shows the choice with its swatch; the list is `role="listbox"`, Esc closes it, a click chooses.
2. **The dial is a fixed compass card** (N at the top) **and the needle is the drawing's up** at the bearing `north` (so 90 puts the
   drawing's up to the east), which is the record's meaning (FV-3.6: "the compass bearing of the drawing's up").
3. **Light panel shows only what applies**: in As built no dial, number, hour or shadows; in Night no hour and no shadows. North,
   hour and `shadows` are kept across Day / Night switches (the record is never lossy by a mode click). Taking `shadows` away leaves
   the key out (the record keeps `true` only).
4. **Finishes "off" removes the whole member**, the room entries with it (the order said: off = removed / null). Turning it on again
   starts at `{on: true}`. The panel does not ask.
5. **`on` in the merge**: mine's if I changed it against the base, else theirs'. So another tab turning finishes off while this tab
   only edited entries loses this tab's entries (nothing to attach them to); a tab that turned it off keeps it off.
6. **The merged lists keep THEIRS' order**, this tab's new entries last (a stable, explainable result).
7. **Keys to 1e-6** for the room and face entries in the merge (the record stores `at` as sent; two tabs that picked the same room by
   different clicks have different `at`, so they are two entries; the panel's own writes always use the room's `at` / the face's key, so
   a room edited again replaces its entry).
8. **The 501st room entry or 1,001st feature wall is refused on the panel** with a sentence ("Not saved: a version keeps at most 500
   room choices."), nothing is changed or saved (`setRoomChoice` / `setFeatureWall` answer `null`).
9. **The library is enabled for a rooms-only version** through the page: `useVersionModels({enabled: detail.hasFurniture || hasRooms})`
   (VersionModels.tsx is not mine and was not edited); the loader's library for such a version is passed as the panel library when the
   hook has not answered yet.
10. **The fake viewer re-exports the REAL rules** (`faceOf`, `matchFinishes`, `nameWords`, `roomIndexOf`, `ruleOf`, `finishesOf`,
    `surfacesOf`, `lightOf`, `sunAt`, the two caps) from the viewer's pure scene modules: the web code imports them from the package,
    and the vitest alias sends the package to the fake in the files that opt in. Test files that do not mock the package load the real
    viewer, which works in happy-dom.
11. **`strictIfMatch` (default off) on the mock** so the existing tests, which rely on the mock not answering 412, are unaffected.
    When on it answers as the API does, **also for a version without furniture** (the API checks If-Match before its scene-only rule,
    routes/furniture.py).
12. **The mock's refusal text** for the caps copies the API's `{limit:,}` / `{len:,}` format ("more than 1,000 faces (1,001)").
13. **`lightKindEdits` stays outside the saver** (the order did not name it; M3a's fittings edit is another work order): `sceneEditsOf`
    does not read it and `overScene` keeps the viewer's own.
14. **The page's offset** for the panel is `viewerProject.model.offset` (`[0, 0]` while there is no project), the entries being in the
    drawing's frame and the rooms' outlines in the model's.
15. **Fixture**: the surfaces fixture's offset is bank v2's (`[1.212, 0.348]`), so the page tests serve the bank's real model with a
    `spaces` list added by the fetch intercept (no fixture model with rooms is in the mock's version list).

## 4. Existing tests changed, and why

Five tests pinned the behaviour this order removes ("the saver does not read finishes and light"); each now says the opposite, and
keeps its point with `lightKindEdits` as the viewer-owned member the saver still ignores:

| Test | Change |
|---|---|
| `sceneEdits.test.ts` "each key present only when not empty ... the other members are not read" | `finishes` and `light` are now read (and counted by `hasScene`); `lightKindEdits` and `heights` are not |
| `sceneEdits.test.ts` "the canonical comparison ..." | `sameScene({finishes: {on: true}}, {})` is now false; `lightKindEdits` is the member that is not compared |
| `sceneEdits.test.ts` "overScene: the viewer's own members other than looks and views stay ..." | four members are replaced, `lightKindEdits` stays |
| `useHeightsSaver.test.tsx` "a scene change that leaves the looks and views as they are (a finishes edit) is not saved" | renamed to the four members; a `lightKindEdits` edit is the ignored change |
| `scene/version-scene.test.tsx` "a takeover keeps the viewer's other scene members (finishes, light) as they are" | uses `lightKindEdits`; a new test beside it checks that a takeover brings finishes and light to the viewer and takes them away |

Besides: the fake viewer's create record gained a `surfaces` field (additive; no test compared the whole record), and
`mock-api/core.ts` / `edits.ts` gained the finishes and light checks (additive: a body without them is checked as before).

## 5. For the main session

* **Not run**: the full vitest suite, the e2e (Playwright) specs and the API tests, as the order says. The e2e specs of the version
  page see two new buttons ("Finishes...", "Light...") in the app bar beside Downloads; none was edited.
* The Light panel's live preview and the Finishes overlays are the viewer package's (FV2): the panels only call `setSceneEdits`.
  The fake viewer records it; whether the real viewer follows a dragged dial smoothly was not tried here (no browser).
* `heights-status` is not shown for a version without furniture (as before), so a failed finishes / light save on such a version
  shows only through the outbox (the entry stays in this browser and is sent at the next visit), as M2b's looks and views.

## 6. What was checked

* `npx vitest run --project web apps/web/test/sceneEdits.test.ts apps/web/test/useHeightsSaver.test.tsx apps/web/test/viewerProject.test.ts apps/web/test/scene apps/web/test/models apps/web/test/pages.test.tsx apps/web/test/heightsSync.test.tsx`: 10 files, **287 passed**.
* Beside it, the other web tests that load the version page or the fake viewer: `MaxSendPanel`, `hosting`, `upload-scaffold`, `be-mock`,
  `fake-viewer-be`, `deletes`, `ViewerHost`, `DownloadsMenu`, `smoke`, `furnitureEdits` (10 files): **113 passed**.
* `npm run typecheck` (viewer, viewer tests, web, web tests, e2e): clean.
* New tests: 105 in all (sceneEdits +21, useHeightsSaver +11, viewerProject +4, version-scene +1, finishes-panel 31, light-panel 24,
  mock-api-finishes 13): body rules (absent / null / object), the 412 merge (room key, face key, `on`, light whole, a removal kept),
  the outbox across a reload, the panels (no-rooms sentence, switch, pickers write and clear, "As its name says", a choice that
  replaces several entries, a deleted finish, the 501st / 1,001st refusal, roompick select and scroll, feature wall add / replace /
  remove, unmatched list and Remove, text-only names), the light (modes, As built removes, dial keys with Shift, drag, number, hour,
  shadows, the 400 ms debounce and the flush on release, on unmount and on a mode click), the page (surfaces read once, 404 and 503
  are none, the saved record starts viewer and panel, one side panel at a time, saves in one PUT, a 412 merge over the mock, a version
  without furniture saves finishes alone and light alone), and the mock API's own checks.
