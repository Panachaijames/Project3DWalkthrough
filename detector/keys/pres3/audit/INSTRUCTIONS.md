# Blind audit of 10 places in `Pres-3.dwg`: instructions for the auditors

You are asked to judge 10 places in a drawing, from the drawing alone. Each place claims that an opening (a door, a
window or a doorless opening) runs between two ends. A claim may be right. It may be wrong in kind, width or ends, or
there may be no opening there at all. The places are numbered P01 to P10 in no particular order, and the numbers and the
order say nothing about them. Judge every place on its own and the same way.

Work alone. Another auditor is doing the same job separately: do not open their files, and do not try to agree with
anyone.

## What you may open

- **In this folder** (`detector/keys/pres3/audit/`): this file, `places.json` (the 10 places), `places/P01.png` to
  `places/P10.png` (one close-up per place) and `draw_box.py` (it draws any box of the drawing in the same style: see
  "Tools").
- **The drawing itself, read only**, in the scratch folder `C:/Users/DWP2/AppData/Local/Temp/wt-h6/data/pres3/`:
  `prims.pkl` (the drawing flattened into a list of items; format below) and `plan.dxf` (the DXF made from the DWG;
  `ezdxf.recover.readfile` reads it).
- **Seven pictures of the drawing that carry no marks**, in `detector/keys/pres3/pictures/`: `overview_all.png`,
  `overview_layer0.png`, `detail_foyer_west.png`, `detail_tv_wall.png`, `detail_master_bath.png`,
  `detail_bedroom2_lobby.png` and `detail_corridor.png`.
- `detector/tools/prims.py`, the program that made `prims.pkl`, if the format note below is not enough.

## What you must not open

Do not open, list, search or summarize any of the following. They hold lists of openings that other people made, or
how the places were chosen, and your judgement has to come from the drawing alone.

- `detector/keys/pres3/audit_secret/`, in any way.
- Everything else in `detector/keys/pres3/`: `pres3.json`, `README.md`, `spec.json`, `description.md`,
  `drawing.json`, `layer_roles_from_description.json`, `labels/`, `parts/`, `disputes/` and `scripts/`.
  (`draw_box.py` imports one module from `scripts/`; running `draw_box.py` is fine.) In `pictures/`, do not open
  `INDEX.md` or any picture other than the seven above: the tiles, `overview_structure.png`, `place_*.png` and
  `setaside_*.png` carry marks of places that someone else listed.
- The other auditor's work: any `work_auditor*/` folder or `verdicts_auditor*.json` file that is not your own.
- Everything else in `detector/`: any program that looks for openings and anything such a program wrote
  (`openings*.py`, `geomkit.py`, `render_openings.py`, `run_all.py`, `output*/`, `blind_run*/`, `mappings*/`,
  `fix_round*/`, `history/`, `sukhumvit/`). Also the keys of the other drawings (everything in `detector/keys/` outside
  `pres3/`; one of them is a drawing of the same building), `detector/README.md`, and the tools in `detector/tools/`
  other than `prims.py`.
- `app/`, which holds the app's own reading of this drawing. Do not look at git history or diffs of any of these either.

## Where you write

Only in `detector/keys/pres3/audit/work_auditorN/` (your own scripts and pictures) and
`detector/keys/pres3/audit/verdicts_auditorN.json`, where N is the number you were given (1 or 2). Write nothing else
anywhere in the project, and do not change anything in the scratch folder's `data/`. No installs, and no git command
that changes anything.

## Tools

- Use Git Bash, with `export PYTHONIOENCODING=utf-8 OPENINGS_DATA=C:/Users/DWP2/AppData/Local/Temp/wt-h6/data`.
  Run the system Python with `-B` (it has shapely, ezdxf, numpy and matplotlib); `-B` keeps `__pycache__` folders out
  of the project.
- The Bash tool collapses double backslashes. Put any code that has backslashes or Windows paths in a file, and run the
  file.
- `draw_box.py` draws any box of the drawing the way the close-ups are drawn: every layer coloured by layer, with a
  legend, the room names and block names, and a 1 m grid with 0.1 m minor lines. From `detector/`:

      python -B keys/pres3/audit/draw_box.py X0 Y0 X1 Y1 keys/pres3/audit/work_auditorN/NAME.png [--band AX,AY,BX,BY] [--px 1400]

  `--band` draws the yellow marker between two points. `--px` sets the size: 1400 gives 350 pixels per metre for a 4 m
  box, so use more for a closer look. From Python, put `detector/keys/pres3/audit` on `sys.path` and `import draw_box`:
  `items, labels = draw_box.load()` and `draw_box.draw(items, labels, [x0, y0, x1, y1], out, title, band=None, px=1400)`.

## The drawing

`Pres-3.dwg` is a plan of a hotel suite exported from Revit, one plan per file. Coordinates are **drawing metres** (DXF
millimetres / 1000), the same in `places.json`, `prims.pkl` and every picture. The plan spans x 151.066 to 174.575 and
y -117.775 to -104.699. Its east edge (x 174.575) and south edge (y -117.775) are the edge of the view, and things are
cut there. Its north and west edges are the building's outside walls. The legend of every picture says what each layer
holds.

In the close-ups, the place is a translucent yellow band from one end to the other, with a yellow tick outlined in black
across each end. Neither belongs to the drawing.

`prims.pkl` is a pickle of `{'items': [...], 'layers': {layer name: linetype}}`. Each item has:

