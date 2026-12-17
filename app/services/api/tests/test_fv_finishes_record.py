"""Step FV, work order M3b (docs/fv/FV-DESIGN.md FV-3.4 "The record", FV-3.6 "Light"; docs/contract-issues/M3b.md): the record's
`finishes` and `light` through the PUT, in the pattern of M2a's `looks` and `views` (test_fv_scene.py).

Pure: fv_scene.canonical_finishes / canonical_light (strict: every rule of the work order, one refusal each, every problem
collected, the first 20, 500 / 501 rooms, 1,000 / 1,001 faces), live_finishes / live_light (lenient: a finish deleted since is
kept), library.finishes.effective_lists (the library's lists, with the rule for an index saved before the finishes existed),
carry_scene with finishes and light. Through the API: absent keeps, an object replaces, an explicit null removes (for both
members, in the answer and in overrides.json), the answer, the version detail and the 412's details carry them, a finish key
is checked against the library as it stands now (the seeded finishes while no index exists; a finish deleted after saving
stays in the answer), the library is read only when finishes are sent as an object, a version without furniture takes a body
with only finishes or light, the carry into a new version, overrides.json's key order, and the bytes of a record and a PUT
that do not touch them."""
from __future__ import annotations

import copy
import json
import math
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES, make_client, read_json
from test_bx_piece_edits import add_version, new_store
from test_fv_carry import basement
from test_fv_scene import (BANK, BANK_V1, HEIGHTS, HEIGHTS_V1, LOOKS, err, overrides_path, put, refused, view, write_file)
from walkthrough_api import fv_scene, views as views_module
from walkthrough_api.errors import ApiError
from walkthrough_api.jsonio import dumps_pretty
from walkthrough_api.library import finishes as library_finishes
from walkthrough_api.models import HeightsUpdate
from walkthrough_api.store.base import LibraryIndexFile
from walkthrough_api.store.local import LocalStore

INF = float('inf')
KEYS = {'oak', 'walnut', 'white-tile', 'grey-tile', 'white-paint', 'marble'}      # the library's finishes, for the pure checks
SEEDED = [m['key'] for m in library_finishes.SEEDED_MATERIALS]
LIGHT = {'mode': 'day', 'north': 15.0, 'hour': 9.5, 'shadows': True}
MATERIALS = '/api/library/materials'
LIBRARY_FILE = 'library'


def room(i: int = 1, **more: Any) -> dict[str, Any]:
    """A room entry that passes on the bank (floors L1 and L2) against KEYS; `i` moves its point."""
    return {'floor': 'L1', 'at': [1.5 + i, -2.25], 'floorFinish': 'oak', **more}


def face(i: int = 1, **more: Any) -> dict[str, Any]:
    """A face entry that passes; `i` moves its point (`n` is the face's normal, a member)."""
    return {'floor': 'L1', 'at': [2.0, 0.003 * i], 'n': [0.0, 1.0], 'finish': 'white-tile', **more}


def finishes(rooms: list | None = None, faces: list | None = None, **more: Any) -> dict[str, Any]:
    out: dict[str, Any] = {'on': True, **more}
    if rooms is not None:
        out['rooms'] = rooms
    if faces is not None:
        out['faces'] = faces
    return out


FULL = finishes([room(1), room(2, wallFinish='white-paint', ceilingFinish='white-paint'), room(3, floor='L2')],
                [face(1), face(2, floor='L2', n=[1.0, 0.0], finish='walnut')])


@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def strict(bank: dict, value: Any) -> dict[str, Any] | None:
    return fv_scene.canonical_finishes(bank, value, KEYS)


# ---------------------------------------------------------------------------------------------------- finishes (pure)
def test_good_finishes_are_stored_as_sent_in_the_contracts_order(bank: dict) -> None:
    sent = {'faces': [{'finish': 'walnut', 'n': [0.0, -1.0], 'at': [2.5, 0.003], 'floor': 'L2'}],
            'rooms': [{'ceilingFinish': 'white-paint', 'wallFinish': 'white-tile', 'floorFinish': 'grey-tile',
                       'at': [10.123456789, -20.987654321], 'floor': 'L2'}], 'on': True}
    out = strict(bank, sent)
    assert out is not None and list(out) == ['on', 'rooms', 'faces']
    assert list(out['rooms'][0]) == ['floor', 'at', 'floorFinish', 'wallFinish', 'ceilingFinish']
    assert list(out['faces'][0]) == ['floor', 'at', 'n', 'finish']
    assert out['rooms'][0]['at'] == [10.123456789, -20.987654321] and out['faces'][0]['at'] == [2.5, 0.003]   # no rounding
    assert out == sent
    # `at` may come as a tuple (the pydantic model's): stored as a list
    out = strict(bank, finishes([{**room(), 'at': (1.0, 2.0)}], [{**face(), 'n': (0.0, 1.0)}]))
    assert out is not None and out['rooms'][0]['at'] == [1.0, 2.0] and out['faces'][0]['n'] == [0.0, 1.0]


def test_on_alone_is_good_and_rooms_and_faces_are_left_out_when_empty(bank: dict) -> None:
    assert strict(bank, {'on': True}) == {'on': True}
    out = strict(bank, {'on': True, 'rooms': [], 'faces': []})
    assert out == {'on': True} and list(out) == ['on']
    assert strict(bank, finishes([room()])) == {'on': True, 'rooms': [room()]}                  # no `faces` key at all
    assert strict(bank, finishes(faces=[face()])) == {'on': True, 'faces': [face()]}
    assert strict(bank, {'on': True, 'rooms': None, 'faces': None}) == {'on': True}
    assert strict(bank, None) is None                                                          # None in, None out


def test_an_optional_finish_that_is_absent_stays_absent_and_a_null_one_is_read_as_absent(bank: dict) -> None:
    [r] = strict(bank, finishes([{'floor': 'L1', 'at': [1, 2], 'wallFinish': 'oak', 'floorFinish': None,
                                  'ceilingFinish': None}]))['rooms']                            # type: ignore[index]
    assert r == {'floor': 'L1', 'at': [1, 2], 'wallFinish': 'oak'} and 'floorFinish' not in r
    assert 'null' not in json.dumps(strict(bank, FULL))


def test_a_room_named_twice_is_allowed_and_kept_in_order(bank: dict) -> None:
    twice = finishes([room(1, floorFinish='oak'), room(1, floorFinish='walnut'),
                      {'floor': 'L1', 'at': [2.5, -2.25], 'wallFinish': 'white-paint'}])
    out = strict(bank, twice)
    assert out is not None and [r.get('floorFinish') for r in out['rooms']] == ['oak', 'walnut', None]
    assert [r['at'] for r in out['rooms']] == [[2.5, -2.25]] * 3
    assert strict(bank, finishes(faces=[face(1), face(1, finish='walnut')]))['faces'][1]['finish'] == 'walnut'   # type: ignore[index]


@pytest.mark.parametrize('at', [[10_000_000, -10_000_000], [-10_000_000, 10_000_000], [0, 0], [0.001, -0.001], (1.0, 2.0)])
def test_the_edges_of_a_rooms_and_faces_point_that_pass(bank: dict, at: Any) -> None:
    assert strict(bank, finishes([room(at=at)], [face(at=at)])) is not None


@pytest.mark.parametrize('n', [[0.9, 0.0], [0.0, 0.9], [1.1, 0.0], [0.0, -1.1], [0.6, 0.8], [-1.0, 0.0], [1, 0], [0.707, 0.707]])
def test_the_edges_of_a_faces_normal_that_pass(bank: dict, n: Any) -> None:
    [f] = strict(bank, finishes(faces=[face(n=n)]))['faces']                                   # type: ignore[index]
    assert f['n'] == list(n)


