# What we need from the 3D team for the walkthrough's furniture models (10 Dec 2026)

For the 3D team. No dates are promised: this tells you what we will ask for, so you can start with the first part now.

**In one sentence:** the walkthrough app is getting a **Library** where your furniture models are added once, and every
furniture box in every project whose family has a model will show your model instead of the coloured box. For that we
need three things from you: **10 to 20 models**, **where your model folder is**, and, later, **a run of some new parts of
the 3ds Max script**.

## 1. The 10 to 20 furniture models

**Which ones.** The ones that appear most. `furniture_test/bank_families_for_3d_team.csv` (opens in Excel) lists the
bank's 54 families with how many pieces each has: its first 20 rows cover about 150 of the bank's 185 pieces. Pieces from
other projects (the presidential suite, the house) are welcome too.

**How to export each one** (File > Export > glTF, as `.glb`; FBX only if `.glb` is not possible):

1. **One CAD family per file, named exactly after the family**, the first column of that list, for example
   `mollie_chair_a685_revit - A685 2.glb`. A family drawn as a set (a screen, a keyboard and a mouse) stays one file with
   the parts where the CAD block draws them.
2. **At the origin, the way the CAD block is drawn:** the block's insertion point (the Revit family's origin) at 0, 0, 0
   with the pivot there too; the front towards -Y (the Front view); the base on the floor (z = 0); no turn. The app places
   every copy by its block's insertion point, turn and mirror, so the model must match the block sitting at 0, 0, 0.
3. **Real size, with no scale and no mirror left on the object:** use Reset XForm on a copy and collapse it before
   exporting.
4. **Materials:** convert V-Ray or Corona materials to **Physical Material** first (Rendering > Scene Converter), or use the
   glTF Material. A model that comes out black means the conversion was missed.
5. **Textures:** keep a UVW map on every object and use bitmaps in the material; they are packed into the `.glb`. 1024 px
   maps are enough; 2048 only for a big piece with its own print.
6. **Send them at full detail.** Do not make a light version: the app slims each model once itself, in two copies, and
   checks the copy against your original. Your original stays untouched in the Library for 3ds Max and is never sent to a
   browser.
7. **Send one file first.** We check its size, place, materials and textures and reply before you do the rest.

**What you sent on 3 Nov, and what to change.** The first sample (`Chair.glb`) and the eight files for the bank
(banquet, monitor, side table, sofa, stool, two visitor chairs, working table; our notes are in
`furniture_test/bank_furnished/FEEDBACK_FOR_3D_TEAM.md`) were a good start.

- **Right:** the real size (within a few millimetres of the CAD block), clean meshes with no export errors, and six of the
  eight light enough to use as they are.
- **To change:**
  - all 23 materials came out as a black "fallback Material", and there were no UVs or textures (point 4 and 5);
  - scale left on the objects (6.4 on one chair, 2.26 on the keyboard, 304.8 on the sofa, a mirror on a table leg): point 3;
  - the working table's pivot was 1.8 m from the table: point 2;
  - three files did not stand on their own piece (sofa, stool, side table), and two were not the CAD piece (the banquet was
    one 3 m bench where the drawing has four 1 m modules; the monitor file's keyboard sat 0.5 m from where the block draws
    one): points 1 and 2;
  - the files were called `sofa`, `stool`, `side table`: they need the family's exact name (point 1);
  - the visitor chair (the mollie chair) is 241,326 triangles. That is fine: we slim it ourselves.

## 2. Your model folder

Please tell us **where your model folder is** (the shared folder that holds your furniture models), and keep one **`.max`
file per family in it, named after the family**, the same name as its `.glb` with `.max` at the end, holding the model at
the origin as in point 2 above. A character that Windows does not allow in a file name (`\ / : * ? " < > |`) is written
as `_`, as the family list already did.

This is for a later **Swap in models** button in the 3ds Max script: it will ask for that folder, merge each family's
`.max` file once, and place a copy of the model at every box. Nothing is asked of you yet beyond the folder and the
names.

## 3. A later run of the new 3ds Max parts

When the new parts of the script exist we will send you a script and a short list of what to try, as we did for **Send
to walkthrough**. They are: a material for each kind of structure (walls, glass, columns ...) with the app's colours;
thin finish objects on a layer of their own, whose materials carry the finishes' names, so that you swap in V-Ray or
Corona materials by name; and the **Swap in models** button. Nothing of them has run in 3ds Max yet, so until you have
run them they are not called done. Your files from that run become our tests.

## One more request: Revit exports

When you export a Revit plan to DWG, please put the **interior walls on a layer of their own**. The suite's new export puts
them on layer 0 with other line work, so today it builds fully only after staff set that layer to wall and set aside
about forty stray lines by hand.
