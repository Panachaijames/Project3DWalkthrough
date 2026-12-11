"""Step FV, work order M1d (docs/fv/FV-DESIGN.md FV-2.5 "Carry into a new version"; docs/contract-issues/M1d.md): the record's
`modelChoices` in a new version's carry (furniture_edits.carry, fv_choices.carry_choices). `pieces` and `flips` follow their
box as pieceEdits and addedBoxes do (a model piece through the carry's fingerprint, an added box through the `added` map; a
box not carried takes its choice with it), `families` are carried by key, `kinds` by key when the new version has the kind,
else dropped without a row (no box of the new version shows it). A record with choices and no edit still carries when a
choice carries; a record without choices (or with only stale ones) carries exactly as before."""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest

from kit import FIXTURES, make_client, read_json
from test_bx_piece_edits import _rekeyed, add_version, new_store
from walkthrough_api import furniture_edits as fe, fv_choices
from walkthrough_api.store.local import LocalStore

P = '/api/projects'
M1, M2, M3 = 'm0123456789ab', 'mabcdef012345', 'm111111111111'
CUSTOM = {'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0, 'onTop': False,
          'support': False, 'blocks': True}
SEAT4 = {'x': -1.147, 'y': 1.668, 'rot': 90.0, 'w': 0.613, 'd': 0.535}
EDITS = {'pieceEdits': {'L1-seat-004': {'name': 'Mollie chair', 'place': SEAT4}},
         'addedKinds': [CUSTOM],
         'addedBoxes': [{'id': 'L1-seat-901', 'floor': 'L1', 'kind': 'custom-1', 'x': 3.0, 'y': 2.0, 'rot': 0.0, 'w': 0.6,
                         'd': 0.6, 'name': 'Extra', 'by': 'app'}],
         'lastAdded': {'L1-seat': 901, 'custom': 1}}


@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def basement(bank: dict) -> dict:
    """A floor added in front: the old keys move up one by position (the ids follow), levels as they were."""
    new = _rekeyed(bank, {'L1': 'L2', 'L2': 'L3'})
    new['floors'].insert(0, {**new['floors'][0], 'key': 'L1', 'name': 'Basement', 'level': -3.7})
    return new


def carried(tmp: Path, old: dict, new: dict, choices: dict | None, rec: dict[str, Any] | None = None
            ) -> tuple[LocalStore, dict | None, dict | None]:
    """v1 = old with the record and the choices saved, v2 = new saved with the carry tick: (store, carried-edits.json,
    v2's overrides.json)."""
    tmp.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp)
    add_version(store, old)
    live = fe.live(old, rec or {})
    store.write_overrides('carry', 1, {}, piece_edits=live['pieceEdits'], edits={k: live[k] for k in fe.NEW_KEYS},
                          fv={'modelChoices': choices})
    assert add_version(store, new, carry=1) == 2
    d = store.version_dir('carry', 2)
    rec_file, o_file = d / 'source' / 'carried-edits.json', d / 'overrides.json'
    return store, read_json(rec_file) if rec_file.is_file() else None, \
        read_json(o_file) if o_file.is_file() else None  # type: ignore[return-value]


# ---------------------------------------------------------------------------------------------------- choices alone
def test_choices_alone_carry_with_the_same_drawing(tmp_path: Path, bank: dict, template_file: Path) -> None:
    choices = {'pieces': {'L2-seat-003': 'box', 'L1-seat-004': M1}, 'families': {'mollie': M2},
               'kinds': {'table': 'box', 'seat': M3}, 'flips': {'L1-seat-004': True}}
    store, rec, o = carried(tmp_path, bank, bank, choices)
    assert o is not None and rec is not None
    assert o['modelChoices'] == {'pieces': {'L1-seat-004': M1, 'L2-seat-003': 'box'}, 'families': {'mollie': M2},
                                 'kinds': {'seat': M3, 'table': 'box'}, 'flips': {'L1-seat-004': True}}
    assert list(o['modelChoices']['pieces']) == ['L1-seat-004', 'L2-seat-003']
    assert list(o) == ['format', 'heights', 'modelChoices', 'revision', 'updatedAt'] and o['revision'] == 1
    assert rec == {'format': 'walkthrough-carried-edits/1', 'from': 1, 'carried': {}, 'cascaded': [], 'notCarried': []}
    with make_client(store.root, template_file) as c:
        d = c.get(f'{P}/carry/versions/2').json()
        assert 'carriedEdits' not in d and d['overrides']['modelChoices'] == o['modelChoices']
    # the carry function itself: parts with the member, and nothing at all for a record with nothing
    parts, record = fe.carry(bank, {'modelChoices': choices}, bank, 1)                    # type: ignore[misc]
    assert parts['modelChoices'] == o['modelChoices'] and parts['pieceEdits'] == {} and record['notCarried'] == []
    assert fe.carry(bank, {}, bank, 1) is None and fe.carry(bank, {'modelChoices': None}, bank, 1) is None


