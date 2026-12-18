# Where the application stands (18 Dec 2026)

**Newest (18 Dec, afternoon): a PDF printed from CAD without layers builds by itself** (step PV). You uploaded
`Pres 33 Model (1).pdf`, printed from AutoCAD through the Adobe PDF printer, and the build stopped: the walls are in it
as solid black fills, mixed with the lettering, and nothing marked them as walls. The app now reads such a page by its
drawing: walls from the solid black fills, one floor, furniture boxes, and a guess of the scale. Upload the PDF again
as a new project: the builder's part is live already. The section just below says what it does and what it cannot.

**Before that (17 - 18 Dec): a plan that is only a picture can be uploaded** (step PI). You uploaded `test 01.pdf`, a plan saved
from Photoshop as one picture, and the app refused it; it now reads it and builds it: walls from the solid black, floors
from the coloured areas, a furniture box for each white shape, and the picture itself under the 3D model. It is built,
tested once in full and read through once, and was merged into `main` on 18 Dec at your word (a fast-forward; nothing is
pushed: `git push origin main` is yours). The section just below says what it does, what a picture cannot give, and what
you run to see it on the live site.

**Before that (8-14 Dec): the rest of the first working version** (furniture models, finishes, light and light fittings, colours
per kind of structure, saved views and Present, the layered PDF as input) is built on the branch `first-version-rest`
and has had its one full test run (14 Dec) and its one review (14 - 17 Dec; the review's fixes are in). Everything is in
the section "Added on 14 Dec". **It is in `main` since 18 Dec; nothing is pushed.** The live site serves this working
copy: after each update build the screens and the client's offline template again and restart the server (the commands
are in the section, "What you run").
Earlier: box editing and the 3ds Max round trip (24-25 Nov, reviewed 8 Dec; merged into `main` on 8 Dec), the section
after the next one.

## Added on 18 Dec: a PDF printed from CAD without layers (step PV)

**What happened.** `Pres 33 Model (1).pdf` read, the Build step said "Everything needed is set", and the build stopped
with "Level 1: its area holds nothing on a wall or column layer". A PDF printed through a printer has no layers and no
real text: every letter is a small black shape, and the walls are solid black fills cut into triangles. The app had put
all of them on one layer with the role "other". Your `Pres-3 Model (2).pdf` of 17 Dec is the same kind.

**What it does now.** Drop such a PDF on the Files step. The app reads the page by its drawing:

* the **walls** from the solid black fills (the lettering, the dimension figures and the title are set aside);
* **one floor** under the outline round the walls, with the door and window gaps closed;
* a **furniture box** for each group of lines that stands free inside the floor;
* a **guess of the scale** from the door widths and the thinnest walls, which the Files step states as a guess.

The four new layers arrive with their roles on the Layers step (`PRINTED-WALL`, `PRINTED-FLOOR`, `PRINTED-FURNITURE`,
`PRINTED-LETTERING`), so there is nothing to set there. Then Floors, Build, Check and Save as for a DWG.

**Your two files**, with the proposed settings untouched:

| | Pres 33 Model (1).pdf | Pres-3 Model (2).pdf |
|---|---|---|
| Scale proposed | 1:200 (right) | 1:100 (the truth is about 1:106: it was printed "fit to paper") |
| Walls | 17 | 13 |
| Floor | one plate, 270 m2 | one plate, 246 m2 |
| Furniture boxes | 39 | 43 |
| Time | about 15 s | about 16 s |

For the second file set the scale with "Set the scale from a known length" on the Floors step: click the two ends of a
dimension on the plan and type its figure.

**What a printed PDF cannot give.** It does not say which lines are doors or glass: doors and windows are found where
their lines are clear, other gaps stay open. The rooms have no names (the lettering is shapes, not text). No furniture
kinds. Still wrong by eye on your files: a corner sofa, twin beds with their nightstand, or a round table with its
chairs each come out as ONE big box; wardrobes, vanities and other built-in units against walls get no box; the floor's
edge is wavy on the open sides (the bays, the corridor). A printed PDF whose walls are two thin lines with no fill is
not read this way: it keeps the old advice (upload the DWG, or mark the pen widths that draw the walls). The rules were
set on these two files, which are nearly the same plan from the same printer; another office's print may read worse.

**Also fixed: the Build step no longer says "Everything needed is set" when no layer is marked as walls or columns.**
It shows a blocking line and sends you to the Layers step.

**A very large printed PDF** (about six times your page or more) is read the old way instead of running out of time,
and the Files step says so.

**What you run to see all of it on the live site (yours: no agent runs these).** The reading and building of a printed
PDF is live already (the builder is used as it is on disk; an old draft keeps its old reading, so start a new project).
The new line on the Build step and the corrected wording on the upload page, the Files step and the Layers step show
after the screens are built again: in `app`, `npm run build:web`, then restart the server (Ctrl+C in its window, then
`node tools/hosting/run-hosted.mjs`).

**Checked (18 Dec):** the builder's PDF, picture and suggester tests in this working copy with your two files
(221 passed; after the size limits the printed-PDF tests 26 and the other PDF tests 85), the staff app's build tests
(190), types clean, and three browser tests: your `Pres 33 Model (1).pdf` from upload to the Check step in under a
minute, and the two older PDF tests. NOT run again for this step: the whole builder, API, unit and browser suites (their
last full run was this morning, for step PI). About 1.7 hours of agent working time. Record:
`app/docs/contract-issues/PV.md`.

## Added on 18 Dec: a plan that is only a picture (step PI)

**What it does.** Drop a PDF whose page is one picture (a plan saved from Photoshop, an image exported as PDF) on the
Files step. The app reads the picture by its colours:

* **solid black or dark grey** becomes walls and columns;
* **each flat coloured area** becomes a floor;
* **each white shape on a coloured floor** becomes a furniture box;
* everything else (lettering, outlines, plants) is kept so the plan on screen still shows the whole drawing.

The Files step says what it read and proposes a scale. **A picture has no scale of its own**: the proposal is a guess from
the size of the chairs, so correct it. Either type the real width of the whole picture (or a scale you know) on the Files
step, or on the Floors step press **Set the scale from a known length**, click the two ends of a length you know and type
it. Then Layers (the four picture layers arrive with their roles), Floors, Build, Check and Save as for a DWG. In the saved
version tick **Plan picture**: the picture lies on the floor under the 3D model.

**Your `test 01.pdf`**, read at 1:220 (your boundary line of 38.95 m; the app's own guess was 1:244): 15 walls and columns,
one floor plate of 481 m2 (the indoor bar 215 m2, the outdoor bar 160 m2, the kitchen), 227 furniture boxes. It reads in
about 5 seconds and builds in about 9. In a browser it goes from upload to the saved 3D view with the picture under it, and
the walls stand on the picture's black walls.

**What a picture cannot give.** No doors and no glass: a gap between two wall ends becomes an open passage, and you can add
doors on the Check step. No room names. No kinds of furniture: every box is "Other furniture" at one height, which you can
change. Walls drawn as two thin lines are not seen as walls. On your picture this shows: one floor runs through the indoor
and the outdoor bar (the glass front between them is thin lines), a few dark marks in the kitchen stand as walls, and the
planters at the left edge come out as slivers of floor. The reader's rules were set on this one picture; another picture
drawn differently may read worse.

**Your second PDF of 17 Dec, `Pres-3 Model (2).pdf`**, is a different case: it was printed from CAD without its layers.
It did not build in this step; it builds since step PV, later the same day (the section above).

**What you run to see it on the live site (yours: no agent runs these).** In `app`: `npm run build:web` and
`npm run build:offline:template`, then restart the server: press Ctrl+C in the window where it runs and start it again
with `node tools/hosting/run-hosted.mjs` (leave that window open). On this PC the server is started by hand: the log-on
task of the runbook's part d, step 4 (`Walkthrough hosted server`) was never made, so `Stop-ScheduledTask` and
`Start-ScheduledTask` find nothing (18 Dec). Until then the live site reads and builds a picture PDF already (the builder
is used as it is on disk), but with the old screens and without the picture under the saved model.

**Not built in this step:** a JPG or PNG uploaded as it is (save it as a PDF for now), doors and glass from a picture, room
names, the picture in a draft's preview (it shows after Save). Record: `app/docs/contract-issues/PI.md`.

**Checked once for the whole step (18 Dec):** types clean, unit 2303, the builder's 1326, the API's 1955, every acceptance
step as on 14 Dec, the eight old versions walk as before, and the whole browser suite (388: 376 passed, 12 skipped by
design, none failed; the 17 that failed on 14 Dec pass). One unit test failed in that run: a new test of this step looked
at the scale button a moment too late on a busy machine. The fault was in the test, not in the app; the test was made
steady and then passed five times in a row (the whole unit suite was not run again). One timed check in the old hotel
prototype failed once under load and passed alone. Versions you have already saved do not change. It took AI agents about
5 hours of working time. Details: `app/docs/contract-issues/PI.md`, section 8.

## Added on 14 Dec: the rest of the first working version (step FV)

**What you run, after the review and the merge (yours: no agent runs these).** The live site serves this working copy from
`app` on this PC (`docs/hosting/RUNBOOK.md` part k): `git pull` (or merge the branch), then in `app`
`npm run build:web` and `npm run build:offline:template`, then restart the server (Ctrl+C in its window, then
`node tools/hosting/run-hosted.mjs` again; see the 18 Dec section above). Until you do, the old API refuses the new members of
a version's record, and the client links refuse the new offline file (the old template has no word for models, finishes or
fittings: it says so in a sentence). The **Library** (`data/library/`) starts with ten finishes and seven name rules and
no models, and is written when staff first change it; it is never committed (`app/.gitignore`).

