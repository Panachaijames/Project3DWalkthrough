"""Box editing, the review step BER (docs/contract-issues/BER.md): one test per finding of the four reviewers that was
fixed in the API (the Send reader, the carry, the PUT, the downloads), each written first as the reviewer's scenario
(failing before the fix) and kept as its proof. The finding's id is in each test's name."""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import make_client, read_json
from test_be_max_send import BANK, PRES, URL, add_v3, apply, read, rows, send_file
from test_be_put import CUSTOM, err, full, nulls
from walkthrough_api import furniture_edits as fe
from walkthrough_api.bodyguard import limit_for
from walkthrough_api.jsonio import dumps_compact
from walkthrough_api.store.base import VersionDraft
from walkthrough_api.store.local import LocalStore

HEIGHTS = f'{URL}/2/furniture-heights'
CHAIR = {'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'seat', 'x': 2.0, 'y': 1.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6, 'by': 'app'}
COMPUTER2 = {'x': -1.411, 'y': -3.677, 'rot': 23.99, 'w': 0.737, 'd': 0.428}       # L1-computer-002 turned -90 in the app


def row_of(f: dict[str, Any], rid: str) -> dict[str, Any]:
    return next(r for r in f['rows'] if r['id'] == rid)


def mark(x: float, y: float, z: float = 0.0, w: float = 0.6, d: float = 0.6, h: float = 0.45) -> str:
    return f'1.00000 0.00000 0.00000 -0.00000 1.00000 0.00000 0.00000 0.00000 1.00000 {x:.5f} {y:.5f} {z:.5f} ' \
           f'{w:.5f} {d:.5f} {h:.5f}'


def added_row(rid: str, at: tuple[float, float], now: tuple[float, float], node: int = 9001) -> dict[str, Any]:
    """The row of an added box built from a download (A writes its line with its id) and found at `now` in 3ds Max."""
    floor, kind, n = rid.split('-')
    return {'id': rid, 'key': None, 'keyNew': False, 'copyOf': None, 'node': node,
            'name': f'BB_{floor}_Furn_{kind}_{n}_none', 'builtName': f'BB_{floor}_Furn_{kind}_{n}_none',
            'layer': f'BB_{floor}_Furn_{kind.capitalize()}', 'cls': 'Box', 'family': 'none', 'furnKind': kind,
            'floorProp': 1, 'floorNow': 1, 'built': mark(*at), 'tm': [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0],
                                                                       [now[0], now[1], 0.0]],
            'wlh': [0.6, 0.6, 0.45], 'bbox': None, 'hidden': False}


def with_rows(name: str, extra: list[dict[str, Any]], built: list[str] | None = None, drop: tuple[str, ...] = ()
              ) -> dict[str, Any]:
    f = send_file(name)
    f['rows'] = [r for r in f['rows'] if r['id'] not in drop] + extra
    if built:
        f['point']['built'] = [*f['point']['built'], *built]
    return f


def put(client: TestClient, page: int = 2, revision: int | None = None, **members: Any) -> dict[str, Any]:
    headers = {'If-Match': f'"{revision}"'} if revision is not None else {}
    r = client.put(f'{URL}/{page}/furniture-heights', json=full(**members), headers=headers)
    assert r.status_code == 200, r.text[:400]
    return r.json()


def keys_unique(a: dict[str, Any]) -> bool:
    return len({x['key'] for x in a['rows']}) == len(a['rows'])


def rows_of(a: dict[str, Any], pid: str) -> list[tuple[str, str]]:
    return [(x['group'], x['detail']) for x in a['rows'] if x.get('id') == pid or x['key'] == pid]


# ---------------------------------------------------------------------------------------------------- R1-2 / R4-1
def test_r1_2_and_r4_1_a_dependent_the_app_changed_keeps_the_app_s_edit(client: TestClient) -> None:
    """Step 11 acts only on dependents the app did not change since the base: a computer the app turned stays turned
    when 3ds Max moved its table without it (kept), and with it (a conflict: 3ds Max's side follows the table, "App's"
    keeps the app's turn); one row per box."""
    put(client, pieceEdits={'L1-computer-002': {'place': COMPUTER2}})
    a = read(client, send_file('table-moved-without-computer.json')).json()
    assert keys_unique(a), rows(a)
    assert rows_of(a, 'L1-computer-002') == [('kept', 'changed in the app since: kept')]
    assert a['proposed']['pieceEdits']['L1-computer-002'] == {'place': COMPUTER2}
    b = read(client, send_file('table-moved-with-computer.json')).json()
    assert keys_unique(b), rows(b)
    assert [g for g, _ in rows_of(b, 'L1-computer-002')] == ['conflict']
    assert 'place' not in b['proposed']['pieceEdits'].get('L1-computer-002', {})      # 3ds Max's: it follows its table
    k = read(client, send_file('table-moved-with-computer.json'), keepApp=['L1-computer-002']).json()
    assert keys_unique(k) and k['proposed']['pieceEdits']['L1-computer-002'] == {'place': COMPUTER2}


