"""Step FV (docs/fv/FV-DESIGN.md FV-3.3, FVA-15): the finish surfaces (surfaces.py) and getFinishSurfaces. Written by the main
session, 14 Dec 2026.

A hand-made model whose every number is worked out below (a room whose centroid falls in its column, a door gap, a window
keeping its sill and head, a U-shaped room on a second floor with one wall side, a glass side and open sides, no ceiling),
then the two fixture versions with rooms (test-bank v2, presidential-suite-layout v1: every room's key and every face's key
find themselves through the matching of fv_finishes), then the route (404 no_rooms; the answer is the cached bytes)."""
from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES
from test_fv_placements import BANK, SUITE, fv_client, fv_store  # noqa: F401 (the fixture store of the two versions)
from walkthrough_api import fv_finishes, surfaces
from walkthrough_api.models import FinishSurfaces

TOP = 2.697                                              # the ceiling part's underside 2.7 - 3 mm


def box(x0: float, y0: float, x1: float, y1: float) -> list[list[float]]:
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def model() -> dict:
    return {
        'offset': [100, 200], 'doorHeadDefault': 2.1,
        'floors': [{'key': 'L1', 'name': 'L1', 'level': 0, 'wallHeight': 3, 'slabThickness': 0.2},
                   {'key': 'L2', 'name': 'L2', 'level': 3, 'wallHeight': 2.8, 'slabThickness': 0.2}],
        'parts': [
            {'floor': 'L1', 'kind': 'wall', 'z0': 0, 'z1': 3, 'follow': True, 'o': box(-0.1, -0.1, 4.1, 3.1),
             'h': [[[0, 0], [0, 3], [4, 3], [4, 0]]]},
            {'floor': 'L1', 'kind': 'column', 'z0': 0, 'z1': 3, 'follow': True, 'o': box(1.8, 1.3, 2.2, 1.7), 'h': []},
            {'floor': 'L1', 'kind': 'ceiling', 'z0': 2.7, 'z1': 2.72, 'follow': False, 'o': box(-0.1, -0.1, 4.1, 3.1), 'h': []},
            {'floor': 'L2', 'kind': 'wall', 'z0': 0, 'z1': 2.8, 'follow': True, 'o': box(-0.1, -0.1, 3.1, 0), 'h': []},
            {'floor': 'L2', 'kind': 'glass', 'z0': 0, 'z1': 2.8, 'follow': True, 'o': box(3, 0, 3.1, 3), 'h': []},
            {'floor': 'L2', 'kind': 'ceiling', 'z0': 2.6, 'z1': 2.62, 'follow': False, 'o': box(-0.1, -0.1, 3.1, 3.1), 'h': []},
        ],
        'openings': [
            {'id': 'D', 'floor': 'L1', 'kind': 'door', 'x': 2, 'y': -0.05, 'nx': 0, 'ny': 1, 'width': 0.9, 'wallThickness': 0.1},
            {'id': 'W', 'floor': 'L1', 'kind': 'window', 'x': 4.05, 'y': 1.5, 'nx': 1, 'ny': 0, 'width': 1.2, 'sill': 0.9,
             'head': 2.1, 'wallThickness': 0.1},
        ],
        'spaces': [
            {'id': 'S1', 'floor': 'L1', 'name': 'LIVING', 'o': box(0, 0, 4, 3), 'ceiling': True,
             'h': [[[1.8, 1.3], [1.8, 1.7], [2.2, 1.7], [2.2, 1.3]]]},
            {'id': 'S2', 'floor': 'L2', 'name': '', 'ceiling': False, 'h': [],
             'o': [[0, 0], [1.5, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3]]},
        ],
    }


