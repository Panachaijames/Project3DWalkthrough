"""Step FV, work order M1d (docs/fv/FV-DESIGN.md FV-2.5, FV-2.7 "The record"; docs/contract-issues/M1d.md): the furniture
record's `modelChoices` through the PUT. Saved and answered in the canonical form (keys in code-point order, an empty map
and an all-empty member left out); strict on the PUT (422 invalid_furniture_edits, details {problems, count}); an added box
or kind sent in the same PUT counts; absent in the body keeps the saved choices, an empty object clears them; a save that
does not send a member never drops it (the store's `fv` rule, looks included); the 412's details and every answer carry the
live choices, lenient on read (a saved entry that no longer passes is dropped, never an error)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import make_client, read_json
from walkthrough_api import fv_choices
from walkthrough_api.jsonio import dumps_pretty
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
BANK = f'{P}/bank-sampeng/versions/2'
HEIGHTS = f'{BANK}/furniture-heights'
M1, M2, M3 = 'm0123456789ab', 'mabcdef012345', 'm111111111111'
ADDED = {'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'seat', 'x': 3.0, 'y': 2.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6,
         'name': 'Extra', 'by': 'app'}
CUSTOM = {'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0, 'onTop': False,
          'support': False, 'blocks': True}


def err(r: Any, status: int, code: str) -> dict:
    assert r.status_code == status, (r.status_code, r.text[:400])
    body = r.json()
    assert set(body) == {'error'} and body['error']['code'] == code and body['error']['message'], body
    return body['error']


def overrides_path(data: Path) -> Path:
    return data / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'overrides.json'


def put(client: TestClient, choices: Any = ..., **more: Any) -> Any:
    body: dict[str, Any] = {'heights': {}, **more}
    if choices is not ...:
        body['modelChoices'] = choices
    return client.put(HEIGHTS, json=body)


def write_file(data: Path, **members: Any) -> None:
    """overrides.json written by hand, revision 1 (a file as an earlier or other writer left it)."""
    rec = {'format': 'walkthrough-overrides/1', 'heights': {}, **members, 'revision': 1, 'updatedAt': '2026-12-11T00:00:00Z'}
    overrides_path(data).write_text(json.dumps(rec, indent=2) + '\n', encoding='utf-8')


FULL = {'pieces': {'L2-seat-003': M2, 'L1-seat-004': 'box', 'L1-seat-005': M1},
        'families': {'z': M3, 'a1': M2, 'a-b': 'box'},
        'kinds': {'table': M3, 'seat': 'box', 'computer': M1},
        'flips': {'L1-seat-005': True, 'L1-seat-004': True}}


# ---------------------------------------------------------------------------------------------------- saved and answered
def test_a_valid_put_is_saved_and_answered_in_canonical_order(client: TestClient, data_copy: Path,
                                                              template_file: Path) -> None:
    r = put(client, FULL)
    assert r.status_code == 200, r.text[:500]
    body = r.json()
    mc = body['modelChoices']
    assert list(mc) == ['pieces', 'families', 'kinds', 'flips']
    assert list(mc['pieces']) == ['L1-seat-004', 'L1-seat-005', 'L2-seat-003']            # code-point order
    assert list(mc['families']) == ['a-b', 'a1', 'z']                                       # '-' before '1'
    assert list(mc['kinds']) == ['computer', 'seat', 'table'] and list(mc['flips']) == ['L1-seat-004', 'L1-seat-005']
    assert mc['pieces']['L1-seat-004'] == 'box' and mc['flips']['L1-seat-005'] is True and body['revision'] == 1
    assert 'looks' not in body and 'pieceEdits' in body and body['pieceEdits'] == {}
    # every reader: the GET, getVersion, a fresh API on the same files
    assert client.get(HEIGHTS).json() == body and client.get(BANK).json()['overrides'] == body
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).json() == body
    # the file: the member between the furniture keys and the revision, as the answer has it, written by hand
    raw = overrides_path(data_copy).read_bytes()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'modelChoices', 'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert saved['modelChoices'] == mc and list(saved['modelChoices']['pieces']) == list(mc['pieces'])


def test_an_empty_map_and_an_all_empty_member_are_left_out(client: TestClient, data_copy: Path) -> None:
    r = put(client, {'pieces': {}, 'kinds': {'seat': 'box'}, 'flips': {}})
    assert r.status_code == 200 and r.json()['modelChoices'] == {'kinds': {'seat': 'box'}}
    saved = read_json(overrides_path(data_copy))
    assert saved['modelChoices'] == {'kinds': {'seat': 'box'}}
    r = put(client, {'pieces': {}, 'families': {}})                            # every map empty: the member is not saved
    assert r.status_code == 200 and 'modelChoices' not in r.json()
    assert 'modelChoices' not in read_json(overrides_path(data_copy)) and 'null' not in r.text.replace('"updatedAt":null', '')


def test_the_rules_hold_for_the_unchecked(client: TestClient) -> None:
    """A family the version lacks, a key the library lacks and a model key as a value of any map are all accepted."""
    r = put(client, {'families': {'nosuchfamily': 'mffffffffffff'}, 'kinds': {'seat': M1}, 'pieces': {'L1-seat-004': 'box'}})
    assert r.status_code == 200, r.text[:400]
    assert r.json()['modelChoices']['families'] == {'nosuchfamily': 'mffffffffffff'}
    big = {'families': {'x' * 200: M1}}                                         # 200 characters: the most
    assert put(client, big).status_code == 200


# ---------------------------------------------------------------------------------------------------- strict on the PUT
@pytest.mark.parametrize('choices, map_name, key', [
    ({'pieces': {'L1-seat-999': M1}}, 'pieces', 'L1-seat-999'),                        # not a box of this version
    ({'pieces': {'L1-seat-901': M1}}, 'pieces', 'L1-seat-901'),                        # an added id the record lacks
    ({'kinds': {'sofa-bed': M1}}, 'kinds', 'sofa-bed'),                                 # not a kind of the version
    ({'families': {'Tf 2092': M1}}, 'families', 'Tf 2092'),                             # not in the family form
    ({'families': {' ': M1}}, 'families', ' '),                                         # its form is empty
    ({'families': {'': M1}}, 'families', ''),                                           # shorter than 1
    ({'families': {'a' * 201: M1}}, 'families', 'a' * 60),                              # longer than 200
    ({'pieces': {'L1-seat-004': 'm0123456789AB'}}, 'pieces', 'L1-seat-004'),            # upper-case hex
    ({'kinds': {'seat': 'm0123'}}, 'kinds', 'seat'),                                    # too short
    ({'families': {'ab': 'chair'}}, 'families', 'ab'),                                  # neither a key nor 'box'
    ({'pieces': {'L1-seat-004': ''}}, 'pieces', 'L1-seat-004'),
    ({'flips': {'L1-seat-999': True}}, 'flips', 'L1-seat-999'),                         # the flip of an unknown box
])
def test_each_wrong_entry_is_422_naming_the_map_and_the_key(client: TestClient, data_copy: Path, choices: dict,
                                                            map_name: str, key: str) -> None:
    r = put(client, choices)
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 1 and len(e['details']['problems']) == 1
    sentence = e['details']['problems'][0]
    assert f'modelChoices.{map_name} (' in sentence and key in sentence, sentence
    assert not overrides_path(data_copy).exists()                                # nothing saved by a refused PUT


def test_pydantic_refuses_a_flip_that_is_not_true_and_an_unknown_member(client: TestClient) -> None:
    for bad in ({'flips': {'L1-seat-004': False}}, {'flips': {'L1-seat-004': 'yes'}}, {'colour': {'seat': M1}},
                {'pieces': {'L1-seat-004': 5}}, {'pieces': ['L1-seat-004']}):
        r = put(client, bad)
        assert r.status_code == 422 and 'detail' in r.json() and 'error' not in r.json(), (bad, r.text[:300])


def test_many_problems_are_the_first_twenty_with_the_count(client: TestClient) -> None:
    r = put(client, {'pieces': {f'L1-nope-{n:03d}': M1 for n in range(1, 31)}, 'kinds': {'nokind': 'x'}})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 32 and len(e['details']['problems']) == 20
    assert e['message'].endswith(' and 12 more') and e['details']['problems'][0].startswith('modelChoices.')
    assert fv_choices.MAX_PROBLEMS == 20


def test_an_added_box_and_an_added_kind_sent_in_the_same_put_count(client: TestClient) -> None:
    choices = {'pieces': {'L1-seat-901': M1}, 'flips': {'L1-seat-901': True}, 'kinds': {'custom-1': M2, 'seat': 'box'}}
    # the same choices without the box and the kind in the record: refused
    e = err(put(client, choices), 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 3
    # with them in the same body: accepted
    r = put(client, choices, pieceEdits={}, kindEdits={}, addedKinds=[CUSTOM], addedBoxes=[{**ADDED, 'kind': 'custom-1'}],
            lastAdded={'L1-seat': 901, 'custom': 1}, maxScenes={})
    assert r.status_code == 200, r.text[:500]
    body = r.json()
    assert body['modelChoices'] == {'pieces': {'L1-seat-901': M1}, 'kinds': {'custom-1': M2, 'seat': 'box'},
                                    'flips': {'L1-seat-901': True}}
    assert [b['id'] for b in body['addedBoxes']] == ['L1-seat-901'] and body['addedKinds'][0]['key'] == 'custom-1'
    # a PUT that only adds the box (the choices of the saved record named it) is accepted from the saved record, too
    assert put(client, {'pieces': {'L1-seat-901': M3}}).status_code == 200


def test_the_record_is_checked_first(client: TestClient) -> None:
    """A fault in the record is the record's 422 (and its sentences), whatever the choices say."""
    r = put(client, {'pieces': {'L1-seat-999': M1}}, pieceEdits={'L1-seat-004': {'kind': 'no-such-kind'}}, kindEdits={},
            addedKinds=[], addedBoxes=[], lastAdded={}, maxScenes={})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 1 and 'pieceEdits' in e['details']['problems'][0]