def test_r1_2_b_a_kept_dependent_of_a_deleted_table_keeps_the_app_s_move(client: TestClient) -> None:
    moved = {'x': -1.408, 'y': 4.692, 'rot': 113.99, 'w': 0.737, 'd': 0.428}
    put(client, pieceEdits={'L1-computer-001': {'place': moved}})
    a = read(client, send_file('table-deleted-computer-kept.json')).json()
    assert keys_unique(a), rows(a)
    assert rows_of(a, 'L1-computer-001') == [('kept', 'changed in the app since: kept')]
    pe = a['proposed']['pieceEdits']
    assert pe['L1-computer-001'] == {'place': moved} and pe['L1-table-005'] == {'removed': True}


# ---------------------------------------------------------------------------------------------------- R1-1
def test_r1_1_an_added_box_deleted_in_the_app_and_moved_in_3ds_max(client: TestClient) -> None:
    """An added box built from a download, deleted in the app since: the file is read (no 422); unchanged it is kept
    deleted; moved, a conflict whose 3ds Max side brings the box back under its own id (the PUT takes it, R4-3)."""
    put(client, addedBoxes=[CHAIR], lastAdded={'L1-seat': 901})
    gone = put(client, revision=1)                                     # deleted in the app (and saved)
    assert 'addedBoxes' not in gone and gone['lastAdded'] == {'L1-seat': 901}
    same = with_rows('built.json', [added_row('L1-seat-901', (2.0, 1.0), (2.0, 1.0))], built=['L1-seat-901'])
    s = read(client, same).json()
    assert rows_of(s, 'L1-seat-901') == [('kept', 'deleted in the app since: kept')] and 'addedBoxes' not in s['proposed']
    moved = with_rows('built.json', [added_row('L1-seat-901', (2.0, 1.0), (3.0, 1.0))], built=['L1-seat-901'])
    r = read(client, moved)
    assert r.status_code == 200, r.text[:400]
    a = r.json()
    assert rows_of(a, 'L1-seat-901') == [('conflict', '3ds Max: moved 1.00 m; the app: deleted')] and keys_unique(a)
    back = a['proposed']['addedBoxes']
    assert [(b['id'], b['x'], b['y'], b['kind'], b['by']) for b in back] == [('L1-seat-901', 3.0, 1.0, 'seat', 'max')]
    assert 'L1-seat-901' not in a['proposed'].get('pieceEdits', {})
    k = read(client, moved, keepApp=['L1-seat-901']).json()
    assert 'addedBoxes' not in k['proposed']
    saved = apply(client, a)                                            # the old id under a current If-Match: taken
    assert [b['id'] for b in saved['addedBoxes']] == ['L1-seat-901']
    assert read(client, moved).json()['rows'] == []                     # the same file again: nothing


