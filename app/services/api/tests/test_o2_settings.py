"""settings_issues for the door finder's second round (docs/doors/DESIGN.md DR-3.2.6, DR-3.5, DR-3.7, DR-6.2, DRA-16,
DRA-18; step O2): the declared layers `wallsWithFurniture` (wall-role layers only, each once, at most 50: a 422 through
the API), a room fix's memory `of` (its area, its names by the one names rule of fixtures/doors/room-names.cases.json,
its centre and source) and the added openings (floor, ends, width, head and sill, the cap of 5,000 other fixes); and all
of them through the API and back."""
from __future__ import annotations

import copy
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES, make_client
from test_u5_builds import err, new_project, save_settings, start
from upkit import SHA1, FakeJobRunner, bank_settings, load
from walkthrough_api.models_upload import BuildSettings
from walkthrough_api.settings_check import MAX_DECLARED, MAX_NAMES, clean_name, clean_names, settings_issues

CASES = load(FIXTURES / 'doors' / 'room-names.cases.json')['cases']
NOT_ONE_LINE = 'a room name is one line of plain text (no line breaks, tabs or control characters)'
SPACES = 'a room name has single spaces, none at either end (the names rule)'
BLANK = 'a blank name: the names rule leaves it out'


@pytest.fixture
def api(data_copy: Path, template_file: Path) -> Iterator[TestClient]:
    with make_client(data_copy, template_file, jobs=FakeJobRunner()) as c:
        yield c


def issues(s: dict) -> dict[str, str]:
    return {i['path']: i['message'] for i in settings_issues(BuildSettings.model_validate(s))}


def under(found: dict[str, str], prefix: str) -> dict[str, str]:
    return {k: v for k, v in found.items() if k == prefix or k.startswith(prefix + '/')}


def memory(**kw: object) -> dict:
    return {'area': 18.5, 'names': ['BEDROOM 2'], 'c': [4.0, 5.0], 'source': SHA1, **kw}


def room(i: int = 0, floor: str = 'L1', of: dict | None = None, name: str | None = None) -> dict:
    return {'floor': floor, 'at': [float(i), 1.0], 'name': name, 'slab': 'auto', 'ceiling': 'auto', 'of': of}


def added(floor: str = 'L1', a: tuple[float, float] = (1.0, 2.0), b: tuple[float, float] = (1.9, 2.0),
          kind: str = 'door', head: float | None = None, sill: float | None = None) -> dict:
    return {'floor': floor, 'a': list(a), 'b': list(b), 'kind': kind, 'head': head, 'sill': sill}


# =============================================================================================== the declared layers
NOT_WALL = 'is not a wall layer: only a wall layer can also hold loose furniture'


@pytest.mark.parametrize('declared,bad', [
    ([], {}), (['A-WALL'], {}), (['A-WALL', 'A-WALL-PATT'], {}),
    (['A-WALL', 'A-WALL-PATT', 'A-WALL'], {'/wallsWithFurniture/2': 'the layer A-WALL is listed twice'}),
    (['A-DOOR'], {'/wallsWithFurniture/0': f'the layer A-DOOR {NOT_WALL}'}),
    (['A-DETL'], {'/wallsWithFurniture/0': f'the layer A-DETL {NOT_WALL}'}),            # role 'other'
    (['A-WALL', 'NO-SUCH-LAYER'], {'/wallsWithFurniture/1': f'the layer NO-SUCH-LAYER {NOT_WALL}'}),  # not listed
    (['a-wall'], {'/wallsWithFurniture/0': f'the layer a-wall {NOT_WALL}'}),           # layer names are exact
    (['W' * 80], {'/wallsWithFurniture/0': f'the layer {"W" * 60}... {NOT_WALL}'}),    # drawing text, shortened
], ids=['none', 'one', 'two', 'twice', 'door', 'other', 'unlisted', 'case', 'long'])
def test_declared_layers(declared: list[str], bad: dict[str, str]) -> None:
    s = bank_settings()
    s['wallsWithFurniture'] = declared
    assert under(issues(s), '/wallsWithFurniture') == bad