# ---------------------------------------------------------------------------------------------------- the body rule
def test_absent_keeps_empty_clears(client: TestClient, data_copy: Path) -> None:
    assert put(client, FULL).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})                    # modelChoices left out: kept
    body = r.json()
    assert r.status_code == 200 and body['revision'] == 2 and body['heights'] == {'table': 600}
    assert body['modelChoices']['pieces']['L1-seat-005'] == M1 and list(body['modelChoices']) == list(FULL)
    assert 'modelChoices' in read_json(overrides_path(data_copy))
    r = put(client, {'kinds': {'seat': M3}})                                      # a value replaces: the whole member
    assert r.json()['modelChoices'] == {'kinds': {'seat': M3}}
    r = put(client, {})                                                           # an empty object: none
    body = r.json()
    assert r.status_code == 200 and 'modelChoices' not in body and body['revision'] == 4
    assert 'modelChoices' not in read_json(overrides_path(data_copy))
    assert 'modelChoices' not in client.get(BANK).json()['overrides']


def test_a_save_that_sends_other_members_keeps_the_choices_and_a_hand_written_looks(client: TestClient,
                                                                                     data_copy: Path) -> None:
    """The store's `fv` rule: a heights-only save, a record save and a choices save never drop an FV member they did not
    send (write_overrides used to build the file without them)."""
    looks = {'walls': '#d0c8b8', 'glass': '#aaccee'}
    write_file(data_copy, modelChoices={'kinds': {'seat': M1}}, looks=looks, finishes={'on': True},
               light={'mode': 'day', 'north': 15.0, 'hour': 9.5}, views=[], lightKindEdits={})
    assert client.get(HEIGHTS).json()['modelChoices'] == {'kinds': {'seat': M1}}
    # heights only
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})
    assert r.status_code == 200 and r.json()['revision'] == 2 and r.json()['modelChoices'] == {'kinds': {'seat': M1}}
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == looks and saved['finishes'] == {'on': True} and saved['light']['hour'] == 9.5
    assert saved['modelChoices'] == {'kinds': {'seat': M1}} and 'views' not in saved   # an empty one stays absent
    # a record save (a deleted box) without choices
    r = client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}}})
    assert r.status_code == 200
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == looks and saved['modelChoices'] == {'kinds': {'seat': M1}} and 'pieceEdits' in saved
    # a choices save keeps the other members and replaces only the choices
    assert put(client, {'kinds': {'seat': M2}}).status_code == 200
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == looks and saved['finishes'] == {'on': True} and saved['modelChoices'] == {'kinds': {'seat': M2}}
    assert list(saved) == ['format', 'heights', 'pieceEdits', 'modelChoices', 'looks', 'finishes', 'light', 'revision',
                           'updatedAt']
    # the store's rule itself: fv names members, a None or empty value takes one away, the others stay
    store = LocalStore(data_copy)
    out = store.write_overrides('bank-sampeng', 2, {}, fv={'looks': None, 'views': [{'name': 'x'}]})
    assert out.looks is None and out.views == [{'name': 'x'}] and out.finishes == {'on': True} and out.model_choices
    out = store.write_overrides('bank-sampeng', 2, {})                              # None keeps every one
    assert out.views == [{'name': 'x'}] and out.finishes == {'on': True} and out.model_choices == {'kinds': {'seat': M2}}


