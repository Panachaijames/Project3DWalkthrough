"""Box editing, step BE2 (docs/boxes/BE-DESIGN.md BE-3.7, BE-5.1, BE-11; docs/contract-issues/BE2.md): the derived view
and the furniture list in Python (furniture_edits.effective, furniture_csv.derived_csv_text) against the viewer's shared
case file packages/viewer/test/fixtures/furniture/effective.cases.json (BEA-7, BEA-10), the reader's own rules
(live, normalise, ids), hostile and Thai names (BEA-4), the built-in kinds table, and the Python-only cases BE2 keeps.

The case file is BE1's (the viewer step) after the scaffold: missing, its test is skipped, and fails under
WT_INTEGRATION=1 (BX.md decision 10)."""
from __future__ import annotations

import copy
import math
import os
from typing import Any

import pytest

from kit import APP, FIXTURES, read_json
from walkthrough_api import furniture_csv, furniture_edits as fe, piece_edits

CASES = APP / 'packages' / 'viewer' / 'test' / 'fixtures' / 'furniture' / 'effective.cases.json'
BUILTIN = FIXTURES / 'boxes' / 'builtin-kinds.json'
HOSTILE = '" \\ <img src=x onerror=alert(1)> =cmd|\' /C calc\'!A0'


def case_file() -> dict[str, Any]:
    if not CASES.is_file():
        reason = f'{CASES.relative_to(APP).as_posix()} is missing (the scaffold BE0 writes it, the viewer step BE1 grows it)'
        if os.environ.get('WT_INTEGRATION') == '1':
            pytest.fail(f'{reason}; WT_INTEGRATION=1: the shared cases must run')
        pytest.skip(reason)
    return read_json(CASES)  # type: ignore[return-value]


def close(a: Any, b: Any, path: str = '') -> list[str]:
    """The case file's comparison: members in order, numbers within 1e-6, flags only when set."""
    if isinstance(a, bool) or isinstance(b, bool) or a is None or b is None or isinstance(a, str) or isinstance(b, str):
        return [] if a == b and type(a) is type(b) else [f'{path}: {a!r} != {b!r}']
    if isinstance(a, int | float) and isinstance(b, int | float):
        return [] if abs(a - b) <= 1e-6 else [f'{path}: {a} != {b}']
    if isinstance(a, dict) and isinstance(b, dict):
        out = [] if list(a) == list(b) else [f'{path}: members {list(a)} != {list(b)}']
        return out + [e for k in a if k in b for e in close(a[k], b[k], f'{path}.{k}')]
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return [f'{path}: {len(a)} items != {len(b)}']
        return [e for i, (x, y) in enumerate(zip(a, b, strict=True)) for e in close(x, y, f'{path}[{i}]')]
    return [f'{path}: {a!r} != {b!r}']


# ---------------------------------------------------------------------------------------------------- the shared cases
def test_effective_against_the_viewers_case_file() -> None:
    """BEA-7: every case's kinds and pieces, member by member (BE-3.7, rules R0 - R10)."""
    doc = case_file()
    assert doc['format'] == 'walkthrough-effective-cases/1' and len(doc['cases']) >= 20
    failed = {}
    for case in doc['cases']:
        got = fe.effective(doc['models'][case['model']], case['record'])
        errs = close(got['kinds'], case['expect']['kinds'], 'kinds') + close(got['pieces'], case['expect']['pieces'], 'pieces')
        if errs:
            failed[case['name']] = errs[:5]
    assert not failed, failed


def test_the_csv_against_the_viewers_case_file() -> None:
    """BEA-10: the derived list, byte for byte the case's (the viewer's furnitureCsv passes the same file)."""
    doc = case_file()
    for case in doc['cases']:
        m = doc['models'][case['model']]
        assert furniture_csv.derived_csv_text(m, fe.effective(m, case['record'])) == case['expect']['csv'], case['name']


def test_live_is_a_fixed_point_and_keeps_the_view() -> None:
    """live() (what every reader answers) read again gives itself; the view of the live record is the view of the
    record for every case whose record holds nothing the PUT would refuse."""
    doc = case_file()
    for case in doc['cases']:
        m, rec = doc['models'][case['model']], case['record']
        lv = fe.live(m, rec)
        assert fe.live(m, lv) == lv, case['name']
        assert set(lv) == set(fe.RECORD_KEYS), case['name']
        heights = rec.get('heights') if isinstance(rec, dict) else None
        reader = fe._Reader(m, 'strict')
        reader.read(rec)
        if not reader.problems:
            assert not close(fe.effective(m, {**lv, 'heights': heights}), fe.effective(m, rec)), case['name']