def test_pieces_and_flips_follow_a_renumbered_box(tmp_path: Path, bank: dict) -> None:
    """A floor added in front: the old keys move up one, so L1-seat-004 is L2-seat-004 and L2-seat-003 is L3-seat-003."""
    choices = {'pieces': {'L1-seat-004': M1, 'L2-seat-003': 'box'}, 'flips': {'L2-seat-003': True},
               'families': {'a': M2}, 'kinds': {'seat': M3}}
    _, rec, o = carried(tmp_path, bank, basement(bank), choices)
    assert o is not None and rec is not None and rec['notCarried'] == []
    assert o['modelChoices'] == {'pieces': {'L2-seat-004': M1, 'L3-seat-003': 'box'}, 'families': {'a': M2},
                                 'kinds': {'seat': M3}, 'flips': {'L3-seat-003': True}}
    # with a deleted box in the record (BX's branch) the choices of the deleted box and of another follow too
    store, rec, o = carried(tmp_path / 'again', bank, basement(bank),
                            {'pieces': {'L1-table-001': M1, 'L1-seat-004': M2}, 'flips': {'L1-table-001': True}},
                            {'pieceEdits': {'L1-table-001': {'removed': True}}})
    assert o is not None and rec is not None and rec['carried'] == {'L1-table-001': 'L2-table-001'}
    assert o['modelChoices'] == {'pieces': {'L2-seat-004': M2, 'L2-table-001': M1}, 'flips': {'L2-table-001': True}}
    assert o['pieceEdits']['L2-table-001'] == {'removed': True}


def test_choices_follow_an_edited_box_and_an_added_box(tmp_path: Path, bank: dict) -> None:
    """With edits in the record (the full carry): a box the staff moved keeps its choice (the carry looks at the model's
    place, not the edited one); an added box's choices follow the carry's `added` map; its kind is carried with it."""
    choices = {'pieces': {'L1-seat-004': M1, 'L1-seat-901': M2}, 'flips': {'L1-seat-901': True, 'L1-seat-004': True},
               'kinds': {'custom-1': M3}, 'families': {'x': 'box'}}
    _, rec, o = carried(tmp_path, bank, basement(bank), choices, EDITS)
    assert o is not None and rec is not None
    new_id = rec['added']['L1-seat-901']
    assert new_id != 'L1-seat-901' and [b['id'] for b in o['addedBoxes']] == [new_id]       # re-minted: its floor changed
    assert o['pieceEdits'] == {'L2-seat-004': {'name': 'Mollie chair', 'place': SEAT4}}
    assert o['modelChoices'] == {'pieces': {'L2-seat-004': M1, new_id: M2}, 'families': {'x': 'box'},
                                 'kinds': {'custom-1': M3}, 'flips': {'L2-seat-004': True, new_id: True}}
    # the same drawing: ids as they were
    _, rec, o = carried(tmp_path / 'same', bank, bank, choices, EDITS)
    assert o is not None and 'added' not in (rec or {})
    assert o['modelChoices']['pieces'] == {'L1-seat-004': M1, 'L1-seat-901': M2}
    assert o['modelChoices']['kinds'] == {'custom-1': M3}