# ---------------------------------------------------------------------------------------------------- R1-3
def test_r1_3_a_box_made_in_3ds_max_then_deleted_in_the_app(client: TestClient) -> None:
    """A box made in 3ds Max and applied, then deleted in the app: the next Send from the same scene keeps it deleted
    (unchanged in 3ds Max) or is a conflict (changed there), never a new box."""
    first = send_file('max-box-deleted-1.json')
    saved = apply(client, read(client, first).json())
    assert [(b['id'], b['maxKey']) for b in saved['addedBoxes']] == [('L1-seat-901', 'k5f3a9c2e1b7d4-1')]
    put(client, revision=saved['revision'], lastAdded=saved['lastAdded'], maxScenes=saved['maxScenes'])
    again = copy.deepcopy(first)
    for r in again['rows']:
        if r['key']:
            r['keyNew'] = False
    a = read(client, again).json()
    assert rows_of(a, 'k5f3a9c2e1b7d4-1') == [('kept', 'deleted in the app since: kept')], rows(a)
    assert 'addedBoxes' not in a['proposed'] and a['counts']['added'] == 0
    for r in again['rows']:
        if r['key']:
            r['tm'][3][0] += 1.0
    m = read(client, again).json()
    assert [g for g, _ in rows_of(m, 'k5f3a9c2e1b7d4-1')] == ['conflict'] and keys_unique(m)
    assert [(b['id'], b['x'], b['maxKey']) for b in m['proposed']['addedBoxes']] == [('L1-seat-901', 3.0,
                                                                                     'k5f3a9c2e1b7d4-1')]
    # copies the same way
    c = read(client, send_file('copied-twice.json')).json()
    sc = apply(client, c)
    put(client, revision=sc['revision'], lastAdded=sc['lastAdded'], maxScenes=sc['maxScenes'],
        pieceEdits=sc.get('pieceEdits', {}))
    twice = send_file('copied-twice.json')
    for r in twice['rows']:
        r['keyNew'] = False
    t = read(client, twice).json()
    assert [x['group'] for x in t['rows']] == ['kept', 'kept'] and t['counts']['copies'] == 0, rows(t)


# ---------------------------------------------------------------------------------------------------- R1-4
def with_basement() -> dict[str, Any]:
    """v2's model with a basement added in front: the floors' keys move by list position (L1 -> L2, L2 -> L3), as a new
    draft takes them (piece_edits.floor_map's docstring)."""
    m = copy.deepcopy(BANK)
    ren = {'L1': 'L2', 'L2': 'L3'}
    floors = []
    for f in m['floors']:
        floors.append({**f, 'key': ren[f['key']]})
    base = {**m['floors'][0], 'key': 'L1', 'name': 'Basement', 'level': -3.7}
    m['floors'] = [base, *floors]
    for p in m['furniture']:
        p['floor'] = ren[p['floor']]
        p['id'] = ren[p['id'][:2]] + p['id'][2:]
        if p.get('on'):
            p['on'] = ren[p['on'][:2]] + p['on'][2:]
    return m


def test_r1_4_an_earlier_version_s_file_reads_in_this_version_s_floor_keys(client: TestClient, data_copy: Path) -> None:
    store = LocalStore(data_copy)
    store.create_version('bank-sampeng', VersionDraft(label='v3', source_kind='cad', source_files=[],
                                                      model_json=dumps_compact(with_basement()), stages_json=None,
                                                      presentation=PRES))
    a = read(client, send_file('moved.json'), 3).json()
    assert a['readAs']['version'] == 2
    assert rows(a) == [('L2-seat-004', 'L2-seat-004', None, 'change', ['moved'], 'moved 1.12 m')], rows(a)
    assert a['proposed']['pieceEdits'] == {'L2-seat-004': {'place': {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613,
                                                                      'd': 0.535}}}
    assert a['counts']['kept'] == 0 and a['counts']['conflicts'] == 0
    up = send_file('to-level-2.json')                                   # a box moved up a floor: P's key for Level 2
    u = read(client, up, 3).json()
    assert [x['detail'] for x in u['rows']] == ['to Level 2'] and u['rows'][0]['id'].startswith('L2-')
    pl = next(iter(u['proposed']['pieceEdits'].values()))['place']
    assert pl['floor'] == 'L3'


# ---------------------------------------------------------------------------------------------------- R1-5
def test_r1_5_an_earlier_version_s_added_ids_are_not_this_version_s(client: TestClient, data_copy: Path) -> None:
    """v3 made from v2's files without the carry: v2's added box 901 is not v3's own 901."""
    put(client, addedBoxes=[CHAIR], lastAdded={'L1-seat': 901})
    add_v3(data_copy)
    sofa = {**CHAIR, 'kind': 'sofa', 'x': 4.0, 'y': 0.6, 'name': "v3's own sofa"}
    put(client, page=3, addedBoxes=[sofa], lastAdded={'L1-sofa': 900, 'L1-seat': 901})
    moved = with_rows('built.json', [added_row('L1-seat-901', (2.0, 1.0), (3.0, 1.0))], built=['L1-seat-901'])
    a = read(client, moved, 3).json()
    assert a['readAs']['version'] == 2 and 'L1-seat-901' not in {x.get('id') for x in a['rows'] if x['group'] != 'not-applied'}
    assert a['proposed']['addedBoxes'] == [sofa | {'x': 4.0, 'y': 0.6}]
    deleted = send_file('built.json')
    deleted['point']['built'] = [*deleted['point']['built'], 'L1-seat-901']
    d = read(client, deleted, 3).json()
    assert d['counts']['deleted'] == 0 and d['proposed']['addedBoxes'][0]['id'] == 'L1-seat-901'


