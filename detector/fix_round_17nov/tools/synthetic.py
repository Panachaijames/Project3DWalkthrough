"""The door finder's synthetic gate set (DR-7.4): hand-made floors of ordinary CAD practice, each with its expected result.

Usage:
  python -B synthetic.py --v1 OPENINGS_PY --v2 OPENINGS_V2_PY --out OUT [--only NAME,...] [--list]

Each scene is a floor built in memory (items as tools/prims.py makes them: LINE / LWPOLYLINE / ARC flattened at 10 mm /
HATCH loops, in metres) and run through both detectors (Floor, detect_floor, finish), v2 with all rules on unless the
scene says otherwise. Expected results:
  as v1     v2's records equal v1's in every field at 1 mm
  found     v2 has the opening (kind, centre within 0.10 m, width range, subtype words); v1's reading is shown beside it
  folding   v2 reads a door 'folding (leaves drawn open)' there
  stays     no v2 record spans the given point (a pier, a pocket wall): the wall there is kept
Prints PASS or FAIL per scene, writes synthetic.json and synthetic.txt to OUT, exits 0 only if every scene passes.
A scene marked 'control' is not in DR-7.4's table: it is the positive case beside a negative one (it shows the rule
can fire on the scene's geometry). Scenes come from C1's syn.py (cubicles, closet, wall beyond a pocket) and from the
suite's own cases (SR-01, SR-03, SR-08, SR-10, SR-15).
"""
import argparse, json, math, os, sys, time
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gatelib as GL                                                      # noqa: E402

ROLES = {'wall': ['WALL', '0'], 'door': ['DOOR', 'DOOR-FRAM'], 'window': ['WIN'], 'glass': ['GLASS'], 'column': ['COL'], 'stair': ['STAIR']}
LT = {k: 'Continuous' for k in ('WALL', 'DOOR', 'WIN', 'GLASS', 'COL', '0', 'DOOR-FRAM', 'FURN', 'STAIR', 'WALL-HATCH')}
ALL = set('abcdef')


# ------------------------------------------------------------------------------------------------ item makers
def L(lay, p, q, lt='BYLAYER'):
    return {'t': 'LINE', 'lay': lay, 'pts': [list(map(float, p)), list(map(float, q))], 'closed': False, 'lt': lt}


def PL(lay, pts, closed=True, lt='BYLAYER'):
    return {'t': 'LWPOLYLINE', 'lay': lay, 'pts': [list(map(float, p)) for p in pts], 'closed': closed, 'lt': lt}


def ARC(lay, c, r, a0, a1, lt='BYLAYER'):
    """An arc from angle a0 to a1 (degrees), flattened at 10 mm as tools/prims.py does."""
    n = max(3, int(abs(a1 - a0) * math.pi / 180 * r / 0.01) + 1)
    pts = [[c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * k / (n - 1))), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * k / (n - 1)))] for k in range(n)]
    return {'t': 'ARC', 'lay': lay, 'pts': pts, 'closed': False, 'lt': lt}


def HATCH(lay, x0, y0, x1, y1):
    return {'t': 'HATCH', 'lay': lay, 'loops': [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]], 'solid': True, 'pattern': 'SOLID'}


def hdoor(hinge, r, ang_closed, ang_open, lay='DOOR', leaf=True):
    """A hinged door symbol: the arc from the closed tip to the open tip, the leaf from the hinge to the open tip."""
    out = [ARC(lay, hinge, r, ang_closed, ang_open)]
    if leaf:
        t = (hinge[0] + r * math.cos(math.radians(ang_open)), hinge[1] + r * math.sin(math.radians(ang_open)))
        out.append(L(lay, hinge, t))
    return out


def wallx(x0, x1, y0, y1, lay='WALL'):
    """A wall along x from x0 to x1 between faces y0 and y1: two face lines."""
    return [L(lay, (x0, y0), (x1, y0)), L(lay, (x0, y1), (x1, y1))]


def solid(x0, x1, t=0.15, lay='0', fill=True):
    """A Revit-style wall piece along x (centre line y = 0): a solid fill and its two face lines."""
    out = [L(lay, (x0, -t / 2), (x1, -t / 2)), L(lay, (x0, t / 2), (x1, t / 2))]
    if fill: out.append(HATCH(lay, x0, -t / 2, x1, t / 2))
    return out


