# Blind audit of 17 places on five floor plans: instructions for the auditors

You judge 17 places on five floor-plan drawings, **from the drawing alone**. Each place is a box on one floor. For each
box you answer one short question: is there a door, a window or a doorless opening running lengthwise through it, and
if so, what kind, how wide and where are its ends? A few places also ask how a door is hinged.

The places are numbered P01 to P17 in random order. They come from a mix of situations: some boxes hold an opening and
some do not. Judge every place the same way, each on its own.

## 1. What you may open, and what you must not

**Open only this folder**, `C:/Users/DWP2/AppData/Local/Temp/wt-od/audit/`:

| File | What it is |
|---|---|
| `INSTRUCTIONS.md` | this file |
| `places.json` | the 17 places: drawing, floor, box, question, picture (section 3) |
| `places/P01.png` ... `P17.png` | one close-up picture per place (section 4) |
| `drawings/<drawing>/prims.pkl` | the five drawings, as flattened caches you can read with Python (section 7) |
| `verdicts_TEMPLATE.json` | an empty answer file to copy (section 8) |

Write only your own answer file `verdicts_<your name>.json` here, and keep any working files (scripts, your own
pictures) in a folder `work_<your name>/` that you make here.

**Do not open:**
- the folder `C:/Users/DWP2/AppData/Local/Temp/wt-od/audit_secret/`, nor anything else under
  `C:/Users/DWP2/AppData/Local/Temp/wt-od/` outside this `audit/` folder;
- anything in the project folder `C:/Users/DWP2/Desktop/Project walkthrough/` (it holds earlier answers, earlier audits
  and lists of openings made from these drawings);
- the other auditor's answer file or working folder.

If you open one of these by mistake, say so in your answer file (`notRead` and a note). Do not guess what made the list
of places, and do not talk to the other auditor.

## 2. The drawings

Coordinates everywhere are **drawing metres** (DXF millimetres / 1000). **North is up** (+y), east is +x.

| Drawing (`drawing`) | Floor (`floor`, the cache's area tag) | Floor in words | Places |
|---|---|---|---|
| `sukhumvit` | `ground` | Sukhumvit house, ground floor | P02, P06, P17 |
| `sukhumvit` | `upper` | Sukhumvit house, upper floor | P13 |
| `presidential` | `suite` | presidential suite (older drawing) | P05, P10 |
| `l29` | `l29` | office tower, level 29 | P01, P12, P16 |
| `l30` | `l30` | office tower, level 30 | P03, P14 |
| `suite_revit` | `suite_revit` | presidential suite (Revit export) | P04, P07, P08, P09, P11, P15 |

The Sukhumvit file holds both floors side by side on one sheet: use each item's `area` tag to keep to one floor. Some
places lie near each other and their pictures overlap: judge each box on its own.

## 3. `places.json`

For each place: `place` (P01 ...), `drawing`, `floor`, `floorName`, `centre` (the box's centre), `box` (its four
corners, in drawing metres), `question`, `asksHinge` (true where the question also asks how a door is hinged),
`picture` and `pictureView` (the picture's extent, `[xmin, ymin, xmax, ymax]`). Under `drawings` it gives each cache's
path and sha1, and the layers drawn in pale grey.

## 4. What each picture shows

- The floor's line work on its main layers, **coloured by layer** (the legend on the right names each layer). An item
  whose own linetype is dashed or hidden is drawn **dashed** (for example a door swing, an overhead head or beam line,
  a hidden edge).
- **Solid fills** (walls, columns, glazing bands) lightly shaded; a very large fill (a shaded core or room) fainter.
- **Pale grey:** the floor's furniture, fittings, text and pattern layers, drawn faintly for context (room names are
  often there).
- **Block names** written small at their insert points (`+ name`), for example the name of a door or window family.
  `[mirrored]` marks a mirrored insert.
- A light **1 m grid**, the axes in drawing metres, a **scale bar** (1 m in ten 0.1 m cells; 2 m in 0.5 m cells on a
  wide picture) and a **north arrow**.
- **The place:** a box with a faint pink fill and a dashed pink edge. Its corners are the `box` of `places.json`.

Nothing else is marked: no opening is drawn in, and nothing shows where an answer lies. If a picture is not enough, read
the cache (section 7) or draw your own pictures in your working folder.

## 5. The question

Each place's question is in `places.json`. There are two forms:

1. *Is there a door, a window or a doorless opening running lengthwise through the marked box? If yes: its kind, its
   width in metres and its two ends. If no: what is there?*
2. The same, and *for a door the end of the opening it is hinged at and the side of the wall it opens to* (the places
   with `asksHinge` true).

**"Running lengthwise through the box"** means: the opening's own line (the line on which you measure its width,
between the two wall ends or frames that bound it) runs along the box's long side and lies inside the box. Therefore:
- an opening whose line crosses the box, or only touches its end or a corner (for example a door in a cross wall that
  meets this line), is not the answer for this place;
