"""M1b (11 Dec 2026): getPlacements, the route that tells the viewer where each furniture piece's block stood in the drawing
(docs/fv/FV-DESIGN.md FV-2.4, FV-2.7; record docs/contract-issues/M1b.md).

The data is the two fixture versions of FV0b (fixtures/fv/versions/: the owner's test-bank v2 and presidential-suite-layout v1,
byte for byte, with their source/pieces.json and model.json), put into a store by tools/fv/make-fv-store.mjs under WT_TMP (never
app/data). Counts are FV0b's (docs/contract-issues/FV0b.md section 2): between the two versions mirrorY 39, turned180 2, mirrored
inserts 8, no INSERT 35. The frame: `ins` is the builder's sheet metres, the answer is the drawing frame (model + offset); the two
differ by the floor's sheetShift, which neither fixture has (a made-up one is tested with a changed copy of the model).
"""
from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import APP, FIXTURES, RUN, TEMPLATE, make_client
from walkthrough_api.models import Placements
from walkthrough_api.models_upload import FurniturePiece
from walkthrough_api.placements import placement_of, placements_of, sheet_shifts
from walkthrough_api.store.base import StoreError

INTEGRATION = os.environ.get('WT_INTEGRATION') == '1'
VERSIONS_DIR = FIXTURES / 'fv' / 'versions'
BANK = ('test-bank', 2, 'test-bank-v2')
SUITE = ('presidential-suite-layout', 1, 'presidential-suite-layout-v1')
BOTH = pytest.mark.parametrize('project, version, folder', [BANK, SUITE], ids=['test-bank-v2', 'suite-layout-v1'])


# ------------------------------------------------------------------------------------------------------------ the stores
def _url(project: str, version: int) -> str:
    return f'/api/projects/{project}/versions/{version}/placements'


def _fixture(folder: str, name: str) -> dict:
    return json.loads((VERSIONS_DIR / folder / name).read_bytes())


@pytest.fixture(scope='module')
def fv_store() -> Path:
    """The two fixture versions as a store (tools/fv/make-fv-store.mjs), once per module, under WT_TMP/api-tests."""
    node = shutil.which('node')
    if node is None:
        pytest.fail('node is not on PATH (WT_INTEGRATION=1)') if INTEGRATION else pytest.skip('node is not on PATH')
    out = RUN / 'fv-store'
    RUN.mkdir(parents=True, exist_ok=True)
    r = subprocess.run([node, str(APP / 'tools' / 'fv' / 'make-fv-store.mjs'), '--out', str(out), '--force'],
                       capture_output=True, timeout=300, cwd=APP)
    assert r.returncode == 0, (r.stdout.decode('utf-8', 'replace'), r.stderr.decode('utf-8', 'replace'))
    return out


@pytest.fixture(scope='module')
def fv_client(fv_store: Path, tmp_path_factory: pytest.TempPathFactory) -> Iterator[TestClient]:
    """A client of the fixture store; the tests using it only read."""
    template = tmp_path_factory.mktemp('fv-template') / 'viewer-template.html'
    template.write_bytes(TEMPLATE.encode('utf-8'))
    with make_client(fv_store, template) as c:
        yield c


@pytest.fixture
def fv_copy(fv_store: Path, tmp_path: Path, template_file: Path) -> Iterator[tuple[Path, TestClient]]:
    """A private copy of the fixture store (a test that changes a file) and a client of it."""
    data = tmp_path / 'fv-data'
    shutil.copytree(fv_store, data)
    with make_client(data, template_file) as c:
        yield data, c


def _answer(client: TestClient, project: str, version: int) -> dict:
    r = client.get(_url(project, version))
    assert r.status_code == 200, r.text
    assert r.headers['content-type'].startswith('application/json')
    return r.json()