def test_at_most_50_declared_layers() -> None:
    s = bank_settings()
    s['layers'].update({f'WALL-{i:02d}': 'wall' for i in range(MAX_DECLARED + 1)})
    s['wallsWithFurniture'] = [f'WALL-{i:02d}' for i in range(MAX_DECLARED)]
    assert under(issues(s), '/wallsWithFurniture') == {}
    s['wallsWithFurniture'].append(f'WALL-{MAX_DECLARED:02d}')
    assert under(issues(s), '/wallsWithFurniture') == {
        '/wallsWithFurniture': '51 layers that also hold loose furniture; at most 50 are taken'}


def test_a_declared_layer_that_is_no_wall_layer_answers_422(api: TestClient, data_copy: Path) -> None:
    """DRA-18: a non-wall name is refused with a 422; a wall layer's name is taken and kept."""
    b = start(api, new_project(api))
    s = copy.deepcopy(b['settings'])
    walls = sorted(k for k, v in s['layers'].items() if v == 'wall')
    other = sorted(k for k, v in s['layers'].items() if v not in ('wall', 'ignore'))[0]
    s['wallsWithFurniture'] = [walls[0], other]
    e = err(save_settings(api, b, s), 422, 'invalid_settings')
    assert e['details']['issues'] == [{'path': '/wallsWithFurniture/1', 'message': f'the layer {other} {NOT_WALL}'}]
    assert NOT_WALL in e['message']
    s['wallsWithFurniture'] = [walls[0]]
    r = save_settings(api, b, s)
    assert r.status_code == 200, r.text[:400]
    assert r.json()['settings']['wallsWithFurniture'] == [walls[0]]
    stored = load(data_copy / 'projects' / b['projectId'] / 'builds' / b['id'] / 'settings.json')['settings']
    assert stored['wallsWithFurniture'] == [walls[0]]
    # its role changed in the same save (the Layers step): the name must go with it
    s['layers'][walls[0]] = 'other'
    e = err(save_settings(api, r.json(), s), 422, 'invalid_settings')
    assert [i['path'] for i in e['details']['issues']] == ['/wallsWithFurniture/0']


# =============================================================================================== a room fix's memory
@pytest.mark.parametrize('area,message', [
    (18.5, None), (1e-6, None), (100_000.0, None),
    (0.0, 'a room fix remembers a room of 0 m2 (more than 0 and at most 100,000 m2 are taken)'),
    (-2.5, 'a room fix remembers a room of -2.5 m2 (more than 0 and at most 100,000 m2 are taken)'),
    (100_000.5, 'a room fix remembers a room of 100,000 m2 (more than 0 and at most 100,000 m2 are taken)'),
    (2e7, 'a room fix remembers a room of 20,000,000 m2 (more than 0 and at most 100,000 m2 are taken)'),
    (float('nan'), 'must be a finite number'), (float('inf'), 'must be a finite number'),
], ids=['room', 'tiny', 'max', 'zero', 'negative', 'over', 'units', 'nan', 'inf'])
def test_memory_area(area: float, message: str | None) -> None:
    s = bank_settings()
    s['fixes']['rooms'] = [room(0, of=memory(area=area))]
    assert issues(s).get('/fixes/rooms/0/of/area') == message


def test_memory_centre_and_source() -> None:
    s = bank_settings()
    s['fixes']['rooms'] = [room(0, of=memory(c=[float('nan'), 1.0])), room(1, of=memory(c=[1.0, float('-inf')])),
                           room(2, of=memory(source='')), room(3, of=memory(source='f' * 64)),
                           room(4, of=memory(source='f' * 65)), room(5, of=None, name='Hall')]
    assert issues(s) == {'/fixes/rooms/0/of/c/0': 'must be a finite number',
                         '/fixes/rooms/1/of/c/1': 'must be a finite number',
                         '/fixes/rooms/4/of/source': 'a source of 65 characters; at most 64 are taken'}


