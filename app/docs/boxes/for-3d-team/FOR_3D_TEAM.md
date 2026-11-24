# Send to walkthrough: a first test in 3ds Max 2025 (draft, 24 Nov 2026)

For the 3D team. This is the bank's 3ds Max script (Bangkok Bank, Sampeng branch, the version 2 model) with one new button,
**Send to walkthrough...**. Please try it in 3ds Max 2025 and send us back the files it writes. Nothing in it has run in
3ds Max yet: your run is what tells us whether it works, and your files become the app's tests.

**The file:** `Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`. It builds exactly what the bank's script built before (the same
parts and the same 185 furniture boxes); the button and its marks are the only new things.

## What the button is for

You arrange the furniture boxes in 3ds Max (move, turn, resize, delete, copy, add). Staff then need those changes in the
walkthrough app. **Send to walkthrough...** writes one small `.json` file that lists every furniture box of the scene and
where it stands. Staff open that file in the app ("From 3ds Max..." on the version's page): the app lists what changed
and applies it. You can send as often as you like; a later file from the same scene only shows what changed since.

What the script does besides building:

* **At Build** (and with "Furniture boxes only") every furniture box gets two user properties: `BB_wtBuilt` (where and
  how big it was built) and `BB_wtName` (its name then). A hidden point `BB_WALKTHROUGH` on layer `BB_Datums` records which
  download built the scene. Build also makes the furniture layer of every floor and kind (`BB_L1_Furn_Seat`,
  `BB_L2_Furn_Table` ...), empty ones too.
* **At Send** it asks where to save the file (it suggests `bank-sampeng_v2_send_<date-time>.json` beside your scene).
  Before writing, it gives each **new box and each copy** a key (`BB_wtKey`), and a box you moved to **another floor**
  its new `BB_floor` / `BB_base`. Nothing else in the scene changes. **Save the scene after a Send**, so that the next
  Send knows those boxes.
* **After 3ds Max was closed:** open the scene, run the script again (MAXScript > Run Script) and press Send. **Do not
  press Build** in a scene that is built.

Rules for new boxes: make a **Box** (Create > Standard Primitives > Box) **on a furniture layer** (set that layer current
first, for example `BB_L1_Furn_Seat`): it becomes a box of that kind. A copy (Shift+drag, Edit > Clone) is read as a copy
of its original. A Box on any other layer is not read; the message at the end names it. Kinds and names are changed in
the app, not in 3ds Max. Please keep the boxes as Box objects (no Editable Poly), as always.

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
next step if you can.

1. **Build.** New empty scene. Run `Bangkok_Bank_Sampeng_v2_SEND_TEST.ms`. Press **BUILD THE MODEL**. Note the message and
   the time it took.
   * Check: 185 furniture boxes as before. The Layer Explorer shows `BB_Datums` with a hidden point `BB_WALKTHROUGH`, and
     the furniture layers for both floors and all 14 kinds (some empty).
   * Select any box. Modify panel: width, length, height. Right-click > Object Properties > User Defined: note what it
     shows (`BB_furnId`, `BB_wtBuilt`, `BB_wtName` ...). Also select the point `BB_WALKTHROUGH` (unhide it, or by name with
     H) and note its User Defined text.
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
8. **Timing.** The Listener prints one line per Send: `BB SEND TO WALKTHROUGH: 185 boxes in 1.2 s ...`. If you have a
   bigger scene built from our scripts, please time a Send there too (the button works in any of our furnished scripts
   once the app hands them out; for now only this bank script has it).
9. **Odd cases**, if there is time: press Send and **Cancel** the save dialog (expected: nothing changes); Send in a scene
   whose System Units are not metres (expected: a message, nothing written).

## What to send back

* every `send-*.json` file;
* the Listener's whole text;
* the notes of step 1 (the User Defined text of a box and of the point) and step 4 (handles and names);
* screenshots of any message that looked wrong, and the time of each Send;
* if you are happy to share it, the saved scene `bank_send_test.max` (it lets us check a box against its file).

Thank you. Questions to the walkthrough team; the main things we want to learn are listed below.

## What we want to learn (for the developers)

* Does the button run at all, and is every file valid JSON (the app reads it with a strict parser)?
* Do copies keep the original's user properties, and get a new name and a higher handle (`$.inode.handle`)? The script
  tells an original from its copies by the name it recorded, then by the lowest handle.
* Is `objectTransform` what we think after a pivot move, inside a scaled group, with a UVW Map modifier, after Scale?
* Does `getUserProp` give back what `setUserProp` wrote (texts that look like numbers, long texts)?
* Are `getLocalTime`, `nodeGetBoundingBox`, `createFile ... encoding:#utf8` and `getSaveFileName` as we expect in 3ds Max
  2025?
* How long does a Send take with 185 boxes, and with more?
