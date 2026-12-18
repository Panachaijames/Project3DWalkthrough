# Step PV: a PDF printed from CAD without layers builds by itself (18 Dec 2026)

The record of the step. No contract changed, nothing was installed, no route was added.

## 1. Why

On 18 Dec the owner uploaded `Pres 33 Model (1).pdf` on the live site and wrote "it still didnt work....". The Build step
said "Everything needed is set", and the build stopped in half a second: "Level 1: its area holds nothing on a wall or
column layer". It was the second file of this kind (the first, `Pres-3 Model (2).pdf` on 17 Dec, only got a sentence
on the Files step). Both are the owner's way of making a PDF: AutoCAD printed through the "Adobe PDF" printer.

What such a file holds (measured with pypdf on both):

* producer Acrobat Distiller, creator PScript5: no layers, and no text objects (every letter and dimension figure is a
  filled outline); dashes are separate tiny strokes;
* strokes of five pen widths, all black; a pen width does not separate walls from furniture;
* fills: black glyph outlines, black triangles and trapezoids (the walls' solid hatches, cut up by the printer), white
  patches, and one-pixel white image masks.

So the walls are there as solid black fills, and the reader put every fill, wall and letter alike, on one layer with
the role "other". The page also has no scale written on it; the reader proposed 1:100 and the truth is 1:200.

## 2. What was built

| Part | What | Commit |
|---|---|---|
| PV-B | The Build step's checklist blocks when no layer is marked as walls or columns (id `no-walls`), and sends staff to the Layers step | `a40e197` |
| PV-A | The rules of a printed page (`pdf/printed.py`), the reader's fill tone, the four layers, the scale guess, the notes, the cache key | `8d905fe` |
| PV-C | Wording: the Files step's "Proposed" line, no "close to walls" chip on the lettering, the upload page's sentence | `ad98760` |
| PV-D | A browser spec that uploads the owner's file through the real screens (`tests/e2e/pv-printed.spec.ts`) | `b274925` |
| PV-A, follow-up | Size limits, so a very large printed page is read as before instead of running out of time | the commit after this record |

### The rules (`services/builder/walkthrough_builder/pdf/printed.py`)

A vector page with no layers is read by these rules when its walls are solid fills; any other page is written exactly
as before.

1. `read.py` keeps each fill's tone (0 black to 1 white), its fill rule and whether it has curves.
2. The dark fills are merged where they touch. A piece of three or four corners counts as a hatch piece.
3. The thinnest wall thickness is found by opening the long shapes until their area starts to go.
4. Each shape is sorted: tiny (a mark); strokes thinner than about two thirds of the thinnest wall (lettering); small
   shapes in a row (lettering); compact (a column when made of hatch pieces, else filled furniture); the rest a wall
   when made of hatch pieces or longer than 7 mm of paper, else lettering.
5. The rules apply only with enough wall (60 wall thicknesses of length and one wall longer than 7 mm of paper).
6. The scale of a first reading: of the usual scales (1:50 to 1:500) at which the thinnest walls are 75 - 150 mm, the one
   at which the most gaps in the walls are a door's width (0.70 - 1.05 m). A scale staff gave, or one written on a page,
   is never overridden. No cue: 1:100, said plainly.
7. The floor: the walls and the lines joined to them, with gaps up to 2 m closed, holes filled, the largest part kept.
8. Furniture: each group of touching lines inside the floor that stands clear of the walls and is of furniture size;
   one outline per group.
9. Four layers, proposed their roles by name: `PRINTED-WALL` wall, `PRINTED-FLOOR` room-outline, `PRINTED-FURNITURE`
   furniture, `PRINTED-LETTERING` ignore. The stroked lines stay on `PDF . <width> pt` (role other), so the door finder
   still reads them.
10. The notes on the Files step say what was read, what a printed PDF cannot give, and that the scale is a guess and
    where to correct it. A failure inside the rules is logged and the page is read as before; the rules never refuse.

The PDF cache folder and key are `pdf-3`, so a reading made by the old rules is never used again.

### The size limits (the follow-up)

The PDF's reading runs under the read limit (300 s, 4096 MB). The rules' time grows about in line with the page's size
up to twelve times the owner's page, then faster. Limits, each about six owner pages (about 30 s on this PC):

| Limit | Value | When passed |
|---|---|---|
| paths on the page | 100,000 | the page is read as before |
| dark fills | 25,000 | the page is read as before |
| corners of the dark fills | 160,000 | the page is read as before |
| stroke lines | 150,000 | the page is read as before |
| fill shapes | 2,500 | the page is read as before |
| lines for the furniture stage | 80,000 | walls and floor are written, furniture is not looked for |
| all chosen printed pages together | 4 pages at the limit | the later pages are read as before |

Each fallback says so in a note on the Files step and in `convert.log`. The owner's pages use about one sixth of each.
The floor's closing was also changed to grow each wall and line on its own before the union (40 s became 2 s at five
copies of the owner's page; the plate is the same within 0.1 m2).

## 3. The owner's two files

Read and built by the worker with the proposed settings untouched (only the units confirmed).

| | Pres 33 Model (1).pdf | Pres-3 Model (2).pdf |
|---|---|---|
| Scale proposed | 1:200 (true about 1:203) | 1:100 (true about 1:106: printed "fit to paper") |
| The guess's evidence | 11 of 20 wall gaps a door's width (0.92 m), thinnest walls 97 mm | 12 of 21 gaps (0.88 m), 93 mm |
| Fills sorted | 1116 wall, 797 lettering, 958 in 4 solid furniture pieces | 1103 wall, 857 lettering, 1977 in 3 |
| Walls read | 17 shapes, about 171 m | 14 shapes, about 177 m |
| Floor | one plate, 270 m2 | one plate, 246 m2 |
| Furniture outlines read / boxes built | 43 / 39 | 49 / 43 |
| Model | 17 walls, 2 glass, 9 lintels, 1 slab, 12 spaces | 13 walls, 4 glass, 10 lintels, 1 slab, 12 spaces |
| Openings found from the line-work | 7 doors, 2 windows, 11 passages | 6 doors, 4 windows, 9 passages |
| Time | reading about 11 s, build about 4 s | about 12 s and 4 s |

Pictures: `PROJECT/.claude/scratch/pv/a/` (`p33-rules-read.png`, `p33-built-model.png`, `p3-...`).

## 4. Still wrong, by eye

* A corner sofa is one big turned box; in Pres-3 it pokes past a bay wall. Twin beds and their nightstand are one box.
  A round table and its chairs are one box. In Pres 33's working area a desk and a curtain line make one long box.
* One folding-door leaf in the foyer is taken as furniture.
* Built-in units against walls (wardrobes, vanities, window seats) get no box.
* The floor's edge is wavy on the open sides (the bays, the corridor wall): a side effect of the closing.
* Doors and windows come only from what the door finder finds in the line-work; other gaps stay open. No room names.
* The Files step's note counts the outlines read (43), the model the boxes built (39).

## 5. Not built, left for later

* A printed page whose walls are two thin lines with no fill: it is written as before and keeps the pen-width advice.
* Room names from lettering drawn as shapes (it would need reading letters from their outlines).
* Furniture kinds; splitting a group of pieces that touch.
* A scale read from the plan's dimension figures (they are shapes too).
* The rules were set on TWO files, both from the same office, the same printer and nearly the same plan. Another
  office's print may read worse; it is not called general.

## 6. Checks

Quick checks while building, then one run of what the step touches. Not run: the whole builder suite, the API suite,
the whole unit suite, the whole browser suite (the last full run of everything was step PI's, earlier on 18 Dec, at
`3feb6af`).

| Check | Result |
|---|---|
| The builder's PDF, picture and suggester tests in the working tree, with acceptance (PV, FV, FVR, PI, U2 suggest and propose) at `8d905fe` | 221 passed |
| The staff app's build tests (`apps/web/test/build`) | 190 passed (12 files) |
| `npm run typecheck` | clean |
| Browser: `pv-printed.spec.ts` (the owner's file, 58.9 s), `pi-picture.spec.ts`, `fv-pdf.spec.ts` | 1, 2 and 2 passed |
| A layered PDF and a picture page are written as before | the DXF's TABLES, BLOCKS and ENTITIES equal, old code against new (the file's time stamps and ids differ on every run) |
| After the size limits, in the working tree: the PV tests with acceptance; the other PDF and picture tests | 26 passed; 85 passed (7 acceptance tests not selected) |

## 7. Time

AI agent working time: about 1.7 hours (the rules and the size limits 1.4 h, the checklist line 0.1 h, the wording
0.1 h, the browser spec 0.2 h), on 18 Dec. Not estimated in hours beforehand.

## 8. For the owner

The builder's part is live as soon as it is on disk: upload the PDF again as a new project (an old draft keeps its old
reading). The checklist line and the new wording show after the next build of the screens and a restart.