- `t`, the DXF type (LINE, ARC, CIRCLE, ELLIPSE, SPLINE, LWPOLYLINE, HATCH, INSERT, TEXT, MTEXT, ATTRIB); `lay`, the
  layer (layer 0 inside a block takes the layer of the block's insert); `depth`, how deep in blocks it sits; `path`, the
  block names from the top-level insert down, joined by `>`; `h`, the handle of the top-level entity;
- for lines and curves: `pts`, a list of [x, y]. Curves are flattened every 10 mm, so an arc has no centre or radius:
  fit them from its points. Also `closed`, and `lt`, the linetype (`BYLAYER` means the layer's, from `layers`);
- for HATCH: `loops` (lists of [x, y]), `solid` (True for a solid fill) and `pattern`;
- for TEXT, MTEXT and ATTRIB: `ins` ([x, y]) and `text`;
- for INSERT: `name` (the block name), `ins`, `rot` (degrees), `sx` and `sy` (scale; `sx * sy < 0` means mirrored).

Dimensions are not in the cache.

## How to judge each place

Look at the place in its close-up and in the drawing around it. Then decide:

1. **Is there an opening here?** An opening is a gap in a wall (a solid wall or a glass screen) that you can walk
   through or see through, filled by a door, a window or nothing. These are **not** openings: open floor and furniture;
   the mouth of a recess, alcove or bay where the floor simply carries on (if a door stands at the back of a recess, the
   door is the opening, not the mouth); the fronts of casework, wardrobes and counters; an equipment cabinet or niche
   set into a wall; the narrow cavity between the two leaves of a double wall; lines drawn on the floor or overhead with
   no gap in a wall.
2. **If it is an opening, its kind.** `door` is an opening with a leaf of any kind (hinged single or double, sliding,
   pocket, folding, glass). `passage` is a gap with no leaf, a doorless opening. `window` is glazing in a wall that is
   not a door. A door drawn as a block and a door drawn as loose lines count the same.
3. **Its ends and width.** Measure them the same way everywhere:
   - The ends lie on the centre line of the wall that holds the opening, at the faces of the wall ends that bound it.
     A wall end is where the wall's solid fill (the grey hatch on `A-WALL`) stops.
   - Frames, linings and stops inside the opening are part of it: do not deduct them. You may also give the clear width
     between the frames, as `clearWidth`.
   - Lines drawn across a gap do not close it: wall lines carried on across, a threshold, frame lines, a dashed
     overhead line. The opening is where the wall fill stops.
   - A door in a glass screen is measured by its leaf, from the hinge to the closed tip.
   - If the gap itself is cut by the edge of the view, say so, and give the width that the door's block name or its
     drawn part implies.
   - The width is the distance between your two ends, to the millimetre. Give the ends in the order `places.json` uses
     (west to east, or south to north when the opening runs closer to north-south).
   - Give your own ends even when they agree with the claim. Copy the claim's ends only if you measured the same.
4. **Your confidence** (a number from 0 to 1) and **one line of reasons**: what in the drawing decides it (layers,
   fills, lines, blocks, coordinates).

If you cannot decide, give the verdict `unsure` and say what would settle it.

## Then: other openings

When all 10 places are done, look over the whole plan once. List every door, doorless opening or window that none of
the 10 places describes, each with its kind, ends, width, confidence and one line of reasons, measured as above. Leave
out the glazed bays of the outside walls (curtain wall, with its panels and mullions drawn as blocks): do not list their
facets. If you cannot cover the whole plan, cover the area within 2 m of each place first, and say in `searched` what
you covered.

## The verdict file

Write `detector/keys/pres3/audit/verdicts_auditorN.json` (UTF-8 JSON) in this shape:

```json
{
 "auditor": "auditorN",
 "drawing": "Pres-3.dwg (cache pres3)",
 "date": "2026-11-24",
 "inputsUsed": ["every file and folder you opened, and your own helpers"],
 "notRead": ["what you left alone, as listed above"],
 "conventions": {"ends": "how you placed the ends", "width": "how you measured", "kinds": "how you told the kinds apart"},
 "verdicts": [
  {
   "place": "P01",
   "verdict": "real",
   "kind": "door",
   "subtype": "hinged single",
   "ends": [[0.000, 0.000], [0.000, 0.000]],
   "width": 0.000,
   "clearWidth": null,
   "claimCheck": {"kindRight": true, "widthRight": true, "endsRight": true},
   "whatItIs": "a few words: what is there",
   "confidence": 0.9,
   "reason": "one line: what in the drawing decides it"
  }
 ],
 "otherOpenings": [
  {"id": "N1", "kind": "door", "subtype": "hinged single", "ends": [[0.000, 0.000], [0.000, 0.000]], "width": 0.000,
   "confidence": 0.9, "nearestPlace": "P01", "distance": 0.0, "reason": "one line"}
 ],
 "searched": "the whole plan, or which parts of it",
 "notes": ["anything else worth saying, in plain words"]
}
```

- `verdicts` has one entry for each of the 10 places, in place order.
- `verdict` is `real` (an opening is there), `not real` (no opening is there) or `unsure`.
- `kind`, `subtype`, `ends` and `width` are your own, for a real opening, and `null` when it is not real. For `unsure`,
  give what you can.
- `claimCheck` is for a real opening, and `null` otherwise. `kindRight`: your kind is the claimed kind. `widthRight`:
  your width is within max(0.10 m, 10 % of your width) of the claimed width. `endsRight`: each claimed end lies within
  0.15 m of one of your ends.
- `whatItIs` is a few words, even when there is no opening: for example "open floor", "mouth of a recess", "equipment
  cabinet", "pocket sliding door".
- `confidence` is a number from 0 to 1. `reason` is one line.
- In `otherOpenings`, `nearestPlace` and `distance` (in metres, centre to centre) name the nearest of the 10 places.
