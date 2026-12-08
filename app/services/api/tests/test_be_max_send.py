"""Box editing, step BE2 (docs/boxes/BE-DESIGN.md BE-2.9, BE-7.2, BE-10.4; docs/contract-issues/BE2.md): the Send reader,
readMaxSend (BEA-12). Every fixture of fixtures/boxes/max-send/cases.json (the scaffold's Send files for the bank's v2)
through the route: the counts, the refusals, the notes, the version read as; the full rows and proposed records of the
cases that decide something; Apply through the PUT and the same file read again; the file's checks (keys.json is all the
reader needs); the refusals the fixtures do not cover; and the 3D team's own files (BEA-18), skipped with a named reason
until they are here, failing under WT_INTEGRATION=1."""
from __future__ import annotations

import copy
import json
import math
import os
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES, read_json
from test_be_put import nulls
from walkthrough_api.jsonio import dumps_compact
from walkthrough_api.store.base import VersionDraft
from walkthrough_api.store.local import LocalStore

SEND = FIXTURES / 'boxes' / 'max-send'
TEAM = SEND / '3d-team'
P = '/api/projects'
URL = f'{P}/bank-sampeng/versions'
PRES = read_json(FIXTURES / 'presentation' / 'bank-sampeng-v2.json')
BANK = read_json(FIXTURES / 'models' / 'bank-v2.model.json')
MEMBERS = ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes')
#: BE0's names for the refusals in cases.json -> the reasons the reader answers (details.reason)
REASON = {'units-cm': 'not-metres'}


def send_file(name: str) -> dict[str, Any]:
    return json.loads((SEND / name).read_text(encoding='utf-8'))


def case_list() -> list[dict[str, Any]]:
    return read_json(SEND / 'cases.json')['cases']  # type: ignore[index,return-value]


def read(client: TestClient, file: Any, page: int = 2, **more: Any):
    return client.post(f'{URL}/{page}/furniture-max-send', json={'file': file, **more})


def apply(client: TestClient, answer: dict[str, Any], page: int = 2) -> dict[str, Any]:
    """Apply as the staff app does (BE-8.3): the whole proposed record through the PUT, If-Match = its revision."""
    p = answer['proposed']
    heights = p.get('heights') or client.get(f'{URL}/{page}/furniture-heights').json()['heights']
    body = {'heights': heights, **{k: p.get(k, [] if k in ('addedKinds', 'addedBoxes') else {}) for k in MEMBERS}}
    r = client.put(f'{URL}/{page}/furniture-heights', json=body, headers={'If-Match': f'"{answer["revision"]}"'})
    assert r.status_code == 200, r.text[:500]
    return r.json()


def add_v3(data: Path, shifted: bool = False) -> None:
    """A v3 made in the test from v2's files (the bank's v1 has no furniture): v2's model.json as stored (the same model
    sha1), or the model with every piece 10 cm east."""
    stored = (data / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'model.json').read_bytes()
    if shifted:
        model = copy.deepcopy(BANK)
        for p in model['furniture']:  # type: ignore[index]
            p['x'] = round(p['x'] + 0.1, 3)
        stored = dumps_compact(model)
    LocalStore(data).create_version('bank-sampeng', VersionDraft(label='v3', source_kind='cad', source_files=[],
                                                                 model_json=stored, stages_json=None,
                                                                 presentation=PRES))


def run_case(client: TestClient, data: Path, case: dict[str, Any]):
    if case['page'] == 3:
        add_v3(data, shifted='shifted' in case['name'])
    page = case['page']
    if case.get('appRecord'):
        r = client.put(f'{URL}/{page}/furniture-heights', json={'heights': {}, **case['appRecord'], 'kindEdits': {}})
        assert r.status_code == 200, r.text
    r = None
    for name in case['files']:
        r = read(client, send_file(name), page)
        if name in (case.get('apply') or []):
            assert r.status_code == 200, r.text[:400]
            apply(client, r.json(), page)
    return r


