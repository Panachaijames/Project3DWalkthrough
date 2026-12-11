"""Step FV (docs/fv/FV-DESIGN.md FV-2.9, FVA-23's API part; the main session, 11 Dec 2026): the 3ds Max download's models
(max_fv.py). The script is never run here (no 3ds Max): the 3D team's run decides (step FVM). What is checked: the file
names, the model's frame in its box's frame (R5, R6 carried into the box as built), the additions at their anchors with
every stored line kept, ASCII and CRLF, and a version whose boxes show no model downloading byte for byte as before.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from test_fv_library import Lib, make_glb
from walkthrough_api import fv_models, max_fv
from walkthrough_api.store.base import StoreError

P = '/api/projects'
BANK = f'{P}/bank-sampeng/versions/2'
SCRIPT = f'{BANK}/downloads/max-script'
HEIGHTS = f'{BANK}/furniture-heights'


def lib_model(key: str = 'm0123456789ab', name: str = 'Mollie chair', families: tuple[str, ...] = ('Mollie',),
              origin: str = 'insertion', original: str = 'Mollie chair.glb') -> SimpleNamespace:
    return SimpleNamespace(key=key, name=name, families=list(families), origin=origin, original=SimpleNamespace(name=original))


# ---------------------------------------------------------------------------------------------------- the file names
def test_the_file_is_the_sent_files_base_name_made_safe_else_the_name_else_the_key() -> None:
    assert max_fv.model_file(lib_model(original='Mollie_Chair_A685_Revit - A685 2.glb')) == 'Mollie_Chair_A685_Revit - A685 2.max'
    assert max_fv.model_file(lib_model(original='a:b*c?"d<e>f|g\\h/i.fbx')) == "a_b_c__d_e_f_g_h_i.max"
    assert max_fv.model_file(lib_model(original='เก้าอี้.glb', name='Café chair')) == 'Cafe chair.max'
    assert max_fv.model_file(lib_model(original='เก้าอี้.glb', name='เก้าอี้')) == 'm0123456789ab.max'
    assert max_fv.model_file(lib_model(original='chair .glb')) == 'chair.max'                       # no trailing space
    assert len(max_fv.model_file(lib_model(original='x' * 300 + '.glb'))) == 120 + 4


# ---------------------------------------------------------------------------------------------------- the frame
TINY = {
    'maxPrefix': 'TT', 'photoName': 'tiny', 'offset': [100.0, 200.0], 'floors': [{'key': 'L1'}],
    'furnitureKinds': [
        {'key': 'seat', 'label': 'Chair', 'colour': '#336699', 'height': 450, 'base': 0, 'onTop': False, 'support': False, 'blocks': True, 'count': 2},
        {'key': 'table', 'label': 'Table', 'colour': '#996633', 'height': 750, 'base': 0, 'onTop': False, 'support': True, 'blocks': True, 'count': 1},
    ],
    'furniture': [
        {'id': 'L1-seat-001', 'floor': 'L1', 'kind': 'seat', 'family': 'Mollie', 'block': 'B1', 'layer': 'F', 'handle': '1A',
         'x': 1.0, 'y': 2.0, 'w': 0.6, 'd': 0.5, 'rot': 30.0, 'on': None, 'n': 1, 'note': '', 'approach': []},
        {'id': 'L1-seat-002', 'floor': 'L1', 'kind': 'seat', 'family': 'Mollie', 'block': 'B1', 'layer': 'F', 'handle': '1B',
         'x': 3.0, 'y': 2.0, 'w': 0.6, 'd': 0.5, 'rot': 0.0, 'on': None, 'n': 1, 'note': '', 'approach': []},
        {'id': 'L1-table-001', 'floor': 'L1', 'kind': 'table', 'family': 'Desk', 'block': 'B2', 'layer': 'F', 'handle': '2A',
         'x': 5.0, 'y': 5.0, 'w': 1.6, 'd': 0.8, 'rot': 90.0, 'on': None, 'n': 1, 'note': '', 'approach': []},
    ],
}


def world(r: dict, p: dict, rb: float, local: tuple[float, float]) -> tuple[float, float]:
    """A point of the model's file carried by the row's frame, then by the box as built (centre and turn rb)."""
    a, b, c, d, dx, dy = r['frame']
    lx, ly = local[0] * a + local[1] * c + dx, local[0] * b + local[1] * d + dy
    cx, cy = p['x'] + TINY['offset'][0], p['y'] + TINY['offset'][1]
    t = math.radians(rb)
    return cx + math.cos(t) * lx - math.sin(t) * ly, cy + math.sin(t) * lx + math.cos(t) * ly


def expected(pid: str, placement: dict | None, origin: str, flipped: bool = False, now: dict | None = None) -> dict:
    drawn = next(p for p in TINY['furniture'] if p['id'] == pid)
    return fv_models.frame(drawn, now or drawn, TINY['offset'], placement, origin, flipped)  # type: ignore[arg-type]


@pytest.mark.parametrize('origin', ['insertion', 'centre'])
def test_the_rows_frame_puts_the_model_where_the_viewer_puts_it(origin: str) -> None:
    placements = {'L1-seat-001': {'x': 101.2, 'y': 202.1, 'turn': 45.0, 'flip': 'x'}}
    rows = max_fv.model_rows(TINY, {'heights': {}}, None, [lib_model(origin=origin)], placements)
    assert [r['id'] for r in rows] == ['L1-seat-001', 'L1-seat-002']                    # the table is not a Mollie
    for r in rows:
        p = next(q for q in TINY['furniture'] if q['id'] == r['id'])
        f = expected(r['id'], placements.get(r['id']), origin)
        at = world(r, p, p['rot'], (0.0, 0.0))
        assert at == pytest.approx(f['at'], abs=1e-9)
        x = world(r, p, p['rot'], (1.0, 0.0))                                           # the file's x axis, mirrored or not
        assert (x[0] - at[0], x[1] - at[1]) == pytest.approx((f['mx'] * math.cos(math.radians(f['turn'])),
                                                              f['mx'] * math.sin(math.radians(f['turn']))), abs=1e-9)
        y = world(r, p, p['rot'], (0.0, 1.0))
        assert (y[0] - at[0], y[1] - at[1]) == pytest.approx((-f['my'] * math.sin(math.radians(f['turn'])),
                                                              f['my'] * math.cos(math.radians(f['turn']))), abs=1e-9)
        assert r['origin'] == origin and r['file'] == 'Mollie chair.max'
    one = rows[0]
    assert one['ins'] == ('101.2000,202.1000,0.0000,45.00,x' if origin == 'insertion' else '101.0000,202.0000,0.0000,45.00,x')
    assert rows[1]['ins'] == '103.0000,202.0000,0.0000,0.00,none'                       # no placement: by its box


def test_a_moved_and_turned_box_carries_its_model_and_mirrors_cancel() -> None:
    record = {'heights': {}, 'pieceEdits': {'L1-seat-002': {'place': {'x': 110.0, 'y': 205.0, 'rot': 120.0, 'w': 0.6, 'd': 0.5}}}}
    choices = {'flips': {'L1-seat-001': True}}
    placements = {'L1-seat-001': {'x': 101.0, 'y': 202.0, 'turn': 30.0, 'flip': 'x'}}
    rows = {r['id']: r for r in max_fv.model_rows(TINY, record, choices, [lib_model()], placements)}
    assert rows['L1-seat-001']['ins'] == '101.0000,202.0000,0.0000,30.00,none'         # the INSERT's x and the staff flip
    assert rows['L1-seat-001']['frame'][:4] == pytest.approx((1.0, 0.0, 0.0, 1.0), abs=1e-9)
    half = {'L1-seat-001': {'x': 101.0, 'y': 202.0, 'turn': 30.0, 'flip': 'x', 'variant': 'mirrorY'}}
    rows = {r['id']: r for r in max_fv.model_rows(TINY, record, None, [lib_model()], half)}
    assert rows['L1-seat-001']['ins'] == '101.0000,202.0000,0.0000,210.00,none'        # x and y: a half turn
    assert rows['L1-seat-001']['frame'][:4] == pytest.approx((-1.0, 0.0, 0.0, -1.0), abs=1e-9)
    moved = rows['L1-seat-002']
    now = {'x': 10.0, 'y': 5.0, 'rot': 120.0}
    f = expected('L1-seat-002', None, 'insertion', now=now)
    assert moved['ins'] == f'{f["at"][0]:.4f},{f["at"][1]:.4f},0.0000,120.00,none'
    rb = 120.0                                                                         # a placed box: its folded turn
    p = {'x': 10.0, 'y': 5.0}
    assert world(moved, p, rb, (0.0, 0.0)) == pytest.approx(f['at'], abs=1e-9)


def test_choices_and_deleted_boxes_decide_the_rows() -> None:
    lib = [lib_model(), lib_model(key='m00000000c0de', name='Desk', families=('Desk',), original='Desk.glb')]
    record = {'heights': {'table': 800}, 'pieceEdits': {'L1-seat-002': {'removed': True}}}
    rows = max_fv.model_rows(TINY, record, {'pieces': {'L1-seat-001': 'box'}}, lib, {})
    assert [(r['id'], r['file']) for r in rows] == [('L1-table-001', 'Desk.max')]
    # a kind's choice comes after the library's family (R1): the seats keep their model; a family choice of 'box' does not
    seats = max_fv.model_rows(TINY, {'heights': {}}, {'kinds': {'seat': 'box'}, 'families': {'desk': 'box'}}, lib, {})
    assert [r['id'] for r in seats] == ['L1-seat-001', 'L1-seat-002']
    assert max_fv.model_rows(TINY, {'heights': {}}, {'families': {'mollie': 'box', 'desk': 'box'}}, lib, {}) == []


def test_the_additions_need_their_anchors_once() -> None:
    rows = max_fv.model_rows(TINY, {'heights': {}}, None, [lib_model()], {})
    with pytest.raises(StoreError, match='does not match its model'):
        max_fv.add_models(b'fn TT_furnAll =\r\n(\r\n)\r\n', 'TT', rows)
    with pytest.raises(StoreError, match='not plain ASCII'):
        max_fv.add_models('fn TT_furnAll = é\r\n'.encode('utf-8'), 'TT', rows)


# ---------------------------------------------------------------------------------------------------- the download
def bank_family(data: Path) -> tuple[str, int]:
    model = json.loads((data / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'model.json').read_text(encoding='utf-8'))
    family, count = Counter(p['family'] for p in model['furniture'] if p.get('family')).most_common(1)[0]
    return family, count


def add(client: TestClient, families: list[str], name: str = 'Mollie chair', original: str = 'Mollie chair.glb',
        seed: int = 30) -> dict:
    lib = Lib(client, {})
    body = lib.body(original=make_glb(triangles=seed), piece=make_glb(triangles=12), close=make_glb(triangles=24),
                    name=name, kind='seat', families=families)
    body['original']['name'] = original
    r = lib.create(body)
    assert r.status_code == 201, r.text
    return r.json()['model']


def script_of(client: TestClient) -> bytes:
    r = client.get(SCRIPT)
    assert r.status_code == 200, r.text[:300]
    return r.content


def test_a_version_whose_boxes_show_no_model_downloads_as_before(client: TestClient) -> None:
    before = script_of(client)
    add(client, ['No family of this drawing'])
    assert script_of(client) == before
    assert b'wtSwap' not in before


def test_the_script_gains_the_table_the_marks_and_the_button_with_every_stored_line_kept(client: TestClient,
                                                                                          data_copy: Path) -> None:
    before = script_of(client).decode('ascii')
    family, count = bank_family(data_copy)
    add(client, [family], original='Chair: "A685".glb')
    raw = script_of(client)
    after = raw.decode('ascii')                                                         # ASCII
    assert after.endswith('\r\n') and '\n' not in after.replace('\r\n', '')               # CRLF only
    px = re.search(r'^fn ([A-Za-z0-9]+)_furnAll =\r$', after, re.M).group(1)            # type: ignore[union-attr]
    rows = re.findall(rf'^    {px}_wtModelAdd "([^"]+)" "([^"]+)" "([^"]+)" "(insertion|centre)" \(matrix3 .*\)\r$', after, re.M)
    assert len(rows) == count and {r[1] for r in rows} == {'Chair_ _A685_.max'}
    for name in max_fv.FUNCTIONS:
        assert len(re.findall(rf'^fn {px}_{name} ', after, re.M)) == 1, name
    lines = after[:-2].split('\r\n')
    old = before[:-2].split('\r\n')
    it = iter(lines)
    assert all(any(x == y for y in it) for x in old)                                   # every stored line, in order
    assert lines.index(f'    {px}_wtModelMarks {px}_nodes') == lines.index(f'    {px}_wtMarkAll()') + 1
    assert lines.index(max_fv.SWAP_BUTTON) == lines.index(max_fv.SEND_BUTTON) + 1
    assert lines.index(f'    on wtSwap pressed do {px}_wtSwap()') == lines.index(f'    on wtSend pressed do {px}_wtSend()') + 1
    assert lines.index(f'fn {px}_wtSwap =') < lines.index(f'fn {px}_furnAll =')
    assert f'{count} of this version\'s furniture boxes show a model of the company' in after
    # the swap's own words: one merge per file, instances, the layer, the missing files named
    for word in ('getSavePath', 'mergeMAXFile full #select #mergeDups #renameMtlDups', 'cloneType:#instance',
                 '_Models")', 'Not found (or empty)', f'{px}_modelOf'):
        assert word in after, word
    for word in ('collapseStack', 'convertTo', 'addModifier', 'Editable_Poly'):                 # the boxes stay Box objects
        assert word not in max_fv.MODELS_BLOCK, word


def test_a_choice_of_box_and_a_deleted_box_leave_their_rows_out(client: TestClient, data_copy: Path) -> None:
    family, count = bank_family(data_copy)
    add(client, [family])
    model = json.loads((data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'model.json').read_text(encoding='utf-8'))
    ids = [p['id'] for p in model['furniture'] if p.get('family') == family]
    r = client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {ids[0]: {'removed': True}},
                                  'modelChoices': {'pieces': {ids[1]: 'box'}}})
    assert r.status_code == 200, r.text
    after = script_of(client).decode('ascii')
    added = re.findall(r'_wtModelAdd "([^"]+)"', after)
    assert len(added) == count - 2 and ids[0] not in added and ids[1] not in added
