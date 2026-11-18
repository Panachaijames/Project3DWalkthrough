"""O1: adding a door by hand in the builder (docs/doors/DESIGN.md DR-3.2.6, question 2; DRA-21).

make-door-dxf.py fill: a 0.9 m door symbol (an arc with no leaf) in a partition drawn through as one solid fill, which
neither finder reads. Staff add a door over the symbol (the card's "Add a door here", or Draw a line -> "a door"):
  * it is cut as L1-A01 on the partition's centre line (x 5.0 m, 0.1 m thick), the overlay's opening is `fixed`, its
    report row is matched, and the symbol's row is answered (no door-symbol card any more); the wall is open across it,
    so the two rooms are joined by the door;
  * its head is the fix's, else the builder's rule for any door; a window takes the fix's sill and head;
  * off any wall (no wall within 0.3 m) it is not built and raises fix-unmatched "An added opening finds no wall";
  * coerce keeps the list (DR-3.2.6, C2-10), and the first finder cuts it too (an added opening is a fix, not a rule of
    door finder 2).
Walk through it in the offline file is the browser's real arm (O4). The geometry of `wall_section` and `answered` is
also tested on shapes made by hand.
"""
from __future__ import annotations

import pytest
from shapely.geometry import LineString, Point, Polygon, box

from test_o1_helpers import build_plan, door_plan, door_settings, flags_by
from walkthrough_builder import oslock
from walkthrough_builder.build import doors as DR
from walkthrough_builder.build import settings as ST

AT_SYMBOL = {'floor': 'L1', 'a': [5.0, 3.0], 'b': [5.0, 3.9], 'kind': 'door', 'head': None, 'sill': None}
OFF_WALL = {'floor': 'L1', 'a': [7.0, 5.0], 'b': [7.9, 5.0], 'kind': 'door', 'head': None, 'sill': None}


@pytest.fixture(scope='module')
def fill(tmp_path_factory) -> dict:
    """make-door-dxf.py fill built four ways (the machine run lock held): door finder 2 alone; with the door added at
    the symbol and one added off any wall; with a 2.4 m head given; the first finder with the door added."""
    tmp = tmp_path_factory.mktemp('o1-added')
    plan = door_plan('fill', tmp / 'dxf')
    out = {'plan': plan}
    cases = (('v2', 'v2', []), ('v2-added', 'v2', [AT_SYMBOL, OFF_WALL]), ('v2-head', 'v2', [dict(AT_SYMBOL, head=2.4)]),
             ('v1-added', 'v1', [AT_SYMBOL]))
    with oslock.hold():
        for case, finder, added in cases:
            s = door_settings(plan, finder)
            if added:
                s['fixes']['addedOpenings'] = [dict(a) for a in added]
            out[case] = build_plan(plan, s, tmp / case)
    return out


def walls_cover(b: dict, p) -> bool:
    """Does a wall part of the model cover the sheet point p (the model frame is the sheet less toSheet)?"""
    t = b['res']['floors_frame']['L1']['toSheet']
    q = Point(p[0] - t[0], p[1] - t[1])
    return any(Polygon(x['o'], x.get('h') or []).covers(q) for x in b['res']['model']['parts']
               if x['floor'] == 'L1' and x['kind'] == 'wall')