@pytest.mark.parametrize('entry, sentence', [
    ({**room(), 'floor': 'L9'}, 'finishes.rooms[0].floor: not a floor of this version'),
    ({**room(), 'floor': ''}, 'finishes.rooms[0].floor: not a floor of this version'),
    ({**room(), 'floor': 7}, 'finishes.rooms[0].floor: not a floor of this version'),
    ({**room(), 'floor': None}, 'finishes.rooms[0].floor: not a floor of this version'),
    ({k: v for k, v in room().items() if k != 'floor'}, 'finishes.rooms[0].floor: not a floor of this version'),
    ({**room(), 'floor': 'l1'}, 'finishes.rooms[0].floor: not a floor of this version'),
    *[({**room(), 'at': at}, 'finishes.rooms[0].at: not two finite numbers (x and y within 10,000,000)') for at in (
        [1], [1, 2, 3], ['a', 2], [math.nan, 0], [0, INF], [0, -INF], [10_000_001, 0], [0, -10_000_001], [True, 0], None,
        'ab', {'x': 1}, [])],
    ({k: v for k, v in room().items() if k != 'floorFinish'}, 'finishes.rooms[0]: names no finish: leave the entry out'),
    ({'floor': 'L1', 'at': [1, 2], 'floorFinish': None, 'wallFinish': None}, 'finishes.rooms[0]: names no finish: leave the entry out'),
    ({**room(), 'floorFinish': 'nope'}, 'finishes.rooms[0].floorFinish: not a finish of the library'),
    ({**room(), 'floorFinish': ''}, 'finishes.rooms[0].floorFinish: not a finish of the library'),
    ({**room(), 'floorFinish': 5}, 'finishes.rooms[0].floorFinish: not a finish of the library'),
    ({**room(), 'floorFinish': 'OAK'}, 'finishes.rooms[0].floorFinish: not a finish of the library'),
    ({**room(), 'wallFinish': 'nope'}, 'finishes.rooms[0].wallFinish: not a finish of the library'),
    ({**room(), 'ceilingFinish': 'nope'}, 'finishes.rooms[0].ceilingFinish: not a finish of the library'),
    ({**room(), 'colour': 'red'}, 'finishes.rooms[0] (colour): not a member of a room entry'),
    ({**room(), 'finish': 'oak'}, 'finishes.rooms[0] (finish): not a member of a room entry'),
    ('x', 'finishes.rooms[0]: not an object'), (None, 'finishes.rooms[0]: not an object'), ([1, 2], 'finishes.rooms[0]: not an object'),
])
def test_each_rule_of_a_room_refuses_with_one_sentence(bank: dict, entry: Any, sentence: str) -> None:
    details = refused(fv_scene.canonical_finishes, bank, finishes([entry]), KEYS)
    assert details == {'problems': [sentence], 'count': 1}


@pytest.mark.parametrize('entry, sentence', [
    ({**face(), 'floor': 'L9'}, 'finishes.faces[0].floor: not a floor of this version'),
    ({**face(), 'at': [1]}, 'finishes.faces[0].at: not two finite numbers (x and y within 10,000,000)'),
    ({**face(), 'at': [math.nan, 1]}, 'finishes.faces[0].at: not two finite numbers (x and y within 10,000,000)'),
    ({**face(), 'at': [10_000_001, 1]}, 'finishes.faces[0].at: not two finite numbers (x and y within 10,000,000)'),
    *[({**face(), 'n': n}, 'finishes.faces[0].n: not two numbers with a length from 0.9 to 1.1') for n in (
        [0, 0], [0.5, 0], [0.89, 0], [0.0, 1.11], [0.8, 0.8], [math.nan, 1], [INF, 0], [1], [1, 0, 0], ['a', 1], [True, 0], None,
        'ab')],
    ({k: v for k, v in face().items() if k != 'n'}, 'finishes.faces[0].n: not two numbers with a length from 0.9 to 1.1'),
    ({**face(), 'finish': 'nope'}, 'finishes.faces[0].finish: not a finish of the library'),
    ({**face(), 'finish': None}, 'finishes.faces[0].finish: not a finish of the library'),
    ({**face(), 'finish': 5}, 'finishes.faces[0].finish: not a finish of the library'),
    ({k: v for k, v in face().items() if k != 'finish'}, 'finishes.faces[0].finish: not a finish of the library'),
    ({**face(), 'wallFinish': 'oak'}, 'finishes.faces[0] (wallFinish): not a member of a face entry'),
    ('x', 'finishes.faces[0]: not an object'),
])
def test_each_rule_of_a_face_refuses_with_one_sentence(bank: dict, entry: Any, sentence: str) -> None:
    assert refused(fv_scene.canonical_finishes, bank, finishes(faces=[entry]), KEYS) == {'problems': [sentence], 'count': 1}


@pytest.mark.parametrize('value, sentence', [
    ({'rooms': [room()]}, 'finishes.on: the value must be true'),
    ({'on': False}, 'finishes.on: the value must be true'),
    ({'on': None}, 'finishes.on: the value must be true'),
    ({'on': 1}, 'finishes.on: the value must be true'),
    ({'on': 'true'}, 'finishes.on: the value must be true'),
    ({}, 'finishes.on: the value must be true'),
    ({'on': True, 'rooms': {'a': 1}}, 'finishes.rooms: not a list'),
    ({'on': True, 'faces': 'x'}, 'finishes.faces: not a list'),
    ({'on': True, 'lights': 1}, 'finishes (lights): not a member of finishes'),
])
def test_each_rule_of_the_object_refuses(bank: dict, value: Any, sentence: str) -> None:
    details = refused(fv_scene.canonical_finishes, bank, value, KEYS)
    assert details['problems'] == [sentence] and details['count'] == 1
    assert refused(fv_scene.canonical_finishes, bank, ['on'], KEYS) == {'problems': ['finishes: not an object'], 'count': 1}
    assert refused(fv_scene.canonical_finishes, bank, 'x', KEYS)['count'] == 1


def test_500_rooms_and_1000_faces_pass_and_one_more_does_not(bank: dict) -> None:
    rooms = [room(n) for n in range(500)]
    faces = [face(n) for n in range(1000)]
    out = strict(bank, finishes(rooms, faces))
    assert out is not None and len(out['rooms']) == 500 and len(out['faces']) == 1000
    assert (fv_scene.MAX_ROOMS, fv_scene.MAX_FACES) == (500, 1000)
    assert refused(fv_scene.canonical_finishes, bank, finishes([*rooms, room(500)]), KEYS) == {
        'problems': ['finishes.rooms: more than 500 rooms (501)'], 'count': 1}
    assert refused(fv_scene.canonical_finishes, bank, finishes(faces=[*faces, face(1000)]), KEYS) == {
        'problems': ['finishes.faces: more than 1,000 faces (1,001)'], 'count': 1}


def test_every_problem_is_collected_and_the_position_counts_from_zero(bank: dict) -> None:
    value = finishes([room(0), room(1), room(2), room(3, floor='L9'), {**room(4), 'at': [1]}, {'floor': 'L1', 'at': [1, 1]}],
                     [face(0), {**face(1), 'finish': 'nope'}, {**face(2), 'n': [0, 0]}])
    details = refused(fv_scene.canonical_finishes, bank, value, KEYS)
    assert details['problems'] == [
        'finishes.rooms[3].floor: not a floor of this version',
        'finishes.rooms[4].at: not two finite numbers (x and y within 10,000,000)',
        'finishes.rooms[5]: names no finish: leave the entry out',
        'finishes.faces[1].finish: not a finish of the library',
        'finishes.faces[2].n: not two numbers with a length from 0.9 to 1.1']
    assert details['count'] == 5
    # a stray member, a bad `on` and a bad entry are all collected in one go
    details = refused(fv_scene.canonical_finishes, bank, {'on': False, 'lights': 1, 'rooms': [room(0, floor='L9')]}, KEYS)
    assert details['count'] == 3


def test_many_problems_are_the_first_twenty_with_the_count(bank: dict) -> None:
    with pytest.raises(ApiError) as caught:
        fv_scene.canonical_finishes(bank, finishes([room(n, floor='L9') for n in range(25)]), KEYS)
    e = caught.value
    assert e.status == 422 and e.code == 'invalid_furniture_edits'
    assert e.details['count'] == 25 and len(e.details['problems']) == 20 and e.message.endswith(' and 5 more')
    assert e.details['problems'][0].startswith('finishes.rooms[0].floor') and e.details['problems'][19].startswith('finishes.rooms[19]')
    assert fv_scene.MAX_PROBLEMS == 20


def test_an_entry_with_several_faults_names_each_member_once(bank: dict) -> None:
    details = refused(fv_scene.canonical_finishes, bank,
                      finishes([{'floor': 'L9', 'at': [1], 'floorFinish': 'nope', 'wallFinish': 'nope2', 'x': 1}]), KEYS)
    assert details['problems'] == ['finishes.rooms[0] (x): not a member of a room entry',
                                   'finishes.rooms[0].floor: not a floor of this version',
                                   'finishes.rooms[0].at: not two finite numbers (x and y within 10,000,000)',
                                   'finishes.rooms[0].floorFinish: not a finish of the library',
                                   'finishes.rooms[0].wallFinish: not a finish of the library']