def frame_at(x, t=0.15, lay='DOOR-FRAM'):
    return L(lay, (x, -t / 2), (x, t / 2))


def across(x0, x1, t=0.15, lay='0'):
    """The partition's two face lines carried across an opening, frame to frame (one LINE per face)."""
    return [L(lay, (x0, -t / 2), (x1, -t / 2)), L(lay, (x0, t / 2), (x1, t / 2))]


def room_around(x0, x1, y0=-3.0, y1=3.0, t=0.15):
    """Walls bounding the test wall's room on both sides, so every opening has building on both sides."""
    return (wallx(x0 - 0.5, x1 + 0.5, y1, y1 + t) + wallx(x0 - 0.5, x1 + 0.5, y0 - t, y0) +
            [L('WALL', (x0 - 0.5, y0 - t), (x0 - 0.5, y1 + t)), L('WALL', (x0 - 0.5 - t, y0 - t), (x0 - 0.5 - t, y1 + t)),
             L('WALL', (x1 + 0.5, y0 - t), (x1 + 0.5, y1 + t)), L('WALL', (x1 + 0.5 + t, y0 - t), (x1 + 0.5 + t, y1 + t))])


def rotated(items, deg, about=(0.0, 0.0)):
    ca, sa = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    f = lambda x, y: (about[0] + (x - about[0]) * ca - (y - about[1]) * sa, about[1] + (x - about[0]) * sa + (y - about[1]) * ca)
    return GL.map_items({'items': items}, f)['items'], f


# ------------------------------------------------------------------------------------------------ expectations
def as_v1():
    return {'type': 'as v1'}


def found(kind, at, wlo, whi, subtype=None):
    return {'type': 'found', 'kind': kind, 'at': at, 'width': [wlo, whi], 'subtype': subtype}


def stays(at, along=(1.0, 0.0)):
    return {'type': 'stays', 'at': at, 'along': along}


# ------------------------------------------------------------------------------------------------ the scenes
def scene_cubicles():
    """C1-1: a row of 1.4 m cubicles; the corridor face of the front wall continuous, the room face broken at each
    partition (T junctions); doors drawn on top of the untrimmed front wall."""
    it = [L('WALL', (-0.1, -0.1), (8.1, -0.1)), L('WALL', (0, 0), (8, 0))]
    it += [L('WALL', (-0.1, -0.1), (-0.1, 2.1)), L('WALL', (0, 0), (0, 2.0)), L('WALL', (8.1, -0.1), (8.1, 2.1)), L('WALL', (8, 0), (8, 2.0))]
    it += [L('WALL', (-0.1, 2.1), (8.1, 2.1))]
    for x0, x1 in ((0, 1.4), (1.5, 2.9), (3.0, 4.4), (4.5, 5.9), (6.0, 8.0)): it.append(L('WALL', (x0, 2.0), (x1, 2.0)))
    for x in (1.4, 2.9, 4.4, 5.9): it += [L('WALL', (x, 0), (x, 2.0)), L('WALL', (x + 0.1, 0), (x + 0.1, 2.0))]
    it += hdoor((1.55, 2.05), 0.85, 0, 90) + hdoor((3.05, 2.05), 0.70, 0, 90) + hdoor((4.55, 2.05), 0.90, 0, 90)
    it += wallx(-0.1, 8.1, 3.6, 3.7)
    return it, {}, [as_v1()]


def scene_closet():
    """C1-1: a 1.2 m closet front between two T junctions, drawn whole, with a 0.80 m door symbol on it."""
    it = [L('WALL', (-0.1, -0.1), (1.3, -0.1)), L('WALL', (0, 0), (1.2, 0)), L('WALL', (-0.1, -0.1), (-0.1, 0.7)), L('WALL', (0, 0), (0, 0.6)),
          L('WALL', (1.3, -0.1), (1.3, 0.7)), L('WALL', (1.2, 0), (1.2, 0.6)), L('WALL', (-3, 0.7), (4.2, 0.7)),
          L('WALL', (-3, 0.6), (-0.1, 0.6)), L('WALL', (0, 0.6), (1.2, 0.6)), L('WALL', (1.3, 0.6), (4.2, 0.6))]
    it += hdoor((0.05, 0.65), 0.80, 0, 90)
    return it, {}, [as_v1()]