def test_r1_5_a_carried_added_box_is_found_and_one_minted_after_the_split_is_not(client: TestClient,
                                                                                  data_copy: Path) -> None:
    put(client, addedBoxes=[CHAIR], lastAdded={'L1-seat': 901})
    stored = (data_copy / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'model.json').read_bytes()
    LocalStore(data_copy).create_version('bank-sampeng', VersionDraft(label='v3', source_kind='cad', source_files=[],
                                                                      model_json=stored, stages_json=None,
                                                                      presentation=PRES, carry_overrides_from=2))
    rec = read_json(data_copy / 'projects' / 'bank-sampeng' / 'versions' / '3' / 'source' / 'carried-edits.json')
    assert rec['addedIds'] == {'L1-seat-901': 'L1-seat-901'}            # every carried added box, kept or minted again
    v2 = client.get(HEIGHTS).json()
    put(client, revision=v2['revision'], addedBoxes=[CHAIR, {**CHAIR, 'id': 'L1-seat-902', 'x': 2.0, 'y': 3.0}],
        lastAdded={'L1-seat': 902})
    v3 = client.get(f'{URL}/3/furniture-heights').json()
    v3box = {**CHAIR, 'id': 'L1-seat-902', 'kind': 'sofa', 'x': 5.0, 'y': 3.0}
    put(client, page=3, revision=v3['revision'], addedBoxes=[CHAIR, v3box], lastAdded={'L1-seat': 902, 'L1-sofa': 900})
    # v2's scene: both built; 3ds Max moved 901 and deleted 902
    f = with_rows('built.json', [added_row('L1-seat-901', (2.0, 1.0), (2.5, 1.0))], built=['L1-seat-901', 'L1-seat-902'])
    a = read(client, f, 3).json()
    assert a['counts']['deleted'] == 0, rows(a)
    ids = [(b['id'], b['x']) for b in a['proposed']['addedBoxes']]
    assert ids == [('L1-seat-901', 2.5), ('L1-seat-902', 5.0)], ids


# ---------------------------------------------------------------------------------------------------- R1-7, R1-8
def test_r1_7_the_candidate_is_never_a_box_the_new_drawing_did_not_move() -> None:
    old = copy.deepcopy(BANK)
    rec = {'pieceEdits': {'L1-seat-017': {'name': 'Mollie chair'}}}
    for far, want in ((1.5, None), (0.5, 'L1-seat-017')):
        new = copy.deepcopy(BANK)
        next(p for p in new['furniture'] if p['id'] == 'L1-seat-017')['x'] += far
        _parts, record = fe.carry(old, rec, new, 2)
        row = next(r for r in record['notCarried'] if r['id'] == 'L1-seat-017')
        assert row.get('candidate') == want, (far, row)


def test_r1_8_apply_my_edit_carries_the_kind_it_names() -> None:
    old = copy.deepcopy(BANK)
    boss = {**CUSTOM, 'label': 'Boss chair'}
    rec = {'pieceEdits': {'L1-seat-011': {'kind': 'custom-1', 'name': 'Boss'}}, 'addedKinds': [boss],
           'lastAdded': {'custom': 1}}
    new = copy.deepcopy(BANK)
    next(p for p in new['furniture'] if p['id'] == 'L1-seat-011')['x'] += 0.3
    parts, record = fe.carry(old, rec, new, 2, {'custom-1': 1150})
    row = next(r for r in record['notCarried'] if r['id'] == 'L1-seat-011')
    assert row['candidate'] == 'L1-seat-011' and row['edit'] == {'kind': 'custom-1', 'name': 'Boss'}
    assert [a['key'] for a in parts['addedKinds']] == ['custom-1'] and 'kindsDropped' not in record
    assert parts['heights'] == {'custom-1': 1150}


