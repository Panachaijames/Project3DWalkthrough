"""Box editing, step BE2 (docs/boxes/BE-DESIGN.md BE-3, BE-6, BE-7.1; docs/contract-issues/BE2.md): the furniture PUT
with the whole record (BEA-8): mixed edits in one save, the body rule for an older tab, the counter that never hands an id
out twice, the heights of added kinds, 422 invalid_furniture_edits, the 412's details, lenient reads, the store's
write_overrides, and no null in any answer."""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from kit import make_client, read_json
from walkthrough_api.jsonio import dumps_pretty
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
BANK = f'{P}/bank-sampeng/versions/2'
HEIGHTS = f'{BANK}/furniture-heights'
CUSTOM = {'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0, 'onTop': False,
          'support': False, 'blocks': True}
LAMP = {'key': 'lamp', 'label': 'Lamp', 'colour': '#ffd23f', 'height': 500, 'base': 0, 'onTop': True, 'support': False,
        'blocks': True}
SEAT4 = {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}          # L1-seat-004 moved 1.0, 0.5 m
ADDED = {'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'custom-1', 'x': 3.0, 'y': 2.0, 'rot': 0.0, 'w': 0.6, 'd': 0.6,
         'name': 'Extra', 'by': 'app'}


def err(r, status: int, code: str) -> dict:
    assert r.status_code == status, (r.status_code, r.text[:400])
    body = r.json()
    assert set(body) == {'error'} and body['error']['code'] == code and body['error']['message'], body
    return body['error']


def overrides_path(data: Path) -> Path:
    return data / 'projects' / 'bank-sampeng' / 'versions' / '2' / 'overrides.json'


def full(**more: Any) -> dict[str, Any]:
    """A body of step BE: all seven members (empty = none), as the staff app sends it beyond deletions (BE-8.1)."""
    body: dict[str, Any] = {'heights': {}, 'pieceEdits': {}, 'kindEdits': {}, 'addedKinds': [], 'addedBoxes': [],
                            'lastAdded': {}, 'maxScenes': {}}
    body.update(more)
    return body


def nulls(v: Any, path: str = '') -> list[str]:
    if v is None:
        return [path]
    if isinstance(v, dict):
        return [p for k, x in v.items() for p in nulls(x, f'{path}.{k}')]
    if isinstance(v, list):
        return [p for i, x in enumerate(v) for p in nulls(x, f'{path}[{i}]')]
    return []


MIXED = full(heights={'custom-1': 1150, 'table': 600},
             pieceEdits={'L1-seat-004': {'kind': 'custom-1', 'name': "Manager's chair", 'place': SEAT4},
                         'L1-table-001': {'removed': True}, 'L2-seat-003': {'name': 'Upstairs'},
                         'L1-seat-011': {'kind': 'lamp'}},
             kindEdits={'seat': {'label': 'Seat back'}, 'computer': {'colour': '#d35400'}},
             addedKinds=[CUSTOM, LAMP], addedBoxes=[ADDED], lastAdded={'L1-seat': 901, 'custom': 1})


