"""Delta check of the BER fixes: scenarios the fixer's tests do not cover. Each test prints what the reader answers and
asserts what the fix's own rule says should happen (a failure is a finding). Runs against the working tree's API or a
copy of HEAD's (PYTHONPATH decides)."""
from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from kit import read_json
from test_be_max_send import BANK, PRES, URL, apply, read, send_file
from test_be_put import full
from walkthrough_api.jsonio import dumps_compact
from walkthrough_api.store.base import VersionDraft
from walkthrough_api.store.local import LocalStore

import walkthrough_api
print('\n[walkthrough_api from]', walkthrough_api.__file__)


def put(client: TestClient, page: int = 2, revision: int | None = None, **members: Any) -> dict[str, Any]:
    headers = {'If-Match': f'"{revision}"'} if revision is not None else {}
    r = client.put(f'{URL}/{page}/furniture-heights', json=full(**members), headers=headers)
    assert r.status_code == 200, r.text[:400]
    return r.json()


def rows(a: dict[str, Any]) -> list[tuple[Any, ...]]:
    return [(x['key'], x.get('id'), x.get('newId'), x['group'], x['what'], x['detail']) for x in a['rows']]


def mark(x: float, y: float, z: float = 0.0, w: float = 0.6, d: float = 0.6, h: float = 0.45) -> str:
    return f'1.00000 0.00000 0.00000 -0.00000 1.00000 0.00000 0.00000 0.00000 1.00000 {x:.5f} {y:.5f} {z:.5f} ' \
           f'{w:.5f} {d:.5f} {h:.5f}'


def box_row(rid: str | None, at: tuple[float, float, float] | None, now: tuple[float, float, float], layer: str,
            node: int, key: str | None = None, key_new: bool = False, kind: str = 'seat', floor_now: int = 1
            ) -> dict[str, Any]:
    return {'id': rid, 'key': key, 'keyNew': key_new, 'copyOf': None, 'node': node, 'name': f'Box{node}',
            'builtName': None if rid is None else f'BB_{rid}', 'layer': layer, 'cls': 'Box',
            'family': 'none' if rid else None, 'furnKind': kind if rid else None, 'floorProp': floor_now if rid else None,
            'floorNow': floor_now, 'built': mark(*at) if at else None,
            'tm': [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], list(now)], 'wlh': [0.6, 0.6, 0.45], 'bbox': None,
            'hidden': False}


# ------------------------------------------------------------------------------------------------ H1: R1-3, unsaved
def test_h1_r1_3_unsaved_scene_box_deleted_in_app_comes_back_as_new(client: TestClient) -> None:
    """R1-3's rule ("a scene key whose box was deleted in the app is read as that box, kept or in conflict, never as a new
    box"), in a scene not saved after the Send that applied the box (BE-13 risk 3; the fixture scene-not-saved): the
    next Send gives the box its key again (keyNew) at the same place."""
    first = send_file('not-saved-1.json')
    saved = apply(client, read(client, first).json())
    print('\napplied:', [(b['id'], b.get('maxKey')) for b in saved['addedBoxes']])
    gone = put(client, revision=saved['revision'], lastAdded=saved['lastAdded'], maxScenes=saved['maxScenes'])
    assert 'addedBoxes' not in gone                                   # deleted in the app (saved)
    a = read(client, send_file('not-saved-2.json')).json()
    print('rows after the app deleted it:', rows(a))
    print('proposed addedBoxes:', a['proposed'].get('addedBoxes'))
    assert a['counts']['added'] == 0 and 'addedBoxes' not in a['proposed'], 'the deleted box comes back as a new box'


# ------------------------------------------------------------------------------------------------ H2: R1-4, a level
def raised_l2() -> dict[str, Any]:
    m = copy.deepcopy(BANK)
    for f in m['floors']:
        if f['key'] == 'L2':
            f['level'] = round(f['level'] + 0.2, 3)
    return m