def test_the_floors_are_the_versions_and_the_keys_are_the_libraries(bank: dict) -> None:
    only_l1 = copy.deepcopy(bank)
    only_l1['floors'] = only_l1['floors'][:1]
    refused(fv_scene.canonical_finishes, only_l1, finishes([room(floor='L2')]), KEYS)
    assert fv_scene.canonical_finishes(only_l1, finishes([room(floor='L1')]), KEYS) is not None
    refused(fv_scene.canonical_finishes, bank, finishes([room(floorFinish='oak')]), {'walnut'})
    assert fv_scene.canonical_finishes(bank, finishes([room(floorFinish='oak')]), ['oak']) is not None         # any collection


# ---------------------------------------------------------------------------------------------------- light (pure)
def test_a_good_light_is_stored_as_sent_in_the_contracts_order() -> None:
    sent = {'shadows': True, 'hour': 9.25, 'north': 359.99, 'mode': 'night'}
    out = fv_scene.canonical_light(sent)
    assert out == sent and list(out) == ['mode', 'north', 'hour', 'shadows']
    assert fv_scene.canonical_light({'mode': 'day', 'north': 0, 'hour': 12}) == {'mode': 'day', 'north': 0, 'hour': 12}   # as sent
    assert fv_scene.canonical_light({'mode': 'day', 'north': 0.0, 'hour': 6.0, 'shadows': None}) == {
        'mode': 'day', 'north': 0.0, 'hour': 6.0}                                   # a null `shadows` is read as absent
    assert fv_scene.canonical_light(None) is None


@pytest.mark.parametrize('member, value', [('north', 0), ('north', 0.0), ('north', 359.99), ('north', 359.999999), ('hour', 6),
                                           ('hour', 18), ('hour', 6.25), ('hour', 17.75), ('hour', 12.5), ('hour', 9.0),
                                           ('mode', 'day'), ('mode', 'night'), ('shadows', True)])
def test_the_edges_of_the_light_that_pass(member: str, value: Any) -> None:
    out = fv_scene.canonical_light({'mode': 'day', 'north': 90.0, 'hour': 12.0, member: value})
    assert out is not None and out[member] == value


@pytest.mark.parametrize('member, value, sentence', [
    *[('mode', v, 'light.mode: not one of day, night') for v in ('dusk', 'Day', 'NIGHT', '', 5, None, True)],
    *[('north', v, 'light.north: not a number from 0 up to 360 degrees') for v in (
        -0.001, -1, 360, 360.0, 400, math.nan, INF, -INF, '5', True, None)],
    *[('hour', v, 'light.hour: not a number from 6 to 18 in whole quarters of an hour') for v in (
        5.75, 5, 18.25, 19, 9.3, 9.26, 9.01, 6.1, math.nan, INF, '9', True, None)],
    *[('shadows', v, 'light.shadows: the value must be true (or left out)') for v in (False, 'yes', 1, 0, [])],
])
def test_each_rule_of_the_light_refuses_with_one_sentence(member: str, value: Any, sentence: str) -> None:
    details = refused(fv_scene.canonical_light, {'mode': 'day', 'north': 15.0, 'hour': 9.5, member: value})
    assert details == {'problems': [sentence], 'count': 1}


@pytest.mark.parametrize('missing', ['mode', 'north', 'hour'])
def test_a_missing_member_of_the_light_is_refused(missing: str) -> None:
    value = {k: v for k, v in LIGHT.items() if k != missing}
    details = refused(fv_scene.canonical_light, value)
    assert details['count'] == 1 and details['problems'][0].startswith(f'light.{missing}: ')


def test_the_light_collects_every_problem_and_refuses_the_shape() -> None:
    details = refused(fv_scene.canonical_light, {'mode': 'dusk', 'north': 400, 'hour': 5, 'shadows': False, 'sky': 'x'})
    assert details['count'] == 5 and details['problems'][0] == 'light (sky): not a member of the light'
    assert [p.split(':')[0] for p in details['problems'][1:]] == ['light.mode', 'light.north', 'light.hour', 'light.shadows']
    for odd in ('x', 7, [], [('mode', 'day')]):
        assert refused(fv_scene.canonical_light, odd) == {'problems': ['light: not an object'], 'count': 1}


# ---------------------------------------------------------------------------------------------------- the lenient readers
def test_live_finishes_is_lenient() -> None:
    for odd in (None, {}, [], 'x', 7, [('on', True)], {'on': False}, {'on': 1}, {'on': None}, {'rooms': [room()]},
                {'on': True, 'extra': 1}):
        assert fv_scene.live_finishes(odd) is None, odd
    assert fv_scene.live_finishes({'on': True}) == {'on': True}
    raw = {'on': True, 'rooms': [room(1), {'floor': 'L 1', 'at': [1, 2], 'floorFinish': 'oak'}, 'junk', None,
                                 {**room(2), 'at': [1]}, {'floor': 'L1', 'at': [1, 2]}, {**room(3), 'colour': 'red'},
                                 {**room(4), 'wallFinish': 'Not A Key'}, {**room(5), 'floorFinish': 5}, room(6, wallFinish=None)],
           'faces': [face(1), {**face(2), 'n': [0, 0]}, 'junk', {**face(3), 'finish': ''}, face(4)]}
    out = fv_scene.live_finishes(raw)
    assert out is not None and list(out) == ['on', 'rooms', 'faces']
    assert [r['at'][0] for r in out['rooms']] == [2.5, 7.5] and [f['at'][1] for f in out['faces']] == [face(1)['at'][1], face(4)['at'][1]]
    # rooms and faces that are not lists are none; empty lists leave the keys out
    assert fv_scene.live_finishes({'on': True, 'rooms': {'a': 1}, 'faces': 'x'}) == {'on': True}
    assert fv_scene.live_finishes({'on': True, 'rooms': [], 'faces': []}) == {'on': True}


def test_live_finishes_keeps_a_finish_the_library_no_longer_has_and_a_floor_the_version_lacks() -> None:
    """No library check and no model: a finish deleted since is kept (rule M10 shows the name rule's), and so is an entry
    whose floor key is of the right form but is not a floor of the version (the panel lists it)."""
    raw = {'on': True, 'rooms': [room(1, floorFinish='deleted-long-ago'), room(2, floor='L9')], 'faces': [face(1, finish='gone')]}
    assert fv_scene.live_finishes(raw) == raw


def test_live_finishes_keeps_the_first_500_rooms_and_1000_faces_that_pass() -> None:
    rooms = [room(n) if n % 2 else room(n, floor='') for n in range(1, 1501)]            # every other one is odd
    faces = [face(n) if n % 2 else {**face(n), 'n': [0, 0]} for n in range(1, 3001)]
    out = fv_scene.live_finishes({'on': True, 'rooms': rooms, 'faces': faces})
    assert out is not None and len(out['rooms']) == 500 and len(out['faces']) == 1000
    assert out['rooms'][0]['at'][0] == 2.5 and out['rooms'][-1]['at'][0] == 1.5 + 999       # the 500th that passes
    assert fv_scene.live_finishes({'on': True, 'rooms': [room(n) for n in range(600)]})['rooms'][-1] == room(499)   # type: ignore[index]


def test_live_light_is_none_unless_every_rule_holds() -> None:
    assert fv_scene.live_light(LIGHT) == LIGHT and list(fv_scene.live_light({'hour': 9, 'north': 1, 'mode': 'night'})) == [
        'mode', 'north', 'hour']
    for odd in (None, {}, [], 'x', 7, {**LIGHT, 'mode': 'dusk'}, {**LIGHT, 'north': 360}, {**LIGHT, 'north': -1},
                {**LIGHT, 'hour': 9.3}, {**LIGHT, 'hour': 5.75}, {**LIGHT, 'hour': 18.25}, {**LIGHT, 'shadows': False},
                {**LIGHT, 'sky': 1}, {'mode': 'day', 'north': 0}, {**LIGHT, 'north': math.nan}, {**LIGHT, 'hour': '9'}):
        assert fv_scene.live_light(odd) is None, odd
    assert fv_scene.live_light({**LIGHT, 'shadows': None}) == {'mode': 'day', 'north': 15.0, 'hour': 9.5}