# -------------------------------------------------------------------------------------------------------- the counts
@BOTH
def test_the_pieces_with_an_insert_are_answered_and_the_rest_left_out(fv_client, project, version, folder) -> None:
    body = _answer(fv_client, project, version)
    assert body['format'] == 'model-placements/1' and set(body) == {'format', 'pieces'}
    rows = _fixture(folder, 'source/pieces.json')['pieces']
    expected = {r['id'] for r in rows if r['ins'] is not None}
    assert set(body['pieces']) == expected
    counts =json.loads((VERSIONS_DIR / 'manifest.json').read_bytes())['versions'][folder]['counts']
    assert len(rows) == counts['pieces'] and len(rows) - len(body['pieces']) == counts['noInsert']
    model_ids = {f['id'] for f in _fixture(folder, 'model.json')['furniture']}
    assert set(body['pieces']) <= model_ids and {r['id'] for r in rows} == model_ids         # one row per furniture box
    Placements.model_validate(body)                                                          # the contract's own model


@BOTH
def test_the_mirrors_and_flips_are_counted_as_in_fv0b(fv_client, project, version, folder) -> None:
    pieces = _answer(fv_client, project, version)['pieces']
    counts = json.loads((VERSIONS_DIR / 'manifest.json').read_bytes())['versions'][folder]['counts']
    variants = [p.get('variant') for p in pieces.values()]
    assert variants.count('mirrorY') == counts['mirrorY'] and variants.count('turned180') == counts['turned180']
    assert variants.count('mirrorX') == 0
    assert set(variants) <= {None, 'mirrorY', 'turned180'}                                    # 'same' is left out
    flips = [p.get('flip') for p in pieces.values()]
    assert flips.count('y') == counts['mirroredInserts'] and flips.count('x') == 0           # no drawing has a negative sx


def test_between_the_two_versions_the_numbers_of_fv0b_hold(fv_client) -> None:
    pieces = {}
    for project, version, _folder in (BANK, SUITE):
        pieces[project] = _answer(fv_client, project, version)['pieces']
    every = [p for ps in pieces.values() for p in ps.values()]
    assert (len(every), sum(p.get('variant') == 'mirrorY' for p in every), sum(p.get('variant') == 'turned180' for p in every),
            sum(p.get('flip') is not None for p in every)) == (212, 39, 2, 8)
    assert 247 - len(every) == 35                                                            # no INSERT, between them
    assert (len(pieces['test-bank']), len(pieces['presidential-suite-layout'])) == (172, 40)


# ------------------------------------------------------------------------------------------------------ pieces by hand
def test_a_few_pieces_by_hand_against_pieces_json(fv_client) -> None:
    bank = _answer(fv_client, 'test-bank', 2)['pieces']
    suite = _answer(fv_client, 'presidential-suite-layout', 1)['pieces']
    near = pytest.approx
    # an INSERT turned -60.365 degrees (pieces.json: ins [-1.4195, 4.7617], rot -60.365, sx sy 1, drawnVariant 'same')
    p = bank['L1-computer-001']
    assert set(p) == {'x', 'y', 'turn'}                                                      # no flip, no variant: no keys
    assert p['x'] == near(-1.4195, abs=6e-4) and p['y'] == near(4.7617, abs=6e-4) and p['turn'] == near(299.635, abs=6e-3)
    # drawnVariant 'turned180': the 180 is the viewer's (FV-2.4), turn stays the INSERT's -90 -> 270
    p = bank['L2-printer-005']
    assert p['variant'] == 'turned180' and 'flip' not in p and p['turn'] == 270.0
    assert (p['x'], p['y']) == near((-0.8738, 6.6486), abs=6e-4)
    # drawnVariant 'mirrorY' (ins [2.6416, -0.4543], rot 153.398)
    p = bank['L1-seat-026']
    assert p['variant'] == 'mirrorY' and 'flip' not in p and p['turn'] == near(153.398, abs=6e-3)
    assert (p['x'], p['y']) == near((2.6416, -0.4543), abs=6e-4)
    # a piece of loose lines has no INSERT: left out
    assert 'L2-cabinet-007' not in bank
    # the suite's mirrored insert: Gruppo-19, ins [11.501, 5.7598], rot -89.653, sx 10, sy -10: flip 'y', variant 'same' -> none
    p = suite['L1-table-001']
    assert p['flip'] == 'y' and 'variant' not in p and p['turn'] == near(270.347, abs=6e-3)
    assert (p['x'], p['y']) == near((11.501, 5.7598), abs=6e-4)
    assert suite['L1-table-002']['turn'] == near(315.347, abs=6e-3)                          # rot -44.653
    p = suite['L1-lamp-002']                                                                 # turned180, rot -149.998
    assert p['variant'] == 'turned180' and p['turn'] == near(210.002, abs=6e-3)
    assert suite['L1-curtain-002'] == {'x': near(2.741, abs=6e-4), 'y': near(8.6631, abs=6e-4), 'turn': 225.0, 'variant': 'mirrorY'}
    assert 'L1-sanitary-001' not in suite                                                    # loose lines