def test_the_hand_made_model() -> None:
    out = surfaces.surfaces_of(model())
    FinishSurfaces.model_validate(out)
    s1, s2 = out['rooms']
    # S1: the centroid (2, 1.5) is in the column: the line y = 1.5 is inside on 0 - 1.8 and 2.2 - 4, the first of the two
    # longest: (0.9, 1.5); the ceiling part holds it
    assert (s1['id'], s1['name'], s1['at'], s1['ceilingZ']) == ('S1', 'LIVING', [100.9, 201.5], TOP)
    assert [(f['a'], f['b'], f['n'], f['at']) for f in s1['faces']] == [
        ([0, 0], [4, 0], [0, 1], [102, 200.003]),          # south: the door's wall
        ([4, 0], [4, 3], [-1, 0], [103.997, 201.5]),       # east: the window's wall
        ([4, 3], [0, 3], [0, -1], [102, 202.997]),
        ([0, 3], [0, 0], [1, 0], [100.003, 201.5]),
        ([1.8, 1.3], [1.8, 1.7], [-1, 0], [101.797, 201.5]),   # the column's four faces, facing the room
        ([1.8, 1.7], [2.2, 1.7], [0, 1], [102, 201.703]),
        ([2.2, 1.7], [2.2, 1.3], [1, 0], [102.203, 201.5]),
        ([2.2, 1.3], [1.8, 1.3], [0, -1], [102, 201.297]),
    ]
    pieces = [f['pieces'] for f in s1['faces']]
    assert pieces[0] == [[0, 1.55, 0, TOP], [2.45, 4, 0, TOP]]                        # the door: a full-height gap
    assert pieces[1] == [[0, 0.9, 0, TOP], [0.9, 2.1, 0, 0.9], [0.9, 2.1, 2.1, TOP], [2.1, 3, 0, TOP]]   # sill and head kept
    assert pieces[2] == [[0, 4, 0, TOP]] and pieces[3] == [[0, 3, 0, TOP]]
    assert all(p == [[0, 0.4, 0, TOP]] for p in pieces[4:])
    # S2: no ceiling (the wall height); the U's centroid (1.5, 9.5 / 7) is in its notch: the line is inside on 0 - 1 and
    # 2 - 3, the first: (0.5, 1.357). One face only: the wall side (two collinear edges made one); the glass side and the
    # open sides are none
    assert (s2['at'], s2['ceilingZ']) == ([100.5, 201.357], None)
    assert [(f['a'], f['b'], f['n'], f['at'], f['pieces']) for f in s2['faces']] == [
        ([0, 0], [3, 0], [0, 1], [101.5, 200.003], [[0, 3, 0, 2.8]])]
    # the room's own key and every face's key find themselves (fv_finishes, as the viewer's match.ts)
    rooms = out['rooms']
    for i, r in enumerate(rooms):
        assert fv_finishes.room_index_of(rooms, [100, 200], r['floor'], r['at']) == i
        for j, f in enumerate(r['faces']):
            assert fv_finishes.face_of(rooms, r['floor'], f['at'], f['n']) == (i, j)


def test_a_ring_that_starts_inside_a_face_keeps_it_whole() -> None:
    m = model()
    m['spaces'][1]['o'] = [[1.5, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]]   # starts mid-wall
    faces = surfaces.surfaces_of(m)['rooms'][1]['faces']
    assert [(f['a'], f['b']) for f in faces] == [([0, 0], [3, 0])]


def test_no_spaces_no_rooms_and_the_cache(tmp_path: Path) -> None:
    m = model()
    assert surfaces.surfaces_of({**m, 'spaces': []}) == {'format': 'finish-surfaces/1', 'rooms': []}
    data = surfaces.cached_bytes(tmp_path, 'f' * 40, m)
    path = tmp_path / 'surfaces' / f'{"f" * 40}-{surfaces.ALGORITHM}.json'
    assert path.read_bytes() == data and json.loads(data) == surfaces.surfaces_of(m)
    path.write_bytes(b'{"format":"finish-surfaces/1","rooms":[]}')          # read back as kept, never computed again
    assert surfaces.cached_bytes(tmp_path, 'f' * 40, m) == b'{"format":"finish-surfaces/1","rooms":[]}'


@pytest.mark.parametrize('project, version, folder', [BANK, SUITE], ids=['test-bank-v2', 'suite-layout-v1'])
def test_the_fixture_versions(project: str, version: int, folder: str, fv_client: TestClient) -> None:  # noqa: F811
    m = json.loads((FIXTURES / 'fv' / 'versions' / folder / 'model.json').read_bytes())
    spaces = m.get('spaces') or []
    r = fv_client.get(f'/api/projects/{project}/versions/{version}/finish-surfaces')
    if not spaces:
        assert r.status_code == 404 and r.json()['error']['code'] == 'no_rooms'
        return
    assert r.status_code == 200 and r.headers['content-type'].startswith('application/json')
    out = r.json()
    FinishSurfaces.model_validate(out)
    assert out == surfaces.surfaces_of(m) and [x['id'] for x in out['rooms']] == [s['id'] for s in spaces]
    assert fv_client.get(f'/api/projects/{project}/versions/{version}/finish-surfaces').content == r.content
    rooms = out['rooms']
    assert all(x['faces'] for x in rooms)                                          # every room has a wall face
    for i, x in enumerate(rooms):
        assert fv_finishes.room_index_of(rooms, m['offset'], x['floor'], x['at']) == i
        for j, f in enumerate(x['faces']):
            assert fv_finishes.face_of(rooms, x['floor'], f['at'], f['n']) == (i, j), (x['id'], j)
            assert all(0 <= p[0] < p[1] and p[2] < p[3] for p in f['pieces'])


def test_a_version_without_rooms_is_404(client: TestClient) -> None:
    r = client.get('/api/projects/bank-sampeng/versions/2/finish-surfaces')
    assert r.status_code == 404 and r.json()['error']['code'] == 'no_rooms'
    assert client.get('/api/projects/bank-sampeng/versions/9/finish-surfaces').status_code == 404