# ---------------------------------------------------------------------------------------------------- one save, every edit
def test_mixed_edits_in_one_put_and_every_reader_shows_them(client: TestClient, data_copy: Path,
                                                             template_file: Path) -> None:
    r = client.put(HEIGHTS, json=MIXED)
    assert r.status_code == 200, r.text[:500]
    body = r.json()
    assert not nulls({k: v for k, v in body.items() if k != 'updatedAt'})                   # BEA-8: no nulls
    assert body['heights'] == {'table': 600, 'custom-1': 1150} and list(body['heights']) == ['table', 'custom-1']
    pe = body['pieceEdits']
    # closed (the table's computer and phone go with it), in the furniture list's order (L1-seat-004 is custom-1 now)
    assert pe['L1-seat-004'] == {'kind': 'custom-1', 'name': "Manager's chair", 'place': SEAT4}
    assert pe['L1-computer-002'] == {'removed': True} and pe['L1-phone-001'] == {'removed': True}
    assert pe['L2-seat-003'] == {'name': 'Upstairs'} and pe['L1-seat-011'] == {'kind': 'lamp'}
    assert list(pe)[-1] == 'L2-seat-003' and list(pe).index('L1-seat-004') > list(pe).index('L1-table-001')
    assert body['kindEdits'] == {'computer': {'colour': '#d35400'}, 'seat': {'label': 'Seat back'}}
    assert body['addedKinds'] == [CUSTOM, LAMP] and body['addedBoxes'] == [ADDED]
    assert body['lastAdded'] == {'L1-seat': 901, 'custom': 1} and 'maxScenes' not in body
    assert body['revision'] == 1
    # every reader: the GET, getVersion, a fresh API on the same files
    assert client.get(HEIGHTS).json() == body
    assert client.get(BANK).json()['overrides'] == body
    with make_client(data_copy, template_file) as fresh:
        assert fresh.get(HEIGHTS).json() == body
    # the file: the record's order, written by hand (no nulls), the same members as the answer
    raw = overrides_path(data_copy).read_bytes()
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded',
                           'revision', 'updatedAt'] and raw == dumps_pretty(saved)
    assert {k: saved[k] for k in ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded')} == \
        {k: body[k] for k in ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded')}


def test_an_entry_with_only_a_kind_and_a_place_without_floor(client: TestClient) -> None:
    """BE-6's pin: the answer carries exactly the members set, never "removed": null, "name": null, "floor": null."""
    r = client.put(HEIGHTS, json=full(pieceEdits={'L1-seat-004': {'kind': 'sofa'}, 'L1-seat-005': {'place': SEAT4}}))
    pe = r.json()['pieceEdits']
    assert pe['L1-seat-004'] == {'kind': 'sofa'} and set(pe['L1-seat-005']) == {'place'}
    assert set(pe['L1-seat-005']['place']) == {'x', 'y', 'rot', 'w', 'd'}
    assert '"removed":null' not in r.text.replace(' ', '') and 'null' not in r.text.replace('"updatedAt":null', '')
    # a place on another floor carries `floor`
    r = client.put(HEIGHTS, json=full(pieceEdits={'L1-seat-004': {'place': {**SEAT4, 'floor': 'L2'}}}))
    assert r.json()['pieceEdits']['L1-seat-004']['place']['floor'] == 'L2'


def test_normalised_and_equal_to_the_model_dropped(client: TestClient) -> None:
    r = client.put(HEIGHTS, json=full(
        # the drawn place (long side 0.613 along 90 degrees), written with its sides the other way round (the swap adds
        # 90: rot 0 becomes 90; since WO-4 / F6 a written 180 would become 270 and be kept: the turn is real, not folded)
        pieceEdits={'L1-seat-004': {'kind': 'seat', 'name': '  ', 'place': {'x': -2.147, 'y': 1.168, 'rot': 0,
                                                                             'w': 0.535, 'd': 0.613}},
                    'L1-seat-005': {'name': '  Trimmed  ', 'place': {'x': 1.00049, 'y': 2.0, 'rot': -30, 'w': 0.5,
                                                                     'd': 0.6}}},
        kindEdits={'seat': {'label': 'Chair / stool', 'colour': '#e07b00'}}))                       # = the model's
    body = r.json()
    assert r.status_code == 200 and 'L1-seat-004' not in body['pieceEdits'] and 'kindEdits' not in body
    assert body['pieceEdits']['L1-seat-005'] == {'name': 'Trimmed', 'place': {'x': 1.0, 'y': 2.0, 'rot': 60.0, 'w': 0.6,
                                                                              'd': 0.5}}


