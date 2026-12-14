"""Step FV (docs/fv/FV-DESIGN.md FV-3.7, FVA-17; decisions docs/contract-issues/FV5.md part 2): the light fittings.

* The option: OLD_LIGHTS / NEW_LIGHTS, the settings' check, every new proposal reads the fittings.
* The reader (build/lights.py) on hand-made items: a block per fitting by its name, its size in its own turn; loose groups
  (a circle by its size, a strip, lines alone, a symbol too small, a group too wide split into its circles, dashed items
  skipped, other layers left alone, a light block inside another block).
* finish(): the model frame, the order, the ids, the kinds.
* A synthetic plan built with and without the option: the model gains `lights` and `lightKinds` and nothing else moves;
  every output passes the API's checks.
* Acceptance (WT_ACCEPTANCE=1, heavy): the Revit suite's loose lighting layer and the tower's Level 29 blocks, with the
  counts recorded as measured on 14 Dec 2026 (never tuned).
Written by the main session, 14 Dec 2026.
"""
from __future__ import annotations

import math
from pathlib import Path
from types import SimpleNamespace

import pytest

import kit
from test_u3_helpers import (fake_detector, plan_dxf, plan_records, plan_settings, read_plan, run_build,  # noqa: F401
                             source_ctx, write_and_check)
from walkthrough_builder import contracts
from walkthrough_builder import propose as P
from walkthrough_builder.build import lights as LT
from walkthrough_builder.build import settings as ST
from walkthrough_builder.build.errors import BuildError

LIGHT = 'E-LITE'


# ------------------------------------------------------------------------------------------------- hand-made items
def _item(t, pts, *, lay=LIGHT, h='h', depth=0, closed=False, lt='BYLAYER'):
    return {'t': t, 'lay': lay, 'depth': depth, 'path': '', 'h': h, 'k': h, 'pts': [list(p) for p in pts], 'closed': closed,
            'lt': lt}


def circle(cx, cy, r, *, t='CIRCLE', n=36, **kw):
    pts = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    if t == 'ELLIPSE':
        pts.append(pts[0])                                  # the reader leaves an ellipse open: its ends meet
    return _item(t, pts, closed=(t == 'CIRCLE'), **kw)


def line(a, b, **kw):
    return _item('LINE', [a, b], **kw)


def rect(x0, y0, x1, y1, **kw):
    return _item('LWPOLYLINE', [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], closed=True, **kw)


def insert(name, ins, rot=0.0, kids=(), *, lay=LIGHT, h='i', depth=0):
    head = {'t': 'INSERT', 'lay': lay, 'depth': depth, 'path': '', 'h': h, 'k': h, 'name': name, 'ins': list(ins), 'rot': rot,
            'sx': 1.0, 'sy': 1.0}
    return [head, *[{**k, 'depth': k['depth'] + depth + 1} for k in kids]]


def floor(items):
    return {'src': items, 'cfg': {'key': 'F1'}, 'layer_lt': {LIGHT: 'Continuous', 'E-LITE-DASH': 'DASHED'}}


def ctx(lights='read'):
    return SimpleNamespace(settings={'layers': {LIGHT: 'light', 'E-LITE-DASH': 'light', 'A-WALL': 'wall'}},
                           options={'lights': lights})


