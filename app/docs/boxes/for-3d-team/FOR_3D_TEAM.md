# Send to walkthrough: what to try in 3ds Max 2025 (25 Nov 2026)

For the 3D team. This replaces the draft of 24 Nov (`for-3d-team/FOR_3D_TEAM.md`, which came with the test script); the
steps are the same, with a few words added about the app.

**In one sentence:** every 3ds Max script you download from the walkthrough app now has a new button, **Send to
walkthrough...**, that writes one small file listing where every furniture box of your scene stands, so that staff can
bring your changes back into the app. **Nothing in it has run in 3ds Max yet.** Your test is what tells us whether it
works, and the files you send back become the app's own tests. Until your run, the 3ds Max part is not called done.

## Which script to use

* **For this test: the bank's script, `Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`** (sent to you on 24 Nov; also in the app
  folder `app/docs/boxes/for-3d-team/`). It is the Bangkok Bank, Sampeng branch, version 2: the same parts and the same
  185 furniture boxes as the bank's script you ran on 28 Oct, plus the button. It is byte for byte what the app hands out
  today for that version when nobody has edited its boxes.
* **Later, any script from the app**: on a version's page, **Downloads**, **3ds Max script**. Every version that has
  furniture boxes gets the button.
* Staff can now also edit the boxes in the app (rename a kind, change its colour, name a box, move, turn, resize,
  delete or add a box). A script downloaded after such edits already carries them: a named box has its name in its
  object name, a box added in the app is built like the others, a kind's colour and its height spinner follow the app,
  and the first lines of the script say what was edited. For this test please use the file we sent, with no edits.

## What the button is for

You arrange the furniture boxes in 3ds Max: move, turn, resize, delete, copy, add. **Send to walkthrough...** writes one
small `.json` file that lists every furniture box of the scene and where it stands. You give that file to staff. They
open it in the app (**From 3ds Max...** on the version's page): the app lists what changed (moved, turned, resized,
deleted, added, copied, a different height for a kind, and boxes changed both in 3ds Max and in the app), shows each box,
and saves it when staff press **Apply** (and **Undo** takes it back). You can send as often as you like; a later file
from the same scene only lists what changed since the last one staff applied.

What the script does besides building:

* **At Build** (and with "Furniture boxes only") every furniture box gets two user properties: `BB_wtBuilt` (where and
  how big it was built) and `BB_wtName` (its name then). A hidden point `BB_WALKTHROUGH` on layer `BB_Datums` records
  which download built the scene. Build also makes the furniture layer of every floor and kind (`BB_L1_Furn_Seat`,
  `BB_L2_Furn_Table` ...), empty ones too.
* **At Send** it asks where to save the file (it suggests `bank-sampeng_v2_send_<date-time>.json` beside your scene).
  Before writing, it gives each **new box and each copy** a key (`BB_wtKey`), and a box you moved to **another floor**
  its new `BB_floor` / `BB_base`. Nothing else in the scene changes, except in a scene built before the button: there
  the first Send also makes the hidden point `BB_WALKTHROUGH` (its message may still say "Nothing in this scene was
  changed"). **Save the scene after a Send**, so that the next Send knows those boxes (and that point).
* **Keep the two hidden helpers** on layer `BB_Datums`: the point `BB_WALKTHROUGH` and the datum `BB_ORIGIN_DWG`. Do not
  delete them, and take them along when you merge the boxes into another scene: without the point the app cannot tell
  which boxes you deleted, and without the datum it has to work out where the drawing's origin is from the boxes.
* **After 3ds Max was closed:** open the scene, run the script again (MAXScript > Run Script) and press Send. **Do not
  press Build** in a scene that is built.
* Nothing the button does converts or collapses a box, or adds a modifier: the boxes stay live Box objects.

**Rules for new boxes:** make a **Box** (Create > Standard Primitives > Box) **on a furniture layer** (set that layer
current first, for example `BB_L1_Furn_Seat`): it becomes a box of that kind. Put it at its floor's height (a box for
Level 2 stands 3.70 m up): the app puts a new box on the floor it stands on, as the Send's own floor does. A copy (Shift+drag, Edit > Clone) is read
as a copy of its original, with the original's kind. A Box on any other layer is not read; the message at the end names
it. **Kinds and names are changed in the app, not in 3ds Max** (a box moved to another kind's layer stays its old kind
and the app says so). Please keep the boxes as Box objects (no Editable Poly), as always: a converted or collapsed box
is read from its bounding box, and one whose turn was reset (Reset XForm) is not applied.