# ---------------------------------------------------------------------------------------------------- every fixture
@pytest.mark.parametrize('case', case_list(), ids=lambda c: c['name'])
def test_every_send_fixture(client: TestClient, data_copy: Path, case: dict[str, Any]) -> None:
    """BEA-12: the counts (BE-2.9's summary), the refusals, the notes' words and the version read as."""
    r = run_case(client, data_copy, case)
    exp = case['expect']
    if 'refused' in exp or 'invalid' in exp:
        code = 'max_send_refused' if 'refused' in exp else 'invalid_max_send'
        assert r.status_code == 422, r.text[:300]
        e = r.json()['error']
        reason = exp.get('refused') or exp.get('invalid')
        assert e['code'] == code and e['details']['reason'] == REASON.get(reason, reason) and e['message']
        if 'version' in exp:
            assert e['details']['version'] == exp['version']
        if 'move' in exp:
            assert all(abs(a - b) <= 0.005 for a, b in zip(e['details']['move'], exp['move'], strict=True))
        return
    assert r.status_code == 200, r.text[:500]
    a = r.json()
    assert a['counts'] == exp['counts']
    for word in exp.get('notes', []):
        assert any(word in n for n in a['notes']), (word, a['notes'])
    if 'readAs' in exp:
        assert {k: a['readAs'][k] for k in exp['readAs']} == exp['readAs']
    assert not nulls(a)                                                   # no null anywhere in the answer
    assert len({x['key'] for x in a['rows']}) == len(a['rows'])           # row keys are unique (keepApp names them)
    groups = [x['group'] for x in a['rows']]
    assert groups == sorted(groups, key=lambda g: g != 'conflict')       # conflicts first


# ---------------------------------------------------------------------------------------------------- full answers
def rows(answer: dict[str, Any]) -> list[tuple[Any, ...]]:
    return [(x['key'], x.get('id'), x.get('newId'), x['group'], x['what'], x['detail']) for x in answer['rows']]


def scene(answer: dict[str, Any]) -> dict[str, Any]:
    scenes = answer['proposed']['maxScenes']
    assert list(scenes) == ['k5f3a9c2e1b7d4']
    return scenes['k5f3a9c2e1b7d4']


def test_moved_in_full(client: TestClient) -> None:
    r = read(client, send_file('moved.json'))
    a = r.json()
    assert a['revision'] == 0 and a['sent'] == {'at': '2026-11-25T09:02:00', 'scene': 'bank_send_test.max',
                                                'maxVersion': '27000 2025'}
    assert a['readAs'] == {'version': 2, 'identity': 'point', 'why': "the scene's hidden point BB_WALKTHROUGH names v2"}
    assert rows(a) == [('L1-seat-004', 'L1-seat-004', None, 'change', ['moved'], 'moved 1.12 m')]
    row = a['rows'][0]
    assert row['kindLabel'] == 'Chair / stool' and row['floorName'] == 'Level 1' and row['family'].startswith('HermanMiller')
    seat4 = {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}
    assert a['proposed'] == {'pieceEdits': {'L1-seat-004': {'place': seat4}},
                             'maxScenes': {'k5f3a9c2e1b7d4': {'sent': '2026-11-25T09:02:00',
                                                              'boxes': {'L1-seat-004': [-1.147, 1.668, 90.0, 0.613, 0.535,
                                                                                        'L1']},
                                                              'gone': [], 'keys': {}}}}
    assert a['heights'] == [] and a['notes'] == []
    # applied, then the same file again: nothing would change (the scene's base is its maxScenes entry now)
    saved = apply(client, a)
    assert saved['pieceEdits'] == {'L1-seat-004': {'place': seat4}} and saved['revision'] == 1
    again = read(client, send_file('moved.json')).json()
    assert again['rows'] == [] and again['revision'] == 1 and again['proposed']['pieceEdits'] == saved['pieceEdits']