def drawing():
    """Thirteen things, left to right along y = 1 (metres)."""
    return [
        *insert('DOWNLIGHT_150', (1, 1), 0, [circle(1, 1, 0.075, lay='0')], h='D1'),               # a downlight block
        *insert('PENDANT-A', (3, 1), 90, [rect(2.9, 0.7, 3.1, 1.3, lay='0')], h='P1'),            # turned 90: 0.6 x 0.2 in its turn
        *insert('X-LAMP', (4, 1), -90, h='L1'),                                                   # draws nothing: 0.15 x 0.15
        circle(5, 1, 0.1, h='C2'), line((4.86, 1), (5.14, 1), h='C3'), line((5, 0.9), (5, 1.1), h='C4'),   # a loose downlight
        circle(7, 1, 0.3, h='C5'),                                                                # a ceiling light (0.6 m)
        rect(9, 1, 10.2, 1.1, h='S1'),                                                            # a strip, 1.2 x 0.1
        circle(11, 1, 0.1, lt='DASHED', h='W1'),                                                  # dashed: wiring
        line((12.8, 1), (13.2, 1), h='X1'), line((13, 0.8), (13, 1.2), h='X2'),                   # lines alone
        circle(15, 1, 0.025, t='ELLIPSE', h='E1'),                                                # a 5 cm symbol
        circle(17, 3, 0.075, h='R1'), circle(18.4, 3, 0.075, h='R2'), circle(19.8, 3, 0.075, h='R3'),
        line((17, 3), (19.8, 3), h='R4'),                                                         # a 2.95 m group: split
        circle(21, 1, 0.1, lay='A-WALL', h='Z1'),                                                 # not a light layer
        circle(22, 1, 0.1, lay='E-LITE-DASH', h='Z2'),                                            # dashed by its layer
        *insert('GROUP', (24, 1), 0, [*insert('SPOT 1', (24, 1), 0, [circle(24, 1, 0.04, lay=LIGHT)], h='G2')],
                lay='A-ANNO', h='G1'),                                                            # a light block in a block
    ]


# ------------------------------------------------------------------------------------------------- the option
def test_the_option_old_and_new() -> None:
    assert contracts.OLD_LIGHTS == {'lights': None} and contracts.NEW_LIGHTS == {'lights': 'read'}
    assert ST.OPTIONS['lights'] is None                                       # a missing key: today's build
    assert {k: P.OPTIONS[k] for k in contracts.NEW_LIGHTS} == contracts.NEW_LIGHTS   # every new proposal reads them
    base = {'layers': {}, 'floors': [], 'sources': [], 'project': {'name': 'x'}}
    for v in (None, 'read'):
        assert ST.coerce({**base, 'options': {'lights': v}})['options']['lights'] == v
    assert ST.coerce(base)['options']['lights'] is None
    with pytest.raises(BuildError, match='options.lights'):
        ST.coerce({**base, 'options': {'lights': 'yes'}})
    assert not LT.on(SimpleNamespace(options={'lights': None})) and LT.on(ctx())


@pytest.mark.parametrize('name, kind', [
    ('DOWNLIGHT_150', 'downlight'), ('DL-1', 'downlight'), ('Recessed downlight', 'downlight'), ('PENDANT-A', 'pendant'),
    ('CHANDELIER 3', 'chandelier'), ('LIGHTING_FLOOR LAMP_STANDUP_GEN - 100W - 120V-2492022-LEVEL 29', 'floor-lamp'),
    ('WALL_LIGHT', 'wall-light'), ('Sconce', 'wall-light'), ('LED STRIP 1200', 'strip'), ('LINEAR-2', 'strip'),
    ('LED', 'strip'), ('SPOT 1', 'spot'), ('X-LAMP', 'light'), ('LEDGE', 'light'), ('FLOOR', 'light'), ('', 'light'),
])
def test_a_block_s_kind_by_its_words(name: str, kind: str) -> None:
    assert LT.kind_of_block(name) == kind


