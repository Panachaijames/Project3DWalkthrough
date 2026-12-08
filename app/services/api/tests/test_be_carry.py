"""Box editing, step BE2 (docs/boxes/BE-DESIGN.md BE-4; docs/contract-issues/BE2.md): a new version of the drawing keeps
the furniture edits (BEA-9). The same drawing carries every edit; a record with only added boxes and kinds carries; a box
the new drawing moved is named with its edit and a candidate for "Apply my edit to it"; added boxes are kept when their
floor's level is corrected and when a floor is added in front; a moved drawing is flagged with its shift; renamed kinds
carry; unused added kinds are dropped; the version detail's note names each edit; the seed re-maps the whole record. A
record of deletions only keeps BX's result exactly (test_bx_piece_edits.py)."""
from __future__ import annotations

import copy
import shutil
from pathlib import Path
from typing import Any

import pytest

from kit import FIXTURES, make_client, read_json
from test_bx_piece_edits import _rekeyed, carry_case, new_store, add_version
from test_seed import copy_prototype_files
from walkthrough_api import furniture_edits as fe, piece_edits
from walkthrough_api.jsonio import dumps_compact
from walkthrough_api.seed.build import seed
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
CUSTOM = {'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0, 'onTop': False,
          'support': False, 'blocks': True}
LAMP = {'key': 'lamp', 'label': 'Lamp', 'colour': '#ffd23f', 'height': 500, 'base': 0, 'onTop': True, 'support': False,
        'blocks': True}
UNUSED = {**CUSTOM, 'key': 'custom-2', 'label': 'Unused', 'colour': '#000000'}
UNUSED_KIND = {'key': 'custom-1', 'label': 'Pod', 'colour': '#123456', 'height': 900, 'base': 0, 'onTop': False,
               'support': False, 'blocks': True}