def test_no_edits_and_deletions_only_are_todays_list() -> None:
    """BEA-10: nothing beyond deletions takes the exact old path, and the derived path gives the same bytes (the bank,
    the suite, the hotel, with deletions and heights)."""
    for name, support in (('bank-v2', 'L1-table-001'), ('suite', 'suite-coffee-table-002'), ('hotel', None)):
        model = read_json(FIXTURES / 'models' / f'{name}.model.json')
        assert furniture_csv.record_csv_bytes(model, {}) == (FIXTURES / 'csv' / f'{name}.csv').read_bytes(), name
        rec: dict[str, Any] = {'heights': {'seat': 300}}
        if support:
            rec['pieceEdits'] = {support: {'removed': True}}
        old = furniture_csv.record_csv_bytes(model, rec)
        live = fe.live(model, rec)
        derived = furniture_csv.BOM + furniture_csv.derived_csv_text(
            model, fe.effective(model, {**live, 'heights': rec['heights']})).encode()
        assert old == derived, name
        removed = {pid for pid, e in live['pieceEdits'].items() if e.get('removed')}
        assert old == furniture_csv.csv_bytes(model, rec['heights'], removed or None), name


# ---------------------------------------------------------------------------------------------------- the built-in kinds
def test_the_builtin_kinds_table_is_the_fixtures() -> None:
    """The API's copy of the 22 built-in kinds (it never imports the builder) = fixtures/boxes/builtin-kinds.json."""
    table = read_json(BUILTIN)['kinds']
    assert [dict(k) for k in fe.BUILTIN_KINDS] == table and len(table) == 22


# ---------------------------------------------------------------------------------------------------- the reader's rules
@pytest.mark.parametrize('place, want', [
    ((1.0004, 2.0005, 0, 0.6, 0.5), {'x': 1.0, 'y': 2.001, 'rot': 0.0, 'w': 0.6, 'd': 0.5}),       # mm, half up
    ((0, 0, 30, 0.5, 0.6), {'x': 0.0, 'y': 0.0, 'rot': 120.0, 'w': 0.6, 'd': 0.5}),               # d > w: swap, + 90
    ((0, 0, -30, 0.6, 0.5), {'x': 0.0, 'y': 0.0, 'rot': 330.0, 'w': 0.6, 'd': 0.5}),              # modulo 360 into [0, 360)
    ((0, 0, 95, 0.6, 0.6), {'x': 0.0, 'y': 0.0, 'rot': 95.0, 'w': 0.6, 'd': 0.6}),                # a square keeps its turn
    ((0, 0, 179.996, 0.6, 0.5), {'x': 0.0, 'y': 0.0, 'rot': 180.0, 'w': 0.6, 'd': 0.5}),          # no fold: 180 stays 180
    ((0, 0, 359.996, 0.6, 0.5), {'x': 0.0, 'y': 0.0, 'rot': 0.0, 'w': 0.6, 'd': 0.5}),            # 360.00 is 0
    ((0, 0, -0.004, 0.6, 0.5), {'x': 0.0, 'y': 0.0, 'rot': 0.0, 'w': 0.6, 'd': 0.5}),             # -0.004 is 359.996 is 0
    ((0, 0, 300, 0.4, 0.6), {'x': 0.0, 'y': 0.0, 'rot': 30.0, 'w': 0.6, 'd': 0.4}),               # swap, 390 is 30
    ((0, 0, 0, 30.0004, 0.5), {'x': 0.0, 'y': 0.0, 'rot': 0.0, 'w': 30.0, 'd': 0.5}),
    ((0, 0, 0, 30.001, 0.5), None), ((0, 0, 0, 0.6, 0.009), None), ((math.inf, 0, 0, 1, 1), None),
    ((0, 0, 'x', 1, 1), None), ((0, 0, True, 1, 1), None),
])
def test_normalise(place: tuple[Any, ...], want: dict[str, float] | None) -> None:
    assert fe.normalise(*place) == want