@pytest.mark.parametrize('case', CASES, ids=[c['id'] for c in CASES])
def test_the_names_rule_takes_every_case(case: dict) -> None:
    """DRA-16: the API takes every case's `names` as `of.names`, and refuses any input the rule would change."""
    s = bank_settings()
    s['fixes']['rooms'] = [room(0, of=memory(names=case['names'])), room(1, of=memory(names=case['input']))]
    found = issues(s)
    assert under(found, '/fixes/rooms/0') == {}                              # what the web writes passes
    assert bool(under(found, '/fixes/rooms/1/of/names')) is (case['input'] != case['names'])
    assert set(under(found, '/fixes/rooms/1')) == set(under(found, '/fixes/rooms/1/of/names'))
    # the API's copy of the rule gives the case's names and keys, and changes nothing in names it made
    assert clean_names(case['input']) == case['names'] and [n.lower() for n in case['names']] == case['keys']
    assert clean_names(case['names']) == case['names']


@pytest.mark.parametrize('name,message', [
    ('BEDROOM 2', None), ('ห้องนอน 1', None), (chr(0xFEFF) + 'FOYER', None), ('A' + chr(0x200B) + 'B', None),
    ('x' * 200, None),
    ('MASTER\tBED', NOT_ONE_LINE), ('WALK-IN\r\nCLOSET', NOT_ONE_LINE), ('BATH\x9fROOM', NOT_ONE_LINE),
    ('x' * 201, 'a room name of 201 characters; at most 200 are taken'),
    ('', BLANK), (' ', BLANK), (chr(0x3000), BLANK),
    (' HALL', SPACES), ('HALL ', SPACES), ('LIVING  ROOM', SPACES), ('LIVING' + chr(0xA0) + 'ROOM', SPACES),
    ('LINE' + chr(0x2028) + 'BREAK', SPACES),
], ids=['plain', 'thai', 'feff', 'zwsp', '200', 'tab', 'crlf', 'c1', '201', 'empty', 'space', 'ideographic-space',
        'leading', 'trailing', 'double', 'nbsp', 'line-separator'])
def test_names_messages(name: str, message: str | None) -> None:
    s = bank_settings()
    s['fixes']['rooms'] = [room(0, of=memory(names=['KITCHEN', name]))]
    assert issues(s).get('/fixes/rooms/0/of/names/1') == message
    assert (message is None) is (clean_name(name) == name and name != '')


def test_at_most_50_names() -> None:
    s = bank_settings()
    s['fixes']['rooms'] = [room(0, of=memory(names=[f'ROOM {i:02d}' for i in range(MAX_NAMES)])),
                           room(1, of=memory(names=[f'ROOM {i:02d}' for i in range(MAX_NAMES + 1)]))]
    assert issues(s) == {'/fixes/rooms/1/of/names': '51 names; at most 50 are taken'}


def test_every_case_through_the_api(api: TestClient, data_copy: Path) -> None:
    """DRA-16 through the API: one room fix per case, its names exactly as the case keeps them, saved and given back
    unchanged; a name the rule would change answers 422 at that name."""
    b = start(api, new_project(api))
    s = copy.deepcopy(b['settings'])
    s['fixes']['rooms'] = [room(i, of=memory(names=c['names'])) for i, c in enumerate(CASES)]
    r = save_settings(api, b, s)
    assert r.status_code == 200, r.text[:400]
    assert [x['of']['names'] for x in r.json()['settings']['fixes']['rooms']] == [c['names'] for c in CASES]
    stored = load(data_copy / 'projects' / b['projectId'] / 'builds' / b['id'] / 'settings.json')['settings']
    assert [x['of']['names'] for x in stored['fixes']['rooms']] == [c['names'] for c in CASES]
    s['fixes']['rooms'] = [room(0, of=memory(names=['  STORE   ROOM ']))]
    e = err(save_settings(api, r.json(), s), 422, 'invalid_settings')
    assert e['details']['issues'] == [{'path': '/fixes/rooms/0/of/names/0', 'message': SPACES}]


