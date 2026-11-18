"""O1: door finder 2's floors rules in the wall network (docs/doors/DESIGN.md DR-3.6 FID-2, DR-3.8; DRA-17, DRA-19), on
floors made by hand (test_r1_helpers: no drawing, no door finder; milliseconds each).

* M4's swing test (build/doors.py `m4_swings`): an arc on a wall, column, glass, window or screen layer, r 0.28 - 2.0 m,
  sweep 20 - 125 degrees, with a straight line or thin rectangle from its centre (6 cm) to one of its ends (10 cm), as
  long as the radius within max(8 cm, 12 %).
* FID-2: a casement's two sashes drawn on the window layer outside a facade close two quarter circles that today's
  network floors; with door finder 2 the drawn strips leave out its swing items (X.floor_info swingItems), and M4's test
  decides for the lines staff set aside (never seen by the finder) and for every line when extras() failed. The first
  finder: as today.
* The stair note (DR-3.8): a stair's room (a place floored because it is mostly stair) with no door span, passage span
  or doorway closing within 5 cm is listed (`stairRoomsOpen`, the rows and the flag are bank.py's and the overlay's:
  test_o1_drawings.py::test_bank_stair_note, test_o1_overlay.py); with a door onto it, or with the first finder, not.
"""
from __future__ import annotations

import math

from shapely.geometry import Point

from test_r1_helpers import box, context, floor, line, room, run, span
from walkthrough_builder.build import doors as DR
from walkthrough_builder.build import network as NW


def arc(c, r, a0, a1, role='window', n=12, layer=None) -> dict:
    """An ARC item as the reader gives it: points along the arc about c from a0 to a1 degrees."""
    pts = [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
           for i in range(n + 1)]
    return line(role, pts, t='ARC', layer=layer)


# ------------------------------------------------------------------------------------------------- M4's swing test
def test_m4_swing_test() -> None:
    a = arc((0, 0), 0.9, 0, 90)
    leaf = line('window', [(0, 0), (0, 0.9)])
    assert DR.m4_swings([a, leaf]) == {id(a), id(leaf)}
    assert DR.m4_swings([a]) == set(), 'no leaf: no swing'
    rect = line('window', [(0.02, 0), (0.02, 0.9), (-0.02, 0.9), (-0.02, 0)], closed=True)
    assert DR.m4_swings([a, rect]) == {id(a), id(rect)}, 'a thin rectangle is a leaf'
    near = line('window', [(0.05, 0.01), (0.05, 0.88)])                          # 5 cm off the centre, 2 cm short
    assert DR.m4_swings([a, near]) == {id(a), id(near)}
    for bad in (line('window', [(0, 0), (0, 1.2)]),                                # too long (more than 12 % of r)
                line('window', [(0, 0.2), (0, 0.9)]),                              # not from the centre (6 cm)
                line('window', [(0, 0), (-0.6, 0.6)]),                             # to neither end (10 cm)
                line('window', [(0, 0), (0.45, 0.45), (0, 0.9)])):                 # not straight, not a thin rectangle
        assert DR.m4_swings([a, bad]) == set(), bad['pts']
    assert DR.m4_swings([arc((0, 0), 2.5, 0, 90), line('window', [(0, 0), (0, 2.5)])]) == set(), 'r over 2.0 m'
    assert DR.m4_swings([arc((0, 0), 0.2, 0, 90), line('window', [(0, 0), (0, 0.2)])]) == set(), 'r under 0.28 m'
    assert DR.m4_swings([arc((0, 0), 0.9, 0, 150), line('window', [(0, 0), (-0.78, 0.45)])]) == set(), 'sweep over 125'
    assert DR.m4_swings([arc((0, 0), 0.9, 0, 15), line('window', [(0, 0), (0.87, 0.23)])]) == set(), 'sweep under 20'
    door = arc((0, 0), 0.9, 0, 90, role='door', layer='A-DOOR')
    assert DR.m4_swings([door, line('door', [(0, 0), (0, 0.9)], layer='A-DOOR')]) == set(), 'a door-layer arc draws no strip'
    other = line('door', [(0, 0), (0, 0.9)], layer='A-DOOR')
    assert DR.m4_swings([a], [other]) == {id(a), id(other)}, 'its leaf may be among the other lines'
    dashed = dict(a, cont=False)
    assert DR.m4_swings([dashed, leaf]) == set(), 'a dashed arc draws no strip'


# ------------------------------------------------------------------------------------------------------- FID-2
def casement_floor() -> tuple[dict, list[dict]]:
    """A 10 x 8 m room with a 1.2 m window in its south wall (x 2.0 - 3.2) whose two casement sashes swing outward,
    arcs and leaves on the window layer (make-door-dxf.py casement, by hand) -> (the floor, the four sash items)."""
    walls = room(0, 0, 10, 8, gaps={'S': [(2.0, 3.2)]})
    sashes = [arc((2.0, 0.0), 0.6, 270, 360), line('window', [(2.0, 0.0), (2.0, -0.6)]),
              arc((3.2, 0.0), 0.6, 180, 270), line('window', [(3.2, 0.0), (3.2, -0.6)])]
    glazing = [line('window', [(2.0, 0.085), (3.2, 0.085)]), line('window', [(2.0, 0.115), (3.2, 0.115)])]
    fb = floor(walls=walls, spans=[span((2.0, 0.1), (3.2, 0.1), kind='window')], items=sashes + glazing)
    return fb, sashes


