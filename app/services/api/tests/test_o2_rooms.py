"""Units and carrying for the door finder's second round, with the FakeJobRunner (docs/doors/DESIGN.md DR-3.2.6,
DR-3.5.7, DR-3.7, DRA-15; step O2): a units change scales a room fix's memory (`of.area` by the ratio squared, `of.c` by
the ratio) and the added openings' ends, on that source's floors only, and is refused when it would leave one out of the
API's ranges; a new draft from a saved version or from another build keeps `of`, the added openings and the declared
layers that are still wall layers of the new draft."""
from __future__ import annotations

import copy
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import make_client
from test_u5_builds import err, ready, save_settings
from upkit import SHA1, SHA2, FakeJobRunner, load
from walkthrough_api.jsonio import dumps_pretty

P = '/api/projects'
SAVE = {'label': 'door finder 2', 'carryHeights': True, 'rememberMapping': False}


@pytest.fixture
def fake() -> FakeJobRunner:
    return FakeJobRunner()


@pytest.fixture
def api(data_copy: Path, template_file: Path, fake: FakeJobRunner) -> Iterator[TestClient]:
    with make_client(data_copy, template_file, jobs=fake) as c:
        yield c


def memory(source: str, area: float = 12.5, c: tuple[float, float] = (5.0, 6.0), names: tuple[str, ...] = ('BEDROOM 2',)
           ) -> dict:
    return {'area': area, 'names': list(names), 'c': list(c), 'source': source}


def room(floor: str, at: tuple[float, float], of: dict | None, name: str | None = None) -> dict:
    return {'floor': floor, 'at': list(at), 'name': name, 'slab': 'auto', 'ceiling': 'auto', 'of': of}


def added(floor: str, a: tuple[float, float], b: tuple[float, float], kind: str = 'door') -> dict:
    return {'floor': floor, 'a': list(a), 'b': list(b), 'kind': kind, 'head': None, 'sill': None}


def settings_path(data: Path, b: dict) -> Path:
    return data / 'projects' / b['projectId'] / 'builds' / b['id'] / 'settings.json'


def prepare_spec(fake: FakeJobRunner) -> dict:
    run = next(p for p in reversed(fake.started) if p.name.endswith('-prepare'))
    return load(run / 'spec.json')['settings']


# =============================================================================================== units (DRA-15)
def test_units_scale_memory(api: TestClient, fake: FakeJobRunner) -> None:
    """DR-3.5.7: a units change scales `of.area` by the ratio squared and `of.c` by the ratio; the added openings' ends
    by the ratio (DR-3.2.6), as every fix in sheet metres; only on the floors of the source whose units changed."""
    b = ready(api)
    s = copy.deepcopy(b['settings'])
    s['fixes']['rooms'] = [room('L2', (5.0, 6.0), memory(SHA2)), room('L1', (5.0, 6.0), memory(SHA1)),
                           room('L2', (1.0, 1.0), None, name='Hall'),
                           room('L2', (2.0, 3.0), memory(SHA2, area=3.25, c=(2.0, 3.5), names=()))]   # unfloored area
    s['fixes']['addedOpenings'] = [added('L2', (1.0, 2.0), (1.5, 2.0)), added('L1', (1.0, 2.0), (1.9, 2.0))]
    b = save_settings(api, b, s).json()
    s2 = copy.deepcopy(b['settings'])
    s2['sources'][1]['units'] = 'cm'                                        # mm -> cm: L2's sheet x 10
    r = save_settings(api, b, s2)
    assert r.status_code == 200, r.text[:400]
    fx = r.json()['settings']['fixes']
    assert fx['rooms'][0] == room('L2', (50.0, 60.0), memory(SHA2, area=1250.0, c=(50.0, 60.0)))
    assert fx['rooms'][1] == s['fixes']['rooms'][1]                         # L1's source kept its units
    assert fx['rooms'][2] == room('L2', (10.0, 10.0), None, name='Hall')
    assert fx['rooms'][3] == room('L2', (20.0, 30.0), memory(SHA2, area=325.0, c=(20.0, 35.0), names=()))
    assert [(x['a'], x['b']) for x in fx['addedOpenings']] == [([10.0, 20.0], [15.0, 20.0]), ([1.0, 2.0], [1.9, 2.0])]
    assert load(fake.started[-1] / 'spec.json')['only'] == [SHA2]           # that source is read again
    # and back: cm -> mm gives what was there
    s3 = copy.deepcopy(r.json()['settings'])
    s3['sources'][1]['units'] = 'mm'
    r = save_settings(api, r.json(), s3)
    assert r.status_code == 200, r.text[:400]
    fx = r.json()['settings']['fixes']
    back = fx['rooms'][0]['of']
    assert back['area'] == pytest.approx(12.5, rel=1e-12) and back['c'] == pytest.approx([5.0, 6.0], rel=1e-12)
    assert fx['addedOpenings'][0]['b'] == pytest.approx([1.5, 2.0], rel=1e-12)


