"""OI: the door finder's second round with the real worker (docs/doors/DESIGN.md DR-5 "The bank built with the draft's
own options", DR-3.1.2, DR-3.8, DRA-19; step OI), marker `builder`.

`test_bank_new_draft_v2`: the bank from its two DWGs as a new project. Its draft gets the new rules and door finder 2;
the A-1 settings (fixtures/upload/settings/bank.json) with the draft's own options are then exactly bank-doors.json.
Built by the real worker (test_u5_builder.py's `real`: the LocalJobRunner, a fresh store and cache under WT_TMP):
  * the run's result names door finder 2 (`doorFinder`);
  * the model is BANK_NEW_RULE_SHA1, the bank built with the first door finder (test_r5_builder.py,
    test_r_rooms_golden.py): door finder 2 changes no record of the bank and floors no swing there (O1.md 3.11);
  * the overlay has the note on the north stair's space with no door, on Level 2 (info; its words are OR's, R5-3), and
    no door-symbol card (DRA-8: bank 0 / 0);
  * the saved version's recipe keeps `openings: 'v2'`, so the project's next draft keeps door finder 2.

It runs only under WT_INTEGRATION=1: the marker `rooms_worker` with this module's RUN_WITHOUT_THE_FLAG False deselects
it otherwise (conftest.py), so a plain run skips nothing; under the flag a missing worker fails instead of skipping.
"""
from __future__ import annotations

import hashlib
import json

import pytest
from fastapi.testclient import TestClient

from kit import RUN
from test_r5_builder import BANK_NEW_RULE_SHA1, P, SAVE, built, prepared, put
from test_u5_builder import real  # noqa: F401 (real: the fixture)
from upkit import FX, load, upload_bank
from walkthrough_api.models_upload import NEW_FINDER, NEW_RULES

pytestmark = [pytest.mark.builder, pytest.mark.rooms_worker]

#: The real worker builds the bank only under WT_INTEGRATION=1 (the brief of step OI): deselected without the flag.
RUN_WITHOUT_THE_FLAG = False

#: the options a new draft gets in this round: the three rule keys and the door finder (DR-3.1.2)
DRAFT_KEYS = (*NEW_RULES, *NEW_FINDER)
#: the note's title (OR, R5-3: neutral, the stair may start or land in the space; docs/doors/contract-issues/OR.md)
STAIR_NOTE = "A stair's space has no door"


def test_bank_new_draft_v2(real: TestClient) -> None:  # noqa: F811
    api = real
    pid = 'bank-doors'
    assert api.post(P, json={'name': 'Bangkok Bank, Sampeng Branch', 'shortName': 'Bank branch', 'id': pid}
                    ).status_code == 201
    b = prepared(api, pid, {'sources': upload_bank(api, pid)})
    own = {k: b['settings']['options'][k] for k in DRAFT_KEYS}
    assert own == {**NEW_RULES, **NEW_FINDER}, 'a new draft gets the new rules and door finder 2'
    s = load(FX / 'settings' / 'bank.json')                                  # the A-1 settings, the draft's options
    s['options'] = {**s['options'], **own}
    assert s == load(FX / 'settings' / 'bank-doors.json')
    b = put(api, b, s)
    assert b['settings']['options']['openings'] == 'v2'
    b, model_raw = built(api, b)
    assert b['result']['doorFinder'] == 'v2', 'the run names door finder 2'
    model = json.loads(model_raw)
    assert 'stairways' in model and any((x['from'], x['to']) == ('L1', 'L2') for x in model['stairways'])
    assert hashlib.sha1(model_raw).hexdigest() == BANK_NEW_RULE_SHA1
    overlay = api.get(f'{b["url"]}/overlay').json()
    notes = [f for f in overlay['flags'] if f['kind'] == 'room-open' and f['title'] == STAIR_NOTE]
    assert [(f['floor'], f['severity']) for f in notes] == [('L2', 'info')], notes
    assert 'In Orbit, double-click its floor to walk there.' in notes[0]['detail']
    assert not [f for f in overlay['flags'] if f['kind'] == 'door-symbol'], 'DRA-8: no door-symbol card on the bank'
    r = api.post(f'{b["url"]}/save', json=SAVE)
    assert r.status_code == 201, r.text[:600]
    v = r.json()
    assert v['stamp'] == BANK_NEW_RULE_SHA1[:12]
    vdir = RUN / 'real-data' / 'projects' / pid / 'versions' / '1'
    assert load(vdir / 'version.json')['modelFormat'] == 'built-model/2'
    assert (vdir / 'model.json').read_bytes() == model_raw
    assert {k: load(vdir / 'project-data.json')['options'][k] for k in DRAFT_KEYS} == {**NEW_RULES, **NEW_FINDER}