def test_a_place_keeps_its_real_turn(client: TestClient) -> None:
    """WO-4 / F6: the turn is kept in [0, 360) to 0.01, not folded; a place equal to the model's modulo 360 is dropped, one
    turned by 180 from it is kept; every turn in [0, 360) is accepted (and one outside it is wrapped)."""
    drawn = {'x': -2.147, 'y': 1.168, 'w': 0.613, 'd': 0.535}                 # L1-seat-004's own place, rot 90
    r = client.put(HEIGHTS, json=full(pieceEdits={
        'L1-seat-004': {'place': {**drawn, 'rot': 270.0}},                         # the model's turned by 180: kept
        'L1-seat-005': {'place': {'x': 1.0, 'y': 2.0, 'rot': 350.456, 'w': 0.6, 'd': 0.5}},
        'L1-seat-006': {'place': {'x': 3.0, 'y': 2.0, 'rot': 190.0, 'w': 0.6, 'd': 0.5}}}))
    body = r.json()
    assert r.status_code == 200, r.text[:400]
    assert body['pieceEdits']['L1-seat-004']['place']['rot'] == 270.0
    assert body['pieceEdits']['L1-seat-005']['place']['rot'] == 350.46
    assert body['pieceEdits']['L1-seat-006']['place']['rot'] == 190.0
    assert client.get(HEIGHTS).json()['pieceEdits']['L1-seat-004']['place']['rot'] == 270.0     # as stored
    r = client.put(HEIGHTS, json=full(pieceEdits={
        'L1-seat-004': {'place': {**drawn, 'rot': 450.0}},                         # 450 is 90 modulo 360: the model's: no place
        'L1-seat-005': {'place': {'x': 1.0, 'y': 2.0, 'rot': -10.0, 'w': 0.6, 'd': 0.5}}}))
    assert r.status_code == 200, r.text[:400]
    assert 'L1-seat-004' not in r.json()['pieceEdits'] and r.json()['pieceEdits']['L1-seat-005']['place']['rot'] == 350.0


# ---------------------------------------------------------------------------------------------------- the body rule
def test_an_older_tabs_put_keeps_kinds_names_places_and_the_five_keys(client: TestClient, data_copy: Path) -> None:
    """BE-7.1's body rule (BEA-8 "older tab"): pieceEdits with none of the five keys sets and clears `removed` only."""
    assert client.put(HEIGHTS, json=MIXED).status_code == 200
    before = client.get(HEIGHTS).json()
    # BX's body: delete L1-seat-005, and (as an older tab's map) L1-seat-004's `removed` only; L1-table-001 not sent
    r = client.put(HEIGHTS, json={'heights': before['heights'],
                                  'pieceEdits': {'L1-seat-005': {'removed': True}, 'L1-seat-004': {'removed': True}}})
    body = r.json()
    assert r.status_code == 200
    assert body['pieceEdits']['L1-seat-004'] == {'removed': True, 'kind': 'custom-1', 'name': "Manager's chair",
                                                 'place': SEAT4}
    assert body['pieceEdits']['L1-seat-005'] == {'removed': True}
    assert 'L1-table-001' not in body['pieceEdits'] and 'L1-computer-002' not in body['pieceEdits']      # cleared
    assert body['pieceEdits']['L2-seat-003'] == {'name': 'Upstairs'}                                     # kept
    for k in ('kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded'):
        assert body[k] == before[k], k
    # a BX body whose entries carry other members: only `removed` is taken (the rest is the saved record's)
    r = client.put(HEIGHTS, json={'heights': before['heights'], 'pieceEdits': {'L1-seat-004': {'removed': True,
                                                                                               'kind': 'sofa'}}})
    assert r.json()['pieceEdits']['L1-seat-004']['kind'] == 'custom-1'
    # a heights-only save keeps the file's members exactly
    raw = read_json(overrides_path(data_copy))
    assert client.put(HEIGHTS, json={'heights': {'table': 650}}).status_code == 200
    after = read_json(overrides_path(data_copy))
    assert {k: v for k, v in after.items() if k not in ('heights', 'revision', 'updatedAt')} == \
        {k: v for k, v in raw.items() if k not in ('heights', 'revision', 'updatedAt')}