# ---------------------------------------------------------------------------------------------------- the library's lists
def test_effective_lists_is_the_routes_rule() -> None:
    models, materials, rules = library_finishes.effective_lists(None)
    assert models == [] and [m['key'] for m in materials] == SEEDED and len(rules) == 7 and rules[-1]['words'] == []
    # copies: nothing a caller does reaches the seeded constants
    materials.append({'key': 'x'})
    materials[0]['name'] = 'changed'
    rules.clear()
    assert library_finishes.effective_lists(None)[1][0]['name'] == 'White paint' and len(library_finishes.SEEDED_MATERIALS) == 10
    assert len(library_finishes.effective_lists(None)[2]) == 7
    stamp = {'revision': 3, 'updated_at': '2026-12-14T00:00:00Z'}
    custom = [{'key': 'marble', 'name': 'Marble'}]
    rule = [{'words': [], 'floor': 'marble'}]
    saved = LibraryIndexFile(models=[{'key': 'm0'}], materials=custom, name_rules=rule, **stamp)
    assert library_finishes.effective_lists(saved) == ([{'key': 'm0'}], custom, rule)
    # an index saved before the finishes existed (no name rules): the seeded rules, and the seeded finishes when it has none
    before = LibraryIndexFile(models=[{'key': 'm0'}], materials=[], name_rules=[], **stamp)
    got = library_finishes.effective_lists(before)
    assert got[0] == [{'key': 'm0'}] and [m['key'] for m in got[1]] == SEEDED and len(got[2]) == 7
    before = LibraryIndexFile(models=[], materials=custom, name_rules=[], **stamp)
    got = library_finishes.effective_lists(before)
    assert got[1] == custom and len(got[2]) == 7                                       # its own finishes stay: none are added
    assert library_finishes.material_keys([*custom, 'odd', {'name': 'no key'}, {'key': 7}]) == ['marble']


# ---------------------------------------------------------------------------------------------------- the PUT: absent, object, null
def test_a_put_saves_finishes_and_light_and_every_reader_shows_them(client: TestClient, data_copy: Path,
                                                                    template_file: Path) -> None:
    r = put(client, finishes=FULL, light=LIGHT)
    assert r.status_code == 200, r.text[:600]
    body = r.json()
    assert body['revision'] == 1 and body['finishes'] == FULL and body['light'] == LIGHT
    assert list(body['finishes']) == ['on', 'rooms', 'faces'] and list(body['light']) == ['mode', 'north', 'hour', 'shadows']
    assert 'looks' not in body and 'views' not in body and body['heights'] == {} and body['pieceEdits'] == {}
    # every reader: GET, the version detail, a fresh API on the same files
    assert client.get(HEIGHTS).json() == body and client.get(BANK).json()['overrides'] == body
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).json() == body
    raw = overrides_path(data_copy).read_bytes()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'finishes', 'light', 'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert saved['finishes'] == FULL and saved['light'] == LIGHT and 'null' not in json.dumps(saved)
    assert list(saved['finishes']['rooms'][1]) == ['floor', 'at', 'floorFinish', 'wallFinish', 'ceilingFinish']


def test_finishes_alone_and_light_alone(client: TestClient, data_copy: Path) -> None:
    r = put(client, finishes={'on': True})
    assert r.status_code == 200 and r.json()['finishes'] == {'on': True} and 'light' not in r.json()
    assert read_json(overrides_path(data_copy))['finishes'] == {'on': True}
    r = put(client, light={'mode': 'night', 'north': 0.0, 'hour': 18.0})                  # finishes left out: kept
    assert r.json()['finishes'] == {'on': True} and r.json()['light'] == {'mode': 'night', 'north': 0.0, 'hour': 18.0}
    assert r.json()['revision'] == 2
    r = put(client, finishes=finishes([room()]))                                          # a value replaces the whole member
    assert r.json()['finishes'] == finishes([room()]) and r.json()['light']['mode'] == 'night'
    r = put(client, finishes=finishes([], []))                                            # on, no entries: the entries are gone
    assert r.json()['finishes'] == {'on': True}
    assert read_json(overrides_path(data_copy))['finishes'] == {'on': True}


def test_absent_keeps_an_object_replaces_and_null_removes(client: TestClient, data_copy: Path) -> None:
    assert put(client, finishes=FULL, light=LIGHT, looks=LOOKS, views=[view()]).status_code == 200
    # absent: a heights-only save, a record save, a choices save, a looks save and a views save keep both
    for body in ({'heights': {'table': 600}}, {'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}}},
                 {'heights': {}, 'modelChoices': {'kinds': {'seat': 'box'}}}, {'heights': {}, 'looks': {'walls': '#112233'}},
                 {'heights': {}, 'views': [view(2)]}):
        r = client.put(HEIGHTS, json=body)
        assert r.status_code == 200 and r.json()['finishes'] == FULL and r.json()['light'] == LIGHT, body
        saved = read_json(overrides_path(data_copy))
        assert saved['finishes'] == FULL and saved['light'] == LIGHT, body
    # an object replaces: the whole member, not a merge
    r = put(client, finishes=finishes([room(9)]), light={'mode': 'day', 'north': 90.0, 'hour': 6.0})
    assert r.json()['finishes'] == finishes([room(9)]) and r.json()['light'] == {'mode': 'day', 'north': 90.0, 'hour': 6.0}
    assert 'faces' not in r.json()['finishes'] and 'shadows' not in r.json()['light']
    # explicit null removes finishes, and only finishes
    r = client.put(HEIGHTS, json={'heights': {}, 'finishes': None})
    assert r.status_code == 200 and 'finishes' not in r.json() and r.json()['light']['north'] == 90.0
    saved = read_json(overrides_path(data_copy))
    assert 'finishes' not in saved and saved['light']['north'] == 90.0 and 'null' not in json.dumps(saved)
    assert 'finishes' not in client.get(BANK).json()['overrides'] and 'finishes' not in client.get(HEIGHTS).json()
    # explicit null removes the light, and only the light
    assert put(client, finishes=FULL).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'light': None})
    assert r.status_code == 200 and 'light' not in r.json() and r.json()['finishes'] == FULL
    saved = read_json(overrides_path(data_copy))
    assert 'light' not in saved and saved['finishes'] == FULL and saved['looks'] == {'walls': '#112233'}
    # both in one body; and a null of what is not saved is still a good save
    r = client.put(HEIGHTS, json={'heights': {}, 'finishes': None, 'light': None})
    assert r.status_code == 200 and 'finishes' not in r.json() and 'light' not in r.json()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'pieceEdits', 'modelChoices', 'looks', 'views', 'revision', 'updatedAt']
    assert client.put(HEIGHTS, json={'heights': {}, 'finishes': None, 'light': None}).status_code == 200


def test_the_null_is_in_the_models_fields_set_and_left_out_is_not() -> None:
    sent = HeightsUpdate.model_validate({'heights': {}, 'finishes': None, 'light': None})
    assert {'finishes', 'light'} <= sent.model_fields_set and sent.finishes is None and sent.light is None
    left_out = HeightsUpdate.model_validate({'heights': {}, 'looks': {}})
    assert not {'finishes', 'light'} & left_out.model_fields_set and left_out.finishes is None


def test_the_lightKindEdits_of_a_hand_written_file_stay_when_finishes_and_light_are_removed(client: TestClient,
                                                                                            data_copy: Path) -> None:
    write_file(data_copy, finishes={'on': True}, light=LIGHT, lightKindEdits={'downlight': {'z': 100.0}})
    r = client.put(HEIGHTS, json={'heights': {}, 'finishes': None, 'light': None})
    assert r.status_code == 200 and 'finishes' not in r.json() and 'light' not in r.json()
    saved = read_json(overrides_path(data_copy))
    assert saved['lightKindEdits'] == {'downlight': {'z': 100.0}} and 'finishes' not in saved and 'light' not in saved


def test_a_refused_put_leaves_the_saved_file_untouched(client: TestClient, data_copy: Path) -> None:
    assert put(client, finishes=FULL, light=LIGHT).status_code == 200
    before = overrides_path(data_copy).read_bytes()
    bad = [
        {'finishes': finishes([room(floor='L9')])},
        {'finishes': finishes([room(floorFinish='nope')])},
        {'finishes': finishes([{'floor': 'L1', 'at': [1, 2]}])},
        {'finishes': finishes(faces=[face(n=[0.0, 0.0])])},
        {'finishes': finishes([room(at=[10_000_001, 0])])},
        {'finishes': finishes([room(n) for n in range(501)])},
        {'finishes': finishes(faces=[face(n) for n in range(1001)])},
        {'light': {'mode': 'day', 'north': 360.0, 'hour': 9.5}},
        {'light': {'mode': 'day', 'north': 15.0, 'hour': 9.3}},
        {'light': {'mode': 'day', 'north': 15.0, 'hour': 5.75}},
        {'light': {'mode': 'day', 'north': 15.0, 'hour': 18.25}},
        {'light': {'mode': 'day', 'north': -1.0, 'hour': 9.5}},
        {'finishes': FULL, 'light': {'mode': 'day', 'north': 400.0, 'hour': 9.5}, 'heights': {'table': 600}},   # nothing is saved
    ]
    for body in bad:
        r = client.put(HEIGHTS, json={'heights': {}, **body})
        e = err(r, 422, 'invalid_furniture_edits')
        assert e['details']['count'] >= 1 and 1 <= len(e['details']['problems']) <= 20, body
        assert overrides_path(data_copy).read_bytes() == before, body
    assert client.get(HEIGHTS).json()['revision'] == 1
    # the sentences, by their text
    e = err(put(client, finishes=finishes([room(1), room(2, floor='L9')])), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['finishes.rooms[1].floor: not a floor of this version'], 'count': 1}
    e = err(put(client, light={'mode': 'day', 'north': 400.0, 'hour': 9.5}), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['light.north: not a number from 0 up to 360 degrees'], 'count': 1}
    assert e['message'].startswith('the light values do not pass: ')


