# What we need from the 3D team for the walkthrough's furniture models and finishes (final, 14 Dec 2026)

For the 3D team. This replaces the first note of 10 Dec. No dates are promised. Part 1 and part 2 can start now; part 3 is a
test in 3ds Max 2025 that we will send when you are ready.

**In one sentence:** the walkthrough app now has a **Library** where your furniture models are added once, and every furniture box
in every project whose family has a model shows your model instead of the coloured box (in the app, in the client's offline
file, and, with a new button, in your 3ds Max scene). We need **10 to 20 models**, **where your model folder is**, and **one
run of the three new 3ds Max parts**.

## 1. The 10 to 20 furniture models

**Which ones.** The ones that appear most. `furniture_test/bank_families_for_3d_team.csv` (opens in Excel) lists the bank's 54
families with how many pieces each has: its first 20 rows cover about 150 of the bank's 185 pieces. Pieces from other projects
(the presidential suite, the house) are welcome too.

**How to export each one** (File > Export > glTF, as `.glb`; FBX only if `.glb` is not possible; an FBX comes without its
textures):

1. **One CAD family per file, named exactly after the family**, the first column of that list, for example
   `mollie_chair_a685_revit - A685 2.glb`. A family drawn as a set (a screen, a keyboard and a mouse) stays one file with the
   parts where the CAD block draws them. **Use plain English letters, digits, spaces, `-` and `_` in the name**: the app files
   the model under the name you give (a character Windows does not allow, `\ / : * ? " < > |`, becomes `_`), and the 3ds Max
   button below looks for the `.max` file by that same name with accents simplified and any other letters (Thai) left out.
2. **At the origin, the way the CAD block is drawn:** the block's insertion point (the Revit family's origin) at 0, 0, 0 with the
   pivot there too; the front towards -Y (the Front view); the base on the floor (z = 0); no turn. The app places every copy by
   its block's insertion point, turn and mirror. (Your 3 Nov files were exported in place, 2 to 26 m from the origin and turned
   by an odd angle: the app now squares such a model up and centres it on its footprint by itself, so those files can be added,
   but the rule above is still the one to follow: the origin you choose is what the app uses when it lies on the piece.)
3. **Real size, with no scale and no mirror left on the object:** use Reset XForm on a copy and collapse it before exporting.
4. **Materials:** convert V-Ray or Corona materials to **Physical Material** first (Rendering > Scene Converter), or use the
   glTF Material. A model that comes out black means the conversion was missed; the app then offers a plain colour for it, but
   your own material is better.
5. **Textures:** keep a UVW map on every object and use bitmaps in the material; they are packed into the `.glb`. 1024 px maps
   are enough; 2048 only for a big piece with its own print (the app shrinks larger pictures to 1024 px for the browser).
6. **Send them at full detail.** Do not make a light version: the app slims each model once itself, into two copies, and checks
   each copy against your original (every side within 2 %). Your original stays untouched in the Library for 3ds Max and is
   never sent to a browser.
7. **Send one file first.** We check its size, place, materials and textures and reply before you do the rest.

**What you sent on 3 Nov, and what to change.** The first sample (`Chair.glb`) and the eight files for the bank (banquet,
monitor, side table, sofa, stool, two visitor chairs, working table) were a good start; our notes are in
`furniture_test/bank_furnished/FEEDBACK_FOR_3D_TEAM.md`. The app now reads all nine (the chair squared up by 60 degrees, sizes
within a few millimetres of the originals).

- **Right:** the real size (within a few millimetres of the CAD block), clean meshes with no export errors, and six of the eight
  light enough to use as they are.