def test_a_full_body_replaces_and_empty_clears(client: TestClient, data_copy: Path) -> None:
    assert client.put(HEIGHTS, json=MIXED).status_code == 200
    r = client.put(HEIGHTS, json=full(lastAdded={'L1-seat': 901, 'custom': 1}))
    body = r.json()
    assert body['pieceEdits'] == {} and all(k not in body for k in ('kindEdits', 'addedKinds', 'addedBoxes', 'maxScenes'))
    assert body['lastAdded'] == {'L1-seat': 901, 'custom': 1}                       # the counter never goes down
    r = client.put(HEIGHTS, json=full())                                            # sent empty: still the maximum
    assert r.json()['lastAdded'] == {'L1-seat': 901, 'custom': 1}
    saved = read_json(overrides_path(data_copy))
    assert list(saved) == ['format', 'heights', 'lastAdded', 'revision', 'updatedAt']


# ---------------------------------------------------------------------------------------------------- the counter
def test_the_counter_never_hands_an_id_out_twice(client: TestClient) -> None:
    """BEA-8 "counter": an added id or custom key at or below lastAdded that is not in the saved record is refused; one
    in the saved record is kept; lastAdded = the maximum of the saved one, the one sent and every number."""
    assert client.put(HEIGHTS, json=full(addedKinds=[CUSTOM], addedBoxes=[ADDED])).status_code == 200
    assert client.get(HEIGHTS).json()['lastAdded'] == {'L1-seat': 901, 'custom': 1}
    # the box deleted (taken out of the list), then a new box with the same id: refused
    assert client.put(HEIGHTS, json=full(addedKinds=[CUSTOM])).status_code == 200
    e = err(client.put(HEIGHTS, json=full(addedKinds=[CUSTOM], addedBoxes=[{**ADDED, 'x': 5.0}])), 422,
            'invalid_furniture_edits')
    assert 'L1-seat-901' in e['message'] and 'handed out before' in e['details']['problems'][0]
    # a new number is fine, and the counter follows it
    r = client.put(HEIGHTS, json=full(addedKinds=[CUSTOM], addedBoxes=[{**ADDED, 'id': 'L1-seat-902'}],
                                      lastAdded={'L1-seat': 902}))
    assert r.status_code == 200 and r.json()['lastAdded'] == {'L1-seat': 902, 'custom': 1}
    # a custom kind's key the same way
    assert client.put(HEIGHTS, json=full(lastAdded={'L1-seat': 902, 'custom': 1})).status_code == 200
    e = err(client.put(HEIGHTS, json=full(addedKinds=[CUSTOM])), 422, 'invalid_furniture_edits')
    assert 'custom-1' in e['message']
    # an id that is the model's, twice the same, of the wrong shape, 900 or below: refused
    for bad in ({**ADDED, 'id': 'L1-seat-004', 'kind': 'seat'}, {**ADDED, 'id': 'L1-seat-900', 'kind': 'seat'},
                {**ADDED, 'id': 'seat-905', 'kind': 'seat'}):
        err(client.put(HEIGHTS, json=full(addedBoxes=[bad])), 422, 'invalid_furniture_edits')
    twice = {**ADDED, 'id': 'L1-seat-910', 'kind': 'seat'}
    err(client.put(HEIGHTS, json=full(addedBoxes=[twice, twice])), 422, 'invalid_furniture_edits')


