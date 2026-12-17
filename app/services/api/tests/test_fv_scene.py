"""Step FV, work order M2a (docs/fv/FV-DESIGN.md FV-4 "Wall looks", FV-5 "Saved views"; docs/contract-issues/M2a.md): the
record's `looks` and `views` through the PUT, in the pattern of M1d's `modelChoices` (test_fv_record.py, test_fv_carry.py).

Pure: fv_scene.canonical_looks / canonical_views (strict: every rule, every refusal, 50 against 51), live_looks / live_views
(lenient), carry_scene. Through the API: saved and answered (the PUT's answer, GET, the version detail, a fresh API), left out
keeps and {} / [] removes, a refused PUT leaves the file as it was, the 412's details carry them, a hand-written file with odd
entries is answered without them and a save still succeeds. A version without furniture takes a PUT that saves the scene only.
The carry (a new version saved with the carry tick): looks as they are, views through the floor pairing, a view whose floor
has no pair dropped, a record without looks or views carried exactly as before."""
from __future__ import annotations

import copy
import json
import math
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES, make_client, read_json
from test_bx_piece_edits import add_version, new_store
from test_fv_carry import basement
from walkthrough_api import fv_scene, views as views_module
from walkthrough_api.errors import ApiError
from walkthrough_api.jsonio import dumps_pretty
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
BANK = f'{P}/bank-sampeng/versions/2'
HEIGHTS = f'{BANK}/furniture-heights'
BANK_V1 = f'{P}/bank-sampeng/versions/1'                     # a version without furniture
HEIGHTS_V1 = f'{BANK_V1}/furniture-heights'
LOOKS = {'walls': '#d0c8b8', 'glass': '#aaccee', 'columns': '#888888', 'lintels': '#775544', 'slabs': '#cccccc',
         'railings': '#222222', 'stairs': '#a89f91'}
INF = float('inf')
CUSTOM = {'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0, 'onTop': False,
          'support': False, 'blocks': True}
ADDED = {'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'seat', 'x': 3.0, 'y': 2.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6,
         'name': 'Extra', 'by': 'app'}
SCENE = {'sent': '2026-12-11T00:00:00Z', 'boxes': {}, 'gone': [], 'keys': {}}


def err(r: Any, status: int, code: str) -> dict:
    assert r.status_code == status, (r.status_code, r.text[:400])
    body = r.json()
    assert set(body) == {'error'} and body['error']['code'] == code and body['error']['message'], body
    return body['error']


def overrides_path(data: Path, n: int = 2) -> Path:
    return data / 'projects' / 'bank-sampeng' / 'versions' / str(n) / 'overrides.json'


def put(client: TestClient, url: str = HEIGHTS, **members: Any) -> Any:
    return client.put(url, json={'heights': {}, **members})


def write_file(data: Path, **members: Any) -> None:
    """overrides.json written by hand, revision 1 (a file as an earlier or other writer left it)."""
    rec = {'format': 'walkthrough-overrides/1', 'heights': {}, **members, 'revision': 1, 'updatedAt': '2026-12-11T00:00:00Z'}
    overrides_path(data).write_text(json.dumps(rec, indent=2) + '\n', encoding='utf-8')


def view(n: int = 1, **more: Any) -> dict[str, Any]:
    """A view that passes on the bank (floors L1 and L2)."""
    return {'id': f'v{n}', 'name': f'View {n}', 'mode': 'walk', 'floor': 'L1', 'floors': 'all', 'at': [1.5, -2.25, 1.6],
            'yaw': 90.0, 'pitch': -5.0, 'lens': 35.0, 'eye': 1.6, **more}


@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def refused(call: Any, *args: Any) -> dict:
    """The 422 invalid_furniture_edits a strict check raises: its details."""
    with pytest.raises(ApiError) as caught:
        call(*args)
    e = caught.value
    assert e.status == 422 and e.code == 'invalid_furniture_edits' and e.message
    assert e.details is not None and set(e.details) == {'problems', 'count'} and len(e.details['problems']) <= 20
    return e.details


# ---------------------------------------------------------------------------------------------------- looks (pure)
def test_canonical_looks_good_in_the_order_of_the_groups() -> None:
    shuffled = {g: LOOKS[g] for g in reversed(list(LOOKS))}
    out = fv_scene.canonical_looks(shuffled)
    assert list(out) == list(fv_scene.LOOK_GROUPS) == ['walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs']
    assert out == LOOKS
    assert fv_scene.canonical_looks({'stairs': '#000000', 'walls': '#ffffff'}) == {'walls': '#ffffff', 'stairs': '#000000'}
    assert fv_scene.canonical_looks({}) == {} and fv_scene.canonical_looks(None) == {}


@pytest.mark.parametrize('colour', ['#D0C8B8', '#ABCDEF', '#ff2bd6', 'd0c8b8', '#d0c8b', '#d0c8b88', '#d0c8bg', 'red', '',
                                    ' #d0c8b8', '#d0c8b8\n', 7, True, ['#d0c8b8'], {'a': 1}])
def test_a_bad_colour_is_refused_naming_the_group(colour: Any) -> None:
    details = refused(fv_scene.canonical_looks, {'glass': colour})
    assert details['count'] == 1 and details['problems'][0].startswith('looks.glass: not a colour #rrggbb in lower case')
    assert '#ff2bd6' in details['problems'][0]