def scene_pocket_beyond():
    """C1-1: a pocket door in an unfilled wall, the wall's lines broken at the pocket's far end, a 1.1 m wall beyond the
    pocket up to a T junction, the wall carrying on past it."""
    it = [L('WALL', (-2, 0), (0, 0)), L('WALL', (-2, 0.1), (0, 0.1)), L('WALL', (-2, 0), (-2, 0.1)),
          L('WALL', (0.9, 0), (1.9, 0)), L('WALL', (0.9, 0.1), (1.9, 0.1)), L('WALL', (1.9, 0), (5.0, 0)),
          L('WALL', (1.9, 0.1), (3.0, 0.1)), L('WALL', (3.1, 0.1), (5.0, 0.1)), L('WALL', (3.0, 0.1), (3.0, 2.0)), L('WALL', (3.1, 0.1), (3.1, 2.0)),
          L('WALL', (5.0, 0), (5.0, 0.1)), L('DOOR', (0.95, 0.03), (1.85, 0.03)), L('DOOR', (0.95, 0.07), (1.85, 0.07)),
          L('DOOR-FRAM', (0.0, 0.0), (0.0, 0.1)), L('DOOR-FRAM', (0.9, 0.0), (0.9, 0.1))]
    it += wallx(-2, 5, 2.0, 2.1) + wallx(-2, 5, -2.1, -2.0)
    return it, {}, [as_v1(), stays((2.45, 0.05))]


def scene_wipeout():
    """A door block (frame lines at both jambs, arc, leaf; its wipeout is not read) on a wall drawn untrimmed between
    two T junctions 1.3 m apart (1.6 x the door: C1-1 says a long wall would test nothing)."""
    it = [L('WALL', (-3, 0), (4.3, 0))]                                                              # corridor face, whole
    it += [L('WALL', (-3, 0.1), (0, 0.1)), L('WALL', (0.1, 0.1), (1.4, 0.1)), L('WALL', (1.5, 0.1), (4.3, 0.1))]
    it += [L('WALL', (0, 0.1), (0, 3)), L('WALL', (0.1, 0.1), (0.1, 3)), L('WALL', (1.4, 0.1), (1.4, 3)), L('WALL', (1.5, 0.1), (1.5, 3))]
    it += wallx(-3, 4.3, 3.0, 3.1) + wallx(-3, 4.3, -2.1, -2.0)
    it += [L('DOOR-FRAM', (0.35, 0.0), (0.35, 0.1)), L('DOOR-FRAM', (1.15, 0.0), (1.15, 0.1))]
    it += hdoor((0.35, 0.1), 0.80, 0, 90)
    return it, {}, [as_v1()]


def _fills_room(lay_lines='WALL', lay_fill='WALL-HATCH'):
    """A 5 x 4 m room, walls 0.15 m as face lines on the wall layer and solid fills on a layer with no role, a framed
    0.9 m door in the south wall and a framed 0.9 m doorway in the west wall."""
    t = 0.15
    it = []
    def piece_x(x0, x1, y):                     # wall along x, centre y
        return [L(lay_lines, (x0, y - t / 2), (x1, y - t / 2)), L(lay_lines, (x0, y + t / 2), (x1, y + t / 2)), HATCH(lay_fill, x0, y - t / 2, x1, y + t / 2)]
    def piece_y(y0, y1, x):
        return [L(lay_lines, (x - t / 2, y0), (x - t / 2, y1)), L(lay_lines, (x + t / 2, y0), (x + t / 2, y1)), HATCH(lay_fill, x - t / 2, y0, x + t / 2, y1)]
    X0, X1, Y0, Y1 = 0.0, 5.0, 0.0, 4.0
    it += piece_x(X0 - t / 2, 1.0, Y0) + piece_x(1.9, X1 + t / 2, Y0)                  # south wall, door 1.0-1.9
    it += piece_x(X0 - t / 2, X1 + t / 2, Y1)                                           # north wall
    it += piece_y(Y0 + t / 2, 1.5, X0) + piece_y(2.4, Y1 - t / 2, X0)                   # west wall, doorway 1.5-2.4
    it += piece_y(Y0 + t / 2, Y1 - t / 2, X1)                                           # east wall
    it += [L('DOOR-FRAM', (1.0, -t / 2), (1.0, t / 2)), L('DOOR-FRAM', (1.9, -t / 2), (1.9, t / 2))]
    it += [L('DOOR-FRAM', (-t / 2, 1.5), (t / 2, 1.5)), L('DOOR-FRAM', (-t / 2, 2.4), (t / 2, 2.4))]
    it += hdoor((1.0, t / 2), 0.9, 0, 90)
    it += wallx(-1.0, 6.0, -3.15, -3.0) + wallx(-1.0, 6.0, 7.0, 7.15)                   # building on both sides
    it += [L('WALL', (-3.0, -3.15), (-3.0, 7.15)), L('WALL', (-3.15, -3.15), (-3.15, 7.15))]
    return it