def test_same_place_is_modulo_360() -> None:
    """R4 (WO-4 / F6): equal places differ by no turn modulo 360; a place turned by 180 (or by 90 when square) is not equal."""
    a = {'floor': 'L1', 'x': 1.0, 'y': 2.0, 'rot': 30.0, 'w': 1.2, 'd': 0.6}
    assert fe.same_place(a, {**a, 'rot': 390.0}) and fe.same_place(a, {**a, 'rot': 30.01, 'x': 1.001})
    assert fe.same_place({**a, 'rot': 359.995}, {**a, 'rot': 0.0}) and fe.same_place({**a, 'rot': 0.0}, {**a, 'rot': 359.995})
    assert not fe.same_place(a, {**a, 'rot': 210.0}) and not fe.same_place(a, {**a, 'rot': 30.02})
    assert not fe.same_place(a, {**a, 'floor': 'L2'}) and not fe.same_place(a, {**a, 'x': 1.0011})
    sq = {'floor': 'L1', 'x': 0.0, 'y': 0.0, 'rot': 0.0, 'w': 0.4, 'd': 0.4}
    assert not fe.same_place(sq, {**sq, 'rot': 90.0}) and fe.same_place(sq, {**sq, 'rot': 360.0})


def test_ids_are_split_against_the_keys() -> None:
    floors, kinds = ['L1', 'L2_A'], ['coffee-table', 'custom-1', 'seat']
    assert fe.split_id('L1-coffee-table-007', floors, kinds) == ('L1', 'coffee-table', '007')
    assert fe.split_id('L2_A-custom-1-901', floors, kinds) == ('L2_A', 'custom-1', '901')
    assert fe.split_id('L1-lamp-902', floors, kinds) == ('L1', 'lamp', '902')                     # a kind gone since
    assert fe.split_id('L9-seat-001', floors, kinds) is None
    assert fe.added_id_parts('L1-coffee-table-901', floors) == ('L1', 'coffee-table', 901)
    for bad in ('L1-seat-900', 'L1-seat-0901', 'L9-seat-901', 'L1-Seat-901', 'L1--901', 7):
        assert fe.added_id_parts(bad, floors) is None, bad
    assert fe.prefix_number('L1-coffee-table-901') == ('L1-coffee-table', 901) and fe.prefix_number('x') is None


def tiny() -> dict[str, Any]:
    return copy.deepcopy(case_file()['models']['tiny'])


def piece(view: dict[str, Any], pid: str) -> dict[str, Any]:
    return next(p for p in view['pieces'] if p['id'] == pid)


def test_a_follower_of_a_deleted_table_kept_at_its_drawn_place_stays() -> None:
    """BE2's reading of R6 (docs/contract-issues/BE2.md; BE-10.4 step 11, the fixture table-deleted-computer-kept): a
    removed support with no place gives its follower nowhere to follow, so the follower's own place is kept even when it
    is its model place, and the placed exception keeps it. The viewer step BE1 made it general (R6's kept places, 25 Nov)
    and the shared file has it since (kept-place-follower-of-deleted-desk and the four after it); this stays as the API's
    own check of the live record."""
    m = tiny()
    drawn = {'x': 12.2, 'y': -3.9, 'rot': 0, 'w': 0.5, 'd': 0.2}             # L1-computer-001's own model place
    rec = {'pieceEdits': {'L1-table-001': {'removed': True}, 'L1-computer-001': {'place': drawn}}}
    view = fe.effective(m, rec)
    c = piece(view, 'L1-computer-001')
    assert not c.get('removed') and c.get('placed') and (c['x'], c['y']) == (2.2, 1.1) and c['on'] is None
    assert fe.live(m, rec)['pieceEdits']['L1-computer-001'] == {'place': {'x': 12.2, 'y': -3.9, 'rot': 0.0, 'w': 0.5,
                                                                         'd': 0.2}}
    # without the deletion the same place is the model's: no place (R2/R6 as the case file has them)
    assert 'L1-computer-001' not in fe.live(m, {'pieceEdits': {'L1-computer-001': {'place': drawn}}})['pieceEdits']
    # and with the table's deletion alone the computer goes with it (BX's closure)
    assert piece(fe.effective(m, {'pieceEdits': {'L1-table-001': {'removed': True}}}), 'L1-computer-001')['removed']


