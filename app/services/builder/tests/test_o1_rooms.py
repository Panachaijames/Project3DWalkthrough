"""O1: K and L in the builder (docs/doors/DESIGN.md DR-3.4, DR-3.5; DRA-14, DRA-15).

* K (DRA-14): make-door-dxf.py terrace, built with each finder (the app's reader, the whole build). Its TERRACE is
  written 1.0 m from the room on a fenced terrace, its PATIO 1.0 m from the room in a nook staff answer "It is outdoors".
  Door finder 2: TERRACE is the terrace's label (no space, no flag), and once the nook is answered so is PATIO; the room
  keeps LIVING alone, with no room-names and no room-open flag. The first finder: as today (all three names go to the
  room, which PATIO names).
* L (DRA-15), on floors made by hand (test_r1_helpers): a room fix that carries `of` and was made on another file is
  checked; when it lands on something else it is held back, not applied, and its row says why (`moved`). Same file: not
  checked. No `of`: as today. An unnamed twin is told by its centre; other names count as moved; names room fixes give
  are left out on both sides; "Move it to" (`to`) only for the one room of the same names and a fitting area. The
  card's own buttons and the units are the web's and the API's (O3, O2).
"""
from __future__ import annotations

import pytest
from shapely.geometry import Point

from test_o1_helpers import build_plan, door_plan, door_settings, flags_by
from test_r1_helpers import box, context, floor, run, text
from walkthrough_builder import oslock
from walkthrough_builder.build import network as NW

OLD, NEW = 'a' * 40, 'b' * 40                    # the sha1 a fix was made on, and the floor's source after a re-upload


# ------------------------------------------------------------------------------------------------------ K (DRA-14)
@pytest.fixture(scope='module')
def terrace(tmp_path_factory) -> dict:
    """make-door-dxf.py terrace built three ways (the machine run lock held): the first finder, door finder 2, and door
    finder 2 with the nook answered "It is outdoors"."""
    tmp = tmp_path_factory.mktemp('o1-terrace')
    plan = door_plan('terrace', tmp / 'dxf')
    outdoors = {'floor': 'L1', 'at': [2.6, 9.5], 'name': None, 'slab': 'none', 'ceiling': 'auto'}
    out = {}
    with oslock.hold():
        for case, finder, fixes in (('v1', 'v1', []), ('v2', 'v2', []), ('v2-outdoors', 'v2', [outdoors]),
                                    ('v1-outdoors', 'v1', [outdoors])):
            s = door_settings(plan, finder)
            s['fixes']['rooms'] = list(fixes)
            out[case] = build_plan(plan, s, tmp / case)
    return out


def names_of(b: dict) -> tuple[list[str], list[str]]:
    """(the names of the floor's rooms, the names that stand in no room: labels)."""
    m = b['res']['model']
    return ([n for sp in m['spaces'] for n in sp['names']], [r['name'] for r in m['rooms'] if not r.get('space')])


def test_terrace_name_is_its_label(terrace) -> None:
    for case in terrace:
        assert terrace[case]['problems'] == [], case
    v1, v2, out = terrace['v1'], terrace['v2'], terrace['v2-outdoors']
    assert names_of(v1) == (['PATIO', 'TERRACE', 'LIVING'], [])                     # today: rule 4 takes both
    assert names_of(terrace['v1-outdoors']) == (['PATIO', 'TERRACE', 'LIVING'], []), 'K is door finder 2\'s'
    assert names_of(v2) == (['PATIO', 'LIVING'], ['TERRACE'])
    assert names_of(out) == (['LIVING'], ['TERRACE', 'PATIO'])
    sp = out['res']['model']['spaces']
    assert len(sp) == 1 and sp[0]['name'] == 'LIVING'
    assert not flags_by(out['flags'], 'room-names') and not flags_by(out['flags'], 'room-open')
    assert flags_by(v2['flags'], 'room-names')[0]['title'] == '2 names in one room'
    assert not flags_by(v2['flags'], 'room-open'), 'a label is not homeless'
    labels = {r['name']: r for r in out['res']['model']['rooms']}
    assert 'space' not in labels['TERRACE'] and 'space' not in labels['PATIO']        # where they are written
    ov_rooms = {r['name'] for r in out['overlay']['floors'][0]['rooms']}
    assert ov_rooms == {'LIVING', 'TERRACE', 'PATIO'}
    assert out['res']['report']['floors']['L1']['rooms']['open'] == []
    assert v2['res']['report']['floors']['L1']['slab']['plate'] == v1['res']['report']['floors']['L1']['slab']['plate']