- **To change:**
  - all 23 materials came out as a black "fallback Material", and there were no UVs or textures (points 4 and 5);
  - scale left on the objects (6.4 on one chair, 2.26 on the keyboard, 304.8 on the sofa, a mirror on a table leg): point 3;
  - the working table's pivot was 1.8 m from the table: point 2;
  - three files did not stand on their own piece (sofa, stool, side table), and two were not the CAD piece (the banquet was one
    3 m bench where the drawing has four 1 m modules; the monitor file's keyboard sat 0.5 m from where the block draws one):
    points 1 and 2;
  - the files were called `sofa`, `stool`, `side table`: they need the family's exact name (point 1);
  - the visitor chair (the mollie chair) is 241,326 triangles. That is fine: we slim it ourselves.

## 2. Your model folder

Please tell us **where your model folder is** (the shared folder that holds your furniture models), and keep one **`.max` file
per piece in it, with exactly the name of the `.glb` you sent for it and `.max` at the end** (`mollie_chair_a685_revit - A685
2.max`), holding the same model: at the origin as in point 2 above, **already squared up, front towards -Y, base on z = 0**. The
button in part 3 does not turn a model: it only moves one that is not at the origin to its plan centre and its base to z = 0.
A character Windows does not allow in a file name is written as `_` (the family list did the same). **Two files can never
share a name**: if two models of the library would give the same `.max` name (the same name from two folders, names that differ
only in capital letters, or only in letters the 3ds Max name leaves out), the later one gets `-` and six characters of its key
at the end of its name (for example `chair-3f2a1b.max`); the `BB_model` property of each box shows the name that box expects.

## 3. The run of the new 3ds Max parts

The scripts the app gives out (**Downloads > 3ds Max script** on a version's page) now have up to three more things. Each shows
only when the version needs it. **Nothing of them has run in 3ds Max yet**, so until you have run them they are not called
done; the files and messages you send back become the app's own tests. When you are ready we send a script built from a
version with all three switched on, and a one-page list of what to try; here is what you will be testing:

* **Swap in models...** (a new button after "Send to walkthrough..."; shown when some furniture box shows a library model).
  Build first. Each such box gets two user properties, `BB_model` (the `.max` file to use) and `BB_ins` (where the drawing
  placed the model). Pressing the button asks for your model folder, merges each `.max` file it needs once, and puts an
  instance at every box that names it, on layer `BB_L1_Models` (one per floor), at the box as it stands now, turned and
  mirrored as the drawing placed it. **The boxes stay**: live Box objects, never converted; hide their furniture layers to
  see the models alone. Pressing it again deletes the models it put in before and makes them again. A file it cannot find is
  named in the message at the end; its boxes get no model. To use another file for one box, change `BB_model` in Object
  Properties > User Defined and press again.
* **Add finishes...** (after "Collapse all now"; shown when staff switched Finishes on and the version has rooms). Press it
  after the build. It makes one thin object per finish surface: each room's floor 5 mm on the slab, its ceiling 5 mm under the
  ceiling, its walls 5 mm in front of each wall face (cut at doors and windows), on layer `BB_L1_Finishes`, as an editable
  spline plus Extrude (never Editable Poly). Each takes a material named `BB <finish name>`: your scene's material of that
  name if there is one, else a plain one in the finish's colour. **So the way to give a finish its V-Ray or Corona look is to
  make a material with that exact name and press the button again** (the button keeps the materials that sit on the finish
  objects it replaces, so your V-Ray or Corona material stays). A finish named like a material the build makes itself (`Wall`,
  `Glass`, `Rail`, `Single`, `Slab`, `Frame`, `Step`, a `Look ...` colour or a `Furn ...` box) gets `_2` at the end of its
  material name, so it never shares that one. The levels are read from the window each time: after "Update levels and
  heights" press the button again to follow a change of **levels**. The heights of the wall and ceiling finishes are the
  app's model, baked into the script: after a change of **heights**, download the script again for the finishes. Textures from
  the app are not carried.
* **Colours of the structure** (no button). If staff recoloured the walls, glass, columns, lintels, floors, railings or stairs
  in the app, the build uses materials named `BB Look Walls`, `BB Look Glass`, `BB Look Columns` ... with those colours. Glass
  stays see-through (opacity 30).

**What to check, in plain words:** the models stand where the boxes are, the right way round, on the floor, mirrored where a
Revit family is flipped; no material is black; a second press replaces instead of doubling; the finish objects sit on the
floors, ceilings and walls without gaps or overlaps at doors; the materials have the names above; the boxes are still Box
objects. **What to send back:** the saved `.max` scene, a screenshot of each result, the text of the MAXScript Listener if a
message says "stopped", and anything that was slow or confusing.

**Not in the 3ds Max script, on purpose:** light fittings (the app reads them from the lighting layer and shows them at night;
they do not go to 3ds Max yet), saved views and cameras, the sun.

## One more request: Revit exports

When you export a Revit plan to DWG, please put the **interior walls on a layer of their own**. The suite's new export puts them
on layer 0 with other line work, so today it builds fully only after staff set that layer to wall and set aside about forty
stray lines by hand.