- an opening that stands beside the box but outside it is not the answer either;
- door leaves or swings that reach into the box from an opening outside it do not make an opening in the box.

You may mention such things in your reasons. If two openings really run lengthwise through one box, give the one that
fills more of the box as the verdict and name the other in your reasons.

## 6. What counts as an opening, and how to measure it

These are the conventions this project's earlier labellers used; use them so that your answers can be compared.

**An opening** is a gap in a wall line (a wall, a glass partition or screen, or a facade or curtain wall) that is:
- a **door**: walkable and closed by a leaf (hinged single or double, sliding, pocket, folding, ...). A door in a glass
  screen is a door;
- a **window**: glazing set in the gap that you cannot walk through, including a fixed glazed panel or curtain-wall
  facet;
- a **doorless opening**: a walkable gap between two wall ends that lie on the same wall line, closed by nothing (a head
  or a threshold line may or may not be drawn across it).

**Not an opening:**
- the mouth of a recess, alcove, niche or bay where the space in front simply continues into it: when the recess has a
  door or window at its back, that door or window is the opening, not the mouth;
- niches and cabinet or equipment recesses that do not go through the wall; casework, wardrobe fronts, furniture;
- open plan, where no wall line is interrupted; a corridor's own jogs or widenings;
- a column standing in a wall line; walls cut by the edge of the drawing; a joint too narrow to walk through.

When the drawing can be read more than one way, give the reading you think more likely, lower your confidence, and say
why in your reasons.

**Width:** wall end to wall end along the opening's line, at the faces of the wall ends that bound it; door frames
inside the opening count as part of it. A door in a glass screen is measured by its leaf (the gap in the glass); the
fixed glass beside it is screen. A window is measured between the wall, mullion or frame faces that bound its glazing.

**Ends:** the two end points of the opening's line, on the centre line of the wall (for glazing: on the line of the
glass), at the faces that bound the opening. Give them to the centimetre where the drawing allows; read them from the
cache if you can.

**Wall thickness** (optional): the thickness of the wall, screen or frame the opening stands in, where you can read it.

**Hinge** (only where the place asks): read it from the leaf drawn open and its swing arc. The arc is centred on the
hinge; the leaf runs from the hinge to its open position.
- `end`: the end of the opening the door is hinged at, as a compass word: `north end`, `south end`, `east end` or
  `west end`. For a double door write `both ends`.
- `hingePoint`: the hinge point `[x, y]` (the centre of the swing arc), where you can read it.
- `opensTo`: the side of the wall line the leaf swings into, as a compass word: `north`, `south`, `east` or `west`.

## 7. Reading a drawing cache (optional)

`prims.pkl` is a Python pickle (standard library only): `cache = {'items': [...], 'layers': {layer: linetype}}`.
Each item is a dict:
- `t`: the entity type (`LINE`, `LWPOLYLINE`, `POLYLINE`, `ARC`, `CIRCLE`, `ELLIPSE`, `SPLINE`, `HATCH`, `SOLID`,
  `TEXT`, `MTEXT`, `INSERT`, `ATTRIB`, ...); `lay`: its layer; `area`: the floor tag (section 2);