def scene_fills_nonwall():
    """Wall fills on a layer with no role (the walls' lines on the wall layer): ordinary practice, read as v1 reads it."""
    return _fills_room(), {}, [as_v1()]


def scene_fills_nonwall_declared():
    """The same room with the wall layer declared as walls with furniture: the door frames anchor the walls' group
    (DR-2.5), so nothing is read as furniture and the result is v1's."""
    return _fills_room(), {'furniture': ('WALL',)}, [as_v1()]


def _unit_door_cropped():
    """The suite's unit door SR-15 (block UNIT_DOOR_SWING_1_SOLID): a 0.93 m leaf hinged at (20.142, 0.809) in a
    0.10 m corridor wall whose face lines are carried across the 1.0 m opening frame to frame; the drawing is cropped at
    y = 0.009 through the corridor, so the arc stops after 59 degrees and the open leaf (a line pair) is cut there."""
    t, crop = 0.10, 0.009
    y0, y1 = 0.809, 0.909
    it = []
    for x0, x1 in ((17.0, 19.177), (20.177, 23.0)):
        it += [L('WALL', (x0, y0), (x1, y0)), L('WALL', (x0, y1), (x1, y1)), HATCH('WALL', x0, y0, x1, y1)]
    it += [L('WALL', (19.212, y0), (20.142, y0)), L('WALL', (19.212, y1), (20.142, y1))]               # carried across
    it += [L('DOOR-FRAM', (19.212, y0), (19.212, y1)), L('DOOR-FRAM', (20.142, y0), (20.142, y1)),
           L('DOOR-FRAM', (19.177, y0), (19.212, y0)), L('DOOR-FRAM', (20.142, y0), (20.177, y0))]
    sweep = math.degrees(math.asin((y0 - crop) / 0.93))
    it.append(ARC('DOOR', (20.142, y0), 0.93, 180.0, 180.0 + sweep, lt='DASHED'))
    it += [L('DOOR', (20.102, y0), (20.102, crop)), L('DOOR', (20.142, y0), (20.142, crop))]
    # the unit behind (north) and the corridor's side walls, cut by the crop
    it += [L('WALL', (17.0, y1), (17.0, 4.0)), L('WALL', (16.9, y1), (16.9, 4.1)), L('WALL', (23.0, y1), (23.0, 4.0)), L('WALL', (23.1, y1), (23.1, 4.1))]
    it += wallx(16.9, 23.1, 4.0, 4.1)
    it += [L('WALL', (17.0, crop), (17.0, y0)), L('WALL', (16.9, crop), (16.9, y0)), L('WALL', (23.0, crop), (23.0, y0)), L('WALL', (23.1, crop), (23.1, y0))]
    return it


def scene_unit_door(deg):
    def make():
        it, f = rotated(_unit_door_cropped(), deg)
        return it, {'rules': ALL - {'a'}}, [found('door', f(19.677, 0.859), 0.85, 1.05)]
    make.__doc__ = (f'The cut unit door (SR-15) turned {deg:g} degrees, rule (a) off: rule (b) must find it on the rotated '
                    'crop (DR-2.2: the floor\'s minimum rotated rectangle, not its axis box).')
    return make