# ---------------------------------------------------------------------------------------------------- the 412
def test_the_412_details_carry_the_live_choices(client: TestClient) -> None:
    assert put(client, FULL).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'modelChoices': {'kinds': {'seat': M3}}}, headers={'If-Match': '"0"'})
    e = err(r, 412, 'revision_conflict')
    assert e['details']['revision'] == 1 and e['details']['modelChoices'] == client.get(HEIGHTS).json()['modelChoices']
    assert list(e['details']['modelChoices']) == ['pieces', 'families', 'kinds', 'flips']
    assert client.get(HEIGHTS).json()['revision'] == 1                              # nothing was written
    # with a current If-Match it is taken, and a version without choices has no key in its 412
    r = client.put(HEIGHTS, json={'heights': {}, 'modelChoices': {}}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and 'modelChoices' not in r.json()
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    assert 'modelChoices' not in e['details'] and e['details']['revision'] == 2


# ---------------------------------------------------------------------------------------------------- lenient on read
def test_the_answer_drops_a_saved_entry_that_no_longer_passes(client: TestClient, data_copy: Path,
                                                               template_file: Path) -> None:
    write_file(data_copy,
               addedBoxes=[ADDED], lastAdded={'L1-seat': 901},
               modelChoices={'pieces': {'L1-seat-004': M1, 'L9-gone-001': M2, 'L1-seat-005': 'zzz', 'L1-seat-901': 'box',
                                        'L1-seat-902': M3},
                             'families': {'ok': M1, 'Not In Form': M2, 'x' * 201: M3, 'okbox': 'box'},
                             'kinds': {'seat': 'box', 'nokind': M1, 'table': 7},
                             'flips': {'L1-seat-004': True, 'L9-gone-001': True, 'L1-seat-005': False, 'L1-seat-901': True}})
    want = {'pieces': {'L1-seat-004': M1, 'L1-seat-901': 'box'}, 'families': {'ok': M1, 'okbox': 'box'},
            'kinds': {'seat': 'box'}, 'flips': {'L1-seat-004': True, 'L1-seat-901': True}}
    r = client.get(HEIGHTS)
    assert r.status_code == 200 and r.json()['modelChoices'] == want
    assert [b['id'] for b in r.json()['addedBoxes']] == ['L1-seat-901']
    assert client.get(BANK).json()['overrides']['modelChoices'] == want
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['modelChoices'] == want
    # a save that does not send choices keeps what is saved, odd entries included (they are only not shown)
    assert client.put(HEIGHTS, json={'heights': {'table': 700}}).json()['modelChoices'] == want
    assert 'L9-gone-001' in read_json(overrides_path(data_copy))['modelChoices']['pieces']
    # every entry gone: no member in the answer
    write_file(data_copy, modelChoices={'pieces': {'L9-gone-001': M2}, 'flips': {'L9-gone-001': True}})
    with make_client(data_copy, template_file) as fresh:
        assert 'modelChoices' not in fresh.get(HEIGHTS).json()
        assert 'modelChoices' not in fresh.get(BANK).json()['overrides']


def test_live_choices_directly(bank_model: dict) -> None:
    """The lenient reader: no choices, nothing sensible and a record's added box and kind."""
    rec = {'addedKinds': [CUSTOM], 'addedBoxes': [{**ADDED, 'kind': 'custom-1'}]}
    assert fv_choices.live_choices(bank_model, {}, None) is None and fv_choices.live_choices(bank_model, {}, 'x') is None
    assert fv_choices.live_choices(bank_model, {}, {'pieces': {'L1-seat-901': M1}}) is None
    assert fv_choices.live_choices(bank_model, rec, {'pieces': {'L1-seat-901': M1}, 'kinds': {'custom-1': 'box'}}) == \
        {'pieces': {'L1-seat-901': M1}, 'kinds': {'custom-1': 'box'}}
    assert fv_choices.canonical_choices(bank_model, {}, {}) is None
    assert fv_choices.canonical_choices(bank_model, {}, {'kinds': {}, 'pieces': {}}) is None


@pytest.fixture
def bank_model() -> dict:
    from kit import FIXTURES
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]
