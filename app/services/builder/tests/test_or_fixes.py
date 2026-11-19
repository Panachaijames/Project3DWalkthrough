"""OR: the end-of-round review's builder fixes (docs/doors/contract-issues/OR.md), each on the scene the review found it
with. Door finder 2 through the app's own wrapper (build/detect.detect, finder 'v2') on floors made by hand with the app
reader's item keys, and, where the fix lives in a whole build (the openings added by hand), the review's DXF scenes read
by the app's reader and built.

* R1-1 / R4-2: "Set aside the N lines across it" offers only the doorway's own pieces of a wall line: a partition drawn
  as two lines running on past the doorway, or as one closed outline, gives no line (it would take the whole partition
  out of the model); make-door-dxf.py's three-piece partition keeps its two 0.9 m pieces (DRA-10: test_o1_drawings).
* R4-3: a symbol and its crossing lines drawn twice: the row's keys and lines across name every copy, so "Not a door"
  and the lines-across button clear the card in one rebuild.
* R1-3 / R4-4: a wall layer whose name holds '[' gets its wall role, and declaring it as holding loose furniture no
  longer fails the build.
* R3-1 / R4-1 in the app: a cupboard door between two side walls of a front drawn untrimmed keeps door finder 1's width.
* R1-2: a sliding leaf parked in its pocket is answered by a door added beside it, across the doorway (heavy).
* R1-4: "Add a door here" on a thick wall with the hinge off its face answers its own card (heavy).
"""
from __future__ import annotations

import math
from pathlib import Path

import ezdxf
import pytest
from ezdxf import units

import kit
import rooms_kit
from test_o1_helpers import build_plan, door_settings, flags_by
from walkthrough_builder import oslock
from walkthrough_builder.build.detect import detect, exact_names
from walkthrough_builder.out import overlay as OV

LAYERS = {'A-WALL': 'wall', 'A-WALL-PATT': 'wall', 'A-DOOR': 'door', 'WALL[1]': 'wall', 'A-FLOR': 'other'}
_n = [0]


def _key() -> str:
    _n[0] += 1
    return f'{0x1000 + _n[0]:X}'


def L(lay, p, q, k=None) -> dict:
    return {'t': 'LINE', 'lay': lay, 'depth': 0, 'path': '', 'h': k, 'pts': [list(map(float, p)), list(map(float, q))],
            'closed': False, 'lt': 'BYLAYER', 'k': k or _key()}


def PL(lay, pts, closed=True, k=None) -> dict:
    return {'t': 'LWPOLYLINE', 'lay': lay, 'depth': 0, 'path': '', 'h': k, 'pts': [list(map(float, p)) for p in pts],
            'closed': closed, 'lt': 'BYLAYER', 'k': k or _key()}


def ARC(lay, c, r, a0, a1, k=None) -> dict:
    n = max(3, int(abs(a1 - a0) * math.pi / 180 * r / 0.01) + 1)
    pts = [[c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / (n - 1))),
            c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / (n - 1)))] for i in range(n)]
    return {'t': 'ARC', 'lay': lay, 'depth': 0, 'path': '', 'h': k, 'pts': pts, 'closed': False, 'lt': 'BYLAYER',
            'k': k or _key()}


def HATCH(lay, x0, y0, x1, y1, k=None) -> dict:
    return {'t': 'HATCH', 'lay': lay, 'depth': 0, 'path': '', 'h': k,
            'loops': [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]], 'solid': True, 'pattern': 'SOLID',
            'k': k or _key()}


def box_room(W=10.0, D=8.0, t=0.2) -> list[dict]:
    """The outer walls of a W x D plan, each a filled outline on A-WALL."""
    out = []
    for x0, y0, x1, y1 in ((0, 0, W, t), (0, D - t, W, D), (0, t, t, D - t), (W - t, t, W, D - t)):
        out += [PL('A-WALL', [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]), HATCH('A-WALL-PATT', x0, y0, x1, y1)]
    return out


def run(items, furniture=()) -> tuple[dict, list[dict]]:
    tmp = kit.RUN / 'or-fixes'
    tmp.mkdir(parents=True, exist_ok=True)
    res = detect('L1', 'Level 1', [dict(d) for d in items], 1.0, {k: 'Continuous' for k in LAYERS}, LAYERS, 'or', tmp,
                 lambda _m: None, finder='v2', furniture_layers=furniture)
    rep = {'doorSymbols': res['doorSymbols'], 'looseFurniture': res['looseFurniture'], 'detector': {}}
    return res, OV.door_flags('L1', rep)