def test_a_box_that_is_not_carried_takes_its_choice_with_it(tmp_path: Path, bank: dict) -> None:
    new = copy.deepcopy(bank)
    seat = next(p for p in new['furniture'] if p['id'] == 'L1-seat-011')
    seat['x'] += 0.30                                                       # the office moved the chair 30 cm
    choices = {'pieces': {'L1-seat-011': M1, 'L1-seat-005': M2}, 'flips': {'L1-seat-011': True}}
    _, rec, o = carried(tmp_path, bank, new, choices)
    assert o is not None and rec is not None
    assert o['modelChoices'] == {'pieces': {'L1-seat-005': M2}}               # no flips left: no `flips`
    assert rec['notCarried'] == []                                          # nothing is listed for a box's choice
    # an added box that is not carried (not in the carry's added map: its floor's stack or its kind is gone) takes its
    # choice with it; carried (here under the same id) it keeps it
    old_rec = fe.live(bank, EDITS)
    same = {'pieces': {'L1-seat-901': M1, 'L2-seat-003': M2}, 'flips': {'L1-seat-901': True}}
    matcher = fe._Matcher(bank, bank)
    assert fv_choices.carry_choices(bank, old_rec, same, bank, old_rec, matcher, {}) == {'pieces': {'L2-seat-003': M2}}
    kept = fv_choices.carry_choices(bank, old_rec, same, bank, old_rec, matcher, {'L1-seat-901': 'L1-seat-901'})
    assert kept == {'pieces': {'L1-seat-901': M1, 'L2-seat-003': M2}, 'flips': {'L1-seat-901': True}}
    # carried into a record that lacks the box: dropped by the last check (the carried choices pass live_choices)
    assert fv_choices.carry_choices(bank, old_rec, same, bank, fe.live(bank, {}), matcher,
                                    {'L1-seat-901': 'L1-seat-901'}) == {'pieces': {'L2-seat-003': M2}}


def test_a_kind_the_new_version_lacks_is_dropped_without_a_row(tmp_path: Path, bank: dict) -> None:
    new = copy.deepcopy(bank)
    new['furniture'] = [p for p in new['furniture'] if p['kind'] != 'plant']
    new['furnitureKinds'] = [k for k in new['furnitureKinds'] if k['key'] != 'plant']
    store, rec, o = carried(tmp_path, bank, new, {'kinds': {'plant': M1, 'seat': M2}, 'families': {'tf': 'box'}})
    assert o is not None and rec is not None
    assert o['modelChoices'] == {'families': {'tf': 'box'}, 'kinds': {'seat': M2}}
    assert rec['notCarried'] == []                         # no box of the new version has the kind: nothing to list
    # every kind gone: no member, no row (a record with edits: the full carry)
    _, rec, o = carried(tmp_path / 'full', bank, new, {'kinds': {'plant': M1}}, EDITS)
    assert o is not None and rec is not None and 'modelChoices' not in o
    assert not [r for r in rec['notCarried'] if r.get('what') == ['model']]
    # choices only, and none carries: no record at all (as a record of nothing)
    store, rec, o = carried(tmp_path / 'only', bank, new, {'kinds': {'plant': M1}})
    assert rec is None and o is None


# ---------------------------------------------------------------------------------------------------- nothing for no choices
STALE = {'pieces': {'L9-gone-001': M1}, 'families': {'Bad Key': M2}, 'kinds': {'nokind': M3}, 'flips': {'L1-seat-004': False}}


@pytest.mark.parametrize('saved', [None, {}, {'pieces': {}, 'kinds': {}}, STALE])
def test_a_record_without_choices_carries_exactly_as_before(tmp_path: Path, bank: dict, saved: dict | None) -> None:
    """No choices, empty ones or only stale ones: the same parts, the same carried-edits.json and the same overrides.json
    bytes (but its updatedAt) as a record that never had a member."""
    new = basement(bank)
    base = fe.carry(bank, EDITS, new, 1, {'custom-1': 1150})
    assert base is not None and 'modelChoices' not in base[0]
    assert fe.carry(bank, {**EDITS, 'modelChoices': saved}, new, 1, {'custom-1': 1150}) == base
    ref_store, ref_rec, ref_o = carried(tmp_path / 'ref', bank, new, None, EDITS)
    store, rec, o = carried(tmp_path / 'with', bank, new, saved or None, EDITS)
    assert o is not None and ref_o is not None and 'modelChoices' not in o
    assert rec == ref_rec and {**o, 'updatedAt': '-'} == {**ref_o, 'updatedAt': '-'}
    ref_bytes = (ref_store.version_dir('carry', 2) / 'overrides.json').read_bytes()
    assert (store.version_dir('carry', 2) / 'overrides.json').read_bytes().replace(o['updatedAt'].encode(), b'-') == \
        ref_bytes.replace(ref_o['updatedAt'].encode(), b'-')
    # a record of deletions only and a record with nothing: BX's result (and no file at all for nothing)
    _, rec, o = carried(tmp_path / 'del', bank, bank, saved or None, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    assert rec is not None and rec['carried'] == {'L1-table-001': 'L1-table-001'} and o is not None
    assert 'modelChoices' not in o
    store, rec, o = carried(tmp_path / 'none', bank, bank, saved or None)
    assert rec is None and o is None and not (store.version_dir('carry', 2) / 'source').exists()
