"""Step FVR (the review's fixes, fixer B), item R1-2 (docs/contract-issues/FVR.md; the reader's probe is
.claude/scratch/fv/fvr/R1/t/probe_c2.py).

Carrying a version's scene to a new version paired the floors for the finishes' entries and the saved views with the strict
piece_edits.floor_map (same stack, level within 10 mm), so a floor whose level was corrected (3.70 m -> 3.90 m, a usual
correction) lost every finish entry and every view with nothing said, while its boxes were kept (furniture_edits.
added_floor_map, 'kept: level 3.700 -> 3.900'). Now the finishes and the views pair as the boxes do.

A saved view stores z ABOVE ITS FLOOR'S LEVEL (contracts.ts SavedView; modes/index.ts `toView` / `goToView`: `f.level + z`), so
a level change moves a view with its floor by itself: its `at` and `target` are carried as they are.
"""
from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import FIXTURES, make_client, read_json
from test_bx_piece_edits import add_version, new_store
from test_fv_scene import view
from walkthrough_api import furniture_edits, fv_scene

FIN = {'on': True,
       'rooms': [{'floor': 'L1', 'at': [1.0, 1.0], 'floorFinish': 'oak'},
                 {'floor': 'L2', 'at': [2.0, 2.0], 'floorFinish': 'oak', 'wallFinish': 'white-paint'}],
       'faces': [{'floor': 'L2', 'at': [3.0, 3.0], 'n': [1.0, 0.0], 'finish': 'grey-tile'}]}
V_L1 = view(1)
V_L2 = view(2, floor='L2', floors='L2', mode='orbit', at=[4.0, -1.0, 6.5], target=[0.5, 0.5, 0.0])


@pytest.fixture
def bank() -> dict:
    return read_json(FIXTURES / 'models' / 'bank-v2.model.json')  # type: ignore[return-value]


def raised(bank: dict, by: float = 0.2) -> dict:
    """The same drawing with L2's level corrected (3.70 m -> 3.90 m by default)."""
    new = copy.deepcopy(bank)
    new['floors'][1]['level'] = round(new['floors'][1]['level'] + by, 3)
    return new


def test_a_floor_whose_level_was_corrected_keeps_its_finishes_and_views(bank: dict) -> None:
    new = raised(bank)
    assert furniture_edits.added_floor_map(bank, new)['L2'] == ('L2', 'kept: level 3.700 -> 3.900')   # the boxes are kept
    out = fv_scene.carry_scene(bank, None, [V_L1, V_L2], new, saved_finishes=FIN)
    assert out['finishes'] == FIN                                       # the L2 room entry and the L2 face entry are carried
    assert [v['id'] for v in out['views']] == ['v1', 'v2']
    # the view's floor is the floor, and its height is above the floor's level: nothing moves in the numbers
    assert out['views'][1] == {**V_L2, 'floor': 'L2', 'floors': 'L2'} and out['views'][1]['at'] == [4.0, -1.0, 6.5]
    assert out['views'][1]['target'] == [0.5, 0.5, 0.0]


def test_the_control_with_no_level_change_is_as_before(bank: dict) -> None:
    out = fv_scene.carry_scene(bank, None, [V_L1, V_L2], copy.deepcopy(bank), saved_finishes=FIN)
    assert out['finishes'] == FIN and [v['id'] for v in out['views']] == ['v1', 'v2']


def test_a_floor_corrected_and_renamed_by_position_follows_the_boxes(bank: dict) -> None:
    """A floor added in front AND L2's level corrected: the old L2 (level 3.7, now the third floor at 3.9) is the one the
    boxes pair with by the stack's position; the entries go with it."""
    new = raised(bank)
    for floor in new['floors']:                                          # the old keys move up one by position
        floor['key'] = {'L1': 'L2', 'L2': 'L3'}[floor['key']]
    new['floors'].insert(0, {**new['floors'][0], 'key': 'L1', 'name': 'Basement', 'level': -3.7})
    pairs = furniture_edits.added_floor_map(bank, new)
    assert pairs['L1'][0] == 'L2' and pairs['L2'][0] == 'L3'
    out = fv_scene.carry_scene(bank, None, [V_L2], new, saved_finishes=FIN)
    assert [r['floor'] for r in out['finishes']['rooms']] == ['L2', 'L3'] and out['finishes']['faces'][0]['floor'] == 'L3'
    assert out['views'][0]['floor'] == 'L3' and out['views'][0]['floors'] == 'L3'


def test_a_floor_whose_stack_is_gone_is_still_dropped(bank: dict) -> None:
    """Only a floor that is really gone (no floor of its stack left) has no pair: its entries and views are dropped."""
    old = copy.deepcopy(bank)
    old['floors'][1]['stack'] = 'tower'                                  # L2 stood in a stack the new drawing does not have
    out = fv_scene.carry_scene(old, None, [V_L1, V_L2], bank, saved_finishes=FIN)
    assert out['finishes'] == {'on': True, 'rooms': [FIN['rooms'][0]]}   # no faces left: the key is left out
    assert [v['id'] for v in out['views']] == ['v1']


def test_a_view_whose_floors_is_a_corrected_floor_is_re_keyed_too(bank: dict) -> None:
    new = raised(bank)
    out = fv_scene.carry_scene(bank, None, [view(3, floor='L1', floors='L2')], new)
    assert out['views'][0]['floor'] == 'L1' and out['views'][0]['floors'] == 'L2'


def test_through_the_store_a_new_version_keeps_them(tmp_path: Path, bank: dict, template_file: Path) -> None:
    tmp_path.mkdir(parents=True, exist_ok=True)
    store = new_store(tmp_path)
    add_version(store, bank)
    store.write_overrides('carry', 1, {}, fv={'finishes': FIN, 'views': [V_L1, V_L2]})
    assert add_version(store, raised(bank), carry=1) == 2
    saved = read_json(store.version_dir('carry', 2) / 'overrides.json')
    assert saved['finishes'] == FIN and [v['id'] for v in saved['views']] == ['v1', 'v2']      # type: ignore[index]
    with make_client(store.root, template_file) as client:
        detail: dict[str, Any] = client.get('/api/projects/carry/versions/2').json()
        assert detail['overrides']['finishes'] == FIN and [v['id'] for v in detail['overrides']['views']] == ['v1', 'v2']