# ------------------------------------------------------------------------------------- R1-1 / R4-2: lines across
def test_lines_across_are_the_doorways_own_pieces() -> None:
    arc = lambda: ARC('A-DOOR', (5.0, 3.0), 0.9, 0, 90, k='ARC1')   # noqa: E731  (no leaf: an info card)
    long_lines = box_room() + [L('A-WALL', (4.95, 0.2), (4.95, 7.8), k='P-W'), L('A-WALL', (5.05, 0.2), (5.05, 7.8), k='P-E'),
                               arc()]
    outline = box_room() + [PL('A-WALL', [(4.95, 0.2), (5.05, 0.2), (5.05, 7.8), (4.95, 7.8)], k='P-O'), arc()]
    pieces = box_room() + [arc()]
    for y0, y1, tag in ((0.2, 3.0, 'S'), (3.0, 3.9, 'X'), (3.9, 7.8, 'N')):
        pieces += [L('A-WALL', (4.95, y0), (4.95, y1), k=f'{tag}-W'), L('A-WALL', (5.05, y0), (5.05, y1), k=f'{tag}-E')]
    for name, items in (('two long lines', long_lines), ('one closed outline', outline)):
        res, flags = run(items)
        (row,) = res['doorSymbols']
        assert row['across'] == [], name
        (card,) = flags
        assert card['ref']['across'] == [] and 'lines across' not in card['detail'], name
        assert 'add a door here' in card['detail'], name      # what cuts only the doorway
    res, flags = run(pieces)
    assert res['doorSymbols'][0]['across'] == ['X-E', 'X-W'], 'the doorway\'s own pieces are offered'
    assert 'set aside the 2 lines across it' in flags[0]['detail']


# ------------------------------------------------------------------------------------------- R4-3: drawn twice
def test_a_symbol_drawn_twice_is_set_aside_whole() -> None:
    it = box_room()
    for y0, y1, tag in ((0.2, 3.0, 'S'), (3.0, 3.9, 'X'), (3.9, 7.8, 'N')):
        it += [L('A-WALL', (4.95, y0), (4.95, y1), k=f'{tag}-W'), L('A-WALL', (5.05, y0), (5.05, y1), k=f'{tag}-E')]
    it += [L('A-WALL', (4.95, 3.0), (4.95, 3.9), k='X-W-copy'), L('A-WALL', (5.05, 3.0), (5.05, 3.9), k='X-E-copy')]
    it += [ARC('A-DOOR', (5.0, 3.0), 0.9, 0, 90, k='ARC1'), ARC('A-DOOR', (5.0, 3.0), 0.9, 0, 90, k='ARC1-copy')]
    res, flags = run(it)
    (row,) = res['doorSymbols']
    assert row['keys'] == ['ARC1', 'ARC1-copy'] and row['across'] == ['X-E', 'X-E-copy', 'X-W', 'X-W-copy']
    assert flags[0]['ref']['keys'] == ['ARC1', 'ARC1-copy'] and 'set aside the 4 lines across it' in flags[0]['detail']
    not_door = [d for d in it if d['k'] not in set(row['keys'])]              # "Not a door", then Rebuild
    assert run(not_door)[0]['doorSymbols'] == [] and run(not_door)[1] == []
    across = [d for d in it if d['k'] not in set(row['across'])]              # "Set aside the 4 lines across it"
    res2, flags2 = run(across)
    assert [(r['kind'], r['a'], r['b']) for r in res2['records']] == [('door', [5.0, 3.0], [5.0, 3.9])] and flags2 == []


# -------------------------------------------------------------------------------------- R1-3 / R4-4: '[' in a name
def test_a_bracketed_wall_layer() -> None:
    assert exact_names({'wall': ['WALL[1]', 'A-WALL*X', 'A?B', 'A-WALL']}) == \
        {'wall': ['WALL[[]1]', 'A-WALL[*]X', 'A[?]B', 'A-WALL']}
    it = box_room() + [L('WALL[1]', (4.95, 0.2), (4.95, 3.0), k='B-W'), L('WALL[1]', (5.05, 0.2), (5.05, 3.0), k='B-E'),
                       HATCH('WALL[1]', 4.95, 0.2, 5.05, 3.0, k='B-F'), ARC('A-DOOR', (5.0, 3.0), 0.9, 0, 90, k='ARC2')]
    res, flags = run(it, furniture=('WALL[1]',))                 # before: BuildError detect_failed
    assert res['looseFurniture']['declared'] == ['WALL[1]'] and res['looseFurniture']['items'] == 0, 'anchored by its fill'
    # the layer reads as wall: the symbol hinged at its end stands at a wall (a card), not "in no wall" (the note)
    (row,) = res['doorSymbols']
    assert row['nearWall'] == 0.0 and [f['at'] is not None for f in flags] == [True]
    assert run(it)[0]['doorSymbols'][0]['nearWall'] == 0.0, 'undeclared too'