def test_copies_and_new_boxes(client: TestClient) -> None:
    a = read(client, send_file('copied-twice.json')).json()
    assert rows(a) == [('k5f3a9c2e1b7d4-1', None, 'L1-seat-901', 'change', ['added', 'copied'], 'copied from L1-seat-004'),
                       ('k5f3a9c2e1b7d4-2', None, 'L1-seat-902', 'change', ['added', 'copied'], 'copied from L1-seat-004')]
    fam = next(p for p in BANK['furniture'] if p['id'] == 'L1-seat-004')['family']  # type: ignore[index]
    boxes = a['proposed']['addedBoxes']
    assert [(b['id'], b['kind'], b['family'], b['copyOf'], b['by'], b['maxKey']) for b in boxes] == [
        ('L1-seat-901', 'seat', fam, 'L1-seat-004', 'max', 'k5f3a9c2e1b7d4-1'),
        ('L1-seat-902', 'seat', fam, 'L1-seat-004', 'max', 'k5f3a9c2e1b7d4-2')]
    assert a['proposed']['lastAdded'] == {'L1-seat': 902}
    assert scene(a)['keys'] == {'k5f3a9c2e1b7d4-1': 'L1-seat-901', 'k5f3a9c2e1b7d4-2': 'L1-seat-902'}
    n = read(client, send_file('new-on-layer.json')).json()
    assert rows(n) == [('k5f3a9c2e1b7d4-1', None, 'L1-seat-901', 'change', ['added'], 'added')]
    assert n['proposed']['addedBoxes'][0] == {'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'seat', 'x': 2.0, 'y': 1.0,
                                              'rot': 0.0, 'w': 0.6, 'd': 0.6, 'by': 'max',
                                              'maxKey': 'k5f3a9c2e1b7d4-1'}


def test_what_stands_on_what(client: TestClient) -> None:
    """Step 11: a computer that moved with its table follows it (no place of its own); one that stayed keeps its place;
    one kept while its table was deleted keeps its place (the placed exception: BE2's reading of R6)."""
    a = read(client, send_file('table-moved-with-computer.json')).json()
    assert rows(a) == [('L1-computer-002', 'L1-computer-002', None, 'follow', ['follows'], 'moves with its table / desk'),
                       ('L1-phone-001', 'L1-phone-001', None, 'follow', ['follows'], 'moves with its table / desk'),
                       ('L1-table-001', 'L1-table-001', None, 'change', ['moved'], 'moved 0.72 m')]
    assert list(a['proposed']['pieceEdits']) == ['L1-table-001']
    b = read(client, send_file('table-moved-without-computer.json')).json()
    assert [x['detail'] for x in b['rows'][:2]] == ['stays where it was; its table / desk moved'] * 2
    assert set(b['proposed']['pieceEdits']) == {'L1-computer-002', 'L1-phone-001', 'L1-table-001'}
    c = read(client, send_file('table-deleted-computer-kept.json')).json()
    assert rows(c) == [('L1-computer-001', 'L1-computer-001', None, 'follow', ['follows'],
                        'stays where it was; Table / desk L1-table-005 was deleted in 3ds Max'),
                       ('L1-table-005', 'L1-table-005', None, 'change', ['deleted'], 'deleted')]
    pe = c['proposed']['pieceEdits']
    assert pe['L1-table-005'] == {'removed': True} and set(pe['L1-computer-001']) == {'place'}
    assert scene(c)['gone'] == ['L1-table-005']
    saved = apply(client, c)
    view = client.get(f'{URL}/2').json()['overrides']
    assert view == saved and 'removed' not in saved['pieceEdits']['L1-computer-001']      # it stays


def test_conflicts_and_keep_app(client: TestClient) -> None:
    seat4 = {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}
    assert client.put(f'{URL}/2/furniture-heights', json={'heights': {}, 'pieceEdits': {'L1-seat-004': {'place': seat4}},
                                                          'kindEdits': {}}).status_code == 200
    file = send_file('app-moved-max-deleted.json')
    a = read(client, file).json()
    # the scene's own record of where it built the box went with the box: the app's move may predate the build (BER R1-9)
    assert rows(a) == [('L1-seat-004', 'L1-seat-004', None, 'conflict', ['deleted'],
                        '3ds Max: deleted; the app: moved 1.12 m (the change in the app may be from before the scene '
                        'was built)')]
    assert a['rows'][0]['keepApp'] is False and a['proposed']['pieceEdits'] == {'L1-seat-004': {'removed': True,
                                                                                               'place': seat4}}
    k = read(client, file, keepApp=['L1-seat-004']).json()
    assert k['rows'][0]['keepApp'] is True and k['proposed']['pieceEdits'] == {'L1-seat-004': {'place': seat4}}
    assert scene(k)['gone'] == ['L1-seat-004']                       # the scene's state is recorded either way