def test_the_door_added_through_a_drawn_through_wall(fill) -> None:
    b = fill['v2-added']
    assert b['problems'] == []
    rep = b['res']['report']
    assert rep['fixes']['addedOpenings'] == [{'fix': 0, 'matched': 'L1-A01'}, {'fix': 1, 'matched': None}]
    o = next(o for o in b['res']['model']['openings'] if o['id'] == 'L1-A01')
    assert (o['kind'], o['width'], o['wallThickness'], o['subtype']) == ('door', 0.9, 0.1, 'added by hand')
    t = b['res']['floors_frame']['L1']['toSheet']
    assert (round(o['x'] + t[0], 3), round(o['y'] + t[1], 3)) == (5.0, 3.45), 'on the partition\'s centre line'
    ov = next(x for x in b['overlay']['floors'][0]['openings'] if x['id'] == 'L1-A01')
    assert ov['fixed'] is True and ov['kind'] == 'door' and ov['a'] == [5.0, 3.0] and ov['b'] == [5.0, 3.9]
    assert not next(x for x in b['overlay']['floors'][0]['openings'] if x['id'] == 'L1-001')['fixed']
    (row,) = rep['floors']['L1']['doorSymbols']
    assert row['answered'] is True and row['why'] == 'no-leaf'
    assert not flags_by(b['flags'], 'door-symbol'), 'the symbol is answered'
    assert not walls_cover(b, (5.0, 3.45)) and walls_cover(b, (5.0, 2.5)) and walls_cover(b, (5.0, 4.5))
    assert walls_cover(fill['v2'], (5.0, 3.45)), 'before: the fill stands across the doorway'
    assert len(b['res']['detector']['L1']) == 1, 'an added opening is no detector record'


def test_before_the_door_is_added(fill) -> None:
    b = fill['v2']
    assert 'addedOpenings' not in b['res']['report']['fixes']
    (card,) = flags_by(b['flags'], 'door-symbol')
    assert card['severity'] == 'info' and card['ref']['a'] == [5.0, 3.0] and card['ref']['b'] == [5.0, 3.9]
    assert 'add a door here' in card['detail'] and card['ref']['across'] == []


def test_off_any_wall_it_is_not_built(fill) -> None:
    b = fill['v2-added']
    assert [o['id'] for o in b['res']['model']['openings']] == ['L1-001', 'L1-A01']
    (f,) = flags_by(b['flags'], 'fix-unmatched')
    assert f['title'] == 'An added opening finds no wall' and f['severity'] == 'check'
    assert f['ref'] == {'fix': 1, 'a': [7.0, 5.0], 'b': [7.9, 5.0]} and f['floor'] == 'L1'


def test_its_head_and_the_builders_rule(fill) -> None:
    given = next(o for o in fill['v2-head']['res']['model']['openings'] if o['id'] == 'L1-A01')
    assert (given['head'], given['headFrom']) == (2.4, 'fix')
    rule = next(o for o in fill['v2-added']['res']['model']['openings'] if o['id'] == 'L1-A01')
    assert (rule['head'], rule['headFrom']) == (2.1, 'default'), 'no head given: the door rule (here the default)'
    assert fill['v2-head']['res']['report']['doorHeadsFrom']['L1-A01'] == 'fix'


def test_the_first_finder_cuts_it_too(fill) -> None:
    b = fill['v1-added']
    assert b['problems'] == [] and b['res']['report']['fixes']['addedOpenings'] == [{'fix': 0, 'matched': 'L1-A01'}]
    assert not walls_cover(b, (5.0, 3.45))
    assert 'doorSymbols' not in b['res']['report']['floors']['L1'], 'no row and no card with the first finder'
    assert next(x for x in b['overlay']['floors'][0]['openings'] if x['id'] == 'L1-A01')['fixed'] is True


def test_coerce_keeps_the_list() -> None:
    s = door_settings({'name': 'x', 'variant': 'fill', 'sources': [{'sha1': 'c' * 40, 'name': 'fill-L1.dxf'}],
                       'layers': {'A-WALL': 'wall'},
                       'floors': [{'key': 'L1', 'name': 'Level 1', 'file': 'fill-L1.dxf', 'level': 0.0, 'wallHeight': 3.0}]})
    s['fixes']['addedOpenings'] = [AT_SYMBOL, dict(OFF_WALL, kind='window', head=2.0, sill=0.9)]
    c = ST.coerce(s)['fixes']['addedOpenings']
    assert [x['kind'] for x in c] == ['door', 'window'] and c[1]['sill'] == 0.9 and c[0]['a'] == [5.0, 3.0]