def fid2(case: str) -> dict:
    fb, sashes = casement_floor()
    X = context(options={'openings': 'v1' if case == 'v1' else 'v2'})
    if case == 'v2':
        X.floor_info['F1']['swingItems'] = {id(d) for d in sashes}
    elif case == 'v2-failed':
        X.floor_info['F1']['swingItems'] = None                               # extras() failed: M4's test for every line
    elif case == 'v2-aside':
        X.floor_info['F1']['swingItems'] = set()                              # the finder never saw them: set aside
        fb['items'] = [d for d in fb['items'] if not any(d is s for s in sashes)]
        X.floor_info['F1']['aside'] = sashes
    return run(fb, X)


def test_today_the_sashes_close_two_quarter_circles() -> None:
    r = fid2('v1')
    assert r['plate0'].contains(Point(2.2, -0.2)) and r['plate0'].contains(Point(3.0, -0.2))
    assert round(r['plate0'].area, 2) == 80.94


def test_door_finder_2_leaves_the_swing_items_out() -> None:
    for case in ('v2', 'v2-failed', 'v2-aside'):
        r = fid2(case)
        assert not r['plate0'].contains(Point(2.2, -0.2)) and not r['plate0'].contains(Point(3.0, -0.2)), case
        assert round(r['plate0'].area, 2) == 80.37, case
        assert r['plate0'].contains(Point(5, 4)), case


def test_the_skips_are_door_finder_2s_only() -> None:
    fb, sashes = casement_floor()
    X = context(options={'openings': 'v1'})
    X.floor_info['F1']['swingItems'] = {id(d) for d in sashes}               # ignored with the first finder
    assert NW.swing_skip(fb, NW.floor_info(X, 'F1'), X) is None
    assert len(NW.boundary_paths(fb['items'])) == len(NW.boundary_paths(fb['items'], None))
    X2 = context(options={'openings': 'v2'})
    X2.floor_info['F1']['swingItems'] = {id(sashes[0])}
    skip = NW.swing_skip(fb, NW.floor_info(X2, 'F1'), X2)
    assert skip == {id(sashes[0])}, 'the finder\'s own list, nothing more, when no line is set aside'
    assert len(NW.boundary_paths(fb['items'], skip)) == len(NW.boundary_paths(fb['items'])) - 1


# ----------------------------------------------------------------------------------------------- the stair note
def stair_floor(door: bool = False) -> dict:
    """A closed 10 x 8 m building and, outside its north facade, a pocket 3 m wide and 2.5 m deep between two wall stubs,
    open to the north, mostly stair (a stair's hull over it): floored as the stair's room. `door`: a door in the facade
    onto it (x 4.0 - 5.0)."""
    walls = room(0, 0, 10, 8, gaps={'N': [(4.0, 5.0)]} if door else None) + [box(2.8, 8.0, 3.0, 10.5), box(6.0, 8.0, 6.2, 10.5)]
    spans = [span((4.0, 7.9), (5.0, 7.9))] if door else []
    return floor(walls=walls, spans=spans, stairs=[{'hull': box(3.1, 8.05, 5.9, 10.4), 'flights': [], 'lines': []}])


def test_stair_room_note() -> None:
    """DR-3.8 at the network: the stair's room with no door onto it is listed with door finder 2 only."""
    for case, want in (('v1', None), ('v2', [4.09]), ('v2-door', [])):
        X = context(options={'openings': 'v1' if case == 'v1' else 'v2'})
        X.floor_info['F1']['swingItems'] = set()
        r = run(stair_floor(door=case == 'v2-door'), X)
        assert [d['why'] for d in r['report']['dropped']] == [NW.STAIR_ROOM_WHY], case     # floored as the stair's room
        more = r['net']['more']
        got = [round(g.area, 2) for g in more['stairRoomsOpen']] if 'stairRoomsOpen' in more else None
        assert got == want, case
    assert NW.STAIR_ROOM_OPEN == 'stair room'


def test_a_doorway_closing_counts_as_a_door() -> None:
    """A doorway closing within 5 cm of the stair's room is a way onto it (DR-3.8), as a door span is."""
    fb = stair_floor()
    X = context(options={'openings': 'v2'})
    X.floor_info['F1']['swingItems'] = set()
    r = run(fb, X)
    g = r['net']['more']['stairRoomsOpen'][0]
    more = dict(r['net']['more'], doorways=[{'kind': 'doorway', 'a': (4.0, 8.0), 'b': (5.0, 8.0), 'width': 1.0}])
    assert NW._door_near(g, fb, more) and not NW._door_near(g, fb, r['net']['more'])