def test_heights_per_kind(client: TestClient) -> None:
    one = read(client, send_file('scaled-uniform-0.9.json')).json()
    assert one['heights'] == [] and any('L1-seat-004 has its own height in 3ds Max (405 mm)' in n for n in one['notes'])
    file = send_file('height-changed.json')
    a = read(client, file).json()
    assert a['heights'] == [{'kind': 'seat', 'label': 'Chair / stool', 'maxMm': 480, 'appMm': 450, 'take': False}]
    assert 'heights' not in a['proposed'] and a['rows'] == []
    t = read(client, file, takeHeights=['seat']).json()
    assert t['heights'][0]['take'] is True and t['proposed']['heights'] == {'seat': 480}
    assert apply(client, t)['heights'] == {'seat': 480}
    assert read(client, file).json()['heights'] == []                # the app's height is 3ds Max's now
    # a scene whose seats are still 450 mm now differs from the app's 480 mm: a height row, 3ds Max's 450
    back = read(client, send_file('scaled-uniform-0.9.json')).json()
    assert back['heights'] == [{'kind': 'seat', 'label': 'Chair / stool', 'maxMm': 450, 'appMm': 480, 'take': False}]


def test_a_second_send_and_a_deleted_max_box(client: TestClient) -> None:
    first = read(client, send_file('second-send-1.json')).json()
    apply(client, first)
    second = read(client, send_file('second-send-2.json')).json()
    assert [(x['key'], x['group'], x['what']) for x in second['rows']] == [('L1-seat-004', 'change', ['moved']),
                                                                         ('L1-seat-020', 'change', ['moved'])]
    assert scene(second)['boxes']['L1-seat-004'][1] == pytest.approx(2.168)


def test_a_scene_not_saved_gives_a_key_again(client: TestClient) -> None:
    """Step 7's place fallback: a key given again by a scene not saved after the last Send names the added box only when
    it stands in that box's place; else that box was deleted and the row is a new box (BE0's reading, confirmed)."""
    apply(client, read(client, send_file('not-saved-other-1.json')).json())
    a = read(client, send_file('not-saved-other-2.json')).json()
    assert rows(a) == [('L1-seat-901', 'L1-seat-901', None, 'change', ['deleted'], 'deleted'),
                       ('k5f3a9c2e1b7d4-1', None, 'L1-seat-902', 'change', ['added'], 'added')]
    assert [b['id'] for b in a['proposed']['addedBoxes']] == ['L1-seat-902']
    assert scene(a)['keys'] == {'k5f3a9c2e1b7d4-1': 'L1-seat-902'}


def test_a_later_version_and_one_with_the_same_model(client: TestClient, data_copy: Path) -> None:
    file = send_file('later-version.json')
    e = read(client, file).json()['error']
    assert e['details'] == {'reason': 'later-version', 'version': 3} and e['message'] == 'This file is from v3: open v3 ' \
                                                                                           'to read it.'
    add_v3(data_copy)                                                     # v3: v2's files again (the same model sha1)
    a = read(client, file, 3).json()
    assert a['readAs']['version'] == 3 and a['counts'] == {k: 0 for k in a['counts']}
    b = read(client, send_file('moved.json'), 3).json()                  # a v2 file on v3: the ids as they are
    assert b['readAs']['version'] == 2 and rows(b)[0][:4] == ('L1-seat-004', 'L1-seat-004', None, 'change')