def _gap_scene(head=None, share=0.85):
    """A doorless 1.975 m gap as at SR-08: a 0.15 m wall ends at x 0 (a cap), the far end is a block flush with the
    wall's north face standing out 1.85 m to the south; the faces do not carry on past it, so v1 keeps no passage
    (wider than DOORWAY at a flush corner)."""
    t, w = 0.15, 1.975
    it = [L('0', (-1.5, -t / 2), (0, -t / 2)), L('0', (-1.5, t / 2), (0, t / 2)), HATCH('0', -1.5, -t / 2, 0, t / 2)]
    it += [HATCH('0', w, -t / 2 - 1.85, w + 0.55, t / 2), PL('0', [(w, -t / 2 - 1.85), (w + 0.55, -t / 2 - 1.85), (w + 0.55, t / 2), (w, t / 2)])]
    it += [L('WALL', (-1.5, -t / 2), (-1.5, -3.0)), L('WALL', (-1.65, -t / 2), (-1.65, -3.0))]
    it += wallx(-3.0, 4.0, 3.0, 3.15) + wallx(-3.0, 4.0, -3.15, -3.0)
    if head == 'dashed':
        it += [L('0', (0, -t / 2), (w, -t / 2), lt='DASHED'), L('0', (0, t / 2), (w, t / 2), lt='DASHED')]
    elif head == 'ottoman':                                              # an ottoman's Hidden outline over a share of the gap
        x0 = (1 - share) / 2 * w
        it.append(PL('0', [(x0, -t / 2), (x0 + share * w, -t / 2), (x0 + share * w, t / 2), (x0, t / 2)], lt='HIDDEN'))
    return it


def scene_ottoman():
    """An ottoman-like dashed outline lying along both faces over 85 % of a doorless gap: no head (DR-2.4's 0.95 share;
    C1-8 measured the suite's ottoman at 0.85-0.87), so as v1."""
    return _gap_scene('ottoman'), {}, [as_v1()]


def scene_ottoman_92():
    """The ottoman's outline over 92 % of the gap: still no head under DR-2.4's 0.95 share (D1's first 0.90 would have
    taken it; C1-8)."""
    return _gap_scene('ottoman', 0.92), {}, [as_v1()]


def scene_dashed_head():
    """Control for the ottoman scene: the same gap with both faces run on across it as dashed lines (SR-08): a head is
    drawn, so v2 keeps the passage (DR-2.4)."""
    return _gap_scene('dashed'), {}, [found('passage', (1.975 / 2, 0.0), 1.90, 2.05)]


def _clean_gap(w=2.0, t=0.10):
    it = solid(-2.0, 0.0, t, 'WALL') + solid(w, w + 2.0, t, 'WALL')
    it += room_around(-2.0, w + 2.0)
    return it


def scene_d16():
    """A folding partition drawn as parallel stacked panels (as the presidential suite's D16): five 0.8 m panels
    (thin rectangles on a door layer) standing square to the wall, stacked against one end of a 3.0 m gap. Not read,
    as v1 (rule c needs mirror slants)."""
    t, w = 0.10, 3.0
    it = _clean_gap(w, t)
    for k in range(5):
        x = 0.04 + 0.07 * k
        it.append(PL('DOOR', [(x, t / 2), (x + 0.04, t / 2), (x + 0.04, t / 2 + 0.8), (x, t / 2 + 0.8)]))
    return it, {}, [as_v1()]


def scene_bifold():
    """A bi-fold of four 0.5 m panels drawn open in a W zigzag (mirror slants of 15 degrees from the wall's normal,
    panels meeting at their ends), stacked against one end of a clean 2.0 m gap (SR-03 once its joinery is set aside):
    v2 reads a door 'folding (leaves drawn open)' (DR-2.3)."""
    t, w, Ln, sl = 0.10, 2.0, 0.5, math.radians(15)
    it = _clean_gap(w, t)
    d = 2 * Ln * math.sin(sl); h = Ln * math.cos(sl)
    s0 = 0.03
    pts = [(s0, 0.0), (s0 + d / 2, h), (s0 + d, 0.0), (s0 + 1.5 * d, h), (s0 + 2 * d, 0.0)]
    it += [L('DOOR', pts[k], pts[k + 1]) for k in range(4)]
    return it, {}, [found('door', (w / 2, 0.0), 1.95, 2.05, subtype='folding (leaves drawn open)')]


def scene_pocket_core_lines():
    """A pocket door as SR-01: wall fills stop at a 1.10 m opening, the partition's two face lines run across it frame to
    frame, frame lines at both jambs, the leaf (a door-layer line pair 40 mm apart) parked in the wall pocket: found."""
    t = 0.15
    it = solid(-2.0, 0.0, t) + solid(1.1, 4.0, t) + across(0.05, 1.05, t)
    it += [frame_at(0.05, t), frame_at(1.05, t), L('DOOR-FRAM', (1.05, -t / 2), (1.10, -t / 2)), L('DOOR-FRAM', (1.05, t / 2), (1.10, t / 2))]
    it += [L('DOOR', (0.99, -0.02), (1.99, -0.02)), L('DOOR', (0.99, 0.02), (1.99, 0.02))]
    it += room_around(-2.0, 4.0)
    return it, {}, [found('door', (0.55, 0.0), 1.04, 1.16, subtype='pocket')]