def test_hostile_and_thai_names_in_the_list() -> None:
    """BEA-4: a name is text everywhere: guarded in the CSV (a formula start gets '), quoted by RFC 4180; a Thai name
    is kept as it is; the `name` column only when a live box has a name."""
    m = tiny()
    rec = {'pieceEdits': {'L1-seat-001': {'name': HOSTILE}, 'L1-seat-002': {'name': '=SUM(A1)'},
                          'L2-sofa-001': {'name': 'เก้าอี้ผู้จัดการ'}}}
    view = fe.effective(m, rec)
    csv = furniture_csv.derived_csv_text(m, view)
    rows = csv.split('\r\n')
    assert rows[0].endswith(',note,name')
    seat1 = next(r for r in rows if r.startswith('L1-seat-001,'))
    assert seat1.endswith(',"' + HOSTILE.replace('"', '""') + '"')
    assert next(r for r in rows if r.startswith('L1-seat-002,')).endswith(",'=SUM(A1)")
    assert next(r for r in rows if r.startswith('L2-sofa-001,')).endswith(',เก้าอี้ผู้จัดการ')
    assert next(r for r in rows if r.startswith('L1-table-001,')).endswith(',')                     # '' for the others
    # a name of 61 characters or with a control character is never taken by the view, and refused by the PUT
    for bad in ('x' * 61, 'bad\x07name'):
        assert 'name' not in piece(fe.effective(m, {'pieceEdits': {'L1-seat-001': {'name': bad}}}), 'L1-seat-001')
        with pytest.raises(Exception) as exc:
            fe.canonical(m, {'pieceEdits': {'L1-seat-001': {'name': bad}}})
        assert getattr(exc.value, 'code', '') == 'invalid_furniture_edits'
    # 60 characters, trimmed: taken
    assert piece(fe.effective(m, {'pieceEdits': {'L1-seat-001': {'name': ' ' + 'y' * 60 + ' '}}}),
                 'L1-seat-001')['name'] == 'y' * 60


def test_the_record_out_is_canonical() -> None:
    """live(): entries in the furniture list's order, members in the record's order, places without a floor when it is
    the piece's own, closed (what goes with a deleted table is deleted too), every number in lastAdded."""
    m = tiny()
    rec = {'pieceEdits': {'L2-sofa-001': {'name': 'Sofa'}, 'L1-table-001': {'removed': True},
                          'L1-seat-001': {'place': {'floor': 'L1', 'd': 0.5, 'w': 0.6, 'rot': 0, 'y': -4.5, 'x': 12.5},
                                          'name': 'N', 'kind': 'sofa'}},
           'addedBoxes': [{'id': 'L2-seat-905', 'floor': 'L2', 'kind': 'seat', 'x': 14, 'y': 0, 'rot': 0, 'w': 0.5,
                           'd': 0.5, 'by': 'app'}],
           'addedKinds': [{'key': 'custom-3', 'label': 'Pod', 'colour': '#123456', 'height': 900, 'base': 0,
                           'onTop': False, 'support': False, 'blocks': True}],
           'lastAdded': {'L1-seat': 950}}
    lv = fe.live(m, rec)
    # the derived order (R9): L1-seat-001 is a sofa now, and sofas come before tables
    assert list(lv['pieceEdits']) == ['L1-computer-001', 'L1-seat-001', 'L1-table-001', 'L2-sofa-001']
    assert lv['pieceEdits']['L1-seat-001'] == {'kind': 'sofa', 'name': 'N',
                                               'place': {'x': 12.5, 'y': -4.5, 'rot': 0.0, 'w': 0.6, 'd': 0.5}}
    assert lv['pieceEdits']['L1-computer-001'] == {'removed': True}
    assert lv['lastAdded'] == {'L1-seat': 950, 'L2-seat': 905, 'custom': 3}
    # deletions only: the BX map exactly (piece_edits.live)
    only = fe.live(m, {'pieceEdits': {'L1-table-001': {'removed': True}}})['pieceEdits']
    assert only == piece_edits.live(m, {'L1-table-001': {'removed': True}})
    assert fe.deletions_only(fe.live(m, {'pieceEdits': {'L1-table-001': {'removed': True}}, 'lastAdded': {'custom': 1}}))
    assert not fe.deletions_only(lv)