**The store in Supabase (merged 17 Dec; off until you switch it on).** The app can now copy every change to your own free
Supabase project while this PC keeps serving (`docs/hosting/SUPABASE-DESIGN.md`, `docs/contract-issues/SB.md`). Nothing
changes until `hosting.env` holds the line `WALKTHROUGH_STORE=supabase`. The steps are yours, in `app`
(`docs/hosting/RUNBOOK.md` part l): `node tools/run-py.mjs -m walkthrough_api.store.supabase_sync setup --env-file hosting.env`
(makes the private bucket), add the line, restart the server, then `... supabase_sync status --env-file hosting.env` and
`... supabase_sync check --env-file hosting.env`, and one restore test (`... supabase_sync pull --data "$env:TEMP\wt-sb-restore"
--env-file hosting.env`).

**What staff can now do** (all on the PC, in the staff app):

* **A Library page** (new, beside Projects). **Models**: add the 3D team's `.glb` files (an FBX is converted in the browser).
  Each is read, squared up, slimmed once into two copies (one for every piece, one close-up copy at twice the detail),
  checked against the original, looked at once ("Looks right" or "Flag for the 3D team") and filed under its CAD family
  names; the original stays in the library for 3ds Max and is never sent to a browser. **Finishes** (a name, a colour,
  optionally a photo texture with its real size) and **name rules** (bathroom: tiles; bedroom: wood...).
* **Real models in place of the boxes.** A box whose family has a model shows it at its CAD block's insertion point, turn
  and mirror. On a box's card pick a model (or "Box") for this box, the selected boxes, its family or its kind (a box's
  choice beats its family's, its family's beats its kind's); **Mirror** and **Mirror like this one** fix Revit's flipped
  copies; "Use this model for this family in every project?" writes the library. **Walk still stops at the box.** The top
  bar says how heavy the version is ("Furniture 0.7 M of 2 M triangles", amber before it gets slow). Turning a box now
  keeps its real turn (this also ends the left-over fault of 8 Dec: "Turn +90" no longer puts a desk's computer on its far
  side).
* **Finishes per room** (a Finishes button on the version page): switch them on and every room takes the library's
  finishes by its name; change any room's floor, walls or ceiling; click one wall face for a feature wall. They need rooms:
  versions built before 11 Nov have none (a new version from the drawing does; the hotel has no drawing).
* **Light** (a Light button): As built, **Daylight** (a north arrow and the hour of the day, a sun-shadows tick) and
  **Night** (the fittings glow and the four nearest light the room). **Light fittings** (downlights, ceiling lights,
  pendants, floor lamps...) are read from the drawing's lighting layer for every new version; each kind can be renamed,
  given a colour and a hanging height in a legend.
* **A colour per kind of structure** (walls, glass, columns, lintels, floors, railings, stairs) in a legend like the
  furniture's; glass stays see-through.
* **Saved views and Present**: save the view on screen in Orbit, Walk or Ghost, name, order and delete the views, go to one;
  **Present** hides the panel and goes full screen; Page Down / Page Up (and the arrows in Orbit) step through the views.
* **A layered PDF as input** (Tier 2): drop a PDF printed from CAD with its layers on the Files step, tick the plan pages,
  confirm the scale (it proposes the page that names a room, at the scale it finds); each layer arrives split by line
  width, so hatching is set to "ignore" on the Layers step; then Floors, Build and Check as for a DWG. A PDF has lines
  only, no blocks (furniture and doors are read from their lines, as in a DWG without blocks), and only one real file (the show
  house DH3) has been tried. **A picture saved as PDF** is read since 18 Dec (the section "Added on 18 Dec"); a PDF printed without
  its layers is read by its drawing since 18 Dec (step PV, the first section above).
* **The downloads follow**: the furniture list gets a `model` column only when a model is used; the client's offline
  file carries the models, finishes, light, colours and views (clients can watch Present and change nothing); the 3ds Max
  script gains the structure colours as materials, a **Swap in models...** button and an **Add finishes...** button
  (below, "For the 3D team").

**Try it** (about 20 minutes; the library starts empty, so models and finishes appear when you add them):

1. Restart as above, open **Library**, **Add a model**, pick `PROJECT/Chair.glb`: look at the size and the two copies,
   press "Looks right", save. Open the bank's version 2, click a chair: the card has a **Model** row; choose the chair for
   "Its kind". The boxes become chairs; Walk still stops at them.
2. **Library > Finishes**: the ten finishes and the room-name rules are already there (change one, or add a finish). On a
   version built after 11 Nov (your TEST_BANK, or a new bank version) open **Finishes**, switch on: each room takes its
   name's finish; give one room another floor.
3. **Light**: Daylight, move the hour; Night.
4. Click a legend colour square under **Structure colours**: recolour the walls.
5. **Views**: Save view in Orbit, walk somewhere, Save view again; **Present**, Page Down.
6. Upload `DH3 TYPE L_Show house.pdf` as a new project (Files step: tick pages 8 and 9 at 1:100).
7. **Downloads**: the 3ds Max script and the client's offline file.

**For the 3D team** (before the 3ds Max parts can be called done): `app/docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` (final,
please send it): the 10 - 20 models to the export rule, where their model folder is (a `.max` file per piece, named like
the `.glb`), and a later run of the three new 3ds Max parts. **Nothing of those parts has run in 3ds Max.** Their files
become the app's tests (step FVM); until then they are not called done.

**What is left:**

1. **The 3D team's run** (FVM). The review (step FVR) is done, see just below. `app/docs/fv/GAPS.md` lists what is not built
   on purpose, what has not run, and the open points.
2. **Your look**: the sun, the night's lights and glow, the panels' words, the budget line's amber and red, and the frame
   rate with models and shadows on this PC's GPU were set by eye and tested only as formulas.
3. **The live site's update**, yours (above). The branch was merged into `main` on 18 Dec (a fast-forward, not pushed);
   step PV of the same afternoon was merged into `main` the same way later that day, at your word (not pushed).

**The review (14 - 17 Dec):** six readers and their checkers found 40 problems, 37 of them real: 4 high, 11 medium, 22 low.
All four high ones are fixed: a box turned past a half turn was flipped when its 3ds Max file came back with only a move;
applying a 3ds Max file wiped the version's model choices; deleting a finish from the library blocked every later save of
the versions that used it; and, in the design of the store in Supabase, a download stopped half way could have emptied the
master copy. Of the rest, three are left on purpose: a half turn made inside 3ds Max is not seen (it needs the 3D team's
run), one small 3ds Max point, and a warning near Supabase's free 1 GB. The live site was probed (65 routes, 23 tries to
leave the store's folder): no hole. The three old checks the full run left red are green. Record:
`app/docs/contract-issues/FVR.md`.

**One caution until it is merged and the live site restarted:** once you have saved a model choice, a colour, a finish, a
light or a view, do not go back to the older app: it cannot open some of them and would drop others when it saves.

**Checked once for the whole batch (14 Dec):** unit 2214, the builder's 1254, the API's 1770, every acceptance step (but the checksum
list of the 9 Nov copy, which Windows emptied), the eight old versions walk as on 9 Nov, the browser suite (386; 17 failed first, 12 of them my own setting slip and passing when
run again) and the viewer harness (86). Three old checks were red then and are green since the review (17 Dec): the
furniture list is no longer the last block of the staff panel (a pin the new light block made stale), the clean-console
check saw a 404 for a seeded version with no block placements (the page no longer asks an old version for them), and one
harness test still expected the turn the review's R1-6 fix changed. After the review's fixes the affected tests ran once
more (17 Dec): unit 2244, the affected browser specs and the harness (86 of 86), all passing. Versions you have already saved do not change (the Revit suite's saved model now carries its six
light fittings). The 3ds Max parts have not run in 3ds Max. Details: `app/docs/contract-issues/FVI.md`.

## Added on 25 Nov: box editing and the 3ds Max round trip

**Restart the app first**: in the PowerShell window where it runs, press **Ctrl+C**, then type
`npm run build:offline:template` (once; about a second), then `npm run dev` again and reload the page. (Your app serves
this laptop's working copy, which is on the branch `box-edit`: the new work is there, not yet merged into `main`.) The
middle command matters: the client's offline file is made from a template in `dist/`, and yours is from 12 Nov, before
boxes could be deleted or edited, so the offline files your app gave out since then showed none of those edits. Since the
review, Downloads refuses the offline file with a sentence saying so until the template is built again.

**What staff can now do** on a version's page, in **Orbit** (the client's offline file shows the edits but has no edit
controls):

* **Rename a kind or change its colour** in the furniture legend: double-click the kind's name, type, Enter (an empty
  name gives the drawing's name back); click its colour square for 30 colours or your own.