def _hinged_across(x0, w, t=0.15):
    """A hinged door as SR-10 in an opening x0..x0+w: face lines across frame to frame, frames, arc and leaf."""
    r = w - 0.10
    it = across(x0 + 0.05, x0 + w - 0.05, t) + [frame_at(x0 + 0.05, t), frame_at(x0 + w - 0.05, t)]
    it += hdoor((x0 + 0.05, t / 2), r, 0, 90)
    return it


def scene_hinged_lines_across():
    """A hinged 0.80 m door as SR-10: fills stop at the opening, the face lines run across it frame to frame, a 0.70 m
    leaf. v1 reads the door from the swing alone (0.70 m); v2 opens the gap and finds the 0.80 m opening."""
    t = 0.15
    it = solid(-2.0, 0.0, t) + solid(0.8, 4.0, t) + _hinged_across(0.0, 0.8, t) + room_around(-2.0, 4.0)
    return it, {}, [found('door', (0.40, 0.0), 0.77, 0.83)]


def scene_pier():
    """A 0.30 m pier between two such doors (0.80 m each): both doors found at their openings, the pier stays."""
    t = 0.15
    it = solid(-2.0, 0.0, t) + solid(0.8, 1.1, t) + solid(1.9, 4.0, t)
    it += _hinged_across(0.0, 0.8, t) + _hinged_across(1.1, 0.8, t) + room_around(-2.0, 4.0)
    return it, {}, [found('door', (0.40, 0.0), 0.77, 0.83), found('door', (1.50, 0.0), 0.77, 0.83), stays((0.95, 0.0))]


def scene_pocket_wall_holding_leaf():
    """A pocket wall drawn as a line pair with the leaf inside it, beside a trimmed 1.0 m opening: the pocket wall
    stays (rule a's leaf must lie beyond the stretch), as v1."""
    t = 0.15
    it = solid(-2.0, 0.0, t) + [L('0', (1.0, -t / 2), (2.0, -t / 2)), L('0', (1.0, t / 2), (2.0, t / 2))] + solid(2.0, 4.0, t)
    it += [frame_at(0.0, t), frame_at(1.0, t), L('DOOR', (0.95, -0.02), (1.95, -0.02)), L('DOOR', (0.95, 0.02), (1.95, 0.02))]
    it += room_around(-2.0, 4.0)
    return it, {}, [as_v1(), stays((1.5, 0.0))]


def scene_leaf_shut_behind_lines():
    """A sliding leaf drawn shut inside a 1.0 m opening whose face lines run across it frame to frame: not a parked leaf,
    so rule a does not apply; as v1 (DR-2.7: a staff fix, 'Set aside the N lines across it')."""
    t = 0.15
    it = solid(-2.0, 0.0, t) + solid(1.0, 4.0, t) + across(0.05, 0.95, t) + [frame_at(0.05, t), frame_at(0.95, t)]
    it += [L('DOOR', (0.05, -0.02), (0.95, -0.02)), L('DOOR', (0.05, 0.02), (0.95, 0.02))]
    it += room_around(-2.0, 4.0)
    return it, {}, [as_v1()]


