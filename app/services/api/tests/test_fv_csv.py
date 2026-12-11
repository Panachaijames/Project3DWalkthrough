"""Step FV (docs/fv/FV-DESIGN.md FV-2.9; work order M1e, the main session's plan, 11 Dec 2026): the furniture list's trailing
`model` column, rule R10m, in Python (furniture_csv.record_csv_bytes with the library, derived_csv_text with the names) against
the shared case file fixtures/fv/csv-models.cases.json, which the viewer's furnitureCsv reads too (packages/viewer/test/unit/
furniture/csv-models.test.ts); and the download route, on FV0b's fixture store (the suite layout v1: its 8 'Gruppo-19' tables)."""
from __future__ import annotations

import copy
import os
import shutil
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import APP, TEMPLATE, make_client, read_json
from test_fv_library import Lib, make_glb
from test_fv_placements import fv_store  # noqa: F401 (the module's fixture, used by name)
from walkthrough_api import furniture_csv, furniture_edits, fv_models
from walkthrough_api.furniture_csv import BOM

CASES = APP / 'fixtures' / 'fv' / 'csv-models.cases.json'


def case_file() -> dict[str, Any]:
    if not CASES.is_file():
        reason = f'{CASES.relative_to(APP).as_posix()} is missing'
        if os.environ.get('WT_INTEGRATION') == '1':
            pytest.fail(f'{reason}; WT_INTEGRATION=1: the shared cases must run')
        pytest.skip(reason)
    return read_json(CASES)  # type: ignore[return-value]


def _all_cases() -> list[Any]:
    """One test per case (none when the file is missing: test_the_case_file_has_the_rules_and_the_cases says so)."""
    doc: Any = read_json(CASES) if CASES.is_file() else {'cases': []}
    return [pytest.param(c['name'], id=c['name']) for c in doc['cases']]


def test_the_case_file_has_the_rules_and_the_cases() -> None:
    doc = case_file()
    assert doc['format'] == 'walkthrough-csv-models-cases/1'
    assert [r.split(' ')[0] for r in doc['rules']] == ['R10m', 'R10n', 'R10w']
    names = [c['name'] for c in doc['cases']]
    assert len(names) >= 6 and len(set(names)) == len(names)
    assert any(c['expect']['models'] for c in doc['cases']) and any(not c['expect']['models'] for c in doc['cases'])


@pytest.mark.parametrize('name', _all_cases())
def test_every_case_names_the_models_and_gives_the_bytes(name: str) -> None:
    doc = case_file()
    case = next(c for c in doc['cases'] if c['name'] == name)
    model, record, library, expect = doc['models'][case['model']], case['record'], case['library'], case['expect']
    # R10w: which live boxes show which library model, and under which name
    shown = fv_models.shown_models(model, record, library)['models']
    by_key = {m['key']: m['name'] for m in library}
    assert {pid: by_key[key] for pid, key in shown.items()} == expect['models']
    # R10m / R10n: the download's bytes: the byte-order mark and the text; the model's own record is not touched by the call
    before = copy.deepcopy(record)
    assert furniture_csv.record_csv_bytes(model, record, library) == BOM + expect['csv'].encode('utf-8')
    assert record == before
    header = expect['csv'].split('\r\n')[0].split(',')
    assert ('model' in header) == bool(expect['models'])
    if expect['models']:
        assert header[-1] == 'model' and len(header) == 18 + ('name' in header) + 1
    else:
        # no live box shows a model: the library changes nothing: the call without it gives the same bytes
        assert furniture_csv.record_csv_bytes(model, record) == furniture_csv.record_csv_bytes(model, record, library)


def test_the_cases_agree_with_the_derived_list_when_the_names_are_given_straight() -> None:
    """derived_csv_text(model, view, names) with the case's own names: the same text; without names, no model column."""
    doc = case_file()
    for case in doc['cases']:
        model, record, expect = doc['models'][case['model']], case['record'], case['expect']
        live = furniture_edits.live(model, record)
        heights = record.get('heights') if isinstance(record.get('heights'), dict) else {}
        view = furniture_edits.effective(model, {**live, 'heights': heights})
        assert furniture_csv.derived_csv_text(model, view, expect['models']) == expect['csv'], case['name']
        header = furniture_csv.derived_csv_text(model, view).split('\r\n')[0].split(',')
        assert 'model' not in header, case['name']
        assert furniture_csv.derived_csv_text(model, view, {}) == furniture_csv.derived_csv_text(model, view, None)


def test_names_of_boxes_that_are_not_live_add_no_column() -> None:
    doc = case_file()
    model = doc['models']['tiny']
    live = furniture_edits.live(model, {'pieceEdits': {'L1-table-001': {'removed': True}}})
    view = furniture_edits.effective(model, {**live, 'heights': {}})
    plain = furniture_csv.derived_csv_text(model, view)
    names = {'L1-table-001': 'Oak desk', 'L9-nothing-001': 'Ghost', 'L1-seat-001': ''}      # deleted, unknown, empty
    assert furniture_csv.derived_csv_text(model, view, names) == plain


def test_a_library_entry_may_be_an_object_and_a_key_s_first_entry_names_it() -> None:
    class Entry:
        def __init__(self, key: str, name: str, families: list[str]) -> None:
            self.key, self.name, self.families = key, name, families

    doc = case_file()
    model = doc['models']['tiny']
    lib = [Entry('m3a1c5e7b9d2f', 'First', ['Task chair']), Entry('m3a1c5e7b9d2f', 'Second', ['Task chair'])]
    text = furniture_csv.record_csv_bytes(model, {}, lib).decode('utf-8')
    rows = text.split('\r\n')
    assert rows[0].endswith(',model')
    assert [r for r in rows if r.endswith(',First')] and not any(r.endswith(',Second') for r in rows)
    assert furniture_csv.record_csv_bytes(model, {}, []) == furniture_csv.record_csv_bytes(model, {})


