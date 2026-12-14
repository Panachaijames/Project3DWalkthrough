"""Step FV (docs/fv/FV-DESIGN.md FV-3.4, FVA-15): fv_finishes.match_finishes against the viewer's shared case file
fixtures/fv/finish-match.cases.json (rules M1 - M10), the same file the viewer's test/unit/scene/finish-match.test.ts holds
scene/match.ts to, so the carry and the viewer agree. Written by the main session, 14 Dec 2026.

The case file is the viewer step's: missing, its test is skipped, and fails under WT_INTEGRATION=1."""
from __future__ import annotations

import os
from typing import Any

import pytest

from kit import FIXTURES, read_json
from walkthrough_api import fv_finishes

CASES = FIXTURES / 'fv' / 'finish-match.cases.json'


def case_file() -> dict[str, Any]:
    if not CASES.is_file():
        reason = 'fixtures/fv/finish-match.cases.json is missing (the scaffold FV0 writes it, the viewer step FV2 grows it)'
        if os.environ.get('WT_INTEGRATION') == '1':
            pytest.fail(f'{reason}; WT_INTEGRATION=1: the shared cases must run')
        pytest.skip(reason)
    return read_json(CASES)  # type: ignore[return-value]


def test_the_case_file_is_the_format_read_here() -> None:
    doc = case_file()
    assert doc['format'] == 'walkthrough-finish-match-cases/1'
    names = [c['name'] for c in doc['cases']]
    assert len(set(names)) == len(names) >= 18


def test_every_case() -> None:
    doc = case_file()
    for c in doc['cases']:
        plan = doc['plans'][c['plan']]
        known = set(c['materials']) if 'materials' in c else None
        got = fv_finishes.match_finishes(plan['rooms'], plan['offset'], doc['nameRules'][c['nameRules']], c['finishes'], known)
        assert got == c['expect'], c['name']


def test_name_words_and_the_rule() -> None:
    assert fv_finishes.name_words('Sub-hall / WC2_b') == ['sub', 'hall', 'wc2', 'b']
    assert fv_finishes.name_words('\u00c9TAGE \u00dc') == ['\u00c9tage', '\u00dc']
    rules = [{'words': ['hall'], 'floor': 'a'}, {'words': [], 'floor': 'd'}]
    assert fv_finishes.rule_of('Hallway', rules)['floor'] == 'a'          # type: ignore[index]
    assert fv_finishes.rule_of('STAIRHALL', rules)['floor'] == 'd'        # type: ignore[index]
    assert fv_finishes.rule_of('x', [{'words': ['hall']}]) is None