# ------------------------------------------------------------------------------------------------- the reader
def test_the_reader_on_hand_made_items() -> None:
    fits, rep = LT.fittings_of(floor(drawing()), ctx())
    assert rep == {'inserts': 4, 'loose': 12, 'dashed': 2, 'groups': 6, 'notFittings': 2}
    got = {(f['kind'], round(f['x'], 3), round(f['y'], 3)): f for f in fits}
    assert sorted(got) == sorted([
        ('downlight', 1.0, 1.0), ('pendant', 3.0, 1.0), ('light', 4.0, 1.0), ('downlight', 5.0, 1.0),
        ('ceiling-light', 7.0, 1.0), ('strip', 9.6, 1.05), ('downlight', 17.0, 3.0), ('downlight', 18.4, 3.0),
        ('downlight', 19.8, 3.0), ('spot', 24.0, 1.0)])
    d = got[('downlight', 1.0, 1.0)]
    assert (round(d['w'], 3), round(d['d'], 3), d['rot'], d['block'], d['layer'], d['handle'], d['n']) == \
        (0.15, 0.15, 0.0, 'DOWNLIGHT_150', LIGHT, 'D1', 2)
    p = got[('pendant', 3.0, 1.0)]
    assert (round(p['w'], 3), round(p['d'], 3), p['rot']) == (0.6, 0.2, 90.0)            # measured in its own turn
    lamp = got[('light', 4.0, 1.0)]
    assert (lamp['w'], lamp['d'], lamp['rot'], lamp['n']) == (LT.DEFAULT_SIZE, LT.DEFAULT_SIZE, 270.0, 1)
    loose = got[('downlight', 5.0, 1.0)]
    assert (round(loose['w'], 3), round(loose['d'], 3), loose['block'], loose['handle'], loose['n']) == (0.28, 0.2, '', 'C2', 3)
    assert round(got[('ceiling-light', 7.0, 1.0)]['w'], 3) == 0.6
    s = got[('strip', 9.6, 1.05)]
    assert (round(s['w'], 3), round(s['d'], 3), s['rot'], s['handle']) == (1.2, 0.1, 0.0, 'S1')
    assert [got[('downlight', x, 3.0)]['n'] for x in (17.0, 18.4, 19.8)] == [1, 1, 1]
    spot = got[('spot', 24.0, 1.0)]
    assert (spot['block'], round(spot['w'], 3), spot['n']) == ('SPOT 1', 0.08, 2)


def test_no_light_layer_reads_nothing() -> None:
    X = SimpleNamespace(settings={'layers': {LIGHT: 'other'}}, options={'lights': 'read'})
    assert LT.fittings_of(floor(drawing()), X) == ([], {'inserts': 0, 'loose': 0, 'dashed': 0, 'groups': 0, 'notFittings': 0})


def test_finish_moves_orders_and_numbers_them() -> None:
    fits, _ = LT.fittings_of(floor(drawing()), ctx())
    more = [{**fits[0], 'floor': 'F0', 'x': 2.0}]
    lights, kinds = LT.finish(fits + more, ['F0', 'F1'], 1.0, 0.5)
    assert [f['id'] for f in lights] == [
        'F0-downlight-001', 'F1-downlight-001', 'F1-downlight-002', 'F1-downlight-003', 'F1-downlight-004',
        'F1-downlight-005', 'F1-ceiling-light-001', 'F1-pendant-001', 'F1-strip-001', 'F1-spot-001', 'F1-light-001']
    assert [(f['x'], f['y']) for f in lights[:3]] == [(1.0, 0.5), (0.0, 0.5), (4.0, 0.5)]   # the model frame, by x
    assert list(lights[0]) == ['id', 'floor', 'kind', 'x', 'y', 'w', 'd', 'rot', 'block', 'layer', 'handle', 'n']
    assert kinds == [
        {'key': 'downlight', 'label': 'Downlights', 'colour': '#fff1c8', 'mount': 'ceiling', 'z': 0, 'count': 6},
        {'key': 'ceiling-light', 'label': 'Ceiling lights', 'colour': '#ffe6a8', 'mount': 'ceiling', 'z': 0, 'count': 1},
        {'key': 'pendant', 'label': 'Pendants', 'colour': '#ffd98a', 'mount': 'ceiling', 'z': 600, 'count': 1},
        {'key': 'strip', 'label': 'Strip lights', 'colour': '#eaf4ff', 'mount': 'ceiling', 'z': 0, 'count': 1},
        {'key': 'spot', 'label': 'Spots', 'colour': '#fff6dc', 'mount': 'ceiling', 'z': 0, 'count': 1},
        {'key': 'light', 'label': 'Lights', 'colour': '#fff0c4', 'mount': 'ceiling', 'z': 0, 'count': 1}]
    assert all(f['w'] > 0 and f['d'] > 0 and 0 <= f['rot'] < 360 for f in lights)
    assert next(f for f in lights if f['kind'] == 'light')['rot'] == 270.0


# ------------------------------------------------------------------------------------------------- a synthetic build
SHA = 'a' * 40


