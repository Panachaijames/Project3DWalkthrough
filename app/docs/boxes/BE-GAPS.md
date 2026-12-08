# Box editing and the 3ds Max round trip: what is not built, and what is not proven (25 Nov 2026; review 8 Dec)

Written by the integration step BEI (docs/boxes/BE-DESIGN.md BE-12) after the milestone's one full run, and brought up to
date by the review's fixer (BER, 8 Dec 2026: section 6). Plain words first; the details after. The run itself, part by
part, is in `docs/contract-issues/BEI.md`; the review in `docs/contract-issues/BER.md`.

## 1. In short

* **Built and proven in the app** (the one full run of 25 Nov, section 5): every edit of BE-1 in the staff app (rename
  and recolour a kind, several boxes to a kind or a new kind, name a box, add a box, move, turn, size, Back to the
  drawing, Ctrl+Z for each), one saver for heights and every edit, the outputs (the furniture list, the 3ds Max script,
  the client's offline file), the carry into a new version with "Apply my edit to it", and **From 3ds Max...** with
  BE0's modelled Send files. Nothing old moved: saved versions, the old-rule and walk-parity pins, the rooms and doors
  goldens, the 9 Nov store; outside `app/` only new files under `detector/` (the doors round's and the held-out test's).
* **Not proven: anything inside 3ds Max.** The Send to walkthrough button, the marks Build writes, and the lines the app
  rewrites or adds in the 3ds Max script have never run in 3ds Max 2025. The app reads Send files that a model of 3ds
  Max wrote (`tools/boxes/make-send-files.py`), not files from 3ds Max. **BEA-18 is a must and is not met yet**: it waits
  for the 3D team's run (`docs/boxes/FOR_3D_TEAM.md`) and step BEM. Until then `test_the_3d_teams_file` is skipped in a
  plain run and fails under `WT_INTEGRATION=1`, on purpose. Section 3 lists the untested lines.
* **Not built, on purpose** (BE-1, BE-15, BE-17): section 2.
* **Open points for the review (BER)**, none of them a failing test of this milestone: section 4.
* **The review (BER, 8 Dec)**: four reviewers found 34 problems; 24 were fixed as proposed, 7 another way, 1 was not
  taken, 2 are left (with the 3ds Max button's own changes, for step BEM). Section 6.

## 2. Not built, on purpose

1. **No height per box.** Heights stay per kind. A Send reports 3ds Max's height per kind, with a tick "take 3ds Max's";
   a box whose own height differs is a note on its row; a new box's height is ignored (noted).
2. **No tilted, skewed or mirrored boxes.** A tilted or skewed box in a Send is listed "not applied" (with "scale it in
   Local coordinates or use the Modify panel"); a mirrored one is applied without the mirror and noted.
3. **No real furniture models yet**: coloured boxes only (the next milestone).
4. **3ds Max does not change kinds or names.** A Box on a furniture layer takes that layer's kind, a copy its original's;
   a box moved to another kind's layer stays its kind (a note says so); a Box elsewhere is not read (the button names
   it). No "New furniture box" button in 3ds Max (BE-17 C2-5: more untested MAXScript; about 2 h if wanted later).
5. **No editing in Walk or Ghost** beyond BX's Delete, and none on a phone or tablet (PC first). The client's offline file
   shows every edit and has no edit control.
6. **No direct link from 3ds Max to the app**: the Send file goes by hand.
7. **A Send is saved in the same version, with Undo** (BE-15 question 2), not as a new version.
8. **A re-based drawing** (a new base point): edits of drawn boxes are listed on the new version's page; boxes added by
   hand are kept and flagged "the drawing moved: check its place", with the measured shift recorded in
   `carried-edits.json`; moving them by it is a later step (BE-4).
9. **A box the new drawing also moved** is not guessed: it is named on the new version's page, with "Apply my edit to it"
   when exactly one candidate box exists (BE-4).
10. **Built counts stay as built**: the project card, the intro, the replay's captions and the top view count the boxes of
    the build (BE-13 risk 13, as BX); the legend and the app bar count the live boxes.
11. **Two people editing different fields of one box at the same moment**: the later save takes the whole entry (BE-13
    risk 10, accepted).
12. **Nothing changes** in the drawing, walls, rooms, doors, stairs or any saved version's files; the builder is
    unchanged (BE-10.1).

## 3. The 3ds Max side: what has not run (BE-13 risk 1)

Every MAXScript line below is `[untested]`: written and checked statically (ASCII, CRLF, brackets and strings balanced,
each function defined once, the JSON templates' keys against `fixtures/boxes/max-send/keys.json`, every stored line kept
in order: `test_be_max_send_block.py`), never run. The arithmetic is in the API (`max_send.py`), tested on modelled files.
`FOR_3D_TEAM.md` step numbers in brackets.

| Part | What it relies on, not yet seen in 3ds Max 2025 |
|---|---|
| Build's marks (`<PX>_wtMarkAll`, `wtMarkRun`, `wtMarkOf`) [1, 7] | `o.objectTransform` and the Box's `width` / `length` / `height` written as text with `setUserProp`; the template's `<PX>_nodes`; a hidden `point` with `isHidden` and `ignoreExtents`, put on `<PX>_Datums` through the template's `<PX>_layer`; `setUserPropBuffer`; every floor's furniture layers made, empty ones too; a fault only printed, the build going on |
| User properties [1] | `getUserProp` gives back the text `setUserProp` wrote; texts that read as numbers come back as numbers (hence the `n:` prefix on names and the four-word identity), long texts (40 ids to a property) |
| Keys for copies and new boxes (`wtIdent`, `wtOwner`, `wtGiveKey`) [4] | a Shift+drag or Edit > Clone copy keeps the original's user properties and gets a new name; `o.inode.handle` grows with creation (it only breaks a tie); `sort` of texts; `seed (timeStamp())`, `random`, `bit.intAsHex`, `localTime` for the scene key |
| Which objects are read (`wtRows`) [4, 5] | `classOf o.baseObject == Box` for a Box under a modifier (UVW Map); `matchPattern o.layer.name pattern:"BB_*_Furn_*"`; a Box on layer 0 skipped and named |
| Geometry (`wtRowJson`) [3, 5] | `objectTransform` after Scale (Local, one axis; uniform 90 %), after a pivot moved with Affect Pivot Only, inside a scaled group, under a UVW Map, mirrored, tilted; `nodeGetBoundingBox o m` for an object that is not a Box |
| Floors (`wtSendTo`) [5] | `o.min.z`; the template's `<PX>_furnSetLevels` / `<PX>_furnSceneLevels` called from the button; a box moved to Level 2 given `BB_floor` / `BB_base`, then kept there by "Update levels and heights" |
| The file and the messages (`wtSendRun`, `wtSend`) [2, 9] | `getSaveFileName` (default folder `maxFilePath`, else `getDir #export`); `createFile ... encoding:#utf8 writeBOM:false` (plain `createFile` when refused); `format ... to:` a `stringStream`; `getLocalTime`, `maxFileName`, `maxVersion()`, `units.systemType` / `units.systemScale`; Cancel and a folder that cannot be written leave the scene as it was; `messageBox`; a fault shown with the Listener's text asked for |
| Reopen and "Furniture boxes only" [6, 7] | the script run again in a saved scene (no Build) finds its point and keys; "Furniture boxes only" in a scene emptied of boxes writes new marks and a new scene key |
| Time [8] | one Send of 185 boxes; a bigger scene |
| The edits the app writes into the script (A, `max_edits.py`) | each rewritten or added box line equals the vendored generator's own line for the derived piece (`test_be_max_edits.py` against `fixtures/boxes/max-oracle/`), and the arrays, materials, spinners (`across:2` on an odd count), captions, colours and start heights follow the generator's formats; **none of it has been built in 3ds Max** |
| The furniture boxes themselves | the script's furniture part (`furnAll`, "Furniture boxes only", "Apply furniture heights") has not run in 3ds Max either (BX risk 9); the bank's walls and the rest ran there on 28 Oct |

What the team's files will decide is listed at the end of `FOR_3D_TEAM.md`. Their files go to
`fixtures/boxes/max-send/3d-team/` (each `<name>.json`, with `<name>.expect.json` holding the counts when the team noted
what they did), where `test_be_max_send.py::test_the_3d_teams_file` reads them (step BEM).

## 4. Open points for the review (BER)

None of these failed a test; each is a choice or a small fault the steps' records name.

1. **Ctrl+Z after a saved delete of a box added by hand.** The API refuses an added id at or below the saved counter that
   the record does not hold (BE-7.1); the staff app mends it by giving the box a new number before the save
   (`remintRefused`, BE3.md 3.1), which costs the rest of the visit's undo steps and changes the box's number (a 3ds Max
   scene built before then holds the old one). BE1.md section 7 suggests the API accept such a number instead. BER
   decides (BE2.md 3 item 3, BE3.md section 4). **Decided by BER (finding R4-3): BE1's way.** Under an If-Match that
   names the saved revision the PUT takes back such an id or custom key (never a model id, never twice); without
   If-Match it is refused as before; the saver no longer mints a new number before a PUT (a 412 merge still does).
2. **A `kindEdits` entry equal to the drawing's kind.** The viewer's own rename and recolour drop a label or colour equal
   to the drawing's (`furniture/index.ts` `editKind`), but a record that reaches the viewer from elsewhere with such an
   entry keeps it in the viewer's record (`effective.ts` `derive()`), while BE-3.3 and the API drop it: the next save's
   answer then differs from the tab's record and the viewer's undo stack is cleared. The API never answers such an
   entry, so only a hand-made record shows it. BE2 asked BE1 to drop them in `canonicalEdits` (BE2.md section 4); not
   done. Harmless as far as the run shows.
3. **Esc closes the From 3ds Max panel only while the keys are in it** (after a row's click the keys are on the page and
   Esc clears the viewer's selection instead; BE4.md 3.2).
4. **The Max script's tooltip while edits other than deletions are unsaved** still reads BX's sentence about deleted
   boxes (pinned by `DownloadsMenu.test.tsx:109-129` and `box-delete.spec.ts:590`; BE3.md 3.4).
5. **The new `Viewer` and `FurnitureApi` members are optional in the contract** (BE0.md 4.1): the viewer has them all; the
   main session may make them required.
6. **Costs**: the API derives the record on every GET and PUT; with 2,000 added boxes of a kind that stands on things
   (the limit) about 1.8 s each (200 boxes: 0.04 s). The Send reader's search for a scene moved as a whole is quadratic in
   the marked rows when every box moved differently (BE2.md section 4).
7. **R6's kept places** (a place is never dropped when dropping it would delete the box with its deleted support; BE1.md
   section 5): both languages agree on all 56 cases; worth a reviewer's reading.
8. **A plain `setFurnitureEdits` that only renames ids** (the re-mint of item 1) clears the viewer's undo stack (BE3.md
   section 4, optional). Since BER only a 412 merge between two tabs re-mints (rare); a single tab keeps its numbers.
9. **The Downloads menu that closes just after a download** in headless Edge (BE4.md 3.1): the test kit's `download()`
   opens it again; if it still shows, only a launch argument in the frozen e2e config keeps Edge's downloads bubble away.
10. **Going back to code from before step BE**: it cannot read an `overrides.json` that holds the new keys (500 on that
    version's furniture; BE0.md section 7). Take the keys out first.
11. **A race in `tests/e2e/rooms.spec.ts`** (R6's spec, not this milestone's): RA-12 point 3 reads the plan's stairs
    (`window.__plan.stairs()`) right after a rebuild without waiting, and once read an empty list while the plan was taking
    the new overlay (the full run of 25 Nov; it passed when run again alone, and on 18 and 19 Nov). An `expect.poll` until
    the list holds the stair would harden it.
12. **`test_the_3d_teams_file`'s message** points at the draft `docs/boxes/for-3d-team/FOR_3D_TEAM.md`; the final list is
    `docs/boxes/FOR_3D_TEAM.md` (the same steps). For BEM.

## 5. What the one full run showed (25 Nov)

The details, part by part, are in `docs/contract-issues/BEI.md` section 2.

* **Everything passed once**, but the failure the design asks for: `test_the_3d_teams_file` (BEA-18) fails under
  `WT_INTEGRATION=1` until the 3D team's files come. Unit 1498, builder 1211 (with its costliest runs: the rooms and doors
  goldens built in two processes each), API 870 (and 871 with the real builder), the acceptance steps, the eight old
  versions walking as on 9 Nov, all 429 browser tests and the viewer harness's 86, `furniture.spec.ts` against the
  prototype (64). Every criterion of BE-11.2 is met but BEA-18 (BEI.md section 4).
* **Nothing old moved**: saved versions (49 files unchanged), the 9 Nov store (148), the old-rule pins, the walk-parity
  golden, the rooms and doors goldens, the bank's CSV and top view, the 27 Oct Max script. Outside `app/` only new files
  under `detector/` (the doors round's and the held-out test's), none changed or gone.
* **What the run fixed**: one test of the version page's listeners (`web-leak.spec.ts`) did not know the three new
  box-editing modules; it does now (BEI.md section 3 item 4).
* **What moved on purpose and was checked apart**: the 3ds Max download of every version with furniture now carries the
  Send to walkthrough additions. For the bank uploaded twice through the screens, the stored script is still the
  generator's byte for byte, and the download is exactly it plus the 458 added lines. The early script the 3D team has
  is byte for byte what the app hands out for the bank's version 2.
* **Not proven by the run**: anything inside 3ds Max (section 3).

## 6. After the review (BER, 8 Dec 2026)

The record of the review is `docs/contract-issues/BER.md` (every finding, what was done and the test that proves it).

**What behaves differently since the review** (each on purpose, each with its test in `test_be_review.py`, the viewer's
`select.test.ts` "the review BER", or `MaxSendPanel.test.tsx` "the review BER"):

* The Send reader keeps the app's own edit of a box standing on a table 3ds Max moved (a kept or ticked box no longer
  follows), and never lists one box twice.