def test_a_units_change_that_breaks_a_limit_is_refused(api: TestClient, fake: FakeJobRunner, data_copy: Path) -> None:
    """A units change that would make an added opening wider than 7 m (or narrower than 0.3 m), or a room fix memory's
    room larger than 100,000 m2, answers 422 and changes nothing: the save that would put the units back carries the
    same fix, so it would be refused too."""
    b = ready(api)
    s = copy.deepcopy(b['settings'])
    s['fixes']['addedOpenings'] = [added('L2', (1.0, 2.0), (1.9, 2.0)), added('L1', (1.0, 2.0), (1.9, 2.0))]
    b = save_settings(api, b, s).json()
    runs, before = len(fake.started), settings_path(data_copy, b).read_bytes()
    s2 = copy.deepcopy(b['settings'])
    s2['sources'][1]['units'] = 'cm'                                        # L2 x 10: the door is 9 m wide
    e = err(save_settings(api, b, s2), 422, 'invalid_settings')
    assert e['details']['issues'] == [{'path': '/fixes/addedOpenings/0',
                                       'message': 'an added door is 9.000 m wide (0.3 - 7 m are taken)'}]
    assert e['message'] == ('with these units, an added door is 9.000 m wide (0.3 - 7 m are taken): check the units, '
                            'or remove that fix first')
    assert len(fake.started) == runs and settings_path(data_copy, b).read_bytes() == before     # nothing done
    s2['sources'][1]['units'] = 'm'                                         # x 1000; and L1's door is not L2's
    e = err(save_settings(api, b, s2), 422, 'invalid_settings')
    assert [i['path'] for i in e['details']['issues']] == ['/fixes/addedOpenings/0']
    s2['sources'][0]['units'], s2['sources'][1]['units'] = 'cm', 'mm'       # L1 x 10 instead
    e = err(save_settings(api, b, s2), 422, 'invalid_settings')
    assert [i['path'] for i in e['details']['issues']] == ['/fixes/addedOpenings/1']
    # a room fix's memory: 2,000 m2 x 100 is over 100,000 m2
    s3 = copy.deepcopy(b['settings'])
    s3['fixes']['addedOpenings'] = []
    s3['fixes']['rooms'] = [room('L2', (5.0, 6.0), memory(SHA2, area=2000.0))]
    b = save_settings(api, b, s3).json()
    s4 = copy.deepcopy(b['settings'])
    s4['sources'][1]['units'] = 'cm'
    e = err(save_settings(api, b, s4), 422, 'invalid_settings')
    assert e['details']['issues'] == [{'path': '/fixes/rooms/0/of/area', 'message': 'a room fix remembers a room of '
                                       '200,000 m2 (more than 0 and at most 100,000 m2 are taken)'}]
    # a change that keeps every fix in range is taken: the units of a source with none of these fixes
    s4['sources'][0]['units'], s4['sources'][1]['units'] = 'cm', 'mm'
    r = save_settings(api, b, s4)
    assert r.status_code == 200, r.text[:400]
    assert r.json()['settings']['fixes']['rooms'] == s3['fixes']['rooms']


