"""Step FVR (the review's fixes, fixer B), items R1-3 + R3-4 and R1-4 (docs/contract-issues/FVR.md; the readers' probes are in
.claude/scratch/fv/fvr/R1/t/test_r1_finish_probe.py).

Each finding is a test that was run once against the code as it stood (it failed), then the fix.

R1-3 / R3-4: a finish deleted from the library must not block the saves of the versions that chose it. A PUT may keep a
finish key the library no longer has when that key is already in the version's SAVED finishes (the record keeps a deleted
finish's key by design: docs/fv/GAPS.md 4.4, 4.9); a NEW unknown key is still refused (422).

R1-4: a new finish never takes the key of a deleted one when its name has no ASCII letter or digit (a Thai name): its key is
'finish-' and the first 8 hex of the sha1 of the name; a Latin name keeps the slug rule.
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from kit import FIXTURES, read_json
from test_fv_finishes_record import KEYS, LIGHT, MATERIALS, face, finishes, room
from test_fv_scene import BANK_V1, HEIGHTS, HEIGHTS_V1, LOOKS, err, overrides_path, put
from walkthrough_api import fv_scene
from walkthrough_api.library import finishes as library_finishes

THAI_MARBLE = 'หินอ่อน'
THAI_TEAK = 'ไม้สัก'


def make(client: TestClient, name: str, colour: str = '#d8d8d8') -> str:
    r = client.post(MATERIALS, json={'name': name, 'colour': colour, 'roughness': 0.4})
    assert r.status_code == 201, r.text[:300]
    return r.json()['material']['key']


def sha8(name: str) -> str:
    return hashlib.sha1(name.encode('utf-8')).hexdigest()[:8]


# ------------------------------------------------------------------------------------- R1-3 / R3-4: a deleted finish
def chosen_then_deleted(client: TestClient) -> None:
    """Marble made, chosen in a room, a face and (a wall) on the bank, saved, then deleted from the library."""
    assert make(client, 'Marble') == 'marble'
    r = put(client, finishes=finishes([room(1, floorFinish='marble', wallFinish='oak')], [face(1, finish='marble')]))
    assert r.status_code == 200, r.text[:300]
    assert client.delete(f'{MATERIALS}/marble').status_code == 200


def test_a_scene_save_keeps_a_finish_the_library_no_longer_has(client: TestClient, data_copy: Path) -> None:
    """The staff app sends the tab's finishes with every scene change: a look and a height with the finishes as saved."""
    chosen_then_deleted(client)
    sent = finishes([room(1, floorFinish='marble', wallFinish='oak')], [face(1, finish='marble')])
    r = client.put(HEIGHTS, json={'heights': {'table': 650}, 'looks': LOOKS, 'finishes': sent})
    assert r.status_code == 200, r.text[:300]
    body = r.json()
    assert body['heights'] == {'table': 650} and body['looks']['walls'] == '#d0c8b8'
    assert body['finishes']['rooms'][0]['floorFinish'] == 'marble' and body['finishes']['faces'][0]['finish'] == 'marble'
    saved = read_json(overrides_path(data_copy))
    assert saved['finishes']['rooms'][0]['floorFinish'] == 'marble' and saved['looks']['walls'] == '#d0c8b8'
    # and again, and with the light too: nothing is refused for the dead key
    r = client.put(HEIGHTS, json={'heights': {'table': 700}, 'light': LIGHT, 'finishes': sent})
    assert r.status_code == 200, r.text[:300]
    assert r.json()['light']['mode'] == 'day' and r.json()['finishes']['faces'][0]['finish'] == 'marble'


def test_a_save_may_move_the_dead_key_to_another_place_of_the_same_version(client: TestClient) -> None:
    chosen_then_deleted(client)
    r = put(client, finishes=finishes([room(2, floorFinish='oak', ceilingFinish='marble')]))
    assert r.status_code == 200, r.text[:300]
    assert r.json()['finishes']['rooms'][0]['ceilingFinish'] == 'marble'


def test_a_new_unknown_key_is_still_refused_beside_the_kept_one(client: TestClient, data_copy: Path) -> None:
    chosen_then_deleted(client)
    before = read_json(overrides_path(data_copy))
    sent = finishes([room(1, floorFinish='marble'), room(2, floorFinish='teak')], [face(1, finish='basalt')])
    e = err(client.put(HEIGHTS, json={'heights': {'table': 650}, 'looks': LOOKS, 'finishes': sent}), 422,
            'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[1].floorFinish: not a finish of the library',
                                        'finishes.faces[0].finish: not a finish of the library']
    assert read_json(overrides_path(data_copy)) == before                                # the refused save changed nothing