SCENES = [
    ('cubicles', "C1's cubicles (C1-1)", scene_cubicles),
    ('closet', "C1's closet (C1-1)", scene_closet),
    ('pocket-beyond', "C1's wall beyond a pocket (C1-1)", scene_pocket_beyond),
    ('wipeout', 'a door block with a wipeout over an untrimmed wall', scene_wipeout),
    ('fills-nonwall', 'wall fills on a non-wall layer', scene_fills_nonwall),
    ('fills-nonwall-declared', 'wall fills on a non-wall layer, the wall layer declared (DR-2.5 anchors)', scene_fills_nonwall_declared),
    ('unit-door-0', 'the unit door cropped, not turned (control)', scene_unit_door(0)),
    ('unit-door-17', 'the unit doors cropped and turned 17 degrees', scene_unit_door(17)),
    ('unit-door-45', 'the unit doors cropped and turned 45 degrees', scene_unit_door(45)),
    ('ottoman', 'an ottoman-like dashed outline across a gap', scene_ottoman),
    ('ottoman-92', 'the same outline over 92 % of the gap (the 0.95 margin)', scene_ottoman_92),
    ('dashed-head', 'a dashed head across a doorless opening (control)', scene_dashed_head),
    ('d16', 'a folding partition of parallel stacked panels (as D16)', scene_d16),
    ('bifold', 'a zigzag bi-fold in a clean gap', scene_bifold),
    ('pocket-core-lines', 'a pocket door with core lines across', scene_pocket_core_lines),
    ('hinged-lines-across', 'a hinged door with face lines across', scene_hinged_lines_across),
    ('pier', 'a pier between two such doors', scene_pier),
    ('pocket-wall-leaf', 'a pocket wall holding its leaf', scene_pocket_wall_holding_leaf),
    ('leaf-shut', 'a sliding leaf drawn shut behind carried-across lines', scene_leaf_shut_behind_lines),
]
EXPECTED_TEXT = {'cubicles': 'as v1', 'closet': 'as v1', 'pocket-beyond': 'as v1; the wall beyond the pocket stays',
                 'wipeout': 'as v1', 'fills-nonwall': 'as v1', 'fills-nonwall-declared': 'as v1',
                 'unit-door-0': 'found by (b) with (a) off', 'unit-door-17': 'found by (b) with (a) off', 'unit-door-45': 'found by (b) with (a) off',
                 'ottoman': 'no head (as v1)', 'ottoman-92': 'no head (as v1)', 'dashed-head': 'passage (d)', 'd16': 'not read, as v1', 'bifold': 'folding',
                 'pocket-core-lines': 'found', 'hinged-lines-across': 'found', 'pier': 'both doors found; the pier stays',
                 'pocket-wall-leaf': 'stays (as v1)', 'leaf-shut': 'as v1, documented'}


# ------------------------------------------------------------------------------------------------ running and judging
def run_scene(mod, name, items, opts, rules=None):
    roles = mod.role_matcher(ROLES)
    with GL.rules_set(mod, rules):
        mp = {'units': 'mm', 'layers': ROLES, 'floors': {name: f'syn:{name}'}}      # items are in metres already (scale 1)
        cache = {'items': [dict(d, area=name) for d in items], 'layers': dict(LT)}
        fr = GL.run_mapping(mod, mp, cache, furniture=opts.get('furniture', ()))
    return fr[0]


def spans(o, p, along_tol=0.10, lat_tol=0.25):
    a, b = o['a'], o['b']
    w = GL.width(o) or 1.0
    u = ((b[0] - a[0]) / w, (b[1] - a[1]) / w)
    s = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]
    l = abs(-(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0])
    return along_tol < s < GL.width(o) - along_tol and l <= lat_tol