def test_h2_r1_4_level_corrected_added_box_of_an_earlier_version(client: TestClient, data_copy: Path) -> None:
    """v3 = v2 with Level 2 raised 0.20 m (BE-4's C1-1 case), carried from v2: v2's added box on Level 2 is kept on v3's
    Level 2 by the carry. A v2 scene moved that box by 1 m and made a new box on Level 2: read on v3."""
    chair = {'id': 'L2-seat-901', 'floor': 'L2', 'kind': 'seat', 'x': 2.0, 'y': 1.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6,
             'by': 'app'}
    put(client, addedBoxes=[chair], lastAdded={'L2-seat': 901})
    LocalStore(data_copy).create_version('bank-sampeng', VersionDraft(
        label='v3', source_kind='cad', source_files=[], model_json=dumps_compact(raised_l2()), stages_json=None,
        presentation=PRES, carry_overrides_from=2))
    v3 = client.get(f'{URL}/3/furniture-heights').json()
    print('\nv3 added boxes after the carry:', [(b['id'], b['floor']) for b in v3.get('addedBoxes', [])])
    rec = read_json(data_copy / 'projects' / 'bank-sampeng' / 'versions' / '3' / 'source' / 'carried-edits.json')
    print('carried-edits addedIds:', rec.get('addedIds'), 'added:', rec.get('added'))
    f = send_file('built.json')
    print('levels in the file:', f['levels'])
    f['point']['built'] = [*f['point']['built'], 'L2-seat-901']
    f['rows'].append(box_row('L2-seat-901', (2.0, 1.0, 3.7), (3.0, 1.0, 3.7), 'BB_L2_Furn_Seat', 9001, floor_now=2))
    f['rows'].append(box_row(None, None, (6.0, 2.0, 3.7), 'BB_L2_Furn_Seat', 9002, key=f"{f['point']['sceneKey']}-1",
                             key_new=True, floor_now=2))
    a = read(client, f, 3).json()
    print('read as:', a['readAs'])
    for x in rows(a):
        print('  ', x)
    print('notes:', [n for n in a['notes'] if 'floor' in n.lower() or 'level' in n.lower()][:5])
    moved = [x for x in a['rows'] if x.get('id') == 'L2-seat-901']
    assert moved and moved[0]['group'] == 'change', 'the carried added box on Level 2 is not applied'
    assert a['counts']['added'] == 1, 'the new box on Level 2 is not applied'


# ------------------------------------------------------------------------------------------------ H3: R3-5, 2nd Send
def test_h3_r3_5_second_send_after_the_point_was_remade(client: TestClient) -> None:
    """R3-5's scene (built with the button, its hidden point gone, a Send made a new one), saved and sent again: the
    point now says madeBySend false, with no built list. A box deleted in 3ds Max since the build cannot be read
    either way; R3-5's note should say so."""
    for made in (True, False):
        f = send_file('built.json')
        f['point'] = {**f['point'], 'madeBySend': made, 'built': [], 'sceneKey': 'k9a9a9a9a9a9a9', 'nextKey': 1}
        f['rows'] = [r for r in f['rows'] if r['id'] != 'L1-seat-004']        # deleted in 3ds Max
        next(r for r in f['rows'] if r['id'] == 'L1-seat-005')['tm'][3][0] += 1.0
        a = read(client, f).json()
        warned = any('was missing' in n or 'cannot be read' in n for n in a['notes'])
        print(f'\nmadeBySend={made}: identity {a["readAs"]["identity"]}, counts moved {a["counts"]["moved"]} deleted '
              f'{a["counts"]["deleted"]}, warned {warned}')
        assert warned, f'madeBySend={made}: L1-seat-004 deleted in 3ds Max is dropped without a word'


# ------------------------------------------------------------------------------------------------ H4: R3-1, legit
def test_h4_r3_1_a_pre_button_scene_whose_level_2_was_cleared(client: TestClient) -> None:
    """A scene built before the button (no marks, the point made by this Send) in which the team deleted Level 2's
    furniture (97 of the bank's 185 boxes) to lay it out again. The 88 boxes it holds stand where v2 has them."""
    f = send_file('no-marks.json')
    f['rows'] = [r for r in f['rows'] if not (r['id'] or '').startswith('L2-')]
    r = read(client, f)
    print('\nstatus', r.status_code, json.dumps(r.json().get('error', {}), ensure_ascii=True)[:700])
    assert r.status_code == 200, 'refused: the deletions of a whole floor cannot be read from a pre-button scene'
