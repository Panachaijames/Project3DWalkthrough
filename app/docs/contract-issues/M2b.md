# Contract issues and notes: M2b, the staff app's looks and views (14 Dec 2026)

Work order M2b of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-4 "Wall looks" and FV-5 "Saved views"), branch
`first-version-rest`. Staff app part only (it ran beside the viewer's scene work and the API's M2a). Nothing was committed, pushed,
switched, stashed or deployed; no install; `app/data`, `app/dist` and the ports 5710 / 8710 were not touched; no server was started
or stopped, no browser run (vitest only). **No contract change**: `HeightsUpdate.looks` / `views`, `HeightOverrides.looks` / `views`,
`Looks` and `SavedView` are the generated client's (FV0); `contracts.ts` was read, not edited.

## 1. What changed

| File | What |
|---|---|
| `apps/web/src/lib/sceneEdits.ts` (new, pure) | `sceneEditsOf` (the lenient read: `looksOf`, `viewOf`, `viewsOf`), `sceneBody`, `mergeScene`, `sameScene`, `overScene`, `hasScene`, `LOOK_GROUPS`, `MAX_VIEWS` |
| `.../lib/useHeightsSaver.ts` | `changeScene` / `settledScene` / `onRemoteScene` / `baseScene` on the core and the hook; the PUT's sixth argument `scene`; the outbox entry's `scene` and `baseScene`; the 412 merge, the adopt, the answer's comparison; `sendUnsent` carries them; `readUnsentWithScene`, `readUnsentScene`, `sceneOfEntryText` |
| `.../lib/viewerProject.ts` | `toViewerProject` / `buildViewerProject` take an eighth argument `scene` (the unsaved looks and views); else the version detail's; `looks` and `views` set only when not empty |
| `.../pages/ProjectVersionPage.tsx` | listens to `scenechange` (only when the viewer has `getSceneEdits`), starts the viewer with the unsaved or saved scene, `onRemoteScene` -> `setSceneEdits`, a re-created viewer brought to the saver's scene |
| `test/mock-api/edits.ts`, `core.ts` | looks and views kept on the record, answered, checked as M2a's `fv_scene`; scene-only PUT for a version without furniture; `setScene` |
| `test/fake-viewer.ts` | `getSceneEdits`, `setSceneEdits`, `scenes`, `changeScene` (fires `scenechange`), the project's scene in the create record, `setFakeSceneSupport` (reset with the rest) |
| tests | `sceneEdits.test.ts` (new, 25), `useHeightsSaver.test.tsx` (+16, 36 in all), `scene/version-scene.test.tsx` (new, 18) |

## 2. The rules as built

* **Lenient read** (`sceneEditsOf`; the answer, the 412's details, the outbox, the viewer's event): `looks` only the seven groups with
  a lower-case `#rrggbb` that is not `#ff2bd6`; `views` entries of the SavedView shape (id `v[1-9][0-9]{0,8}`; name non-empty and at
  most 60 characters after trimming; mode; floor and floors non-empty texts; `at` and `target` three finite numbers; yaw, pitch, lens
  and `eye` finite; `straight` exactly true; a `null` optional member is an absent one), a repeated id keeps the first, at most 50;
  each key only when not empty; a deep copy. **Ranges are not checked** (rule 1 says finite): the API refuses a yaw of 400.
  `finishes`, `light` and `lightKindEdits` are not read (they belong to the finishes and light order).
* **PUT body** (`sceneBody(tab, saved)`): `looks` when the tab's or the saved record has some (`{}` clears), `views` likewise (`[]`);
  neither key otherwise. The core sends it only while the scene is dirty, so a heights-only or furniture save sends no scene member
  (the server keeps what a body leaves out); the argument lists of every earlier PUT are unchanged (tested with `toHaveLength`).
* **412 merge** (`mergeScene(base, mine, theirs)`), as the order's rule 3. Two tabs that each added a view with the same new id: this
  tab's entry stays, the other is lost (deterministic; the viewer mints the ids).