# =============================================================================================== the added openings
@pytest.mark.parametrize('change,path,message', [
    ({}, None, None),
    ({'kind': 'window', 'head': 2.4, 'sill': 0.9}, None, None),
    ({'a': [0.0, 0.0], 'b': [0.3, 0.0]}, None, None),                               # 0.3 m: taken
    ({'a': [0.7, 0.0], 'b': [0.4, 0.0]}, None, None),                               # 0.29999999999999993 m: taken
    ({'a': [0.0, 0.0], 'b': [4.2, 5.6]}, None, None),                               # 7.0 m
    ({'a': [0.0, 0.0], 'b': [0.0, 0.299]}, '', 'an added door is 0.299 m wide (0.3 - 7 m are taken)'),
    ({'a': [0.0, 0.0], 'b': [7.01, 0.0], 'kind': 'window'}, '',
     'an added window is 7.010 m wide (0.3 - 7 m are taken)'),
    ({'a': [1.0, 2.0], 'b': [1.0, 2.0]}, '/b', 'the two ends of an added door are the same point'),
    ({'floor': 'L9'}, '/floor', 'the floor L9 of an added door is not one of the floors'),
    ({'head': 0.01}, '/head', 'an opening head must be 0.05 - 50 m, not 0.01'),
    ({'sill': -0.1}, '/sill', 'an opening sill must be 0 - 50 m, not -0.1'),
    ({'head': 2.0, 'sill': 2.0}, '/sill', 'the sill must be below the head'),
    ({'b': [float('nan'), 2.0]}, '/b/0', 'must be a finite number'),
], ids=['door', 'window', 'narrowest', 'narrowest-float', 'widest', 'narrow', 'wide', 'same-point', 'floor', 'head',
        'sill', 'sill-at-head', 'nan'])
def test_added_openings(change: dict, path: str | None, message: str | None) -> None:
    s = bank_settings()
    s['fixes']['addedOpenings'] = [added(), {**added(floor='L2'), **change}]
    found = under(issues(s), '/fixes/addedOpenings')
    assert found == ({} if path is None else {f'/fixes/addedOpenings/1{path}': message})


def test_the_fix_cap_counts_the_added_openings() -> None:
    s = bank_settings()
    s['fixes']['openings'] = [{'floor': 'L1', 'a': [i, 0.0], 'b': [i, 1.0], 'kind': None, 'head': None, 'sill': None}
                              for i in range(4999)]
    s['fixes']['addedOpenings'] = [added()]
    assert '/fixes' not in issues(s)                                         # 5,000: taken
    s['fixes']['addedOpenings'].append(added(a=(5.0, 2.0), b=(5.0, 2.9)))
    assert issues(s)['/fixes'] == ('5,001 opening, outline, closing, room and stair fixes and added openings; at most '
                                   '5,000 are taken')
    s['fixes']['addedOpenings'] = []                                         # the rooms milestone's words, as before
    s['fixes']['openings'] *= 2
    assert issues(s)['/fixes'] == '9,998 opening, outline, closing, room and stair fixes; at most 5,000 are taken'


# =============================================================================================== through the API
def test_the_round_trip(api: TestClient, data_copy: Path) -> None:
    b = start(api, new_project(api))
    s = copy.deepcopy(b['settings'])
    wall = sorted(k for k, v in s['layers'].items() if v == 'wall')[0]
    s['wallsWithFurniture'] = [wall]
    s['fixes']['rooms'] = [room(0, of=memory()), room(1, floor='L2', name='Hall'),
                           room(2, of=memory(names=[], area=3.25, c=[-1.5, 2.0]))]           # an unfloored area
    s['fixes']['addedOpenings'] = [added(), added(floor='L2', kind='window', head=2.4, sill=0.9)]
    r = save_settings(api, b, s)
    assert r.status_code == 200, r.text[:400]
    got = r.json()['settings']
    assert got['wallsWithFurniture'] == [wall]
    assert got['fixes']['rooms'] == s['fixes']['rooms'] and got['fixes']['addedOpenings'] == s['fixes']['addedOpenings']
    stored = load(data_copy / 'projects' / b['projectId'] / 'builds' / b['id'] / 'settings.json')['settings']
    assert stored == got
    # a body with every limit broken at once: each reported at its path
    bad = copy.deepcopy(got)
    bad['wallsWithFurniture'] = [wall, wall]
    bad['fixes']['rooms'][0]['of']['area'] = 0.0
    bad['fixes']['addedOpenings'][1]['b'] = bad['fixes']['addedOpenings'][1]['a']
    e = err(save_settings(api, r.json(), bad), 422, 'invalid_settings')
    assert [i['path'] for i in e['details']['issues']] == ['/wallsWithFurniture/1', '/fixes/addedOpenings/1/b',
                                                           '/fixes/rooms/0/of/area']