# ---------------------------------------------------------------------------------------------------- R1-9
def test_r1_9_a_box_moved_in_the_app_before_the_build_and_deleted_in_3ds_max(client: TestClient) -> None:
    seat4 = {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}
    put(client, pieceEdits={'L1-seat-004': {'place': seat4}})
    a = read(client, with_rows('built.json', [], drop=('L1-seat-004',))).json()
    assert [x['group'] for x in a['rows']] == ['conflict']
    assert a['rows'][0]['detail'].endswith('(the change in the app may be from before the scene was built)')


# ---------------------------------------------------------------------------------------------------- R3-1
def test_r3_1_a_scene_without_the_version_s_boxes_is_refused(client: TestClient) -> None:
    """Changed on purpose on 8 Dec (the stopped check's F4, docs/FOCUS-AND-RISKS.md): R3-1 also refused a pre-button scene
    that holds fewer than half of the version's boxes; now only a scene that holds none of them is refused (it would
    delete every box). One that holds some but fewer than half is read, with a note first (test_h4_f4_...)."""
    empty = send_file('no-marks.json')
    empty['rows'] = []
    e = err(read(client, empty), 422, 'max_send_refused')
    assert e['details']['reason'] == 'no-boxes' and 'Furniture boxes only' in e['message']
    half = send_file('no-marks.json')
    half['rows'] = half['rows'][:80]
    h = read(client, half)                                              # was refused (the old half rule): now read
    assert h.status_code == 200, h.text[:300]
    assert h.json()['notes'][0].startswith("This scene holds 80 of v2's 185 furniture boxes and does not say which were "
                                           'built: the other 105 are listed as deleted.')
    assert read(client, send_file('no-marks.json')).status_code == 200


# ---------------------------------------------------------------------------------------------------- R3-3
def test_r3_3_a_saved_scene_built_before_the_button_keeps_its_script_identity(client: TestClient,
                                                                              data_copy: Path) -> None:
    f = send_file('no-marks.json')
    f['point']['madeBySend'] = False                                    # the second Send of the saved scene
    a = read(client, f).json()
    assert a['readAs']['identity'] == 'script' and a['counts']['moved'] == 1
    add_v3(data_copy)
    b = read(client, f, 3, asVersion=3).json()
    assert b['readAs'] == {'version': 3, 'identity': 'script', 'why': 'chosen on the panel: v3'}


# ---------------------------------------------------------------------------------------------------- R3-4
def test_r3_4_a_centred_build_without_its_datum(client: TestClient) -> None:
    f = send_file('moved.json')
    sx, sy = -1.212, -0.348
    for r in f['rows']:
        r['tm'][3][0] += sx
        r['tm'][3][1] += sy
        nums = r['built'].split()
        nums[9], nums[10] = f'{float(nums[9]) + sx:.5f}', f'{float(nums[10]) + sy:.5f}'
        r['built'] = ' '.join(nums)
    f['datum'] = None
    a = read(client, f).json()
    assert rows(a) == [('L1-seat-004', 'L1-seat-004', None, 'change', ['moved'], 'moved 1.12 m')], rows(a)
    assert a['proposed']['pieceEdits']['L1-seat-004']['place'] == {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613,
                                                                    'd': 0.535}
    assert any('measured from the boxes' in n for n in a['notes']), a['notes']


# ---------------------------------------------------------------------------------------------------- R3-5
def test_r3_5_a_scene_whose_hidden_point_was_missing(client: TestClient) -> None:
    f = send_file('built.json')
    f['point'] = {**f['point'], 'madeBySend': True, 'built': [], 'sceneKey': 'k9a9a9a9a9a9a9', 'nextKey': 1}
    f['rows'] = [r for r in f['rows'] if r['id'] != 'L1-seat-004']
    row_of(f, 'L1-seat-005')['tm'][3][0] += 1.0
    a = read(client, f).json()
    assert a['counts']['moved'] == 1 and a['counts']['deleted'] == 0
    assert not any('built before the button' in n for n in a['notes'])
    assert any('hidden point BB_WALKTHROUGH was missing' in n for n in a['notes']), a['notes']