# ----------------------------------------------------------------------------------- R3-1 / R4-1 in the app
def test_a_cupboard_door_keeps_its_width() -> None:
    """A riser or cupboard door in a corridor wall drawn untrimmed, the front between the cupboard's side walls 1.0 m,
    a framed 0.8 m door with 0.1 m returns: door finder 2 read 1.2 m, wall to wall through both side walls (R4-1)."""
    t, x0, r, ret = 0.1, 2.0, 0.8, 0.10
    x1 = x0 + 2 * ret + r
    it = box_room()
    it += [L('A-WALL', (0.2, 3.0 - t), (9.8, 3.0 - t)),
           L('A-WALL', (0.2, 3.0), (x0 - t, 3.0)), L('A-WALL', (x0, 3.0), (x1, 3.0)), L('A-WALL', (x1 + t, 3.0), (9.8, 3.0)),
           L('A-WALL', (x0 - t, 3.0), (x0 - t, 4.0)), L('A-WALL', (x0, 3.0), (x0, 4.0)),
           L('A-WALL', (x1, 3.0), (x1, 4.0)), L('A-WALL', (x1 + t, 3.0), (x1 + t, 4.0)),
           L('A-WALL', (x0 - t, 4.0 + t), (x1 + t, 4.0 + t)), L('A-WALL', (x0, 4.0), (x1, 4.0))]
    h = (x0 + ret, 3.0 - t)
    it += [ARC('A-DOOR', h, r, -90, 0), L('A-DOOR', h, (h[0], h[1] - r)),
           L('A-DOOR', (x0 + ret, 3.0 - t), (x0 + ret, 3.0)), L('A-DOOR', (x0 + ret + r, 3.0 - t), (x0 + ret + r, 3.0))]
    res, _flags = run(it)
    assert [(rec['kind'], rec['width'], rec['a'], rec['b']) for rec in res['records']] == [('door', 0.8, [2.1, 2.95], [2.9, 2.95])]


# ------------------------------------------------------------------------- R1-2, R1-4: answered (whole builds)
DXF_LAYERS = {'0': 'other', 'A-WALL': 'wall', 'A-WALL-PATT': 'wall', 'A-DOOR': 'door', 'A-AREA-IDEN': 'room-name'}
COLOURS = {'A-WALL': 7, 'A-WALL-PATT': 8, 'A-DOOR': 2, 'A-AREA-IDEN': 7}
W, D, T = 10000, 8000, 200


class Plan:
    """A 10 x 8 m plan drawn with ezdxf (mm), as tools/doors/make-door-dxf.py draws its plans (R1's scenes)."""
    def __init__(self):
        doc = ezdxf.new('R2013', setup=False)
        doc.units = units.MM
        doc.header['$INSUNITS'] = 4
        doc.header['$MEASUREMENT'] = 1
        for layer, colour in COLOURS.items():
            doc.layers.add(layer, color=colour, linetype='Continuous')
        self.doc, self.msp = doc, doc.modelspace()
        for x0, y0, x1, y1 in ((0, 0, 7000, T), (7900, 0, W, T), (0, T, T, D - T), (W - T, T, W, D - T), (0, D - T, W, D)):
            self.wall(x0, y0, x1, y1)
        self.msp.add_arc((7000, 100), 900, 0, 90, dxfattribs={'layer': 'A-DOOR'})
        self.msp.add_line((7000, 100), (7000, 1000), dxfattribs={'layer': 'A-DOOR'})
        for name, at in (('WEST', (2500, 5000)), ('EAST', (7500, 5000))):
            t = self.msp.add_text(name, height=250, dxfattribs={'layer': 'A-AREA-IDEN'})
            t.set_placement(at)

    def wall(self, x0, y0, x1, y1, outline=True):
        pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        if outline:
            self.msp.add_lwpolyline(pts, close=True, dxfattribs={'layer': 'A-WALL'})
        h = self.msp.add_hatch(color=8, dxfattribs={'layer': 'A-WALL-PATT'})
        h.set_solid_fill(color=8)
        h.paths.add_polyline_path(pts, is_closed=True)