def test_every_problem_is_collected_and_the_unknown_and_the_shape_are_refused() -> None:
    details = refused(fv_scene.canonical_looks, {'walls': '#FFFFFF', 'floor': '#ffffff', 'stairs': 'x', 'glass': '#ff2bd6',
                                                 'single': '#ffffff'})
    assert details['count'] == 5
    assert details['problems'][:2] == ["looks (floor): not a group of structure (walls, glass, columns, lintels, slabs, "
                                       "railings, stairs)", "looks (single): not a group of structure (walls, glass, "
                                       "columns, lintels, slabs, railings, stairs)"]
    assert [p.split(':')[0] for p in details['problems'][2:]] == ['looks.walls', 'looks.glass', 'looks.stairs']
    assert refused(fv_scene.canonical_looks, ['#ffffff']) == {'problems': ['looks: not an object'], 'count': 1}


def test_live_looks_drops_the_odd_and_keeps_the_order() -> None:
    raw = {'stairs': '#000000', 'bogus': '#ffffff', 'walls': '#ABCDEF', 'glass': '#ff2bd6', 'slabs': 5, 'lintels': '#112233'}
    assert fv_scene.live_looks(raw) == {'lintels': '#112233', 'stairs': '#000000'}
    assert list(fv_scene.live_looks({'stairs': '#000000', 'walls': '#111111'})) == ['walls', 'stairs']
    for odd in (None, [], 'x', 7, [('walls', '#111111')]):
        assert fv_scene.live_looks(odd) == {}


