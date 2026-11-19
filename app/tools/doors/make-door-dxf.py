"""Synthetic door drawings for the door finder's second round (docs/doors/DESIGN.md DR-4 "Also in O0"; DR-2, DR-3).
Written by the round's scaffold O0 (17 Nov 2026) and frozen after it: a later step that needs a change asks for it in its
own note (docs/doors/contract-issues/<step>.md).

    node tools/run-builder-py.mjs tools/doors/make-door-dxf.py <variant> <out dir>
    variants: found | fill | lines-across | casement | terrace | folded | all

It writes one DXF per variant, `<out>/<variant>-L1.dxf` (one floor plan, floor key L1), and `<out>/<variant>.json`:
what was drawn (the floor with its file, sha1, level and wall height; the layers with their roles; the door symbols,
walls, names and other items each test needs, with the handles the drawing gives them, which are the app reader's
item keys) and what the two door finders and the builder are expected to make of it, with the reasons. The manifest has
the shape of tools/rooms/make-stair-dxf.py's (`floors`, `layers`, `name`), so services/builder/tests/rooms_kit.py
(`_plan`, `plan_settings`) reads it as it reads a stair drawing's. Deterministic (ezdxf 1.4.4 with its fixed meta data,
PYTHONHASHSEED=0: the same bytes and handles on every run), DXF R2013, millimetres. The root .gitignore ignores *.dxf,
so tests make the drawings at test time (into their WT_TMP).

Every plan is a 10 x 8 m building (200 mm walls as solid fills on A-WALL-PATT with their outlines on A-WALL) with its
entrance door in the south wall (x 7.0 - 7.9 m: a 0.9 m swing with its leaf on A-DOOR), which both finders find, and the
room names on A-AREA-IDEN. On top of it:

  found          THE CONTROL. A 100 mm partition at x 5.0 m (fills and outlines) with a 0.9 m doorway at y 3.0 - 3.9 m
                 and its door symbol (arc and leaf on A-DOOR): both finders find the door; door finder 2 lists no door
                 symbol; two rooms.
  fill           A door in a wall drawn through as a solid fill: the partition is one fill from the south wall to the
                 north wall, with no outline, and its door symbol at y 3.0 - 3.9 m is drawn without a leaf (the arc
                 only). Neither finder reads it: there is no gap, and a door is read from a swing in no gap only with
                 its leaf (detector/openings.py "swings in no gap"; with its leaf, both finders read a door from the
                 swing alone). Door finder 2 lists it ('no-leaf', its span decided by the wall) with no line across it
                 (a closed outline of the fill would be listed, and setting it aside would leave the fill standing):
                 staff add the door by hand (question 2), which the builder cuts as L1-A01.
  lines-across   A door symbol whose wall lines run on across it, which neither finder reads: the partition is drawn as
                 two wall lines, each in three pieces (south, across the doorway, north), and the symbol is the arc
                 only, with no frame lines. Door finder 1: no gap, and no leaf. Door finder 2: its rule (a) leaves such
                 a strip out only when door-role line work stands at both its ends (DR-2.1 test 3), and none is drawn.
                 Door finder 2 lists it with the two lines across it; with those set aside, both finders find the door.
  casement       A 1.2 m window in the south facade (x 2.0 - 3.2 m, glazing on A-GLAZ) whose two casement sashes swing
                 outward, drawn on the window layer (arcs and leaves on A-GLAZ). Both finders read a casement window;
                 door finder 2 lists no door symbol and gives the four sash items in swingItems. With the floors read
                 from the wall network (slabs 'network'), today's builder takes the sashes' lines as network, so the
                 two quarter circles outside the facade get floor (FID-2, the house's slivers); door finder 2's floors
                 rule leaves the swing items out.
  terrace        A fenced terrace with a name: a door in the east wall (y 3.0 - 3.9 m) opens onto a 3 x 4 m terrace
                 fenced by a railing (A-RAIL), its name TERRACE written 1.0 m from the room; and on the north side a
                 nook 2.6 m wide between two 2.5 m wall stubs, open to the north, with its name PATIO written 1.0 m from
                 the room: an unfloored area (flagged, with a mouth) that staff answer "It is outdoors". Today both names
                 go to the room (the nearest room within 1.5 m), and PATIO, first in reading order, names it; with the
                 K rule (DR-3.4) TERRACE stays the terrace's label, and PATIO the nook's once it is answered.
  folded         A folded chain behind a joinery end (the Revit suite's SR-03): a 150 mm partition at x 5.0 m from the
                 south wall to y 3.0 m, a cross wall from x 4.925 m east at y 5.2 - 5.35 m, and between them a 2.2 m
                 doorway with a bi-fold of four leaves drawn folded (thin closed outlines on A-DOOR, no arc, no frame)
                 stacked against the cross wall's end. A 20 mm joinery panel (A-JOINERY, a wall-role layer) stands on
                 0.6 m past the partition's end, in line with its east face, so that end is not square and no gap is
                 looked for: neither finder reads a door. Door finder 2's chain search outside gaps lists the leaves
                 ('no-gap', a check card by the main session's decision); with the panel set aside, door finder 2
                 reads the bi-fold ('folding (leaves drawn open)').

The manifest's `expect` blocks say what each finder gives (the records, in drawing metres; door finder 2's
symbolsUnmatched rows), what staff do about it, and what the builder gives with the new options. The figures marked
`measured` were read off the vendored finders (build/detect.py's reading of the app reader's items) when this tool was
written; the ones marked `design` come from docs/doors/DESIGN.md and are the builder steps' to make true.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import ezdxf
from ezdxf import units

VARIANTS = ('found', 'fill', 'lines-across', 'casement', 'terrace', 'folded')
LAYERS = {'0': 'other', 'A-WALL': 'wall', 'A-WALL-PATT': 'wall', 'A-DOOR': 'door', 'A-GLAZ': 'window',
          'A-RAIL': 'railing', 'A-JOINERY': 'wall', 'A-AREA-IDEN': 'room-name'}
COLOURS = {'A-WALL': 7, 'A-WALL-PATT': 8, 'A-DOOR': 2, 'A-GLAZ': 4, 'A-RAIL': 6, 'A-JOINERY': 30, 'A-AREA-IDEN': 7}
W, D, T = 10000, 8000, 200              # the building and its outer walls, mm
FLOOR = {'key': 'L1', 'name': 'Level 1', 'level': 0.0, 'wallHeight': 3.0}


class Plan:
    """One floor plan: the document, with the drawing helpers. Every helper returns the handles of what it drew."""

    def __init__(self):
        doc = ezdxf.new('R2013', setup=False)
        doc.units = units.MM
        doc.header['$INSUNITS'] = 4
        doc.header['$MEASUREMENT'] = 1
        for layer, colour in COLOURS.items():
            doc.layers.add(layer, color=colour, linetype='Continuous')
        self.doc, self.msp = doc, doc.modelspace()

    def line(self, a, b, layer) -> str:
        return self.msp.add_line(a, b, dxfattribs={'layer': layer}).dxf.handle

    def poly(self, pts, layer, close=True) -> str:
        return self.msp.add_lwpolyline(pts, close=close, dxfattribs={'layer': layer}).dxf.handle

    def text(self, s, at, layer='A-AREA-IDEN', height=250) -> str:
        t = self.msp.add_text(s, height=height, dxfattribs={'layer': layer})
        t.set_placement(at)
        return t.dxf.handle

    def wall(self, x0, y0, x1, y1, *, outline=True) -> dict:
        """A wall piece: its outline on A-WALL (unless `outline` is False) and its solid fill on A-WALL-PATT."""
        pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        out = {'outline': self.poly(pts, 'A-WALL')} if outline else {}
        h = self.msp.add_hatch(color=8, dxfattribs={'layer': 'A-WALL-PATT'})
        h.set_solid_fill(color=8)
        h.paths.add_polyline_path(pts, is_closed=True)
        return {**out, 'fill': h.dxf.handle}

    def swing(self, hinge, r, a0, a1, *, leaf_at, layer='A-DOOR') -> dict:
        """A swing: the arc about `hinge` from angle a0 to a1 (degrees, counter-clockwise) and, unless `leaf_at` is
        None, its leaf drawn open: a line from the hinge to the arc's end at the angle `leaf_at` (the open tip)."""
        arc = self.msp.add_arc(hinge, r, a0, a1, dxfattribs={'layer': layer}).dxf.handle
        out = {'arc': arc}
        if leaf_at is not None:
            tip = (hinge[0] + r * math.cos(math.radians(leaf_at)), hinge[1] + r * math.sin(math.radians(leaf_at)))
            out['leaf'] = self.line(hinge, (round(tip[0], 3) + 0.0, round(tip[1], 3) + 0.0), layer)
        return out