def test_the_checks_come_one_after_the_other_looks_views_finishes_light(client: TestClient) -> None:
    both = {'looks': {'walls': 'x'}, 'views': [view(1, floor='L9')], 'finishes': finishes([room(floor='L9')]),
            'light': {'mode': 'day', 'north': 400.0, 'hour': 6.0}}
    assert err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0].startswith('looks.walls')
    del both['looks']
    assert err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0].startswith('views[0]')
    del both['views']
    assert err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0].startswith('finishes.rooms[0]')
    del both['finishes']
    assert 'light.north' in err(put(client, **both), 422, 'invalid_furniture_edits')['details']['problems'][0]


def test_the_record_is_checked_before_finishes_and_light(client: TestClient) -> None:
    r = put(client, finishes=finishes([room(floor='L9')]), light={'mode': 'day', 'north': 400.0, 'hour': 6.0},
            pieceEdits={'L1-seat-004': {'kind': 'no-such-kind'}}, kindEdits={}, addedKinds=[], addedBoxes=[], lastAdded={},
            maxScenes={})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 1 and 'pieceEdits' in e['details']['problems'][0]


def test_pydantic_refuses_what_the_contract_does_not_have(client: TestClient) -> None:
    for bad in ({'finishes': {}}, {'finishes': {'on': False}}, {'finishes': {'on': 'yes'}}, {'finishes': []},
                {'finishes': {'on': True, 'rooms': [{'floor': 'L1', 'at': [1]}]}},
                {'finishes': {'on': True, 'rooms': [{'floor': 'L1', 'at': [1, 2], 'floorFinish': 5}]}},
                {'finishes': {'on': True, 'rooms': [{'floor': 'L1', 'at': [1, 2], 'floorFinish': 'oak', 'colour': 'x'}]}},
                {'finishes': {'on': True, 'faces': [{'floor': 'L1', 'at': [1, 2], 'finish': 'oak'}]}},
                {'finishes': {'on': True, 'extra': 1}},
                {'light': {}}, {'light': {'mode': 'dusk', 'north': 0.0, 'hour': 6.0}},
                {'light': {'mode': 'day', 'north': '5', 'hour': 6.0}}, {'light': {'mode': 'day', 'north': 5.0}},
                {'light': {'mode': 'day', 'north': 5.0, 'hour': 6.0, 'shadows': False}},
                {'light': {'mode': 'day', 'north': 5.0, 'hour': 6.0, 'sky': 1}}, {'light': 'day'}):
        r = put(client, **bad)
        assert r.status_code == 422 and 'detail' in r.json() and 'error' not in r.json(), (bad, r.text[:300])


def test_a_number_that_is_not_finite_is_refused(client: TestClient, data_copy: Path) -> None:
    """Python's JSON takes NaN and Infinity (pydantic's floats too): the checks refuse them."""
    def raw_put(body: dict, old: str, new: str) -> Any:
        raw = json.dumps({'heights': {}, **body}).replace(old, new)
        assert new in raw
        return client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'})

    for bad in ('NaN', 'Infinity', '-Infinity'):
        e = err(raw_put({'light': LIGHT}, '"north": 15.0', f'"north": {bad}'), 422, 'invalid_furniture_edits')
        assert e['details']['problems'] == ['light.north: not a number from 0 up to 360 degrees']
        e = err(raw_put({'light': LIGHT}, '"hour": 9.5', f'"hour": {bad}'), 422, 'invalid_furniture_edits')
        assert e['details']['problems'] == ['light.hour: not a number from 6 to 18 in whole quarters of an hour']
        e = err(raw_put({'finishes': finishes([room(at=[1.5, 2.5])])}, '"at": [1.5, 2.5]', f'"at": [1.5, {bad}]'), 422,
                'invalid_furniture_edits')
        assert e['details']['problems'] == ['finishes.rooms[0].at: not two finite numbers (x and y within 10,000,000)']
        e = err(raw_put({'finishes': finishes(faces=[face(n=[0.0, 1.0])])}, '"n": [0.0, 1.0]', f'"n": [0.0, {bad}]'), 422,
                'invalid_furniture_edits')
        assert e['details']['problems'] == ['finishes.faces[0].n: not two numbers with a length from 0.9 to 1.1']
    assert not overrides_path(data_copy).exists()


def test_500_rooms_and_1000_faces_through_the_put(client: TestClient, data_copy: Path) -> None:
    rooms = [room(n, floor='L2' if n % 2 else 'L1') for n in range(500)]
    faces = [face(n) for n in range(1000)]
    r = put(client, finishes=finishes(rooms, faces))
    assert r.status_code == 200, r.text[:300]
    assert len(r.json()['finishes']['rooms']) == 500 and len(r.json()['finishes']['faces']) == 1000
    assert len(read_json(overrides_path(data_copy))['finishes']['faces']) == 1000
    assert client.get(HEIGHTS).json()['finishes']['rooms'][1]['floor'] == 'L2'
    e = err(put(client, finishes=finishes([*rooms, room(500)], faces)), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['finishes.rooms: more than 500 rooms (501)'], 'count': 1}
    e = err(put(client, finishes=finishes(rooms, [*faces, face(1000)])), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['finishes.faces: more than 1,000 faces (1,001)'], 'count': 1}
    assert len(client.get(HEIGHTS).json()['finishes']['rooms']) == 500                 # the refused saves changed nothing


def test_a_room_named_twice_is_saved_twice(client: TestClient) -> None:
    r = put(client, finishes=finishes([room(1, floorFinish='oak'), room(1, floorFinish='walnut')]))
    assert r.status_code == 200 and [e['floorFinish'] for e in r.json()['finishes']['rooms']] == ['oak', 'walnut']


# ---------------------------------------------------------------------------------------------------- the library's keys
def test_the_seeded_finishes_pass_while_no_library_exists_and_nothing_is_written(client: TestClient, data_copy: Path) -> None:
    assert not (data_copy / LIBRARY_FILE).exists()
    rooms = [room(n, floorFinish=key) for n, key in enumerate(SEEDED)]
    r = put(client, finishes=finishes(rooms, [face(n, finish=key) for n, key in enumerate(SEEDED)]))
    assert r.status_code == 200 and len(r.json()['finishes']['rooms']) == 10
    e = err(put(client, finishes=finishes([room(floorFinish='marble')])), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[0].floorFinish: not a finish of the library']
    assert not (data_copy / LIBRARY_FILE).exists()                                     # a read writes nothing


def test_a_finish_made_in_the_library_passes_and_one_deleted_after_saving_stays_in_the_answer(
        client: TestClient, data_copy: Path, template_file: Path) -> None:
    made = client.post(MATERIALS, json={'name': 'Marble', 'colour': '#d8d8d8', 'roughness': 0.4})
    assert made.status_code == 201 and made.json()['material']['key'] == 'marble'
    r = put(client, finishes=finishes([room(1, floorFinish='marble', wallFinish='oak')], [face(1, finish='marble')]))
    assert r.status_code == 200 and r.json()['finishes']['rooms'][0]['floorFinish'] == 'marble'
    revision = r.json()['revision']
    gone = client.delete(f'{MATERIALS}/marble')
    assert gone.status_code == 200
    # the answer is lenient: the deleted finish stays (the viewer shows the name rule's: rule M10), and so do the 412's details
    for body in (client.get(HEIGHTS).json(), client.get(BANK).json()['overrides']):
        assert body['finishes']['rooms'][0]['floorFinish'] == 'marble' and body['finishes']['faces'][0]['finish'] == 'marble'
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['finishes']['rooms'][0]['floorFinish'] == 'marble'
    # a save that does not send finishes keeps them and succeeds; the file is untouched in the member
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})
    assert r.status_code == 200 and r.json()['finishes']['rooms'][0]['floorFinish'] == 'marble'
    assert read_json(overrides_path(data_copy))['finishes']['faces'][0]['finish'] == 'marble'
    # the strict check is against the library as it stands now AND the keys the version's saved finishes already name (FVR,
    # R1-3, changed from 'sending it again is refused': that blocked every scene save of the version): sending it again is
    # accepted, in a room and in a face; a key the saved record never had is still refused (test_fvr_finishes.py)
    assert put(client, finishes=finishes(faces=[face(1, finish='marble')])).status_code == 200
    assert put(client, finishes=finishes([room(1, floorFinish='marble')])).status_code == 200
    e = err(put(client, finishes=finishes([room(1, floorFinish='teak')])), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[0].floorFinish: not a finish of the library']
    assert client.get(HEIGHTS).json()['revision'] == revision + 3                        # the 200s saved, the 422 changed nothing
    # a fresh API reads the same
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).json()['finishes']['rooms'][0]['floorFinish'] == 'marble'