# ---------------------------------------------------------------------------------------------------- the file's checks
def test_the_reader_needs_nothing_outside_keys_json(client: TestClient) -> None:
    """BEA-12: a file cut down to the keys keys.json names reads the same; a key it does not name is ignored."""
    keys = read_json(SEND / 'keys.json')
    file = send_file('copied-twice.json')
    cut = {k: file[k] for k in keys['file']}  # type: ignore[index]
    cut['script'] = {k: file['script'][k] for k in keys['script']}  # type: ignore[index]
    cut['point'] = {k: file['point'][k] for k in keys['point']}  # type: ignore[index]
    cut['levels'] = [{k: lv[k] for k in keys['level']} for lv in file['levels']]  # type: ignore[index]
    cut['rows'] = [{k: r[k] for k in keys['row']} for r in file['rows']]  # type: ignore[index]
    full = read(client, file).json()
    assert read(client, cut).json() == full
    more = {**file, 'extra': 1, 'rows': [{**r, 'later': True} for r in file['rows']]}
    assert read(client, more).json() == full


def test_files_that_are_not_send_files(client: TestClient) -> None:
    base = send_file('built.json')

    def reason(file: Any) -> tuple[int, str, str]:
        r = read(client, file)
        e = r.json().get('error') or {}
        return r.status_code, e.get('code', ''), (e.get('details') or {}).get('reason', '')

    assert reason({**base, 'format': 'other'}) == (422, 'invalid_max_send', 'not-a-send-file')
    assert reason({k: v for k, v in base.items() if k != 'rows'}) == (422, 'invalid_max_send', 'bad-field')
    assert reason({**base, 'levels': 'L1'}) == (422, 'invalid_max_send', 'bad-field')
    bad_row = {**base['rows'][0], 'tm': [[1, 0, 0], [0, 1, 0], [0, 0, 1]]}
    assert reason({**base, 'rows': [bad_row]}) == (422, 'invalid_max_send', 'bad-field')
    null_row = {**base['rows'][0], 'tm': [[1, 0, 0], [0, 1, 0], [0, 0, 1], [None, 0, 0]]}
    assert reason({**base, 'rows': [null_row]}) == (422, 'invalid_max_send', 'not-finite')
    assert reason({**base, 'rows': [{**base['rows'][0], 'built': '1 2 3'}]}) == (422, 'invalid_max_send', 'bad-field')
    # a body that is not {file} is FastAPI's own 422; a version without furniture 404 no_furniture
    assert client.post(f'{URL}/2/furniture-max-send', json={'file': base, 'other': 1}).status_code == 422
    r = client.post(f'{URL}/1/furniture-max-send', json={'file': base})
    assert r.status_code == 404 and r.json()['error']['code'] == 'no_furniture'
    assert client.post(f'{P}/nope/versions/1/furniture-max-send', json={'file': base}).status_code == 404


def test_refusals_the_fixtures_do_not_cover(client: TestClient, data_copy: Path) -> None:
    base = send_file('built.json')
    point9 = {**base, 'point': {**base['point'], 'version': 1}}            # v1 exists, its model is another
    e = read(client, point9).json()['error']
    assert e['code'] == 'max_send_refused' and e['details']['reason'] == 'no-model'
    LocalStore(data_copy).delete_version('bank-sampeng', 1)                # a deleted version
    e = read(client, point9).json()['error']
    assert e['details'] == {'reason': 'no-version', 'version': 1}
    # a scene whose boxes are not v2's: more than 2 % of the id rows of another family
    other = copy.deepcopy(base)
    for r in other['rows'][:10]:
        r['family'] = 'Another family'
    e = read(client, other).json()['error']
    assert e['details']['reason'] == 'not-this-version' and e['details']['version'] == 2
    few = copy.deepcopy(base)
    few['rows'][0]['family'] = 'Another family'                            # 1 of 185: within 2 %
    assert read(client, few).status_code == 200


def test_a_scene_built_before_the_button_read_as_another_version(client: TestClient, data_copy: Path) -> None:
    """Step 2 for identity 'script': a v3 whose boxes fit the scene clearly better is chosen (the same model, the place
    test equal: v2 stays); staff can choose with asVersion."""
    add_v3(data_copy, shifted=True)
    file = send_file('no-marks.json')
    # read as v2 (it fits better), none of its boxes is found in v3 (moved 10 cm): it would delete v3's every box, so it
    # is refused, naming the version it was read as, which staff can change (the review BER, R3-1, R2-5)
    e = read(client, file, 3).json()['error']
    assert e['details'] == {'reason': 'no-boxes', 'version': 2, 'identity': 'script'} and 'read as v2' in e['message']
    b = read(client, file, 3, asVersion=3)
    assert b.status_code == 200 and b.json()['readAs'] == {'version': 3, 'identity': 'script',
                                                           'why': 'chosen on the panel: v3'}