def m(p) -> list[float]:
    return [round(p[0] / 1000, 4), round(p[1] / 1000, 4)]


def sha1_file(p: Path) -> str:
    return hashlib.sha1(p.read_bytes()).hexdigest()


def shell(P: Plan, *, south=((0, 7000), (7900, W)), east=((T, D - T),)) -> dict:
    """The outer walls (the south wall in the pieces `south`, the east wall in the pieces `east`, x / y ranges in mm)
    and the entrance door: hinge (7.0, 0.1), the leaf open along +y, the closed tip (7.9, 0.1)."""
    walls = [P.wall(x0, 0, x1, T) for x0, x1 in south]
    walls.append(P.wall(0, T, T, D - T))                                     # west
    walls += [P.wall(W - T, y0, W, y1) for y0, y1 in east]                   # east
    walls.append(P.wall(0, D - T, W, D))                                     # north
    # the arc from the closed tip (7.9, 0.1) at 0 degrees to the open tip (7.0, 1.0) at 90, the leaf to the open tip
    return {'walls': walls, 'entrance': P.swing((7000, 100), 900, 0, 90, leaf_at=90)}


def make(variant: str) -> dict:
    """-> {plan, items (the handles of what was drawn), rooms} of one variant (drawing mm; the manifest's points in m)."""
    P = Plan()
    items: dict = {}
    rooms: list = []
    if variant in ('found', 'fill', 'lines-across'):
        items.update(shell(P))
        x, t = 5000, 100                                                     # the partition: x 4.95 - 5.05 m
        if variant == 'found':
            items['partition'] = [P.wall(x - t / 2, T, x + t / 2, 3000), P.wall(x - t / 2, 3900, x + t / 2, D - T)]
        elif variant == 'fill':
            # the fill alone, with no outline: no line of it can be set aside (a closed outline along the wall would be
            # listed as a line across the symbol, and setting it aside would leave the fill standing)
            items['partition'] = [P.wall(x - t / 2, T, x + t / 2, D - T, outline=False)]
        else:
            items['partition'] = {}
            for name, (y0, y1) in (('south', (T, 3000)), ('across', (3000, 3900)), ('north', (3900, D - T))):
                items['partition'][name] = [P.line((x - t / 2, y0), (x - t / 2, y1), 'A-WALL'),
                                            P.line((x + t / 2, y0), (x + t / 2, y1), 'A-WALL')]
        # the door symbol: hinge (5.0, 3.0) on the partition's centre line, closed tip (5.0, 3.9) at 90 degrees, open
        # tip (5.9, 3.0) at 0: the arc between them and, in `found` only, the leaf from the hinge to the open tip
        items['symbol'] = P.swing((x, 3000), 900, 0, 90, leaf_at=0 if variant == 'found' else None)
        rooms = [('WEST', (2500, 5000)), ('EAST', (7500, 5000))]
    elif variant == 'casement':
        items.update(shell(P, south=((0, 2000), (3200, 7000), (7900, W))))
        items['glazing'] = [P.line((2000, 85), (3200, 85), 'A-GLAZ'), P.line((2000, 115), (3200, 115), 'A-GLAZ')]
        # two sashes hinged on the facade's outer face at the window's two ends, meeting at its middle (2.6, 0.0) when
        # closed, drawn open outward (south): each leaf 0.6 m out from its hinge
        items['sashes'] = [P.swing((2000, 0), 600, 270, 360, leaf_at=270, layer='A-GLAZ'),
                           P.swing((3200, 0), 600, 180, 270, leaf_at=270, layer='A-GLAZ')]
        rooms = [('LIVING', (5000, 4000))]
    elif variant == 'terrace':
        items.update(shell(P, east=((T, 3000), (3900, D - T))))
        # the terrace door: hinge (9.9, 3.0) on the east wall's centre line, closed tip (9.9, 3.9), open outward (east)
        items['terraceDoor'] = P.swing((9900, 3000), 900, 0, 90, leaf_at=0)
        items['railing'] = P.poly([(W, 1500), (13000, 1500), (13000, 5500), (W, 5500)], 'A-RAIL', close=False)
        # the nook: 2.6 m wide (x 1.3 - 3.9) and 2.5 m deep, so that the unfloored rule's 1.5 m round closing leaves an
        # area over its 4 m2 (a 2.8 x 2.0 m nook gives 3.6 m2 and is never flagged)
        items['stubs'] = [P.wall(1100, D, 1300, 10500), P.wall(3900, D, 4100, 10500)]
        rooms = [('LIVING', (5000, 4000)), ('TERRACE', (10800, 4500)), ('PATIO', (2600, 8800))]
    elif variant == 'folded':
        items.update(shell(P))
        items['partition'] = P.wall(4925, T, 5075, 3000)
        items['crossWall'] = P.wall(4925, 5200, W - T, 5350)
        items['joinery'] = P.poly([(5048, 3000), (5068, 3000), (5068, 3600), (5048, 3600)], 'A-JOINERY')
        items['leaves'] = folded_leaves(P, (4925, 5200))
        rooms = [('WEST', (2500, 4000)), ('EAST', (7500, 2500)), ('NORTH', (7500, 6500))]
    else:
        raise ValueError(variant)
    items['names'] = {name: P.text(name, at) for name, at in rooms}
    return {'plan': P, 'items': items, 'rooms': [{'name': n, 'at': m(at)} for n, at in rooms]}


