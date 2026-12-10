"""The synthetic layered PDF of the first-version-rest batch (docs/fv/FV-DESIGN.md FV-9.1; scaffold FV0, part FV0b, 10 Dec 2026):
tools/fv/make-test-pdf.py makes `fv-plan.pdf` and `pdf-facts.json` at test time (never committed), and pypdf, pinned in this
venv, reads them back: two pages, five optional-content layers, a cross-reference stream with one object stream, walls at
0.7 pt and hatch at 0.18 pt on the same layer (the second page under a 0.5 scale, so the widths are right only THROUGH the
transform), a Bezier door arc, a form object used twice, the room name LIVING through a ToUnicode map, the text 1:100.

The file is made first, into pytest's temp folder, by running the tool (standard library only). WT_FV_MADE=<folder> reads a
folder that already holds the tool's files instead. When the tool cannot make the file the test is skipped, and fails under
WT_INTEGRATION=1 (the project's rule for a missing input). FV5's reader tests (test_fv_pdf.py) read the same file and the same
facts; this test only proves the file is what the facts say, with a reader that is not ours."""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from pypdf import PdfReader
from pypdf.generic import ContentStream

import kit

TOOL = kit.APP / 'tools' / 'fv' / 'make-test-pdf.py'
NAME = 'fv-plan.pdf'


def _run_tool(*args: str) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', 'PYTHONIOENCODING': 'utf-8'}
    return subprocess.run([sys.executable, '-B', str(TOOL), *args], cwd=kit.APP, env=env, capture_output=True, text=True,
                          encoding='utf-8', timeout=120)


@pytest.fixture(scope='module')
def made(tmp_path_factory: pytest.TempPathFactory) -> Path:
    given = os.environ.get('WT_FV_MADE')
    if given and (Path(given) / NAME).is_file():
        return Path(given)
    out = tmp_path_factory.mktemp('fv-pdf')
    if TOOL.is_file():
        r = _run_tool('--out', str(out))
        if r.returncode == 0 and (out / NAME).is_file():
            return out
        reason = f'{TOOL.name} failed (exit {r.returncode}): {(r.stderr or r.stdout).strip()[:300]}'
    else:
        reason = f'{TOOL} is missing'
    kit.missing_reference(f'the synthetic PDF ({reason})')
    raise AssertionError('unreachable')


@pytest.fixture(scope='module')
def facts(made: Path) -> dict:
    doc = json.loads((made / 'pdf-facts.json').read_text(encoding='utf-8'))
    assert doc['format'] == 'fv-pdf-facts/1'
    return doc['files'][0]


@pytest.fixture(scope='module')
def reader(made: Path) -> PdfReader:
    return PdfReader(str(made / NAME))


def _count_paths(reader: PdfReader, page, content, layer_of: dict[str, str], layer: str | None, scale: float, width: float,
                 out: dict[str, dict[str, int]], extra: dict[str, int]) -> None:
    """Counts stroked paths per layer and EFFECTIVE line width (w times the cm scale), following q / Q, form objects (`Do`)
    and the marked-content blocks of `/OC /MCn BDC ... EMC`."""
    stack: list[tuple[float, float]] = []
    for operands, op in content.operations:
        o = op.decode() if isinstance(op, bytes) else op
        if o == 'q':
            stack.append((scale, width))
        elif o == 'Q':
            scale, width = stack.pop()
        elif o == 'cm':
            scale *= float(operands[0])
        elif o == 'w':
            width = float(operands[0])
        elif o == 'BDC':
            layer = layer_of[str(operands[1])]
        elif o == 'EMC':
            layer = None
        elif o in ('S', 's'):
            key = f'{round(width * scale, 3):g} pt'
            out.setdefault(layer or '', {})
            out[layer or ''][key] = out[layer or ''].get(key, 0) + 1
        elif o in ('f', 'F'):
            extra['fills'] = extra.get('fills', 0) + 1
        elif o == 'c':
            extra['curves'] = extra.get('curves', 0) + 1
        elif o == 'Do':
            xo = page['/Resources']['/XObject'][operands[0]]
            assert xo['/Subtype'] == '/Form'
            extra['forms'] = extra.get('forms', 0) + 1
            _count_paths(reader, page, ContentStream(xo, reader), layer_of, layer, scale, width, out, extra)


def _paths(reader: PdfReader, page) -> tuple[dict[str, dict[str, int]], dict[str, int]]:
    props = page['/Resources']['/Properties']
    layer_of = {name: str(props[name]['/Name']) for name in props}
    out: dict[str, dict[str, int]] = {}
    extra: dict[str, int] = {}
    _count_paths(reader, page, ContentStream(page.get_contents(), reader), layer_of, None, 1.0, 1.0, out, extra)
    return out, extra