def judge(exp, r1, r2):
    """-> (ok, text)"""
    if exp['type'] == 'as v1':
        c = GL.compare_floor(r1, r2)
        n = len(c['changed']) + len(c['evidenceOnly']) + len(c['removed']) + len(c['added'])
        ch = GL.changes_of(c, '', '')
        return n == 0, ('v2 = v1 (every field, 1 mm)' if n == 0 else f'{n} changes: ' + '; '.join(GL.change_line(x) for x in ch[:4]))
    if exp['type'] == 'found':
        def hit(recs):
            return [o for o in recs if o['kind'] == exp['kind'] and math.dist(GL.centre(o), exp['at']) <= 0.10 and
                    exp['width'][0] <= o['width'] <= exp['width'][1] and (not exp['subtype'] or exp['subtype'] in o['subtype'])]
        near = lambda recs: [f"{o['kind']} {o['subtype']} w {o['width']} at {GL.fmt_pt(GL.centre(o))}" for o in recs
                             if math.dist(GL.centre(o), exp['at']) <= 0.6]
        h2, h1 = hit(r2), hit(r1)
        want = f"{exp['kind']}{' ' + exp['subtype'] if exp['subtype'] else ''} w {exp['width'][0]}-{exp['width'][1]} at {GL.fmt_pt(exp['at'])}"
        txt = f'want {want}; v2: {near(r2) or "nothing there"}; v1: {near(r1) or "nothing there"}'
        if h1: txt += ' (v1 finds it too: the scene does not test the rule)'
        return bool(h2), txt
    if exp['type'] == 'stays':
        bad = [o for o in r2 if spans(o, exp['at'])]
        return not bad, (f'nothing spans {GL.fmt_pt(exp["at"])}' if not bad else
                         f'spanned by {[(o["id"], o["kind"], o["width"]) for o in bad]}')
    return False, f'unknown expectation {exp}'


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], epilog=__doc__.split('\n', 2)[2], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--v1', required=True, help='the first door finder (detector/openings.py)')
    ap.add_argument('--v2', required=True, help='the candidate (openings_v2.py or a stand-in)')
    ap.add_argument('--out', required=True, help='output folder')
    ap.add_argument('--only', help='comma-separated scene names')
    ap.add_argument('--list', action='store_true', help='list the scenes and exit')
    ap.add_argument('--show', action='store_true', help="print both detectors' records of every scene")
    a = ap.parse_args()
    GL.utf8_stdout()
    if a.list:
        for name, row, fn in SCENES: print(f'{name:24s} {row}  ->  {EXPECTED_TEXT[name]}')
        return
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    v1 = GL.load_detector(a.v1, 'v1')
    v2 = GL.load_detector(a.v2, 'v2')
    only = set(a.only.split(',')) if a.only else None
    results, lines = [], []
    for name, row, fn in SCENES:
        if only and name not in only: continue
        items, opts, exps = fn()
        rules = opts.get('rules', ALL) if GL.has_rules(v2) else None
        try:
            f1 = run_scene(v1, name, items, opts)
            f2 = run_scene(v2, name, items, opts, rules)
            r1, r2 = f1['records'], f2['records']
            verdicts = [judge(e, r1, r2) for e in exps]
            ok = all(v for v, _ in verdicts)
            err = None
        except Exception as e:  # noqa: BLE001
            r1 = r2 = []
            verdicts, ok, err = [], False, f'{type(e).__name__}: {e}'
        results.append({'scene': name, 'row': row, 'expected': EXPECTED_TEXT[name], 'pass': ok, 'error': err,
                        'rules': GL.rules_text(rules) if rules is not None else None, 'declared': list(opts.get('furniture', ())),
                        'checks': [{'ok': v, 'detail': t} for v, t in verdicts], 'v1': r1, 'v2': r2, 'about': (fn.__doc__ or '').strip()})
        lines.append(f'{"PASS" if ok else "FAIL"}  {name:24s} {row} -> {EXPECTED_TEXT[name]}' +
                     (f'   [v2 rules {GL.rules_text(rules)}]' if rules is not None and rules != ALL else '') +
                     (f'   [declared {list(opts["furniture"])}]' if opts.get('furniture') else ''))
        for v, t in verdicts: lines.append(f'        {"ok " if v else "NO "} {t}')
        if a.show:
            for tag, rr in (('v1', r1), ('v2', r2)):
                for o in rr: lines.append(f"        {tag} {o['id']:10s} {o['kind']:7s} {o['subtype'][:30]:30s} w {o['width']:.3f} at {GL.fmt_pt(GL.centre(o))} {o['evidence'][:3]}")
        if err: lines.append(f'        ERROR {err}')
        print(lines[-1 - len(verdicts) - (1 if err else 0) - (len(r1) + len(r2) if a.show else 0)], flush=True)
    n_fail = sum(1 for r in results if not r['pass'])
    head = [f'SYNTHETIC GATE SET (DR-7.4) - development checks', f'v1 {v1._gate["path"]} sha1 {v1._gate["sha1"][:12]}',
            f'v2 {v2._gate["path"]} sha1 {v2._gate["sha1"][:12]}', '']
    tail = ['', f'{len(results) - n_fail} of {len(results)} scenes pass ({time.time() - t0:.1f} s)', f'VERDICT: {"PASS" if not n_fail else "FAIL"}']
    txt = '\n'.join(head + lines + tail) + '\n'
    (out / 'synthetic.txt').write_text(txt, encoding='utf-8')
    GL.write_json(out / 'synthetic.json', {'format': 'door-finder-synthetic/1', 'made': GL.now_utc(), 'v1': v1._gate, 'v2': v2._gate,
                                           'pass': not n_fail, 'scenes': results})
    print('\n'.join(tail))
    print(f'-> {out / "synthetic.txt"}')
    sys.exit(0 if not n_fail else 1)


if __name__ == '__main__':
    main()