LEAF, LEAF_T, SLANT, LEAVES = 564, 50, 15.0, 4     # the bi-fold's leaves (mm, degrees): as the Revit suite's SR-03


def folded_leaves(P: Plan, top) -> list[str]:
    """Four leaves of a bi-fold drawn folded, in SR-03's W (the Revit suite's handles 59E8 - 59F7, mirrored onto this
    plan): thin closed outlines LEAF long and LEAF_T thick, slanted SLANT degrees from the normal of the wall line
    x = top[0], standing east of it, joined at alternate ends (a zigzag). The top leaf's lower side starts at `top` (the
    cross wall's corner) and runs down the slant; each next leaf hangs from the leaf above, at its far end, then at its
    near end. -> the handles, top leaf first. Each leaf: [upper near, upper far, lower far, lower near]."""
    c, s = math.cos(math.radians(SLANT)), math.sin(math.radians(SLANT))
    add = lambda p, v, k=1.0: (p[0] + k * v[0], p[1] + k * v[1])          # noqa: E731
    leaves = []
    lo_near = (float(top[0]), float(top[1]))
    lo_far = add(lo_near, (c, -s), LEAF)
    leaves.append((add(lo_near, (s, c), LEAF_T), add(lo_far, (s, c), LEAF_T), lo_far, lo_near))
    for k in range(1, LEAVES):
        prev = leaves[-1]
        if k % 2 == 1:                                   # hangs from the leaf above at its far end, slanting back
            up_far = prev[2]
            up_near = add(up_far, (-c, -s), LEAF)
            off = (s, -c)
        else:                                            # hangs from the leaf above at its near end, slanting out
            up_near = prev[3]
            up_far = add(up_near, (c, -s), LEAF)
            off = (-s, -c)
        leaves.append((up_near, up_far, add(up_far, off, LEAF_T), add(up_near, off, LEAF_T)))
    return [P.poly([(round(x, 3) + 0.0, round(y, 3) + 0.0) for x, y in lf], 'A-DOOR') for lf in leaves]