* A box added in the app, then deleted in the app, that 3ds Max moved comes back under its own id when 3ds Max's side is
  taken (the file was refused before); a box made in 3ds Max and deleted in the app is "deleted in the app since: kept",
  never a new box.
* A file of an earlier version is read in this version's floor keys, and an earlier version's added boxes count only
  when this version got them by the carry (`carried-edits.json` now lists every carried added box: `addedIds`).
* A scene that holds none of the version's boxes and says nothing of what was built (an empty scene, one built without
  the furniture boxes, another project's) is refused (`no-boxes`), instead of deleting every box; the panel keeps its
  version list under such a refusal. One that holds some but fewer than half (the team cleared a floor to lay it out
  again) is read, with a first note: "This scene holds N of vP's M furniture boxes and does not say which were built:
  the other K are listed as deleted. If it was built without its furniture boxes, do not apply this file." (8 Dec,
  `docs/FOCUS-AND-RISKS.md` F4; it was refused below half from the review BER, R3-1, to 8 Dec.)
* A new box made in 3ds Max takes the floor it stands on (as the button's own `BB_floor` and every later Send), not its
  layer's (BE-10.4 step 6 said the layer's); a layer of another floor is a note.
* The PUT takes back an added id under a current If-Match (item 4.1 above); a Send file may be 8 MiB (2 MiB held about
  2,800 boxes: a row is about 740 bytes, not the 300 bytes BE-7.2 assumed).