def test_a_deleted_key_a_version_never_saved_is_still_refused(client: TestClient) -> None:
    """The saved keys are the version's own: bank v1 (no furniture) saved marble, bank v2 never did."""
    floor = client.get(BANK_V1).json()['floors'][0]['key']
    assert make(client, 'Marble') == 'marble'
    assert put(client, HEIGHTS_V1, finishes=finishes([room(1, floor=floor, floorFinish='marble')])).status_code == 200
    assert client.delete(f'{MATERIALS}/marble').status_code == 200
    # a version without furniture takes a scene-only body (its looks and the finishes as saved) with the dead key
    r = put(client, HEIGHTS_V1, looks=LOOKS, finishes=finishes([room(1, floor=floor, floorFinish='marble')]))
    assert r.status_code == 200, r.text[:300]
    assert r.json()['finishes']['rooms'][0]['floorFinish'] == 'marble' and r.json()['looks']['walls'] == '#d0c8b8'
    # but a version that never saved it may not name it now
    e = err(put(client, finishes=finishes([room(1, floorFinish='marble')])), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['finishes.rooms[0].floorFinish: not a finish of the library']


def test_the_kept_key_goes_with_the_saved_record_not_with_an_odd_saved_member(client: TestClient, data_copy: Path) -> None:
    """A saved finishes member that no reader takes (finishes not on) holds no key to keep."""
    import json
    path = overrides_path(data_copy)
    rec = {'format': 'walkthrough-overrides/1', 'heights': {}, 'finishes': {'on': False, 'rooms': [room(1, floorFinish='marble')]},
           'revision': 1, 'updatedAt': '2026-12-11T00:00:00Z'}
    path.write_text(json.dumps(rec, indent=2) + '\n', encoding='utf-8')
    err(put(client, finishes=finishes([room(1, floorFinish='marble')])), 422, 'invalid_furniture_edits')


def test_the_pure_check_takes_the_saved_keys_beside_the_library_keys() -> None:
    bank: dict[str, Any] = read_json(FIXTURES / 'models' / 'bank-v2.model.json')           # type: ignore[assignment]
    sent = finishes([room(1, floorFinish='marble')], [face(1, finish='basalt')])
    out = fv_scene.canonical_finishes(bank, sent, KEYS, kept_keys={'basalt'})
    assert out is not None and out['rooms'][0]['floorFinish'] == 'marble' and out['faces'][0]['finish'] == 'basalt'
    # the form of a key still counts: a kept key that is no library key's form is no key
    assert fv_scene.finish_keys_of({'on': True, 'rooms': [room(1, floorFinish='Not A Key')]}) == set()
    assert fv_scene.finish_keys_of({'on': True, 'rooms': [room(1, floorFinish='oak', wallFinish='teak')],
                                    'faces': [face(1, finish='basalt')]}) == {'oak', 'teak', 'basalt'}
    assert fv_scene.finish_keys_of(None) == set() and fv_scene.finish_keys_of({'on': False}) == set()


# ------------------------------------------------------------------------------------- R1-4: a key never comes back
def test_a_thai_name_gets_finish_and_the_sha1_of_its_name(client: TestClient) -> None:
    key = make(client, THAI_MARBLE)
    assert key == f'finish-{sha8(THAI_MARBLE)}' and re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', key)
    assert make(client, THAI_TEAK) == f'finish-{sha8(THAI_TEAK)}' != key
    # the same name twice at once: the usual suffix among the current finishes
    assert make(client, THAI_MARBLE) == f'finish-{sha8(THAI_MARBLE)}-2'


def test_a_new_finish_never_takes_the_key_of_a_deleted_one(client: TestClient) -> None:
    """R1-4's story: marble chosen by key, deleted, a different Thai-named finish made: the record still names marble's key
    and the new finish has another."""
    first = make(client, THAI_MARBLE)
    assert put(client, finishes=finishes([room(1, floorFinish=first)])).status_code == 200
    assert client.delete(f'{MATERIALS}/{first}').status_code == 200
    second = make(client, THAI_TEAK, '#7a4b2a')
    assert second != first
    assert client.get(HEIGHTS).json()['finishes']['rooms'][0]['floorFinish'] == first       # kept, and it names no finish now
    assert first not in library_finishes.material_keys(client.get('/api/library').json()['materials'])


def test_latin_names_keep_the_slug_rule(client: TestClient) -> None:
    assert make(client, 'Marble') == 'marble'
    assert make(client, 'Marble') == 'marble-2'
    assert make(client, 'Café Noir') == 'caf-noir'
    assert make(client, 'Finish') == 'finish'                                              # a Latin 'finish' is no fallback


def test_a_name_with_an_ascii_word_is_slugged_by_it(client: TestClient) -> None:
    assert make(client, 'ไม้ teak') == 'teak'
    assert make(client, 'ไม้ teak') == 'teak-2'


def test_a_name_of_punctuation_only_has_no_slug_either(client: TestClient) -> None:
    assert make(client, '!!!') == f'finish-{sha8("!!!")}'


def test_the_key_function_directly() -> None:
    assert library_finishes.material_key(THAI_MARBLE, []) == f'finish-{sha8(THAI_MARBLE)}'
    assert library_finishes.material_key(THAI_MARBLE, [f'finish-{sha8(THAI_MARBLE)}']) == f'finish-{sha8(THAI_MARBLE)}-2'
    assert library_finishes.material_key('Oak', ['oak']) == 'oak-2'
    assert library_finishes.material_key('A' * 50, []) == 'a' * 36