# ---------------------------------------------------------------------------------------------- the geometry, by hand
def test_wall_section() -> None:
    """The section of the wall solid through the segment's middle, perpendicular, at most 0.6 m deep, within 0.3 m."""
    W = box(4.95, 0.0, 5.05, 8.0)                                            # a 0.1 m wall along x = 5.0
    off, t = DR.wall_section(W, (5.0, 3.0), (5.0, 3.9))
    assert round(off, 6) == 0.0 and round(t, 6) == 0.1
    off, t = DR.wall_section(W, (5.2, 3.0), (5.2, 3.9))                      # drawn 0.2 m beside it: moved onto it
    assert round(t, 6) == 0.1 and round(5.2 - off, 6) == 5.0, 'the left normal of a->b (up) points to -x'
    assert DR.wall_section(W, (5.4, 3.0), (5.4, 3.9)) is None, 'no wall within 0.3 m'
    assert DR.wall_section(box(4.0, 0.0, 6.0, 8.0), (5.0, 3.0), (5.0, 3.9)) is None, 'over 0.6 m deep: no wall section'
    assert DR.wall_section(W, (4.0, 3.0), (6.0, 3.0)) is None, 'drawn across the wall: its section runs along it'
    assert DR.wall_section(W, (5.0, 3.0), (5.0, 3.0)) is None


def test_added_records_and_answered() -> None:
    F = {'cfg': {'key': 'L1'}, 'shift': (1.0, 2.0), 'W': [box(5.95, 2.0, 6.05, 10.0)]}       # the wall at x 5.0 (sheet)
    ops, rows, segs = DR.added_records(F, [(3, AT_SYMBOL), (4, OFF_WALL), (5, dict(AT_SYMBOL, kind='window', sill=0.8))])
    assert rows == [{'fix': 3, 'matched': 'L1-A01'}, {'fix': 4, 'matched': None}, {'fix': 5, 'matched': 'L1-A03'}]
    assert [o['id'] for o in ops] == ['L1-A01', 'L1-A03'] and ops[1]['_sill'] == 0.8 and '_head' not in ops[0]
    assert ops[0]['a'] == pytest.approx([6.0, 5.0]) and ops[0]['b'] == pytest.approx([6.0, 5.9])    # the build frame
    assert ops[0]['wallThickness'] == 0.1 and ops[0]['kind'] == 'door' and ops[1]['kind'] == 'window'
    assert [c for q in segs[0] for c in q] == pytest.approx([5.0, 3.0, 5.0, 3.9])                  # the sheet frame
    span = {'span': [[5.0, 3.0], [5.0, 3.9]]}
    assert DR.answered(span, segs) and not DR.answered(span, [])
    assert DR.answered({'span': [[5.29, 3.0], [5.0, 3.9]]}, segs) and not DR.answered({'span': [[5.31, 3.0], [5.0, 3.9]]}, segs)
    assert not DR.answered({'span': None}, segs)
    assert LineString(segs[0]).length == pytest.approx(0.9)


def test_the_reports_have_the_typed_shape(fill) -> None:
    """O0: a door finder 2 report's floors walk as contracts.FloorReportDoors, its fixes as FixesReportDoors (the frozen
    test_contracts.py walks only the rooms milestone's keys); a first-finder one keeps the rooms milestone's shape."""
    from test_contracts import walk
    from walkthrough_builder import contracts
    rep = fill['v2-added']['res']['report']
    for key, fl in rep['floors'].items():
        assert {'doorSymbols', 'looseFurniture'} <= set(fl) and walk(fl, contracts.FloorReportDoors) == [], key
    assert walk(rep['fixes'], contracts.FixesReportDoors) == []
    v1 = fill['v1-added']['res']['report']
    for key, fl in v1['floors'].items():
        assert walk(fl, contracts.FloorUploadReportRooms) == [], key
    assert walk({k: v for k, v in v1['fixes'].items() if k != 'addedOpenings'}, contracts.FixesReportRooms) == []