# ---------------------------------------------------------------------------------------------------- R3-6
def test_r3_6_a_new_box_takes_the_floor_it_stands_on(client: TestClient) -> None:
    f = send_file('new-on-layer.json')
    new = next(r for r in f['rows'] if r['key'])
    new['tm'][3][2] = 3.7                                                # on L1's layer, at Level 2's height
    a = read(client, f).json()
    assert rows(a) == [('k5f3a9c2e1b7d4-1', None, 'L2-seat-901', 'change', ['added'], 'added')], rows(a)
    assert any("on Level 1's layer" in n for n in a['notes']), a['notes']
    apply(client, a)
    new['keyNew'] = False
    new['floorNow'] = 2
    assert read(client, f).json()['rows'] == []                          # the next Send: nothing changed


# ---------------------------------------------------------------------------------------------------- R3-7
def test_r3_7_a_box_that_is_no_longer_a_box(client: TestClient) -> None:
    f = send_file('built.json')
    r = row_of(f, 'L1-computer-002')
    tm = r['tm']
    # collapsed, its turn kept in the transform: read from its bounding box in the transform's frame, with a note
    r.update(cls='Editable_Mesh', wlh=None, bbox=[[-0.3685, -0.214, 0.0], [0.3685, 0.214, 0.45]])
    a = read(client, f).json()
    assert a['rows'] == [] and any('L1-computer-002 is not a Box any more (Editable_Mesh)' in n for n in a['notes'])
    # Reset XForm then collapsed: the transform world-aligned, the box read from its world box: not applied
    r.update(cls='Editable_Poly', tm=[[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], tm[3]],
             bbox=[[-0.4255, -0.4237, 0.0], [0.4255, 0.4237, 0.45]])
    b = read(client, f).json()
    assert [(x['id'], x['group']) for x in b['rows']] == [('L1-computer-002', 'not-applied')], rows(b)
    assert 'L1-computer-002' not in b['proposed'].get('pieceEdits', {})


# ---------------------------------------------------------------------------------------------------- R3-8
def test_r3_8_a_send_file_may_be_as_large_as_a_build_s_settings() -> None:
    mib = 1024 * 1024
    assert limit_for('POST', '/api/projects/bank-sampeng/versions/2/furniture-max-send') == (8 * mib, 'body_too_large')
    assert limit_for('PUT', '/api/projects/bank-sampeng/versions/2/furniture-heights') == (2 * mib, 'body_too_large')


# ---------------------------------------------------------------------------------------------------- R4-2
def test_r4_2_an_offline_template_older_than_box_editing_is_refused(data_copy: Path, tmp_path: Path) -> None:
    url = f'{URL}/2/downloads/offline-html'
    old = tmp_path / 'old.html'                                          # a viewer bundle from before box editing
    old.write_text('<!doctype html><script>m.furnitureKinds</script><meta content="__WTV_STAMP__">'
                   '<script type="application/json" id="wtv-data">__WTV_DATA__</script>', encoding='utf-8')
    with make_client(data_copy, old) as c:
        e = err(c.get(url), 503, 'offline_template_invalid')
        assert 'npm run build:offline:template' in e['message']
    new = tmp_path / 'new.html'
    new.write_text(old.read_text(encoding='utf-8').replace('m.furnitureKinds', 'm.furnitureKinds;p.addedBoxes'),
                   encoding='utf-8')
    with make_client(data_copy, new) as c:
        assert c.get(url).status_code == 200


# ---------------------------------------------------------------------------------------------------- R4-3
def test_r4_3_a_box_brought_back_by_ctrl_z_keeps_its_number(client: TestClient) -> None:
    """BE-GAPS 4 item 1, decided for BE1's way: under a current If-Match the PUT takes an added id or custom key at or
    below the counter that the saved record does not hold (it can only be a box this tab had); without If-Match the old
    refusal stands."""
    first = put(client, revision=0, addedKinds=[CUSTOM], addedBoxes=[{**CHAIR, 'kind': 'custom-1'}])
    gone = put(client, revision=first['revision'])                     # the box and its kind deleted (saved)
    assert gone['lastAdded'] == {'L1-seat': 901, 'custom': 1}
    body = full(addedKinds=[CUSTOM], addedBoxes=[{**CHAIR, 'kind': 'custom-1'}])
    e = err(client.put(HEIGHTS, json=body), 422, 'invalid_furniture_edits')
    assert 'handed out before' in e['message']
    back = client.put(HEIGHTS, json=body, headers={'If-Match': f'"{gone["revision"]}"'})
    assert back.status_code == 200, back.text[:300]
    assert [b['id'] for b in back.json()['addedBoxes']] == ['L1-seat-901'] and not nulls(back.json())
    # a model id or a second box with the same id is still refused
    twice = full(addedKinds=[CUSTOM], addedBoxes=[{**CHAIR, 'kind': 'custom-1'}, {**CHAIR, 'kind': 'custom-1', 'x': 9.0}])
    err(client.put(HEIGHTS, json=twice, headers={'If-Match': f'"{back.json()["revision"]}"'}), 422,
        'invalid_furniture_edits')