def test_an_index_saved_before_the_finishes_existed_takes_the_seeded_finishes(client: TestClient, data_copy: Path) -> None:
    """The routes' rule (library/finishes.py effective_lists): an index with no name rules is the code of 11 Dec's: the
    seeded rules, and the seeded finishes when it has none."""
    LocalStore(data_copy).write_library([], [], [])
    assert (data_copy / LIBRARY_FILE / 'index.json').is_file()
    assert put(client, finishes=finishes([room(floorFinish='oak')])).status_code == 200
    err(put(client, finishes=finishes([room(floorFinish='marble')])), 422, 'invalid_furniture_edits')
    # an index with finishes of its own and no rules keeps its own: the seeded ones are not added
    marble = {'key': 'marble', 'name': 'Marble', 'colour': '#d8d8d8', 'roughness': 0.4, 'added': 'x', 'updated': 'x'}
    LocalStore(data_copy).write_library([], [marble], [])
    assert put(client, finishes=finishes([room(floorFinish='marble')])).status_code == 200
    e = err(put(client, finishes=finishes([room(floorFinish='oak')])), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[0].floorFinish: not a finish of the library']
    # an index with rules and the finishes it holds
    rule = [{'words': [], 'floor': 'marble', 'walls': 'marble', 'ceiling': 'marble'}]
    LocalStore(data_copy).write_library([], [marble, {**marble, 'key': 'basalt'}], rule)
    assert put(client, finishes=finishes([room(floorFinish='basalt')])).status_code == 200
    err(put(client, finishes=finishes([room(floorFinish='oak')])), 422, 'invalid_furniture_edits')


def test_the_library_is_read_only_when_finishes_are_sent_as_an_object(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[int] = []
    real = LocalStore.read_library

    def counting(self: LocalStore) -> Any:
        calls.append(1)
        return real(self)

    monkeypatch.setattr(LocalStore, 'read_library', counting)
    for body in ({'heights': {}}, {'heights': {'table': 600}}, {'heights': {}, 'looks': LOOKS}, {'heights': {}, 'views': [view()]},
                 {'heights': {}, 'light': LIGHT}, {'heights': {}, 'light': None}, {'heights': {}, 'finishes': None},
                 {'heights': {}, 'finishes': None, 'light': None}):
        assert client.put(HEIGHTS, json=body).status_code == 200, body
    assert client.get(HEIGHTS).status_code == 200 and client.get(BANK).status_code == 200
    assert calls == []
    assert put(client, finishes=FULL).status_code == 200
    assert calls == [1]                                                                # once for an object
    err(put(client, finishes=finishes([room(floor='L9')])), 422, 'invalid_furniture_edits')
    assert len(calls) == 2


# ---------------------------------------------------------------------------------------------------- the 412
def test_the_412_details_carry_the_live_finishes_and_light(client: TestClient) -> None:
    assert put(client, finishes=FULL, light=LIGHT, looks=LOOKS, views=[view()]).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'finishes': finishes([room(9)])}, headers={'If-Match': '"0"'})
    e = err(r, 412, 'revision_conflict')
    live = client.get(HEIGHTS).json()
    assert e['details']['revision'] == 1 and e['details']['finishes'] == live['finishes'] == FULL
    assert e['details']['light'] == live['light'] == LIGHT
    assert list(e['details']) == ['revision', 'heights', 'updatedAt', 'looks', 'finishes', 'light', 'views']
    assert client.get(HEIGHTS).json()['finishes'] == FULL                              # nothing was written
    # a current If-Match is taken, with an explicit null; once removed, the 412's details have no key for them
    r = client.put(HEIGHTS, json={'heights': {}, 'finishes': None, 'light': None}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and 'finishes' not in r.json() and 'light' not in r.json()
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    assert 'finishes' not in e['details'] and 'light' not in e['details'] and e['details']['revision'] == 2
    # the 412 is answered before the checks, as for every member
    e = err(client.put(HEIGHTS, json={'heights': {}, 'finishes': finishes([room(floor='L9')])}, headers={'If-Match': '"0"'}), 412,
            'revision_conflict')
    assert e['details']['revision'] == 2


# ---------------------------------------------------------------------------------------------------- lenient on read
def test_a_hand_written_file_with_odd_entries_is_answered_without_them(client: TestClient, data_copy: Path,
                                                                         template_file: Path) -> None:
    odd = {'on': True, 'rooms': [room(1), room(2, floor='L9'), 'junk', {**room(3), 'at': [1]}, {'floor': 'L1', 'at': [1, 2]},
                                 {**room(4), 'floorFinish': 'Not A Key!'}, room(5, floorFinish='deleted-long-ago')],
           'faces': [face(1), {**face(2), 'n': [0, 0]}, None, face(3)]}
    write_file(data_copy, finishes=odd, light={**LIGHT, 'hour': 9.3})
    r = client.get(HEIGHTS)
    assert r.status_code == 200
    body = r.json()
    assert [(e['at'][0], e['floorFinish']) for e in body['finishes']['rooms']] == [(2.5, 'oak'), (3.5, 'oak'), (6.5, 'deleted-long-ago')]
    assert body['finishes']['rooms'][1]['floor'] == 'L9'                               # the version's floors are not read here
    assert [e['at'][1] for e in body['finishes']['faces']] == [face(1)['at'][1], face(3)['at'][1]]
    assert 'light' not in body                                                         # an odd light: as built
    assert client.get(BANK).json()['overrides'] == body
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['finishes'] == body['finishes'] and 'light' not in e['details']
    # a save that does not send them keeps the file's entries as they are (they are only not shown) and still succeeds
    r = client.put(HEIGHTS, json={'heights': {'table': 700}})
    assert r.status_code == 200 and r.json()['finishes'] == body['finishes']
    saved = read_json(overrides_path(data_copy))
    assert saved['finishes'] == odd and saved['light']['hour'] == 9.3
    # a save that sends them replaces the whole member, odd entries gone
    r = put(client, finishes=finishes([room(9)]), light=LIGHT)
    assert r.status_code == 200 and r.json()['finishes'] == finishes([room(9)]) and r.json()['light'] == LIGHT
    saved = read_json(overrides_path(data_copy))
    assert saved['finishes'] == finishes([room(9)]) and saved['light'] == LIGHT
    # a null removes an odd member the same way
    write_file(data_copy, finishes={'on': False, 'rooms': [room()]}, light={'sky': 'blue'})       # the record's members are objects
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).status_code == 200 and fresh.get(BANK).status_code == 200
        body = fresh.get(HEIGHTS).json()
        assert 'finishes' not in body and 'light' not in body
        assert 'finishes' not in fresh.get(BANK).json()['overrides'] and 'light' not in fresh.get(BANK).json()['overrides']
        r = fresh.put(HEIGHTS, json={'heights': {}, 'finishes': None, 'light': None})
        assert r.status_code == 200
        assert set(read_json(overrides_path(data_copy))) == {'format', 'heights', 'revision', 'updatedAt'}


def test_a_light_that_is_an_int_in_the_file_is_answered(client: TestClient, data_copy: Path) -> None:
    write_file(data_copy, light={'mode': 'day', 'north': 0, 'hour': 12})
    assert client.get(HEIGHTS).json()['light'] == {'mode': 'day', 'north': 0.0, 'hour': 12.0}