* **Saver**: `changeScene` makes the scene dirty and sets the same `pending` / `unsaved` marks as `changeEdits`, so the same
  debounce, outbox, retries, flush on unmount and pagehide apply. A scene-only change leaves heights and furniture edits as they are
  and the other way round (tested); both in one debounce go in one PUT, the scene last. After a save, a 412 merge or an adopt the page
  is told (`onRemoteScene`) only when the result differs from what the tab shows (canonical comparison, numbers to 1e-6). The state's
  `editsUnsaved` is **not** set for scene edits (it names the furniture edits in the Max script's tooltip); the three downloads
  already wait for any save in progress.
* **A version without furniture**: the saver runs for it already; a scene-only save is `{heights: {}, looks?, views?}` with no
  `pieceEdits` and no furniture member (tested through the page and the mock). The page still hides the saver status without
  furniture; a failed save keeps the change in the outbox and retries, never throws.
* **Page**: `scenechange` -> `saver.changeScene(e.edits)`; the listener is set in `onCreated` (ViewerHost is not mine: it has no
  prop for the event) and taken off with the viewer and with the page. `onRemoteScene` gives the viewer
  `overScene(viewer.getSceneEdits(), edits)`: its `looks` and `views` replaced, every other member (finishes, light) kept, so the
  plain `setSceneEdits` never wipes what this module does not carry.
* **Mock API** (as M2a's `fv_scene`): `looks` / `views` left out or `null` keep, a value replaces, `{}` / `[]` clear; the request
  model's own 422 first (Looks takes no other key, SavedView no other member, a mode of the three, `straight` only true, `at` and
  `target` three numbers, the types), then `invalid_furniture_edits` `{problems, count}` for the rules pydantic has not (colour,
  ranges, floors of the version, ids, names, the 50, uniqueness); looks are raised before views, after the furniture record's
  checks; names stored trimmed, nothing rounded. A version without furniture takes a PUT with `heights` empty, every furniture
  member empty or left out and `looks` or `views` sent (M2a's decision 1); any other body, and the GET, stay 404 `no_furniture`.

## 3. Decisions and odd things

1. **The outbox is outside my files.** `lib/heightsOutbox.ts` (`parseUnsent`, `UnsentEntry`, `SavedBase`) reads the furniture record
   only and drops other keys, and `api/client.ts` `conflictOf` drops `looks` / `views` from a 412's details. I did not touch either:
   the saver writes `scene` (the tab's unsaved edits, `{}` = all taken away) and `baseScene` (the saved ones the entry was typed over,
   when not empty) on the same stored entry (`JSON.stringify` keeps them), reads them back itself (`sceneOfEntryText`,
   `readUnsentWithScene`; the key is `UNSENT_PREFIX` + `<projectId>:<version>`), and takes the 412's scene from `err.details`.
   `sendUnsent` (main.tsx) gets them the same way. Entries without a scene are byte for byte what they were. If the main session
   prefers, `parseUnsent` / `UnsentEntry` / `conflictOf` can carry `scene` / `baseScene` / `looks` / `views` and these helpers go.
2. **Line endings.** The order says ProjectVersionPage.tsx is CRLF; in the working tree and at HEAD every file I edited (that one too)
   has LF only (checked byte by byte), so I kept LF everywhere and wrote the new files with LF. No file changed its line endings.
3. **The mock has no 412 on the furniture PUT** (it reads If-Match only for an id the record once held), so "412 details carry them"
   has nothing to carry in the mock; the saver's 412 merge is tested with a fake `put` that rejects with `ApiError(412, ...)`, the
   details as M2a's `conflict_details` gives them (`looks`, `views` when not empty).
4. **A scene event that leaves the tab's looks and views as they are** (a finishes edit) and finds nothing of this tab unsaved is
   ignored: no save, no revision. Once finishes and light are wired, `sceneEditsOf` and `mergeScene` grow with them.
5. **A reload keeps the unsaved scene**: the viewer starts with it (`readUnsentScene`) and the saver sends it at once. An entry
   whose `baseScene` is missing (written by an older build) reads the base scene as none; the first answer corrects it.
6. **The answer is the truth**: if an API answers without the looks or views that were sent (an API of before M2a), the tab shows
   what the answer has (the viewer is given it). Against M2a's API this never happens.
7. **Hook options must be stable**: `useHeightsSaver` restarts its saver when `retryDelaysMs` is a new array each render (as before);
   a test of mine met it (a heap overflow) and now passes a constant.

## 4. Checks run

From `app/`: `npx vitest run --project web apps/web/test/sceneEdits.test.ts apps/web/test/useHeightsSaver.test.tsx
apps/web/test/scene apps/web/test/models apps/web/test/furnitureEdits.test.ts apps/web/test/be-mock.test.ts` and `npm run typecheck`
(viewer, web app, their tests and tests/e2e). Result: 6 files, 120 tests passed (sceneEdits 25, useHeightsSaver 36, scene 18,
models, furnitureEdits and be-mock the rest); typecheck clean (exit 0). Also run, for the shared files I changed: `heightsSync`,
`viewerProject`, `fake-viewer-be`, `pages`, `deletes` (105 passed). The full run comes at the end of the batch.