# ---------------------------------------------------------------------------------------------------- R4-6
def test_r4_6_no_layer_note_for_a_kind_changed_in_the_app(client: TestClient) -> None:
    put(client, pieceEdits={'L1-seat-006': {'kind': 'sofa'}})
    a = read(client, send_file('built.json')).json()
    assert not any('L1-seat-006' in n for n in a['notes']), a['notes']
    f = send_file('built.json')
    row_of(f, 'L1-seat-007')['layer'] = 'BB_L1_Furn_Sofa'                # moved to another kind's layer in 3ds Max
    b = read(client, f).json()
    assert any('L1-seat-007 is on the BB_L1_Furn_Sofa layer in 3ds Max, still a Chair / stool' in n for n in b['notes'])
    row_of(f, 'L1-seat-006')['layer'] = 'BB_L1_Furn_Sofa'                # to the layer of the kind the app gave it
    c = read(client, f).json()
    assert not any('L1-seat-006' in n for n in c['notes']), c['notes']


# ---------------------------------------------------------------------------------------------------- the stopped check's scenarios, 8 Dec
# The fresh check of the review's fixes (stopped on 8 Dec, docs/FOCUS-AND-RISKS.md Part 2) found these four in the Send
# reader; each was written as a failing scenario first (F5, F1, F7, F4). WO-1 fixed three; the fourth waits for step BEM.
def box_row(rid: str | None, at: tuple[float, float, float] | None, now: tuple[float, float, float], layer: str,
            node: int, key: str | None = None, key_new: bool = False, kind: str = 'seat', floor_now: int = 1
            ) -> dict[str, Any]:
    return {'id': rid, 'key': key, 'keyNew': key_new, 'copyOf': None, 'node': node, 'name': f'Box{node}',
            'builtName': None if rid is None else f'BB_{rid}', 'layer': layer, 'cls': 'Box',
            'family': 'none' if rid else None, 'furnKind': kind if rid else None, 'floorProp': floor_now if rid else None,
            'floorNow': floor_now, 'built': mark(*at) if at else None,
            'tm': [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], list(now)], 'wlh': [0.6, 0.6, 0.45], 'bbox': None,
            'hidden': False}


def raised_l2() -> dict[str, Any]:
    m = copy.deepcopy(BANK)
    for f in m['floors']:
        if f['key'] == 'L2':
            f['level'] = round(f['level'] + 0.2, 3)
    return m


def test_h1_f5_a_box_deleted_in_the_app_is_not_new_when_the_scene_was_not_saved(client: TestClient) -> None:
    """R1-3's rule ("a scene key whose box was deleted in the app is read as that box, kept or in conflict, never as a new
    box"), in a scene not saved after the Send that applied the box (BE-13 risk 3; the fixture not-saved-2): the next
    Send gives the box its key again (keyNew) at the same place."""
    first = send_file('not-saved-1.json')
    saved = apply(client, read(client, first).json())
    assert [b['id'] for b in saved['addedBoxes']]
    gone = put(client, revision=saved['revision'], lastAdded=saved['lastAdded'], maxScenes=saved['maxScenes'])
    assert 'addedBoxes' not in gone                                   # deleted in the app (saved)
    a = read(client, send_file('not-saved-2.json')).json()
    assert a['counts']['added'] == 0 and 'addedBoxes' not in a['proposed'], 'the deleted box comes back as a new box'
    assert [x['group'] for x in a['rows']] == ['kept'] and 'deleted in the app since' in a['rows'][0]['detail'], rows(a)