# ---------------------------------------------------------------------------------------------------- the 3D team (BEA-18)
def test_the_3d_teams_file(client: TestClient) -> None:
    """BEA-18: the 3D team's own Send files from 3ds Max 2025 (step BEM puts them in fixtures/boxes/max-send/3d-team/,
    each `<name>.json` with, when the team noted what they did, `<name>.expect.json` holding the counts). Until then
    this is skipped with its reason; under WT_INTEGRATION=1 it fails, so the round trip is not called done without
    them."""
    files = sorted(p for p in TEAM.glob('*.json') if not p.name.endswith('.expect.json')) if TEAM.is_dir() else []
    if not files:
        reason = ("BEA-18: the 3D team's own Send files are not here yet (fixtures/boxes/max-send/3d-team/): the team "
                  'runs docs/boxes/for-3d-team/FOR_3D_TEAM.md in 3ds Max 2025; step BEM adds their files')
        if os.environ.get('WT_INTEGRATION') == '1':
            pytest.fail(reason)
        pytest.skip(reason)
    for path in files:
        file = json.loads(path.read_text(encoding='utf-8'))
        r = read(client, file)
        assert r.status_code == 200, (path.name, r.text[:400])
        a = r.json()
        assert not nulls(a), path.name
        want = path.with_name(path.stem + '.expect.json')
        if want.is_file():
            exp = json.loads(want.read_text(encoding='utf-8'))
            assert a['counts'] == {**a['counts'], **exp.get('counts', {})}, path.name


def test_geometry_from_object_transforms() -> None:
    """Step 4 by itself: sizes from the Box's own sizes times the row lengths, the turn from row 1, a uniform 0.9 scale is
    not tilted, a mirror is noted, a skew and a tilt are flagged."""
    from walkthrough_api import max_send

    c, s = math.cos(math.radians(30)), math.sin(math.radians(30))
    g = max_send.geometry([[c, s, 0], [-s, c, 0], [0, 0, 1], [5, 6, 0.75]], [1.0, 0.5, 0.45], None, (1.0, 2.0))
    assert g.place == {'x': 4.0, 'y': 4.0, 'rot': 30.0, 'w': 1.0, 'd': 0.5} and g.h == pytest.approx(0.45)
    assert not (g.tilted or g.skewed or g.mirrored)
    u = max_send.geometry([[0.9, 0, 0], [0, 0.9, 0], [0, 0, 0.9], [0, 0, 0]], [1.0, 0.5, 0.45], None, (0, 0))
    assert u.place == {'x': 0.0, 'y': 0.0, 'rot': 0.0, 'w': 0.9, 'd': 0.45} and not u.tilted and u.h == pytest.approx(0.405)
    m = max_send.geometry([[-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]], [1.0, 0.5, 0.45], None, (0, 0))
    assert m.mirrored and m.place is not None and m.place['rot'] == 180.0       # the real turn (no fold since WO-4): the reader compares modulo the fold
    t = math.radians(5)
    assert max_send.geometry([[1, 0, 0], [0, math.cos(t), math.sin(t)], [0, -math.sin(t), math.cos(t)], [0, 0, 0]],
                             [1, 1, 1], None, (0, 0)).tilted
    assert max_send.geometry([[1, 0, 0], [0.1, 1, 0], [0, 0, 1], [0, 0, 0]], [1, 1, 1], None, (0, 0)).skewed
    # not a Box: the bbox in the tm's frame, its extents times the row lengths, its bottom centre through tm
    b = max_send.geometry([[2, 0, 0], [0, 1, 0], [0, 0, 1], [10, 0, 0]], None, [[-0.5, -0.25, 0], [0.5, 0.25, 0.8]], (0, 0))
    assert b.place == {'x': 10.0, 'y': 0.0, 'rot': 0.0, 'w': 2.0, 'd': 0.5} and b.h == pytest.approx(0.8)