# ---------------------------------------------------------------------------------------------------- checks
def test_invalid_furniture_edits(client: TestClient) -> None:
    cases = [
        full(kindEdits={'spaceship': {'label': 'x'}}),                               # not a kind of the model
        full(kindEdits={'seat': {'colour': '#FF0000'}}),                             # not lower case
        full(kindEdits={'seat': {'colour': '#ff2bd6'}}),                             # the selection colour
        full(kindEdits={'seat': {'label': 'x' * 41}}),
        full(addedKinds=[{**CUSTOM, 'key': 'custom-x'}]),
        full(addedKinds=[{**CUSTOM, 'key': 'seat'}]),                                # the model has it
        full(addedKinds=[{**CUSTOM, 'height': 5}]),
        full(addedKinds=[CUSTOM, CUSTOM]),
        full(pieceEdits={'L1-seat-004': {'place': {**SEAT4, 'floor': 'L9'}}}),
        full(pieceEdits={'L1-seat-004': {'place': {**SEAT4, 'w': 31.0}}}),
        full(pieceEdits={'L1-seat-004': {'name': 'x' * 61}}),
        full(pieceEdits={'L1-seat-004': {'name': 'a\u0007b'}}),
        full(addedBoxes=[{**ADDED, 'kind': 'ufo'}], addedKinds=[CUSTOM]),
        full(addedBoxes=[{**ADDED, 'floor': 'L9'}], addedKinds=[CUSTOM]),
        full(lastAdded={'nonsense key': 3}),
        full(maxScenes={'k1': {'sent': 't', 'boxes': {'L1-seat-004': [1, 2, 3]}, 'gone': [], 'keys': {}}}),
    ]
    for body in cases:
        e = err(client.put(HEIGHTS, json=body), 422, 'invalid_furniture_edits')
        assert e['details']['count'] >= 1 and len(e['details']['problems']) == min(20, e['details']['count']), body
    many = full(pieceEdits={f'L1-seat-{i:03d}': {'name': 'x' * 61} for i in range(1, 26)})
    e = err(client.put(HEIGHTS, json=many), 422, 'invalid_furniture_edits')
    assert e['details']['count'] == 25 and len(e['details']['problems']) == 20 and e['message'].endswith('and 5 more')
    # too many: 41 added kinds, 9 scenes
    kinds = [{**CUSTOM, 'key': f'custom-{i}'} for i in range(1, 42)]
    err(client.put(HEIGHTS, json=full(addedKinds=kinds)), 422, 'invalid_furniture_edits')
    scenes = {f'k{i}': {'sent': f'2026-11-2{i}', 'boxes': {}, 'gone': [], 'keys': {}} for i in range(9)}
    err(client.put(HEIGHTS, json=full(maxScenes=scenes)), 422, 'invalid_furniture_edits')
    # a malformed member is FastAPI's own 422 (strict types: a text for a number, a boolean for a whole number)
    for body in (full(addedKinds=[{**CUSTOM, 'height': '1100'}]), full(pieceEdits={'L1-seat-004': {'place': {**SEAT4,
                                                                                                           'x': 'a'}}}),
                 full(addedBoxes=[{**ADDED, 'by': 'hand'}]), full(lastAdded={'L1-seat': True})):
        r = client.put(HEIGHTS, json=body)
        assert r.status_code == 422 and 'detail' in r.json(), body
    assert client.get(HEIGHTS).json()['revision'] == 0                            # nothing was saved


def test_heights_take_the_added_kinds(client: TestClient) -> None:
    """BE-7.1: a height may name an added kind (the derived kinds); one equal to the kind's own height is dropped; a kind
    of no one is still invalid_heights, checked before the edits."""
    r = client.put(HEIGHTS, json=full(heights={'custom-1': 1100, 'lamp': 450}, addedKinds=[CUSTOM, LAMP]))
    assert r.status_code == 200 and r.json()['heights'] == {'lamp': 450}
    r = client.put(HEIGHTS, json={'heights': {'custom-1': 1200, 'lamp': 450}})       # the saved kinds stay: still taken
    assert r.status_code == 200 and r.json()['heights'] == {'custom-1': 1200, 'lamp': 450}
    e = err(client.put(HEIGHTS, json={'heights': {'custom-2': 600}}), 422, 'invalid_heights')
    assert e['details']['unknownKinds'] == ['custom-2']
    err(client.put(HEIGHTS, json=full(heights={'custom-1': 600})), 422, 'invalid_heights')   # the kind sent away