# ------------------------------------------------------------------------------------------------- what is expected
# Read off the vendored finders on 17 Nov 2026 (O0): the app's reader on each DXF, build/detect.py's steps for door
# finder 1 and the same steps with openings_v2 and extras() for door finder 2 (drop 1, sha1 71f71477fed1), and build()
# with the rooms milestone's new rules for today's builder ('measured'). Records in drawing metres, a and b in either
# order (the end a gap is found from decides it), widths to the millimetre; item keys are the handles in `items`.
# 'design': what docs/doors/DESIGN.md says the round's steps make of it (O1 builder, O3 staff app): to be made true.

def rec(i: int, kind: str, sub: str, a, b, width: float) -> dict:
    return {'id': f'L1-{i:03d}', 'kind': kind, 'subtype': sub, 'a': a, 'b': b, 'width': width}


ENTRANCE_A, ENTRANCE_B = [7.0, 0.1], [7.9, 0.1]
PARTITION_DOOR = ([5.0, 3.0], [5.0, 3.9], 0.9)
#: door finder 2's row for the leafless symbol of `fill` and `lines-across` (across: the variant's own)
SWING_ROW = {'kind': 'swing', 'layer': 'A-DOOR', 'role': 'door', 'hinge': [5.0, 3.0], 'closed': [5.0, 3.9],
             'open': [5.9, 3.0], 'r': 0.9, 'sweep': 90.0, 'leaf': False, 'span': [[5.0, 3.0], [5.0, 3.9]],
             'at': [5.6364, 3.6364], 'bbox': [4.1364, 2.1364, 7.1364, 5.1364], 'nearWall': 0.0, 'nearOpening': 3.523,
             'why': 'no-leaf'}