def test_the_file_is_what_its_facts_say(made: Path, facts: dict) -> None:
    data = (made / NAME).read_bytes()
    assert (len(data), hashlib.sha1(data).hexdigest()) == (facts['bytes'], facts['sha1'])
    assert data.startswith(b'%PDF-1.7\n') and data.rstrip().endswith(b'%%EOF')
    assert b'\nxref\n' not in data and b'trailer' not in data, 'the cross-reference is a stream, not a table'
    assert data.count(b'/Type /XRef') == 1 and data.count(b'/Type /ObjStm') == 1


def test_two_pages_and_five_layers(reader: PdfReader, facts: dict) -> None:
    assert not reader.is_encrypted
    assert len(reader.pages) == facts['pageCount'] == 2
    assert [float(v) for v in reader.pages[0].mediabox] == [0, 0, 842, 595]
    oc = reader.trailer['/Root']['/OCProperties']
    names = [str(g['/Name']) for g in oc['/OCGs']]
    assert names == facts['layers']
    assert names == [f'fvplan.dwg$0${n}' for n in ('A-WALL', 'A-DOOR', 'S-COLS', 'A-AREA-IDEN', 'A-ANNO-TTLB')]
    assert len(oc['/D']['/ON']) == 5 and len(oc['/D']['/OFF']) == 0
    for page in reader.pages:                                          # each page names the layers in its own Properties
        props = page['/Resources']['/Properties']
        assert [str(props[f'/MC{i}']['/Name']) for i in range(5)] == names


def test_cross_reference_stream_and_one_object_stream(reader: PdfReader, facts: dict) -> None:
    assert len(reader.xref_objStm) == len(facts['compressedObjects']) == 13
    assert {objstm for objstm, _ in reader.xref_objStm.values()} == {18}
    assert sorted(reader.xref_objStm) == facts['compressedObjects'] == list(range(1, 14))
    assert str(reader.trailer['/Root']['/Type']) == '/Catalog'           # the catalogue itself lives in the object stream


def test_room_name_through_the_to_unicode_map_and_the_scale_text(reader: PdfReader, facts: dict) -> None:
    f2 = reader.pages[0]['/Resources']['/Font']['/F2']
    assert f2['/Subtype'] == '/Type0' and f2['/Encoding'] == '/Identity-H' and '/ToUnicode' in f2
    assert f2['/DescendantFonts'][0]['/Subtype'] == '/CIDFontType2'
    one, two = (p.extract_text() for p in reader.pages)
    assert 'LIVING' in one and '1:100' in one
    assert '1:100' in two and 'LIVING' not in two
    assert facts['scale']['text'] == '1:100' and facts['texts']['LIVING'].startswith('page 1')


def test_paths_by_layer_and_width_through_the_transform(reader: PdfReader, facts: dict) -> None:
    """Walls 0.7 pt and hatch 0.18 pt on the SAME layer (the thin class is hatching: FV-6 item 4), a door at 0.35 pt, the column
    symbols' strokes inside the form; page 2 draws under a 0.5 scale with doubled widths and gets the same effective widths."""
    for page, pf in zip(reader.pages, facts['pages']):
        got, extra = _paths(reader, page)
        assert got == pf['paths'], f'page {pf["n"]}'
        wall = got['fvplan.dwg$0$A-WALL']
        assert set(wall) == {'0.7 pt', '0.18 pt'} and wall['0.7 pt'] == 2 and wall['0.18 pt'] == pf['hatchLines']
        assert 0.18 < 0.7 / 2                                                      # thinner than half the widest class
        assert extra.get('curves') == pf['doorArcs'] == 1                          # the door's Bezier quarter arc
        assert extra.get('forms', 0) == pf['formUses']
        assert extra.get('fills', 0) == sum(pf['fills'].values())
    assert facts['pages'][0]['hatchLines'] == 96 and facts['pages'][1]['hatchLines'] == 80


def test_the_form_object(reader: PdfReader) -> None:
    form = reader.pages[0]['/Resources']['/XObject']['/Fm0']
    assert form['/Subtype'] == '/Form' and [float(v) for v in form['/BBox']] == [0, 0, 8, 8]
    assert b're' in form.get_data() and form.get_data().count(b' S\n') == 3


def test_the_tool_makes_the_same_bytes_twice() -> None:
    if not TOOL.is_file():
        kit.missing_reference(f'{TOOL} is missing')
    r = _run_tool('--check')
    assert r.returncode == 0 and 'check ok' in r.stdout, r.stdout + r.stderr