# ------------------------------------------------------------------------------------------------------ L (DRA-15)
#: three rooms in a row, 3.6 m deep: A (x 0.2 - 4.9), B (x 5.1 - 11.9), C (x 12.1 - 16.8); A and C are twins
WALLS = [box(0, 0, 17, 0.2), box(0, 3.8, 17, 4), box(0, 0.2, 0.2, 3.8), box(16.8, 0.2, 17, 3.8), box(4.9, 0.2, 5.1, 3.8),
         box(11.9, 0.2, 12.1, 3.8)]
AT = {'A': (2.5, 2.0), 'B': (8.5, 2.0), 'C': (14.5, 2.0)}


def three_rooms(names: dict[str, str]) -> dict:
    return floor(walls=WALLS, items=[text(n, AT[r]) for r, n in names.items()])


def first_pass(names: dict, fixes: list, source: str = NEW, finder: str = 'v1') -> dict:
    """Pass 1 on the three rooms with these room fixes; the floor's source is `source`."""
    X = context(fixes={'rooms': fixes}, options={'openings': finder})
    X.floor_info['F1']['source'] = source
    if finder == 'v2':
        X.floor_info['F1']['swingItems'] = set()
    return run(three_rooms(names), X)


def memory(r0: dict, room: str, names: list[str], source: str = OLD) -> dict:
    """The `of` the web writes for the room at AT[room] of a build (its area, names, polygon centre, the source)."""
    sp = next(s for s in r0['net']['spaces'] if s['poly'].contains(Point(AT[room])))
    c = sp['poly'].centroid
    return {'area': round(sp['poly'].area, 1), 'names': names, 'c': [round(c.x, 3), round(c.y, 3)], 'source': source}


def room_at(r: dict, room: str) -> dict:
    return next(s for s in r['net']['spaces'] if s['poly'].contains(Point(AT[room])))


def rows(r: dict) -> list[dict]:
    return r['net']['more']['roomFixes']


@pytest.fixture(scope='module')
def before() -> dict:
    """The first file: A named BEDROOM 2, B named STORE, C unnamed (pass 1, no fix)."""
    return first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [], source=OLD)


def none_fix(at, of=None) -> dict:
    f = {'floor': 'F1', 'at': list(at), 'name': None, 'slab': 'none', 'ceiling': 'auto'}
    if of is not None:
        f['of'] = of
    return f


def test_same_source_not_checked(before) -> None:
    """A fix with `of` on the same file is applied as today, wherever it lands (staff's own edits never flag it)."""
    of = memory(before, 'A', ['BEDROOM 2'], source=NEW)
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [none_fix(AT['B'], of)], source=NEW)
    assert rows(r) == [{'fix': 0, 'matched': True}]
    assert not r['plate0'].contains(Point(AT['B'])), 'applied: B has no floor'


def test_moved_reupload_held_back(before) -> None:
    """A re-upload (another source) that moved 6 m: the point made for BEDROOM 2 now lands in STORE. Held back, not
    applied; its row names the areas, the names and the one room it was made for."""
    of = memory(before, 'A', ['BEDROOM 2'])
    fix = none_fix(AT['B'], of)
    fix['name'] = 'Guest room'
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [fix])
    (row,) = rows(r)
    assert row['fix'] == 0 and row['matched'] is True
    mv = row['moved']
    assert mv['area'] == [of['area'], round(room_at(r, 'B')['poly'].area, 1)]
    assert mv['names'] == [['BEDROOM 2'], ['STORE']] and mv['room'] == room_at(r, 'B')['id'] and mv['lands'] == 'room'
    assert set(mv['why']) == {'area', 'names', 'centre'} and mv['centre'] == pytest.approx(6.0, abs=0.15)
    assert mv['to'] == [round(c, 3) for c in room_at(r, 'A')['at']], 'Move it to: the one BEDROOM 2'
    assert r['plate0'].contains(Point(AT['B'])), 'not applied: B keeps its floor'
    assert r['net']['more']['staffNames'] == [], 'not applied: no name'
    no_memory = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [none_fix(AT['B'])])
    assert rows(no_memory) == [{'fix': 0, 'matched': True}] and not no_memory['plate0'].contains(Point(AT['B']))