# ------------------------------------------------------------------------------------------------ the download route
PROJECT, VERSION = 'presidential-suite-layout', 1
BASE = f'/api/projects/{PROJECT}/versions/{VERSION}'
CSV_URL = f'{BASE}/downloads/furniture-csv'
HEIGHTS = f'{BASE}/furniture-heights'
TABLES = [f'L1-table-{i:03d}' for i in range(1, 9)]


@pytest.fixture
def fv(fv_store: Path, tmp_path: Path) -> Iterator[tuple[Path, TestClient]]:  # noqa: F811
    """A private copy of the fixture store and a client of it."""
    data = tmp_path / 'fv-data'
    shutil.copytree(fv_store, data)
    template = tmp_path / 'viewer-template.html'
    template.write_bytes(TEMPLATE.encode('utf-8'))
    with make_client(data, template) as c:
        yield data, c


def add_model(client: TestClient, *, families: list[str], name: str = 'Mollie table', kind: str = 'table',
              seed: int = 30) -> dict:
    """A library model through the API (its original made from `seed` triangles, so each call is another model)."""
    lib = Lib(client, {})
    body = lib.body(original=make_glb(triangles=seed), piece=make_glb(triangles=12), close=make_glb(triangles=24), name=name,
                    kind=kind, families=families)
    r = lib.create(body)
    assert r.status_code == 201, r.text
    return r.json()['model']


def download(client: TestClient) -> tuple[list[str], bytes]:
    r = client.get(CSV_URL)
    assert r.status_code == 200, r.text[:400]
    assert r.content.startswith(BOM)
    return r.content[len(BOM):].decode('utf-8').split('\r\n'), r.content


def test_the_download_has_the_model_column_when_a_box_shows_a_library_model(fv: tuple[Path, TestClient]) -> None:
    _data, client = fv
    before_rows, before = download(client)
    assert before_rows[0].split(',')[-1] == 'note' and before_rows[-1] == ''
    add_model(client, families=['Nothing in this drawing'])                      # a library, but no box of this version shows it
    assert download(client)[1] == before
    shown = add_model(client, families=['GRUPPO-19'], name='Mollie table', seed=36)   # the tables' family, in another spelling
    rows, _data_bytes = download(client)
    assert rows[0] == before_rows[0] + ',model' and rows[-1] == '' and len(rows) == len(before_rows)
    got = {row.split(',')[0]: row for row in rows[1:-1]}
    assert sorted(pid for pid, row in got.items() if row.endswith(',Mollie table')) == TABLES
    for pid, row in got.items():                                                 # the old row and one more cell
        old = next(r for r in before_rows[1:-1] if r.split(',')[0] == pid)
        assert row == old + (',Mollie table' if pid in TABLES else ',')
    # a choice for one table and a deleted one: the choice is a box (no name), the deleted row is gone
    r = client.put(HEIGHTS, json={'heights': {}, 'pieceEdits': {'L1-table-001': {'removed': True}},
                                  'modelChoices': {'pieces': {'L1-table-002': 'box', 'L1-tv-001': shown['key']}}})
    assert r.status_code == 200, r.text
    rows, _ = download(client)
    got = {row.split(',')[0]: row for row in rows[1:-1]}
    assert 'L1-table-001' not in got and not got['L1-table-002'].endswith(',Mollie table')
    assert sorted(pid for pid, row in got.items() if row.endswith(',Mollie table')) == sorted(['L1-tv-001', *TABLES[2:]])
    assert all(row.split(',')[-1] in ('', 'Mollie table') for row in got.values())


def test_no_box_showing_a_model_gives_todays_bytes(fv: tuple[Path, TestClient]) -> None:
    _data, client = fv
    _rows, before = download(client)
    add_model(client, families=['Gruppo-19'])
    assert download(client)[0][0].endswith(',model')
    # this version chose a box for the tables' family: nothing shows a model, the 18 columns, the bytes of before
    r = client.put(HEIGHTS, json={'heights': {}, 'modelChoices': {'families': {'gruppo-19': 'box'}}})
    assert r.status_code == 200, r.text
    assert download(client)[1] == before
    # every table deleted (the only boxes that show the model): a deletions-only record, the old removed form, no column
    deleted = {'heights': {}, 'pieceEdits': {t: {'removed': True} for t in TABLES}}
    assert client.put(HEIGHTS, json=deleted).status_code == 200
    rows, data = download(client)
    model = read_json(APP / 'fixtures' / 'fv' / 'versions' / 'presidential-suite-layout-v1' / 'model.json')
    assert rows[0].endswith(',note') and not any(r.startswith('L1-table-') for r in rows)
    assert data == furniture_csv.record_csv_bytes(model, deleted)                 # type: ignore[arg-type]
    removed = set(furniture_edits.live(model, deleted)['pieceEdits'])             # type: ignore[arg-type]
    assert data == BOM + furniture_csv.model_csv_text(model, removed=removed).encode('utf-8')   # type: ignore[arg-type]


def test_a_model_name_with_a_comma_and_quotes_is_quoted_in_the_download(fv: tuple[Path, TestClient]) -> None:
    """The route hands the store's LibraryModel objects to record_csv_bytes: the name is read from them, guarded and quoted."""
    _data, client = fv
    add_model(client, families=['Gruppo-19'], name='=Table, "oak"')
    rows, _ = download(client)
    tables = [r for r in rows if r.startswith('L1-table-')]
    assert len(tables) == 8 and all(r.endswith(',"\'=Table, ""oak"""') for r in tables)
    assert all(r.endswith(',') for r in rows[1:-1] if not r.startswith('L1-table-'))