NO_SYMBOL = 'a door is read from a swing standing in no gap only with its leaf (detector/openings.py, "swings in no gap")'


def expect(variant: str, items: dict) -> dict:
    """The manifest's `expect` block of one variant: what each finder gives ('measured'), the flags and the fixes staff
    make with what follows ('measured' where a finder alone decides it, else 'design'), and the builder's result."""
    entrance = lambda i, swap=False: rec(i, 'door', 'hinged single', *(            # noqa: E731
        (ENTRANCE_B, ENTRANCE_A) if swap else (ENTRANCE_A, ENTRANCE_B)), 0.9)
    if variant == 'found':
        recs = [rec(1, 'door', 'hinged single', *PARTITION_DOOR), entrance(2, swap=True)]
        return {'v1': {'records': recs, 'source': 'measured'},
                'v2': {'records': recs, 'symbolsUnmatched': [], 'swingItems': sorted([*items['entrance'].values(),
                                                                                       *items['symbol'].values()]),
                       'furnitureItems': [], 'source': 'measured'},
                'flags': {'v2': [], 'source': 'design (DR-3.2: the symbol belongs to a found opening)'},
                'builder': {'today': {'spaces': [['WEST', 36.1], ['EAST', 36.1]], 'plate': 80.4, 'source': 'measured'}}}
    if variant in ('fill', 'lines-across'):
        across = items['partition']['across'] if variant == 'lines-across' else []
        row = {**SWING_ROW, 'keys': [items['symbol']['arc']], 'across': across}
        out = {'v1': {'records': [entrance(1, swap=(variant == 'lines-across'))], 'source': 'measured',
                      'why': 'the partition is not opened (no gap), and ' + NO_SYMBOL},
               'v2': {'records': [entrance(1, swap=(variant == 'lines-across'))], 'symbolsUnmatched': [row],
                      'swingItems': sorted(items['entrance'].values()), 'furnitureItems': [], 'source': 'measured',
                      'why': ('rule (a) reads strips of two wall lines, not fills; ' if variant == 'fill' else
                              'rule (a) leaves a strip out only when door-role line work stands within 0.10 m of both '
                              'its ends (DR-2.1 test 3), and none is drawn (no frame, no leaf); ') + 'and ' + NO_SYMBOL},
               'flags': {'v2': [{'kind': 'door-symbol', 'severity': 'info', 'why': 'no-leaf',
                                 'buttons': ['Not a door'] + (['Set aside the 2 lines across it'] if across else []) +
                                 ['Add a door here']}],
                         'source': 'design (DR-3.2: a door-role swing without a leaf, at a wall, at no opening: one info '
                                   'card; its span is decided, so Add a door here)'},
               'fixes': [{'what': 'Not a door', 'setAside': [items['symbol']['arc']], 'floorPast': True,
                          'then': {'v2': {'records': [entrance(1, swap=(variant == 'lines-across'))],
                                          'symbolsUnmatched': []}}, 'source': 'measured'}],
               'builder': {'today': {'spaces': [['WEST', 36.2 if variant == 'fill' else 36.1],
                                                ['EAST', 36.2 if variant == 'fill' else 36.1]], 'plate': 80.4,
                                     'source': 'measured'}}}
        if across:
            found = [rec(1, 'door', 'hinged single', *PARTITION_DOOR), entrance(2, swap=True)]
            out['fixes'].insert(0, {
                'what': 'Set aside the 2 lines across it', 'setAside': across, 'floorPast': False,
                'then': {'v1': {'records': found}, 'v2': {'records': found, 'symbolsUnmatched': []}},
                'source': 'measured (DRA-10)'})
        else:
            out['fixes'].insert(0, {
                'what': 'Add a door here (question 2)',
                'addedOpenings': [{'floor': 'L1', 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'kind': 'door', 'head': None,
                                   'sill': None}],
                'then': 'cut as L1-A01 on the partition\'s centre line (x 5.0 m, 0.1 m thick), overlay fixed true; its '
                        'report row matched; the symbol\'s row answered (both span ends within 0.3 m of the segment); '
                        'the two rooms joined by the door',
                'offAnyWall': {'a': [7.0, 5.0], 'b': [7.9, 5.0], 'then': 'not built: fix-unmatched "An added opening '
                                                                         'finds no wall"'},
                'source': 'design (DR-3.2.6, DRA-21)'})
        return out
    if variant == 'casement':
        recs = [entrance(1), rec(2, 'window', 'casement (2 sashes)', [3.2, 0.1], [2.0, 0.1], 1.2)]
        sash_items = [k for s in items['sashes'] for k in s.values()]
        return {'v1': {'records': recs, 'source': 'measured'},
                'v2': {'records': recs, 'symbolsUnmatched': [],
                       'swingItems': sorted([*items['entrance'].values(), *sash_items]), 'furnitureItems': [],
                       'source': 'measured', 'why': "the sashes are the window's own swings (both finders)"},
                'flags': {'v2': [], 'source': 'design (no row; an unmatched window-role row would be report only)'},
                'builder': {
                    'today': {'plateCovers': {'2.2,-0.2': True, '3.0,-0.2': True, '2.6,-0.5': False}, 'ring': 81.0,
                              'plate': 81.0, 'source': 'measured',
                              'why': "the sashes' arcs and leaves are continuous lines on a window-role layer, so the "
                                     'network takes them and the two quarter circles outside the facade are in the ring'},
                    'v2': {'plateCovers': {'2.2,-0.2': False, '3.0,-0.2': False}, 'plate': 80.4,
                           'source': 'design (FID-2, DR-3.6: the network leaves out the swingItems)'}}}
    if variant == 'terrace':
        recs = [rec(1, 'door', 'hinged single', [9.9, 3.0], [9.9, 3.9], 0.9), entrance(2, swap=True)]
        return {'v1': {'records': recs, 'source': 'measured'},
                'v2': {'records': recs, 'symbolsUnmatched': [],
                       'swingItems': sorted([*items['entrance'].values(), *items['terraceDoor'].values()]),
                       'furnitureItems': [], 'source': 'measured'},
                'builder': {
                    'today': {'spaces': [{'name': 'PATIO', 'names': ['PATIO', 'TERRACE', 'LIVING'], 'area': 72.9}],
                              'terraces': 12.2, 'plateCovers': {'11.5,3.5': True, '2.6,9.0': False},
                              'unfloored': [{'kind': 'gap', 'area': 4.9, 'at': [2.602, 8.9], 'mouth': True,
                                             'answered': False}],
                              'several': [['PATIO', 'TERRACE', 'LIVING']], 'source': 'measured',
                              'why': 'TERRACE and PATIO stand in no room, 1.0 m from it: the nearest room within 1.5 m '
                                     'takes them (R-3.2 rule 4), and the first name in reading order names the room'},
                    'outdoors': {'roomFix': {'floor': 'L1', 'at': [2.6, 9.5], 'name': None, 'slab': 'none',
                                             'ceiling': 'auto'},
                                 'today': 'the nook answered (its fix row matched); the names as without it',
                                 'source': 'measured'},
                    'v2': {'before': {'names': ['PATIO', 'LIVING'], 'labels': ['TERRACE']},
                           'afterOutdoors': {'names': ['LIVING'], 'labels': ['TERRACE', 'PATIO'], 'flags': 'no '
                                             'room-names flag, no room-open flag'},
                           'source': 'design (K, DR-3.4, DRA-14: a name in a fenced face, door or not, or in an '
                                     'unfloored area answered outdoors, is that area\'s label: no space, no flag)'}}}
    if variant == 'folded':
        row = {'kind': 'folded leaves', 'keys': sorted(items['leaves']), 'layer': 'A-DOOR', 'role': 'door',
               'hinge': None, 'closed': None, 'open': None, 'r': 0.564, 'sweep': None, 'leaf': True,
               'span': [[4.925, 5.2], [4.925, 4.4712]], 'at': [5.2039, 4.8598], 'bbox': [3.7039, 1.3, 6.7039, 6.3598],
               'nearWall': 0.364, 'nearOpening': 5.17, 'across': [], 'why': 'no-gap'}
        # (the bbox takes in the far end of the doorway, where the wall solid starts again, 0.3 m round it: OR, R6-2)
        return {'v1': {'records': [entrance(1, swap=True)], 'source': 'measured',
                       'why': 'no gap is looked for from a wall end that is not square (the joinery panel stands on past '
                              'it on one face), and a bi-fold is read only in a gap'},
                'v2': {'records': [entrance(1, swap=True)], 'symbolsUnmatched': [row],
                       'swingItems': sorted(items['entrance'].values()), 'furnitureItems': [], 'source': 'measured',
                       'why': "as v1; rule (c)'s chain search along wall faces lists the leaves, stacked against the "
                              "cross wall's end (DR-2.3, C1-9)"},
                'flags': {'v2': [{'kind': 'door-symbol', 'severity': 'check', 'why': 'no-gap', 'buttons': ['Not a door']}],
                          'source': "design (the main session's decision after OD's gate: folded leaves with why no-gap "
                                    'are a check card whatever nearWall; a folded chain has no Add a door here)'},
                'fixes': [{'what': 'set aside the joinery panel (staff select it on the plan; the card points there)',
                           'setAside': [items['joinery']], 'floorPast': False,
                           'then': {'v1': {'records': [entrance(1, swap=True)]},
                                    'v2': {'records': [entrance(1, swap=True),
                                                       rec(2, 'door', 'folding (leaves drawn open)', [5.0, 3.0],
                                                           [5.0, 5.2], 2.2)], 'symbolsUnmatched': []}},
                           'source': 'measured'},
                          {'what': 'Not a door', 'setAside': sorted(items['leaves']), 'floorPast': True,
                           'then': {'v2': {'records': [entrance(1, swap=True)], 'symbolsUnmatched': []}},
                           'source': 'measured (DRA-9)'}],
                'builder': {'today': {'spaces': [{'name': 'NORTH', 'names': ['NORTH', 'WEST', 'EAST'], 'area': 71.8}],
                                      'plate': 80.4, 'source': 'measured',
                                      'why': 'the 2.2 m doorway is open (no door read, wider than a doorway closing), '
                                             'and the north part opens to the west past the cross wall\'s end'}}}
    raise ValueError(variant)