* **Pick several boxes**: click one, **Shift+click** more, or hold **Alt** and drag a frame. The card then says "7 boxes
  · Chair / stool 5, Table / desk 2" and offers **Move (M)** and **Delete 7 boxes**.
* **Move boxes to another kind** with the card's kind list, or make a **New kind…** (name and colour) and move them into
  it in one step. The hotel's seat backs drawn as "Computer / monitor" become one rename.
* **Name a box** on its card. The name shows on the card and in the tip, in the furniture list and in the 3ds Max
  object's name (a Thai name keeps the family there; the card says so).
* **Add a box** where the drawing has none: **Add box** under the legend, then click a floor (600 × 600 mm) or drag its
  size; then its kind, sides and turn on the card. **Shift** keeps adding; **Esc** stops.
* **Move and turn** any box: **Move (M)** on the card (or the M key), then drag the box on its floor; **Turn −90°**,
  **+90°** or type the direction; type its long and short sides in mm; **Back to the drawing** undoes its move. What
  stands on a table moves with it.
* **Ctrl+Z** undoes the last edit of the visit, whatever it was (a whole 3ds Max file included). Delete stays as before.
* **Saved with the version** like the heights; the top bar reads "Furniture saved · 3 boxes deleted · 5 changed · 2
  added". The **furniture list (CSV)**, the **3ds Max script** and the **client's offline file** follow every edit; the
  3ds Max script now starts at the saved heights, and its third line says what was edited.
* **A new version of the drawing keeps the edits** where the same box stands in the same place; boxes added by hand are
  kept; a box the new drawing also moved is named on the new version's page with a button **Apply my edit to it**.
* **From 3ds Max…** (in the top bar, beside Downloads): pick the file the 3D team's new button **Send to walkthrough...**
  wrote. A panel beside the viewer lists what changed (moved, turned, resized, deleted, added, copied, heights per kind,
  conflicts with the app's own edits), outlines each box, and **Apply** saves it in the same version; the line that
  follows has **Undo**.

**Try it** (about 15 minutes, on the bank: **Bangkok Bank, Sampeng Branch**, version 2, or your TEST_BANK):

1. Restart (above) and open the version. Choose **Orbit**.
2. In the legend, double-click **Chair / stool**, type `Seat`, press Enter; click its colour square and pick a colour.
3. Click a chair, **Shift+click** two more; in the card's kind list choose **New kind…**, name it `Visitor chair`, pick
   a colour and press **Make**: the three chairs move to it in one step.
4. Click a desk and type a name on its card.
5. **Add box**, then click on the floor.
6. Click a box, press **M**, drag it a little; press **+90°**.
7. Press **Ctrl+Z** a few times: each edit goes back in turn.
8. **Downloads**: the furniture list has the new kind's name, a `name` column and the added box; the 3ds Max script's
   third line lists the edits.

**For the 3D team** (before the 3ds Max part can be called done): the bank's test script is in
`app/docs/boxes/for-3d-team/` (handed to you on 24 Nov for them). What to try, in plain words for 3ds Max users:
`app/docs/boxes/FOR_3D_TEAM.md` (about an hour in 3ds Max 2025; please send them this final version too). They send back
the files the button writes. Nothing of the button has run in 3ds Max yet; their files become the app's tests.

**The review (8 Dec):** four reviewers read the data and the API, the viewer and the staff app, the 3ds Max script line by
line, and walked the staff path in Edge (about 18 minutes for a staff member who knows the screens, 30 the first time).
They found 34 problems, 10 of them serious (one found twice); 31 are fixed (24 as proposed, 7 another way), 1 was not
needed (an old browser tab cannot outlive your restart: the app reloads it) and 2 are left. The serious ones, now fixed:
a 3ds Max file could
overwrite a box staff had changed on a table that 3ds Max moved, refuse to read a box deleted in the app, bring back a box
deleted in the app as a new one, read an older version's file on the wrong floor or move another version's added box, or
propose deleting every box when the scene held none of them; on the version page the card could stand on a box other than
the one it shows; and the client's offline file left the edits out (the template, above). In the app you will notice:
Ctrl+Z after deleting a box you added keeps its number and the rest of your undo steps; Enter in a box's name gives the
keys back, so M and Delete work at once; Ctrl+Z of a 3ds Max file puts the heights it took back too. Each problem was
first reproduced as a test, then fixed; the fixes were checked with every test of the files they touch (456 API tests,
676 unit tests, the type check, 56 browser tests in Edge), not the whole suites. Details:
`app/docs/contract-issues/BER.md`.

**What is left:**

1. **The 3D team's run** and the fixes it calls for (a short last step, BEM), with the button's own small changes the
   review lists for it (`app/docs/boxes/BE-GAPS.md` section 6).
2. **One fault left for a next step:** "Turn +90°" on a desk that carries a computer can put the computer on the far side
   of the desk (put it back with Move); a 3ds Max file is not affected.
3. **Merging into `main`**, with your OK.

What is not built, and what is not proven yet: `app/docs/boxes/BE-GAPS.md`.

**Your three questions of 24 Nov** were answered as recommended, since you asked for speed: about 122 hours recorded
in the plan; a 3ds Max file is saved in the same version, with Undo (not as a new version); moving, turning and sizing
boxes the drawing has is built too. Any of them can still be changed.

**One caution until it is merged:** once you have saved edits beyond deleted boxes and heights (a name, a move, an
added box, a kind renamed), do not go back to the older app on `main`: it cannot open some of them and would drop others
when it saves.

**Checked once for the whole milestone (25 Nov):** unit 1498, the builder's 1211 (with its costliest runs), the API's
870 (also with the real builder), every acceptance step, the eight old versions walk as on 9 Nov, the whole browser suite
(429) and the viewer harness (86), all passing, but the one check that waits for the 3D team's files. Versions you have
already saved do not change. One test was corrected on the way (it counted the page's listeners and did not know the new
editing tools), and two browser checks that failed for reasons outside this work passed when run again. Details:
`app/docs/contract-issues/BEI.md`.

## Before 25 Nov

**17-19 Nov: the door finder's second round is done** and merged into `main` on this laptop: new versions use
door finder 2, which reads the 3D team's Revit suite far better (15 of 16 doorways instead of 7), with new Check-step
cards, adding a door by hand, and the other items under *Added on 18 Nov* below. **Restart the app first** (Ctrl+C, then
`npm run dev`). The text below that section is the 12 Nov milestone's, kept for the record.

The third milestone is built: **floors, rooms and stairs you can climb.** A new version of a drawing now gets a floor
wherever its walls, glass and doors make a room, holes where the drawing marks lift shafts, voids and stair wells,
ceilings at the heights you give, and stairs that Walk goes up and down. It was built on 11 Nov, put together and
checked overnight, and then checked by a separate review on 12 Nov, whose fixes were checked again from a clean start.

**Every test suite passes, every acceptance criterion that must pass does, and your path through the screens works in
Edge for the house and the bank**: from their DWGs to the viewer, both main stairs climbed up and down with the keys and
the mouse, ceilings shown in Walk only. The bank built through the screens gives its pinned new model byte for byte.

**Versions you have already saved do not change.** They look and walk exactly as on 9 Nov (checked probe by probe).
Only a new version is built the new way; the fold "Earlier build rules" on the Floors step gives the old way back.

The review found 22 faults, none of them serious (one medium-high, six medium, the rest low): **19 are fixed, each with
a test**; two small ones and the second half of a third are left (*What the review found*). Your two decisions on it
(12 Nov, both yes) are under *Decisions*.

Nothing has been put online or deployed. Everything runs on this laptop only. The work is committed on the branch
`milestone-rooms` and merged into `main`. (On 17 Nov you pushed `main` to GitHub yourself; the door finder round is on
`main` on this laptop and not pushed: pushing stays yours.)

## What to do now

1. **Restart the app**, because its server changed: in the PowerShell window where it runs, press **Ctrl+C**, then type
   `npm run dev` again and open http://127.0.0.1:5710 as before.
2. **Try it on the bank** (about 10 minutes): a **New project** from the bank's two DWGs in the project folder
   (`I1201 - LEVEL 1 GENERAL ARRANGEMENT.dwg` and `I1202 - LEVEL 2 ...`). On **Layers**, check the suggested roles (the
   stair layer `S-STRS` must be *stair*; set `G-ANNO-TEXT` to *room name*, where the bank keeps its room names); on
   **Floors**, levels 0 and 3.70 m, walls 3.70 m (the floors, ceilings and stairs are
   built the new way by themselves); then **Build**, look over the **Check** step and **Save**. In the viewer choose
   **Walk**, double-click on the floor at the foot of the main stair, face it and hold **W**: you climb to level 2 and
   its floor button lights up. Look up: the ceiling is there in Walk (and in Ghost), not in Orbit; the **Ceilings** tick
   hides it.
3. **Your own suite, if you like** (about 25 minutes the first time): your *Presidential_suite_Layout* version 1 has
   35 m² of floor, because this Revit export draws its interior walls on layer 0. **New version**, **Use the files of
   v1 again** (offered until 18 Nov), set layer **0** to *wall* on **Layers**, **Build**; on **Check**, set aside the
   items of each "single line" flag (furniture drawn on layer 0) and **Rebuild**. The floor then covers the suite (about
   277 m²), and the living room is one room with its names.

## Added on 12 Nov, after the milestone (your requests)

* **Jump.** In **Walk**, press **Space** for a hop about 0.6 m high. While you are up, furniture lower than the hop
  does not stop you; you can land on a chair or a table and stand on it, walk off its edge or hop down. Walls, glass and
  railings still stop you, a hop never carries you over a floor's edge or into a stair well, and a low ceiling cuts it
  short. It works in every version, old ones too; walking without Space is exactly as before (the eight old versions
  were walked again probe by probe: the same as on 9 Nov).
* **Chairs and stools no longer stop you** in Walk, in versions built from now on: around the bank's counters they left
  no way through. The **stops** tick in the furniture panel still makes them stop you. Versions already saved keep
  what they had.
* **A stair's "UP" is read on any layer**, an ignored one too. Your TEST_BANK's main stair stayed as lines because the
  bank writes its "UP" on `G-ANNO-TEXT`, which the Layers step suggests ignoring; it now climbs with your settings as
  they are. (Set `G-ANNO-TEXT` to *room name* anyway to get the bank's room names.)
* To see them on TEST_BANK: **New version**, **Use the files of v1 again**, **Build**, **Save**; in **Walk** the main
  stair climbs, the chairs let you through, and **Space** hops.
* Checked: unit tests 1033, the builder's 1067, the API with the real builder (the bank's new pinned model), 196
  browser checks (Walk, Ghost, Orbit, the stairs, the walk checks on fifteen versions) and the viewer's own 23. The four
  pinned new-rule models with chairs moved (their chairs' "stops"), nothing else in them; versions built the old way
  stay byte for byte.
* **Delete** (done 12 Nov; restart the app to get it). Each asks first and says what goes; nothing can be undone.
  * **A project:** the small bin on its card in the project list, or **…** beside the version picker, then **Delete
    project**. Its versions, drafts and uploaded drawings are removed from this computer.
  * **A version:** **…** beside the version picker, then **Delete this version**. The project's only version cannot be
    deleted (delete the project instead). Version numbers are never given again: delete v3, the latest, and the next
    save is v4, not a second v3.
  * **A draft:** **Drafts (n)**, then **Delete** beside it.
  * While a build of the project is running, a delete waits: it says to let the build finish or cancel it first.
  * The test projects that came with the app (bank, house, suite, hotel) can be deleted too.
  * Checked: unit tests 1044, the API's 576 (also with the real builder), every browser check (396, the deletes
    through the real API among them); the API only grew (`docs/contract-issues/DEL.md`).

## Added on 16-17 Nov (your requests)

Restart the app to get these (Ctrl+C, then `npm run dev`), then reload the page.

* **The hotel's stair climbs.** The hotel was made from two pictures on 2 Nov, before stairs could climb. The viewer now
  recognises an older model's complete stair of step blocks (every step the same height, the top one step below the
  next floor) and makes it climbable: in Walk, double-click at the foot, face the stair and hold **W** to reach Floor 2.
  Only the hotel's main stair is such a stair among every saved model; the 7 steps on its Floor 2, which lead to a floor
  not in the model, stay as they were. Nothing in the saved files changed.
