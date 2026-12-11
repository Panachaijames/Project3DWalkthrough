"""Step FV (docs/fv/FV-DESIGN.md FVA-6, FVA-7): fv_models.resolve and fv_models.frame against the viewer's shared case file
fixtures/fv/choices.cases.json (rules R1 - R6), the same file the viewer's test/unit/models/ tests hold resolve.ts and
place.ts to, so the 3ds Max swap and the viewer agree; and the family form against the builder's. Written by the main
session, 11 Dec 2026.

The case file is the viewer step's: missing, its test is skipped, and fails under WT_INTEGRATION=1."""
from __future__ import annotations

import os
from typing import Any

import pytest

from kit import FIXTURES, read_json
from walkthrough_api import fv_models

CASES = FIXTURES / 'fv' / 'choices.cases.json'


def case_file() -> dict[str, Any]:
    if not CASES.is_file():
        reason = 'fixtures/fv/choices.cases.json is missing (the scaffold FV0 writes it, the viewer step FV1 grows it)'
        if os.environ.get('WT_INTEGRATION') == '1':
            pytest.fail(f'{reason}; WT_INTEGRATION=1: the shared cases must run')
        pytest.skip(reason)
    return read_json(CASES)  # type: ignore[return-value]


def live_pieces(doc: dict[str, Any], case: dict[str, Any]) -> list[dict[str, Any]]:
    """R4: the model's pieces less `removed`, with `now` applied."""
    removed = set(case.get('removed') or ())
    now = case.get('now') or {}
    return [{**p, **now.get(p['id'], {})} for p in doc['models'][case['model']]['pieces'] if p['id'] not in removed]


def library(doc: dict[str, Any], case: dict[str, Any]) -> list[dict[str, Any]]:
    return [doc['library'][name] for name in case['library']]


def test_the_case_file_is_the_format_read_here() -> None:
    doc = case_file()
    names = [c['name'] for c in doc['cases']]
    assert doc['format'] == 'walkthrough-choices-cases/1'
    assert len(names) >= 20 and len(set(names)) == len(names)


def test_resolve_against_the_viewers_case_file() -> None:
    """FVA-7: every case's models and missing keys (R1 - R4)."""
    doc = case_file()
    failed = {}
    for case in doc['cases']:
        got = fv_models.resolve(live_pieces(doc, case), case['choices'], library(doc, case))
        want = {'models': case['expect']['models'], 'gone': case['expect'].get('gone', [])}
        if got != want:
            failed[case['name']] = {'got': got, 'want': want}
    assert not failed, failed


def test_frames_against_the_viewers_case_file() -> None:
    """FVA-6: every frame a case lists (R5, R6), numbers within 1e-6."""
    doc = case_file()
    failed: dict[str, Any] = {}
    seen = 0
    for case in doc['cases']:
        frames = case['expect'].get('frames')
        if not frames:
            continue
        model = doc['models'][case['model']]
        live = {p['id']: p for p in live_pieces(doc, case)}
        drawn = {p['id']: p for p in model['pieces']}
        lib = {m['key']: m for m in library(doc, case)}
        models = fv_models.resolve(live.values(), case['choices'], lib.values())['models']
        for pid, want in frames.items():
            seen += 1
            assert models[pid] != fv_models.BOX, f"{case['name']}: {pid} has no model"
            got = fv_models.frame(drawn[pid], live[pid], model['offset'], model['placements'].get(pid),
                                  lib[models[pid]]['origin'], (case['choices'].get('flips') or {}).get(pid) is True)
            ok = (all(abs(a - b) <= 1e-6 for a, b in zip(got['at'], want['at'], strict=True))
                  and abs(got['turn'] - want['turn']) <= 1e-6
                  and (got['mx'], got['my'], got['by']) == (want['mx'], want['my'], want['by']))
            if not ok:
                failed[f"{case['name']}: {pid}"] = {'got': got, 'want': want}
    assert seen >= 9 and not failed, failed


def test_resolve_reads_pydantic_records_and_objects() -> None:
    """The API calls it with its own models (ModelChoices, the library index's entries): read by attribute."""
    from walkthrough_api.models import ModelChoices

    class Model:
        def __init__(self, key: str, families: list[str]) -> None:
            self.key, self.families = key, families

    choices = ModelChoices(pieces={'a': 'box'}, kinds={'seat': 'mfeedfacecafe'})
    got = fv_models.resolve([{'id': 'a', 'kind': 'seat', 'family': 'X'}, {'id': 'b', 'kind': 'seat', 'family': None},
                             {'id': 'c', 'kind': 'seat', 'family': ' x '}],
                            choices, [Model('mfeedfacecafe', []), Model('m0123456789ab', ['X'])])
    assert got == {'models': {'a': 'box', 'b': 'mfeedfacecafe', 'c': 'm0123456789ab'}, 'gone': []}
    assert fv_models.resolve([{'id': 'a', 'kind': 'seat'}], None, []) == {'models': {'a': 'box'}, 'gone': []}


def test_family_form_is_the_builders() -> None:
    """R2: the same set of white space as the builder's str.split() (29 code points) and the viewer's list."""
    assert fv_models.family_form('Mollie_Chair_A685_Revit - A685 2') == 'mollie_chair_a685_revit-a6852'
    assert fv_models.family_form('mollie_chair_a685_revit - A685  2') == 'mollie_chair_a685_revit-a6852'
    assert fv_models.family_form(None) == '' and fv_models.family_form(' \t ') == ''
    white = [c for c in range(0x110000) if chr(c).isspace()]
    assert len(white) == 29
    assert fv_models.family_form('A' + ''.join(chr(c) for c in white) + 'b') == 'ab'
    assert fv_models.family_form('a​b') == 'a​b'


def test_wrap_turn() -> None:
    assert abs(fv_models.wrap_turn(-60.365) - 299.635) < 1e-9
    assert fv_models.wrap_turn(405) == 45 and fv_models.wrap_turn(360) == 0 and fv_models.wrap_turn(-360) == 0
    assert fv_models.wrap_turn(-1e-15) == 0 and str(fv_models.wrap_turn(-0.0)) == '0.0'