* The client's offline file is refused (503 `offline_template_invalid`) while the offline template is older than box
  editing: the owner's `dist/offline-template/viewer-template.html` is of 12 Nov, so until `npm run build:offline:template`
  is run the offline file left out every deleted and edited box without a word.
* In the app: the card no longer jumps to another box (a 412 merge, a row's click in Walk), Enter in the name field gives
  the keys back, a click picks the box under the tip, Add box survives its kind's undo, typing on the card or in the
  legend survives a colleague's save, Move mode moves a desk's computer live, and Ctrl+Z of a 3ds Max file puts its
  heights back too (the line under the app bar follows).

**What is left** (none of it fails a test):

1. **Followers of a support turned across the fold** (R1-6): a place's turn is stored folded to [0, 180), so "Turn +90"
   on a desk drawn at 90 degrees stores 0 and its computer and phone turn the wrong way (on the far side of the desk). A
   3ds Max file is not harmed (its rows give the followers their own places). The fix keeps a place's real turn (in
   [0, 360)) and folds it only to compare and to draw: a change of BE-3.2's rule in both languages, the shared case
   file, the card and the reader, too wide for the review's targeted checks. Next step.
2. **The 3ds Max button itself** (`max_send_block.py`, BE0's file, frozen until step BEM; and the early script the 3D
   team is testing is today's download byte for byte): no file and a word when a scene has no furniture box (R3-1), a
   word when the Send made the point of an older scene (R3-2), the point remembering it was made by a Send (R3-3), a word
   when the point was missing (R3-5), the build's place of each box on the point (R1-9), and the mark written as
   `m:<15 numbers>` should 3ds Max read a text that starts with a number as a number (R3-9: only the team's step-2 file
   shows it). The reader already copes with R3-1, R3-3 and R3-5 and says so on the panel.
3. **The offline template is rebuilt by hand** (R4-2): a `predev` step in `package.json` (frozen) would rebuild it with
   every start; until then the restart in STATUS includes `npm run build:offline:template`, and the API refuses a stale
   template.
4. **An older tab's heights** (R1-10, not taken): a tab still running BX's code would replace the saved heights of added
   kinds; in the owner's app the web dev server restarts with the API and Vite reloads every open tab, so such a tab
   cannot outlive the update. A hosted build would need the server to keep them (and the staff app to send its full body
   when an added kind's height changes).
5. **The figure in BE-7.2** ("about 7,000 boxes at 300 bytes each") is the design's and is left as written; the guard
   is 8 MiB now, about 11,000 boxes. The search for a scene moved as a whole stays quadratic in the marked rows (item 4.6).
6. **The reviewers' own scripts** were in `%TEMP%\wt-ber`, which Windows emptied on 3 Dec: the fixer wrote each scenario
   again as a test (BER.md).

## 7. Where to look

* The design: `docs/boxes/BE-DESIGN.md` (BE-n, BEA-n). The steps' records: `docs/contract-issues/BE0.md` ... `BE4.md`,
  `BEI.md` (this run), `BER.md` (the review).
* The 3D team: `docs/boxes/FOR_3D_TEAM.md`, the test script and its first draft in `docs/boxes/for-3d-team/`.
* The run's scripts and logs: `%TEMP%\wt-bei` (`phase-*.sh`, `e2e.sh`, `logs\summary.txt`, `PROGRESS.md`).