def test_h2_f1_level_corrected_added_box_of_an_earlier_version(client: TestClient, data_copy: Path) -> None:
    """v3 = v2 with Level 2 raised 0.20 m (BE-4's C1-1 case), carried from v2: v2's added box on Level 2 is kept on v3's
    Level 2 by the carry. A v2 scene moved that box by 1 m and made a new box on Level 2: read on v3, both are applied
    (the box stands on the corrected floor, as the carry put it), with one note for the floor."""
    chair = {'id': 'L2-seat-901', 'floor': 'L2', 'kind': 'seat', 'x': 2.0, 'y': 1.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6,
             'by': 'app'}
    put(client, addedBoxes=[chair], lastAdded={'L2-seat': 901})
    LocalStore(data_copy).create_version('bank-sampeng', VersionDraft(
        label='v3', source_kind='cad', source_files=[], model_json=dumps_compact(raised_l2()), stages_json=None,
        presentation=PRES, carry_overrides_from=2))
    v3 = client.get(f'{URL}/3/furniture-heights').json()
    assert [(b['id'], b['floor']) for b in v3['addedBoxes']] == [('L2-seat-901', 'L2')]
    f = send_file('built.json')
    f['point']['built'] = [*f['point']['built'], 'L2-seat-901']
    f['rows'].append(box_row('L2-seat-901', (2.0, 1.0, 3.7), (3.0, 1.0, 3.7), 'BB_L2_Furn_Seat', 9001, floor_now=2))
    f['rows'].append(box_row(None, None, (6.0, 2.0, 3.7), 'BB_L2_Furn_Seat', 9002, key=f"{f['point']['sceneKey']}-1",
                             key_new=True, floor_now=2))
    a = read(client, f, 3).json()
    moved = [x for x in a['rows'] if x.get('id') == 'L2-seat-901']
    assert moved and moved[0]['group'] == 'change', 'the carried added box on Level 2 is not applied'
    assert a['counts']['added'] == 1, 'the new box on Level 2 is not applied'
    assert not any(x['group'] == 'not-applied' for x in a['rows']), rows(a)
    level_notes = [n for n in a['notes'] if 'was at 3.700 m in v2 and is at 3.900 m in v3' in n]
    assert len(level_notes) == 1 and 'Level 2' in level_notes[0], a['notes']      # one note for the floor, both levels


@pytest.mark.xfail(strict=True, reason='needs the button to remember that a Send made the point: step BEM '
                                       '(FOCUS-AND-RISKS F7)')
def test_h3_f7_second_send_after_the_point_was_remade(client: TestClient) -> None:
    """R3-5's scene (built with the button, its hidden point gone, a Send made a new one), saved and sent again: the
    point now says madeBySend false, with no built list. A box deleted in 3ds Max since the build cannot be read
    either way; R3-5's note should say so."""
    for made in (True, False):
        f = send_file('built.json')
        f['point'] = {**f['point'], 'madeBySend': made, 'built': [], 'sceneKey': 'k9a9a9a9a9a9a9', 'nextKey': 1}
        f['rows'] = [r for r in f['rows'] if r['id'] != 'L1-seat-004']        # deleted in 3ds Max
        row_of(f, 'L1-seat-005')['tm'][3][0] += 1.0
        a = read(client, f).json()
        warned = any('was missing' in n or 'cannot be read' in n for n in a['notes'])
        assert warned, f'madeBySend={made}: L1-seat-004 deleted in 3ds Max is dropped without a word'


def test_h4_f4_a_pre_button_scene_whose_level_2_was_cleared_is_read_with_a_note(client: TestClient) -> None:
    """A scene built before the button (no marks, the point made by this Send) in which the team deleted Level 2's
    furniture (97 of the bank's 185 boxes) to lay it out again. The 88 boxes it holds stand where v2 has them: it is
    read, with the note first (R3-1 refused it). A scene that holds none of the version's boxes is still refused."""
    f = send_file('no-marks.json')
    f['rows'] = [r for r in f['rows'] if not (r['id'] or '').startswith('L2-')]
    r = read(client, f)
    assert r.status_code == 200, r.text[:300]
    a = r.json()
    held = len([x for x in f['rows'] if x['id']])
    assert held < 185 / 2
    assert a['notes'][0] == (f"This scene holds {held} of v2's 185 furniture boxes and does not say which were built: "
                             f'the other {185 - held} are listed as deleted. If it was built without its furniture '
                             'boxes, do not apply this file.')
    assert a['counts']['deleted'] == 185 - held
    empty = send_file('no-marks.json')
    empty['rows'] = []
    assert err(read(client, empty), 422, 'max_send_refused')['details']['reason'] == 'no-boxes'
