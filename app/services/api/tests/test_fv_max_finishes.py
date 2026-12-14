"""The 3ds Max download's finish objects (step FV, docs/fv/FV-DESIGN.md FV-3.8, FVA-23's API part; max_fv.py; the main
session, 14 Dec 2026). The script is never run here (no 3ds Max): the 3D team's run decides (step FVM). What is checked: the
rows (a floor on the slab, a ceiling under the ceiling, the wall pieces in front of their faces, all in the drawing frame,
each showing the finish the viewer's matching gives it), the material names, the additions at their anchors with every
stored line kept, ASCII and CRLF, the refusals, and a version with finishes off downloading byte for byte as before.

The fixture store's test-bank v2 has rooms but no stored script: the tests store the generator's upload profile
(fixtures/boxes/max-scripts/upload.ms, the bank's v2 model under the prefix BB) with the prefix TB of the test-bank's model.
"""
from __future__ import annotations

import json
import math
import re
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import APP, TEMPLATE, make_client
from test_fv_placements import fv_store  # noqa: F401 (the module's fixture, used by name)
from walkthrough_api import furniture_edits, fv_finishes, max_fv, surfaces
from walkthrough_api.library import finishes as library_finishes
from walkthrough_api.store.base import StoreError

BANK = '/api/projects/test-bank/versions/2'
SCRIPT = f'{BANK}/downloads/max-script'
PROFILE = APP / 'fixtures' / 'boxes' / 'max-scripts' / 'upload.ms'
MODEL = APP / 'fixtures' / 'fv' / 'versions' / 'test-bank-v2' / 'model.json'
FIN_LINE = re.compile(r'^    TB_wtFin "TB_(L\d)_Finish_(\d{3})" (\d+) (\S+) (\S+) (m\d+) (#\(.*\)) (\[\S+\]) "(floor|ceiling|walls)" '
                      r'"([a-z0-9-]+)" "([^"]*)"$')


def bank_model() -> dict:
    return json.loads(MODEL.read_bytes())


def seeded() -> tuple[list, list]:
    _, materials, rules = library_finishes.effective_lists(None)
    return materials, rules


@pytest.fixture
def fv(fv_store: Path, tmp_path: Path) -> Iterator[TestClient]:  # noqa: F811
    data = tmp_path / 'fv-data'
    shutil.copytree(fv_store, data)
    downloads = data / 'projects' / 'test-bank' / 'versions' / '2' / 'downloads'
    downloads.mkdir(parents=True, exist_ok=True)
    (downloads / 'TEST_BANK.ms').write_bytes(PROFILE.read_bytes().replace(b'BB', b'TB'))
    template = tmp_path / 'viewer-template.html'
    template.write_bytes(TEMPLATE.encode('utf-8'))
    with make_client(data, template) as c:
        yield c


def script_of(client: TestClient) -> str:
    r = client.get(SCRIPT)
    assert r.status_code == 200, r.text[:400]
    assert b'\n' not in r.content.replace(b'\r\n', b'') and r.content.endswith(b'\r\n')       # CRLF only
    return r.content.decode('ascii')                                                            # plain ASCII


def put(client: TestClient, **members: object) -> None:
    r = client.put(f'{BANK}/furniture-heights', json={'heights': {}, **members})
    assert r.status_code == 200, r.text[:500]


def kept(before: list[str], after: list[str]) -> bool:
    """Every line of `before` is in `after`, in order."""
    it = iter(after)
    return all(any(line == x for x in it) for line in before)