DRAWN = {
    'found': 'The control: a 100 mm partition at x 5.0 m with a 0.9 m doorway (y 3.0 - 3.9 m) and its door symbol, arc '
             'and leaf.',
    'fill': 'A door in a wall drawn through as a solid fill: the partition is one fill (no outline), and its door '
            'symbol at y 3.0 - 3.9 m is the arc alone.',
    'lines-across': 'A door symbol whose wall lines run on across it: the partition is two wall lines, each in three '
                    'pieces (south, across the doorway, north); the symbol is the arc alone, with no frame lines.',
    'casement': 'A 1.2 m window in the south facade (x 2.0 - 3.2 m) whose two casement sashes swing outward, arcs and '
                'leaves on the window layer.',
    'terrace': 'A fenced terrace east of the building (3 x 4 m, a railing, a door onto it) with its name TERRACE 1.0 m '
               'from the room, and a nook north of it (2.6 m wide, 2.5 m deep, open to the north) with its name PATIO '
               '1.0 m from the room.',
    'folded': 'A bi-fold of four leaves drawn folded in a 2.2 m doorway between a partition end and a cross wall end, '
              'with a 20 mm joinery panel standing on 0.6 m past the partition end on one face.',
}


def write(variant: str, out: Path) -> dict:
    ezdxf.options.write_fixed_meta_data_for_testing = True
    out.mkdir(parents=True, exist_ok=True)
    made = make(variant)
    p = out / f'{variant}-L1.dxf'
    made['plan'].doc.saveas(p)
    doc = {'format': 'door-dxf/1', 'variant': variant, 'name': f'Door {variant}', 'units': 'mm', 'drawn': DRAWN[variant],
           'floors': [{**FLOOR, 'file': p.name, 'sha1': sha1_file(p)}], 'layers': dict(LAYERS),
           'items': made['items'], 'rooms': made['rooms'], 'expect': expect(variant, made['items'])}
    (out / f'{variant}.json').write_text(json.dumps(doc, indent=2) + '\n', encoding='utf-8')
    return doc


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[0] not in VARIANTS + ('all',):
        print(f'usage: make-door-dxf.py {"|".join(VARIANTS)}|all <out dir>', file=sys.stderr)
        return 2
    if os.environ.get('PYTHONHASHSEED') != '0':
        env = dict(os.environ, PYTHONHASHSEED='0')
        return subprocess.run([sys.executable, '-B', str(Path(__file__).resolve()), *argv], env=env).returncode
    for v in VARIANTS if argv[0] == 'all' else (argv[0],):
        doc = write(v, Path(argv[1]))
        print(f'make-door-dxf: {v} -> {doc["floors"][0]["file"]}, {v}.json')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