def test_finishes_and_light_need_no_model_to_be_answered(client: TestClient, data_copy: Path) -> None:
    """The lazy model of overrides_of: finishes and light are read without it, as the looks are."""
    store = LocalStore(data_copy)

    def boom() -> dict:
        raise AssertionError('the model was read')

    store.write_overrides('bank-sampeng', 2, {}, fv={'finishes': FULL, 'light': LIGHT})
    saved = store.read_overrides('bank-sampeng', 2)
    out = views_module.overrides_of(saved, boom)
    assert out.finishes is not None and out.light is not None and out.finishes.rooms is not None and len(out.finishes.rooms) == 3
    details = views_module.conflict_details(saved, boom)                                 # type: ignore[arg-type]
    assert details['finishes'] == FULL and details['light'] == LIGHT
    assert views_module.overrides_of(None, boom).finishes is None and views_module.overrides_of(None, None).light is None


# ---------------------------------------------------------------------------------------------------- a version without furniture
def test_a_version_without_furniture_takes_a_finishes_only_and_a_light_only_body(client: TestClient, data_copy: Path,
                                                                                   template_file: Path) -> None:
    detail = client.get(BANK_V1).json()
    assert detail['hasFurniture'] is False
    floors = [f['key'] for f in detail['floors']]
    assert floors
    r = put(client, HEIGHTS_V1, finishes=finishes([room(floor=floors[0])]))
    assert r.status_code == 200, r.text[:500]
    assert r.json()['revision'] == 1 and r.json()['heights'] == {} and r.json()['pieceEdits'] == {}
    assert r.json()['finishes']['rooms'][0]['floor'] == floors[0] and 'light' not in r.json()
    r = put(client, HEIGHTS_V1, light=LIGHT)                                            # finishes left out: kept
    assert r.status_code == 200 and r.json()['light'] == LIGHT and r.json()['finishes']['rooms'][0]['floor'] == floors[0]
    saved = read_json(overrides_path(data_copy, 1))
    assert list(saved) == ['format', 'heights', 'finishes', 'light', 'revision', 'updatedAt'] and saved['heights'] == {}
    assert client.get(BANK_V1).json()['overrides'] == r.json()                           # the version detail has them
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(BANK_V1).json()['overrides'] == r.json()
    err(client.get(HEIGHTS_V1), 404, 'no_furniture')                                     # the GET is as it was
    # the floors of that version are the check
    e = err(put(client, HEIGHTS_V1, finishes=finishes([room(floor='L9')])), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[0].floor: not a floor of this version']
    # an explicit null alone removes (and is a good body for such a version), the member of the other stays
    r = client.put(HEIGHTS_V1, json={'heights': {}, 'light': None})
    assert r.status_code == 200 and 'light' not in r.json() and 'finishes' in r.json() and r.json()['revision'] == 3
    r = client.put(HEIGHTS_V1, json={'finishes': None, 'heights': {}, 'pieceEdits': {}, 'kindEdits': {}, 'addedKinds': [],
                                     'addedBoxes': [], 'lastAdded': {}, 'maxScenes': {}, 'modelChoices': {}})
    assert r.status_code == 200 and 'finishes' not in r.json() and r.json()['revision'] == 4
    saved = read_json(overrides_path(data_copy, 1))
    assert set(saved) == {'format', 'heights', 'revision', 'updatedAt'} and saved['heights'] == {}
    # beside the looks and the views, in one body
    r = put(client, HEIGHTS_V1, looks={'walls': '#112233'}, finishes={'on': True}, light=LIGHT, views=[view(1, floor=floors[0], floors='all')])
    assert r.status_code == 200
    assert list(read_json(overrides_path(data_copy, 1))) == ['format', 'heights', 'looks', 'finishes', 'light', 'views', 'revision',
                                                              'updatedAt']


def test_a_version_without_furniture_still_refuses_a_furniture_body_and_a_body_with_no_scene_member(
        client: TestClient, data_copy: Path) -> None:
    scene = {'finishes': {'on': True}, 'light': LIGHT}
    for body in ({'heights': {'table': 600}}, {'pieceEdits': {'L1-table-001': {'removed': True}}},
                 {'kindEdits': {'seat': {'label': 'Chair'}}}, {'lastAdded': {'custom': 1}},
                 {'modelChoices': {'kinds': {'seat': 'box'}}}):
        err(client.put(HEIGHTS_V1, json={'heights': {}, **scene, **body}), 404, 'no_furniture')
        err(client.put(HEIGHTS_V1, json={'heights': {}, 'finishes': None, **body}), 404, 'no_furniture')
        assert not overrides_path(data_copy, 1).exists(), body
    # no scene member would save nothing: the 404 it always had (a null looks or views is "left out", not a scene member)
    err(client.put(HEIGHTS_V1, json={'heights': {}}), 404, 'no_furniture')
    err(client.put(HEIGHTS_V1, json={'heights': {}, 'looks': None, 'views': None, 'modelChoices': {}}), 404, 'no_furniture')
    assert not overrides_path(data_copy, 1).exists()
    assert client.put(HEIGHTS_V1, json={'light': None}).status_code == 422               # `heights` is required: FastAPI's 422


def test_the_if_match_of_a_finishes_only_put(client: TestClient) -> None:
    assert put(client, HEIGHTS_V1, light=LIGHT).status_code == 200
    e = err(client.put(HEIGHTS_V1, json={'heights': {}, 'light': None}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['revision'] == 1 and e['details']['light'] == LIGHT
    r = client.put(HEIGHTS_V1, json={'heights': {}, 'light': None}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and 'light' not in r.json() and r.json()['revision'] == 2


# ---------------------------------------------------------------------------------------------------- the bytes of before
def test_a_put_that_does_not_touch_finishes_or_light_writes_the_bytes_of_before(client: TestClient, data_copy: Path) -> None:
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {'heights', 'pieceEdits', 'revision', 'updatedAt'} and 'finishes' not in body and 'light' not in body
    raw = overrides_path(data_copy).read_bytes()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert saved['heights'] == {'table': 600}
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert set(e['details']) == {'revision', 'heights', 'updatedAt'}
    # the other members' saves still write what they did (a record with looks, views and choices, no finishes or light)
    assert put(client, looks=LOOKS, views=[view()]).status_code == 200
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'looks', 'views', 'revision', 'updatedAt']


def test_the_records_key_order_is_the_stores(client: TestClient, data_copy: Path) -> None:
    r = put(client, pieceEdits={'L1-table-001': {'removed': True}}, modelChoices={'kinds': {'seat': 'box'}}, looks=LOOKS,
            finishes=FULL, light=LIGHT, views=[view()])
    assert r.status_code == 200, r.text[:500]
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'pieceEdits', 'modelChoices', 'looks', 'finishes', 'light', 'views', 'revision',
                           'updatedAt']
    assert list(r.json()) == ['heights', 'pieceEdits', 'modelChoices', 'looks', 'finishes', 'light', 'views', 'revision',
                              'updatedAt']
    assert overrides_path(data_copy).read_bytes() == dumps_pretty(saved)


# ---------------------------------------------------------------------------------------------------- the carry
def carry_two(tmp: Path, old: dict, new: dict, fv: dict[str, Any] | None = None, record: dict[str, Any] | None = None,
              heights: dict[str, int] | None = None) -> tuple[LocalStore, dict | None, dict | None]:
    """v1 = `old` with the FV members `fv` (and a record) saved, v2 = `new` saved with the carry tick: (store,
    carried-edits.json or None, v2's overrides.json or None)."""
    tmp.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp)
    add_version(store, old)
    store.write_overrides('carry', 1, heights or {}, fv=fv, **(record or {}))
    assert add_version(store, new, carry=1) == 2
    d = store.version_dir('carry', 2)
    rec_file, o_file = d / 'source' / 'carried-edits.json', d / 'overrides.json'
    return store, read_json(rec_file) if rec_file.is_file() else None, \
        read_json(o_file) if o_file.is_file() else None  # type: ignore[return-value]


def test_finishes_and_light_carry_alone_with_the_same_drawing(tmp_path: Path, bank: dict, template_file: Path) -> None:
    store, rec, o = carry_two(tmp_path, bank, bank, {'finishes': FULL, 'light': LIGHT})
    assert rec is None                                                                  # nothing is listed: no edit, no row
    assert o is not None and list(o) == ['format', 'heights', 'finishes', 'light', 'revision', 'updatedAt']
    assert o['finishes'] == FULL and o['light'] == LIGHT and o['revision'] == 1 and o['heights'] == {}
    with make_client(store.root, template_file) as c:
        d = c.get('/api/projects/carry/versions/2').json()
        assert 'carriedEdits' not in d and d['overrides']['finishes'] == FULL and d['overrides']['light'] == LIGHT
        assert c.get('/api/projects/carry/versions/1').json()['overrides']['finishes'] == FULL
    # finishes alone, light alone, on with no entry
    _, rec, o = carry_two(tmp_path / 'f', bank, bank, {'finishes': {'on': True}})
    assert rec is None and o is not None and o['finishes'] == {'on': True} and 'light' not in o
    _, rec, o = carry_two(tmp_path / 'l', bank, bank, {'light': LIGHT})
    assert rec is None and o is not None and o['light'] == LIGHT and 'finishes' not in o


def test_the_carry_keeps_the_entries_as_they_are_and_lists_none_that_will_not_match(tmp_path: Path, bank: dict) -> None:
    """Nothing is matched: points stay, the floors are re-keyed through floor_map as the views' (main session, 14 Dec), an
    entry of a floor without a pair is dropped, a finish deleted from the library stays, and nothing goes to
    carried-edits.json (the panel lists the entries that match no room)."""
    kept = finishes([room(1), room(2, floor='L9'), room(3, floorFinish='deleted-long-ago'), room(4, at=[9999.0, 9999.0])],
                    [face(1, floor='L9'), face(2, finish='gone')])
    _, rec, o = carry_two(tmp_path / 'same', bank, bank, {'finishes': kept})
    assert rec is None and o is not None
    assert o['finishes'] == finishes([room(1), room(3, floorFinish='deleted-long-ago'), room(4, at=[9999.0, 9999.0])],
                                     [face(2, finish='gone')])                            # L9 has no pair: dropped
    new = basement(bank)
    _, rec, o = carry_two(tmp_path, bank, new, {'finishes': kept})
    assert rec is None and o is not None
    assert [r['floor'] for r in o['finishes']['rooms']] == ['L2', 'L2', 'L2']            # re-keyed: L1 is the basement now
    assert [(r['at'], r.get('floorFinish')) for r in o['finishes']['rooms']] == \
        [(r['at'], r.get('floorFinish')) for r in kept['rooms'] if r['floor'] != 'L9']
    assert o['finishes']['faces'] == [{**face(2, finish='gone'), 'floor': 'L2'}]
    # entries all of floors without a pair: finishes stay on with none
    _, rec, o = carry_two(tmp_path / 'none', bank, new, {'finishes': finishes([room(2, floor='L9')], [face(1, floor='L9')])})
    assert o is not None and o['finishes'] == {'on': True}
    # the odd entries of a hand-written file do not carry (the live reader's rule), the rest stay in order
    odd = {'on': True, 'rooms': [room(1), 'junk', {**room(2), 'at': [1]}, {'floor': 'L 1', 'at': [1, 2], 'floorFinish': 'oak'}, room(5)]}
    _, rec, o = carry_two(tmp_path / 'odd', bank, bank, {'finishes': odd})
    assert o is not None and o['finishes'] == {'on': True, 'rooms': [room(1), room(5)]}


def test_finishes_and_light_carry_beside_looks_views_and_edits(tmp_path: Path, bank: dict) -> None:
    from walkthrough_api import furniture_edits as fe
    live = fe.live(bank, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    new = basement(bank)
    _, rec, o = carry_two(tmp_path, bank, new, {'looks': LOOKS, 'finishes': FULL, 'light': LIGHT, 'views': [view(1, floor='L2', floors='all')]},
                          record={'piece_edits': live['pieceEdits'], 'edits': {k: live[k] for k in fe.NEW_KEYS}},
                          heights={'table': 600})
    assert rec is not None and rec['carried'] == {'L1-table-001': 'L2-table-001'}
    assert o is not None and o['pieceEdits']['L2-table-001'] == {'removed': True} and o['heights'] == {'table': 600}
    up = {'L1': 'L2', 'L2': 'L3'}                                                           # the basement went in front
    assert o['looks'] == LOOKS and o['light'] == LIGHT
    assert o['finishes'] == {'on': True, 'rooms': [{**r, 'floor': up[r['floor']]} for r in FULL['rooms']],
                             'faces': [{**f, 'floor': up[f['floor']]} for f in FULL['faces']]}
    assert [(v['id'], v['floor']) for v in o['views']] == [('v1', 'L3')]                  # the views are re-keyed (the finishes too)
    assert list(o) == ['format', 'heights', 'pieceEdits', 'looks', 'finishes', 'light', 'views', 'revision', 'updatedAt']
    assert not any(str(r.get('id', '')).startswith('finishes') for r in rec['notCarried'])


def test_a_record_without_finishes_or_light_carries_exactly_as_before(tmp_path: Path, bank: dict) -> None:
    from walkthrough_api import furniture_edits as fe
    live = fe.live(bank, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    new = basement(bank)
    record = {'piece_edits': live['pieceEdits'], 'edits': {k: live[k] for k in fe.NEW_KEYS}}
    _, _, o = carry_two(tmp_path, bank, new, record=record, heights={'table': 600})
    assert o is not None and 'finishes' not in o and 'light' not in o
    assert list(o) == ['format', 'heights', 'pieceEdits', 'revision', 'updatedAt']
    # finishes and light that are off or odd carry nothing and change nothing (the same file, the same bytes but the stamp)
    odd = {'finishes': {'on': False, 'rooms': [room()]}, 'light': {'mode': 'dusk', 'north': 0.0, 'hour': 6.0}}
    _, _, same = carry_two(tmp_path / 'odd', bank, new, odd, record=record, heights={'table': 600})
    assert same == {**o, 'updatedAt': same['updatedAt']}                                  # type: ignore[index]
    # nothing at all, or only the odd ones: no file
    _, rec, o = carry_two(tmp_path / 'empty', bank, new)
    assert o is None and rec is None
    _, rec, o = carry_two(tmp_path / 'only-odd', bank, new, odd)
    assert o is None and rec is None


def test_carry_scene_directly_with_finishes_and_light(bank: dict) -> None:
    new = basement(bank)
    assert fv_scene.carry_scene(bank, None, None, new) == {} and fv_scene.carry_scene(None, {}, [], new) == {}
    assert fv_scene.carry_scene(None, None, None, new, saved_finishes=None, saved_light=None) == {}
    assert fv_scene.carry_scene(None, None, None, new, saved_finishes={'on': False}, saved_light={}) == {}
    assert fv_scene.carry_scene(None, None, None, new, saved_finishes=FULL) == {'finishes': FULL}        # no old model: keys kept
    assert fv_scene.carry_scene(None, None, None, new, saved_light=LIGHT) == {'light': LIGHT}
    out = fv_scene.carry_scene(bank, LOOKS, [view(1), view(2, floor='L2', floors='L2')], new, saved_finishes=FULL, saved_light=LIGHT)
    assert list(out) == ['looks', 'finishes', 'light', 'views']
    up = {'L1': 'L2', 'L2': 'L3'}                                                           # the basement went in front
    assert out['finishes'] == {'on': True, 'rooms': [{**r, 'floor': up[r['floor']]} for r in FULL['rooms']],
                               'faces': [{**f, 'floor': up[f['floor']]} for f in FULL['faces']]}
    assert out['light'] == LIGHT and [v['id'] for v in out['views']] == ['v1', 'v2']
    # the same in and out for every drawing without an old model: nothing is matched
    assert fv_scene.carry_scene(None, None, None, bank, saved_finishes=FULL) == fv_scene.carry_scene(None, None, None, new,
                                                                                                      saved_finishes=FULL)
    assert fv_scene.carry_scene(bank, None, None, bank, saved_finishes=FULL) == {'finishes': FULL}       # every floor pairs


def test_the_finishes_carry_without_reading_the_old_model(tmp_path: Path, bank: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    """Finishes with no entry and the light need no old model (entries do: their floors are re-keyed, 14 Dec)."""
    tmp_path.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp_path)
    add_version(store, bank)
    store.write_overrides('carry', 1, {}, fv={'finishes': {'on': True}, 'light': LIGHT})
    calls: list[int] = []
    real = LocalStore.stored_model

    def counting(self: LocalStore, project_id: str, n: int) -> Any:
        calls.append(n)
        return real(self, project_id, n)

    monkeypatch.setattr(LocalStore, 'stored_model', counting)
    assert add_version(store, bank, carry=1) == 2
    assert calls == [] and read_json(store.version_dir('carry', 2) / 'overrides.json')['finishes'] == {'on': True}    # type: ignore[index]