def _lit_plan(path: Path) -> Path:
    """The U3 synthetic plan with a lighting layer: a pendant block over the lobby, a loose downlight (a circle and its
    cross), and a strip."""
    import ezdxf
    plan_dxf(path)
    doc = ezdxf.readfile(path)
    doc.layers.add(LIGHT)
    pend = doc.blocks.new('PENDANT 400')
    pend.add_circle((0, 0), 200)
    msp = doc.modelspace()
    msp.add_blockref('PENDANT 400', (3000, 3000), dxfattribs={'layer': LIGHT})
    msp.add_circle((7000, 2000), 75, dxfattribs={'layer': LIGHT})
    msp.add_line((6860, 2000), (7140, 2000), dxfattribs={'layer': LIGHT})
    msp.add_line((7000, 1900), (7000, 2100), dxfattribs={'layer': LIGHT})
    msp.add_lwpolyline([(1000, 5000), (2200, 5000), (2200, 5100), (1000, 5100)], close=True, dxfattribs={'layer': LIGHT})
    doc.saveas(path)
    return path


def test_a_plan_built_with_and_without_the_option(scratch: Path, fake_detector) -> None:  # noqa: F811
    rd = read_plan(_lit_plan(scratch / 'lit.dxf'), scratch / 'read')
    srcs = [source_ctx(SHA, 'lit.dxf', rd['items'], drawing=rd['drawing'], kind='dxf')]
    fake_detector({'F1': plan_records()})
    s = plan_settings([SHA])
    s['layers'][LIGHT] = 'light'
    off, _ = run_build(s, srcs, scratch / 'off')
    s_on = {**s, 'options': {**s['options'], 'lights': 'read'}}
    on, logs = run_build(s_on, srcs, scratch / 'on')
    m = on['model']
    assert 'lights' not in off['model'] and 'lightKinds' not in off['model']
    assert {k: v for k, v in m.items() if k not in ('lights', 'lightKinds')} == off['model']   # nothing else moves
    cx, cy = m['offset']
    assert [(f['id'], f['kind'], f['x'], f['y']) for f in m['lights']] == [
        ('F1-downlight-001', 'downlight', round(7.0 - cx, 3), round(2.0 - cy, 3)),
        ('F1-pendant-001', 'pendant', round(3.0 - cx, 3), round(3.0 - cy, 3)),
        ('F1-strip-001', 'strip', round(1.6 - cx, 3), round(5.05 - cy, 3))]
    assert [k['key'] for k in m['lightKinds']] == ['downlight', 'pendant', 'strip']
    assert any(line.startswith('F1: light fittings 3 (1 blocks;') for line in logs)
    _written, problems = write_and_check(on, s_on, srcs, scratch / 'out')
    assert problems == []


# ------------------------------------------------------------------------------------------------- acceptance
#: measured on 14 Dec 2026 (the reader as written, never tuned): the Revit suite's E-LITE-EQPM is all loose (223 items,
#: 20 dashed, 13 groups: 6 fittings, 7 groups no fitting); the tower's Level 29 holds 6 standing-lamp blocks, Level 30 none
MEASURED = {'suite-revit': {'L1': {'downlight': 4, 'ceiling-light': 2}},
            'tower': {'L29': {'floor-lamp': 6}, 'L30': {}}}


@pytest.mark.acceptance
@pytest.mark.heavy
@pytest.mark.parametrize('name', sorted(MEASURED))
def test_the_reference_drawings_give_their_measured_fittings(name: str, scratch: Path) -> None:
    from rooms_kit import ROOMS_BUILDS, rooms_settings, rooms_sources
    s = rooms_settings(name)
    s['options']['lights'] = 'read'
    srcs = rooms_sources(name, s, kit.REF)
    res, _ = run_build(s, srcs, scratch / 'build', ROOMS_BUILDS[name])
    m = res['model']
    got: dict[str, dict[str, int]] = {f['key']: {} for f in m['floors']}
    for f in m.get('lights') or []:
        got[f['floor']][f['kind']] = got[f['floor']].get(f['kind'], 0) + 1
    assert got == MEASURED[name]
    _written, problems = write_and_check(res, s, srcs, scratch / 'out', ROOMS_BUILDS[name])
    assert problems == []