@BOTH
def test_every_piece_agrees_with_its_row_of_pieces_json(fv_client, project, version, folder) -> None:
    got = _answer(fv_client, project, version)['pieces']
    for row in _fixture(folder, 'source/pieces.json')['pieces']:
        if row['ins'] is None:
            assert row['id'] not in got and row['drawnVariant'] is None, row['id']
            continue
        p = got[row['id']]
        assert abs(p['x'] - row['ins'][0]) <= 6e-4 and abs(p['y'] - row['ins'][1]) <= 6e-4, row['id']
        gap = abs((p['turn'] - row['rot'] + 180.0) % 360.0 - 180.0)                           # the circular difference
        assert gap <= 6e-3 and 0.0 <= p['turn'] < 360.0, (row['id'], p['turn'], row['rot'])
        assert p.get('flip') == ('y' if row['sy'] < 0 else None) and row['sx'] > 0, row['id']
        assert p.get('variant') == (row['drawnVariant'] if row['drawnVariant'] in ('mirrorX', 'mirrorY', 'turned180') else None)
        assert (row['sx'] * row['sy'] < 0) == (p.get('flip') is not None) == row['insertMirrored']


@BOTH
def test_numbers_are_rounded_and_nothing_is_null(fv_client, project, version, folder) -> None:
    text = fv_client.get(_url(project, version)).text
    assert 'null' not in text                                                                # a member without a value is left out
    for p in json.loads(text)['pieces'].values():
        assert set(p) <= {'x', 'y', 'turn', 'flip', 'variant'} and {'x', 'y', 'turn'} <= set(p)
        assert round(p['x'], 3) == p['x'] and round(p['y'], 3) == p['y'] and round(p['turn'], 2) == p['turn']
        assert 0.0 <= p['turn'] < 360.0


# ------------------------------------------------------------------------------------------------------------- the frame
def _outside(box: dict, x: float, y: float) -> float:
    """How far (x, y) lies outside the box's outline on the plan (0: inside); the box in the model frame, rot degrees."""
    a = math.radians(box['rot'])
    dx, dy = x - box['x'], y - box['y']
    u = abs(dx * math.cos(a) + dy * math.sin(a)) - box['w'] / 2
    v = abs(-dx * math.sin(a) + dy * math.cos(a)) - box['d'] / 2
    return math.hypot(max(u, 0.0), max(v, 0.0))


#: (pieces answered, within 5 cm (GROWN) of their box with the offset, within 5 cm if the offset were ignored, farther than 1 m, the
#: farthest in m): what FV0b's two versions give. The INSERT's point is a block's base point, which is not always inside the
#: footprint of what was drawn (a sofa's back edge, a cabinet run's end, the suite's Gruppo-19 whose geometry sits 5 - 6 m from
#: its base point): so "inside every box" does not hold, and the frame is shown by the others (see M1b.md section 2).
FRAME = {'test-bank-v2': (172, 146, 0, 3, 3.61), 'presidential-suite-layout-v1': (40, 29, 0, 10, 6.39)}
#: 5 cm, and 2 mm for the mm the answer is rounded to (three bank pieces stand at 49.9 - 50.1 mm: a hair either way)
GROWN = 0.052