# =============================================================================================== carrying (DR-3.5.7)
@pytest.mark.parametrize('how', ['version', 'build'])
def test_the_carry_keeps_of(api: TestClient, fake: FakeJobRunner, data_copy: Path, how: str) -> None:
    """A new draft from a saved version or another build keeps each room fix's `of` (fixes are copied whole), the added
    openings and the declared layers, at revision 0 and after the adoption."""
    b = ready(api)
    s = copy.deepcopy(b['settings'])
    s['wallsWithFurniture'] = ['A-WALL-PATT', 'A-WALL']
    s['fixes']['rooms'] = [room('L1', (5.0, 6.0), memory(SHA1, names=('BEDROOM 2', 'ห้องนอน 2'))),
                           room('L2', (1.0, 1.0), None, name='Hall')]
    s['fixes']['addedOpenings'] = [added('L2', (1.0, 2.0), (1.9, 2.0), kind='window')]
    b = save_settings(api, b, s).json()
    pid = b['projectId']
    if how == 'version':
        b = api.post(f'{b["url"]}/run', json={}).json()
        assert api.post(f'{b["url"]}/save', json=SAVE).status_code == 201
        body = {'sources': None, 'from': {'kind': 'version', 'version': 1}}
    else:
        body = {'sources': None, 'from': {'kind': 'build', 'build': b['id']}}
    r = api.post(f'{P}/{pid}/builds', json=body)
    assert r.status_code == 201, r.text[:400]
    n = r.json()
    for got in (prepare_spec(fake), n['settings'], load(settings_path(data_copy, n))['settings']):
        assert got['fixes']['rooms'] == s['fixes']['rooms']
        assert got['fixes']['addedOpenings'] == s['fixes']['addedOpenings']
        assert got['wallsWithFurniture'] == ['A-WALL-PATT', 'A-WALL']


@pytest.mark.parametrize('how', ['version', 'build'])
def test_the_carry_drops_declared_layers_that_are_no_wall_layers(api: TestClient, fake: FakeJobRunner, data_copy: Path,
                                                                 how: str) -> None:
    """DR-3.7: the new draft carries the declared names that are still wall-role layers (each once); a recipe written
    by hand, or one whose layer's role changed, never makes a draft the API would refuse to save."""
    b = ready(api)
    pid = b['projectId']
    if how == 'version':
        b = api.post(f'{b["url"]}/run', json={}).json()
        assert api.post(f'{b["url"]}/save', json=SAVE).status_code == 201
        path = data_copy / 'projects' / pid / 'versions' / '1' / 'project-data.json'
        raw = load(path)
        settings = raw
        body = {'sources': None, 'from': {'kind': 'version', 'version': 1}}
    else:
        path = settings_path(data_copy, b)
        raw = load(path)
        settings = raw['settings']
        body = {'sources': None, 'from': {'kind': 'build', 'build': b['id']}}
    settings['layers']['A-WALL-PATT'] = 'other'                            # was a wall layer when it was declared
    settings['wallsWithFurniture'] = ['A-WALL', 'A-DOOR', 'A-WALL-PATT', 'NO-SUCH-LAYER', 'A-WALL']
    path.write_bytes(dumps_pretty(raw))
    r = api.post(f'{P}/{pid}/builds', json=body)
    assert r.status_code == 201, r.text[:400]
    n = r.json()
    assert prepare_spec(fake)['wallsWithFurniture'] == ['A-WALL'] and n['settings']['wallsWithFurniture'] == ['A-WALL']
    assert save_settings(api, n, n['settings']).status_code == 200          # the API takes the draft as it is