def test_unnamed_twin_by_centre() -> None:
    """A and C have the same area and no name: only the centre tells them apart."""
    r0 = first_pass({}, [], source=OLD)
    of = memory(r0, 'A', [])
    r = first_pass({}, [none_fix(AT['C'], of)])
    (row,) = rows(r)
    assert row['moved']['why'] == ['centre'] and row['moved']['to'] is None
    assert row['moved']['names'] == [[], []]
    assert r['plate0'].contains(Point(AT['C']))
    same = first_pass({}, [none_fix(AT['A'], of)])                           # where it was made: applied
    assert rows(same) == [{'fix': 0, 'matched': True}] and not same['plate0'].contains(Point(AT['A']))


def test_names_differ(before) -> None:
    """The same room (area and centre) under another name counts as moved: the names are another set."""
    of = memory(before, 'B', ['LAUNDRY'])
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [none_fix(AT['B'], of)])
    (row,) = rows(r)
    assert row['moved']['why'] == ['names'] and row['moved']['to'] is None      # no room is named LAUNDRY
    case_only = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [none_fix(AT['B'], memory(before, 'B', ['  store\t']))])
    assert rows(case_only) == [{'fix': 0, 'matched': True}], 'the names rule: case and spaces fold'


def test_staff_names_ignored() -> None:
    """B has no drawn name; a room fix names it Bar, and the web's `of` carries Bar (the room's names in the overlay):
    the names room fixes give are left out on both sides."""
    r0 = first_pass({'A': 'BEDROOM 2'}, [], source=OLD)
    of = memory(r0, 'B', ['Bar'])
    named = {'floor': 'F1', 'at': list(AT['B']), 'name': 'Bar', 'slab': 'auto', 'ceiling': 'auto', 'of': of}
    r = first_pass({'A': 'BEDROOM 2'}, [named])
    assert rows(r) == [{'fix': 0, 'matched': True}]
    assert r['net']['more']['staffNames'] == [(room_at(r, 'B')['id'], 'Bar')]


def test_no_memory_as_today(before) -> None:
    """A fix without `of` (every fix saved before the round) is applied as today on a re-upload, unchecked."""
    fixes = [none_fix(AT['B']), {'floor': 'F1', 'at': [30.0, 30.0], 'name': None, 'slab': 'none', 'ceiling': 'auto'}]
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, fixes)
    assert rows(r) == [{'fix': 0, 'matched': True}, {'fix': 1, 'matched': False}]
    lost = dict(none_fix((30.0, 30.0), memory(before, 'A', ['BEDROOM 2'])))
    r2 = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [lost])
    assert rows(r2) == [{'fix': 0, 'matched': False}], 'landing on nothing: today\'s unmatched, not moved'


def test_move_to_unique_named_room(before) -> None:
    """`to` only for the one room of the same non-empty names and a fitting area: two BEDROOM 2 of fitting areas give
    none; an unnamed room gives none."""
    of = memory(before, 'A', ['BEDROOM 2'])
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE', 'C': 'BEDROOM 2'}, [none_fix(AT['B'], of)])
    assert rows(r)[0]['moved']['to'] is None, 'A and C are both BEDROOM 2 and fit'
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE', 'C': 'Bedroom  2'}, [none_fix(AT['B'], of)])
    assert rows(r)[0]['moved']['to'] is None, 'the same name by the names rule'
    r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE', 'C': 'BEDROOM 3'}, [none_fix(AT['B'], of)])
    assert rows(r)[0]['moved']['to'] == [round(c, 3) for c in room_at(r, 'A')['at']]
    r = first_pass({'B': 'BEDROOM 2', 'C': 'STORE'}, [none_fix(AT['C'], of)])      # the one BEDROOM 2 does not fit
    assert rows(r)[0]['moved']['to'] is None


def test_a_room_fix_that_lands_on_no_room() -> None:
    """`of` names a room, and the point now lands on plate in no room or a fenced face: moved (C2-3)."""
    r0 = first_pass({'A': 'BEDROOM 2'}, [], source=OLD)
    of = memory(r0, 'A', ['BEDROOM 2'])
    mv = NW._moved(of, 'plate', box(0, 0, 4.7, 3.6), [], set(), (0.0, 0.0))
    assert mv is not None and 'no room' in mv['why'] and mv['lands'] == 'plate' and mv['room'] is None
    unnamed = dict(of, names=[])
    assert NW._moved(unnamed, 'plate', room_at(r0, 'A')['poly'], [], set(), (0.0, 0.0)) is None


def test_l_runs_with_either_finder(before) -> None:
    of = memory(before, 'A', ['BEDROOM 2'])
    for finder in ('v1', 'v2'):
        r = first_pass({'A': 'BEDROOM 2', 'B': 'STORE'}, [none_fix(AT['B'], of)], finder=finder)
        assert 'moved' in rows(r)[0], finder