The layers and the kinds they mean (the bank):

| Layer suffix | Kind | | Layer suffix | Kind |
|---|---|---|---|---|
| `Atm` | ATM / kiosk | | `Seat` | Chair / stool |
| `Computer` | Computer / monitor | | `Sofa` | Sofa / armchair |
| `Printer` | Printer / copier | | `Table` | Table / desk |
| `Phone` | Telephone | | `CoffeeTable` | Coffee / side table |
| `Tv` | TV / wall screen | | `Cabinet` | Cabinet / casework |
| `Partition` | Privacy screen / panel | | `TallCabinet` | Tall cabinet / wardrobe |
| `Plant` | Plant | | `Sanitary` | Sanitary fitting |

## The test, step by step

Please keep the MAXScript Listener open (F11) the whole time: copy all its text at the end and send it with the files.
Use one folder for everything. If a step fails or a message looks wrong, note it, take a screenshot, and go on with the
next step if you can. About an hour in all.

1. **Build.** New empty scene. Run `Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`. Press **BUILD THE MODEL**. Note the message and
   the time it took.
   * Check: 185 furniture boxes as before. The Layer Explorer shows `BB_Datums` with a hidden point `BB_WALKTHROUGH`, and
     the furniture layers for both floors and all 14 kinds (some empty).
   * Select any box. Modify panel: width, length, height. Right-click > Object Properties > User Defined: note what it
     shows (`BB_furnId`, `BB_wtBuilt`, `BB_wtName` ...). Also select the point `BB_WALKTHROUGH` (unhide it, or pick it by
     name with H) and note its User Defined text.
   * Save the scene as `bank_send_test.max`.
2. **Send right after the build.** Press **Send to walkthrough...**, save as `send-01-built.json`.
   * Expected message: "Read 185 boxes (0 new, 0 copies). Saved to ... Nothing in this scene was changed."
3. **Simple changes**, then Send as `send-02-changes.json`:
   * move one chair about 1 m;
   * turn one desk 90 degrees (Rotate, about Z);
   * resize one box in the **Modify panel** (width and length);
   * resize another box with the **Scale** tool (Local coordinates, along one axis only);
   * scale one box **uniformly to 90 %**;
   * delete one desk **and** the computer on it (both);
   * delete another desk but **keep** its computer.