def scene_plan(name: str, out: Path) -> dict:
    P = Plan()
    x, t = 5000, 100
    if name == 'pocket':        # wall lines running on across the doorway (y 3.0 - 3.9) and the pocket; the leaf parked
        P.msp.add_line((x - t / 2, T), (x - t / 2, D - T), dxfattribs={'layer': 'A-WALL'})
        P.msp.add_line((x + t / 2, T), (x + t / 2, D - T), dxfattribs={'layer': 'A-WALL'})
        P.msp.add_lwpolyline([(x - 20, 3950), (x + 20, 3950), (x + 20, 4850), (x - 20, 4850)], close=True,
                             dxfattribs={'layer': 'A-DOOR'})
    elif name == 'thick-fill':  # a 0.45 m partition drawn through as one fill; the arc hinged 0.08 m off its east face
        P.wall(4775, T, 5225, D - T, outline=False)
        P.msp.add_arc((5305, 3000), 900, 0, 90, dxfattribs={'layer': 'A-DOOR'})
    out.mkdir(parents=True, exist_ok=True)
    f = out / f'{name}-L1.dxf'
    P.doc.saveas(f)
    src = rooms_kit.read_dxf(f, out / 'read')
    return {'name': f'OR {name}', 'variant': name, 'sources': [src], 'layers': dict(DXF_LAYERS), 'dir': str(out),
            'floors': [{'key': 'L1', 'name': 'Level 1', 'file': f.name, 'sha1': src['sha1'], 'level': 0.0, 'wallHeight': 3.0}]}


@pytest.fixture(scope='module')
def answered(tmp_path_factory) -> dict:
    """pocket and thick-fill built with door finder 2, then each again with the door staff add: across the pocket's
    doorway (R1-2), and "Add a door here" on the thick wall's card (its own span, R1-4)."""
    tmp = tmp_path_factory.mktemp('or-answered')
    out = {}
    with oslock.hold():
        for name in ('pocket', 'thick-fill'):
            plan = scene_plan(name, tmp / name / 'dxf')
            before = build_plan(plan, door_settings(plan), tmp / name / 'before')
            if name == 'pocket':
                add = {'floor': 'L1', 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'kind': 'door', 'head': None, 'sill': None}
            else:
                (card,) = [f for f in flags_by(before['flags'], 'door-symbol') if f.get('at')]
                add = {'floor': 'L1', 'a': card['ref']['a'], 'b': card['ref']['b'], 'kind': 'door', 'head': None, 'sill': None}
            s = door_settings(plan)
            s['fixes']['addedOpenings'] = [add]
            out[name] = {'before': before, 'after': build_plan(plan, s, tmp / name / 'after'), 'add': add}
    return out


@pytest.mark.heavy
def test_a_parked_leaf_is_answered_by_the_door_beside_it(answered) -> None:
    """R1-2: the leaf's span is its pocket; the door added across the doorway beside it answers the row."""
    before, after = answered['pocket']['before'], answered['pocket']['after']
    assert before['problems'] == after['problems'] == []
    (row,) = before['res']['report']['floors']['L1']['doorSymbols']
    assert row['kind'] == 'sliding leaf' and row['answered'] is False
    assert [f['title'] for f in flags_by(before['flags'], 'door-symbol')] == ['A sliding door got no opening']
    assert after['res']['report']['fixes']['addedOpenings'] == [{'fix': 0, 'matched': 'L1-A01'}]
    (row2,) = after['res']['report']['floors']['L1']['doorSymbols']
    assert row2['answered'] is True and not flags_by(after['flags'], 'door-symbol')


@pytest.mark.heavy
def test_add_a_door_here_answers_its_card_on_a_thick_wall(answered) -> None:
    """R1-4: the hinge 0.08 m off a 0.45 m wall's face: the door is moved onto the wall's centre line (0.305 m), and
    the card is answered by the door as staff drew it."""
    before, after, add = answered['thick-fill']['before'], answered['thick-fill']['after'], answered['thick-fill']['add']
    assert before['problems'] == after['problems'] == []
    assert add['a'] == [5.305, 3.0] and add['b'] == [5.305, 3.9]
    assert after['res']['report']['fixes']['addedOpenings'] == [{'fix': 0, 'matched': 'L1-A01'}]
    (o,) = [o for o in after['res']['model']['openings'] if o['id'] == 'L1-A01']
    (row,) = after['res']['report']['floors']['L1']['doorSymbols']
    assert row['answered'] is True and not flags_by(after['flags'], 'door-symbol')