# ---------------------------------------------------------------------------------------------------- views (pure)
def test_a_good_view_is_stored_as_sent_in_the_contracts_order(bank: dict) -> None:
    sent = {'straight': True, 'eye': 1.7, 'lens': 28.5, 'target': [10.123456789, 20.0, 0.5], 'pitch': -12.345678,
            'yaw': 123.456789, 'at': [1.23456789, -9.87654321, 1.6], 'floors': 'L2', 'floor': 'L2', 'mode': 'orbit',
            'name': '  Lobby from the stair  ', 'id': 'v12'}
    [out] = fv_scene.canonical_views(bank, [sent])
    assert list(out) == ['id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'target', 'lens', 'eye', 'straight']
    assert out == {**sent, 'name': 'Lobby from the stair'}                        # trimmed, no number rounded
    assert out['at'] == [1.23456789, -9.87654321, 1.6] and out['yaw'] == 123.456789 and out['target'][0] == 10.123456789
    # optional members absent stay absent, a null one is read as absent (never saved as null)
    [out] = fv_scene.canonical_views(bank, [{**view(), 'target': None, 'straight': None, 'eye': None}])
    assert set(out) == {'id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'lens'}
    assert fv_scene.canonical_views(bank, []) == [] and fv_scene.canonical_views(bank, None) == []


def test_tour_order_is_kept_as_sent(bank: dict) -> None:
    sent = [view(5), view(2), view(11), view(3)]
    assert [v['id'] for v in fv_scene.canonical_views(bank, sent)] == ['v5', 'v2', 'v11', 'v3']


@pytest.mark.parametrize('member, value', [
    ('yaw', 0), ('yaw', 359.999999), ('pitch', -90), ('pitch', 90), ('lens', 12), ('lens', 85), ('eye', 0.8), ('eye', 2.2),
    ('at', [10_000_000, -10_000_000, 1000]), ('at', [-10_000_000, 10_000_000, -1000]), ('at', [0, 0, 0]),
    ('target', [10_000_000, 0, -1000]), ('floors', 'L1'), ('floors', 'L2'), ('floor', 'L2'), ('mode', 'orbit'),
    ('mode', 'ghost'), ('id', 'v1'), ('id', 'v999999999'), ('name', 'x'), ('name', 'é' * 60), ('straight', True),
])
def test_the_edges_that_pass(bank: dict, member: str, value: Any) -> None:
    [out] = fv_scene.canonical_views(bank, [view(1, **{member: value})])
    assert out[member] == value


@pytest.mark.parametrize('member, value', [
    ('id', 'v0'), ('id', 'v01'), ('id', 'x1'), ('id', 'V1'), ('id', 'v'), ('id', 'v1234567890'), ('id', ''), ('id', 1),
    ('id', None), ('name', ''), ('name', '   '), ('name', 'a' * 61), ('name', 'bad\x07name'), ('name', 'two\nlines'),
    ('name', 'x\x7f'), ('name', 5), ('name', None),
    ('mode', 'fly'), ('mode', 'Orbit'), ('mode', ''), ('mode', 5), ('mode', None),
    ('floor', 'L9'), ('floor', ''), ('floor', 7), ('floor', None), ('floors', 'L9'), ('floors', 'ALL'), ('floors', 5),
    ('floors', None),
    ('at', [1, 2]), ('at', [1, 2, 3, 4]), ('at', ['a', 2, 3]), ('at', [10_000_001, 0, 0]), ('at', [0, -10_000_001, 0]),
    ('at', [0, 0, 1000.001]), ('at', [0, 0, -1001]), ('at', [math.nan, 0, 0]), ('at', [0, INF, 0]), ('at', [0, 0, -INF]),
    ('at', 'abc'), ('at', [True, 0, 0]), ('at', None), ('at', {'x': 1}),
    ('target', [1, 2]), ('target', [0, 0, 1001]), ('target', [math.nan, 0, 0]), ('target', 'x'),
    ('yaw', -0.001), ('yaw', 360), ('yaw', 400), ('yaw', math.nan), ('yaw', '90'), ('yaw', True), ('yaw', None),
    ('pitch', 90.001), ('pitch', -90.5), ('pitch', INF), ('pitch', None),
    ('lens', 11.999), ('lens', 85.001), ('lens', 0), ('lens', -35), ('lens', None),
    ('eye', 0.79), ('eye', 2.21), ('eye', 0), ('eye', math.nan), ('eye', '1.6'),
    ('straight', False), ('straight', 'yes'), ('straight', 1),
])
def test_each_rule_refuses_with_a_sentence_naming_the_view_and_the_member(bank: dict, member: str, value: Any) -> None:
    details = refused(fv_scene.canonical_views, bank, [view(1, **{member: value})])
    assert details['count'] == 1 and len(details['problems']) == 1
    sentence = details['problems'][0]
    assert sentence.startswith('views[0]') and f'.{member}: ' in sentence, sentence
    if isinstance(value, str) and member == 'id':
        assert f'views[0] ({value[:20]}).id' in sentence or value == ''


@pytest.mark.parametrize('missing', ['id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'lens'])
def test_a_required_member_that_is_missing_is_refused(bank: dict, missing: str) -> None:
    v = view(4)
    del v[missing]
    details = refused(fv_scene.canonical_views, bank, [v])
    assert details['count'] == 1 and f'.{missing}: ' in details['problems'][0]


def test_the_sentence_names_the_position_and_the_id(bank: dict) -> None:
    details = refused(fv_scene.canonical_views, bank, [view(1), view(2), view(3), view(4, floor='L9')])
    assert details['problems'] == ['views[3] (v4).floor: not a floor of this version']
    details = refused(fv_scene.canonical_views, bank, [view(1), 'x', None, {**view(2), 'colour': 'red'}])
    assert details['problems'] == ['views[1]: not an object', 'views[2]: not an object',
                                   'views[3] (v2) (colour): not a member of a view']
    assert refused(fv_scene.canonical_views, bank, {'v1': view()}) == {'problems': ['views: not a list'], 'count': 1}


def test_fifty_views_pass_and_fifty_one_do_not(bank: dict) -> None:
    fifty = [view(n) for n in range(1, 51)]
    assert [v['id'] for v in fv_scene.canonical_views(bank, fifty)] == [f'v{n}' for n in range(1, 51)]
    details = refused(fv_scene.canonical_views, bank, [*fifty, view(51)])
    assert details['count'] == 1 and details['problems'] == ['views: more than 50 views (51)']
    assert fv_scene.MAX_VIEWS == 50


def test_a_repeated_id_is_refused_naming_the_first(bank: dict) -> None:
    details = refused(fv_scene.canonical_views, bank, [view(1), view(2), view(1, name='Again')])
    assert details['problems'] == ['views[2] (v1).id: not unique (views[0] has it)']


def test_many_problems_are_the_first_twenty_with_the_count(bank: dict) -> None:
    with pytest.raises(ApiError) as caught:
        fv_scene.canonical_views(bank, [view(n, mode='fly') for n in range(1, 26)])
    e = caught.value
    assert e.details['count'] == 25 and len(e.details['problems']) == 20 and e.message.endswith(' and 5 more')
    assert e.details['problems'][0].startswith('views[0] (v1).mode')
    assert fv_scene.MAX_PROBLEMS == 20


def test_live_views_is_lenient(bank: dict) -> None:
    raw = [view(1), view(2, floor='L9'), 'junk', view(3, yaw=360), view(1, name='dup'), view(4, name='  trimmed '),
           {**view(5), 'colour': 'red'}, view(6, target=None), None]
    out = fv_scene.live_views(bank, raw)
    assert [v['id'] for v in out] == ['v1', 'v4', 'v6'] and out[0]['name'] == 'View 1' and out[1]['name'] == 'trimmed'
    for odd in (None, {}, 'x', 7, {'v1': view()}, (view(),)):
        assert fv_scene.live_views(bank, odd) == []
    # at most the first 50 that pass, after dropping
    many = [view(n) if n % 2 else view(n, mode='fly') for n in range(1, 301)]
    assert len(fv_scene.live_views(bank, many)) == 50
    assert [v['id'] for v in fv_scene.live_views(bank, [view(n, mode='x') for n in range(1, 10)] + [view(99)])] == ['v99']


# ---------------------------------------------------------------------------------------------------- the PUT
def test_a_put_saves_looks_and_views_and_every_reader_shows_them(client: TestClient, data_copy: Path,
                                                                 template_file: Path) -> None:
    sent_views = [view(2, floor='L2', floors='L2', mode='orbit', target=[3.0, 4.0, 0.0], straight=True),
                  view(1, name='  Entrance  ')]
    r = put(client, looks={g: LOOKS[g] for g in reversed(list(LOOKS))}, views=sent_views)
    assert r.status_code == 200, r.text[:500]
    body = r.json()
    assert body['revision'] == 1 and list(body['looks']) == list(LOOKS) and body['looks'] == LOOKS
    assert [v['id'] for v in body['views']] == ['v2', 'v1'] and body['views'][1]['name'] == 'Entrance'   # tour order, trimmed
    assert body['views'][0]['target'] == [3.0, 4.0, 0.0] and body['views'][0]['straight'] is True
    assert 'target' not in body['views'][1] and 'straight' not in body['views'][1] and body['views'][1]['at'] == [1.5, -2.25, 1.6]
    assert 'modelChoices' not in body and body['pieceEdits'] == {} and body['heights'] == {}
    # every reader: GET, the version detail, a fresh API on the same files
    assert client.get(HEIGHTS).json() == body and client.get(BANK).json()['overrides'] == body
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).json() == body
    # the file: the members after the furniture keys, in the file's order, as the answer has them
    raw = overrides_path(data_copy).read_bytes()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'looks', 'views', 'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert saved['looks'] == LOOKS and [v['id'] for v in saved['views']] == ['v2', 'v1'] and saved['views'][1]['name'] == 'Entrance'
    assert list(saved['views'][0]) == ['id', 'name', 'mode', 'floor', 'floors', 'at', 'yaw', 'pitch', 'target', 'lens', 'eye',
                                       'straight']
    assert 'null' not in json.dumps(saved['views'])


def test_looks_alone_and_views_alone(client: TestClient, data_copy: Path) -> None:
    r = put(client, looks={'walls': '#112233'})
    assert r.status_code == 200 and r.json()['looks'] == {'walls': '#112233'} and 'views' not in r.json()
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == {'walls': '#112233'} and 'views' not in saved
    r = put(client, views=[view()])                                            # looks left out: kept
    assert r.json()['looks'] == {'walls': '#112233'} and len(r.json()['views']) == 1 and r.json()['revision'] == 2
    r = put(client, looks={'stairs': '#445566'})                               # a value replaces the whole member
    assert r.json()['looks'] == {'stairs': '#445566'} and len(r.json()['views']) == 1


def test_left_out_keeps_and_empty_clears(client: TestClient, data_copy: Path) -> None:
    assert put(client, looks=LOOKS, views=[view(1), view(2)]).status_code == 200
    # a heights-only save and a record save never drop them
    r = client.put(HEIGHTS, json={'heights': {'table': 600}})
    assert r.status_code == 200 and r.json()['revision'] == 2 and r.json()['looks'] == LOOKS and len(r.json()['views']) == 2
    r = client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}}})
    assert r.status_code == 200 and r.json()['looks'] == LOOKS and len(r.json()['views']) == 2
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == LOOKS and len(saved['views']) == 2 and 'pieceEdits' in saved
    # a modelChoices save keeps them too
    r = client.put(HEIGHTS, json={'heights': {}, 'modelChoices': {'kinds': {'seat': 'box'}}})
    assert r.status_code == 200 and r.json()['looks'] == LOOKS and len(r.json()['views']) == 2
    # {} and [] remove the members one by one
    r = put(client, looks={})
    assert r.status_code == 200 and 'looks' not in r.json() and len(r.json()['views']) == 2
    assert 'looks' not in read_json(overrides_path(data_copy)) and 'views' in read_json(overrides_path(data_copy))
    r = put(client, views=[])
    assert r.status_code == 200 and 'views' not in r.json() and 'looks' not in r.json()
    saved = read_json(overrides_path(data_copy))
    assert 'looks' not in saved and 'views' not in saved and 'null' not in json.dumps(saved) and saved['modelChoices']
    assert 'looks' not in client.get(BANK).json()['overrides'] and 'views' not in client.get(BANK).json()['overrides']
    # an object of absent groups is none, too (pydantic drops the nulls)
    assert put(client, looks=LOOKS).status_code == 200
    r = put(client, looks={'walls': None})
    assert r.status_code == 200 and 'looks' not in r.json()