@BOTH
def test_the_frame_is_the_drawing_frame_the_models_offset_added(fv_client, project, version, folder) -> None:
    """`ins` is in sheet metres = model + offset + sheetShift; neither fixture has a sheet shift, so it is the drawing frame
    (model + offset, as PiecePlace, FV-2.4) as it stands: a placement lands on its box's outline when the box (model frame)
    is moved by the model's offset, and on none of them when it is not."""
    model = json.loads(fv_client.get(f'/api/projects/{project}/versions/{version}/model').content)
    ox, oy = model['offset']
    boxes = {f['id']: f for f in model['furniture']}
    pieces = _answer(fv_client, project, version)['pieces']
    near = [_outside(boxes[i], p['x'] - ox, p['y'] - oy) for i, p in pieces.items()]
    bare = [_outside(boxes[i], p['x'], p['y']) for i, p in pieces.items()]                   # the model frame, no offset
    n, inside, inside_bare, far, farthest = FRAME[folder]
    assert len(pieces) == n
    assert sum(d <= GROWN for d in near) == inside                                           # outline grown by 5 cm
    assert sum(d <= GROWN for d in bare) == inside_bare                                      # no placement is right without it
    assert sum(d > 1.0 for d in near) == far and max(near) == pytest.approx(farthest, abs=0.01)
    assert inside / n > 0.7                                                                  # most are, whatever the block
    assert sorted(near)[len(near) // 2] < 0.5 < sorted(bare)[len(bare) // 2]                 # the median piece, too


@BOTH
def test_the_fixture_floors_have_no_sheet_shift_so_ins_is_model_plus_offset_as_it_stands(fv_client, project, version, folder) -> None:
    model_bytes = (VERSIONS_DIR / folder / 'model.json').read_bytes()
    assert sheet_shifts(model_bytes) == {}
    assert all(f.get('sheetShift') is None for f in json.loads(model_bytes)['floors'])


def test_a_floors_sheet_shift_is_taken_off_ins(fv_copy) -> None:
    """The builder writes `ins` in sheet metres (sheet = model + offset + sheetShift); the answer is the drawing frame
    (model + offset), so a floor with a sheetShift gets it taken off, and a floor without one is as it was."""
    data, client = fv_copy
    base = _answer(client, 'test-bank', 2)['pieces']
    path = data / 'projects' / 'test-bank' / 'versions' / '2' / 'model.json'
    model = json.loads(path.read_bytes())
    for floor in model['floors']:
        if floor['key'] == 'L2':
            floor['sheetShift'] = [74.021, -1.5]
    path.write_bytes(json.dumps(model, separators=(',', ':')).encode() + b'\n')
    moved = _answer(client, 'test-bank', 2)['pieces']
    assert set(moved) == set(base) and any(i.startswith('L2-') for i in base) and any(i.startswith('L1-') for i in base)
    for i, p in base.items():
        q = moved[i]
        if i.startswith('L2-'):
            assert q['x'] == pytest.approx(p['x'] - 74.021, abs=2e-3) and q['y'] == pytest.approx(p['y'] + 1.5, abs=2e-3), i
            assert {k: v for k, v in q.items() if k not in ('x', 'y')} == {k: v for k, v in p.items() if k not in ('x', 'y')}
        else:
            assert q == p, i
    for floor in model['floors']:                                                            # back: no stale answer
        floor.pop('sheetShift', None)
    path.write_bytes(json.dumps(model, separators=(',', ':')).encode() + b'\n')
    assert _answer(client, 'test-bank', 2)['pieces'] == base


def test_sheet_shifts_reads_what_the_model_holds_and_leaves_odd_shapes_out() -> None:
    model = {'floors': [{'key': 'A', 'sheetShift': [1, 2.5]}, {'key': 'B', 'sheetShift': None}, {'key': 'C'},
                        {'key': 'D', 'sheetShift': [0, 0]}, {'key': 'E', 'sheetShift': [1]}, {'key': 'F', 'sheetShift': ['1', 2]},
                        {'sheetShift': [1, 1]}, 'x', {'key': 'G', 'sheetShift': [True, 1]}]}
    assert sheet_shifts(json.dumps(model).encode()) == {'A': (1.0, 2.5)}
    assert sheet_shifts(b'{}') == {} and sheet_shifts(b'[]') == {} and sheet_shifts(b'{"floors": null}') == {}
    with pytest.raises(StoreError):
        sheet_shifts(b'{"floors": ')


def test_placements_of_takes_the_shift_of_the_pieces_floor() -> None:
    got = placements_of(_file(_piece(id='A', floor='L1', ins=[11.0, 0.5]), _piece(id='B', floor='L2', ins=[11.0, 0.5])),
                        {'L1': (10.0, -2.0)}).model_dump(mode='json')['pieces']
    assert got['A'] == {'x': 1.0, 'y': 2.5, 'turn': 0.0} and got['B'] == {'x': 11.0, 'y': 0.5, 'turn': 0.0}


# ------------------------------------------------------------------------------------------------------------ the 404s
SEEDED = [('bank-sampeng', 1), ('bank-sampeng', 2), ('presidential-suite', 1), ('sukhumvit-house', 1), ('hotel-lobby', 1)]


@pytest.mark.parametrize('project, version', SEEDED, ids=[f'{p}-v{n}' for p, n in SEEDED])
def test_a_seeded_version_has_no_placements(client, project, version) -> None:
    r = client.get(_url(project, version))
    assert r.status_code == 404
    assert r.json()['error']['code'] == 'no_placements'
    assert r.json()['error']['message'] == f'{project} v{version} has no block placements'


def test_a_version_whose_file_is_gone_has_none(fv_copy) -> None:
    data, client = fv_copy
    assert client.get(_url('test-bank', 2)).status_code == 200
    (data / 'projects' / 'test-bank' / 'versions' / '2' / 'source' / 'pieces.json').unlink()
    r = client.get(_url('test-bank', 2))
    assert r.status_code == 404 and r.json()['error']['code'] == 'no_placements'
    shutil.rmtree(data / 'projects' / 'test-bank' / 'versions' / '2' / 'source')               # no source/ folder at all
    r = client.get(_url('test-bank', 2))
    assert r.status_code == 404 and r.json()['error']['code'] == 'no_placements'


def test_an_unknown_project_or_version_is_the_usual_404(fv_client) -> None:
    r = fv_client.get(_url('no-such-project', 1))
    assert r.status_code == 404 and r.json()['error']['code'] == 'project_not_found'
    r = fv_client.get(_url('test-bank', 1))                                                  # the fixture holds only v2
    assert r.status_code == 404 and r.json()['error']['code'] == 'version_not_found'
    r = fv_client.get(_url('test-bank', 7))
    assert r.status_code == 404 and r.json()['error']['code'] == 'version_not_found'
    assert fv_client.get(_url('test-bank', 0)).status_code == 422                            # a malformed path stays a 422
    assert fv_client.get(_url('Test_Bank', 1)).status_code == 422


# ------------------------------------------------------------------------------------------- the rules, on made-up rows
def _piece(**kw) -> dict:
    row = {'id': 'L1-seat-001', 'floor': 'L1', 'source': 'a' * 40, 'key': 'E1', 'block': 'B', 'family': 'F', 'elementId': None,
           'ins': [1.0, 2.0], 'rot': 0.0, 'sx': 1.0, 'sy': 1.0, 'insertMirrored': False, 'drawnVariant': 'same', 'boxRot': 0.0}
    row.update(kw)
    return row


def _file(*rows: dict) -> bytes:
    return json.dumps({'format': 'furniture-placements/1', 'pieces': list(rows)}).encode()


def _one(**kw) -> dict:
    return placements_of(_file(_piece(**kw))).model_dump(mode='json')['pieces']['L1-seat-001']


def test_one_negative_scale_is_a_flip_and_two_are_a_half_turn() -> None:
    assert _one(sx=-1.0, sy=1.0, rot=30.0, insertMirrored=True) == {'x': 1.0, 'y': 2.0, 'turn': 30.0, 'flip': 'x'}
    assert _one(sx=1.0, sy=-1.0, rot=30.0, insertMirrored=True) == {'x': 1.0, 'y': 2.0, 'turn': 30.0, 'flip': 'y'}
    assert _one(sx=-10.0, sy=-10.0, rot=30.0) == {'x': 1.0, 'y': 2.0, 'turn': 210.0}         # a half turn, no flip
    assert _one(sx=-1.0, sy=-1.0, rot=200.0)['turn'] == 20.0                                 # folded into [0, 360)
    assert 'flip' not in _one(sx=-1.0, sy=-1.0, rot=-170.0) and _one(sx=-1.0, sy=-1.0, rot=-170.0)['turn'] == 10.0
    assert _one(sx=None, sy=None) == {'x': 1.0, 'y': 2.0, 'turn': 0.0}                       # a missing factor counts as positive
    assert _one(sx=0.0, sy=1.0)['turn'] == 0.0 and 'flip' not in _one(sx=0.0, sy=1.0)


def test_the_turn_is_folded_into_0_360_to_a_hundredth() -> None:
    for rot, turn in ((-60.365, 299.63), (-90.0, 270.0), (0.0, 0.0), (-0.0, 0.0), (180.0, 180.0), (360.0, 0.0), (720.5, 0.5),
                      (-0.001, 0.0), (359.996, 0.0), (359.994, 359.99), (-359.5, 0.5), (None, 0.0)):
        got = _one(rot=rot)['turn']
        assert got == pytest.approx(turn, abs=0.011) and 0.0 <= got < 360.0, (rot, got)
        assert got != 360.0 and str(got) != '-0.0'


def test_the_variant_is_passed_on_only_when_it_is_a_mirror_or_a_half_turn() -> None:
    assert 'variant' not in _one(drawnVariant='same') and 'variant' not in _one(drawnVariant=None)
    for v in ('mirrorX', 'mirrorY', 'turned180'):
        assert _one(drawnVariant=v)['variant'] == v
    assert _one(drawnVariant='turned180', rot=10.0)['turn'] == 10.0                          # the 180 is the viewer's (FV-2.4)
    assert _one(drawnVariant='mirrorX', sx=-1.0, sy=1.0, insertMirrored=True) == {'x': 1.0, 'y': 2.0, 'turn': 0.0, 'flip': 'x',
                                                                                  'variant': 'mirrorX'}


def test_a_piece_without_an_insert_is_left_out_even_with_a_variant() -> None:
    rows = [_piece(id='A', ins=None, rot=None, sx=None, sy=None, insertMirrored=None, drawnVariant=None, key=None, block=None),
            _piece(id='B', ins=None, drawnVariant='mirrorY'), _piece(id='C', ins=[0.0, -0.0])]
    got = placements_of(_file(*rows))
    assert list(got.pieces) == ['C'] and (got.pieces['C'].x, got.pieces['C'].y) == (0.0, 0.0)
    assert str(got.pieces['C'].y) == '0.0'                                                   # not -0.0
    assert placements_of(_file()).pieces == {} and placements_of(_file()).format == 'model-placements/1'


def test_the_insertion_point_is_rounded_to_the_mm() -> None:
    p = placement_of(FurniturePiece.model_validate(_piece(ins=[12.34567, -0.0004])))
    assert p is not None and (p.x, p.y) == (12.346, 0.0)


def test_a_made_up_file_through_the_route(fv_copy) -> None:
    data, client = fv_copy
    path = data / 'projects' / 'test-bank' / 'versions' / '2' / 'source' / 'pieces.json'
    first = _answer(client, 'test-bank', 2)
    path.write_bytes(_file(_piece(id='L1-a-001', sx=-1.0, sy=1.0, rot=-45.0), _piece(id='L1-a-002', sx=-2.0, sy=-2.0, rot=100.0),
                           _piece(id='L1-a-003', ins=None, drawnVariant=None)))
    again = _answer(client, 'test-bank', 2)                                                  # read each time: no stale answer
    assert again != first and again == {'format': 'model-placements/1', 'pieces': {
        'L1-a-001': {'x': 1.0, 'y': 2.0, 'turn': 315.0, 'flip': 'x'},
        'L1-a-002': {'x': 1.0, 'y': 2.0, 'turn': 280.0}}}


@pytest.mark.parametrize('what, data', [
    ('not json', b'{"format": '), ('a BOM', b'\xef\xbb\xbf' + _file()), ('another format', b'{"format": "something/1", "pieces": []}'),
    ('a row of another shape', b'{"format": "furniture-placements/1", "pieces": [{"id": "x"}]}'),
    ('an unknown key', b'{"format": "furniture-placements/1", "pieces": [], "more": 1}'), ('a list', b'[]'),
])
def test_a_file_that_is_not_the_builders_is_a_store_error(fv_copy, what, data) -> None:
    root, client = fv_copy
    (root / 'projects' / 'test-bank' / 'versions' / '2' / 'source' / 'pieces.json').write_bytes(data)
    r = client.get(_url('test-bank', 2))
    assert r.status_code == 500, what
    assert r.json()['error']['code'] == 'store_error' and 'furniture-placements/1' in r.json()['error']['message']
    with pytest.raises(StoreError):
        placements_of(data)