SEAT4 ={'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}


@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def record() -> dict[str, Any]:
    return {'pieceEdits': {'L1-seat-004': {'kind': 'sofa', 'name': 'Mollie chair', 'place': SEAT4},
                           'L1-table-001': {'removed': True}, 'L2-seat-003': {'name': 'Upstairs'},
                           'L1-seat-010': {'kind': 'custom-1'}, 'L1-seat-011': {'kind': 'lamp'}},
            'kindEdits': {'seat': {'label': 'Seat back', 'colour': '#123456'}},
            'addedKinds': [CUSTOM, LAMP, UNUSED],
            'addedBoxes': [{'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'seat', 'x': 3.0, 'y': 2.0, 'rot': 0.0, 'w': 0.6,
                            'd': 0.6, 'name': 'Extra', 'by': 'app'},
                           {'id': 'L2-seat-901', 'floor': 'L2', 'kind': 'custom-1', 'x': 5.0, 'y': 2.0, 'rot': 0.0,
                            'w': 0.6, 'd': 0.6, 'by': 'max', 'maxKey': 'kabc-1'}],
            'lastAdded': {'L1-seat': 901, 'L2-seat': 901, 'custom': 2},
            'maxScenes': {'kabc': {'sent': '2026-11-25T07:01:00', 'boxes': {'kabc-1': [5.0, 2.0, 0.0, 0.6, 0.6, 'L2']},
                                   'gone': [], 'keys': {'kabc-1': 'L2-seat-901'}}}}


def carried(tmp: Path, old: dict, new: dict, rec: dict[str, Any] | None = None,
            heights: dict[str, int] | None = None) -> tuple[LocalStore, dict | None, dict | None]:
    """v1 = old with the record saved, v2 = new saved with the carry tick: (store, carried-edits.json, v2's
    overrides.json)."""
    store = new_store(tmp)
    add_version(store, old)
    rec = record() if rec is None else rec
    live = fe.live(old, rec)
    store.write_overrides('carry', 1, heights if heights is not None else {'custom-1': 1150, 'table': 600},
                          piece_edits=live['pieceEdits'], edits={k: live[k] for k in fe.NEW_KEYS})
    assert add_version(store, new, carry=1) == 2
    d = store.version_dir('carry', 2)
    rec_file = d / 'source' / 'carried-edits.json'
    return store, read_json(rec_file) if rec_file.is_file() else None, \
        read_json(d / 'overrides.json') if (d / 'overrides.json').is_file() else None  # type: ignore[return-value]


def row_ids(record_of_carry: dict) -> dict[str, str]:
    return {r['id']: r['why'] for r in record_of_carry['notCarried']}


def test_the_same_drawing_carries_every_edit(tmp_path: Path, bank: dict, template_file: Path) -> None:
    store, rec, o = carried(tmp_path, bank, bank)
    assert rec is not None and o is not None
    want = fe.live(bank, record())
    assert o['pieceEdits'] == want['pieceEdits'] and o['kindEdits'] == want['kindEdits']
    assert o['addedKinds'] == [CUSTOM, LAMP] and o['addedBoxes'] == want['addedBoxes']        # custom-2: no box uses it
    assert o['heights'] == {'table': 600, 'custom-1': 1150} and o['lastAdded'] == want['lastAdded']
    assert 'maxScenes' not in o                                                             # never carried
    assert rec['carried'] == {'L1-table-001': 'L1-table-001'} and rec['notCarried'] == []
    assert rec['cascaded'] == ['L1-computer-002', 'L1-phone-001']
    assert rec['kindsDropped'] == [{'key': 'custom-2', 'label': 'Unused', 'why': 'unused'}]
    assert 'added' not in rec and 'shift' not in rec
    with make_client(store.root, template_file) as c:
        d = c.get(f'{P}/carry/versions/2').json()
        assert 'carriedEdits' not in d and d['overrides']['addedBoxes'] == o['addedBoxes']


def test_only_added_boxes_and_kinds_carry(tmp_path: Path, bank: dict) -> None:
    """BE-4's gates: a record without pieceEdits still carries (BX's gates ran only on pieceEdits)."""
    only = {k: v for k, v in record().items() if k in ('addedKinds', 'addedBoxes', 'lastAdded')}
    _, rec, o = carried(tmp_path, bank, bank, only, heights={})
    assert rec is not None and o is not None and rec['carried'] == {} and rec['notCarried'] == []
    assert [b['id'] for b in o['addedBoxes']] == ['L1-seat-901', 'L2-seat-901'] and o['addedKinds'] == [CUSTOM]
    assert 'pieceEdits' not in o and list(o) == ['format', 'heights', 'addedKinds', 'addedBoxes', 'lastAdded',
                                                 'revision', 'updatedAt']


def test_a_box_the_new_drawing_moved_is_named_with_a_candidate(tmp_path: Path, bank: dict, template_file: Path) -> None:
    new = copy.deepcopy(bank)
    seat = next(p for p in new['furniture'] if p['id'] == 'L1-seat-011')
    seat['x'] += 0.30                                                   # the office moved the chair 30 cm
    store, rec, o = carried(tmp_path, bank, new)
    assert rec is not None and o is not None and 'L1-seat-011' not in o['pieceEdits']
    row = next(r for r in rec['notCarried'] if r['id'] == 'L1-seat-011')
    assert row['why'] == 'no match' and row['what'] == ['kind'] and row['edit'] == {'kind': 'lamp'}
    assert row['candidate'] == 'L1-seat-011' and 'newId' not in row
    assert row['kindLabel'] == 'Lamp' and row['floorName'] == 'Level 1'   # the old version's derived label
    # the lamp kind is used by no carried box, but the row's edit names it and the row has a candidate: carried, so
    # "Apply my edit to it" can re-kind the box (the review BER, R1-8)
    assert {k['key'] for k in o['addedKinds']} == {'custom-1', 'lamp'} and \
        not any(d['key'] == 'lamp' for d in rec.get('kindsDropped', []))
    with make_client(store.root, template_file) as c:
        note = c.get(f'{P}/carry/versions/2').json()['carriedEdits']
        box = next(b for b in note['boxes'] if b.get('candidate'))
        assert box == {'kind': 'Lamp', 'family': seat['family'], 'floor': 'Level 1',
                       'reason': 'not found in the new drawing', 'what': ['kind'], 'edit': {'kind': 'lamp'},
                       'candidate': 'L1-seat-011'}
        assert note['notCarried'] == len(rec['notCarried'])


def test_added_boxes_kept_when_a_level_is_corrected(tmp_path: Path, bank: dict) -> None:
    """C1-1: Level 2 raised 0.20 m: floor_map pairs only Level 1; Level 2's added box is kept on the floor at the same
    position, with a note; Level 2's drawn edits do not carry ('floor changed')."""
    new = copy.deepcopy(bank)
    next(f for f in new['floors'] if f['key'] == 'L2')['level'] = 3.9
    _, rec, o = carried(tmp_path, bank, new)
    assert rec is not None and o is not None
    assert [b['id'] for b in o['addedBoxes']] == ['L1-seat-901', 'L2-seat-901']
    kept = next(r for r in rec['notCarried'] if r['id'] == 'L2-seat-901')
    assert kept['why'] == 'kept: level 3.700 -> 3.900' and kept['what'] == ['added'] and kept['newId'] == 'L2-seat-901'
    assert piece_edits.reason_text(kept['why']) == "kept; its floor's level changed from 3.70 to 3.90 m: check it"
    upstairs = next(r for r in rec['notCarried'] if r['id'] == 'L2-seat-003')
    assert upstairs['why'] == 'floor changed' and upstairs['what'] == ['name'] and 'L2-seat-003' not in o['pieceEdits']


def test_a_floor_added_in_front(tmp_path: Path, bank: dict) -> None:
    """The floors' keys move up one (a basement in front): drawn edits carry to the new keys; added boxes keep their
    floors by level and are re-minted, their ids' floor part naming another floor now (`added`)."""
    new = _rekeyed(bank, {'L1': 'L2', 'L2': 'L3'})
    new['floors'].insert(0, {**new['floors'][0], 'key': 'L1', 'name': 'Basement', 'level': -3.7})
    _, rec, o = carried(tmp_path, bank, new)
    assert rec is not None and o is not None
    assert rec['carried'] == {'L1-table-001': 'L2-table-001'}
    assert o['pieceEdits']['L2-seat-004'] == {'kind': 'sofa', 'name': 'Mollie chair', 'place': SEAT4}
    assert o['pieceEdits']['L3-seat-003'] == {'name': 'Upstairs'}
    assert rec['added'] == {'L1-seat-901': 'L2-seat-902', 'L2-seat-901': 'L3-custom-1-901'}
    assert [(b['id'], b['floor']) for b in o['addedBoxes']] == [('L2-seat-902', 'L2'), ('L3-custom-1-901', 'L3')]
    assert o['lastAdded']['L2-seat'] == 902 and o['lastAdded']['L3-custom-1'] == 901


def test_a_moved_drawing_is_flagged(tmp_path: Path, bank: dict) -> None:
    """A re-based drawing (every piece 10 cm to the east): the drawn edits do not carry; the added boxes keep their
    numbers, each listed "the drawing moved: check its place"; the measured shift per floor is recorded."""
    new = copy.deepcopy(bank)
    for p in new['furniture']:
        p['x'] = round(p['x'] + 0.1, 3)
    _, rec, o = carried(tmp_path, bank, new)
    assert rec is not None and o is not None
    assert rec['shift'] == {'L1': [0.1, 0.0], 'L2': [0.1, 0.0]}
    assert [b['id'] for b in o['addedBoxes']] == ['L1-seat-901', 'L2-seat-901'] and 'added' not in rec
    moved = {r['id']: r for r in rec['notCarried'] if r.get('what') == ['added']}
    assert set(moved) == {'L1-seat-901', 'L2-seat-901'}
    assert all(r['why'] == 'kept: the drawing moved' for r in moved.values())
    assert row_ids(rec)['L1-seat-004'] == 'no match' and 'pieceEdits' not in o


def test_a_builtin_model_kind_the_new_drawing_lacks_becomes_an_added_kind(tmp_path: Path, bank: dict) -> None:
    """A box re-kinded to a kind of the old drawing that the new one does not use (tv): the kind is carried as an added
    kind with its old label, colour, height and the saved height; kindEdits of kinds the new drawing lacks are dropped
    and listed."""
    new = copy.deepcopy(bank)
    new['furniture'] = [p for p in new['furniture'] if p['kind'] != 'tv']
    new['furnitureKinds'] = [k for k in new['furnitureKinds'] if k['key'] != 'tv']
    rec = {'pieceEdits': {'L1-seat-004': {'kind': 'tv'}},
           'kindEdits': {'tv': {'label': 'Screen', 'colour': '#101010'}, 'printer': {'label': 'Copier'}}}
    _, out, o = carried(tmp_path, bank, new, rec, heights={'tv': 700})
    assert out is not None and o is not None
    tv = next(k for k in bank['furnitureKinds'] if k['key'] == 'tv')
    assert o['addedKinds'] == [{'key': 'tv', 'label': 'Screen', 'colour': '#101010', 'height': tv['height'],
                                'base': tv['base'], 'onTop': tv['onTop'], 'support': tv['support'],
                                'blocks': tv['blocks']}]
    assert o['pieceEdits'] == {'L1-seat-004': {'kind': 'tv'}} and o['heights'] == {'tv': 700}
    assert o['kindEdits'] == {'printer': {'label': 'Copier'}} and 'kindsDropped' not in out


def test_the_store_note_for_a_version_without_edits_and_the_tick_off(tmp_path: Path, bank: dict) -> None:
    """Without the carry tick nothing is carried; a record whose entries are all odd writes no carried-edits.json."""
    store = new_store(tmp_path)
    add_version(store, bank)
    store.write_overrides('carry', 1, {}, edits={'addedBoxes': [{'id': 'bad'}], 'addedKinds': [7]})
    add_version(store, bank, carry=1)
    d = store.version_dir('carry', 2)
    assert not (d / 'overrides.json').exists() and not (d / 'source').exists()
    store.write_overrides('carry', 2, {}, edits={'addedKinds': [CUSTOM]})
    add_version(store, bank)                                           # the tick off
    assert not (store.version_dir('carry', 3) / 'overrides.json').exists()


def test_deletions_only_are_bxs_carry(tmp_path: Path, bank: dict) -> None:
    """For a record of deletions only, the carry is BX's (piece_edits.carry_into) exactly."""
    _, rec, o = carry_case(tmp_path, bank, ['L1-table-001', 'L2-seat-003'], bank, {'table': 600})
    want = piece_edits.carry_into(bank, piece_edits.live(bank, {'L1-table-001': {'removed': True},
                                                                'L2-seat-003': {'removed': True}}), bank, 1)
    assert want is not None and rec == want[1] and o is not None and o['pieceEdits'] == want[0]
    assert list(o) == ['format', 'heights', 'pieceEdits', 'revision', 'updatedAt']


def test_the_seed_remaps_every_edit(tmp_path: Path, seeded: Path) -> None:
    """The seed's re-map (BE-4): a changed model re-maps kinds, names, places and added boxes, not only deletions;
    maxScenes is dropped; an added kind no carried box uses is dropped with its saved height (the PUT would refuse that
    height); one log line."""
    protos = tmp_path / 'prototypes'
    copy_prototype_files(protos)
    data = tmp_path / 'data'
    shutil.copytree(seeded, data)
    store = LocalStore(data)
    house = read_json(data / 'projects' / 'sukhumvit-house' / 'versions' / '1' / 'model.json')
    a, b = house['furniture'][0], house['furniture'][1]  # type: ignore[index]
    floor = a['floor']
    has_other = any(k['key'] == 'other' for k in house['furnitureKinds'])  # type: ignore[index]
    rec = {'pieceEdits': {a['id']: {'name': 'Kept'}, b['id']: {'name': 'Moved in the drawing'}},
           'addedBoxes': [{'id': f'{floor}-other-901', 'floor': floor, 'kind': 'other', 'x': 1.0, 'y': 1.0, 'rot': 0.0,
                           'w': 0.5, 'd': 0.5, 'by': 'app'}],
           'addedKinds': ([] if has_other else [{**fe.BUILTIN['other']}]) + [UNUSED_KIND],
           'maxScenes': {'k1': {'sent': '2026-11-25T07:00:00', 'boxes': {}, 'gone': [], 'keys': {}}}}
    live = fe.live(house, rec)  # type: ignore[arg-type]
    assert UNUSED_KIND in live['addedKinds']
    store.write_overrides('sukhumvit-house', 1, {'bed': 500, 'custom-1': 950}, piece_edits=live['pieceEdits'],
                          edits={k: live[k] for k in fe.NEW_KEYS})
    src = protos / 'cad_test' / 'src' / 'furniture_house.json'
    fh = read_json(src)
    next(p for p in fh['furniture'] if p['id'] == b['id'])['x'] += 0.05  # type: ignore[index,union-attr]
    src.write_bytes(dumps_compact(fh))
    lines: list[str] = []
    result = seed(protos, data, force=True, log=lines.append)
    assert [(v.project_id, v.version) for v in result.remapped] == [('sukhumvit-house', 1)]
    d = data / 'projects' / 'sukhumvit-house' / 'versions' / '1'
    o = read_json(d / 'overrides.json')
    assert o['pieceEdits'] == {a['id']: {'name': 'Kept'}} and o['heights'] == {'bed': 500}  # type: ignore[index]
    assert [x['id'] for x in o['addedBoxes']] == [f'{floor}-other-901'] and 'maxScenes' not in o  # type: ignore[index,union-attr]
    assert 'custom-1' not in [k['key'] for k in o.get('addedKinds') or []]  # type: ignore[union-attr]
    out = read_json(d / 'source' / 'carried-edits.json')
    assert [r['id'] for r in out['notCarried']] == [b['id']] and out['notCarried'][0]['what'] == ['name']  # type: ignore[index]
    assert out['kindsDropped'] == [{'key': 'custom-1', 'label': 'Pod', 'why': 'unused'}]  # type: ignore[index]
    line = next(x for x in lines if 'the model changed' in x)
    assert line == ('sukhumvit-house v1: the model changed: furniture edits re-mapped, 0 deletions carried, 0 with them, '
                    '1 boxes keep their kind, name or place, 1 added boxes kept, 1 not carried '
                    '(source/carried-edits.json)')