* **The bank's narrow north stair climbs** (in a version built from now on). It stands outside the north facade, between
  the wall and its own railing; that strip had no floor, so the stair kept to lines. Such a strip now gets its floor
  where it is closed off; where it is not, the Check step flags it with **Floor here** / **It is outdoors** instead of
  leaving it out silently. Your TEST_BANK's v1 is as it was: make a new version (**New version**, **Use the files of v1
  again**, **Build**, **Save**) and both its stairs climb. The north stair is reached by double-clicking its steps: its
  top on Level 2 is a small closed pocket with no door (probably a door the door finder missed; its next round).
* **Delete one furniture box.**
  * **Orbit:** click a box: a magenta marker and a card (kind, family, size, floor); **Delete box** or the Delete key.
    Pieces standing on it (a computer on a table) go with it, and the card says so first.
  * **Walk / Ghost:** aim the crosshair at a box (within 6 m) and press **Delete**; a line at the bottom says what went.
  * **Undo:** **Ctrl+Z** (or the card's **Undo**). Every deleted box is listed under the furniture legend
    ("3 boxes deleted · Restore…"), with **Restore** for each and **Restore all**.
  * Saved with the version like the heights; the top bar says "Furniture saved · 3 boxes deleted". The furniture list,
    the 3ds Max script (its line 3 names the boxes left out, by their Max names) and the offline file leave them out.
  * **A new version** keeps a deletion where the same box stands in the same place (same floor by its level, family,
    place and size); any deleted box that comes back is named on the new version's page.
  * The client's offline file shows the deletions but has no Delete button.
  * For the 3D team: a Max scene built before boxes were deleted keeps them; delete those objects by the names in the
    script's line 3. The filtered script has not yet been run in real 3ds Max: please try the bank's with a few boxes
    deleted.
* Checked once for the whole batch (16-17 Nov): unit 1190, API 611 (also with the real builder), the builder suite,
  every acceptance step for the rooms, the eight old versions walk as on 9 Nov, the whole browser suite (404) and the
  viewer harness; then two reviewers, one reading the code and one using the app as you would; their findings fixed
  and the affected tests run again (`docs/contract-issues/BX.md`).

## Added on 18 Nov: the door finder's second round

**Restart the app first**: in the PowerShell window where it runs, press **Ctrl+C**, then type `npm run dev` again and
reload the page. Until you do, the old server refuses new uploads and room-fix saves.

**What changed for you:**

* **New versions use door finder 2.** On the 3D team's Revit suite it gets 15 of the 16 doorways right instead of 7,
  once layer 0 is set to wall. On the older drawings nothing is lost: only three openings change, all three passages
  that were never there (one on the house, one on each tower floor). Saved versions and drafts already open do not
  change, and "the earlier way" on the Floors step now also brings back the first door finder.
* **Layers step:** a tick **Also holds loose furniture** beside each wall layer, for a wall layer that also carries
  furniture drawn as loose lines (the Revit suite's layer 0). The rug, ottomans and armchairs are then read as
  furniture, not walls: no false openings, no doorway closings between armchairs, fewer stray lines to set aside. A note
  on the Check step lists what was read as furniture, with **Select**.
* **Check step:** a card where a door symbol got no opening, with **Not a door**, **Set aside the N lines across it** and
  **Add a door here**. **Draw a line** can also make a door or a window ("The line makes").
* **Picking on the plan:** a click takes wall lines first, the line it will take is outlined under the pointer, and a
  dragged box leaves door symbols out.
* **Room fixes remember their room.** When the same drawing is uploaded again and a fix would land in another room, it
  is held back and flagged: **Keep it here**, **Move it to ...** or **Remove the fix**.
* Also: a name written on a terrace stays the terrace's label; door swings no longer leave slivers of floor (the house);
  the bank's north stair gets a note that its top has no door; opening fixes are listed under "Fixes on this floor"
  with **Remove**; the rules line says which door finder the last build used, and if door finder 2 ever fails it offers
  **Build with the first door finder**.

**What to try** (about 20 minutes):

1. Restart (above).
2. **Your Revit suite:** **New version**, **Use the files of v1 again** (if that is no longer offered, upload
   `presidential suite_layout.dwg` from the project folder). On **Layers**, set layer **0** to *wall* and tick **Also
   holds loose furniture** beside it; **Build**. The rules line says "Doors and windows: door finder 2."
3. On **Check**: the card "A folded door got no opening" is the wardrobe's bi-fold. Its **Show** brings the five
   wardrobe lines at the far end of its doorway into view: select those lines (not the card's "Select the door
   symbol"), **Set aside**, **Rebuild**: the bi-fold is found. The fire-hose cupboard is read as an opening: give it
   **Not an opening**. The note "Door finder 2 read ... items of layer 0 as loose furniture" (about 1,600 in our
   tests) has **Select**: check that none of them is a wall.
4. **Add a door here**: on a door-symbol card, or **Draw a line** with "The line makes: a door", clicking the two sides
   of the doorway along the wall (the line is the door's width), then **Rebuild**: the door is cut.
5. **The bank:** a new version of TEST_BANK (**New version**, **Use the files of v1 again** or the bank's two DWGs,
   **Build**). The Check step notes "A stair's space has no door" at the top of the north stair on Level 2: no door is
   drawn there.

**The figures** (development figures, measured on the drawings the rules were made on; the test that counts is a drawing
the finder has never seen): the Revit suite 7 → 15 of its 16 doorways (16 once the wardrobe lines are set aside); the
four older drawings 139 of 143 and the tower 54 of 54, as before. Drawing by drawing: `docs/doors/GAPS.md`.

**The review (19 Nov).** Six reviewers went over the round: the code, the six rules tried on ordinary drafting cases
by two adversarial reviewers, the five drawings plotted, and your path through the screens, timed. They found 32
problems the tests did not catch; **30 are fixed** (two of them in door finder 2's rules: a door on a short wall drawn
in lines only was widened, and "Set aside the lines across it" could take a whole long wall line; its checks were run
again and pass as before), and a fresh check of the fixes found three more small ones in the screens, also fixed. Left:
the house's open casement sashes are still built as glass fins outside the facade, and some older check cards have no
"checked" answer. Details: `docs/doors/contract-issues/OR.md`.

**Your Check step, timed** (a person's time estimated as on 12 Nov): the Revit suite about **24 minutes** with door
finder 2 (about 37 with the first one), its second version about 9; the house about 24. The bar is 30 and 15.

**What is left:** the **sixth drawing**: one from another office that the finder has never seen, ideally a house with
Thai labels. It decides whether door finder 2 stays the default (the bar is 80 % right).

**Checked once for the whole round (18 Nov):** unit 1281, the builder's 1201 (with its costliest runs), the API's 744
(also with the real builder), every acceptance step, the eight old versions walk as on 9 Nov, the whole browser suite
(416) and the viewer harness (76), all passing. Nothing old moved: versions already saved, and versions built the
earlier way, are byte for byte as before. One acceptance script was corrected on the way (it compared a build made with
the first door finder with one made with door finder 2); details in `docs/doors/contract-issues/OI.md`. After the
review's fixes (19 Nov), the tests they touch were run again and pass: the builder's (with the doors golden), the
staff app's 416, and in the browser the doors spec (both arms), plan-canvas, rooms, the web app and upload specs (52).

## What is new

### Floors, holes, rooms and ceilings

* **A floor wherever a room is.** The floor is made from the whole network of walls, glass, doors and windows, not only
  from rooms the walls close completely. Door-sized gaps (up to 2.0 m) are closed automatically, as a doorway.
* **Areas that are nearly closed** (a strip beside the walls with a gap, a wide opening in an outside wall) are not
  floored by guesswork: the Check step flags each one, with buttons (**Close it here**, **Floor here**, **It is
  outdoors**, **Draw a line**).
* **Holes** where the drawing marks them: a rectangle with a cross (a lift shaft, a void) and the stair wells. Every cut
  cross is listed on the Check step with **It is floor**, in case a cross was furniture or a tile grid.
* **Rooms with their names**: the names on the drawing are placed in their rooms; a name with no room nearby, a room with
  several names and a large closed area that is no room are flagged.
* **Ceilings** under each floor above, at the ceiling height you type on the Floors step (or a default), shown in Walk
  and Ghost.

### Stairs

* **The stair lines are read** (straight, L and U stairs with landings): treads and landings are built, and the floor
  above is opened over the stair. **In Walk you climb them** with the keys or the mouse, up to 0.25 m a step; the floor
  buttons follow you.
* A stair the app cannot build safely **stays as lines and says why** (for example "16 steps for 3.90 m are 0.24 m
  each", or "no floor at its height"). On the Check step staff can answer it: **Climb it as drawn**, **Keep as lines**,
  or **Floor here** at its top.

### The Check step

* A **Rooms and stairs** tool: click a room or a stair to see it outlined, rename a room, give it or take away its floor
  or ceiling (**No floor here**, **No ceiling**), mark a gap **Not a doorway**, and the stair answers above.
* Stair flags have **Open this stair**; **Show** on a flag scrolls the plan into view; the plan opens fitted to the
  floor you chose.
* Fixes are kept as before: they apply at every rebuild and again when the same drawing is uploaded later.

### The 3ds Max script

Treads, landings and ceilings come across as live shapes with an Extrude, as the walls do (never Editable Poly); the
ceilings are hidden when the script opens, with a note saying how to show them.

## Drawing by drawing

From the gap report `docs/rooms/GAPS.md`, which compares each drawing's new version with its 9 Nov one:

| Drawing | Floor (m²), 9 Nov -> now | Stairs | What staff still answer |
|---|---|---|---|
| Bank | the same rooms, every one closed with no fix; the level 1 lift shaft is now cut | the main stair climbs (21 steps of 0.176 m) | nothing; the north stair stays as lines until **Floor here** is given at its top |
| House | ground 428 -> 513 (the glass living room, 81.6 m², now has floor) | the main L stair climbs (21 steps of 0.186 m); the service stair stays as lines (0.24 m steps; **Climb it as drawn** makes it climb) | the two areas on the terrace side (**It is outdoors**) |
| Old suite (`layout presidential test.dwg`) | 113 -> 476, with 53 m² of terrace | none drawn | the garden side inside the balustrade (161 m²): **Floor here** if it should have floor |
| Tower L29 / L30 | 445 / 504 -> 843 / 705 (the rooms between the core and the curtain wall) | stair A climbs (20 steps of 0.200 m); stair B stays as lines | stair B, whose storey height is assumed |
| 3D team's Revit suite | 35 -> 277 | none drawn | set layer 0 to wall and set aside its stray lines, as on 9 Nov; one door has floor on one side only |

**The staff's time** to answer a drawing's rooms flags, timed through the screens by the review's staff reviewer and
worked out for a person: about 25 minutes for the tower and 28 for the Revit suite on their first version (the target
is 30, so the suite is close); about 2 minutes for a second version, whose answers carry over (target 15).

## Test results (from a clean start, 12 Nov, after the review's fixes)

Run by the main session from a clean start, one step at a time, after the review's fixes; then the parts touched by
the one fault it caught, again. Details: `docs/rooms/contract-issues/RR.md` section 8.

| What is checked | Command | Result |
|---|---|---|
| Library versions are exactly the frozen list | `npm run check:pins` | OK (28 npm and 28 Python packages, the builder's 19, LibreDWG's 64 files) |
| Strict type check of all the code | `npm run typecheck` | 0 errors |
| Unit tests: the viewer and the staff app | `npm run test:unit` | **1023 passed**, 0 failed (851 on 9 Nov) |
| The builder's tests | `npm run test:builder` | **1067 passed**, 0 failed (15 min; 722 on 9 Nov) |
| API and store tests | `npm run test:api` | **561 passed**, 0 failed, also with the real builder (471 on 9 Nov) |
| API description and generated code | `npm run gen:api`, the additive check | no change; the API only grew |
| Build | `npm run build` | OK |
| Store rebuilt from the prototypes | seed, into a temporary folder | the same 5 stamps as on 9 Nov |
| The acceptance runs: the five drawings, old and new rules, through the API and the real builder | RA-1 ... RA-18 | **every must met**; the old versions' stamps as on 9 Nov; the bank's new model the pinned one |
| Browser tests in Edge, the stairs climbed and every walk check | `npm run test:e2e` and the review's layout checks | **396 passed**, 0 failed (43.5 min; 279 on 9 Nov) |
| The prototypes' own tests, unchanged | one at a time | all pass (the view-modes test 127 of 127 when run alone, as on 9 Nov) |

**What failed in this run, and what it was.** One real fault, caught by RA-18 and fixed (see *What the review found*).
Three others came from the test set-up and passed when run again properly: a reviewer's test run had left Python
bytecode files in the builder's folder, which one test forbids (removed); one API run's temporary folder was so deep
that its paths passed Windows' 260-character limit, which the app refuses on purpose (run again in a short folder); and
one timed check of the prototype view-modes test missed under load (run again alone).

## What the review found

Four separate reviewers looked at the milestone on 12 Nov: one compared the floors, holes, rooms and stairs with the
drawings' plots, one read the code, one tried to break it with awkward drawings, and one went through the screens as
staff would, without programming. They reported 34 findings: **22 faults and 8 points that needed an answer only**.

**Fixed, each with a test (19):**

* The Revit suite **lost its living room** once its stray lines were set aside (the room became a shape with no name):
  fixed; the 59.7 m² living and dining room is back, with its three names.
* **A tile grid, or furniture drawn as a rectangle with a cross, was cut as a shaft**, with no flag and no way back:
  the cross test is stricter now, and every cut cross is flagged with **It is floor**.
* **A gap over 3 m in an outside wall lost floor without a word**: such an open side is now flagged.
* **Raising the eye-height slider stopped the walker on stairs** (from 1.9 m) and under low ceilings: the slider now
  moves only the camera.
* **A stair fix in the inside corner of an L stair** found no stair: fixed; stair fixes now reach 0.5 m round the treads.
* On the Check step: **Show** on a flag far down the list moved a plan that was scrolled off screen; the plan opened small
  and off-centre; a picked room was not marked; stair cards had only Show; "rooms" meant two things on the Save step.
  All fixed.
* Smaller ones: one wall end could be used by two doorway closings; a closing line far from any wall (a drawing that has
  moved) now says so; texts with two decimals where three were needed; a stair's bottom point outside the floor; stair
  treads drawn in the wall colour instead of the legend's green; Walk stuck on a floor that has no floor plate.

**Caught by the re-run (1), fixed:** one of the review's own fixes (the wide-gap flag) took the place of an older flag
in one case: with a door missing from the drawing, the flag on the room behind it lost its **Close it here** line. A
must criterion (RA-18) caught it on the bank; it is fixed, with a test, and those checks were run again.

**Left as they are (3):**

* On the house, door swings drawn on the window layer leave seven slivers of floor of about 0.5 m² outside the north
  facade. With the door finder's next round.
* On the Revit suite, three rounded bits of floor (0.7 m² each) in the notches between the bays, outside the facade.
* When a drawing is uploaded again **and has moved**, a room fix can land in the wrong room without a warning (closing
  lines now warn). Warning for room fixes too needs a change to how fixes are saved: you said yes (12 Nov); it comes with
  the door finder's round.

## Time taken

The estimate was about **237 hands-on developer hours** (the plan's measure). Built by AI agents in **about 21 hours of
working time** (17 h by the build agents, about 4 h by the main session), about 9 % of the estimate, between 11 Nov
10:00 and 12 Nov 13:00, with pauses for the usage limit. The design (10–11 Nov) came before that and is not
counted, as before. For comparison: the foundation took about 13 h against ~40 h, the upload about 15 h against ~205 h.

## What comes next

1. **A second round of fixes for the door finder** (your order of 10 Nov). Its main causes are known from the Revit
   suite (wall lines drawn on across the doorways, furniture on the wall layer); the round also takes the door swings
   above, the small doorway closings between armchairs on the Revit suite, a flag for a door symbol that got no
   opening, and your two decisions of 12 Nov (below). The details are in the plan, next action 16. Until then the Check step repairs it by hand: for a doorway that got
   no door, select the lines drawn across it, **Set aside** and **Rebuild**; for an opening that is not there, give it
   the kind **Not an opening**. On the Revit suite these two brought 14 of its 16 doorways right (checked 11 Nov).
2. **Box editing** after that: rename and recolour furniture kinds, move pieces between kinds, add boxes by hand; then
   the real furniture models, finishes and lights.
3. For you: ask the 3D team to export Revit files with the walls on their own layer.

## Decisions

**Settled by you on 12 Nov** (both built with the door finder's round):

1. **A room name written on a terrace** stays that terrace's own label: not given to a room, not flagged. (No drawing
   has one yet; until then such a name goes to the nearest room within 1.5 m, or is flagged.)
2. **A room fix remembers its room** (its area and names), so the app flags it when a re-uploaded drawing has moved
   and the fix no longer fits. It changes the format fixes are saved in; fixes saved before keep working, without
   the check.

Open: nothing.

Settled by you on 4 Nov: the DWG upload first, then the box editing; Reset in the offline file stays as built; version
control on this laptop only. Settled on 10 Nov: the suite's furniture count (6 % over the prototype's, against a wish
of 5 %) is accepted; rooms and slabs with climbable stairs, then the door finder's second round, then the box editing.

Nothing in this milestone needs deploying. When anything goes online later, you run that deploy yourself.

## How to start it (one command, unchanged)

Open PowerShell in `C:\Users\DWP2\Desktop\Project walkthrough` (the project folder, or its `app` folder: since 10 Nov
both work) and type:

```
npm run dev
```

Then open **http://127.0.0.1:5710** in Edge or Chrome (type `127.0.0.1`, not `localhost`). To stop it, press **Ctrl+C**
in the PowerShell window. Nothing new needs installing: the converter and the builder's own Python are already set up.
Uploads and drafts are kept in `app\data`; the converted DXFs go to a cache folder,
`C:\Users\DWP2\AppData\Local\walkthrough\cache`.

Since 10 Nov, `npm run dev` no longer restarts the app's server by itself when its code changes: on Windows that restart
stopped the whole app in your PowerShell window (your check of 10 Nov, see *What failed*). So after an update, stop the
app with **Ctrl+C** and start it again with `npm run dev`; if it says a port is in use, wait a few seconds and try again.
When you press Ctrl+C, PowerShell shows two "Terminate batch job (Y/N)?" lines and its prompt comes back at once:
nothing needs typing. A build that is running when you stop the app finishes on its own; when the app is back it shows
as done (or, if the builder could not finish, as interrupted: then build again).

## Uploading a drawing and building it, step by step (since 9 Nov)

1. **New project.** On the project list, **New project**: the name, short name, project number and the office (or "New
   office..."). The office matters: the app remembers each office's layer roles. On a project's page, **New version**
   starts the same steps for a new version of it.
2. **Upload.** Drop the DWG files on the page (several at once; a DXF exported from AutoCAD works too). Each file goes up
   in pieces with its own progress bar. You can leave the page: when you come back and pick the same file, it carries on.
   Files up to about 315 MB are accepted.
3. **Files.** The app turns each DWG into a DXF with LibreDWG (a free converter that runs as a separate program) and
   checks that nothing was lost on the way:
   * green **ok**: nothing lost;
   * amber **minor**: nothing in the plan is missing, a few items only moved to layer 0;
   * red **loss**: parts were lost; the screen lists them and where they sit, and advises exporting a DXF from AutoCAD;
   * **failed**: the file could not be converted, with the reason.

   It also works out the units from the size of the door symbols. When the file's own setting disagrees (the house says
   inches, its doors measure right in millimetres), you press **Confirm**.
4. **Layers.** One row per layer, with what is drawn on it. The app suggests a role for each layer (wall, glass, door,
   window, column, stair, railing, furniture, room name, level tag, grid ... or ignore) from the office's memory, the
   layer's name and its contents. No AI. Doubtful suggestions are marked "check" and can be listed on their own. You
   change a role with its drop-down; everything saves by itself.
5. **Floors.** One card per floor: which file; which part of the sheet (the whole file, or a box you draw round the plan
   when several floors share one sheet); the level (typed, or picked from the drawing's own level tags); the wall height;
   door and window heights; and how the floor lines up with the first one (grid lines, the drawing origin, or two points).
   Below: the names used for photos and for the 3ds Max file, and the build options.
6. **Build.** A short checklist says what is still missing, if anything. The build then runs on this computer (one at a
   time; a second one waits its turn) with a progress bar and **Cancel**. At the end: the counts per floor, a top view
   and a 3D preview.
7. **Check.** Each floor's plan with what was built drawn over it, and a list of flags: things to look at, such as
   doubtful openings, lines on a wall layer with no partner line, lost blocks, large areas inside the walls with no
   floor, and furniture of no known kind. You can set aside items or whole blocks (and restore them), change an opening
   (door, window, passage or not an opening; its head and sill), accept or refuse a suggested wall along a room outline,
   give a furniture family a kind, and change heights; then **Rebuild**, and the screen lists what changed. Fixes are
   kept: they apply at every rebuild, and again when the same drawing is uploaded later.
8. **Save.** The result becomes a new version of the project and opens in the viewer. The furniture heights of the
   previous version carry over, and the office remembers the layer roles. The Downloads menu gives the 3ds Max script
   (now written from the model itself: every part live, never Editable Poly, furniture as boxes), the furniture list and
   the offline viewer.

A draft that is not saved yet stays on the project's page with **Continue**. Uploaded drawings stay on this computer: they
are never given to clients and never go into git. The furniture list now guards against Excel formulas (a name that
starts with = + - or @ is written as plain text), which settles the question left open on 4 Nov.

## Earlier: the upload milestone's final check (9 Nov), for the record

The sections below are as written on 9 Nov. The gaps marked *Comes with rooms and slabs* or *comes with the climbable
stairs* are now done (*Drawing by drawing*, above); the others stand.

### Your path through the app (final check, 9 Nov)

Run in Edge on `npm run dev`, through the screens only (nothing typed into the API), on a copy of the store. The real
`app\data` was never touched: it is still exactly as seeded (54 files, all identical).

**The bank, from its two DWGs: 15 of 15 steps worked.**

1. The project list showed the four projects. **New project**: "Bangkok Bank, Sampeng Branch", project no 26-0216, a new
   office "Owner Revit".
2. **Upload**: the two DWGs from the project folder went up in under a second.
3. **Files**: both read in about 35 s, both green **ok**.
4. **Layers**: 36 layers. With a new office (nothing remembered yet) 28 suggestions were already right; 8 roles were
   changed with their drop-downs to the bank's (for example `G-ANNO-TEXT` to room names, `A-GENM` and `E-COMM` to
   furniture).
5. **Floors**: levels 0 and 3.70 m, walls 3.70 m; the photo name, Max prefix and Max file name typed. No issues.
6. **Build**: the checklist was clear, the progress bar showed, done in 21 s.
7. **Check**: the plans with the parts, openings and flags drawn over them. The family "Fritz-Hansen_SH200 - Default"
   (8 chairs) was grey: given the kind **Chair / stool**; **Rebuild** (22 s); the list of changes showed chairs 67 -> 75.
8. **Save**: version 1, with the label the app proposes ("9 Nov 2026: built from I1201 ... and I1202 ...").
9. The version opened in the viewer (one 3D window, no error). **Walk**: the view moved with W and turned with the arrow
   key.
10. **The model is version 2's, byte for byte** (stamp `c3a9408304a2`), and so is the furniture list (CSV).
11. **The 3ds Max script.** The download, `Bangkok_Bank_Sampeng_v1.ms`, is **not** byte for byte the same as
    `bank_test\Bangkok_Bank_Sampeng.ms`, and is not meant to be: 859 of the 867 lines are identical; the other 8 are
    replaced by 11 lines of text: the comments at the top (they now say "built by the walkthrough app ... 9 Nov 2026" and
    name LibreDWG 0.14), two notes stored on the datum object ("Source", and a new "Built" line) and the window title
    ("Bank branch" instead of "Bank branch (test)"). Everything the script builds in Max is the same. The same saved
    model written with the 27 Oct texts gives `Bangkok_Bank_Sampeng.ms` **byte for byte**.
12. The offline file from the Downloads menu opened from disk with the network switched off.

**The house, from its one DWG, with its floor areas drawn: 11 of 11 steps worked; one fault found.**

1. New project "Test Sukhumvit Residence", no office. Upload: the one DWG.
2. **Files**: amber **minor** (nothing in the plan missing; 1 item moved to layer 0). Units: "the file says inches, its
   doors say millimetres (28 doors measure right in millimetres, 0 in inches): read in millimetres", confirmed with the
   button.
3. **Layers**: 55 layers, 13 roles changed (for example `STRUCTURE` to wall, `TEXT` to room names).
4. **Floors**: the two plans sit side by side on one sheet. For each floor, **Draw a box** and a drag round its plan
   (both boxes came within 1 cm of the ones the acceptance runs use); the levels **picked from the drawing's own level
   tags** (+0.90 and +4.80; the drawing labels them in Thai, shown as written); walls 3.90 / 3.50 m; door and window
   heights 3.00 / 2.60 m.
5. **Build**: done in 22 s: 213 parts, 86 openings, the upper floor lined up with the ground floor by the grid lines.
6. **Check**: 55 flags on the ground floor, 30 upstairs; 13 grey furniture families given the kinds the house's settings
   give them; **Rebuild**.
7. **Save**, the viewer, **Walk** on the ground floor, the Max script (its second line carries the model's stamp) and the
   CSV: all worked.

The walls, glass, openings and floors are exactly those of the acceptance run of the house (the same 213 parts and 86
openings). The furniture is not: **5 of the 13 families stayed grey after the rebuild** (the fault below), and the
screens read 7 small items (thinner than 0.25 m) that the acceptance settings leave out, because that limit has no box on
any screen: 86 pieces against 79. No dialog and no page error in either path. Both are fixed since (see *What failed*):
with its 13 words as the screens saved them the house now gets the acceptance run's furniture, and the 0.25 m limits are
typed on the Floors step.

### What each acceptance criterion showed

| | Criterion | Result | What it showed |
|---|---|---|---|
| A-1 | The bank uploaded again reproduces version 2 (must) | **Met** | Both ways (as a new project, and as version 3 of the bank): the model `c3a9408304a2` byte for byte; the furniture list, the top view and both converted DXFs equal; both drawings **ok**; the 24 + 25 openings equal the detector's; the Max script with the 27 Oct texts equals `Bangkok_Bank_Sampeng.ms` byte for byte; the version's own script equals the one expected for that day |
| A-2 | One 3ds Max script generator (must) | **Met** | The hotel's script byte for byte; two touching holes refused; a model with every kind of part runs in the stand-in for 3ds Max (builder tests) |
| A-3 | Taking in drawings (must) | **Met** | All 8 DWGs in the project folder convert: the bank's two, L29, L30 and the 3D team's new suite **ok**; the house and "layout presidential xx" **minor**; "layout presidential test" **loss** (8,254 of 142,182 items; the 4 lost blocks in the suite listed, with the advice to export a DXF from AutoCAD). Refusals, time and memory limits, Cancel and restarts: covered by the tests, all passed |
| A-4 | Reading and the openings detector (must) | **Met** | The readings equal the prototype's on six drawings, and the detector's openings equal record for record; the house reads in millimetres (28 doors against 4) though it says inches; 26 level tags; grid labels: bank 10, house 63, tower 0 |
| A-5 | The house, suite and tower build from a layer mapping and a floors setup only, with a gap report (must) | **Met** | All three build, are checked, save and open; the house's upper floor lines up by the grid lines (74.022 m, within 0.9 mm). The suite has 127 furniture pieces against the prototype's 120: 6 % more, the wish was within 5 % (a *should*, missed; accepted by you on 10 Nov). The gap report `docs/upload/GAPS.md` explains and classes every difference; this check rebuilt exactly the same models and got the same walk results |
| A-6 | Walk checks on every uploaded version (must for the bank; must run, should pass for the others) | **Met** | The bank, both ways: every wall, door and glass probe passes (80 wall spots, 39 doors, 44 glass probes). The others run, and their failing probes are exactly the ones the gap report lists and explains: house 4 doors and 2 glass, suite 1 door, tower 7 doors and 4 glass, the Revit suite 3 doors |
| A-7 | The staff path in Edge (must) | **Met** | Both browser tests pass: the bank through every screen to a saved version (5.5 min), and a drawing full of hostile names (nothing injected, no pop-up) |
| A-8 | Office memory (must) | **Met** | The office remembered the bank's roles; a new tower project of that office had its 13 shared layers suggested from the office; a new version of the bank kept its floor keys, names and position |
| A-9 | Fixes survive a rebuild and a re-upload (must) | **Met** | A set-aside item, a 108-item block, an opening fix and an accepted outline wall applied again, also after the same DWG was uploaded again (the same model byte for byte) |
| A-10 | Times on this laptop (should) | **Met** (one close) | Reading the bank's two DWGs 27.7 s (target 30 s; about 33 s while the browser and the dev servers also ran); the suite 93 s (150); builds: bank 15 s (45), house 17 s (60), suite 8 s (90); the most memory any step used 675 MB (1.5 GB); the house sheet redraws in 7.5 ms (50) |
| A-11 | Nothing else moved (must) | **Met** | The 4 Nov checks pass; the prototypes' own tests pass (the view-modes test after a re-run, see below); the seed gives the same 5 stamps; no prototype file or drawing changed and no new `__pycache__`; nothing deployed |
| A-12 | The 3D team's new Revit export of the suite (should) | **Met, with gaps** | Converts with nothing lost, reads, builds, saves and opens both ways (as a new project, and as version 2 of the suite); its Max script and furniture list download; its walk checks run (3 of 9 doors fail: no floor, see the gaps) |

### Test results (final check, 9 Nov 2026)

| What is checked | Command | Result |
|---|---|---|
| Library versions are exactly the frozen list | `npm run check:pins` | OK (28 npm and 28 Python packages, the builder's 19, LibreDWG's 63 files) |
| Strict type check of all the code | `npm run typecheck` | 0 errors |
| Unit tests: the viewer and the staff app | `npm run test:unit` | **842 passed**, 0 failed (73 files; 595 on 4 Nov) |
| The builder's tests: converting, reading, building, the Max script | `npm run test:builder` | **705 passed**, 0 failed (10 min) |
| API and store tests | `npm run test:api` | **471 passed**, 0 failed (295 on 4 Nov). Again in the strict mode with the real builder: 471 passed, nothing skipped |
| API description and generated code unchanged | `npm run gen:api` | No change |
| The API only grew: nothing of 4 Nov changed | `node tools/check-openapi-additive.mjs` | OK |
| Build | `npm run build` | OK: web app, offline template (783 KB), 5 offline files |
| Store rebuilt from the prototypes | seed (into a temporary folder) | the same 5 stamps: 4b02dc17f286, c3a9408304a2, f1b95c53eb3d, e43270cc0c9b, 6ab030750886 |
| The acceptance runs: 8 drawings, 14 uploads, 8 saved versions, through the API and the real builder | (A-1 ... A-12) | all done; table above |
| Browser tests in Edge: everything the prototype pages do, the staff app, the upload path and the walk checks | `npm run test:e2e` | **278 passed**, 0 failed, none needed a second try (27 min; 214 on 4 Nov) |
| Prototypes' own tests, unchanged | one at a time | all pass; the view-modes test after a re-run (next table) |
| Your path through the app, in Edge | `npm run dev` | bank 15 of 15 steps, house 11 of 11; one fault found |

**After the fixes of the same day** (the fault and the size limits; `docs/upload/contract-issues/UR.md`, section 8),
run by the fixer and again by a separate reviewer: version check ok (LibreDWG's 64 files with the licence text, below);
type check 0 errors; unit tests **851** passed (9 new); builder tests **722** passed (17 new; the bank's model and
furniture list unchanged); API tests **471** passed, also in the strict mode with the real builder; `gen:api` no change;
the additive check ok; build ok; the whole browser suite in Edge **279** passed (26.6 min, no retries), the final check's
278 plus a new upload test that gives two grey families with such names a kind and checks them after the rebuild (the
upload path now 3). The reviewer also took the house and the bank through the screens again: the house (34 steps) saves
model `1c07bfeef580`, the acceptance run's, byte for byte, with 79 pieces and none of the 13 families grey; the bank (15
steps) saves `c3a9408304a2` with its furniture list `b528bb2320ef`. Outside `app\` nothing changed during the fix and
its check.

How the 278 browser tests split:

| Area | Passed |
|---|---|
| Furniture | 68 |
| Model structure | 52 |
| Walk checks on the uploaded versions (A-6) | 48 |
| Orbit, Walk, Ghost and Camera | 40 |
| Build replay | 19 |
| Staff app | 19 |
| The check screen's plan | 14 |
| Offline file | 11 |
| Clean-up after closing a viewer | 5 |
| The upload path (A-7) | 2 |

The prototypes' own tests, unchanged:

| Test | Passed |
|---|---|
| View modes | 127 of 127 on the third run (126 in the first two: a photo check, see *What failed*) |
| Bank | 49 |
| Presidential suite | 37 |
| House openings | 13 |
| House furniture | 29 |
| Hotel | 56 |
| Furniture boxes | 87 |
| Max script checks: bank / suite / hotel | 137 / 151 / 196 |
| Openings detector | 139 of 143 right on the four older drawings, 54 of 54 on the tower (the gate is 80 %) |

Outside `app\`, the 616 files of the prototype folders and drawings are the same before and after, with the same sizes and
dates, and the same two `__pycache__` folders from October (none new). Two notes in `.claude\handoff` were written at
17:15 by a daily Claude task, not by these checks.

### What failed

1. **A fault on the Check step, found in your path (the house): fixed after the check.** Giving a grey furniture
   family a kind did nothing when the family's name had a capital letter right after a digit or a small letter, such as
   `TF2092P`, `A$C238E5230` or `SmartTable`. The Check step saves the name as the flag shows it (`TF2092P`); the builder
   read the family split at that point (`TF2092 P`), so the two never matched and the pieces stayed grey after the
   rebuild, while the drop-down still showed the kind you chose. In the house, 5 of the 13 families stayed grey: 8
   sanitary fittings, 2 beds and a coffee table. The bank was not affected ("Fritz-Hansen_SH200 - Default" has no such
   letter). **Now** the builder gives a family the kind of a word that names it, compared without spaces and capitals,
   whatever its capitals, digits, underscores or symbols, and the drop-down compares the same way, so it shows the kind
   the next build gives. A family of loose lines ("loose shapes on ...") can now take a kind too, which it never could.
   Settings saved before the fix work as they are. Checked: the house built with its 13 words as the screens saved
   them gives the acceptance run's model byte for byte; the bank, the suite and the tower are unchanged (the bank's
   model `c3a9408304a2` and furniture list `b528bb2320ef`). Tests added for it in the builder, the staff app and the
   browser (`docs/upload/contract-issues/UR.md`, "After the final check").
2. **One photo check of the prototypes' view-modes test** failed in two of three runs, a different one each time
   ("photo in Srisawan named after project, floor and lens", then "phone: photo taken"), and all 127 passed on the third
   run. Each waits a fixed 1.5 s for a 1920 x 1280 photo to appear, which this laptop's software drawing sometimes misses.
   The test is the prototype's own and unchanged; nothing in the app is involved.
3. **Two "should" targets, close:** the suite's furniture count (6 % over the prototype's, the wish was 5 %), and the
   bank's reading time (27.7 s on its own, within 30 s; about 33 s with the browser and the dev servers running too).
4. **A slip in the wording of the gap report:** `docs/upload/GAPS.md` said the version's Max script differs from the 27
   Oct file "in its 13 profile lines"; it is 8 lines replaced by 11 (the counting script skipped removed comment lines).
   The byte-for-byte checks of the scripts were right. Corrected after the check, in GAPS.md and in `UR.md`.
5. **The app stopped by itself during your check of 10 Nov: fixed the same day.** The check gave one of the server's
   code files a new date while the app ran; the server restarted itself to load it, and on Windows that restart also
   stopped the web server and npm, so the whole app stopped and PowerShell's prompt came back. My own checks had run
   without a real terminal window, where this cannot happen. `npm run dev` no longer restarts the server by itself (see
   *How to start it*). Two separate checks in real terminal windows confirmed the fix: the old setup stopped exactly as
   in your window; the new one keeps running when code files change; Ctrl+C stops everything within a second; and a
   build or a reading that is running when you stop the app finishes by itself and shows as done after a restart
   (`docs/upload/contract-issues/UI.md`, UI-5).

### Known gaps

#### The bank: none

Uploaded again from its two DWGs, it gives version 2's model byte for byte, with the same furniture list, top view,
openings and 3ds Max script (apart from the script's text lines, above).

#### The Sukhumvit house (one DWG, two floors on one sheet)

It builds from its one DWG with the two plans boxed on the sheet; the upper floor lines up with the ground floor by the
grid lines to within a millimetre, and all 86 openings are found where the prototype has them. Against the prototype:

* **No floor under the glass-walled living area.** The app makes a floor only for rooms that its walls close. The living
  area on the ground floor is closed by glass, so about 64 m2 there (and a small glass room upstairs) have no floor; the
  Check step flags it. Three sliding glass doors onto that area and one door in the small east building cannot be walked
  through for that reason. *Comes with rooms and slabs.*
* **Walls a little different.** The prototype had its own cutting rules for the house (fins, glass corners, lintel
  slots); the app uses the bank's rules: about 3 m2 of wall differs on the ground floor and 1 m2 upstairs, and the
  ground floor has 4 more lintels. *Later.*
* **Window glass** goes full height, as glass parts rather than separate panes: *accepted* (decided on 27 Oct).
* **4 window heights** that the prototype took from the elevations (the stair's tall glazing at 3.90 m, one at 2.55 m)
  get the floor's standard heights: *set them on the Check step now* with the opening editor.
* **Stairs** are tread lines and the upper stair void is not cut: *comes with the climbable stairs.*
* **Furniture:** the ground floor matches piece for piece (47); upstairs 32 against 29 (3 rug or zone outlines read as
  furniture). *Later.*

#### The presidential suite (`layout presidential test.dwg`)

* **The converter loses part of this drawing** (8,254 of 142,182 items; in the suite, three gym machines and one other
  block, which the prototype did not have either). The Files step says so and advises a DXF exported from AutoCAD.
* **The corridor walls and the facade glass are drawn as room outlines** here, so they are built only when you accept
  the suggested walls on the Check step (switch on "Walls along room outlines" on the Floors step). Accepting all 26
  suggestions overshoots: accept them one by one. The facade glass comes back only as thin panes (0.4 of 5.4 m2).
  *Option now.*
* **Most of the suite has no floor:** only 113 of about 556 m2 inside the walls, because the walls do not close without
  the corridor walls and the facade; the whole living and dining area has none, and one door fails the walk test for
  that reason. Flagged. *Comes with rooms and slabs.*
* **The prototype's hand-made parts** (the C-shaped wall round the sofa, the low kerbs at the jacuzzi, the cabana, a
  movable glass partition, the bath glass) are here full walls or ordinary lines. This milestone can set them aside but
  not lower them or change their kind. *Later.*
* **Openings:** the detector finds 25 against the prototype's 22 hand-checked ones (20 at the same place): *correct
  them on the Check step.*
* **Furniture:** 127 pieces against 120, every kind present. Room names come as drawn ("Bar 7,6m2"): *accepted.*

#### The tower (L29 and L30; no prototype to compare with)

* It builds, saves and walks. Levels 0.00 and 4.00 m with 4.00 m walls are assumed: the drawings give none.
* **About half of each floor has no floor.** The curtain wall does not close at its corners, so the rooms between the
  core and the facade get no floor: about 321 m2 on L29 and 190 m2 on L30. Flagged; most of the failing walk probes (5
  of the 7 doors, 3 of the 4 glass probes) come from this. *Comes with rooms and slabs.*
* **Openings** come from the detector, which scored 72 % on this drawing before its fixes (the gate is 80 %), so each
  doubtful one is flagged: 27 to look at. Two doors are blocked by something in the doorway: *fix on the Check step.*
* **39 single lines** on the wall layers (no partner line) are built as 1 m high items: *set aside those that are not
  walls.*

#### The 3D team's new Revit export of the suite (9 Nov)

* It converts with nothing lost and builds. But **its interior walls are on layer 0** among other line work, so with
  the office's roles only the facade, the columns and a few walls are built, and the floor is 35 m2. Now: set layer 0 to
  wall and set aside the 42 stray lines on the Check step. Better: ask the 3D team to export with the walls on their own
  layer. *Later:* walls recognised by their shape.
* **Furniture:** Revit family names the app does not know come out grey; give each a kind on the Check step (names like
  `SmartTable` take it since the fix after the final check).
* **As version 2 of the existing suite** it keeps version 1's position, which for this differently drawn file puts it
  3.5 km from the centre (it still works, but the wall walk check finds no spot to start from). For a re-drawn project,
  press **Reset** under "Model position" on the Floors step.
* Its 25 openings (9 doors, 15 windows, 1 passage) are listed in the gap report, for a later fair scoring.

#### Other gaps

* **The furniture size limits are now on the Floors step** (after the final check), under *Build options*: "Leave out
  furniture shorter than" (0.08 m unless you change it) and "Leave out furniture thinner than" (empty: no limit). The
  house's settings use 0.25 m for both; type them there and the 7 small lines that came in as grey furniture stay out.
* **"Use the files of v<n> again"** is no longer offered once a saved draft is cleaned up (7 days after saving): upload
  the files again. Keeping it needs a field the frozen contracts do not have: next milestone.
* **LibreDWG's full licence text** (GPL-3.0) is now in place (after the check, 9 Nov): fetched from gnu.org and put
  beside the converter as `vendor\libredwg-0.14-win64\COPYING`, recorded in the manifest
  (`npm run vendor:libredwg -- --add-licence <file>`), so the version check verifies it; nothing is left for you there.
* As on 4 Nov: the phone and tablet layout is parked (PC first); the tests' software drawing runs slower than the
  laptop's graphics; the web app's code is one 1.3 MB file.