4. **Copies**, then Send as `send-03-copies.json`:
   * copy one chair twice with **Shift+drag** (Copy, not Instance) and once with **Edit > Clone**;
   * copy one of those copies again (a copy of a copy);
   * before sending, type `$.inode.handle` in the Listener with the original selected, then with each copy, and note
     the numbers and the copies' names.
   * Expected: "Read ... boxes (0 new, 4 copies) ... 4 boxes got a key or a new floor: save the scene now."
   * **Save the scene**, then Send again as `send-04-again.json` (expected: no new keys, "Nothing in this scene was
     changed.").
5. **Harder changes**, then Send as `send-05-more.json`:
   * group two boxes (Group > Group) and scale the group;
   * move one box's pivot (Hierarchy > Affect Pivot Only), then turn that box;
   * add a **UVW Map** modifier to one box (and move it a little);
   * rename one box; hide one box;
   * make a new **Box** on layer `BB_L1_Furn_Seat` (set it current first) and one on layer `0`;
   * move one box up to **Level 2** (3.70 m higher, onto the upper floor);
   * if you can: tilt one box a few degrees about X, and mirror one box (Mirror tool).
   * Expected: the message names the Box on layer `0` as skipped.
   * **After** this Send, press **Update levels and heights**: the box you moved to Level 2 must stay on Level 2 (the
     Send gave it its new floor). Note whether it does. (Pressed before a Send, it would put the box back on Level 1.)
6. **Reopen.** Save, close 3ds Max, open the scene again, run the script again (**do not** press Build), press Send,
   save as `send-06-reopened.json`.
7. **Furniture boxes only.** In the same scene, delete every object on the `BB_*_Furn_*` layers (and the copies). Tick
   **Furniture boxes only**, press Build. Then Send as `send-07-boxes-only.json`.
8. **Timing.** The Listener prints one line per Send: `BB SEND TO WALKTHROUGH: 185 boxes in 1.2 s, 0 skipped, saved to
   ...`. If you can, also download the 3ds Max script of a bigger furnished version from the app (the suite or the
   hotel), build it and time a Send there. A file holds about 0.7 KB per box; the app takes files up to 8 MB (about
   11,000 boxes).
9. **Odd cases**, if there is time: press Send and **Cancel** the save dialog (expected: "Nothing was written and
   nothing in this scene has been changed."); Send in a scene whose System Units are not metres (expected: a message,
   nothing written).

## What to send back

* every `send-*.json` file;
* the Listener's whole text;
* the notes of step 1 (the User Defined text of a box and of the point) and step 4 (handles and names);
* screenshots of any message that looked wrong, and the time of each Send;
* if you are happy to share it, the saved scene `bank_send_test.max` (it lets us check a box against its file).

Give them to whoever sent you the script; they reach the walkthrough team. We then put your files into the app's
tests, fix what your run finds and tell you what changed.

## Later, in daily use

* **Send whenever you like**; staff apply the file in the same version of the app, and can undo it.
* **A box changed in both places** (moved in 3ds Max and also moved or deleted in the app since your scene was built)
  is shown to staff as a conflict: 3ds Max wins unless they tick "keep the app's".
* **Heights**: the app reads one height per kind from your boxes and offers it to staff ("take 3ds Max's"); a single
  box's own height is not kept.
* **Not read**: a tilted box, or one scaled into a slanted (skewed) shape: the app lists it as "not applied" and asks
  for it to be scaled in Local coordinates or in the Modify panel. A mirrored box is read without the mirror.
* **To bring staff's later edits into your scene:** Send first, staff apply it, download the script again from the app,
  delete the `BB_*_Furn_*` objects, tick **Furniture boxes only** and press **Build**.
* **A scene built before the button** (from an older download) can still Send once you run the new script in it: the
  app works out which version it belongs to and says so; staff can choose another.

## What we want to learn (for the developers)

* Does the button run at all, and is every file valid JSON (the app reads it with a strict parser)?
* Do copies keep the original's user properties, and get a new name and a higher handle (`$.inode.handle`)? The script
  tells an original from its copies by the name it recorded, then by the lowest handle.
* Is `objectTransform` what we think after a pivot move, inside a scaled group, with a UVW Map modifier, after Scale?
* Is `classOf o.baseObject` still `Box` for a box with a modifier on it?
* Does `getUserProp` give back what `setUserProp` wrote (texts that look like numbers, long texts)?
* Are `getLocalTime`, `nodeGetBoundingBox`, `createFile ... encoding:#utf8`, `getSaveFileName` and the hidden point
  (`isHidden`, `ignoreExtents`, added to `BB_Datums`) as we expect in 3ds Max 2025?
* Does "Update levels and heights" keep a box that the Send moved to another floor?
* How long does a Send take with 185 boxes, and with more?

Thank you. Questions to the walkthrough team.