# ---------------------------------------------------------------------------------------------------- 412, lenient reads
def test_412_details_carry_the_live_record(client: TestClient) -> None:
    a = client.put(HEIGHTS, json=MIXED, headers={'If-Match': '"0"'})
    assert a.status_code == 200
    e = err(client.put(HEIGHTS, json={'heights': {}}, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    d, body = e['details'], a.json()
    assert d == {'revision': 1, 'heights': body['heights'], 'updatedAt': body['updatedAt'],
                 **{k: body[k] for k in ('pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded')}}
    assert not nulls(d)


def test_a_stale_if_match_is_412_before_the_checks(client: TestClient) -> None:
    """BE3's request (docs/contract-issues/BE2.md): a tab whose If-Match is stale gets the 412 (whose merge re-mints an
    id minted in both tabs) before the record's checks, never a 422 caused by what the other tab saved; with the
    current revision the same body is checked as usual."""
    first = client.put(HEIGHTS, json=full(addedKinds=[CUSTOM], addedBoxes=[ADDED]), headers={'If-Match': '"0"'})
    assert first.status_code == 200
    gone = client.put(HEIGHTS, json=full(addedKinds=[CUSTOM]), headers={'If-Match': '"1"'})      # the box deleted
    assert gone.status_code == 200
    # tab B, still at revision 0, adds its own box and mints L1-seat-901 from its counter: 412, with what is saved now
    stale = full(addedKinds=[CUSTOM], addedBoxes=[{**ADDED, 'x': 5.0}])
    e = err(client.put(HEIGHTS, json=stale, headers={'If-Match': '"0"'}), 412, 'revision_conflict')
    assert e['details']['revision'] == 2 and e['details']['lastAdded'] == {'L1-seat': 901, 'custom': 1}
    assert 'addedBoxes' not in e['details'] and not nulls(e['details'])
    # a height of a kind the other tab took away: 412 too
    err(client.put(HEIGHTS, json={'heights': {'custom-9': 600}}, headers={'If-Match': '"1"'}), 412, 'revision_conflict')
    # at the current revision the record is checked: the height unknown (422)
    err(client.put(HEIGHTS, json={'heights': {'custom-9': 600}}, headers={'If-Match': '"2"'}), 422, 'invalid_heights')
    assert client.get(HEIGHTS).json()['revision'] == 2                            # nothing more was saved
    # the number handed out before: refused without If-Match; with the current one it is taken back (a tab that had
    # the box: Ctrl+Z after a saved delete; the review BER's decision on BE-GAPS 4 item 1, BE1's way)
    err(client.put(HEIGHTS, json=stale), 422, 'invalid_furniture_edits')
    assert client.put(HEIGHTS, json=stale, headers={'If-Match': '"2"'}).status_code == 200


def test_an_odd_record_is_read_leniently(client: TestClient, data_copy: Path) -> None:
    """A hand-edited or odd file: GET, getVersion, the 412, the CSV and the Max script drop what does not pass, never
    answer 500, and never hand the tab an entry its next save is refused for."""
    overrides_path(data_copy).write_bytes(dumps_pretty({
        'format': 'walkthrough-overrides/1', 'heights': {'custom-1': 1150},
        'pieceEdits': {'L1-seat-004': {'kind': 'spaceship', 'name': 'x' * 61, 'place': {**SEAT4, 'floor': 'L9'}},
                       'L1-seat-005': {'name': ' Fine ', 'colour': 'red'}, 'L9-ghost-001': {'removed': True}},
        'kindEdits': {'seat': {'label': 'Seat back', 'colour': 'pink'}, 'ufo': {'label': 'x'}},
        'addedKinds': [CUSTOM, {**CUSTOM, 'key': 'custom-1'}, {'key': 'custom-2'}, 7],
        'addedBoxes': [ADDED, {**ADDED, 'id': 'seat-1'}, {**ADDED, 'id': 'L1-seat-902', 'kind': 'ufo'}, None],
        'lastAdded': {'L1-seat': 901, 'odd key': 4, 'custom': 'x'},
        'maxScenes': {'k1': {'sent': '2026-11-25T09:00:00', 'boxes': {'L1-seat-004': [1, 2, 0, 0.5, 0.4, 'L1'],
                                                                      'bad': [1]}, 'gone': ['L1-seat-007'], 'keys': {}},
                      'not a key!': {}},
        'revision': 4, 'updatedAt': '2026-11-25T09:00:00Z'}))
    body = client.get(HEIGHTS).json()
    assert body['pieceEdits'] == {'L1-seat-005': {'name': 'Fine'}}
    assert body['kindEdits'] == {'seat': {'label': 'Seat back'}} and body['addedKinds'] == [CUSTOM]
    assert body['addedBoxes'] == [ADDED] and body['lastAdded'] == {'L1-seat': 901, 'custom': 1}
    assert body['maxScenes'] == {'k1': {'sent': '2026-11-25T09:00:00',
                                        'boxes': {'L1-seat-004': [1.0, 2.0, 0.0, 0.5, 0.4, 'L1']},
                                        'gone': ['L1-seat-007'], 'keys': {}}}
    assert client.get(BANK).json()['overrides'] == body
    for url in (f'{BANK}/downloads/furniture-csv', f'{BANK}/downloads/max-script'):
        assert client.get(url).status_code == 200, url
    # the tab sends what it was handed: accepted
    resend = {k: copy.deepcopy(body.get(k, {} if k not in ('addedKinds', 'addedBoxes') else []))
              for k in ('heights', 'pieceEdits', 'kindEdits', 'addedKinds', 'addedBoxes', 'lastAdded', 'maxScenes')}
    assert client.put(HEIGHTS, json=resend, headers={'If-Match': '"4"'}).status_code == 200


# ---------------------------------------------------------------------------------------------------- the store
def test_write_overrides_keeps_and_replaces(data_copy: Path) -> None:
    """write_overrides(piece_edits, edits): None keeps, a value replaces; entries by hand, never a null; the five keys
    in the record's order; a heights-only file is byte for byte as before (test_store.py:75-88 holds it)."""
    store = LocalStore(data_copy)
    o = store.write_overrides('bank-sampeng', 2, {'table': 600},
                              piece_edits={'L1-seat-004': {'kind': 'sofa', 'name': None, 'place': {**SEAT4, 'floor': None},
                                                           'removed': False},
                                           'L1-seat-005': {'removed': True, 'colour': 'red'}, 'L1-seat-006': {}},
                              edits={'addedKinds': [CUSTOM], 'lastAdded': {'custom': 1}, 'maxScenes': {}})
    saved = read_json(overrides_path(data_copy))
    assert saved['pieceEdits'] == {'L1-seat-004': {'kind': 'sofa', 'place': SEAT4}, 'L1-seat-005': {'removed': True}}
    assert list(saved) == ['format', 'heights', 'pieceEdits', 'addedKinds', 'lastAdded', 'revision', 'updatedAt']
    assert o.added_kinds == [CUSTOM] and o.max_scenes is None
    store.write_overrides('bank-sampeng', 2, {'table': 610})                         # None, None: everything kept
    again = read_json(overrides_path(data_copy))
    assert {k: v for k, v in again.items() if k not in ('heights', 'revision', 'updatedAt')} == \
        {k: v for k, v in saved.items() if k not in ('heights', 'revision', 'updatedAt')}
    store.write_overrides('bank-sampeng', 2, {}, piece_edits={}, edits={})
    assert list(read_json(overrides_path(data_copy))) == ['format', 'heights', 'revision', 'updatedAt']
