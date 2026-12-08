"""Box editing, step BE2 (docs/boxes/BE-DESIGN.md BE-5.2 A, BE-10.2, BE-11; docs/contract-issues/BE2.md): the 3ds Max
download's edits, A (max_edits.rewrite), after the Send additions, B (max_send_block.add_send).

BEA-11: every rewritten and added furnBox line equals the vendored generator's line for the derived piece
(fixtures/boxes/max-oracle/<case>.json: kind, floor index, support through the generator's ids, support kind, centre,
w, d, cos, sin, outline, block, layer, handle) and carries the object name, piece id and family max-cases.json gives;
the four arrays, materials, spinners and read lines as the case says; the cases' copies of the derived kinds and pieces
still equal furniture_edits.effective of their effectiveCase; the anchors are found once in every furnished script
(the seeded BB v2, PS, HL; max-scripts/<profile>.ms; read-only and skipped when absent, app/data and acc-9nov) and an
edited download of each stays ASCII with CRLF and balanced brackets. BEA-2, BEA-4, BEA-5: renames, colours, names
(hostile and Thai), added boxes and kinds through the download route."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kit import APP, FIXTURES, read_json
from test_be_effective import close
from walkthrough_api import furniture_edits as fe, max_edits, max_send_block, piece_edits
from walkthrough_api.store.base import StoreError

CASES = FIXTURES / 'boxes' / 'max-cases.json'
ORACLE = FIXTURES / 'boxes' / 'max-oracle'
EFFECTIVE = APP / 'packages' / 'viewer' / 'test' / 'fixtures' / 'furniture' / 'effective.cases.json'
P = '/api/projects'
BANK = f'{P}/bank-sampeng/versions/2'
LINE = re.compile(r'    (\w+)_furnBox "([^"]*)" "([^"]*)" (\d+) "([^"]*)" "([^"]*)" "([^"]*)" (\[[^\]]*\]) (\S+) (\S+) (\S+) (\S+) '
                  r'(#\(.*\)) "([^"]*)" "([^"]*)" "([^"]*)" "([^"]*)"')
FIELDS = {1: 'kind', 3: 'floor index', 6: 'support kind', 7: 'centre', 8: 'w', 9: 'd', 10: 'cos', 11: 'sin',
          12: 'outline', 14: 'block', 15: 'layer', 16: 'handle'}
TINY_ID = ('tiny-office', 1, 'a' * 40, 'a44831d5f42c')


def calls(text: str) -> dict[str, tuple[str, ...]]:
    out = {}
    for line in text.split('\r\n'):
        m = LINE.fullmatch(line)
        if m:
            assert m.group(5) not in out, f'two lines for {m.group(5)}'
            out[m.group(5)] = m.groups()
    return out


def cases() -> list[dict[str, Any]]:
    return read_json(CASES)['cases']  # type: ignore[index,return-value]


def rewritten(case: dict[str, Any]) -> str:
    model = read_json(CASES)['models'][case['model']]  # type: ignore[index]
    tiny = (ORACLE / 'tiny.ms').read_bytes()
    b = max_send_block.add_send(tiny, 'TO', *TINY_ID)
    rec = {**fe.live(model, case['record']), 'heights': case['record'].get('heights') or {}}
    return max_edits.rewrite(b, model, rec).decode('ascii')


# ---------------------------------------------------------------------------------------------------- the oracle
def test_the_cases_copies_are_the_derived_view() -> None:
    """BE-10.2: each case's derived kinds and pieces (copied out for the builder's tool) = effective of its record; and
    its record and model are its effectiveCase's in the viewer's case file (when that file is there)."""
    doc = read_json(CASES)
    eff = read_json(EFFECTIVE) if EFFECTIVE.is_file() else None
    for case in cases():
        model = doc['models'][case['model']]  # type: ignore[index]
        got = fe.effective(model, case['record'])
        assert not close(got['kinds'], case['kinds'], 'kinds') + close(got['pieces'], case['pieces'], 'pieces'), case['name']
        if eff is not None:
            src = next((c for c in eff['cases'] if c['name'] == case['effectiveCase']), None)  # type: ignore[index]
            assert src is not None and src['record'] == case['record'], case['name']
            assert eff['models'][src['model']] == model, case['name']  # type: ignore[index]


@pytest.mark.parametrize('case', cases(), ids=lambda c: c['name'])
def test_rewritten_lines_equal_the_generators(case: dict[str, Any]) -> None:
    """BEA-11 for each case: lines, names, arrays, materials, spinners, read lines."""
    out = rewritten(case)
    oracle = read_json(ORACLE / f'{case["name"]}.json')
    ids: dict[str, str] = oracle['ids']  # type: ignore[index,assignment]
    back = {v: k for k, v in ids.items()}
    want = {back[m.group(5)]: m.groups() for m in (LINE.fullmatch(x) for x in oracle['calls'])}  # type: ignore[union-attr]
    got = calls(out)
    live = [p['id'] for p in case['pieces'] if not p.get('removed')]
    assert sorted(got) == sorted(live)                                    # no line for a deleted piece
    for pid in live:
        g, w = got[pid], want[pid]
        for i, what in FIELDS.items():
            assert g[i] == w[i], (pid, what, g[i], w[i])
        assert (g[4] if g[4] == 'none' else ids[g[4]]) == w[4], (pid, 'support')
        ex = case['expect']['objects'][pid]
        assert (g[2], g[4], g[13]) == (ex['name'], ex['pid'], ex['family']), pid
        assert '"' not in g[2] and '\\' not in g[2]                         # names reach the line through ascii_name
    lines = out.split('\r\n')
    for what in ('keys', 'layers', 'bases', 'heights'):
        line = next(x for x in lines if x.startswith(f'global TO_furn{what.capitalize()} = '))
        assert line.split(' = ', 1)[1] == case['expect']['arrays'][what], what
    mats = [x for x in lines if x.startswith('    append TO_furnMats')]
    assert all(m in mats for m in oracle['materials'])  # type: ignore[union-attr]
    keys = re.findall(r'"([^"]*)"', case['expect']['arrays']['keys'])
    spins = [x for x in lines if x.startswith('        spinner fh')]
    assert len(spins) == len(keys) == len(mats)
    by_caption = {re.search(r'"([^"]*)"', x).group(1): x for x in spins}  # type: ignore[union-attr]
    for s in oracle['spinners']:  # type: ignore[union-attr]
        cap = re.search(r'"([^"]*)"', s).group(1)  # type: ignore[union-attr]
        assert re.sub(r'fh\d+ |across:2 ', '', by_caption[cap]) == re.sub(r'fh\d+ |across:2 ', '', s), cap
    for i, s in enumerate(spins):                                         # the generator's across:2 rule, numbered
        assert s.startswith(f'        spinner fh{i + 1} ') and (('across:2 ' in s) == (i % 2 == 0 and i + 1 < len(spins)))
    read = '#(' + ','.join(f'(fh{i + 1}.value / 1000.0)' for i in range(len(keys))) + ')'
    assert sum(x == f'        TO_furnHeights = {read}' for x in lines) == 2
    assert out.isascii() and '\n' not in out.replace('\r\n', '')


def test_line_three_and_what_is_left_alone() -> None:
    by = {c['name']: c for c in cases()}
    assert rewritten(by['kinds-renamed']).split('\r\n')[2] == \
        '-- Walkthrough furniture edits: 1 kind renamed, 1 kind recoloured.'
    assert rewritten(by['added-kinds-odd-spinners']).split('\r\n')[2] == \
        '-- Walkthrough furniture edits: 1 changed, 1 added, 2 kinds added.'
    third = rewritten(by['all-deleted-plus-one']).split('\r\n')[2]
    assert third.startswith('-- Walkthrough furniture edits: 10 boxes left out (TO_L1_Furn_computer_001_Monitor 24, ')
    assert third.endswith('), 1 added.')
    # the added line before the mark line, in the otherwise empty body
    out = rewritten(by['all-deleted-plus-one'])
    body = out.split('fn TO_furnAll =\r\n(\r\n', 1)[1].split('\r\n)\r\n', 1)[0].split('\r\n')
    assert len(body) == 2 and body[0].startswith('    TO_furnBox "sofa" "TO_L1_Furn_sofa_901" ') \
        and body[1] == '    TO_wtMarkAll()'
    # a Thai name changes no line: the download is B alone
    tiny = max_send_block.add_send((ORACLE / 'tiny.ms').read_bytes(), 'TO', *TINY_ID)
    assert rewritten(by['name-thai']).encode('ascii') == tiny
    # nothing: the bytes as they are; deletions only: BX's filter exactly (box-delete.spec.ts pins it)
    model = read_json(CASES)['models']['tiny']  # type: ignore[index]
    assert max_edits.rewrite(tiny, model, {'heights': {}, **fe.empty_record()}) == tiny
    rec = {**fe.live(model, {'pieceEdits': {'L1-table-001': {'removed': True}}}), 'heights': {}}
    assert max_edits.rewrite(tiny, model, rec) == piece_edits.filter_max_script(
        tiny, 'TO', ['L1-computer-001', 'L1-table-001'])


def test_the_writers_fold_a_real_turn() -> None:
    """WO-4 / F6 rule 4a: a place keeps its real turn (270), the writers fold it: the furniture list and the 3ds Max script
    of a place of rot 270 are byte for byte those of the same place of rot 90 (a box looks the same turned by 180), and a
    square at 135 is written as 45 (the list's rotation_deg, the script's cos and sin); an unedited box is written as it is."""
    from walkthrough_api import furniture_csv

    model = read_json(CASES)['models']['tiny']  # type: ignore[index]
    tiny = max_send_block.add_send((ORACLE / 'tiny.ms').read_bytes(), 'TO', *TINY_ID)

    def written(seat: float, plant: float) -> tuple[bytes, bytes, dict[str, Any]]:
        rec = {'pieceEdits': {'L1-seat-002': {'place': {'x': 17, 'y': -4.8, 'rot': seat, 'w': 0.6, 'd': 0.5}},
                              'L1-plant-001': {'place': {'x': 15, 'y': -2, 'rot': plant, 'w': 0.4, 'd': 0.4}}}}
        live = {**fe.live(model, rec), 'heights': {}}
        view = fe.effective(model, live)
        return (furniture_csv.record_csv_bytes(model, live), max_edits.rewrite(tiny, model, live),
                {p['id']: p for p in view['pieces']})

    a_csv, a_script, a_view = written(270, 135)
    b_csv, b_script, b_view = written(90, 45)
    assert (a_view['L1-seat-002']['rot'], a_view['L1-plant-001']['rot']) == (270.0, 135.0)       # the view keeps the real turn
    assert (b_view['L1-seat-002']['rot'], b_view['L1-plant-001']['rot']) == (90.0, 45.0)
    assert a_csv == b_csv and a_script == b_script                                               # the writers fold
    rows = {r.split(',')[0]: r.split(',') for r in a_csv.decode('utf-8').splitlines()[1:] if r}
    assert (rows['L1-seat-002'][14], rows['L1-plant-001'][14]) == ('90.0', '45.0')
    assert rows['L1-seat-001'][14] == '0.0' and rows['L1-table-002'][14] == '90.0'               # unedited: as drawn
    assert a_script != tiny                                                                      # (and the script did change)


def test_a_script_that_does_not_match_is_refused() -> None:
    model = read_json(CASES)['models']['tiny']  # type: ignore[index]
    tiny = max_send_block.add_send((ORACLE / 'tiny.ms').read_bytes(), 'TO', *TINY_ID)
    rec = {**fe.live(model, {'pieceEdits': {'L1-seat-001': {'kind': 'sofa'}}}), 'heights': {}}
    text = tiny.decode('ascii')
    line = next(x for x in text.split('\r\n') if '"L1-seat-002"' in x)
    for broken in (text.replace(line + '\r\n', ''), text.replace(line, line + '\r\n' + line),     # a box without a line,
                   text.replace('    TO_wtMarkAll()\r\n', ''),                                      # or with two; no mark
                   text.replace('global TO_furnKeys', 'global TO_furnKeyz'),                        # no keys array
                   text.replace('        spinner fh7 ', '        spinner fh9 ')):                   # spinners out of order
        with pytest.raises(StoreError, match='does not match its model'):
            max_edits.rewrite(broken.encode('ascii'), model, rec)


# ---------------------------------------------------------------------------------------------------- every furnished script
def _scripts(seeded: Path) -> list[tuple[str, Path, Path]]:
    out = []
    for pid, n in (('bank-sampeng', 2), ('presidential-suite', 1), ('hotel-lobby', 1)):
        d = seeded / 'projects' / pid / 'versions' / str(n)
        out.append((f'{pid}-v{n}', d, d / 'downloads' / read_json(d / 'version.json')['downloads']['maxScript']))  # type: ignore[index]
    roots = [APP / 'data', Path(os.environ.get('TEMP', '')) / 'wt-r0' / 'acc-9nov']
    for root in roots:                                                     # READ ONLY, when they are there
        for vj in sorted((root / 'projects').glob('*/versions/*/version.json')) if (root / 'projects').is_dir() else []:
            try:
                v = json.loads(vj.read_bytes())
            except ValueError:
                continue
            ms = v.get('downloads', {}).get('maxScript')
            if v.get('downloads', {}).get('furnitureCsv') and ms and (vj.parent / 'downloads' / ms).is_file():
                out.append((f'{root.name}:{vj.parent.parent.parent.name}-v{vj.parent.name}', vj.parent,
                            vj.parent / 'downloads' / ms))
    return out


def test_the_edits_on_every_furnished_script(seeded: Path) -> None:
    """BEA-11: B then A on every furnished script: a box re-kinded, moved and named (an ASCII and a hostile name), an
    added box of an added kind, a recolour, a rename, a saved height: every rewritten line and the added one parse, the
    script stays ASCII with CRLF and balanced brackets and quotes, the stored lines that should not change do not."""
    for name, d, script in _scripts(seeded):
        model = read_json(d / 'model.json')
        version = read_json(d / 'version.json')
        px = model['maxPrefix']  # type: ignore[index]
        pieces = piece_edits.pieces_of(model)  # type: ignore[arg-type]
        kinds = [k['key'] for k in model['furnitureKinds']]  # type: ignore[index]
        a, b = pieces[0], pieces[-1]
        other = next(k for k in kinds if k != a['kind'])
        rec = {'pieceEdits': {a['id']: {'kind': other, 'name': 'Bob\'s "desk" \\ 1',
                                        'place': {'x': a['x'] + 1.0, 'y': a['y'], 'rot': 10.0, 'w': 1.0, 'd': 0.5}},
                              b['id']: {'name': 'เก้าอี้'}},
               'kindEdits': {kinds[0]: {'label': 'Renamed & co', 'colour': '#010203'}},
               'addedKinds': [{'key': 'custom-1', 'label': 'Pod', 'colour': '#123456', 'height': 1200, 'base': 0,
                               'onTop': False, 'support': False, 'blocks': True}],
               'addedBoxes': [{'id': f'{a["floor"]}-custom-1-901', 'floor': a['floor'], 'kind': 'custom-1', 'x': 1.0,
                               'y': 1.0, 'rot': 0.0, 'w': 1.0, 'd': 1.0, 'by': 'app'}]}
        live = {**fe.live(model, rec), 'heights': {kinds[-1]: 777}}  # type: ignore[arg-type]
        stored = script.read_bytes()
        with_b = max_send_block.add_send(stored, px, version['projectId'] if 'projectId' in version else  # type: ignore[operator]
                                         d.parent.parent.name, int(d.name), version['modelSha1'], version['stamp'])  # type: ignore[index]
        out = max_edits.rewrite(with_b, model, live).decode('ascii')  # type: ignore[arg-type]
        assert out.endswith('\r\n') and '\n' not in out.replace('\r\n', ''), name
        got = {m.group(5): m for m in (LINE.fullmatch(x) for x in out.split('\r\n')) if m}
        assert len(got) == len(pieces) + 1, name
        assert got[a['id']].group(2) == other and got[a['id']].group(3).endswith("_Bob's 'desk' / 1"), name
        assert got[f'{a["floor"]}-custom-1-901'].group(2) == 'custom-1', name
        assert out.count('(') == out.count(')') and out.count('[') == out.count(']'), name
        assert all(x.count('"') % 2 == 0 for x in out.split('\r\n') if not x.lstrip().startswith('--')), name
        # every stored line kept but the rewritten ones: the four arrays (a kind appended), the recoloured material, the
        # edited box, two spinners (a caption, a start value) and the two read lines (a spinner more)
        kept = set(out.split('\r\n'))
        lost = [x for x in stored.decode('ascii').split('\r\n') if x not in kept]
        assert len(lost) == 10, (name, lost)
        assert sum(x.startswith(f'global {px}_furn') for x in lost) == 4, name
        assert sum(x.startswith(f'    append {px}_furnMats') for x in lost) == 1, name
        assert sum(f'" 1 "{a["id"]}" ' in x or f'"{a["id"]}" "' in x for x in lost) == 1, name
        assert sum(x.startswith('        spinner fh') for x in lost) == 2, name
        assert sum(x.startswith(f'        {px}_furnHeights = #(') for x in lost) == 2, name


# ---------------------------------------------------------------------------------------------------- the download route
def test_the_download_with_edits(client: TestClient) -> None:
    """BEA-2, BEA-4, BEA-5 through the API: a renamed and recoloured kind, a hostile name, an added box of an added
    kind: one PUT, then the download carries them (B, then A); the CSV follows too."""
    hostile = '" \\ <img src=x onerror=alert(1)> =cmd|\' /C calc\'!A0'
    body = {'heights': {'custom-1': 1150}, 'pieceEdits': {'L1-seat-004': {'name': hostile}},
            'kindEdits': {'seat': {'label': 'Seat back', 'colour': '#d35400'}},
            'addedKinds': [{'key': 'custom-1', 'label': "Manager's chair", 'colour': '#16a085', 'height': 1100, 'base': 0,
                            'onTop': False, 'support': False, 'blocks': True}],
            'addedBoxes': [{'id': 'L1-custom-1-901', 'floor': 'L1', 'kind': 'custom-1', 'x': 3.0, 'y': 2.0, 'rot': 0.0,
                            'w': 0.6, 'd': 0.6, 'by': 'app', 'name': 'Extra'}],
            'lastAdded': {}, 'maxScenes': {}}
    assert client.put(f'{BANK}/furniture-heights', json=body).status_code == 200
    ms = client.get(f'{BANK}/downloads/max-script')
    assert ms.status_code == 200 and ms.headers['content-disposition'].startswith('attachment; filename="Bangkok_Bank_Sampeng_v2.ms"')
    text = ms.content.decode('ascii')
    assert text.split('\r\n')[2] == ('-- Walkthrough furniture edits: 1 changed, 1 added, 1 kind renamed, 1 kind '
                                     'recoloured, 1 kind added.')
    line = next(x for x in text.split('\r\n') if '"L1-seat-004"' in x)
    assert '_L1_Furn_seat_004_\' / <img src=x onerror=alert(1)> =cmd|\'"' in line
    assert 'append BB_furnMats (standardMaterial name:"BB Furn seat" diffuse:(color 211 84 0))' in text
    assert '"Seat back:"' in text and '"Manager\'s chair:"' in text and 'range:[10, 5000, 1150]' in text
    assert '"L1-custom-1-901"' in text and 'BB_L1_Furn_custom-1_901_Extra' in text
    assert 'fn BB_wtSend =' in text and 'button wtSend "Send to walkthrough..." width:300' in text
    csv = client.get(f'{BANK}/downloads/furniture-csv').content.decode('utf-8-sig').split('\r\n')
    assert csv[0].endswith(',note,name')
    assert next(r for r in csv if r.startswith('L1-custom-1-901,')).endswith(",Manager's chair,,,,,3.000,2.000,600,600,"
                                                                              '1150,0,0.0,,0,added by hand,Extra')
    assert ',Seat back,' in next(r for r in csv if r.startswith('L1-seat-005,'))


def test_a_version_without_furniture_gets_the_stored_script(client: TestClient, seeded: Path) -> None:
    """The bank's v1 has no furniture: its script as stored (no B)."""
    r = client.get(f'{P}/bank-sampeng/versions/1/downloads/max-script')
    d = seeded / 'projects' / 'bank-sampeng' / 'versions' / '1'
    stored = (d / 'downloads' / read_json(d / 'version.json')['downloads']['maxScript']).read_bytes()  # type: ignore[index]
    assert r.status_code == 200 and r.content == stored and b'wtSend' not in r.content