# ---------------------------------------------------------------------------------------------------- the rows
def test_the_rows_sit_on_the_floor_under_the_ceiling_and_in_front_of_the_walls() -> None:
    model = bank_model()
    materials, rules = seeded()
    rows, keys = max_fv.finish_rows(model, {'on': True}, materials, rules)
    found = surfaces.surfaces_of(model)['rooms']
    off = furniture_edits.offset_of(model)
    matched = fv_finishes.match_finishes(found, off, rules, {'on': True}, {m['key'] for m in materials})
    assert rows and keys == [m['key'] for m in materials if m['key'] in {r['key'] for r in rows}]
    by_part = {p: [r for r in rows if r['part'] == p] for p in ('floor', 'ceiling', 'walls')}
    # one floor object per room (every room's name gives a floor finish: the default rule), one ceiling per room with one
    assert len(by_part['floor']) == len(found)
    assert len(by_part['ceiling']) == sum(1 for r in found if r['ceilingZ'] is not None)
    for room, row in zip(found, by_part['floor']):
        assert row['key'] == matched['rooms'][room['id']]['floor']
        assert (row['z0'], row['ht']) == (0.0, max_fv.FINISH_THICK)
        assert row['loops'][0] == [(x + off[0], y + off[1]) for x, y in room['o']]          # the drawing frame
        assert len(row['loops']) == 1 + len(room['h'])
    ceilings = [r for r in found if r['ceilingZ'] is not None]
    for room, row in zip(ceilings, by_part['ceiling']):
        assert math.isclose(row['z0'] + row['ht'], room['ceilingZ'] + 0.003)                 # its top where the viewer's sits
    # the walls: one 5 mm deep rectangle per piece, on the room's side of its face, as tall as the piece
    pieces = [(room, face, p) for room in found for face in room['faces'] for p in face['pieces']]
    assert len(by_part['walls']) == len(pieces)
    for (room, face, (s0, s1, z0, z1)), row in zip(pieces, by_part['walls']):
        (a, b, c, d), = row['loops']
        assert math.isclose(math.dist(a, b), s1 - s0, abs_tol=1e-9) and math.isclose(math.dist(b, c), 0.005, abs_tol=1e-9)
        assert (row['z0'], row['ht']) == (z0, z1 - z0)
        ax, ay = face['a'][0] + off[0], face['a'][1] + off[1]
        bx, by = face['b'][0] + off[0], face['b'][1] + off[1]
        nx, ny = face['n']
        assert (d[0] - a[0]) * nx + (d[1] - a[1]) * ny > 0                                     # towards the room
        for p in (a, b):                                                                       # on the face line
            assert abs((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) / math.dist((ax, ay), (bx, by)) < 1e-6
    # names: <floor>_Finish_<nnn>, counted per floor, unique
    for floor in ('L1', 'L2'):
        names = [r['name'] for r in rows if r['name'].startswith(floor + '_')]
        assert names == [f'{floor}_Finish_{i:03d}' for i in range(1, len(names) + 1)]


def test_a_rooms_own_choice_and_a_feature_wall_change_their_rows() -> None:
    model = bank_model()
    materials, rules = seeded()
    room = surfaces.surfaces_of(model)['rooms'][0]
    face = room['faces'][0]
    finishes = {'on': True, 'rooms': [{'floor': room['floor'], 'at': room['at'], 'floorFinish': 'walnut', 'wallFinish': 'oak'}],
                'faces': [{'floor': room['floor'], 'at': face['at'], 'n': face['n'], 'finish': 'grey-stone'}]}
    rows, keys = max_fv.finish_rows(model, finishes, materials, rules)
    first = [r for r in rows if r['room'] == (max_fv.ascii_name(room['name'] or '') or room['id']) and r['fi'] == 1]
    assert next(r for r in first if r['part'] == 'floor')['key'] == 'walnut'
    walls = [r['key'] for r in first if r['part'] == 'walls']
    assert walls[:len(face['pieces'])] == ['grey-stone'] * len(face['pieces'])
    assert set(walls[len(face['pieces']):]) <= {'oak'}
    assert {'walnut', 'grey-stone'} <= set(keys)
    # a finish the library does not hold shows nothing new: the rule's
    rows2, _ = max_fv.finish_rows(model, {'on': True, 'rooms': [{'floor': room['floor'], 'at': room['at'],
                                                                  'floorFinish': 'no-such'}]}, materials, rules)
    assert 'no-such' not in {r['key'] for r in rows2}


def test_a_model_without_rooms_has_no_rows() -> None:
    materials, rules = seeded()
    assert max_fv.finish_rows({**bank_model(), 'spaces': []}, {'on': True}, materials, rules) == ([], [])


def test_material_names_are_ascii_unique_and_carry_the_colour() -> None:
    materials = [{'key': 'a', 'name': 'Oak "light"', 'colour': '#b48a5a'}, {'key': 'b', 'name': 'oak "LIGHT"', 'colour': '#000000'},
                 {'key': 'c', 'name': 'ไม้สัก', 'colour': '#ffffff'}, {'key': 'd', 'name': 'Café', 'colour': '#0a0b0c'}]
    names = max_fv.material_names('TB', ['a', 'b', 'c', 'd'], materials)
    assert names == {'a': ("TB Oak 'light'", (180, 138, 90)), 'b': ("TB oak 'LIGHT'_2", (0, 0, 0)),
                     'c': ('TB c', (255, 255, 255)), 'd': ('TB Cafe', (10, 11, 12))}


# ---------------------------------------------------------------------------------------------------- the anchors
def test_the_finishes_need_their_anchors_once_in_order() -> None:
    script = PROFILE.read_bytes().replace(b'BB', b'TB')
    materials, rules = seeded()
    rows, keys = max_fv.finish_rows(bank_model(), {'on': True}, materials, rules)
    once = max_fv.add_finishes(script, 'TB', rows, keys, materials)
    with pytest.raises(StoreError, match='already'):
        max_fv.add_finishes(once, 'TB', rows, keys, materials)
    for anchor in (b'fn TB_shape nm loops =', b'fn TB_layer n =', b'try (destroyDialog TB_UI) catch ()',
                   b'        button col "Collapse all now (Editable Mesh)" width:300', b'    on build pressed do', b'    on col pressed do'):
        with pytest.raises(StoreError, match='does not match its model'):
            max_fv.add_finishes(script.replace(anchor, b'-- gone'), 'TB', rows, keys, materials)
        doubled = script.replace(anchor, anchor + b'\r\n' + anchor, 1)
        with pytest.raises(StoreError, match='does not match its model'):
            max_fv.add_finishes(doubled, 'TB', rows, keys, materials)
    with pytest.raises(StoreError, match='does not read the levels'):
        max_fv.add_finishes(script.replace(b'        TB_shift = if dwg.checked then ', b'        TB_moved = if dwg.checked then '),
                            'TB', rows, keys, materials)
    with pytest.raises(StoreError, match='not plain ASCII'):
        max_fv.add_finishes(script + 'é\r\n'.encode('utf-8'), 'TB', rows, keys, materials)
    with pytest.raises(StoreError, match='CRLF'):
        max_fv.add_finishes(script[:-2], 'TB', rows, keys, materials)


# ---------------------------------------------------------------------------------------------------- the download
def test_finishes_off_download_as_before(fv: TestClient) -> None:
    before = script_of(fv)
    assert 'wtFin' not in before
    put(fv, light={'mode': 'night', 'north': 0.0, 'hour': 12.0})          # the light alone adds nothing to the script
    assert script_of(fv) == before
    put(fv, finishes={'on': True})
    assert script_of(fv) != before
    put(fv, finishes=None)
    assert script_of(fv) == before


def test_the_script_gains_the_block_the_button_and_the_handler_with_every_stored_line_kept(fv: TestClient) -> None:
    before = script_of(fv).split('\r\n')
    put(fv, finishes={'on': True})
    after = script_of(fv).split('\r\n')
    assert kept(before, after)
    materials, rules = seeded()
    rows, keys = max_fv.finish_rows(bank_model(), {'on': True}, materials, rules)
    # the block, just before the window: its functions, one material line per finish used, one line per object
    destroy = after.index('try (destroyDialog TB_UI) catch ()')
    assert after[destroy - 1] == ')' and after[destroy - 3].startswith('    messageBox ("Added "')
    mats = [x for x in after if x.startswith('    local m') and ' = TB_wtFinMat "' in x]
    names = max_fv.material_names('TB', keys, materials)
    assert mats == [f'    local m{i + 1} = TB_wtFinMat "{names[k][0]}" {" ".join(map(str, names[k][1]))}' for i, k in enumerate(keys)]
    lines = [x for x in after if x.startswith('    TB_wtFin "')]
    assert len(lines) == len(rows) and all(FIN_LINE.match(x) for x in lines)
    for x, row in zip(lines, rows):
        m = FIN_LINE.match(x)
        assert m and (m.group(1) + '_Finish_' + m.group(2), int(m.group(3)), m.group(9), m.group(10)) == (
            row['name'], row['fi'], row['part'], row['key'])
        assert f'm{keys.index(row["key"]) + 1}' == m.group(6)
    assert after.index(lines[-1]) < destroy
    assert f'-- The finishes of the walkthrough (step FV, FV-3.8), added by the download: {len(rows)} finish objects in ' \
           f'{len(keys)} materials.' in after
    # the button just after "Collapse all now"; the handler just before `on col pressed do`, reading as BUILD reads
    col = after.index('        button col "Collapse all now (Editable Mesh)" width:300')
    assert after[col + 1] == '        button wtFin "Add finishes..." width:300'
    at = after.index('    on col pressed do')
    handler = after[at - 6:at]
    assert handler[0] == '    on wtFin pressed do' and handler[1] == '    ('
    assert handler[2] == next(x for x in before if x.startswith('        TB_levels = '))
    assert handler[3] == next(x for x in before if x.startswith('        TB_shift = if dwg.checked then '))
    assert handler[4] == '        try (TB_wtFinishes()) catch (messageBox (getCurrentException()) title:"Finishes stopped")'
    assert handler[5] == '    )'
    # nothing but the block, the button and the handler was added
    added = len(after) - len(before)
    block = next(i for i, x in enumerate(after) if x.startswith('-- The finishes of the walkthrough')) - 1
    assert after[block].startswith('-- ====') and added == (destroy - block) + 1 + len(handler)


def test_a_rooms_choice_shows_in_the_download_and_a_room_name_stays_plain_text(fv: TestClient) -> None:
    room = surfaces.surfaces_of(bank_model())['rooms'][0]
    put(fv, finishes={'on': True, 'rooms': [{'floor': room['floor'], 'at': room['at'], 'floorFinish': 'walnut'}]})
    text = script_of(fv)
    assert ' = TB_wtFinMat "TB Walnut" 107 74 51' in text
    assert any(x.endswith(f'"floor" "walnut" "{max_fv.ascii_name(room["name"] or "") or room["id"]}"') for x in text.split('\r\n'))
    for x in text.split('\r\n'):
        if x.startswith('    TB_wtFin "'):
            assert x.count('"') == 8                                                         # no quote inside a text


def test_the_colours_and_the_finishes_together(fv: TestClient) -> None:
    put(fv, looks={'walls': '#336699'})
    before = script_of(fv).split('\r\n')                       # the colours rewrite their case lines: start from them
    put(fv, looks={'walls': '#336699'}, finishes={'on': True})
    after = script_of(fv).split('\r\n')
    assert kept(before, after)
    assert any('wtFinMat' in x for x in after) and after.count('        button wtFin "Add finishes..." width:300') == 1
    assert any('#336699' in x or '51 102 153' in x for x in after)