def test_a_refused_put_leaves_the_saved_file_untouched(client: TestClient, data_copy: Path) -> None:
    assert put(client, looks=LOOKS, views=[view(1)]).status_code == 200
    before = overrides_path(data_copy).read_bytes()
    bad = [
        {'looks': {'walls': '#FFFFFF'}},
        {'looks': {'glass': '#ff2bd6', 'stairs': 'blue'}, 'views': [view(2)]},
        {'views': [view(1), view(1)]},
        {'views': [view(1, floor='L9')]},
        {'views': [view(1, name='   ')]},
        {'views': [view(n) for n in range(1, 52)]},
        {'views': [view(1, yaw=360.0)]},
        {'views': [view(1, at=[0, 0, 5000])]},
        {'looks': LOOKS, 'views': [view(1, lens=11)], 'heights': {'table': 600}},     # a good heights map is not saved either
    ]
    for body in bad:
        r = client.put(HEIGHTS, json={'heights': {}, **body})
        e = err(r, 422, 'invalid_furniture_edits')
        assert e['details']['count'] >= 1 and 1 <= len(e['details']['problems']) <= 20, body
        assert overrides_path(data_copy).read_bytes() == before, body
    assert client.get(HEIGHTS).json()['revision'] == 1
    # the sentences, by their text
    e = err(put(client, views=[view(1), view(2, floor='L9')]), 422, 'invalid_furniture_edits')
    assert e['details'] == {'problems': ['views[1] (v2).floor: not a floor of this version'], 'count': 1}
    e = err(put(client, looks={'walls': '#FFFFFF'}), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['looks.walls: not a colour #rrggbb in lower case (or the selection colour #ff2bd6)']
    # the looks' and the views' faults are each their own 422 (looks first): not mixed in one
    assert 'looks.' in err(put(client, looks={'walls': 'x'}, views=[view(1, floor='L9')]), 422,
                           'invalid_furniture_edits')['details']['problems'][0]


def test_pydantic_refuses_what_the_contract_does_not_have(client: TestClient) -> None:
    for bad in ({'looks': {'floor': '#ffffff'}}, {'looks': {'walls': 7}}, {'looks': ['#ffffff']}, {'views': {'v1': view()}},
                {'views': [{**view(), 'colour': 'red'}]}, {'views': [{**view(), 'straight': False}]},
                {'views': [{**view(), 'at': [1, 2]}]}, {'views': [{**view(), 'mode': 'fly'}]},
                {'views': [{k: v for k, v in view().items() if k != 'lens'}]}):
        r = put(client, **bad)
        assert r.status_code == 422 and 'detail' in r.json() and 'error' not in r.json(), (bad, r.text[:300])


def test_a_number_that_is_not_finite_is_refused(client: TestClient, data_copy: Path) -> None:
    """Python's JSON takes NaN and Infinity (pydantic's floats too): the view's check refuses them."""
    for bad in ('NaN', 'Infinity', '-Infinity'):
        raw = json.dumps({'heights': {}, 'views': [view(1)]}).replace('"yaw": 90.0', f'"yaw": {bad}')
        r = client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'})
        e = err(r, 422, 'invalid_furniture_edits')
        assert e['details']['problems'] == ['views[0] (v1).yaw: not a number from 0 up to 360 degrees']
    raw = json.dumps({'heights': {}, 'views': [view(1)]}).replace('"at": [1.5, -2.25, 1.6]', '"at": [1.5, NaN, 1.6]')
    err(client.put(HEIGHTS, content=raw, headers={'Content-Type': 'application/json'}), 422, 'invalid_furniture_edits')
    assert not overrides_path(data_copy).exists()


def test_views_are_checked_against_the_version_of_the_put(client: TestClient, data_copy: Path) -> None:
    """Level 2 is a floor of the bank's v2; a view of a floor the version lacks is refused whatever another version has."""
    r = put(client, views=[view(1, floor='L2', floors='L2')])
    assert r.status_code == 200 and r.json()['views'][0]['floor'] == 'L2'
    e = err(put(client, views=[view(1, floor='L3')]), 422, 'invalid_furniture_edits')
    assert '.floor: not a floor of this version' in e['details']['problems'][0]
    e = err(put(client, views=[view(1, floors='L3')]), 422, 'invalid_furniture_edits')
    assert ".floors: not 'all' or a floor of this version" in e['details']['problems'][0]


def test_the_looks_and_the_views_are_checked_after_the_record(client: TestClient) -> None:
    """A fault in the record is the record's 422, whatever the looks and views say."""
    r = put(client, looks={'walls': 'x'}, views=[view(1, floor='L9')], pieceEdits={'L1-seat-004': {'kind': 'no-such-kind'}},
            kindEdits={}, addedKinds=[], addedBoxes=[], lastAdded={}, maxScenes={})
    e = err(r, 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 1 and 'pieceEdits' in e['details']['problems'][0]
    r = put(client, looks={'walls': '#112233'}, views=[view(1)], modelChoices={'pieces': {'L1-seat-999': 'box'}})
    assert 'modelChoices' in err(r, 422, 'invalid_furniture_edits')['details']['problems'][0]


# ---------------------------------------------------------------------------------------------------- the 412
def test_the_412_details_carry_the_live_looks_and_views(client: TestClient) -> None:
    assert put(client, looks=LOOKS, views=[view(1), view(2)]).status_code == 200
    r = client.put(HEIGHTS, json={'heights': {}, 'looks': {'walls': '#000000'}}, headers={'If-Match': '"0"'})
    e = err(r, 412, 'revision_conflict')
    live = client.get(HEIGHTS).json()
    assert e['details']['revision'] == 1 and e['details']['looks'] == live['looks'] == LOOKS
    assert e['details']['views'] == live['views'] and [v['id'] for v in e['details']['views']] == ['v1', 'v2']
    assert list(e['details']['looks']) == list(LOOKS)
    assert client.get(HEIGHTS).json()['looks'] == LOOKS                                # nothing was written
    # a current If-Match is taken; once removed, the 412's details have no key for them
    r = client.put(HEIGHTS, json={'heights': {}, 'looks': {}, 'views': []}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and 'looks' not in r.json() and 'views' not in r.json()
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    assert 'looks' not in e['details'] and 'views' not in e['details'] and e['details']['revision'] == 2


# ---------------------------------------------------------------------------------------------------- lenient on read
def test_a_hand_written_file_with_odd_entries_is_answered_without_them(client: TestClient, data_copy: Path,
                                                                         template_file: Path) -> None:
    odd_views = [view(1), view(2, floor='L9'), 'junk', view(3, yaw=400.0), view(1, name='dup'), None, view(4, mode='fly'),
                 {**view(5), 'colour': 'red'}, view(6, name='  Six  ', straight=True)]
    odd_looks = {'stairs': '#000000', 'bogus': '#ffffff', 'walls': '#ABCDEF', 'glass': '#ff2bd6', 'slabs': 5,
                 'lintels': '#112233'}
    write_file(data_copy, looks=odd_looks, views=odd_views)
    want_looks = {'lintels': '#112233', 'stairs': '#000000'}
    r = client.get(HEIGHTS)
    assert r.status_code == 200 and r.json()['looks'] == want_looks and list(r.json()['looks']) == ['lintels', 'stairs']
    assert [v['id'] for v in r.json()['views']] == ['v1', 'v6'] and r.json()['views'][1]['name'] == 'Six'
    assert client.get(BANK).json()['overrides'] == r.json()
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['looks'] == want_looks and [v['id'] for v in e['details']['views']] == ['v1', 'v6']
    # a save that does not send them keeps the file's entries as they are (they are only not shown) and still succeeds
    r = client.put(HEIGHTS, json={'heights': {'table': 700}})
    assert r.status_code == 200 and r.json()['looks'] == want_looks and len(r.json()['views']) == 2
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == odd_looks and len(saved['views']) == len(odd_views)
    # a save that sends them replaces the whole member, odd entries gone
    r = put(client, looks={'walls': '#123456'}, views=[view(9)])
    assert r.status_code == 200 and r.json()['looks'] == {'walls': '#123456'} and [v['id'] for v in r.json()['views']] == ['v9']
    saved = read_json(overrides_path(data_copy))
    assert saved['looks'] == {'walls': '#123456'} and [v['id'] for v in saved['views']] == ['v9']
    # every entry odd: no member in the answer
    write_file(data_copy, looks={'bogus': '#ffffff', 'walls': 'red'}, views=[view(1, floor='L9'), 'x'])
    with make_client(data_copy, template_file) as fresh:
        body = fresh.get(HEIGHTS).json()
        assert 'looks' not in body and 'views' not in body and 'looks' not in fresh.get(BANK).json()['overrides']


def test_the_model_is_read_only_when_the_file_has_views(client: TestClient, data_copy: Path) -> None:
    """The lazy model of overrides_of: looks need none, views need the floors, a file with neither never asks."""
    store = LocalStore(data_copy)

    def boom() -> dict:
        raise AssertionError('the model was read')

    store.write_overrides('bank-sampeng', 2, {}, fv={'looks': LOOKS})
    saved = store.read_overrides('bank-sampeng', 2)
    assert views_module.overrides_of(saved, boom).looks is not None
    assert views_module.conflict_details(saved, boom)['looks'] == LOOKS                  # type: ignore[arg-type]
    store.write_overrides('bank-sampeng', 2, {}, fv={'views': [view(1)]})
    saved = store.read_overrides('bank-sampeng', 2)
    with pytest.raises(AssertionError):
        views_module.overrides_of(saved, boom)
    with pytest.raises(ValueError, match='saved views'):
        views_module.overrides_of(saved, None)
    assert views_module.overrides_of(None, boom).views == [] and views_module.overrides_of(None, None).looks is None


# ---------------------------------------------------------------------------------------------------- a version without furniture
def test_a_version_without_furniture_takes_a_scene_only_put(client: TestClient, data_copy: Path, template_file: Path) -> None:
    detail = client.get(BANK_V1).json()
    assert detail['hasFurniture'] is False
    floors = [f['key'] for f in detail['floors']]
    assert floors
    err(client.get(HEIGHTS_V1), 404, 'no_furniture')                                 # the GET is as it was
    r = put(client, HEIGHTS_V1, looks={'walls': '#112233'}, views=[view(1, floor=floors[0], floors=floors[-1])])
    assert r.status_code == 200, r.text[:500]
    body = r.json()
    assert body['revision'] == 1 and body['heights'] == {} and body['pieceEdits'] == {} and body['looks'] == {'walls': '#112233'}
    assert body['views'][0]['floor'] == floors[0] and body['views'][0]['floors'] == floors[-1]
    saved = read_json(overrides_path(data_copy, 1))
    assert list(saved) == ['format', 'heights', 'looks', 'views', 'revision', 'updatedAt'] and saved['heights'] == {}
    assert client.get(BANK_V1).json()['overrides'] == body                           # the version detail has them
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(BANK_V1).json()['overrides'] == body
    # left out keeps, {} and [] remove; every furniture member empty or absent is accepted
    r = put(client, HEIGHTS_V1, pieceEdits={}, kindEdits={}, addedKinds=[], addedBoxes=[], lastAdded={}, maxScenes={},
            modelChoices={}, views=[])
    assert r.status_code == 200 and r.json()['looks'] == {'walls': '#112233'} and 'views' not in r.json()
    r = put(client, HEIGHTS_V1, modelChoices={'pieces': {}, 'kinds': {}}, looks={})
    assert r.status_code == 200 and 'looks' not in r.json() and r.json()['revision'] == 3
    saved = read_json(overrides_path(data_copy, 1))
    assert set(saved) == {'format', 'heights', 'revision', 'updatedAt'} and saved['heights'] == {}
    # the views are checked against that version's floors
    e = err(put(client, HEIGHTS_V1, views=[view(1, floor='L9')]), 422, 'invalid_furniture_edits')
    assert e['details']['problems'] == ['views[0] (v1).floor: not a floor of this version']


def test_a_version_without_furniture_still_refuses_a_furniture_body(client: TestClient, data_copy: Path) -> None:
    scene = {'looks': {'walls': '#112233'}, 'views': [view(1)]}
    for body in ({'heights': {'table': 600}}, {'pieceEdits': {'L1-table-001': {'removed': True}}},
                 {'kindEdits': {'seat': {'label': 'Chair'}}}, {'addedKinds': [CUSTOM]},
                 {'addedBoxes': [ADDED]}, {'lastAdded': {'custom': 1}}, {'maxScenes': {'a': SCENE}},
                 {'modelChoices': {'kinds': {'seat': 'box'}}}, {'modelChoices': {'flips': {'L1-seat-004': True}}}):
        r = client.put(HEIGHTS_V1, json={'heights': {}, **scene, **body})
        err(r, 404, 'no_furniture')
        assert not overrides_path(data_copy, 1).exists(), body
    # a body with no scene member would save nothing: the 404 it always had
    err(client.put(HEIGHTS_V1, json={'heights': {}}), 404, 'no_furniture')
    err(client.put(HEIGHTS_V1, json={'heights': {}, 'pieceEdits': {}, 'modelChoices': {}}), 404, 'no_furniture')
    assert not overrides_path(data_copy, 1).exists()
    # a body that is not valid at all is FastAPI's 422, as before
    assert client.put(HEIGHTS_V1, json={'looks': {}}).status_code == 422
    # readMaxSend and the CSV are as they were
    assert client.get(f'{BANK_V1}/downloads/furniture-csv').status_code == 404


def test_the_if_match_of_a_scene_only_put(client: TestClient) -> None:
    assert put(client, HEIGHTS_V1, looks={'walls': '#112233'}).status_code == 200
    e = err(client.put(HEIGHTS_V1, json={'heights': {}, 'looks': {'walls': '#000000'}}, headers={'If-Match': '"0"'}), 412,
            'revision_conflict')
    assert e['details']['revision'] == 1 and e['details']['looks'] == {'walls': '#112233'}
    r = client.put(HEIGHTS_V1, json={'heights': {}, 'looks': {'walls': '#000000'}}, headers={'If-Match': '"1"'})
    assert r.status_code == 200 and r.json()['looks'] == {'walls': '#000000'} and r.json()['revision'] == 2


# ---------------------------------------------------------------------------------------------------- the carry
def two_versions(tmp: Path, old: dict, new: dict, looks: Any = None, views: Any = None, record: dict[str, Any] | None = None,
                 heights: dict[str, int] | None = None) -> tuple[LocalStore, dict | None, dict | None]:
    """v1 = `old` with the looks, the views and a record saved, v2 = `new` saved with the carry tick: (store,
    carried-edits.json or None, v2's overrides.json or None)."""
    tmp.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp)
    add_version(store, old)
    fv = {k: v for k, v in (('looks', looks), ('views', views)) if v is not None}
    store.write_overrides('carry', 1, heights or {}, fv=fv or None, **(record or {}))
    assert add_version(store, new, carry=1) == 2
    d = store.version_dir('carry', 2)
    rec_file, o_file = d / 'source' / 'carried-edits.json', d / 'overrides.json'
    return store, read_json(rec_file) if rec_file.is_file() else None, \
        read_json(o_file) if o_file.is_file() else None  # type: ignore[return-value]


def test_looks_and_views_carry_alone_with_the_same_drawing(tmp_path: Path, bank: dict, template_file: Path) -> None:
    views = [view(3, floor='L2', floors='L2'), view(1), view(2, mode='orbit', target=[0.0, 1.0, 2.0], straight=True)]
    store, rec, o = two_versions(tmp_path, bank, bank, LOOKS, views)
    assert rec is None                                                                # nothing is listed: no edit, no row
    assert o is not None and list(o) == ['format', 'heights', 'looks', 'views', 'revision', 'updatedAt']
    assert o['looks'] == LOOKS and o['revision'] == 1 and o['heights'] == {}
    assert [v['id'] for v in o['views']] == ['v3', 'v1', 'v2'] and o['views'] == [fv_scene.live_views(bank, [v])[0] for v in views]
    with make_client(store.root, template_file) as c:
        d = c.get(f'{P}/carry/versions/2').json()
        assert 'carriedEdits' not in d and d['overrides']['looks'] == LOOKS and len(d['overrides']['views']) == 3
    # looks alone, views alone
    _, _, o = two_versions(tmp_path / 'looks', bank, bank, {'walls': '#112233'})
    assert o is not None and o['looks'] == {'walls': '#112233'} and 'views' not in o
    _, _, o = two_versions(tmp_path / 'views', bank, bank, None, [view(1)])
    assert o is not None and o['views'][0]['id'] == 'v1' and 'looks' not in o


def test_the_looks_carry_without_reading_the_old_model(tmp_path: Path, bank: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    tmp_path.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp_path)
    add_version(store, bank)
    store.write_overrides('carry', 1, {}, fv={'looks': LOOKS})
    calls: list[int] = []
    real = LocalStore.stored_model

    def counting(self: LocalStore, project_id: str, n: int) -> Any:
        calls.append(n)
        return real(self, project_id, n)

    monkeypatch.setattr(LocalStore, 'stored_model', counting)
    assert add_version(store, bank, carry=1) == 2
    assert calls == [] and read_json(store.version_dir('carry', 2) / 'overrides.json')['looks'] == LOOKS    # type: ignore[index]
    # views need the old model's floors: read once
    store.write_overrides('carry', 2, {}, fv={'views': [view(1)]})
    assert add_version(store, bank, carry=2) == 3
    assert calls == [2] and read_json(store.version_dir('carry', 3) / 'overrides.json')['views'][0]['id'] == 'v1'  # type: ignore[index]


def test_views_follow_their_floor_through_the_floor_pairing(tmp_path: Path, bank: dict) -> None:
    """A floor added in front: the old keys move up one by position, levels as they were (Level 1 is L2 now)."""
    new = basement(bank)
    views = [view(1, floor='L1', floors='all'), view(2, floor='L2', floors='L2', mode='orbit', target=[1.0, 2.0, 3.0]),
             view(3, floor='L1', floors='L2', yaw=10.5, at=[9.0, 8.0, 7.0])]
    _, rec, o = two_versions(tmp_path, bank, new, LOOKS, views)
    assert o is not None and rec is None
    assert o['looks'] == LOOKS
    got = o['views']
    assert [(v['id'], v['floor'], v['floors']) for v in got] == [('v1', 'L2', 'all'), ('v2', 'L3', 'L3'), ('v3', 'L2', 'L3')]
    # everything else as it was: name, mode, numbers, the optional members
    assert got[1]['target'] == [1.0, 2.0, 3.0] and got[1]['mode'] == 'orbit' and got[2]['yaw'] == 10.5
    assert got[2]['at'] == [9.0, 8.0, 7.0] and got[0]['name'] == 'View 1' and got[0]['eye'] == 1.6
    # the same floors by key: unchanged
    _, _, o = two_versions(tmp_path / 'same', bank, bank, None, views)
    assert [(v['id'], v['floor'], v['floors']) for v in o['views']] == [('v1', 'L1', 'all'), ('v2', 'L2', 'L2'),   # type: ignore[index]
                                                                          ('v3', 'L1', 'L2')]


def test_a_view_on_a_floor_without_a_pair_is_dropped_and_not_listed(tmp_path: Path, bank: dict) -> None:
    # FVR, R1-2 changed the scenario: this test made Level 2 'move to another level (4.5): no pair', which is now a floor whose
    # level was corrected (it pairs as its boxes do: test_fvr_carry.py). A floor with no pair is one whose stack is gone.
    new = bank
    bank = copy.deepcopy(new)
    bank['floors'][1] = {**bank['floors'][1], 'stack': 'tower'}                 # Level 2 stood in a stack the new drawing lacks
    views = [view(1, floor='L1', floors='all'), view(2, floor='L2', floors='L2'), view(3, floor='L1', floors='L2'),
             view(4, floor='L2', floors='all'), view(5, floor='L1', floors='L1', name='Kept')]
    _, rec, o = two_versions(tmp_path, bank, new, {'walls': '#112233'}, views)
    assert rec is None                                                           # not listed anywhere
    assert o is not None and [v['id'] for v in o['views']] == ['v1', 'v5'] and o['looks'] == {'walls': '#112233'}
    # the same floor's views of the old key do not follow a key: Level 1 pairs with Level 1 only
    _, _, o = two_versions(tmp_path / 'again', bank, new, None, [view(1, floor='L2', floors='L2'), view(2)])
    assert o is not None and [v['id'] for v in o['views']] == ['v2']
    # nothing carries: no overrides.json at all (and no looks either)
    _, rec, o = two_versions(tmp_path / 'none', bank, new, None, [view(1, floor='L2', floors='L2')])
    assert o is None and rec is None


def test_looks_and_views_carry_beside_edits(tmp_path: Path, bank: dict) -> None:
    from walkthrough_api import furniture_edits as fe
    live = fe.live(bank, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    new = basement(bank)
    _, rec, o = two_versions(tmp_path, bank, new, LOOKS, [view(1, floor='L2', floors='all')],
                             record={'piece_edits': live['pieceEdits'], 'edits': {k: live[k] for k in fe.NEW_KEYS}},
                             heights={'table': 600})
    assert rec is not None and rec['carried'] == {'L1-table-001': 'L2-table-001'} and rec['notCarried'] == []
    assert o is not None and o['pieceEdits']['L2-table-001'] == {'removed': True} and o['heights'] == {'table': 600}
    assert o['looks'] == LOOKS and [(v['id'], v['floor']) for v in o['views']] == [('v1', 'L3')]
    assert list(o) == ['format', 'heights', 'pieceEdits', 'looks', 'views', 'revision', 'updatedAt']


def test_a_record_without_looks_or_views_carries_exactly_as_before(tmp_path: Path, bank: dict) -> None:
    from walkthrough_api import furniture_edits as fe
    live = fe.live(bank, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    new = basement(bank)
    _, rec, o = two_versions(tmp_path, bank, new, record={'piece_edits': live['pieceEdits'],
                                                          'edits': {k: live[k] for k in fe.NEW_KEYS}}, heights={'table': 600})
    assert o is not None and 'looks' not in o and 'views' not in o
    assert list(o) == ['format', 'heights', 'pieceEdits', 'revision', 'updatedAt'] and o['revision'] == 1
    assert o['pieceEdits']['L2-table-001'] == {'removed': True} and o['heights'] == {'table': 600}
    # empty looks and views (a file that holds them empty, or only odd entries) change nothing either
    _, _, same = two_versions(tmp_path / 'odd', bank, new, {'bogus': '#ffffff', 'walls': 'red'}, [view(1, floor='L9'), 'x'],
                              record={'piece_edits': live['pieceEdits'], 'edits': {k: live[k] for k in fe.NEW_KEYS}},
                              heights={'table': 600})
    assert same == {**o, 'updatedAt': same['updatedAt']}                         # type: ignore[index]
    # nothing at all: no file
    _, rec, o = two_versions(tmp_path / 'empty', bank, new)
    assert o is None and rec is None


def test_carry_scene_directly(bank: dict) -> None:
    new = basement(bank)
    assert fv_scene.carry_scene(bank, None, None, new) == {} and fv_scene.carry_scene(None, {}, [], new) == {}
    assert fv_scene.carry_scene(None, LOOKS, None, new) == {'looks': LOOKS}                 # looks need no old model
    out = fv_scene.carry_scene(bank, {'bogus': '#fff', 'walls': '#112233'}, [view(1), view(2, floor='L2', floors='L2'), 'x'], new)
    assert list(out) == ['looks', 'views'] and out['looks'] == {'walls': '#112233'}
    assert [(v['id'], v['floor'], v['floors']) for v in out['views']] == [('v1', 'L2', 'all'), ('v2', 'L3', 'L3')]
    # at most 50 views carry, after the dropping
    many = [view(n, floor='L2' if n % 2 else 'L1') for n in range(1, 61)]
    assert len(fv_scene.carry_scene(bank, None, many, new)['views']) == 50