- `pts`: its points `[[x, y], ...]` in drawing metres (curves flattened at 10 mm), `closed`: a closed outline;
- `lt`: its own linetype (`BYLAYER`: the layer's, in `cache['layers']`);
- a `HATCH` has `loops` (lists of points) and `solid` (a solid fill);
- `TEXT` / `MTEXT` have `ins` (the insert point) and `text`;
- an `INSERT` (a block) has `name`, `ins`, `rot` (degrees), `sx`, `sy` (scale; `sx * sy < 0` = mirrored); the items
  drawn by a block follow it, with `depth` (nesting depth) and `path` (the block names from the top-level insert down);
- `h`: the DXF handle of the top-level entity the item comes from.

A start (save it in your working folder and run it with `python -B`):

```python
import pickle
cache = pickle.load(open('C:/Users/DWP2/AppData/Local/Temp/wt-od/audit/drawings/l29/prims.pkl', 'rb'))
items = [d for d in cache['items'] if d.get('area') == 'l29']

def points(d):
    return d.get('pts') or [q for loop in d.get('loops', []) for q in loop] or ([d['ins']] if 'ins' in d else [])

def near(x0, y0, x1, y1):
    for d in items:
        P = points(d)
        if not P:
            continue
        xs = [p[0] for p in P]
        ys = [p[1] for p in P]
        if min(xs) <= x1 and max(xs) >= x0 and min(ys) <= y1 and max(ys) >= y0:
            yield d

for d in near(20.0, -50.5, 21.0, -49.5):
    print(d['lay'], d['t'], d.get('name', ''), d.get('text', ''), [[round(v, 4) for v in p] for p in points(d)][:6])
```

Practical notes: set `PYTHONIOENCODING=utf-8` before printing (some drawings hold Thai text); matplotlib is installed if
you want your own pictures; install nothing. If your shell collapses double backslashes, put code in a file and run the
file.

## 8. Your answer

Copy `verdicts_TEMPLATE.json` to `verdicts_<your name>.json` in this folder and fill it in. One verdict per place,
all 17:

```json
{
 "auditor": "<your name>",
 "date": "YYYY-MM-DD",
 "inputsUsed": ["places.json", "places/P01-P17.png", "drawings/*/prims.pkl read with work_<name>/q.py", "..."],
 "notRead": ["what section 1 forbids, named one by one", "..."],
 "verdicts": [
  {
   "place": "P01",
   "verdict": "door | window | doorless opening | not an opening | cannot tell",
   "width": 0.85,
   "ends": [[100.00, 50.00], [100.85, 50.00]],
   "subtype": "a few words, e.g. hinged single, pocket sliding, glass door in a screen, fixed glazing, open passage",
   "wallThickness": 0.15,
   "hinge": {"end": "east end", "hingePoint": [100.80, 50.05], "opensTo": "north"},
   "whatIsThere": "for 'not an opening': what the box holds, in a few words",
   "confidence": 0.9,
   "reasons": "one line: what in the drawing decides it (wall ends, layers, lines, block names)"
  }
 ]
}
```

(The numbers above show the format only; they are not an answer.)

- `verdict`: one of `door`, `window`, `doorless opening`, `not an opening`, `cannot tell`.
- `width` and `ends`: for an opening; `null` for `not an opening`.
- `hinge`: only at the places with `asksHinge` true (`null` there if the box holds no door); leave it out elsewhere.
- `subtype`, `wallThickness`: optional; `whatIsThere`: required for `not an opening`, optional otherwise.
- `confidence`: from 0 to 1, how likely you think your verdict (the kind, or "not an opening") is right: 0.5 is a coin
  toss, 0.9 quite sure, 1.0 certain.
- `reasons`: **one line**.
- Use `cannot tell` only when the drawing truly does not decide it, and say why in the reasons.

When all 17 are done, check that the file is valid JSON (for example with `python -B -c "import json; json.load(open('verdicts_<name>.json', encoding='utf-8'))"`)
and that every place from P01 to P17 appears once.
