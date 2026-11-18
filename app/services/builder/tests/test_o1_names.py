"""O1: the one names rule in the builder (docs/doors/DESIGN.md DR-3.5.6; DRA-16).

`build/rooms.py` `room_names` and `room_name_key` against the shared case file `fixtures/doors/room-names.cases.json`
(written by the round's scaffold O0, frozen): every case's names and keys, idempotence (cleaning a clean name changes
nothing), and every kept name passes the API's rule (at most 200 characters, no control character, at most 50 names).
The web passes the same file (apps/web/test/doors/names.test.ts, O3) and the API takes every case's names (O2).
"""
from __future__ import annotations

import json
import re

import pytest

import kit
from walkthrough_builder.build import rooms as RM

CASES = json.loads((kit.FIXTURES / 'doors' / 'room-names.cases.json').read_text(encoding='utf-8'))
CONTROL = re.compile('[\x00-\x1f\x7f-\x9f]')                 # the API's settings_check._CONTROL


def test_the_case_file_is_the_one_rule() -> None:
    assert CASES['format'] == 'room-names-cases/1'
    assert CASES['rule']['maxChars'] == RM.NAME_MAX == 200 and CASES['rule']['maxNames'] == RM.NAMES_MAX == 50
    assert {c['id'] for c in CASES['cases']} >= {'long-250', 'c1-control-9f', 'tabs-and-line-breaks', 'sixty-names'}


@pytest.mark.parametrize('case', CASES['cases'], ids=[c['id'] for c in CASES['cases']])
def test_names_and_keys(case) -> None:
    got = RM.room_names(case['input'])
    assert got == case['names'], case['why']
    assert [RM.room_name_key(n) for n in got] == case['keys'], case['why']


@pytest.mark.parametrize('case', CASES['cases'], ids=[c['id'] for c in CASES['cases']])
def test_clean_names_stay_clean_and_pass_the_apis_rule(case) -> None:
    names = case['names']
    assert RM.room_names(names) == names                         # idempotent: the rule changes nothing in a clean name
    assert [RM.room_name_key(k) for k in case['keys']] == case['keys']
    assert len(names) <= 50
    for n in names:
        assert n and len(n) <= 200 and not CONTROL.search(n), n
        assert RM.clean_name(n) == n


def test_the_key_is_lower_case_of_the_clean_name() -> None:
    assert RM.room_name_key('  Living\tRoom ') == 'living room'
    assert RM.room_name_key('STRASSE') != RM.room_name_key('Straße')            # lower(), not casefold()
    assert RM.room_name_key('﻿HALL') == '﻿hall'                       # U+FEFF is no whitespace
    assert RM.room_names([None, '', ' \x85 ', 'A']) == ['A']                    # a None or blank name is dropped
